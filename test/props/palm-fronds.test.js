import assert from 'node:assert/strict';
import test from 'node:test';
import { PALM_FRONDS, palmFrondsEnabled } from '../../client/props/palm-fronds.js';
import { Mesh } from '../../client/props/mesh.js';
import { TREES } from '../../client/props/trees.js';

function build(detail, far = false) {
  const mesh = new Mesh();
  TREES.palm(mesh, far, detail);
  return mesh;
}

function withSwitch(value, run) {
  globalThis.PORTUGAL_PALM_FRONDS = value;
  try { return run(); } finally { delete globalThis.PORTUGAL_PALM_FRONDS; }
}

const triangles = mesh => mesh.paint.length / 3;

test('feather palm replaces the star crown only on High and Ultra near models', () => {
  assert.ok(palmFrondsEnabled());
  assert.equal(withSwitch(0, palmFrondsEnabled), false);
  const base = build(0);
  const legacyHigh = withSwitch(0, () => build(1));
  assert.deepEqual(legacyHigh, withSwitch(0, () => build(1)));
  assert.deepEqual(build(0, true), withSwitch(0, () => build(0, true)));
  assert.deepEqual(build(1, true), withSwitch(0, () => build(1, true)));
  assert.deepEqual(base, withSwitch(0, () => build(0)));
  const high = build(1), ultra = build(2);
  assert.notDeepEqual(high, legacyHigh);
  assert.ok(triangles(high) > triangles(base) && triangles(ultra) > triangles(high));
  // Carded street trees spend about 1 050 to 1 250 triangles on High; the palm stays below that.
  assert.ok(triangles(high) <= 1000 && triangles(ultra) <= 1600, `${triangles(high)} ${triangles(ultra)}`);
  assert.ok(PALM_FRONDS.ultra.fronds > PALM_FRONDS.high.fronds);
});

test('palm leaflets are double-sided and the crown sits on the trunk', () => {
  for (const detail of [1, 2]) {
    const mesh = build(detail);
    const { positions, normals } = mesh;
    assert.ok(positions.every(Number.isFinite) && normals.every(Number.isFinite));
    let up = 0, down = 0, top = 0, reach = 0;
    for (let i = 0; i < positions.length; i += 3) {
      if (normals[i + 1] > 0.2) up++;
      if (normals[i + 1] < -0.2) down++;
      top = Math.max(top, positions[i + 1]);
      reach = Math.max(reach, Math.hypot(positions[i], positions[i + 2]));
    }
    assert.ok(up > 0 && down > 0 && Math.abs(up - down) / (up + down) < 0.25, `${up} ${down}`);
    assert.ok(top > PALM_FRONDS.top && top < PALM_FRONDS.top + 3.5, String(top));
    assert.ok(reach > 2.5 && reach < 4.5, String(reach));
  }
});
