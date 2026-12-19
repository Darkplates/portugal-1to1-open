// A 100 m triangle whose shortest altitude is 1 cm or less is a sliver,
// regardless of its orientation. Intentional rails and trim remain meshes.
export const LONG_TRIANGLE_M = 80;
export const SLIVER_RATIO = 1e-4;

const subtract = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = ([x, y, z], [u, v, w]) => [y*w - z*v, z*u - x*w, x*v - y*u];
const length = v => Math.hypot(...v);

export function triangleShape(a, b, c) {
  const u = subtract(b, a), v = subtract(c, a);
  const edge = Math.max(length(u), length(v), length(subtract(c, b)));
  const normal = cross(u, v);
  return { edge, normal, ratio: edge ? length(normal) / (edge * edge) : 0 };
}

function isSliver(shape) {
  return shape.edge > LONG_TRIANGLE_M && shape.ratio < SLIVER_RATIO;
}

// Keep all surveyed vertices and boundary edges. Replace only a poor
// internal diagonal shared by two coplanar, consistently wound triangles.
export function improveLongTriangles(positions, uvs) {
  const candidates = [];
  for (let i = 0; i < positions.length; i += 9) {
    // Test the longest edge before allocating the triangle and its normal.
    const ab = Math.hypot(positions[i] - positions[i+3], positions[i+1] - positions[i+4], positions[i+2] - positions[i+5]);
    const bc = Math.hypot(positions[i+3] - positions[i+6], positions[i+4] - positions[i+7], positions[i+5] - positions[i+8]);
    const ca = Math.hypot(positions[i+6] - positions[i], positions[i+7] - positions[i+1], positions[i+8] - positions[i+2]);
    if (Math.max(ab, bc, ca) <= LONG_TRIANGLE_M) continue;
    if (isSliver(triangleShape(positions.slice(i, i+3), positions.slice(i+3, i+6), positions.slice(i+6, i+9))))
      candidates.push(i / 9);
  }
  if (!candidates.length) return;

  const triangles = Array.from({ length: positions.length / 9 }, (_, i) =>
    [0, 1, 2].map(j => ({
      point: positions.slice(i*9 + j*3, i*9 + j*3 + 3),
      uv: uvs.slice(i*6 + j*2, i*6 + j*2 + 2),
    })));
  const keyOf = ({ point }) => point.map(v => Math.round(v * 1e6)).join(',');
  function edgeKey(a, b) {
    const first = keyOf(a), second = keyOf(b);
    return first < second ? first + '|' + second : second + '|' + first;
  }
  const adjacent = new Map();
  function update(i, add) {
    for (let j = 0; j < 3; j++) {
      const t = triangles[i], key = edgeKey(t[j], t[(j+1)%3]);
      if (add) {
        if (!adjacent.has(key)) adjacent.set(key, new Set());
        adjacent.get(key).add(i);
      } else adjacent.get(key)?.delete(i);
    }
  }
  triangles.forEach((_, i) => update(i, true));

  for (const i of candidates) {
    const current = triangles[i], shape = triangleShape(...current.map(v => v.point));
    if (!isSliver(shape)) continue;
    const normal = shape.normal.map(v => v / length(shape.normal));
    let best;
    for (let j = 0; j < 3; j++) {
      const a = current[j], b = current[(j+1)%3], c = current[(j+2)%3];
      const neighbours = adjacent.get(edgeKey(a, b));
      if (neighbours?.size !== 2) continue;
      const k = [...neighbours].find(other => other !== i);
      const other = triangles[k];
      const edge = other.findIndex((v, s) => keyOf(v) === keyOf(b) && keyOf(other[(s+1)%3]) === keyOf(a));
      if (edge < 0) continue;
      const d = other[(edge+2)%3];
      if (Math.abs(dot(subtract(d.point, a.point), normal)) > .0001) continue;
      if (adjacent.get(edgeKey(c, d))?.size) continue;
      const first = [a, d, c], second = [d, b, c];
      const f = triangleShape(...first.map(v => v.point)), s = triangleShape(...second.map(v => v.point));
      if (dot(normal, f.normal) <= 0 || dot(normal, s.normal) <= 0) continue;
      const score = Math.min(f.ratio, s.ratio);
      if (score <= shape.ratio * 1.01) continue;
      if (!best || score > best.score) best = { k, first, second, score };
    }
    if (!best) continue;
    const { k, first, second } = best;
    update(i, false);
    update(k, false);
    triangles[i] = first;
    triangles[k] = second;
    for (const [index, t] of [[i, first], [k, second]]) {
      if (isSliver(triangleShape(...t.map(v => v.point)))) candidates.push(index);
    }
    update(i, true);
    update(k, true);
    for (const [index, t] of [[i, first], [k, second]]) for (let j = 0; j < 3; j++) {
      const { point, uv } = t[j];
      for (let k = 0; k < 3; k++) positions[index*9 + j*3 + k] = point[k];
      for (let k = 0; k < 2; k++) uvs[index*6 + j*2 + k] = uv[k];
    }
  }
}
