import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, PT, ROAD } from '../../shared/enums.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { build } from '../../client/landscape/build.js';
import { createLandscapePlugin } from '../../client/landscape/plugin.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { greeneryFeatures, greeneryFade, greeneryReach, greeneryTile, GREENERY_QUALITY,
  GREENERY_REFRESH, planGreenery, PLANT } from '../../client/landscape/greenery.js';
import { GREENERY_MESHES, GREENERY_TRIANGLES, GREENERY_VERTEX, greeneryInstance, greeneryMesh } from '../../client/landscape/greenery-mesh.js';
import { gardenSurface } from '../../client/landscape/rural-gardens.js';
import { contains } from '../../client/landscape/fields.js';
import { Group, THREE } from './scatter-scene.mjs';

const JUNE = 171 / 365;
// These tests pin the greenery layer and its shader without the ground-cover layer.
globalThis.PORTUGAL_GROUND_COVER = 0;
const eye = { zone: 0, e: 64, n: 64, h: 13.85 };
const terrain = { n: 2, heights: Float32Array.of(12, 12, 12, 12) };
const rectangle = (x, y, u, v) => Float32Array.of(x, y, u, y, u, v, x, v);
const total = groups => groups.reduce((n, batch) => n + batch.length, 0);

test('upper-tier shrub leaves keep the same batches and fit the clearance envelope', () => {
  for (const [index, base] of GREENERY_MESHES.entries()) {
    assert.equal(greeneryMesh(index, 'low'), base);
    assert.equal(greeneryMesh(index, 'medium'), base);
    if (![2, 8, 9].includes(index)) {
      assert.equal(greeneryMesh(index, 'high'), base);
      assert.equal(greeneryMesh(index, 'ultra'), base);
      continue;
    }
    const high = greeneryMesh(index, 'high');
    const ultra = greeneryMesh(index, 'ultra');
    assert.ok(high.length > base.length && high.length <= 2 * base.length);
    assert.ok(ultra.length > high.length && ultra.length <= 4 * base.length);
    for (const mesh of [high, ultra]) {
      const normals = new Set();
      let shadedFeet = 0;
      for (let i = 0; i < mesh.length; i += 10) {
        assert.ok(Math.hypot(mesh[i], mesh[i + 2]) < .74);
        if (mesh[i + 9] !== .375) continue;
        const [nx, ny, nz] = mesh.subarray(i + 3, i + 6);
        assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-6);
        normals.add([nx, ny, nz].join(','));
        if (mesh[i + 1] < .1 && mesh[i + 6] < .65) shadedFeet++;
      }
      assert.ok(normals.size > 24 && shadedFeet > 0);
    }
  }
});

function tile(lc, cover, biome = BIOME.MINHO, opts = {}) {
  const size = opts.size ?? 128;
  return greeneryTile({ zone: 0, level: 0, originX: opts.e ?? 0, originY: opts.n ?? 0, size, side: 1,
    biome, mask: Uint8Array.of(lc, cover, 0, 0), greenery: greeneryFeatures({ zone: 0, ...opts }) }, { terrain });
}

test('greenery roots and appearance are deterministic across tile order and anchor movement', () => {
  const left = tile(LC.GRASS, COVER.GRASS);
  const right = tile(LC.GRASS, COVER.GRASS, BIOME.MINHO, { e: 128 });
  const seam = { ...eye, e: 127 };
  const sorted = groups => groups.flat().sort((a, b) => a.e - b.e || a.n - b.n);
  const first = sorted(planGreenery([left, right], seam, 'high', JUNE));
  assert.deepEqual(first, sorted(planGreenery([right, left], seam, 'high', JUNE)));
  assert.equal(new Set(first.map(p => p.e + '/' + p.n)).size, first.length);
  const keys = new Map(first.map(p => [p.hash, p]));
  const moved = sorted(planGreenery([left, right], { ...seam, e: 129 }, 'high', JUNE));
  assert.ok(moved.some(p => p.e < 128) && moved.some(p => p.e > 128));
  const common = moved.filter(p => p.distance2 < 20 ** 2);
  assert.ok(common.length > 500);
  for (const p of common) {
    const { distance2, reach, ...previous } = keys.get(p.hash);
    const { distance2: movedDistance, reach: movedReach, ...current } = p;
    assert.deepEqual(current, previous);
    if (!p.fine) {
      assert.equal(greeneryFade(Math.sqrt(distance2), reach), 1);
      assert.equal(greeneryFade(Math.sqrt(movedDistance), movedReach), 1);
    }
  }
});

