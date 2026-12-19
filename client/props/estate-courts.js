import { ARCH, AREA, BF, LC, PT, RF, ROAD, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { contains } from '../landscape/fields.js';
import { greeneryGroundMask, hardPolygonNear, hardRasterNear } from '../landscape/greenery-clearance.js';
import { hasSidewalk, roadWidth } from '../ground/styles.js';
import { SIDEWALK_WIDTH } from '../ground/water-footprint.js';
import { inFaroStreetView } from './faro-street.js';

const HOUSING = new Set([ARCH.MODERN_APARTMENT, ARCH.TOWER]);
const GARDENS = new Set([AREA.GRASS, AREA.GARDEN]);
const SOIL = new Set([LC.RESIDENTIAL, LC.BUILTUP, LC.GRASS, LC.PARK]);
const PATH = new Set([ROAD.PEDESTRIAN, ROAD.FOOTWAY, ROAD.PATH, ROAD.STEPS]);
const ENTRANCE = new Set([PT.PARKING_ENTRANCE, PT.SUBWAY_ENTRANCE]);
const SOUTH_TREES = ['stone-pine', 'jacaranda', 'olive', 'plane', 'holm-oak', 'broadleaf'];
const NORTH_TREES = ['plane', 'stone-pine', 'maritime-pine', 'oak', 'broadleaf', 'olive', 'holm-oak'];
const CAR_MODELS = ['hatchback', 'saloon', 'estate', 'crossover'];
const HEART_CLEAR = 12;
// Enclosed courtyards plant from their own allowance, not from the tile's
// remaining tree room: one tree per ENCLOSED_TREE_AREA m2 of plantable ring
// (after the 35% open middle and the 4 m facade belt), at most ENCLOSED_TREE_MAX
// per court and ENCLOSED_TILE_MAX per tile, large courts first.
const ENCLOSED_TREE_AREA = 70;
// Courtyards wrapped by a building's own holes are planted more densely
// (Round 6): one tree per HOLE_TREE_AREA m2 of plantable ring and a 25% open
// middle. The tile that owns the building plants them, whichever tile holds the
// hole's centre, so placements may lie up to HOLE_REACH m outside its square.
const HOLE_TREE_AREA = 40;
const HOLE_MIDDLE = .25;
const HOLE_REACH = 40;
const ENCLOSED_TREE_MAX = 30;
const ENCLOSED_TILE_MAX = 150;
// Plantable ring: a 3 m grid over the court keeps the points a tree could take
// (inside the court, off the facade belt, roads and obstacles, outside the open
// middle), so the cap follows the real room and not the bounding box.
function enclosedGoal(court, fits) {
  const { west, east, south, north } = court.bounds, middle = pitchReserve(court);
  let cells = 0;
  for (let y = south + 1.5; y < north; y += 3) for (let x = west + 1.5; x < east; x += 3) {
    if (Math.hypot(x - court.x, y - court.y) > middle + 1.15 && fits(court, x, y)) cells++;
  }
  const per = court.origin === 'hole' ? HOLE_TREE_AREA : ENCLOSED_TREE_AREA;
  return Math.max(4, Math.min(ENCLOSED_TREE_MAX, Math.round(cells * 9 / per)));
}

// Clearance (1, sqrt 2 chamfer) from every cell to the nearest footprint cell.
function chamfer(seed, size) {
  const INF = 1e9, D2 = Math.SQRT2;
  const dist = new Float32Array(size * size).fill(INF);
  for (let i = 0; i < dist.length; i++) if (seed[i]) dist[i] = 0;
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    const i = row * size + col;
    if (dist[i] === 0) continue;
    let v = dist[i];
    if (col > 0) v = Math.min(v, dist[i - 1] + 1);
    if (row > 0) {
      v = Math.min(v, dist[i - size] + 1);
      if (col > 0) v = Math.min(v, dist[i - size - 1] + D2);
      if (col < size - 1) v = Math.min(v, dist[i - size + 1] + D2);
    }
    dist[i] = v;
  }
  for (let row = size - 1; row >= 0; row--) for (let col = size - 1; col >= 0; col--) {
    const i = row * size + col;
    if (dist[i] === 0) continue;
    let v = dist[i];
    if (col < size - 1) v = Math.min(v, dist[i + 1] + 1);
    if (row < size - 1) {
      v = Math.min(v, dist[i + size] + 1);
      if (col < size - 1) v = Math.min(v, dist[i + size + 1] + D2);
      if (col > 0) v = Math.min(v, dist[i + size - 1] + D2);
    }
    dist[i] = v;
  }
  return dist;
}

