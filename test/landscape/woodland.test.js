import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { MODEL } from '../../client/landscape/build.js';
import { createWoodlandModels, modelData, WOODLAND_MODELS } from '../../client/landscape/models.js';
import { createLandscapePlugin, planScatter, QUALITY, WOODLAND_LOD } from '../../client/landscape/plugin.js';
import { Group, THREE } from './scatter-scene.mjs';

const emit = (x, variant) => [x, 20, -8, 0.3, 5, 11, 6, variant, 0.2, 0.04];
const group = (model, variant, xs) => ({ model, values: Float32Array.from(xs.flatMap(x => emit(x, variant))) });
const tile = groups => ({ zone: 0, biome: BIOME.ALENTEJO, originX: 40000, originY: 40000, size: 512, groups });
const observer = { zone: 0, e: 40000, n: 40000, h: 22 };

test('woodland LOD keeps the nearest compatible stems inside the shared quality budget', () => {
  const scene = tile([
    group(MODEL.PINE, COVER.PINE, Array.from({ length: 225 }, (_, i) => 126 - i / 2)),
    group(MODEL.EUCALYPTUS, COVER.EUCALYPTUS, [4, 33, 58, 80]),
    group(MODEL.TALL_TREE, COVER.HUMID_FOREST, [5, 35, 83]),
    group(MODEL.OAK, 0, [6, 90]),
    group(MODEL.OAK, 1, [7, 91]),
    group(MODEL.OAK, 2, [8, 92]),
    group(MODEL.TIL, COVER.LAUREL, [9]),
  ]);
  const catalogue = modelData(), overlap = { value: WOODLAND_LOD.high.overlap };
  const models = createWoodlandModels({ THREE }, overlap);
  try {
    for (const [tier, quality] of Object.entries(QUALITY)) {
      const { groups, woodland, triangles, draws } = planScatter([scene], observer, tier, catalogue, null, models);
      assert.deepEqual([...woodland.keys()].sort(), ['cork', 'eucalyptus', 'holm', 'mixed', 'pine', 'stripped']);
      assert.ok(triangles <= quality.budget);
      assert.equal(draws, groups.filter(stems => stems.length).length + woodland.size);
      let legacyTriangles = 0, detailTriangles = 0;
      const counts = new Map();
      for (const [id, stems] of groups.entries()) legacyTriangles += stems.length * catalogue[id].tris;
      for (const [key, stems] of woodland) {
        const { species, tris } = models.get(key);
        counts.set(species, (counts.get(species) ?? 0) + stems.length);
        assert.ok(counts.get(species) <= WOODLAND_LOD[tier].caps[species]);
        detailTriangles += tris * stems.length;
        for (const stem of stems) {
          assert.ok(groups[stem.model].includes(stem));
          assert.ok(stem.woodlandEnd <= WOODLAND_LOD[tier].radius);
          assert.ok(Math.hypot(stem.x - observer.e, stem.h - observer.h, stem.n - observer.n) <
            stem.woodlandEnd + WOODLAND_LOD.refresh);
        }
      }
      assert.equal(triangles, legacyTriangles + detailTriangles);
      assert.ok(detailTriangles <= quality.budget * WOODLAND_LOD.budgetShare);
      const pine = woodland.get('pine'), nearest = pine.map(stem => stem.x - observer.e).sort((a, b) => a - b);
      assert.deepEqual(nearest, nearest.map((_, i) => 14 + i / 2));
      if (tier !== 'low') assert.ok(groups[MODEL.EUCALYPTUS].some(stem => !stem.woodlandEnd));
    }
  } finally { models.dispose(); }
});

