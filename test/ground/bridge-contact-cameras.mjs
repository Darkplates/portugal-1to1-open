import { readFileSync, writeFileSync } from 'node:fs';
import { tileOf, unproject } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { readBridgeTile } from './bridge-contact-screen.mjs';

export const demonstratedWays = [1529652983, 499618071, 185887241, 936297640, 1578505575, 621978281,
  251050479, 1578505593, 37014157, 507834345, 24812258, 972962275];

export function bridgeHit(tile, id, e, n, mounted = true) {
  let best, radius = Infinity;
  for (const raw of tile.roads) {
    if (raw.id !== id) continue;
    const road = (mounted && profiledBridgeRoad(tile, raw)?.road) || raw;
    const { pts, z } = road;
    for (let i = 1; i < z.length; i++) {
      const x = tile.originX + pts[2 * i - 2], y = tile.originY + pts[2 * i - 1];
      const de = pts[2 * i] - pts[2 * i - 2], dn = pts[2 * i + 1] - pts[2 * i - 1], span = de * de + dn * dn;
      if (span < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((e - x) * de + (n - y) * dn) / span));
      const distance = Math.hypot(e - x - de * t, n - y - dn * t);
      if (distance >= radius) continue;
      radius = distance;
      best = { e: x + de * t, n: y + dn * t, h: z[i - 1] + (z[i] - z[i - 1]) * t, de, dn, road };
    }
  }
  return best;
}

if (import.meta.main) {
  const [inventory, output, root = 'data/tiles-v10'] = process.argv.slice(2);
  const rank = JSON.parse(readFileSync(inventory, 'utf8'));
  const world = createWorld(tileReader(root));
  const views = demonstratedWays.map(id => {
    const row = rank.find(row => row.id === id);
    const { zone, point } = row;
    const key = point.key ?? `${zone}/${tileOf(0, point.e, point.n).join('/')}`;
    const tile = readBridgeTile(root, key);
    const { e, n, h, de, dn } = bridgeHit(tile, id, point.e, point.n);
    const distance = 105, length = Math.hypot(de, dn), east = dn / length * distance, north = -de / length * distance;
    const sides = [1, -1].map(side => {
      const ex = e + east * side, ny = n + north * side;
      return { ex, ny, ground: world.ground(zone, ex, ny).h };
    });
    const { ex, ny, ground } = sides.sort((a, b) => a.ground - b.ground)[0];
    const altitude = Math.max(h + 42, ground + 36);
    const [lon, lat] = unproject(zone, ex, ny), [targetLon, targetLat] = unproject(zone, e, n);
    return { name: `w354-r19-way-${id}`, lon, lat, h: altitude, yaw: Math.atan2(ex - e, n - ny),
      pitch: Math.atan2(h + 0.18 - altitude, distance), date: '2026-06-21', time: 15, wait: 45,
      mode: 'fly', target: { lon: targetLon, lat: targetLat, h: h + 0.18 } };
  });
  writeFileSync(output, JSON.stringify(views, null, 2) + '\n');
}