// Even-odd scanline fill of a footprint (outer ring minus holes) into the grid.
function rasterFootprint(grid, size, rings) {
  let minY = Infinity, maxY = -Infinity;
  for (const ring of rings) for (let i = 1; i < ring.length; i += 2) { minY = Math.min(minY, ring[i]); maxY = Math.max(maxY, ring[i]); }
  const rowA = Math.max(0, Math.ceil(minY - .5)), rowB = Math.min(size - 1, Math.floor(maxY - .5));
  const xs = [];
  for (let row = rowA; row <= rowB; row++) {
    const y = row + .5;
    xs.length = 0;
    for (const ring of rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ya = ring[j + 1], yb = ring[i + 1];
      if ((ya > y) !== (yb > y)) xs.push(ring[j] + (y - ya) * (ring[i] - ring[j]) / (yb - ya));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k] - .5)), to = Math.min(size - 1, Math.floor(xs[k + 1] - .5));
      for (let col = from; col <= to; col++) grid[row * size + col] = 1;
    }
  }
}

// Buildings of the surrounding tiles, shifted into this tile's local frame.
// Footprints belong to the tile holding their bbox centre, so a perimeter block
// owned by a neighbour can wrap a courtyard that lies in this tile. Only the
// adjacent level-0 tiles of the same zone matter, and only the buildings within
// `reach` m of this tile's square.
const HEART_MARGIN = 16;
function neighbourBuildings(tile, size, neighbours, reach = 80) {
  const originX = tile.originX ?? tile.x * size, originY = tile.originY ?? tile.y * size;
  const result = [];
  for (const other of neighbours ?? []) {
    if (!other?.buildings || other === tile || (other.level ?? 0) !== 0 || (other.zone ?? tile.zone) !== tile.zone) continue;
    const ox = (other.originX ?? other.x * size) - originX, oy = (other.originY ?? other.y * size) - originY;
    if (!Number.isFinite(ox) || !Number.isFinite(oy) || Math.abs(ox) > size * 1.5 || Math.abs(oy) > size * 1.5 ||
        !ox && !oy) continue;
    const move = ring => {
      const out = new Float64Array(ring.length);
      for (let i = 0; i < ring.length; i += 2) { out[i] = ring[i] + ox; out[i + 1] = ring[i + 1] + oy; }
      return out;
    };
    for (const b of other.buildings) {
      if (!b.ring || b.ring.length < 6 || b.flags & BF.UNDERGROUND) continue;
      const ring = move(b.ring), box = extent(ring);
      if (box.east < -reach || box.west > size + reach || box.north < -reach || box.south > size + reach) continue;
      result.push({ ...b, ring, holes: (b.holes ?? []).filter(hole => hole.length >= 6).map(move), shift: [ox, oy] });
    }
  }
  return result;
}

// Wide open hearts: connected open ground at least HEART_CLEAR from every
// footprint. A street is a narrow strip, a gate a narrow passage, so each big
// courtyard comes out as one component whether or not a lawn polygon maps it.
// When the engine supplies the neighbouring tiles the raster is padded by
// HEART_MARGIN m with their footprints, so a courtyard crossing a 512 m tile
// edge is one heart; it is returned only by the tile that owns its centroid, so
// it plants once. A component that still reaches the raster border is open
// beyond what is known (a missing neighbour, or no neighbours at all) and is
// discarded: planting there could put trees on a footprint nobody can see.
function openHearts(tile, size, near, bounded) {
  const originX = tile.originX ?? tile.x * size, originY = tile.originY ?? tile.y * size;
  const margin = bounded ? HEART_MARGIN : 0;
  const ext = size + 2 * margin;
  const solid = new Uint8Array(ext * ext);
  const shifted = ring => {
    const out = new Float64Array(ring.length);
    for (let i = 0; i < ring.length; i += 2) { out[i] = ring[i] + margin; out[i + 1] = ring[i + 1] + margin; }
    return out;
  };
  for (const b of [...tile.buildings ?? [], ...near]) {
    if (!b.ring || b.ring.length < 6 || b.flags & BF.UNDERGROUND) continue;
    rasterFootprint(solid, ext, [shifted(b.ring), ...(b.holes ?? []).filter(hole => hole.length >= 6).map(shifted)]);
  }
  const dist = chamfer(solid, ext);
  const core = new Uint8Array(ext * ext);
  for (let i = 0; i < core.length; i++) if (dist[i] >= HEART_CLEAR) core[i] = 1;
  const labels = new Int32Array(ext * ext);
  const stack = new Int32Array(ext * ext);
  const hearts = [];
  for (let i = 0; i < core.length; i++) {
    if (!core[i] || labels[i]) continue;
    const label = hearts.length + 1;
    let head = 0, top = 0, count = 0, sumX = 0, sumY = 0;
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    let border = false;
    labels[i] = label;
    stack[top++] = i;
    const cells = [];
    while (head < top) {
      const k = stack[head++], row = (k / ext) | 0, col = k % ext;
      cells.push(k);
      count++; sumX += col + .5; sumY += row + .5;
      if (col === 0 || row === 0 || col === ext - 1 || row === ext - 1) border = true;
      west = Math.min(west, col + .5); east = Math.max(east, col + .5);
      south = Math.min(south, row + .5); north = Math.max(north, row + .5);
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const r = row + dr, c = col + dc;
        if (r < 0 || c < 0 || r >= ext || c >= ext) continue;
        const j = r * ext + c;
        if (!core[j] || labels[j]) continue;
        labels[j] = label;
        stack[top++] = j;
      }
    }
    if (border) continue;
    // Ownership: the tile that holds the heart's centroid plants it.
    const lx = sumX / count - margin, ly = sumY / count - margin;
    if (lx < 0 || ly < 0 || lx >= size || ly >= size) continue;
    const local = new Int32Array(size * size);
    const id = hearts.length + 1;
    for (const k of cells) {
      const row = (k / ext) | 0, col = k % ext;
      const cx = col - margin, cy = row - margin;
      if (cx >= 0 && cy >= 0 && cx < size && cy < size) local[cy * size + cx] = id;
    }
    hearts.push({ area: count, x: lx, y: ly,
      bounds: { west: Math.max(0, west - margin), east: Math.min(size, east - margin),
        south: Math.max(0, south - margin), north: Math.min(size, north - margin) },
      labels: local, label: id });
  }
  return hearts;
}

