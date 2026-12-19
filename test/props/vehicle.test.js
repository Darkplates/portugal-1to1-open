import assert from 'node:assert/strict';
import test from 'node:test';
import { CAR_BODIES, carBody, carPaint } from '../../client/props/vehicle-fleet.js';
import { createVehicleGeometry } from '../../client/props/vehicle-geometry.js';
import { linearRGB } from '../../client/props/catalog.js';
import { THREE } from '../life/three.mjs';

function vertices(geometry) {
  const { position, color, aPaint, aVehicleSurface } = geometry.attributes;
  return Array.from({ length: position.count }, (_, i) => ({
    xyz: position.array.subarray(i * 3, i * 3 + 3),
    color: color.array.subarray(i * 3, i * 3 + 3),
    paint: aPaint.array[i], surface: aVehicleSurface.array[i],
  }));
}

function silhouette(points, yaw, pitch) {
  const size = 160, mask = new Uint8Array(size ** 2), scale = 26;
  const screen = points.map(({ xyz: [x, y, z] }) => {
    const across = x * Math.cos(yaw) - z * Math.sin(yaw);
    const depth = z * Math.cos(yaw) + x * Math.sin(yaw);
    return [size / 2 + scale * across, size / 2 + scale * (y * Math.cos(pitch) - depth * Math.sin(pitch))];
  });
  const edge = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  for (let i = 0; i < screen.length; i += 3) {
    const [a, b, c] = screen.slice(i, i + 3);
    const orientation = Math.sign(edge(a, b, ...c));
    if (!orientation) continue;
    for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.floor(Math.max(a[1], b[1], c[1])); y++) {
      for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.floor(Math.max(a[0], b[0], c[0])); x++) {
        if (edge(a, b, x + .5, y + .5) * orientation >= 0 &&
            edge(b, c, x + .5, y + .5) * orientation >= 0 &&
            edge(c, a, x + .5, y + .5) * orientation >= 0) mask[y * size + x] = 1;
      }
    }
  }
  return mask;
}

test('a seeded fleet of 200 offers five body styles and neutral delivery vans', t => {
  const mix = new Map();
  for (let seed = 0; seed < 200; seed++) {
    const body = carBody(seed);
    assert.equal(body, carBody(seed));
    assert.equal(carPaint(seed, body), carPaint(seed, body));
    mix.set(body, (mix.get(body) ?? 0) + 1);
  }
  assert.equal(mix.size, 5);
  assert.ok(mix.get('hatchback') > mix.get('crossover'));
  assert.ok([...mix.values()].every(count => count >= 9));
  assert.ok(Array.from({ length: 200 }, (_, seed) => carPaint(seed, 'van')).filter(color => color === 0xe8e8e1).length >= 140);
  t.diagnostic(JSON.stringify(Object.fromEntries(mix)));
});

test('each near body has an open wheel arch, recessed tyres, divided glazing and shaped lenses', t => {
  const sizes = {};
  for (const [model, body] of Object.entries(CAR_BODIES)) {
    const points = vertices(createVehicleGeometry(THREE, model));
    const tyre = linearRGB(0x222326).map(Math.fround);
    const outerRubber = points.filter(({ xyz, color }) => xyz[0] > body.width * .4 &&
      tyre.every((channel, i) => channel === color[i]));
    assert.ok(outerRubber.length > 30);
    assert.ok(outerRubber.every(({ xyz: [x] }) => x <= body.width * .46));
    assert.equal(Math.min(...outerRubber.map(({ xyz }) => xyz[1])), 0);
    for (const axle of [-body.length * .305, body.length * (model === 'van' ? .32 : .305)]) {
      const crown = points.filter(({ xyz: [x, y, z], paint }) =>
        paint && x > body.width * .48 && Math.abs(z - axle) < .02 && y > body.tyre * 2 + .03);
      assert.ok(crown.some(({ xyz }) => xyz[1] < body.tyre * 2 + .07));
      assert.ok(!points.some(({ xyz: [x, y, z], paint }) =>
        paint && x > body.width * .47 && Math.abs(z - axle) < .15 && y < body.tyre * 2), model);
    }
    const glass = points.filter(({ xyz, surface }) => surface === 1 && xyz[0] > body.width * .39);
    assert.ok(glass.length >= (model === 'van' ? 6 : 12));
    assert.ok(glass.every(({ paint }) => paint === 0));
    assert.ok(points.some(({ surface }) => surface === 2));
    assert.ok(points.some(({ surface }) => surface === 3));
    sizes[model] = points.length / 3;
  }
  t.diagnostic(JSON.stringify(sizes));
});

test('the three LODs preserve car silhouette area across low and elevated angles', t => {
  let minRatio = 1, minOverlap = 1;
  let worst;
  for (const model of [...Object.keys(CAR_BODIES), 'taxiGreen', 'taxiBeige']) {
    const meshes = [0, 1, 2].map(lod => vertices(createVehicleGeometry(THREE, model, lod)));
    assert.ok(meshes[0].length > meshes[1].length && meshes[1].length > meshes[2].length);
    for (const yaw of [0, Math.PI / 6, Math.PI / 3, Math.PI / 2, Math.PI]) {
      for (const pitch of [0, .35]) {
        const masks = meshes.map(mesh => silhouette(mesh, yaw, pitch));
        for (let j = 1; j < masks.length; j++) {
          let a = 0, b = 0, intersection = 0;
          for (let i = 0; i < masks[j].length; i++) {
            a += masks[j - 1][i];
            b += masks[j][i];
            intersection += masks[j - 1][i] & masks[j][i];
          }
          const ratio = Math.min(a, b) / Math.max(a, b);
          if (ratio < minRatio) {
            minRatio = ratio;
            worst = { model, yaw, pitch, lod: j };
          }
          minOverlap = Math.min(minOverlap, intersection / (a + b - intersection));
        }
      }
    }
  }
  assert.ok(minRatio >= .93, `${minRatio} at ${JSON.stringify(worst)}`);
  assert.ok(minOverlap >= .90, minOverlap);
  t.diagnostic(`Minimum silhouette area ratio ${minRatio.toFixed(3)}, overlap ${minOverlap.toFixed(3)}`);
});