test('mown lawns, lush pastures and sparse southern verges have distinct height and density', () => {
  const lawn = planGreenery([tile(LC.PARK, COVER.GRASS)], eye, 'high', JUNE);
  const pasture = planGreenery([tile(LC.GRASS, COVER.GRASS, BIOME.AZORES)], eye, 'high', JUNE);
  const verge = planGreenery([tile(LC.GRASS, COVER.GRASS, BIOME.ALGARVE)], eye, 'high', JUNE);
  const summer = planGreenery([tile(LC.CORK_OAK, COVER.MONTADO, BIOME.ALENTEJO)], eye, 'high', JUNE);
  assert.ok(lawn[0].length > 4200 && lawn[0].every(p => p.kind === PLANT.LAWN && p.height < .12));
  assert.ok(pasture[0].length > 1.65 * verge[0].length &&
    pasture[0].every(p => p.kind === PLANT.LUSH && p.height >= .12 && p.height < .33));
  assert.ok(verge[0].every(p => p.kind === PLANT.VERGE));
  assert.ok(summer[0].every(p => p.kind === PLANT.DRY));
});

test('mapped footprints, water, paths and crops exclude greenery', () => {
  const house = rectangle(44, 44, 55, 55), pool = rectangle(75, 43, 82, 57);
  const crop = rectangle(68, 74, 86, 93);
  const areas = [{ cls: AREA.WATER, rings: [pool] }, { cls: AREA.FARMLAND, rings: [crop] }];
  const pts = [0, 68, 128, 68];
  const roads = [{ cls: ROAD.FOOTWAY, width: 3, pts }];
  const options = { areas, roads, buildings: [{ ring: house }], points: [{ kind: PT.TREE, x: 63, y: 58 }] };
  const lawn = planGreenery([tile(LC.PARK, COVER.GRASS, BIOME.DEFAULT, options)], eye, 'high', JUNE);
  for (const p of lawn.flat()) {
    assert.ok(!contains([house], p.e, p.n) && !contains([pool], p.e, p.n));
    assert.ok(Math.abs(p.n - 68) >= 2.04);
    assert.ok(Math.hypot(p.e - 63, p.n - 58) >= .32);
  }
  assert.equal(lawn[2].length, 0);
  assert.ok(lawn[1].every(p => !p.bed));
  for (const [lc, cover] of [[LC.FARMLAND, COVER.WHEAT], [LC.WATER, COVER.NONE], [LC.VINEYARD, COVER.TERRACE]]) {
    assert.equal(total(planGreenery([tile(lc, cover)], eye, 'high', JUNE)), 0);
  }
  const pasture = planGreenery([tile(LC.GRASS, COVER.GRASS, BIOME.DEFAULT, { areas })], eye, 'high', JUNE);
  assert.ok(pasture.flat().every(p => !contains([crop], p.e, p.n)));
});