function extent(ring) {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity, twiceArea = 0;
  for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
    const x = ring[b], y = ring[b + 1];
    west = Math.min(west, x);
    east = Math.max(east, x);
    south = Math.min(south, y);
    north = Math.max(north, y);
    twiceArea += ring[a] * y - x * ring[a + 1];
  }
  return { west, east, south, north, area: Math.abs(twiceArea) / 2 };
}

function overlaps(a, b, pad = 0) {
  return a.west < b.east + pad && a.east > b.west - pad && a.south < b.north + pad && a.north > b.south - pad;
}

function union(a, b) {
  return { west: Math.min(a.west, b.west), east: Math.max(a.east, b.east),
    south: Math.min(a.south, b.south), north: Math.max(a.north, b.north) };
}

function vertexKeys(ring) {
  const keys = new Set();
  // Adjacent OSM polygons repeat the shared nodes verbatim; a decimetre
  // tolerance only guards against rounding in the decoded tile.
  for (let i = 0; i < ring.length; i += 2) keys.add(`${Math.round(ring[i] * 10)},${Math.round(ring[i + 1] * 10)}`);
  return keys;
}

// Radius of the open middle kept on a large estate lawn for informal play.
// A fixed share of the lawn area scales with the courtyard instead of its
// bounding box, which can be much larger than the lawn itself.
function pitchReserve(court) {
  return (court.source === 'mapped' || court.source === 'enclosed') && court.area >= 650
    ? Math.sqrt(court.area * (court.origin === 'hole' ? HOLE_MIDDLE : .35) / Math.PI) : 0;
}

function at(segment, x, y) {
  const { ax, ay, dx, dy, length } = segment;
  const t = Math.max(0, Math.min(length, (x - ax) * dx + (y - ay) * dy));
  const u = ax + t * dx, v = ay + t * dy;
  return { u, v, d: Math.hypot(u - x, v - y) };
}

function segments(points, closed = false) {
  const result = [];
  for (let i = closed ? 0 : 2; i < points.length; i += 2) {
    const k = (i - 2 + points.length) % points.length, ax = points[k], ay = points[k + 1];
    const vx = points[i] - ax, vy = points[i + 1] - ay, length = Math.hypot(vx, vy);
    if (length > .01) result.push({ ax, ay, dx: vx / length, dy: vy / length, length });
  }
  return result;
}

function frameCourt(a, b, notch = false) {
  const alignment = a.dx * b.dx + a.dy * b.dy;
  if (notch ? alignment > -.96 : Math.abs(alignment) < .96) return;
  const base = (b.ax - a.ax) * a.dx + (b.ay - a.ay) * a.dy;
  const end = base + alignment * b.length;
  const lo = Math.max(0, Math.min(base, end)), hi = Math.min(a.length, Math.max(base, end));
  const gap = (b.ay - a.ay) * a.dx - (b.ax - a.ax) * a.dy;
  if (hi - lo < (notch ? 12 : 24) || Math.abs(gap) < (notch ? 14 : 18) || Math.abs(gap) > 66) return;
  const atPoint = (along, across) => [a.ax + along * a.dx - across * a.dy, a.ay + along * a.dy + across * a.dx];
  const x = (lo + hi) / 2;
  // A U enclosure opens along its arms. Parallel blocks instead need a
  // crossing between the two facing facades.
  const access = notch ? [...atPoint(lo + 2.5, gap / 2), ...atPoint(hi - 2.5, gap / 2)]
    : [...atPoint(x, 0), ...atPoint(x, gap)];
  return {
    ring: [...atPoint(lo + 2.5, 0), ...atPoint(hi - 2.5, 0), ...atPoint(hi - 2.5, gap), ...atPoint(lo + 2.5, gap)],
    link: segments(access)[0],
  };
}

