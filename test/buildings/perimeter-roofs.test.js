import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BF, ROOF } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { signedArea, triangulateRings } from '../../client/buildings/polygon.js';
import { perimeterRoof, perimeterRoofEnabled, pitchedRoof } from '../../client/buildings/roofs.js';
import { building } from './fixture.js';

const EAVE = 10, RISE = 3;
const L = [[0, 0], [20, 0], [20, 8], [8, 8], [8, 18], [0, 18]];
const BLOCK = [[0, 0], [30, 0], [30, 24], [0, 24]];
const COURT = [[10, 8], [10, 16], [20, 16], [20, 8]];   // clockwise, as the builder passes courtyards

function roof(outer, holes = [], shape = ROOF.HIPPED) {
  return perimeterRoof(outer, holes, triangulateRings(outer, holes), shape, EAVE, RISE);
}

// Faces that meet on a ridge may share a strip a micrometre wide.
const AREA = 1e-3;

function planArea(faces) {
  return faces.reduce((sum, face) => sum + Math.abs(signedArea(face)), 0);
}

function close(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
}

function flat(points) {
  return Float32Array.from(points.flat());
}

test('a notched block, which the convex fitter refuses, is roofed to every eave with a valley at its inner corner', () => {
  assert.equal(pitchedRoof(L, ROOF.HIPPED, -1, EAVE, RISE, false), null);
  const result = roof(L);
  close(planArea(result.faces), 20 * 8 + 8 * 10, AREA);
  for (const face of result.faces) {
    assert.ok(face.length >= 3);
    for (const [x, y, h] of face) {
      assert.ok(h >= EAVE - 1e-9 && h <= EAVE + RISE + 1e-9);
      close(h, result.heightAt([x, y]), 1e-5);
    }
  }
  // Both wings are eight metres deep: each has its ridge four metres in, at the full rise.
  close(result.heightAt([14, 4]), EAVE + RISE);
  close(result.heightAt([4, 13]), EAVE + RISE);
  for (const p of [[14, 0], [20, 4], [14, 8], [8, 13], [0, 9], [4, 18]]) close(result.heightAt(p), EAVE);
  // Half-way from eave to ridge the roof is at half its rise.
  close(result.heightAt([14, 2]), EAVE + RISE * .5);
  close(result.heightAt([14, 6]), EAVE + RISE * .5);
  // The valley runs from the inner corner to where the two ridges meet, rising all the way.
  close(result.heightAt([8, 8]), EAVE);
  close(result.heightAt([6, 6]), EAVE + RISE * .5);
  close(result.heightAt([4, 4]), EAVE + RISE);
  // Across the valley the roof rises on both sides.
  assert.ok(result.heightAt([7, 5]) > result.heightAt([6, 6]) - 1e-9);
  assert.ok(result.heightAt([5, 7]) > result.heightAt([6, 6]) - 1e-9);
  assert.equal(result.walls, null);
});

test('a block around a courtyard falls to the street and to the court from a ridge along each wing', () => {
  const result = roof(BLOCK, [COURT]);
  close(planArea(result.faces), 30 * 24 - 10 * 8, AREA);
  // Wings are eight and ten metres deep: the shallower sets the pitch, the deeper reaches the top.
  close(result.heightAt([5, 12]), EAVE + RISE);
  close(result.heightAt([25, 12]), EAVE + RISE);
  close(result.heightAt([15, 4]), EAVE + RISE * .8);
  for (const p of [[15, 0], [0, 12], [30, 12], [15, 24], [10, 12], [20, 12], [15, 8], [15, 16]]) {
    close(result.heightAt(p), EAVE);
  }
  for (const face of result.faces) {
    const [cx, cy] = face.reduce(([x, y], p) => [x + p[0] / face.length, y + p[1] / face.length], [0, 0]);
    assert.ok(!(cx > 10 && cx < 20 && cy > 8 && cy < 16), 'the courtyard stays open');
  }
});

