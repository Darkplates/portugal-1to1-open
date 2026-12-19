import assert from 'node:assert/strict';
import test from 'node:test';
import { HAIR, SKIN, WARDROBES } from '../../client/characters/appearance.js';
import { bakeImpostor } from '../../client/characters/impostor.js';
import { crowdLook } from '../../client/life/appearance.js';
import { crowdFeet, crowdKneeAngle, GAIT_PER_METRE, STANCE, WALK_STRIDE } from '../../client/life/crowd-gait.js';
import { crowdGeometry, SOLE_HEIGHT } from '../../client/life/crowd-geometry.js';
import { LifeModels } from '../../client/life/models.js';
import { THREE } from './three.mjs';

const lods = ['walkerNear', 'walkerMid', 'walkerFar'];

test('near crowd has a curved skull, face details, eight scalp meshes, hands and separate shoes', () => {
  const { attributes, index } = crowdGeometry(THREE, lods[0]);
  const points = Array.from({ length: attributes.position.count }, (_, i) => ({
    x: attributes.position.array[i * 3], y: attributes.position.array[i * 3 + 1],
    z: attributes.position.array[i * 3 + 2],
    tint: attributes.lifePartData.array[i * 4], joint: attributes.lifePartData.array[i * 4 + 1],
    style: attributes.lifePartData.array[i * 4 + 2],
  }));
  const head = points.filter(({ tint, y }) => tint === -1 && y > 1.71);
  assert.ok(head.length >= 24);
  assert.ok(new Set(head.map(({ x, z }) => Math.atan2(x, -z).toFixed(2))).size >= 10);
  assert.ok(points.some(({ y, tint }) => y > 1.44 && y < 1.46 && tint === -1));
  assert.equal(new Set(points.filter(({ tint }) => tint === 3).map(({ style }) => style)).size, 8);
  assert.ok(points.some(({ y, tint, z }) => y > 1.62 && y < 1.64 && tint === 18 && z < -.075));
  assert.ok(points.some(({ y, z }) => y > 1.60 && y < 1.62 && z < -.090));
  for (const sign of [-1, 1]) {
    assert.ok(points.filter(({ tint, joint }) => tint === -2 && joint === sign * 3).length >= 24);
    assert.ok(points.filter(({ y, joint }) => y < .05 && joint === sign * 2).length >= 16);
  }
  assert.ok(index.count / 3 <= 3000);
  assert.ok(Math.max(...[.84, 1.16].map(stature => Math.abs(.022 + SOLE_HEIGHT * stature))) < .004);
});

test('single-look and submitted triangle budgets hold, including wet batches', t => {
  for (const [lod, rasterBudget, submittedBudget] of [
    ['walkerNear', 2400, 3000], ['walkerMid', 800, 900], ['walkerFar', 240, 240],
  ]) {
    const { attributes, index, rainIndexCount } = crowdGeometry(THREE, lod, true);
    let maximum = 0;
    for (let style = 0; style < 8; style++) for (const wet of ['dry', 'hood', 'umbrella']) {
      let drawn = 0;
      const active = vertex => {
        const [tint, , tag] = attributes.lifePartData.array.subarray(vertex * 4, vertex * 4 + 3);
        if (tint === 3) return wet !== 'hood' && (tag === style || tag === (style < 4 ? 8 : 9));
        if (tint === 11 || tint === 13) return wet === 'umbrella';
        if (tint === 12) return wet === 'hood';
        return true;
      };
      for (let i = 0; i < index.count; i += 3) {
        if (active(index.array[i]) || active(index.array[i + 1]) || active(index.array[i + 2])) drawn++;
      }
      maximum = Math.max(maximum, drawn);
    }
    assert.ok(maximum <= rasterBudget);
    assert.ok(index.count / 3 <= submittedBudget);
    t.diagnostic(`${lod}: up to ${maximum} rasterised; ${(index.count - rainIndexCount) / 3} dry / ${index.count / 3} wet submitted`);
  }
});

test('stance knees stay nearly straight while the swing clears the floor across body widths', t => {
  const feet = new Float32Array(4);
  let worstMean = 0, stanceMax = 0, swingMin = Infinity, swingMax = 0;
  for (let width = .85; width <= 1.151; width += .025) {
    let count = 0, sum = 0, peak = 0;
    for (let i = 0; i < 2048; i++) {
      const cycle = crowdFeet(i / 2048 * 2 * Math.PI, width, feet);
      const degrees = crowdKneeAngle(cycle, feet, 0) * 180 / Math.PI;
      if (cycle <= STANCE) {
        sum += degrees;
        count++;
        stanceMax = Math.max(stanceMax, degrees);
      } else peak = Math.max(peak, degrees);
    }
    worstMean = Math.max(worstMean, sum / count);
    swingMin = Math.min(swingMin, peak);
    swingMax = Math.max(swingMax, peak);
  }
  assert.ok(worstMean <= 12 && stanceMax <= 20);
  assert.ok(swingMin >= 55 && swingMax <= 70);
  t.diagnostic(`Stance mean/max ${worstMean.toFixed(2)}°/${stanceMax.toFixed(2)}°, swing peak ${swingMin.toFixed(2)}°–${swingMax.toFixed(2)}°`);
});