// Big courtyards wrapped by one building's own holes: GENERIC or housing blocks
// of 4 m or more with a hole of 900 m2 and 24 m short side. The tile that owns
// the building (its bbox centre) takes the court, so it is planted exactly once
// with or without neighbour tiles; it sees the whole hole. A hole whose centre
// lies further than HOLE_REACH m outside the owner's square is not taken.
function holeBox(b, hole, size, shift = [0, 0]) {
  if (hole.length < 6 || !b.holes?.length || !(HOUSING.has(b.archetype) || b.archetype === ARCH.GENERIC) ||
      (b.height ?? 0) < 4) return;
  const box = extent(hole), cx = (box.west + box.east) / 2 - shift[0], cy = (box.south + box.north) / 2 - shift[1];
  if (cx < -HOLE_REACH || cy < -HOLE_REACH || cx >= size + HOLE_REACH || cy >= size + HOLE_REACH ||
      box.area < 900 || Math.min(box.east - box.west, box.north - box.south) < 24) return;
  return box;
}

export function estateCourts(tile, neighbours) {
  const size = tile.size ?? 512;
  const buildings = (tile.buildings ?? []).filter(b => b.ring?.length >= 6 && !(b.flags & BF.UNDERGROUND))
    .map(b => ({ ...b, bounds: extent(b.ring) }));
  const flats = buildings.filter(b => HOUSING.has(b.archetype) && (b.height ?? 0) >= 7)
    .sort((a, b) => a.id - b.id || a.bounds.west - b.bounds.west || a.bounds.south - b.bounds.south);
  const near = neighbourBuildings(tile, size, neighbours);
  if (!buildings.length && !near.length) return [];
  const courts = [];
  function add(id, rings, link, source, bounds = extent(rings[0]), extra = {}) {
    const holes = source === 'mapped' ? 0 : rings.slice(1).reduce((sum, hole) => sum + extent(hole).area, 0);
    const area = extra.area ?? (source === 'mapped'
      ? rings.reduce((sum, ring) => sum + extent(ring).area, 0)
      : bounds.area - holes);
    if (area < (source === 'notch' ? 170 : source === 'mapped' ? 300 : 390) || area > 7100 ||
        Math.min(bounds.east - bounds.west, bounds.north - bounds.south) < 14) return;
    const x = (bounds.west + bounds.east) / 2, y = (bounds.south + bounds.north) / 2;
    if (courts.some(court => contains(court.rings, x, y) || contains(rings, court.x, court.y))) return;
    courts.push({ id, rings, bounds, area, link, x, y, source, ...extra });
  }
  for (const b of buildings) {
    if (!b.holes?.length || !HOUSING.has(b.archetype) && !(b.archetype === ARCH.GENERIC &&
        b.bounds.area > 1500 && flats.some(flat => overlaps(flat.bounds, b.bounds, 45)))) continue;
    for (const hole of b.holes) {
      if (hole.length >= 6) add(b.id, [hole], undefined, 'hole');
    }
  }
  for (const b of buildings.sort((a, b) => a.id - b.id)) {
    if (b.ring.length < 14 || b.bounds.area < 450 || b.height < 6 ||
        !(HOUSING.has(b.archetype) || b.archetype === ARCH.GENERIC && b.levels >= 2)) continue;
    const arms = segments(b.ring, true).filter(segment => segment.length >= 12);
    for (let i = 0; i < arms.length; i++) for (let j = i + 1; j < arms.length; j++) {
      const court = frameCourt(arms[i], arms[j], true);
      if (!court) continue;
      const x = (court.ring[0] + court.ring[4]) / 2, y = (court.ring[1] + court.ring[5]) / 2;
      if (contains([b.ring], x, y)) continue;
      add(b.id, [court.ring], court.link, 'notch');
    }
  }
  // OSM splits one lawn into adjacent grass and garden polygons and the
  // estate blocks around them are often GENERIC rather than apartments, so
  // mapped courtyards are judged per contiguous garden group against every
  // substantial building, not only the housing archetypes.
  const blocks = buildings.filter(b => (b.height ?? 0) >= 4 && b.bounds.area >= 80);
  const groups = [];
  for (const a of [...tile.areas ?? []].filter(a => GARDENS.has(a.cls) && a.rings?.[0]?.length >= 6)
    .sort((a, b) => a.id - b.id)) {
    const ring = a.rings[0], bounds = extent(ring), keys = vertexKeys(ring);
    const hits = groups.filter(g => overlaps(g.bounds, bounds, 4) && [...g.keys].some(key => keys.has(key)));
    let group = hits[0];
    if (!group) groups.push(group = { id: a.id, rings: [], bounds, keys: new Set() });
    for (const other of hits.slice(1)) {
      group.rings.push(...other.rings);
      group.bounds = union(group.bounds, other.bounds);
      group.id = Math.min(group.id, other.id);
      for (const key of other.keys) group.keys.add(key);
      groups.splice(groups.indexOf(other), 1);
    }
    group.rings.push(ring);
    group.bounds = union(group.bounds, bounds);
    for (const key of keys) group.keys.add(key);
  }
  for (const { id, rings, bounds } of groups.sort((a, b) => a.id - b.id)) {
    const x = (bounds.west + bounds.east) / 2, y = (bounds.south + bounds.north) / 2;
    const around = [];
    for (const b of blocks) {
      if (!overlaps(bounds, b.bounds, 28)) continue;
      const nearest = segments(b.ring, true).map(segment => at(segment, x, y))
        .reduce((a, b) => b.d < a.d ? b : a);
      if (nearest.d < 50 && nearest.d > 2) around.push(nearest);
    }
    if (around.some((a, i) => around.slice(i + 1).some(b =>
      (a.u - x) * (b.u - x) + (a.v - y) * (b.v - y) < -.20 * a.d * b.d))) add(id, rings, undefined, 'mapped', bounds);
  }
  // Estates without a mapped lawn still have pairs of parallel apartment
  // blocks. Limit the search to local neighbours and actual facing segments.
  const slabs = flats.map(b => ({ ...b, faces: segments(b.ring, true).filter(segment => segment.length >= 23) }));
  for (let i = 0; i < slabs.length && courts.length < 24; i++) {
    const a = slabs[i];
    for (let j = i + 1; j < slabs.length && courts.length < 24; j++) {
      const b = slabs[j];
      if (!overlaps(a.bounds, b.bounds, 66)) continue;
      for (const one of a.faces) for (const two of b.faces) {
        const court = frameCourt(one, two);
        if (!court) continue;
        const x = (court.ring[0] + court.ring[4]) / 2, y = (court.ring[1] + court.ring[5]) / 2;
        if (buildings.some(b => hardPolygonNear([b.ring, ...b.holes ?? []], x, y, 4))) continue;
        add(hash32(a.id, b.id), [court.ring], court.link, 'between-blocks');
      }
    }
  }
  // Everything below is additive: it is judged after the four sources above,
  // so each of those courts keeps its exact position and identity.
  // Courtyards wrapped by the building's own ring. The 'hole' source above
  // needs apartment blocks or flats nearby; a long GENERIC perimeter block
  // with big holes and no flats is the same courtyard. Only the tile that owns
  // the building takes them (see holeBox), in both neighbour modes.
  for (const b of buildings) for (const hole of b.holes ?? []) {
    const box = holeBox(b, hole, size);
    if (box) add(b.id, [Array.from(hole)], undefined, 'enclosed', box, { origin: 'hole' });
  }
  // Holes owned by a neighbouring tile are planted by that tile; keep the
  // open-heart pass from planting the same lawn a second time.
  const foreign = [];
  for (const b of near) for (const hole of b.holes ?? []) if (holeBox(b, hole, size, b.shift)) foreign.push([Array.from(hole)]);
  // Wide hearts enclosed by blocks but without any mapped lawn.
  for (const heart of openHearts(tile, size, near, neighbours !== undefined)) {
    if (foreign.some(rings => contains(rings, heart.x, heart.y))) continue;
    const { west, east, south, north } = heart.bounds;
    add(hash32(Math.round(west), Math.round(south), Math.round(east), Math.round(north)),
      [[west, south, east, south, east, north, west, north]], undefined, 'enclosed', heart.bounds,
      { area: heart.area, labels: heart.labels, label: heart.label });
  }
  return courts;
}

