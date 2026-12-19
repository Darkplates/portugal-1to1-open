import { tileOf } from '../../shared/geo.js';
import { ROAD } from '../../shared/enums.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { ROAD_LIFT } from '../../client/ground/roads.js';
import { bridgeSpanGrade, spanHeight, spanStation } from '../../client/ground/bridge-span-grade.js';
import { readBridgeTile, tilesForBridge } from './bridge-contact-screen.mjs';
import { bridgeRays } from './bridge-contact-mesh.mjs';
import { clientReader } from './w354-r10-client.mjs';

const root = 'data/tiles-v10';
const round = value => Math.round(value * 1000) / 1000;

export function gradeStats(tiles, id) {
  let baked = 0, mounted = 0;
  for (const key of tiles) {
    const tile = readBridgeTile(root, key);
    for (const source of tile.roads.filter(road => road.id === id)) {
      function maxGrade({ pts, z }) {
        let max = 0;
        for (let i = 1; i < z.length; i++) {
          const d = Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
          if (d >= 0.045) max = Math.max(max, Math.abs(z[i] - z[i - 1]) / d);
        }
        return max;
      }
      baked = Math.max(baked, maxGrade(source));
      mounted = Math.max(mounted, maxGrade(profiledBridgeRoad(tile, source)?.road ?? source));
    }
  }
  return { baked: round(baked * 100), mounted: round(mounted * 100) };
}

export function makeCorridorProbe() {
  const read = clientReader(), cache = new Map();
  return async function probe(record, rail, { dense = false, details = () => {}, currentSpan = false } = {}) {
    const result = { rays: 0, missing: 0, errorM: 0, terrainAboveM: 0, waterAboveM: 0, peakClearanceM: -Infinity };
    const { points, zone, half } = record;
    const curve = currentSpan && bridgeSpanGrade(zone, record.id);
    const requested = new Map();
    for (let i = 1; i < points.length; i++) {
      const [e, n, lo] = points[i - 1], [ex, ny, hi] = points[i];
      const dx = ex - e, dy = ny - n, span = Math.hypot(dx, dy);
      if (span < 0.045) continue;
      const across = rail ? [0] : [-half * 0.58, 0, half * 0.58];
      for (const t of dense ? [0.18, 0.5, 0.82] : [0.5]) for (const v of across) {
        const x = e + dx * t - dy * v / span, y = n + dy * t + dx * v / span;
        const k = `${zone}/${tileOf(0, x, y).join('/')}`;
        if (!requested.has(k)) requested.set(k, []);
        const base = curve ? spanHeight(curve, spanStation(curve, e + dx * t, n + dy * t)) : lo + (hi - lo) * t;
        requested.get(k).push({ x, y, expected: base + (rail ? 0.175 : ROAD_LIFT), rail });
      }
    }
    for (const k of tilesForBridge(zone, points)) {
      if (!requested.has(k)) continue;
      const [zone, x, y] = k.split('/').map(Number);
      if (!cache.has(k)) cache.set(k, await read(x, y, 0, zone));
      const payload = cache.get(k);
      const actual = requested.get(k).map(p => ({ ...p, x: p.x - payload.originX, y: p.y - payload.originY }));
      const terrain = payload.meshes.filter(m => m.key === 'gnd.terrain').map(mesh => ({ ...mesh, key: 'gnd.asphalt' }));
      const water = payload.meshes.filter(m => m.key === 'gnd.water').map(mesh => ({ ...mesh, key: 'gnd.asphalt' }));
      const terrainRays = actual.map(p => ({ ...p, rail: false }));
      const waterRays = actual.map(p => ({ ...p, rail: false }));
      if (!rail) {
        bridgeRays(payload.meshes, actual, 0.3);
        for (const p of actual.filter(p => p.h === undefined)) {
          const dx = p.x < 6 ? -1 : p.x > 506 ? 1 : 0;
          const dy = p.y < 6 ? -1 : p.y > 506 ? 1 : 0;
          for (const [u, v] of [[dx, 0], [0, dy], [dx, dy]]) {
            if (!(u || v)) continue;
            const neighbour = `${zone}/${x + u}/${y + v}`;
            if (!cache.has(neighbour)) {
              const tile = readBridgeTile(root, neighbour);
              cache.set(neighbour, tile?.roads.some(road => road.id === record.id) ? await read(x + u, y + v, 0, zone) : null);
            }
            if (!cache.get(neighbour)) continue;
            const q = { ...p, x: p.x - u * 512, y: p.y - v * 512 };
            bridgeRays(cache.get(neighbour).meshes, [q], 0.3);
            if (q.h !== undefined) { p.h = q.h; p.error = q.error; break; }
          }
        }
      }
      bridgeRays(terrain, terrainRays, Infinity);
      bridgeRays(water, waterRays, Infinity);
      for (let i = 0; i < actual.length; i++) {
        const p = actual[i];
        const ground = terrainRays[i].h ?? -Infinity, waterY = waterRays[i].h ?? -Infinity;
        result.rays++;
        if (!rail && p.h === undefined) result.missing++;
        if ((!rail && p.h === undefined) || Math.max(ground, waterY) - p.expected > 0.02) {
          details({ e: p.x + payload.originX, n: p.y + payload.originY, expected: p.expected, ground, waterY, pavement: p.h });
        }
        result.errorM = Math.max(result.errorM, p.error ?? 0);
        result.terrainAboveM = Math.max(result.terrainAboveM, ground - p.expected);
        result.waterAboveM = Math.max(result.waterAboveM, waterY - p.expected);
        result.peakClearanceM = Math.max(result.peakClearanceM, p.expected - (rail ? 0.175 : ROAD_LIFT) - Math.max(ground, waterY));
      }
    }
    cache.clear();
    return Object.fromEntries(Object.entries(result).map(([field, value]) => [field, round(value)]));
  };
}

export const isRail = cls => cls >= ROAD.RAIL && cls <= ROAD.SUBWAY;
