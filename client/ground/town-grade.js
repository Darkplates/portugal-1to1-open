import { RF, ZONE } from '../../shared/enums.js';
import { smoothstep } from './noise.js';

// Travessa da Fonte. The neighbouring hill and the continuation above
// the covered passage have their own grade and are outside this repair.
const TRAVESSA_DA_FONTE = 224176987;

/** Cap the settled cross-section at the baked longitudinal street grade. */
export function gradeTownStreet(tile) {
  if ((tile.level ?? 0) !== 0 || tile.zone !== ZONE.MAINLAND ||
      tile.originX !== 42496 || tile.originY !== -282112) return tile;
  const road = tile.roads?.find(road => road.id === TRAVESSA_DA_FONTE &&
    !road.layer && !(road.flags & (RF.TUNNEL | RF.BRIDGE)));
  const { n, heights } = tile.terrain ?? {};
  if (!road?.z || road.pts?.length !== 2 * road.z.length || road.z.length < 2 ||
      !road.z.every(Number.isFinite) || !(n >= 2 && heights?.length === n * n)) return tile;
  const { pts, z } = road;
  const step = tile.size / (n - 1);
  const half = Math.max(2.5, Math.min(3.2, road.width * 0.5 || 2.5));
  // The mapped centreline lies between low frontages. Carry its grade
  // across the street plus the frontage apron, with a tie-in to the hill.
  const full = half + 4, reach = full + 4;
  let adjusted;
  const limits = new Map();
  for (let k = 1; k < z.length; k++) {
    const ax = pts[2 * k - 2], ay = pts[2 * k - 1], bx = pts[2 * k], by = pts[2 * k + 1];
    const dx = bx - ax, dy = by - ay, lengthSq = dx * dx + dy * dy;
    if (!(lengthSq > 0) || !Number.isFinite(lengthSq)) continue;
    const x0 = Math.max(1, Math.ceil((Math.min(ax, bx) - reach) / step));
    const x1 = Math.min(n - 2, Math.floor((Math.max(ax, bx) + reach) / step));
    const y0 = Math.max(1, Math.ceil((Math.min(ay, by) - reach) / step));
    const y1 = Math.min(n - 2, Math.floor((Math.max(ay, by) + reach) / step));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = x * step - ax, v = y * step - ay;
      const t = Math.max(0, Math.min(1, (u * dx + v * dy) / lengthSq));
      const distance = Math.hypot(u - dx * t, v - dy * t);
      const i = y * n + x;
      if (distance >= reach || distance >= (limits.get(i)?.distance ?? Infinity)) continue;
      limits.set(i, { distance, grade: z[k - 1] + (z[k] - z[k - 1]) * t });
    }
  }
  for (const [i, { distance, grade }] of limits) {
    const ceiling = grade + Math.min(distance, full) * 0.015;
    if (!(heights[i] > ceiling)) continue;
    adjusted ??= heights.slice();
    adjusted[i] = ceiling + (heights[i] - ceiling) * smoothstep(full, reach, distance);
  }
  return adjusted ? { ...tile, terrain: { n, heights: adjusted } } : tile;
}