test('a perimeter mansard breaks from a steep lower slope to a shallow upper one', () => {
  const result = roof(L, [], ROOF.MANSARD);
  close(planArea(result.faces), 240, AREA);
  const low = result.heightAt([14, .5]) - EAVE, high = EAVE + RISE - result.heightAt([14, 3.5]);
  assert.ok(low / .5 > 2 * high / .5, 'the lower slope is the steeper');
  close(result.heightAt([14, 4]), EAVE + RISE);
  // No face straddles the break: every face is a plane.
  for (const face of result.faces) {
    const [a, b, c] = face;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const p of face) close(n[0] * (p[0] - a[0]) + n[1] * (p[1] - a[1]) + n[2] * (p[2] - a[2]), 0, 1e-6);
  }
});

test('one straight front mapped as several nearly parallel walls leaves no gap', () => {
  // A real Baixa footprint: four of its walls are one front, bent by a few thousandths of a radian.
  const ring = [[0, 0], [1.33, -4.35], [2.08, -6.84], [5.53, -17.7], [9.58, -16.5], [13.63, -15.3],
    [17.68, -14.09], [21.73, -12.89], [16.29, 4.94], [1.77, .53]];
  const result = roof(ring);
  close(planArea(result.faces), signedArea(ring), signedArea(ring) * 1e-4);
});

test('flat, single-pitch and round shapes, and a roof without rise, are left to the other fitters', () => {
  for (const shape of [ROOF.FLAT, ROOF.SKILLION, ROOF.PYRAMIDAL, ROOF.DOME, ROOF.SAWTOOTH]) {
    assert.equal(roof(L, [], shape), null);
  }
  assert.equal(perimeterRoof(L, [], triangulateRings(L, []), ROOF.HIPPED, EAVE, 0), null);
  assert.equal(perimeterRoof(L, [], null, ROOF.HIPPED, EAVE, RISE), null);
});

test('only High and Ultra build perimeter roofs, and the switches turn them off', () => {
  assert.equal(perimeterRoofEnabled({ quality: 'high' }), true);
  assert.equal(perimeterRoofEnabled({ quality: 'ultra' }), true);
  for (const quality of ['low', 'medium', undefined]) assert.equal(perimeterRoofEnabled({ quality }), false);
  assert.equal(perimeterRoofEnabled({ quality: 'high', perimeterRoofs: false }), false);
  globalThis.PORTUGAL_PERIMETER_ROOFS = 0;
  try {
    assert.equal(perimeterRoofEnabled({ quality: 'ultra' }), false);
  } finally { delete globalThis.PORTUGAL_PERIMETER_ROOFS; }
});

test('a notched old block is tiled to a ridge on High and Ultra and keeps its deck on Low and Medium', () => {
  const record = building({ ring: flat(L), flags: BF.HISTORIC });
  const tile = () => ({ zone: 0, x: 0, y: 0, level: 0, size: 512, originX: 0, originY: 0, buildings: [{ ...record }] });
  const top = meshes => {
    let y = -Infinity;
    for (const mesh of meshes) {
      if (mesh.key !== 'bld.roof.tile') continue;
      for (let i = 1; i < mesh.positions.length; i += 3) y = Math.max(y, mesh.positions[i]);
    }
    return y;
  };
  const build = opts => buildBuildings(tile(), { detail: 1, infillPlan: [], ...opts });
  const ridge = record.groundZ + record.height;
  for (const quality of ['high', 'ultra']) {
    const rich = build({ quality });
    close(top(rich), ridge, .05);
    const off = build({ quality, perimeterRoofs: false });
    assert.notDeepEqual(rich, off);
    globalThis.PORTUGAL_PERIMETER_ROOFS = 0;
    try {
      assert.deepEqual(build({ quality }), off);
    } finally { delete globalThis.PORTUGAL_PERIMETER_ROOFS; }
  }
  for (const quality of ['low', 'medium']) {
    assert.deepEqual(build({ quality }), build({ quality, perimeterRoofs: false }));
  }
});