test('live woodland batches share stem roots and release the paired handoff above the forest', async () => {
  const scene = new Group(), plugin = createLandscapePlugin();
  const ctx = { THREE, scene, settings: { quality: 'high' }, services: {}, player: { zone: 0 },
    origin: new FloatingOrigin(observer.e, observer.n), camera: { position: { x: 0, y: observer.h, z: 0 } } };
  plugin.init(ctx);
  const shader = () => ({
    uniforms: {}, vertexShader: '#include <begin_vertex>\n#include <project_vertex>',
    fragmentShader: '#include <alphatest_fragment>',
  });
  let near, legacy, atlas;
  try {
    const data = tile([group(MODEL.EUCALYPTUS, COVER.EUCALYPTUS, [16, 48, 75])]);
    await plugin.onTileAdded('woodland', new Group(), { plugins: { landscape: data } });
    plugin.update(0, ctx);
    [legacy, near] = scene.children[0].children;
    assert.equal(near.name, 'landscape.woodland.eucalyptus');
    assert.equal(near.count, 2);
    assert.equal(legacy.count, 3);
    const { width, height } = WOODLAND_MODELS.eucalyptus;
    const old = legacy.instanceMatrix.array, detail = near.instanceMatrix.array;
    assert.deepEqual([...detail.slice(0, 16)].filter((_, i) => i % 4 === 3),
      [...old.slice(0, 16)].filter((_, i) => i % 4 === 3));
    assert.ok(Math.abs(detail[0] * width - old[0]) < 1e-6);
    assert.ok(Math.abs(detail[5] * height - old[5]) < 1e-6);
    assert.deepEqual([...legacy.geometry.getAttribute('aWoodlandEnd').array.slice(0, 6)], [60, 60, 60, 60, 0, 0]);
    assert.deepEqual([...near.geometry.getAttribute('aWoodlandEnd').array.slice(0, 4)], [60, 60, 60, 60]);
    const oldShader = shader(), nearShader = shader();
    legacy.material.onBeforeCompile(oldShader);
    near.material.onBeforeCompile(nearShader);
    assert.equal(oldShader.uniforms.uWoodlandOverlap, nearShader.uniforms.uWoodlandOverlap);
    for (const shader of [oldShader, nearShader]) {
      assert.doesNotMatch(shader.fragmentShader, /vWoodlandCoverage|uvec2 pixel/);
      assert.match(shader.vertexShader, /transformed\.xz \*= span/);
    }
    assert.match(oldShader.vertexShader, /smoothstep\(0\.0, 0\.5, 1\.0 - band\)/);
    assert.match(nearShader.vertexShader, /smoothstep\(0\.0, 0\.5, band\)/);
    assert.match(nearShader.fragmentShader, /#define WOODLAND_OPAQUE_LOD/);
    assert.match(nearShader.fragmentShader, /#ifdef WOODLAND_OPAQUE_LOD\s+if \(leaf\.a < threshold\) discard;/);
    assert.match(nearShader.vertexShader, /modelViewMatrix \* instanceMatrix\[3\]/);
    assert.ok(near.geometry.getAttribute('aCrownLeaf'));
    assert.ok(near.geometry.getAttribute('aTreeSurface'));
    atlas = nearShader.uniforms.tPropLeafClusters.value;
    const progress = nearShader.uniforms.uWoodlandProgress;
    assert.equal(progress, oldShader.uniforms.uWoodlandProgress);
    ctx.settings.quality = 'medium';
    plugin.update(0, ctx);
    const ends = mesh => [...mesh.geometry.getAttribute('aWoodlandEnd').array.slice(0, 2)];
    assert.deepEqual(ends(near), [60, 46]);
    assert.deepEqual(ends(legacy), ends(near));
    plugin.update(WOODLAND_LOD.settleSeconds / 2, ctx);
    assert.equal(progress.value, 0.5);
    ctx.settings.quality = 'high';
    plugin.update(0, ctx);
    assert.deepEqual(ends(near), [53, 60], 'a new plan starts from the in-flight cutoff');
    assert.deepEqual(ends(legacy), ends(near));
    plugin.update(WOODLAND_LOD.settleSeconds, ctx);
    assert.equal(progress.value, 1);
    ctx.camera.position.y += 80;
    plugin.update(0, ctx);
    assert.ok(!near.visible && legacy.visible);
    assert.ok(legacy.geometry.getAttribute('aWoodlandEnd').array.slice(0, legacy.count * 2).every(end => end === 0));
    ctx.camera.position.y -= 80;
    plugin.update(0, ctx);
    assert.ok(near.visible);
    plugin.onTileRemoved('woodland');
    plugin.update(0, ctx);
    assert.ok(!near.visible && !legacy.visible);
  } finally { plugin.dispose(); }
  assert.ok(near.disposed && near.geometry.disposed && near.material.disposed && atlas.disposed);
});