test('stance soles travel less than 10 mm in world space at simulated walking speeds', t => {
  const feet = new Float32Array(4);
  let worst = 0;
  for (const width of [.85, 1, 1.16]) {
    for (const speed of [.19, .95, 1.5, 1.64]) {
      for (let side = 0; side < 2; side++) {
        let contact;
        for (let step = 0; step < 60; step++) {
          const time = (2 - side * .5 + step / 60 * STANCE) * WALK_STRIDE / speed;
          crowdFeet(time * speed * GAIT_PER_METRE, width, feet);
          const groundZ = feet[side * 2 + 1] * width - time * speed;
          contact ??= groundZ;
          worst = Math.max(worst, Math.abs(groundZ - contact));
          assert.ok(Math.abs(feet[side * 2]) < 1e-6);
        }
      }
    }
  }
  crowdFeet(0.79 * 2 * Math.PI, 1, feet);
  assert.ok(feet[0] > .10 && feet[2] === 0);
  assert.ok(worst < .01);
  t.diagnostic(`Maximum sampled stance displacement: ${(worst * 1000).toFixed(5)} mm`);
});

test('300 walkers share three batches and both LOD pairs use matching poses and complementary coverage', () => {
  const scene = new THREE.Group();
  const player = { e: 100, n: 0, h: 160 };
  const camera = { position: { x: 0, y: .9, z: 0 } };
  const models = new LifeModels({ THREE, scene, player, camera,
    origin: { e: 0, n: 0, local: (e, n, h) => [e, h, -n] } });
  const style = crowdLook({ wardrobe: 'commuter-warm', skin: 4, hair: 7, hairColor: 5 });
  assert.deepEqual([style.top, style.bottom, style.skin, style.hairstyle, style.hair],
    [WARDROBES['commuter-warm'].top, WARDROBES['commuter-warm'].bottom, SKIN[4], 7, HAIR[5]]);

  models.begin();
  const looks = Array.from({ length: 60 }, (_, i) =>
    crowdLook({ outfit: i % 11, hair: i % 8, skin: i % 8, build: i % 32, height: 150 + i % 45 }));
  for (const distance of [25, 75, 12, 45, 99]) {
    for (let i = 0; i < 60; i++) {
      models.putWalker({ e: distance, n: 0, h: 0 }, 0, i, 1.25, 1.4, looks[i]);
    }
  }
  models.end();
  const [near, mid, far] = lods.map(lod => models.batches.get(lod));
  assert.equal(near.mesh.material, mid.mesh.material);
  assert.equal(mid.mesh.material, far.mesh.material);
  assert.deepEqual([near, mid, far].map(({ mesh }) => [mesh.castShadow, mesh.receiveShadow]),
    [[true, true], [true, true], [false, true]]);
  assert.equal(models.stats().draws, 3);
  assert.equal(models.stats().instances, 420);
  assert.equal(models.stats().triangles, near.triangles * 120 + mid.triangles * 180 + far.triangles * 120);
  assert.equal(near.gait.array[2], .5);
  assert.equal(mid.gait.array[2], -.5);
  assert.equal(mid.gait.array[60 * 3 + 2], .5);
  assert.equal(far.gait.array[2], -.5);
  assert.deepEqual(near.feet.array.slice(0, 4), mid.feet.array.slice(0, 4));
  assert.deepEqual(mid.feet.array.slice(60 * 4, 61 * 4), far.feet.array.slice(0, 4));
  models.dispose();
});

function silhouette(lod, yaw) {
  const { attributes, index } = crowdGeometry(THREE, lod);
  const positions = attributes.position.array.slice(), colors = attributes.color.array;
  for (let i = 0; i < positions.length; i += 3) {
    const tint = attributes.lifePartData.array[i / 3 * 4];
    const style = attributes.lifePartData.array[i / 3 * 4 + 2];
    if (tint === 5 || tint === 16 || tint === 3 && style !== 2 && style !== 8) positions.fill(0, i, i + 3);
    const x = positions[i], z = positions[i + 2];
    positions[i] = x * Math.cos(yaw) - z * Math.sin(yaw);
    positions[i + 2] = z * Math.cos(yaw) + x * Math.sin(yaw);
  }
  const { pixels } = bakeImpostor({ positions, indices: index.array, colors }, 1.81);
  return pixels.filter((_, i) => i % 4 === 3);
}

test('near/mid and mid/far retain similar projected silhouettes through the crossfade', t => {
  const areas = [];
  for (let direction = 0; direction < 4; direction++) {
    const masks = lods.map(lod => silhouette(lod, direction * Math.PI / 8));
    for (let i = 1; i < masks.length; i++) {
      let a = 0, b = 0, overlap = 0;
      for (let p = 0; p < masks[i].length; p++) {
        a += Number(masks[i - 1][p] > 0);
        b += Number(masks[i][p] > 0);
        overlap += Number(masks[i - 1][p] > 0 && masks[i][p] > 0);
      }
      const ratio = Math.min(a, b) / Math.max(a, b);
      const intersection = overlap / (a + b - overlap);
      assert.ok(ratio > .86 && intersection > .81, `${lods[i]}: area ${ratio}, IoU ${intersection}`);
      areas.push(ratio);
    }
  }
  t.diagnostic(`Minimum silhouette area ratio: ${Math.min(...areas).toFixed(3)}`);
});
