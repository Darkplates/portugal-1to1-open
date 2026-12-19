import { LC, PT, RF, ROAD, SURF } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { coastBox, coarseCoastForZone } from '../ground/coast-source.js';
import { smoothstep } from '../ground/noise.js';
import { contains } from './fields.js';

const DECK_LIMIT = 192;
const PATH = new Set([ROAD.FOOTWAY, ROAD.PATH]);
const DRY_DUNE = new Set([LC.SAND, LC.SCRUB, LC.GRASS, LC.DEFAULT]);

export function isCoastalDuneTile(tile) {
  if (tile.landcover?.cls.includes(LC.SEA)) return true;
  const coast = coarseCoastForZone(tile.zone);
  return Boolean(coast?.edges(coastBox(tile.originX, tile.originY, tile.size, 620)).size);
}

function tangentTrim(a, b) {
  const dot = a.dx * b.dx + a.dy * b.dy;
  return Math.max(-0.65, Math.min(0.65, (a.dx * b.dy - a.dy * b.dx) / Math.max(0.1, 1 + dot)));
}

/**
 * Follow the mapped footway. Segment ends share elevations and matching
 * mitres on bends. Sand evidence is required on open paths and wooden spans.
 */
export function visitDuneBoardwalk(tile, sample, duneAt, coverAt, visit) {
  let count = 0;
  const buildings = (tile.buildings ?? []).filter(b => b.ring?.length >= 6);
  const trees = (tile.points ?? []).filter(p => p.kind === PT.TREE);
  for (const road of tile.roads ?? []) {
    if (!PATH.has(road.cls) || road.flags & (RF.TUNNEL | RF.AREA_EDGE) || road.layer < 0 ||
        road.flags & RF.BRIDGE && road.surface !== SURF.WOOD ||
        ![SURF.WOOD, SURF.SAND, SURF.DIRT, SURF.GRAVEL, SURF.UNKNOWN, undefined].includes(road.surface)) continue;
    const points = road.pts;
    if (!points || points.length < 4) continue;
    const wood = road.surface === SURF.WOOD;
    const width = Math.max(1.35, Math.min(2.6, road.width || 1.65));
    const legs = [];
    for (let i = 2; i < points.length; i += 2) {
      const x = points[i - 2], y = points[i - 1], u = points[i], v = points[i + 1];
      const length = Math.hypot(u - x, v - y);
      if (!(length >= 0.02 && Number.isFinite(length))) continue;
      const floor = (e, n, z) => Math.max(sample(e, n) + 0.33, wood && Number.isFinite(z) ? z + 0.12 : -Infinity);
      legs.push({ x, y, u, v, length, dx: (u - x) / length, dy: (v - y) / length,
        a: floor(x, y, road.z?.[i / 2 - 1]), b: floor(u, v, road.z?.[i / 2]) });
    }
    for (let index = 0; index < legs.length; index++) {
      const { x, y, length, dx, dy, a, b } = legs[index];
      if (!(Math.abs(b - a) <= length * 0.32)) continue;
      const prev = legs[index - 1], next = legs[index + 1];
      const start = prev?.u === x && prev.v === y ? -tangentTrim(prev, legs[index]) : 0;
      const end = next?.x === legs[index].u && next.y === legs[index].v ? tangentTrim(legs[index], next) : 0;
      const pieces = Math.ceil(length / 2.8), span = length / pieces;
      for (let k = 0; k < pieces; k++) {
        if (count === DECK_LIMIT) return;
        const t = (k + 0.5) / pieces, e = x + t * length * dx, n = y + t * length * dy;
        // A thin road-surface cell can hide the sand under the centreline.
        const left = duneAt(e - dy * 4.5, n + dx * 4.5);
        const right = duneAt(e + dy * 4.5, n - dx * 4.5);
        const dry = coverAt(e, n);
        if (!(left && right || duneAt(e, n) || wood && (left || right) ||
              (left || right) && DRY_DUNE.has(dry) && road.surface === SURF.SAND) ||
            dry === LC.SEA || dry === LC.WATER || dry === LC.WETLAND ||
            buildings.some(b => contains([b.ring], e, n)) ||
            trees.some(tree => (tree.x - e) ** 2 + (tree.y - n) ** 2 < 2.3 ** 2)) continue;
        const h = a + t * (b - a);
        if (!wood && (h < 1.35 || h > 34) || sample(e, n) > h - 0.09) continue;
        const startTrim = k === 0 && span > 0.8 ? start * width / span : 0;
        const endTrim = k === pieces - 1 && span > 0.8 ? end * width / span : 0;
        if (visit(e, n, h, Math.atan2(dy, dx), span, width, (b - a) / length, startTrim, endTrim)) count++;
      }
    }
  }
}

/** Wind-exposed upper dune pockets contain sparse, spreading ice-plant mats. */
export function duneMatProbability(sample, x, y, h, slope, e, n) {
  if (!(h > 2.8 && h < 32 && slope < 0.39)) return 0;
  const relief = Math.max(2 * h - sample(x - 9, y) - sample(x + 9, y),
    2 * h - sample(x, y - 9) - sample(x, y + 9));
  const patch = hash32(Math.floor(e / 29), Math.floor(n / 29), 244) / 4294967296;
  return smoothstep(0.14, 0.8, relief) * (0.12 + 0.76 * patch * patch);
}
