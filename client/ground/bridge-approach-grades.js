import { bridgeTrafficProfile } from '../landmarks/bridge-line-profile.js';
import { SAO_GONCALO_DECK, saoGoncaloApproaches, saoGoncaloWays } from './sao-goncalo-approaches.js';

// Coordinates follow the v10 road centre lines. Heights are road base
// elevations in metres, before the 5 cm pavement lift. The first knots
// on the dam and Régua crossings match W341's owned deck boundaries.
export const approachSites = [
  { anchor: 447493944, ways: [25410767, 25410709, 1425687634], slug: 'crestuma-lever' },
  { anchor: 183404427, ways: [183404427, 183404426], slug: 'canicada' },
  { anchor: 1346335316, ways: [31567548], slug: 'regua' },
];

const rows = [
  [25410767, [[-29766.6593, 156203.4064, 25.45], [-29770.46, 156215.60, 27.07]]],
  [25410709, [[-29770.46, 156215.60, 27.07], [-29777.45, 156214.10, 27.97],
    [-29784.44, 156212.60, 28.34], [-29791.43, 156211.10, 28.23],
    [-29798.42, 156209.60, 27.86], [-29805.41, 156208.10, 27.34],
    [-29812.40, 156206.60, 26.75], [-29819.39, 156205.10, 26.16]]],
  [1425687634, [[-29770.46, 156215.60, 27.07], [-29763.32, 156217.40, 27.99],
    [-29756.17, 156219.21, 28.68], [-29749.03, 156221.01, 28.96]]],
  [183404427, [[-8221.3174, 220270.5105, 162.95], [-8232.74, 220260.03, 164.63]]],
  [183404426, [[-8232.74, 220260.03, 164.63], [-8237.92, 220255.50, 165.51],
    [-8243.10, 220250.97, 166.45], [-8248.27, 220246.44, 167.40],
    [-8253.45, 220241.91, 168.35], [-8258.63, 220237.38, 169.30],
    [-8264.86, 220233.27, 170.32], [-8271.09, 220229.17, 171.29],
    [-8277.32, 220225.06, 172.12], [-8283.55, 220220.96, 172.60],
    [-8289.77, 220216.85, 172.75], [-8296.00, 220212.75, 172.67]]],
  [31567548, [[29555.879, 164917.2572, 72.8], [29553.11, 164909.86, 73.86],
    [29550.34, 164902.46, 74.92], [29547.56, 164895.07, 75.98],
    [29544.79, 164887.67, 77.04], [29542.02, 164880.27, 78.10],
    [29540.10, 164874.85, 78.87], [29538.18, 164869.42, 79.64],
    [29536.25, 164864.00, 80.41], [29534.58, 164859.27, 81.05],
    [29532.90, 164854.54, 81.55], [29531.33, 164850.02, 81.82],
    [29529.75, 164845.50, 81.88], [29527.92, 164840.29, 81.68],
    [29526.01, 164835.67, 81.24], [29523.25, 164830.07, 80.56],
    [29520.13, 164824.84, 79.71]]],
];

// The coordinate controls rely on the surveyed model cut. Older bundles
// without that profile continue to use their existing Ground adapter.
export function activeLandmarkApproaches(profileFor) {
  const active = new Set(approachSites.filter(({ anchor }) => profileFor(0, anchor)?.extent)
    .flatMap(({ ways }) => ways));
  const result = new Map(rows.filter(([id]) => active.has(id)));
  const goncalo = profileFor(0, 150016241)?.profile;
  // The regional model and running datum are restored together. Until
  // then, the current lower model keeps its matching lower approaches.
  if (goncalo?.length && goncalo.every(([, h]) => Math.abs(h + 0.05 - SAO_GONCALO_DECK) < 0.01)) {
    for (const [id, points] of saoGoncaloApproaches) result.set(id, points);
  }
  return result;
}

export const landmarkApproaches = activeLandmarkApproaches(bridgeTrafficProfile);

