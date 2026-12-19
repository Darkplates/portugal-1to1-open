import assert from 'node:assert/strict';
import test from 'node:test';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { ASHLAR_REPEAT, evoraAshlarMipmaps } from '../../client/landmarks/sul/evora-ashlar.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { patchMaterial } from '../../client/sky/chunks.js';
import { adapter as THREE, bounds3, measurePlan, meshStats, partsFor } from '../landmarks/elevations.mjs';

const id = 'se-de-evora';
const record = LANDMARKS.find(row => row.id === id);
const ctx = { THREE, settings: { quality: 'high' }, uniforms: { uNight: { value: 0 } } };

test('Évora retains its replacement frame, mapped silhouette and three active LOD budgets', () => {
  const root = createLandmark(id, ctx);
  try {
    assert.deepEqual(record.osmIds, [-1994209]);
    assert.equal(record.rotationDeg, 57.6);
    assert.deepEqual(root.levels.map(({ distance, hysteresis }) => [distance, hysteresis]),
      [[0, 0], [195, .10], [560, .10]]);
    assert.deepEqual(root.levels.map(({ object }) => object.visible), [true, false, false]);
    const materialByName = new Map();
    for (const [i, { object }] of root.levels.entries()) {
      const { triangles, draws } = meshStats(object);
      assert.ok(triangles <= [10404, 7000, 2300][i], `${triangles} triangles in tier ${i}`);
      assert.ok(draws <= [38, 33, 17][i], `${draws} draws in tier ${i}`);
      object.traverse(mesh => {
        if (!mesh.isMesh) return;
        const material = materialByName.get(mesh.material.name);
        if (material) assert.equal(material, mesh.material);
        materialByName.set(mesh.material.name, mesh.material);
      });
      const parts = partsFor(object, false);
      const { top } = bounds3(parts);
      assert.ok(Math.abs(top - record.heightM) <= .15);
      const rings = SURVEY[id].parts.main.rings.map(ring => ring.map(([x, z]) => [x, -z]));
      assert.ok(measurePlan(parts, rings).iou >= .94);
    }
    assert.equal(materialByName.size, 4);
  } finally { disposeLandmark(root); }
  assert.throws(() => createLandmark(id, ctx, 3), RangeError);
});

function capContains(triangles, x, y, z) {
  const cross = ([, y0, z0], [, y1, z1]) => (y1 - y0) * (z - z0) - (z1 - z0) * (y - y0);
  return triangles.some(([a, b, c]) => {
    if ([a, b, c].some(point => Math.abs(point[0] - x) > .001)) return false;
    const signs = [cross(a, b), cross(b, c), cross(c, a)];
    return signs.every(d => d >= -1e-8) || signs.every(d => d <= 1e-8);
  });
}

test('The north and south transept roses contain open petal lights and a separate central light', () => {
  const root = createLandmark(id, ctx, 0);
  try {
    const parts = partsFor(root);
    for (const [name, x, centerZ, radius, count, sign] of [
      ['north', -30.65, -9.75, 2.25, 8, -1], ['south', 10.55, -12.9, 2.68, 12, 1],
    ]) {
      const tracery = parts.find(part => part.name === `rose: ${name} tracery`);
      assert.ok(tracery);
      const faceX = x + sign * .29;
      assert.ok(!capContains(tracery.triangles, faceX, 19.2, centerZ));
      for (let i = 0; i < count; i++) {
        for (const angleOffset of [0, .5]) {
          const angle = 2 * Math.PI * (i + angleOffset) / count;
          const u = radius * .62 * Math.sin(angle), v = radius * .62 * Math.cos(angle);
          assert.equal(capContains(tracery.triangles, faceX, 19.2 + v, centerZ - sign * u), angleOffset === 0);
        }
      }
    }
    assert.equal(parts.filter(({ name }) => name.endsWith(' tracery')).length, 2);
  } finally { disposeLandmark(root); }
});

test('Évora ashlar uses staggered neutral joints, averaged mips and the composed flood and sky shaders', () => {
  const chain = evoraAshlarMipmaps();
  assert.deepEqual(chain.map(level => level.width), [256, 128, 64, 32, 16, 8, 4, 2, 1]);
  assert.equal(ASHLAR_REPEAT[1] / 8, .4);
  const { data } = chain[0];
  const at = (x, y) => data[(y * 256 + x) * 4];
  const meanRow = y => Array.from({ length: 256 }, (_, x) => at(x, y)).reduce((a, b) => a + b) / 256;
  for (let course = 0; course < 8; course++) assert.ok(meanRow(course * 32 + 16) - meanRow(course * 32) > 25);
  const joints = y => Array.from({ length: 256 }, (_, x) => x).filter(x => at(x, y) < 193);
  assert.ok(joints(16).length > 2);
  assert.ok(joints(16).filter(x => joints(48).includes(x)).length <= 2);
  for (let i = 0; i < data.length; i += 4) assert.equal(data[i], data[i + 2]);
  const root = createLandmark(id, { ...ctx, services: { sky: { patchMaterial: material => patchMaterial(material, ctx) } } }, 0);
  try {
    let ashlar;
    root.traverse(mesh => { if (mesh.material?.name === 'landmarks-sul.evoraAshlar') ashlar = mesh.material; });
    const shader = { uniforms: {}, vertexShader: '#include <project_vertex>',
      fragmentShader: '#include <map_fragment>\n#include <emissivemap_fragment>' };
    ashlar.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /vEvoraCourseHeight = \(modelMatrix \* landmarkPosition\)\.y - uLandmarkBase;/);
    assert.match(shader.fragmentShader, /texture2D\(map, evoraUV\)/);
    assert.equal(shader.uniforms.uLandmarkNight, ctx.uniforms.uNight);
    assert.match(ashlar.customProgramCacheKey(), /evora-ashlar/);
  } finally { disposeLandmark(root); }
});
