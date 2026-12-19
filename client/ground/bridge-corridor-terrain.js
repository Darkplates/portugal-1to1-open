import { ROAD, RF } from '../../shared/enums.js';
import { corridorRepairs } from './bridge-abutment-r22-data.js';
import { railBridgeProfiles, railShoulders } from './rail-bridge-grades-data.js';
import { lowDeckTerrainCuts } from './bridge-span-grade-r26-data.js';

const corrected = new Set([...corridorRepairs, ...railBridgeProfiles, ...lowDeckTerrainCuts].map(record => `${record.zone}/${record.id}`));
const railCuts = railShoulders.map(({ points, ...spec }) => {
  const e = points.map(p => p[0]), n = points.map(p => p[1]);
  return { ...spec, zone: 0, points, rail: true, bounds: [Math.min(...e), Math.min(...n), Math.max(...e), Math.max(...n)] };
});
const cuts = [...corridorRepairs.filter(record => record.cut > 0), ...railCuts, ...lowDeckTerrainCuts];

function project(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, lengthSq = dx * dx + dy * dy;
  return lengthSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSq)) : 0;
}

function protectsRoad(roads, x, y, ground) {
  for (const { pts, z, width } of roads) {
    const reach = Math.min(8, width * 0.5 + 2.5);
    for (let i = 1; i < z.length; i++) {
      const a = i * 2 - 2, b = a + 2;
      const ax = pts[a], ay = pts[a + 1], bx = pts[b], by = pts[b + 1];
      if (x < Math.min(ax, bx) - reach || x > Math.max(ax, bx) + reach ||
          y < Math.min(ay, by) - reach || y > Math.max(ay, by) + reach) continue;
      const t = project(x, y, ax, ay, bx, by);
      if (Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) >= reach) continue;
      if (Math.abs(z[i - 1] + t * (z[i] - z[i - 1]) - ground) < 1.25) return true;
    }
  }
  return false;
}

export function gradeCorridorTerrain(tile) {
  const { originX: ox, originY: oy, size } = tile;
  const { n, heights } = tile.terrain ?? {};
  if ((tile.level ?? 0) !== 0 || !heights || n < 3) return tile;
  const step = size / (n - 1);
  let adjusted, protectedRoads;
  for (const { zone, points, cut, half, rail, bounds: [west, south, east, north] } of cuts) {
    const core = Math.max(half, 1.25) + step;
    const reach = core + 4;
    if (zone !== tile.zone || west - reach > ox + size || east + reach < ox ||
        south - reach > oy + size || north + reach < oy) continue;
    protectedRoads ??= (tile.roads ?? []).filter(road => road.cls <= ROAD.SUBWAY &&
      !(road.flags & RF.TUNNEL) && !corrected.has(`${zone}/${road.id}`));
    for (let j = 1; j < points.length; j++) {
      const [ax, ay, lo] = points[j - 1], [bx, by, hi] = points[j];
      const x0 = Math.max(0, Math.ceil((Math.min(ax, bx) - reach - ox) / step));
      const y0 = Math.max(0, Math.ceil((Math.min(ay, by) - reach - oy) / step));
      const x1 = Math.min(n - 1, Math.floor((Math.max(ax, bx) + reach - ox) / step));
      const y1 = Math.min(n - 1, Math.floor((Math.max(ay, by) + reach - oy) / step));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const gx = ox + x * step, gy = oy + y * step;
        const t = project(gx, gy, ax, ay, bx, by);
        const distance = Math.hypot(gx - ax - (bx - ax) * t, gy - ay - (by - ay) * t);
        const weight = Math.min(1, (reach - distance) / 4);
        if (weight <= 0) continue;
        const i = y * n + x, elevation = heights[i];
        const ceiling = lo + (hi - lo) * t - (rail ? 0.24 : 0.32);
        // A shallow shoulder scrape may overlap the adjoining pavement.
        // Keep deeper excavation out of the support of an independent way.
        const limit = protectsRoad(protectedRoads, gx - ox, gy - oy, elevation) ? 0.20 : cut + 0.32;
        const depth = Math.max(0, Math.min(limit, elevation - ceiling)) * weight;
        if (depth < 0.01 || elevation - depth >= (adjusted?.[i] ?? elevation)) continue;
        adjusted ??= heights.slice();
        adjusted[i] = elevation - depth;
      }
    }
  }
  return adjusted ? { ...tile, terrain: { n, heights: adjusted } } : tile;
}
