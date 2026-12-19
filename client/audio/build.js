import { ARCH, AREA, BF, LC, PT, RF, ROAD, STYLE, SURF, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { styleAt } from '../../shared/regions.js';
import { hasSidewalk, roadSurface, roadWidth } from '../ground/styles.js';
import { inRiceDistrict } from './places.js';

export const ROAD_STRIDE = 10; // x0, y0, x1, y1, z, width, surface, class, curvature, sidewalks
export const SOURCE = Object.freeze({ CHURCH: 1, CHAPEL: 2, HARBOUR: 3, FOOD: 4, TRAM_STOP: 5 });
export const COVER = Object.freeze({
  SEA: 1, FRESH: 2, DRY: 4, GRAZING: 8, PINE: 16, EUCALYPTUS: 32, WETLAND: 64, RICE: 128,
});
const HABITAT = {
  [LC.SEA]: COVER.SEA,
  [LC.WATER]: COVER.FRESH,
  [LC.WETLAND]: COVER.DRY | COVER.FRESH | COVER.WETLAND,
  [LC.GRASS]: COVER.DRY | COVER.GRAZING,
  [LC.CORK_OAK]: COVER.DRY | COVER.GRAZING,
  [LC.FOREST_CONIFER]: COVER.DRY | COVER.PINE,
  [LC.EUCALYPTUS]: COVER.DRY | COVER.EUCALYPTUS,
};

const TRAFFIC = [0, 5, 4, 3.1, 2.3, 1.7, 1.1, 0.75, 0.3, 0.23];
const SURFACES = new Map([
  [AREA.PIER, SURF.WOOD], [AREA.PLAZA, SURF.CALCADA], [AREA.FOOTWAY_AREA, SURF.CALCADA],
  [AREA.PARKING, SURF.ASPHALT], [AREA.ROAD_AREA, SURF.ASPHALT], [AREA.BEACH, SURF.SAND],
  [AREA.SAND, SURF.SAND], [AREA.GRASS, SURF.GRASS], [AREA.SCHOOLYARD, SURF.ASPHALT],
]);
const finite = Number.isFinite;

function centre(ring) {
  if (!ring || ring.length < 6 || ring.length % 2) return null;
  const x = ring[0], y = ring[1];
  let twiceArea = 0, sumX = 0, sumY = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ax = ring[j] - x, ay = ring[j + 1] - y, bx = ring[i] - x, by = ring[i + 1] - y;
    const cross = ax * by - bx * ay;
    twiceArea += cross;
    sumX += (ax + bx) * cross;
    sumY += (ay + by) * cross;
  }
  if (!finite(twiceArea) || Math.abs(twiceArea) < 1e-5) return null;
  return [x + sumX / (3 * twiceArea), y + sumY / (3 * twiceArea)];
}

function acousticCover(landcover, riceDistrict) {
  if (!landcover?.n || landcover.cls?.length !== landcover.n ** 2) return null;
  const { n, cls } = landcover;
  const side = Math.min(32, n);
  const cells = new Uint8Array(side ** 2);
  for (let y = 0; y < n; y++) {
    const row = Math.floor(y * side / n) * side;
    for (let x = 0; x < n; x++) {
      const code = cls[y * n + x];
      cells[row + Math.floor(x * side / n)] |= code === LC.FARMLAND && riceDistrict
        ? COVER.DRY | COVER.RICE : HABITAT[code] ?? COVER.DRY;
    }
  }
  return { n: side, cells };
}

function turn(pts, i) {
  if (i < 2 || i + 3 >= pts.length) return 0;
  const x = pts[i] - pts[i - 2], y = pts[i + 1] - pts[i - 1];
  const dx = pts[i + 2] - pts[i], dy = pts[i + 3] - pts[i + 1];
  const length = Math.min(Math.hypot(x, y), Math.hypot(dx, dy));
  if (!finite(length) || length < 0.5) return 0;
  return Math.min(0.5, Math.abs(Math.atan2(x * dy - y * dx, x * dx + y * dy)) / length);
}