test('formal flowers use mapped beds, separate stems and an exposed soil surface with a low edge', () => {
  const ring = Float32Array.of(59, 57, 64, 56, 70, 59, 71, 65, 66, 70, 60, 68, 57, 63);
  const mapped = { cls: AREA.GRASS, id: 1303727349, rings: [ring] };
  const garden = tile(LC.PARK, COVER.GRASS, BIOME.DEFAULT, { areas: [mapped] });
  const untagged = tile(LC.PARK, COVER.GRASS, BIOME.DEFAULT, { areas: [{ ...mapped, id: 42 }] });
  const groups = planGreenery([garden], eye, 'high', JUNE);
  const flowers = groups[1].filter(p => p.bed);
  assert.ok(flowers.length >= 50);
  assert.ok(flowers.every(p => contains([ring], p.e, p.n) && p.width < .5));
  assert.ok(new Set(flowers.map(p => p.kind)).size === 3);
  assert.ok(Math.max(...flowers.map(p => p.height)) - Math.min(...flowers.map(p => p.height)) > .2);
  assert.ok(groups[0].every(p => !contains([ring], p.e, p.n)));
  assert.equal(groups[2].length, 0);
  assert.equal(planGreenery([untagged], eye, 'high', JUNE)[1].filter(p => p.bed).length, 0);
  // The bed shares the flower geometry. Every triangle has a leaf, stem or
  // petal silhouette. There are no ground-level walls in the plant mesh.
  const mesh = GREENERY_MESHES[1];
  for (let i = 0; i < mesh.length; i += 30) {
    const height = [mesh[i + 1], mesh[i + 11], mesh[i + 21]];
    assert.ok(Math.max(...height) >= .21);
    if (!mesh[i + 9]) assert.ok(Math.min(...height) === 0);
  }
  const heights = [], surface = gardenSurface([garden], eye);
  for (let i = 0; i < surface.length; i += 10) {
    heights.push(surface[i + 1]);
    assert.ok(surface[i + 6] > surface[i + 7] && surface[i + 7] > surface[i + 8]);
  }
  assert.ok(heights.some(y => Math.abs(y - 12.045) < .001));
  assert.ok(heights.some(y => y >= 12.09) && heights.every(y => y <= 12.123));
  assert.equal(gardenSurface([untagged], eye).length, 0);
});

test('near-camera density has a floor in lush pasture, humid woods and dry verges', () => {
  for (const [site, floor] of [
    [tile(LC.GRASS, COVER.GRASS, BIOME.AZORES), 3],
    [tile(LC.FOREST_MIXED, COVER.HUMID_FOREST, BIOME.MINHO), 1.6],
    [tile(LC.GRASS, COVER.GRASS, BIOME.ALGARVE), 1.3],
  ]) {
    const radius = 10;
    const near = planGreenery([site], eye, 'high', JUNE)[0]
      .filter(p => (p.e - eye.e) ** 2 + (p.n - eye.n) ** 2 <= radius ** 2);
    assert.ok(near.length > floor * Math.PI * radius ** 2);
    assert.ok(near.filter(p => p.fine).length > near.filter(p => !p.fine).length);
    assert.ok(near.filter(p => p.fine).every(p => p.height < .24));
  }
});

test('flowers follow season and humid woods admit ferns', () => {
  const lawn = tile(LC.PARK, COVER.GRASS);
  const flowers = planGreenery([lawn], eye, 'high', JUNE)[1];
  assert.ok(flowers.some(p => p.kind === PLANT.DAISY) && flowers.some(p => p.kind === PLANT.CLOVER));
  assert.equal(planGreenery([lawn], eye, 'high', .03)[1].length, 0);
  const humid = tile(LC.FOREST_MIXED, COVER.HUMID_FOREST, BIOME.MADEIRA);
  assert.ok(planGreenery([humid], eye, 'high', JUNE)[3].some(p => p.kind === PLANT.FERN));
  const south = planGreenery([tile(LC.GRASS, COVER.GRASS, BIOME.ALENTEJO)], eye, 'high', JUNE)[2];
  assert.ok(south.some(p => p.kind === PLANT.ROCKROSE) && south.some(p => p.kind === PLANT.LAVENDER));
});

