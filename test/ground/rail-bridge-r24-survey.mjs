import { ROAD, RF } from '../../shared/enums.js';
import { samplePath } from '../../client/life/graph.js';
import { decodePath } from '../../client/life/transit.js';
import routes from '../../client/life/routes.generated.js';
import audit from './bridge-abutment-r22-results.json' with { type: 'json' };
import { surfaceBelow, readBridgeTile } from './bridge-contact-screen.mjs';

export const affectedRailWays = [493318801, 88507572, 88540343, 88507534, 88507576, 98935720, 88508986];
export const railwayCases = audit.railway.cases.filter(row => affectedRailWays.includes(row.id));

export function surveyTileReader() {
  const cache = new Map();
  return (e, n) => {
    const key = `0/${Math.floor(e / 512)}/${Math.floor(n / 512)}`;
    if (!cache.has(key)) {
      const tile = readBridgeTile('data/tiles-v10', key);
      cache.set(key, tile && { tile, below: surfaceBelow(tile) });
    }
    return cache.get(key);
  };
}

export function nearestTrack(tile, e, n, de, dn) {
  const x = e - tile.originX, y = n - tile.originY;
  let best;
  for (const { id, pts, z, cls, flags, layer } of tile.roads) {
    if (cls !== ROAD.RAIL && cls !== ROAD.NARROW_GAUGE) continue;
    for (let i = 1; i < z.length; i++) {
      const j = 2 * i - 2, dx = pts[j + 2] - pts[j], dy = pts[j + 3] - pts[j + 1];
      const length = Math.hypot(dx, dy);
      if (length < 0.02 || Math.abs(dx * de + dy * dn) < 0.8 * length) continue;
      const t = Math.min(1, Math.max(0, ((x - pts[j]) * dx + (y - pts[j + 1]) * dy) / (length * length)));
      const gap = Math.hypot(x - pts[j] - t * dx, y - pts[j + 1] - t * dy);
      if (!best || gap < best.gap) {
        best = { id, flags, layer, gap, h: z[i - 1] + t * (z[i] - z[i - 1]),
          a: [pts[j] + tile.originX, pts[j + 1] + tile.originY, z[i - 1]],
          b: [pts[j + 2] + tile.originX, pts[j + 3] + tile.originY, z[i]] };
      }
    }
  }
  return best;
}

export function surveyCorridor(row) {
  const spec = row.paths.find(path => path.pathIndex === 0);
  const path = decodePath(routes.find(route => route.id === spec.route).paths[0]);
  const [lo, hi] = spec.terminalStations.map(tie => tie.stationM).sort((a, b) => a - b);
  const read = surveyTileReader();
  return { lo, hi, sample(station) {
    const q = samplePath(path, station, {}, 0.3);
    const piece = read(q.e, q.n);
    if (!piece) throw new Error(`Missing tile at ${station}`);
    const { tile, below } = piece;
    const track = nearestTrack(tile, q.e, q.n, q.de, q.dn);
    const front = below(q.e - tile.originX, q.n - tile.originY);
    const shoulders = [-2.4, -1.5, 1.5, 2.4].map(v =>
      below(q.e - tile.originX - v * q.dn, q.n - tile.originY + v * q.de));
    return { ...q, station, track, ...front, shoulders };
  }, read, path };
}

if (import.meta.main) {
  for (const row of railwayCases) {
    if (process.argv[2] && +process.argv[2] !== row.id) continue;
    const { lo, hi, sample } = surveyCorridor(row);
    const offsets = [0, 4, 8, 16, 24, 32, 48, 64, 80, 100, 120, 150, 180, 220, 270, 320, 400];
    const stations = [...offsets.map(v => lo - v).reverse(),
      ...[0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map(v => lo + v * (hi - lo)),
      ...offsets.map(v => hi + v)].filter(v => v >= 0);
    console.log(row.id, lo, hi);
    for (const s of stations) {
      const p = sample(s), on = s >= lo && s <= hi;
      const { id, h, gap, flags } = p.track ?? {};
      console.log([on ? Math.round((s - lo) * 10) / 10 : s < lo ? Math.round(s - lo) : `+${Math.round(s - hi)}`,
        id, h?.toFixed(2), p.h.toFixed(2), p.ground.toFixed(2), p.surface.toFixed(2),
        gap?.toFixed(3), flags & RF.BRIDGE ? 'B' : flags & RF.TUNNEL ? 'T' : '',
        p.wet ? 'W' : ''].join(' '));
    }
  }
}