export function build(tile, opts = {}) {
  const level = opts.level ?? tile.level;
  if (level > 1 || !(tile.size > 0) || !finite(tile.size)) return {};
  const cover = acousticCover(tile.landcover,
    inRiceDistrict(tile.zone, tile.originX + tile.size / 2, tile.originY + tile.size / 2));
  const segments = [], areas = [], sources = [];
  const traffic = new Float32Array(64);
  const addSource = (x, y, z, kind, id) => {
    if ([x, y, z].every(finite)) {
      sources.push({ x, y, z, kind, seed: hash32(tile.zone, kind, id ?? 0) });
    }
  };
  for (const road of tile.roads ?? []) {
    if (road.flags & RF.TUNNEL || !road.pts) continue;
    const { pts, z, cls } = road;
    const weight = cls === ROAD.LINK ? 1.2 : TRAFFIC[cls] || 0;
    const tram = cls === ROAD.TRAM || (road.flags & RF.TRAM_TRACKS);
    const waterway = cls >= ROAD.RIVER && cls <= ROAD.DRAIN;
    const levada = tile.zone === ZONE.MADEIRA && (cls === ROAD.CANAL || waterway && /\blevada\b/i.test(road.name ?? ''));
    const walkable = (cls >= ROAD.MOTORWAY && cls <= ROAD.LINK) || tram;
    const sidewalks = !tram && walkable ? Number(hasSidewalk(road, 1)) + 2 * Number(hasSidewalk(road, -1)) : 0;
    const width = roadWidth(road, tram ? 'tram' : waterway ? 'water' : 'road');
    const surface = roadSurface(road);
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const x = pts[i], y = pts[i + 1], dx = pts[i + 2] - x, dy = pts[i + 3] - y;
      const length = Math.hypot(dx, dy);
      if (!finite(length) || length < 0.01) continue;
      if (weight) {
        const col = Math.max(0, Math.min(7, Math.floor((x + dx / 2) * 8 / tile.size)));
        const row = Math.max(0, Math.min(7, Math.floor((y + dy / 2) * 8 / tile.size)));
        traffic[row * 8 + col] += length * weight;
      }
      if (level !== 0 || !(walkable || waterway)) continue;
      const a = z?.[i / 2], b = z?.[i / 2 + 1];
      segments.push(x, y, x + dx, y + dy, finite(a) && finite(b) ? (a + b) / 2 : 0,
        width, surface, tram ? ROAD.TRAM : cls,
        tram ? Math.max(turn(pts, i), turn(pts, i + 2)) : waterway ? Number(levada) : 0, sidewalks);
    }
  }

  for (const building of tile.buildings ?? []) {
    const { archetype, flags, groundZ, height, id } = building;
    if ((flags & (BF.PART | BF.UNDERGROUND)) || (archetype !== ARCH.CHURCH && archetype !== ARCH.CHAPEL)) continue;
    const point = centre(building.ring);
    if (point) addSource(...point, groundZ + Math.max(2, height + 0.6),
      archetype === ARCH.CHURCH ? SOURCE.CHURCH : SOURCE.CHAPEL, id);
  }
  if (level === 0) {
    for (const area of tile.areas ?? []) {
      const rings = area.rings;
      if (area.cls === AREA.MARINA || area.cls === AREA.PIER) {
        const point = centre(rings?.[0]);
        if (point) addSource(...point, Math.max(2, area.z + 2), SOURCE.HARBOUR, area.id);
      }
      const surface = SURFACES.get(area.cls);
      if (surface && rings?.[0]?.length >= 6) areas.push({ surface, rings, plaza: area.cls === AREA.PLAZA });
    }
    for (const point of tile.points ?? []) {
      const { x, y, z, kind, id } = point;
      if (kind === PT.TRAM_STOP) addSource(x, y, z + 1.5, SOURCE.TRAM_STOP, id);
      if (kind !== PT.POI_FOOD || !finite(x) || !finite(y)) continue;
      const style = styleAt(tile.zone, tile.originX + x, tile.originY + y);
      if (style === STYLE.LISBOA_ALFAMA_MOURARIA || style === STYLE.LISBOA_BAIRRO_ALTO) {
        addSource(x, y, z + 1.5, SOURCE.FOOD, id);
      }
    }
  }
  return { data: { cover, traffic, segments: Float32Array.from(segments), areas, sources } };
}
