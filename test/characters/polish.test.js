import test from 'node:test';
import assert from 'node:assert/strict';
import { FACE_SHAPES, HAIRSTYLES, OUTFITS, seededAppearance } from '../../client/characters/appearance.js';
import { buildHumanoid } from '../../client/characters/geometry.js';

test('all creator face, hair and outfit tuples have exact skin weights across slider ranges', t => {
  let count = 0, near = 0, mid = 0;
  for (const outfit of OUTFITS.keys()) for (const hair of HAIRSTYLES.keys()) for (const face of FACE_SHAPES.keys()) {
    const i = count++;
    const appearance = { ...seededAppearance(i, outfit), hair, face, height: 145 + i % 64,
      skin: i % 8, hairColor: (i >> 3) % 8, age: i % 32, build: (13 * i) % 32, frame: (i >> 2) % 16 };
    const mesh = buildHumanoid(appearance);
    const proxy = buildHumanoid(appearance, 'mid');
    near = Math.max(near, mesh.indices.length / 3);
    mid = Math.max(mid, proxy.indices.length / 3);
    for (const { positions, skinWeight: w } of [mesh, proxy]) {
      assert.ok(positions.every(Number.isFinite));
      for (let j = 0; j < w.length; j += 4) {
        assert.equal(w[j] + w[j + 1] + w[j + 2] + w[j + 3], 1);
        assert.ok(w[j] >= 0 && w[j + 1] >= 0);
      }
    }
  }
  assert.ok(near <= 5548 && mid <= 2274);
  t.diagnostic(JSON.stringify({ count, near, mid }));
});

// Check the actual silhouette along the gaze axis, including hair and hats.
function frontDepth({ positions: p, indices }, x, y) {
  let front = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1];
    const det = ux * vy - uy * vx;
    if (det >= 0) continue;
    const u = ((x - p[a]) * vy - (y - p[a + 1]) * vx) / det;
    const v = (ux * (y - p[a + 1]) - uy * (x - p[a])) / det;
    if (u >= 0 && v >= 0 && u + v <= 1) {
      front = Math.min(front, (1 - u - v) * p[a + 2] + u * p[b + 2] + v * p[c + 2]);
    }
  }
  return front;
}

test('both pupils remain visible under all creator hairstyles and face shapes', () => {
  for (const hair of HAIRSTYLES.keys()) for (const face of FACE_SHAPES.keys()) {
    const mesh = buildHumanoid({ ...seededAppearance(125 + face, 7), hair, face, height: 175 });
    const { colors, positions } = mesh;
    let eyes = 0;
    const red = ((0x21 / 255 + 0.055) / 1.055) ** 2.4;
    for (let i = 0; i < colors.length; i += 3) {
      if (Math.abs(colors[i] - red) > 1e-7 || positions[i + 1] < 1.6 || positions[i + 1] > 1.62) continue;
      const z = frontDepth(mesh, positions[i], positions[i + 1]);
      assert.ok(Math.abs(z - positions[i + 2]) < 0.0001, JSON.stringify({ face, hair, z }));
      eyes++;
      i += 8 * 3; // Skip the eight perimeter points of this pupil.
    }
    assert.equal(eyes, 2);
  }
});

// Evaluate linear blend skinning in bind space. Apply child rotations before ancestors.
function deform(mesh, rotations) {
  const { positions, skinIndex, skinWeight, bones } = mesh;
  const result = new Float64Array(positions.length);
  for (let i = 0; i < positions.length / 3; i++) {
    for (let j = i * 4; j < i * 4 + 4; j++) {
      const weight = skinWeight[j];
      if (!weight) continue;
      const point = positions.slice(i * 3, i * 3 + 3);
      for (let b = skinIndex[j]; b >= 0; b = bones[b].parent) {
        const { name, position: pivot } = bones[b];
        if (!rotations[name]) continue;
        const [u, v, angle] = rotations[name];
        const x = point[u] - pivot[u], y = point[v] - pivot[v];
        point[u] = pivot[u] + x * Math.cos(angle) - y * Math.sin(angle);
        point[v] = pivot[v] + y * Math.cos(angle) + x * Math.sin(angle);
      }
      for (let k = 0; k < 3; k++) result[3 * i + k] += weight * point[k];
    }
  }
  return result;
}

function distance(p, i, j) {
  return Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1], p[i + 2] - p[j + 2]);
}

test('raised arms, bent elbows, wrists and deeply flexed knees retain bounded edges and joint coverage', t => {
  let stretch = 0, gap = 0;
  for (const outfit of [0, 2, 4, 6]) for (const build of [0, 31]) {
    const mesh = buildHumanoid({ ...seededAppearance(25, outfit), height: 175, build });
    const { indices, positions, bones, skinIndex, skinWeight } = mesh;
    for (const side of ['L', 'R']) {
      const sign = side === 'R' ? -1 : 1;
      const posed = deform(mesh, {
        ['arm' + side]: [0, 1, sign * 1.63], ['forearm' + side]: [1, 2, 1.55],
        ['hand' + side]: [0, 1, sign * 0.71], ['index' + side]: [1, 2, 1.32],
        ['thigh' + side]: [1, 2, 1.35], ['shin' + side]: [1, 2, -2.05],
      });
      assert.ok(posed.every(v => Number.isFinite(v) && Math.abs(v) < 2.3));
      for (let i = 0; i < indices.length; i++) {
        const a = indices[i] * 3, b = indices[i % 3 === 2 ? i - 2 : i + 1] * 3;
        stretch = Math.max(stretch, distance(posed, a, b) / distance(positions, a, b));
      }
      // Separate shoulder and sleeve surfaces must still meet after abduction.
      const shoulder = bones.findIndex(b => b.name === 'arm' + side);
      const chest = bones.findIndex(b => b.name === 'chest');
      const points = joint => {
        const result = [];
        for (let i = 0; i < skinIndex.length; i++) {
          if (skinIndex[i] === joint && skinWeight[i] > 0.9) result.push((i >> 2) * 3);
        }
        return result;
      };
      const torso = points(chest);
      let closest = Infinity;
      for (const a of points(shoulder)) for (const b of torso) closest = Math.min(closest, distance(posed, a, b));
      gap = Math.max(gap, closest);
    }
  }
  t.diagnostic(JSON.stringify({ stretch, gap }));
  assert.ok(stretch < 2);
  assert.ok(gap < 0.04);
});
