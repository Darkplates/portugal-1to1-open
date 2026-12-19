import { ROAD } from '../../shared/enums.js';
import { project, unproject } from '../../shared/geo.js';
import { readBridgeTile } from './bridge-contact-screen.mjs';

// Each seed fixes a named coastal reach. The selected OSM features and the
// measured section are chosen from the v10 tile geometry near that seed.
export const seeds = [
  ['foz-do-douro', 0, -8.67376395, 41.14749210],
  ['matosinhos', 0, -8.69034, 41.17562],
  ['povoa-de-varzim', 0, -8.76855, 41.38280],
  ['espinho', 0, -8.64758, 41.00824],
  ['figueira-da-foz', 0, -8.86839550, 40.15653863],
  ['nazare', 0, -9.07363, 39.60023],
  ['cascais-estoril', 0, -9.40105773, 38.70349936],
  ['costa-da-caparica', 0, -9.23917, 38.64209],
  ['sesimbra', 0, -9.10165, 38.44285],
  ['albufeira', 0, -8.25078, 37.08695],
  ['praia-da-rocha', 0, -8.53780, 37.11753],
  ['funchal-lido', 1, -16.93068, 32.63526],
  ['ponta-delgada', 4, -25.66332, 37.73941],
];

export function surroundingTiles(zone, e, n, reach) {
  const tiles = [];
  for (let x = Math.floor((e - reach) / 512); x <= Math.floor((e + reach) / 512); x++) {
    for (let y = Math.floor((n - reach) / 512); y <= Math.floor((n + reach) / 512); y++) {
      const tile = readBridgeTile('data/tiles-v10', `${zone}/${x}/${y}`);
      if (tile) tiles.push(tile);
    }
  }
  return tiles;
}

export function nearbySegments(tiles, e, n, reach, accept) {
  const segments = [];
  for (const tile of tiles) for (const road of tile.roads) {
    if (!accept(road)) continue;
    for (let i = 1; i < road.z.length; i++) {
      const j = 2 * i - 2, ax = tile.originX + road.pts[j], ay = tile.originY + road.pts[j + 1];
      const dx = road.pts[j + 2] - road.pts[j], dy = road.pts[j + 3] - road.pts[j + 1];
      const length = Math.hypot(dx, dy);
      if (length < 0.1) continue;
      const t = Math.max(0, Math.min(1, ((e - ax) * dx + (n - ay) * dy) / (length * length)));
      const x = ax + t * dx, y = ay + t * dy, d = Math.hypot(x - e, y - n);
      if (d <= reach) segments.push({ road, tile, ax, ay, dx, dy, length, t, e: x, n: y, d,
        h: road.z[i - 1] + t * (road.z[i] - road.z[i - 1]), lo: road.z[i - 1], hi: road.z[i] });
    }
  }
  return segments.sort((a, b) => a.d - b.d);
}

if (import.meta.main) {
  for (const [name, zone, lon, lat] of seeds) {
    if (process.argv[2] && process.argv[2] !== name) continue;
    const [e, n] = project(zone, lon, lat), reach = 185;
    const tiles = surroundingTiles(zone, e, n, reach);
    const features = nearbySegments(tiles, e, n, reach, road => road.cls >= ROAD.PEDESTRIAN && road.cls <= ROAD.STEPS ||
      road.cls >= ROAD.WALL || road.flags & 96);
    const seen = new Set();
    console.log(name, e.toFixed(2), n.toFixed(2));
    for (const row of features) {
      const { id, cls, width, surface, flags, name } = row.road;
      if (seen.has(id)) continue;
      seen.add(id);
      console.log(id, cls, width, surface, flags, Math.round(row.d), +row.h.toFixed(2), +Math.atan2(-row.dx, row.dy).toFixed(2),
        unproject(zone, row.e, row.n).map(v => +v.toFixed(6)).join(' '), name);
      if (seen.size >= 12) break;
    }
  }
}