test('distance fades smoothly and all quality levels respect the instance and geometry caps', () => {
  let previous = 0;
  for (const quality of ['low', 'medium', 'high']) {
    const reach = greeneryReach(quality, .49);
    assert.ok(reach >= GREENERY_QUALITY[quality].near && reach <= GREENERY_QUALITY[quality].far);
    const fade = [reach - 13, reach - 11, reach - 7, reach - 3, reach, reach + 6]
      .map(d => greeneryFade(d, reach));
    assert.equal(fade[0], 1);
    assert.equal(fade.at(-1), 0);
    assert.ok(fade.every((v, i) => !i || v <= fade[i - 1]));
    const group = planGreenery([tile(LC.GRASS, COVER.GRASS)], eye, quality, JUNE);
    assert.ok(total(group) > previous);
    previous = total(group);
    const limits = GREENERY_QUALITY[quality].limits;
    for (const [i, batch] of group.entries()) {
      assert.ok(batch.length <= limits[i] && batch.every(p => p.distance2 <= (p.reach + GREENERY_REFRESH + .001) ** 2));
    }
    assert.ok(group.reduce((sum, batch, i) => sum + batch.length * GREENERY_TRIANGLES[i], 0) <= (quality === 'high' ? 380000 : 190000)); // Rebased to quality-budgets policy (W355 tiers1)
  }
  assert.match(GREENERY_VERTEX, /smoothstep\(growth\.x - 13\.0, growth\.x, distance\(grEye, root\)\)/);
  const forest = planGreenery([tile(LC.FOREST_MIXED, COVER.HUMID_FOREST, BIOME.MADEIRA)], eye, 'high', JUNE)[3];
  assert.equal(forest.length, GREENERY_QUALITY.high.limits[3]);
  assert.equal(greeneryFade(Math.sqrt(forest.at(-1).distance2) - GREENERY_REFRESH, forest.at(-1).reach), 0);
  assert.equal(total(planGreenery([tile(LC.GRASS, COVER.GRASS)], { ...eye, h: 150 }, 'high', JUNE)), 0);
});

test('landscape streams greenery through instanced meshes and releases them on removal or disposal', () => {
  const scene = new Group();
  const uniforms = { uSeason: { value: JUNE }, uTime: { value: 2 }, uWindSpeed: { value: 6 } };
  const ctx = { THREE, scene, uniforms, services: {}, settings: { quality: 'high' },
    player: { zone: 0 }, origin: new FloatingOrigin(eye.e, eye.n), camera: { position: { x: 0, y: eye.h, z: 0 } } };
  const plugin = createLandscapePlugin();
  plugin.init(ctx);
  const landcover = { n: 4, cls: new Uint8Array(16).fill(LC.PARK) };
  const input = { size: 128, x: 0, y: 0, zone: 0, level: 0, landcover, terrain,
    roads: [{ cls: ROAD.FOOTWAY, width: 1.5, pts: [12, 40, 100, 40] }] };
  const data = build(input).data;
  assert.ok(data.greenery.lines.length);
  const payload = { terrain, landcover, plugins: { landscape: data } };
  try {
    plugin.onTileAdded('lawn', new Group(), payload);
    plugin.update(0, ctx);
    const root = scene.children.find(group => group.name === 'landscape.greenery');
    const stats = ctx.services.landscape.greeneryStats();
    assert.ok(stats.plants > 1000 && stats.draws <= 4 && stats.triangles <= 380000); // Rebased to quality-budgets policy (W355 tiers1)
    const mesh = root.children.find(m => m.count > 0);
    assert.ok(mesh.isInstancedMesh);
    const shader = { uniforms: {}, vertexShader: '#include <color_vertex>\n#include <begin_vertex>' };
    mesh.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.grTime, uniforms.uTime);
    assert.equal(shader.uniforms.grWindSpeed, uniforms.uWindSpeed);
    assert.match(shader.vertexShader, /grShape\(position, instanceMatrix/);
    const site = planGreenery([greeneryTile(data, payload)], eye, 'high', JUNE)[0][0];
    const expected = greeneryInstance(site, eye);
    assert.deepEqual(mesh.instanceMatrix.array.slice(0, 16), Float32Array.from(expected.matrix));
    ctx.settings.quality = 'low';
    plugin.update(0, ctx);
    assert.ok(ctx.services.landscape.greeneryStats().plants < stats.plants);
    plugin.onTileRemoved('lawn');
    plugin.update(0, ctx);
    assert.ok(root.children.every(m => m.count === 0));
  } finally {
    plugin.dispose();
  }
  assert.ok(!scene.children.some(group => group.name === 'landscape.greenery'));
});

