import { COVER } from './biomes.js';

// Marching triangles split even a straight row every few metres. Join
// directed uphill-right edges at the same elevation before simplifying.
// Never bridge a missing edge (a road, a building or a field boundary).
function chains(edges) {
  const starts = new Map(), ends = new Set(), seen = new Set(), rows = [];
  const key = (x, y, z) => z + '/' + Math.round(x * 1000) + '/' + Math.round(y * 1000);
  for (const edge of edges) {
    const [x, y, u, v, z] = edge;
    starts.set(key(x, y, z), edge);
    ends.add(key(u, v, z));
  }
  function follow(edge) {
    if (seen.has(edge)) return;
    const elevation = edge[4];
    const points = [edge.slice(0, 2)];
    let length = 0;
    while (edge && !seen.has(edge)) {
      seen.add(edge);
      const [x, y, u, v, z, slope] = edge;
      points.push([u, v, slope]);
      length += Math.hypot(u - x, v - y);
      edge = starts.get(key(u, v, z));
    }
    rows.push({ points, length, z: elevation });
  }
  for (const [k, edge] of starts) if (!ends.has(k)) follow(edge);
  for (const edge of edges) follow(edge); // closed hilltop contours
  return rows.sort((a, b) => b.length - a.length);
}

function simplify(points, span, tolerance, allowed) {
  const result = [];
  for (let i = 0; i + 1 < points.length;) {
    const [x, y] = points[i];
    let j = i + 1, sum = points[j][2];
    extend: while (j + 1 < points.length) {
      const dx = points[j + 1][0] - x, dy = points[j + 1][1] - y;
      const length = Math.hypot(dx, dy);
      if (length < 0.05 || length > span) break;
      for (let k = i + 1; k <= j; k++) {
        const a = points[k][0] - x, b = points[k][1] - y;
        const t = (a * dx + b * dy) / (length * length);
        if (t <= 0 || t >= 1 || Math.abs(a * dy - b * dx) > tolerance * length) break extend;
      }
      for (let d = 0.5; d < length; d += 1) {
        if (!allowed(x + dx * d / length, y + dy * d / length)) break extend;
      }
      sum += points[++j][2];
    }
    const [u, v] = points[j];
    result.push([x, y, u, v, sum / (j - i)]);
    i = j;
  }
  return result;
}

// Emit the wall and its planting together. Prioritise complete, long
// contours if a tile still overflows after the second simplification.
export function plantVineyard(contours, limit, allowed, add, models) {
  if (limit < 1 || !contours.length) return;
  const rows = chains(contours);
  const span = Math.max(8, Math.min(24, rows.reduce((s, r) => s + r.length, 0) * 1.4 / limit));
  let plans = rows.map(r => simplify(r.points, span, 0.28, allowed));
  if (plans.reduce((s, row) => s + row.length, 0) > limit) {
    plans = rows.map(r => simplify(r.points, 32, 0.65, allowed));
  }
  for (let i = 0; i < rows.length; i++) {
    if (plans[i].length > limit) continue;
    const z = rows[i].z;
    for (const [x, y, u, v, slope] of plans[i]) {
      const dx = u - x, dy = v - y, length = Math.hypot(dx, dy);
      const mx = (x + u) / 2, my = (y + v) / 2;
      if (!allowed(mx, my) || !(length >= 0.05)) continue;
      const angle = Math.atan2(dy, dx);
      const height = Math.min(1.75, 0.6 + slope * 1.85);
      const depth = Math.min(5.5, height / slope + 0.45);
      const px = mx + dy * 0.44 / length, py = my - dx * 0.44 / length;
      if (!add(models.TERRACE, mx, my, z, angle, length, height, depth, COVER.TERRACE)) continue;
      limit--;
      if (allowed(px, py)) add(models.VINE, px, py, z + height - 0.04, angle,
        length + 0.22, 1.38, 0.68, COVER.TERRACE);
    }
  }
}

// Two sloping leaf cards meet in a ridge over a permanent brown cordon.
// The third card carries the winter posts and shoots in the fragment mask.
export function vineyardModel() {
  const positions = [], normals = [], parts = [];
  function card(y, z, top, part) {
    const a = [-0.5, y, z], b = [0.5, y, z], c = [0.5, top, 0], d = [-0.5, top, 0];
    const length = Math.hypot(z, top - y);
    for (const p of [a, d, b, d, c, b]) {
      positions.push(...p);
      normals.push(0, -z / length, (y - top) / length);
      parts.push(part);
    }
  }
  card(0, 0, 0.92, 0);
  card(0.27, -0.5, 1, 1);
  card(0.31, 0.5, 1, 2);
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals),
    parts: Float32Array.from(parts), colors: new Float32Array(positions.length).fill(1), tris: 6 };
}