function nearestGrade(points, east, north, limit) {
  let distance = limit, height;
  for (let i = 1; i < points.length; i++) {
    const [x, y, h] = points[i - 1], [ex, ny, end] = points[i];
    const dx = ex - x, dy = ny - y;
    const station = ((east - x) * dx + (north - y) * dy) / (dx * dx + dy * dy);
    const t = Math.max(0, Math.min(1, station));
    const d = Math.hypot(east - x - dx * t, north - y - dy * t);
    if (d >= distance) continue;
    height = h + (end - h) * t;
    distance = d;
  }
  return height === undefined ? undefined : { height, distance };
}

export function gradeLandmarkApproach(tile, road) {
  const points = tile.zone === 0 && landmarkApproaches.get(road.id);
  if (!points) return road;
  let z;
  for (let i = 0; i < road.z.length; i++) {
    const e = tile.originX + road.pts[2 * i], n = tile.originY + road.pts[2 * i + 1];
    const grade = nearestGrade(points, e, n, 0.045);
    if (!grade) continue;
    z ??= Array.from(road.z);
    z[i] = grade.height;
  }
  return z ? { ...road, z, ...(saoGoncaloWays.has(road.id) && { saoGoncaloApproach: true }) } : road;
}

export function withinLandmarkApproach(tile, id, x, y) {
  const points = tile.zone === 0 && landmarkApproaches.get(id);
  return points && nearestGrade(points, tile.originX + x, tile.originY + y, 0.045) !== undefined;
}

// Grade the hillside where the longer access uses a cutting or embankment.
// The apron reaches beyond one terrain cell to keep the pavement exposed.
const corridors = [...landmarkApproaches].map(([id, points]) => {
  const e = points.map(p => p[0]), n = points.map(p => p[1]);
  return { points, confined: saoGoncaloWays.has(id), bounds: [Math.min(...e), Math.min(...n), Math.max(...e), Math.max(...n)] };
});

export function gradeApproachTerrain(tile) {
  if (tile.zone !== 0 || (tile.level ?? 0) !== 0 || !tile.terrain) return tile;
  const { originX: ox, originY: oy, size } = tile;
  const { n, heights } = tile.terrain, step = size / (n - 1);
  const apron = 6 + step, reach = apron + 6;
  let adjusted, cut;
  for (const { points, confined, bounds: [w, s, e, b] } of corridors) {
    if (w - reach > ox + size || e + reach < ox || s - reach > oy + size || b + reach < oy) continue;
    const x0 = Math.max(0, Math.ceil((w - reach - ox) / step));
    const y0 = Math.max(0, Math.ceil((s - reach - oy) / step));
    const x1 = Math.min(n - 1, Math.floor((e + reach - ox) / step));
    const y1 = Math.min(n - 1, Math.floor((b + reach - oy) / step));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const gx = ox + x * step, gy = oy + y * step;
      const grade = nearestGrade(points, gx, gy, reach);
      if (!grade) continue;
      const [a, z] = [points[0], points.at(-1)];
      const outward = (p, q) => ((gx - p[0]) * (p[0] - q[0]) +
        (gy - p[1]) * (p[1] - q[1])) / Math.hypot(p[0] - q[0], p[1] - q[1]);
      const taper = Math.max(0, outward(a, points[1]), outward(z, points.at(-2)));
      const shoulder = confined ? 4.5 + step : reach;
      const weight = Math.max(0, Math.min(1, (shoulder - grade.distance) / (confined ? 2 : 6), 1 - taper / (confined ? 7 : 4)));
      if (!weight) continue;
      const i = y * n + x;
      const base = heights[i], previous = cut?.get(i);
      const distance = grade.distance + taper;
      if (!confined && previous !== undefined && previous <= distance) continue;
      (cut ??= new Map()).set(i, Math.min(distance, previous ?? Infinity));
      adjusted ??= heights.slice();
      const change = grade.height - 0.27 - base;
      const elevation = base + (confined ? Math.min(change, 0.65) : change) * weight;
      adjusted[i] = confined && previous !== undefined ? Math.min(elevation, adjusted[i]) : elevation;
    }
  }
  return adjusted ? { ...tile, terrain: { n, heights: adjusted } } : tile;
}