export function planEstateCourts(tile, { quality, models, style, sampleGround, treeRoom = Infinity, neighbours = tile.neighbours } = {}) {
  // Faro already has a surveyed furnishing pass with a fixed tier budget.
  if (tile.level !== 0 || !quality || !tile.landcover?.cls?.length || !sampleGround || tile.mock ||
      inFaroStreetView(tile)) return [];
  const courts = estateCourts(tile, neighbours);
  const northern = [STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN, STYLE.MINHO_GRANITE].includes(style) ||
    (tile.zone === 0 && tile.originY > 190000);
  const trees = (northern ? NORTH_TREES : SOUTH_TREES).filter(name => models.has(name));
  if (!courts.length || !trees.length) return [];

  const { size, landcover, originX, originY, zone } = tile;
  const upper = quality === 'high' || quality === 'ultra';
  const fraction = quality === 'low' ? .36 : quality === 'medium' ? .62 : 1;
  const parking = [], blocked = [];
  for (const a of tile.areas ?? []) {
    if (!a.rings?.[0]?.length) continue;
    if (a.cls === AREA.PARKING) parking.push(a);
    if (!GARDENS.has(a.cls) && a.cls !== AREA.PARK) blocked.push(a);
  }
  const facades = [...tile.buildings ?? [], ...neighbourBuildings(tile, tile.size ?? 512, neighbours, HOLE_REACH + 8)]
    .filter(b => b.ring?.length >= 6 && !(b.flags & BF.UNDERGROUND)).map(b => [b.ring, ...b.holes ?? []]);
  const paths = [], roads = [];
  for (const road of tile.roads ?? []) {
    if (!road.pts || road.layer || road.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE)) continue;
    const sidewalk = hasSidewalk(road, 1) || hasSidewalk(road, -1) ? SIDEWALK_WIDTH : 0;
    const half = roadWidth(road, 'road') / 2 + sidewalk;
    for (const segment of segments(road.pts)) {
      const buffered = { ...segment, half, id: road.id };
      roads.push(buffered);
      if (PATH.has(road.cls)) paths.push(buffered);
    }
  }
  const entrances = (tile.points ?? []).filter(p => ENTRANCE.has(p.kind));
  const mappedTrees = (tile.points ?? []).filter(p => p.kind === PT.TREE);
  const existing = [];
  for (const { matrices, count } of models.values()) {
    if (!matrices) continue;
      for (let i = 0; i < count * 16; i += 16) existing.push({ x: matrices[i + 12], y: -matrices[i + 14] });
  }
  const raster = greeneryGroundMask(tile);
  const result = [], admitted = [];
  const footprint = (x, y, r, reach = 4) => x > reach + r && y > reach + r && x < size - reach - r && y < size - reach - r &&
    !facades.some(rings => hardPolygonNear(rings, x, y, 4 + r)) &&
    !roads.some(road => at(road, x, y).d < road.half + r + .5) &&
    !entrances.some(p => Math.hypot(p.x - x, p.y - y) < 6 + r) &&
    !existing.some(p => Math.hypot(p.x - x, p.y - y) < r + 2);
  const cell = (v) => Math.max(0, Math.min(landcover.n - 1, Math.floor(v * landcover.n / size)));
  // Hole courts owned by this tile may reach HOLE_REACH m past its square.
  const soft = (court, x, y, r) => contains(court.rings, x, y) &&
    footprint(x, y, r, court.origin === 'hole' ? -HOLE_REACH : 4) &&
    (!court.labels || court.labels[Math.floor(y) * size + Math.floor(x)] === court.label) &&
    ![[-r, 0], [r, 0], [0, -r], [0, r]].some(([u, v]) => !contains(court.rings, x + u, y + v)) &&
    !blocked.some(a => hardPolygonNear(a.rings, x, y, r + .5)) &&
    !hardRasterNear(size, raster, landcover, x, y, r + .5) &&
    SOIL.has(landcover.cls[cell(y) * landcover.n + cell(x)]) &&
    (!court.link || at(court.link, x, y).d > 2.6 + r);
  const z = (x, y) => sampleGround(x, y);
  const add = (court, model, x, y, yaw, scale, kind, heightScale = scale, draw = upper) => {
    const item = { model, x, y, z: z(x, y), yaw, scale, heightScale, court: court.id, kind };
    admitted.push(item);
    if (draw) result.push(item);
    return item;
  };
  const original = new Map();
  const extraRoom = upper ? Math.min(128, Math.max(0, treeRoom - 64)) : 0;
  treeRoom = Math.min(64, treeRoom);
  for (const court of courts) {
    // Enclosed hearts plant only in the additive High/Ultra pass, so Low and
    // Medium keep their exact plans for every court above.
    if (court.source === 'enclosed') continue;
    const { west, east, north, south } = court.bounds;
    const seed = hash32(zone, court.id, Math.round(originX + west), Math.round(originY + south));
    const present = mappedTrees.filter(p => contains(court.rings, p.x, p.y)).length;
    const cap = Math.max(0, Math.min(7, Math.max(1, Math.floor(court.area / 225))) - present);
    const treeCap = Math.ceil(cap * fraction);
    // Same central pitch reserve as the High/Ultra pass, applied to every
    // tier so the lower plans remain an exact prefix of the higher ones.
    const middle = pitchReserve(court);
    let accepted = 0;
    for (let attempt = 0; attempt < 96 && accepted < cap && treeRoom > 0; attempt++) {
      const h = hash32(seed, attempt);
      const x = west + (east - west) * ((h & 1023) + .5) / 1024;
      const y = south + (north - south) * (((h >>> 10) & 1023) + .5) / 1024;
      if (!soft(court, x, y, 1.15) || middle && Math.hypot(x - court.x, y - court.y) <= middle + 1.15 ||
          [...mappedTrees, ...admitted].some(p => Math.hypot(p.x - x, p.y - y) < (p.kind === 'shrub' ? 3 : 10))) continue;
      const model = trees[(h >>> 20) % trees.length];
      const scale = .95 + ((h >>> 27) & 31) / 160;
      add(court, model, x, y, (h & 255) * Math.PI / 128, scale, 'tree', scale, accepted < treeCap);
      accepted++;
      treeRoom--;
    }
    original.set(court, { accepted, base: Math.min(7, Math.max(1, Math.floor(court.area / 225))), present, seed });

    const shrub = trees.includes('olive') ? 'olive' : trees.includes('holm-oak') ? 'holm-oak' : trees[0];
    if (treeRoom >= 3 && court.area > 650 && seed % 3 !== 2) {
      for (let attempt = 0; attempt < 18; attempt++) {
        const h = hash32(seed, 77, attempt), x = west + (east - west) * (h & 255) / 256;
        const y = south + (north - south) * ((h >>> 8) & 255) / 256;
        if ([[-1.3, 0], [0, .6], [1.2, -.3]].some(([u, v]) => !soft(court, x + u, y + v, .85)) ||
            [...mappedTrees, ...admitted].some(p => Math.hypot(p.x - x, p.y - y) < 4)) continue;
        [-1.3, 0, 1.2].forEach((u, i) => add(court, shrub, x + u, y + [0, .6, -.3][i], i * 1.9, .23, 'shrub', .16));
        treeRoom -= 3;
        break;
      }
    }

    const bench = models.has('bench') ? 'bench' : models.has('bench-garden') ? 'bench-garden' : undefined;
    if (bench) {
      let found = false;
      for (const path of paths) {
        if (found || path.length < 3) continue;
        const anchor = at(path, court.x, court.y);
        for (const side of [-1, 1]) {
          const x = anchor.u + (path.half + 2.1) * side * path.dy;
          const y = anchor.v - (path.half + 2.1) * side * path.dx;
          if (!soft(court, x, y, 1.1) || admitted.some(p => Math.hypot(p.x - x, p.y - y) < 3)) continue;
          add(court, bench, x, y, Math.atan2(-path.dy, path.dx) + (side < 0 ? Math.PI : 0), 1, 'bench');
          found = true;
          break;
        }
      }
    }

    const car = CAR_MODELS.find(name => models.has(name));
    if (car && seed % 3 === 0) for (const p of parking) {
      const bounds = extent(p.rings[0]), x = (bounds.west + bounds.east) / 2, y = (bounds.south + bounds.north) / 2;
      if (!overlaps(court.bounds, bounds, 9) || !footprint(x, y, 2.6) ||
          admitted.some(p => Math.hypot(p.x - x, p.y - y) < 5)) continue;
      const axis = segments(p.rings[0], true).sort((a, b) => b.length - a.length)[0];
      if (!axis || ![[-2.35, -1.05], [2.35, -1.05], [-2.35, 1.05], [2.35, 1.05]].every(([u, v]) =>
        contains(p.rings, x + u * axis.dx - v * axis.dy, y + u * axis.dy + v * axis.dx))) continue;
      add(court, car, x, y, Math.atan2(-axis.dx, axis.dy), 1, 'car');
      break;
    }
  }

  // Keep the approved plan above untouched. Large High/Ultra courts receive a
  // second, additive pass so Low and Medium retain their exact prefix and buffers.
  if (upper) {
    for (const court of courts) if (court.source === 'enclosed')
      original.set(court, { accepted: 0, base: Math.min(7, Math.max(1, Math.floor(court.area / 225))), present: 0,
        seed: hash32(zone, court.id, Math.round(originX + court.bounds.west), Math.round(originY + court.bounds.south)) });
    let room = extraRoom;
    // Mapped estate lawns may draw on a further allowance: the per-tile tree
    // budget scaled for High/Ultra is far above the Round 2 cap, and every
    // courtyard item reuses an instanced family already emitted by the tile.
    let socialRoom = Math.min(64, extraRoom);
    let enclosedRoom = ENCLOSED_TILE_MAX;
    let pool = room, used = 0;
    const left = () => pool - used;
    const denseTrees = new Set();
    const free = (court, x, y, r, spacing) => {
      if (!soft(court, x, y, r)) return false;
      return ![...mappedTrees, ...admitted].some(p => Math.hypot(p.x - x, p.y - y) <
        (p.kind === 'shrub' ? 3 : denseTrees.has(p) ? 4.6 : spacing));
    };
    const plant = (court, x, y, h) => {
      if (left() <= 0 || !free(court, x, y, 1.15, 6)) return false;
      const model = trees[(h >>> 20) % trees.length];
      const scale = .95 + ((h >>> 27) & 31) / 160;
      const item = add(court, model, x, y, (h & 255) * Math.PI / 128, scale, 'tree', scale);
      denseTrees.add(item);
      used++;
      return true;
    };
    const orderedPaths = [...paths].sort((a, b) => (a.id ?? 0) - (b.id ?? 0) || a.ax - b.ax || a.ay - b.ay);
    // Enclosed courts come last, large first, each with its own allowance, so
    // a big courtyard is never starved by the smaller ones or by the tile budget.
    const order = [...courts.filter(court => court.source !== 'enclosed'),
      ...courts.filter(court => court.source === 'enclosed').sort((a, b) => b.area - a.area || a.x - b.x || a.y - b.y)];
    for (const court of order) {
      if (court.area < 650) continue;
      const enclosed = court.source === 'enclosed';
      const social = court.source === 'mapped' || enclosed;
      const wanted = enclosed ? enclosedGoal(court, (c, x, y) => soft(c, x, y, 1.15)) : 0;
      pool = enclosed ? Math.min(wanted + 5, enclosedRoom) : social ? room + socialRoom : room;
      used = 0;
      if (left() <= 0) continue;
      courtyard: {
        const { west, east, north, south } = court.bounds;
        const { accepted, base, present, seed } = original.get(court);
        const goal = enclosed ? Math.max(0, wanted - present) : Math.max(0, Math.min(21, Math.max(base, Math.round(base * 2.5),
          social ? 4 + court.area / 70 : 0)) - present - accepted);
        let placed = 0;
        // Mapped estate lawns are the social-housing courtyards: the middle
        // stays open for football, and trees gather in 4-8 clusters. Hole and
        // notch courts keep the approved Round 2 layout untouched.
        const middle = social ? pitchReserve(court) : 0;
        const outside = (x, y, radius = 0) => !middle || Math.hypot(x - court.x, y - court.y) > middle + radius;
        const clusterGoal = Math.min(goal, goal >= 3 ? Math.max(3, Math.ceil(goal * .55)) : goal);
        for (let attempt = 0; attempt < 28 && placed < clusterGoal && left() > 0; attempt++) {
          const h = hash32(seed, 101, attempt);
          const x = west + (east - west) * ((h & 1023) + .5) / 1024;
          const y = south + (north - south) * (((h >>> 10) & 1023) + .5) / 1024;
          const count = Math.min(clusterGoal - placed, (social ? 4 : 3) + ((h >>> 20) % 5));
          if (count < 3) continue;
          const radius = count === 3 ? 3.1 : 2.1 + count * .53;
          if (!outside(x, y, radius)) continue;
          const phase = (h & 255) * Math.PI / 128;
          const candidates = Array.from({ length: count }, (_, i) => {
            const angle = phase + i * Math.PI * 2 / count;
            return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, hash32(h, i)];
          });
          if (!candidates.every(([u, v]) => free(court, u, v, 1.15, 6))) continue;
          for (const [u, v, hash] of candidates) placed += Number(plant(court, u, v, hash));
        }

        const lineGoal = Math.min(goal, Math.max(placed, Math.round(goal * .8)));
        for (const path of orderedPaths) {
          if (placed >= lineGoal || left() <= 0) break;
          if (path.length < 12) continue;
          const centre = Math.max(0, Math.min(path.length,
            (court.x - path.ax) * path.dx + (court.y - path.ay) * path.dy));
          const side = (hash32(seed, path.id ?? 0) & 1) ? 1 : -1;
          const offset = path.half + 3.4;
          for (let step = -3; step <= 3 && placed < lineGoal && left() > 0; step++) {
            const along = centre + step * 8;
            if (along < 0 || along > path.length) continue;
            const x = path.ax + along * path.dx + side * offset * path.dy;
            const y = path.ay + along * path.dy - side * offset * path.dx;
            placed += Number(plant(court, x, y, hash32(seed, path.id ?? 0, step)));
          }
        }

        for (let attempt = 0; attempt < (enclosed ? 240 : 96) && placed < goal && left() > 0; attempt++) {
          const h = hash32(seed, 203, attempt);
          const x = west + (east - west) * ((h & 1023) + .5) / 1024;
          const y = south + (north - south) * (((h >>> 10) & 1023) + .5) / 1024;
          if (!outside(x, y)) continue;
          placed += Number(plant(court, x, y, h));
        }
        if (left() < 5) break courtyard;

        // A low bed flanks, rather than closes, the court's mapped or inferred entrance.
        const link = court.link ?? orderedPaths.map(path => ({ path, anchor: at(path, court.x, court.y) }))
          .filter(({ anchor }) => anchor.d < 45).sort((a, b) => a.anchor.d - b.anchor.d)[0]?.path;
        if (!link) break courtyard;
        const centre = Math.max(0, Math.min(link.length,
          (court.x - link.ax) * link.dx + (court.y - link.ay) * link.dy));
        const side = (seed & 1) ? 1 : -1;
        const offset = court.link ? 4 : (link.half ?? 0) + 2.3;
        const bed = Array.from({ length: 5 }, (_, i) => {
          const along = centre + (i - 2) * .92;
          return { along, x: link.ax + along * link.dx + side * offset * link.dy,
            y: link.ay + along * link.dy - side * offset * link.dx };
        });
        if (!bed.every(({ along, x, y }) => along >= 0 && along <= link.length && soft(court, x, y, .65) &&
            !admitted.some(p => Math.hypot(p.x - x, p.y - y) < 1.8))) break courtyard;
        const shrub = trees.includes('olive') ? 'olive' : trees.includes('holm-oak') ? 'holm-oak' : trees[0];
        for (const [i, { x, y }] of bed.entries()) {
          add(court, shrub, x, y, i * 1.9, .23, 'shrub', .16);
          used++;
        }
      }
      // Existing courts spend the Round 2 allowance first; only mapped
      // courtyards may fall through to the extra one.
      if (enclosed) { enclosedRoom -= used; continue; }
      const spent = used, fromRoom = Math.min(room, spent);
      room -= fromRoom;
      if (social) socialRoom -= spent - fromRoom;
    }
  }
  return result;
}
