import { classifyBuilding, hash32 } from '../../shared/archetypes.js';
import { ARCH, AREA, BF, LC, RF, ROAD, STYLE } from '../../shared/enums.js';
import { styleAt } from '../../shared/regions.js';
import { inPolygon } from '../engine/collision.js';
import { offsetPolyline, pointAlong } from '../ground/lines.js';
import { terrainSampler } from '../ground/terrain.js';
import {
  boundsOf, entirelySettled, infillRoadFilter, obstacleIndex, rectangleBounds, rectangleRing,
} from './infill-clearance.js';
import { buildingCentre, settlementBuildings } from './settlement-heights.js';
import { urbanCentres } from './urban-centres.js';

const RADIUS = 300, CELL = 4;
const MAX_HOUSES = 750;
const MAX_BLOCK_AREA = 65_000;
const HEIGHT_REFERENCE_REACH = 34;
const RESIDENTIAL_FRONTAGES = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.MODERN_APARTMENT,
  ARCH.CONTEMPORARY, ARCH.TOWER, ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.TERRACED_HOUSE, ARCH.HOTEL]);
export const URBAN_COVERAGE = Object.freeze({ protect: .38, target: .67 });
const VILLAGE_TARGET = .34;
const DEFAULT_VILLAGE = { pitch: 7.6, depth: 10.5, yard: 6, run: 3, single: .58, crossRidge: .3 };
const LOW_HOUSE = { pitch: 9.2, depth: 8.5, yard: 7, run: 3, single: .82, crossRidge: .14, material: 'plaster' };
const NORTHERN_HOUSE = { pitch: 6.8, depth: 10.5, yard: 5, run: 4, single: .20, crossRidge: .36 };
const COASTAL_HOUSE = { pitch: 6.5, depth: 12, yard: 9, run: 2, single: .70, crossRidge: .62, material: 'plaster' };
const VILLAGE_FOR_STYLE = {
  [STYLE.OESTE_RIBATEJO]: LOW_HOUSE,
  [STYLE.ALENTEJO_WHITE]: LOW_HOUSE,
  [STYLE.TRAS_OS_MONTES]: { ...NORTHERN_HOUSE, material: 'stone' },
  [STYLE.BEIRA_GRANITE]: { ...NORTHERN_HOUSE, single: .38, material: 'granite' },
  [STYLE.BEIRA_SCHIST]: { ...NORTHERN_HOUSE, material: 'schist' },
  [STYLE.CENTRO_LITORAL]: COASTAL_HOUSE,
  [STYLE.AVEIRO_NOUVEAU]: COASTAL_HOUSE,
};
const TERRACE_SETBACKS = [.24, .85, 1.6];
const DETACHED_SETBACKS = [.55, 1.4, 2.45];
const OPEN_LAND = new Set([AREA.GRASS, AREA.FOREST, AREA.FARMLAND, AREA.SAND, AREA.VINEYARD, AREA.ORCHARD, AREA.SCRUB]);
const frontsStreet = road => !(road.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE)) &&
  !road.layer && !road.landmarkId && ((road.cls >= ROAD.PRIMARY && road.cls <= ROAD.PEDESTRIAN &&
    (road.cls !== ROAD.SERVICE || Boolean(road.name))) ||
    (road.cls === ROAD.FOOTWAY && (Boolean(road.name) || road.width >= 2.5)));
const settled = land => land === LC.RESIDENTIAL || land === LC.BUILTUP;
const buildable = land => settled(land) || land === LC.ROAD_SURFACE;

const centresByTile = new Map();
for (const centre of urbanCentres) {
  const [zone, x, y] = centre;
  for (let ty = Math.floor((y - RADIUS) / 512); ty <= Math.floor((y + RADIUS) / 512); ty++) {
    for (let tx = Math.floor((x - RADIUS) / 512); tx <= Math.floor((x + RADIUS) / 512); tx++) {
      const key = `${zone}/${tx}/${ty}`;
      let centres = centresByTile.get(key);
      if (!centres) centresByTile.set(key, centres = []);
      centres.push(centre);
    }
  }
}

export function urbanCentresForTile({ zone, x, y }) {
  return centresByTile.get(`${zone}/${x}/${y}`);
}

function ringAt(ring, dx, dy) {
  return dx || dy ? Array.from(ring, (p, i) => p + (i % 2 ? dy : dx)) : ring;
}

// Use the original length and direction across a tile clip when both halves
// are available. Endpoints are rounded to the tile codec's centimetre grid.
function continuousStreets(streets) {
  const byId = new Map();
  for (const street of streets) {
    const key = `${street.id}/${street.left}/${street.right}`;
    let runs = byId.get(key);
    if (!runs) byId.set(key, runs = []);
    runs.push(street);
  }
  const result = [];
  const same = (a, b) => Math.abs(a.x - b.x) < .016 && Math.abs(a.y - b.y) < .016;
  for (const runs of byId.values()) {
    while (runs.length) {
      const { id, left, right, path } = runs.pop();
      let points = path.points;
      for (let i = runs.length - 1; i >= 0; i--) {
        const other = runs[i].path.points;
        if (same(points.at(-1), other[0])) points = [...points, ...other.slice(1)];
        else if (same(other.at(-1), points[0])) points = [...other, ...points.slice(1)];
        else continue;
        runs.splice(i, 1);
        i = runs.length;
      }
      result.push({ id, left, right,
        path: points === path.points ? path : offsetPolyline(points.flatMap(p => [p.x, p.y]), null, 0) });
    }
  }
  return result.sort((a, b) => a.id - b.id || a.path.points[0].x - b.path.points[0].x ||
    a.path.points[0].y - b.path.points[0].y);
}

function exactSum(a, b, sum) {
  const part = sum - a;
  return (a - (sum - part)) + (b - part) === 0;
}

function translateStreet(path, dx, dy) {
  let exact = true;
  const points = path.points.map(point => {
    const x = point.x + dx, y = point.y + dy;
    exact &&= exactSum(point.x, dx, x) && exactSum(point.y, dy, y);
    return { x, y, h: 0, dx: point.dx, dy: point.dy, length: point.length, distance: point.distance };
  });
  // The planner uses centreline samples only. An exact translation keeps
  // every segment delta and distance without building a second set of joins.
  return exact ? { points, length: path.length } : offsetPolyline(points.flatMap(p => [p.x, p.y]), null, 0);
}

function markStreet(grid, street) {
  const { n, labels } = grid;
  const { points } = street.path;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const pad = Math.max(street.left, street.right, CELL * .72);
    const minX = Math.max(0, Math.floor((Math.min(a.x, b.x) - pad) / CELL));
    const minY = Math.max(0, Math.floor((Math.min(a.y, b.y) - pad) / CELL));
    const maxX = Math.min(n - 1, Math.floor((Math.max(a.x, b.x) + pad) / CELL));
    const maxY = Math.min(n - 1, Math.floor((Math.max(a.y, b.y) + pad) / CELL));
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const dx = (x + .5) * CELL - a.x, dy = (y + .5) * CELL - a.y;
      const t = Math.max(0, Math.min(a.length, dx * a.dx + dy * a.dy));
      if ((dx - t * a.dx) ** 2 + (dy - t * a.dy) ** 2 <= pad ** 2) labels[y * n + x] = -1;
    }
  }
}

function markFootprints(grid, mapped) {
  const mask = new Uint8Array(grid.n ** 2);
  for (const { ring, holes } of mapped) {
    const bounds = boundsOf(ring);
    if (!bounds) continue;
    const minX = Math.max(0, Math.floor(bounds.minX / CELL)), minY = Math.max(0, Math.floor(bounds.minY / CELL));
    const maxX = Math.min(grid.n - 1, Math.floor(bounds.maxX / CELL));
    const maxY = Math.min(grid.n - 1, Math.floor(bounds.maxY / CELL));
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const i = y * grid.n + x;
      if (!mask[i] && inPolygon(ring, holes, (x + .5) * CELL, (y + .5) * CELL)) mask[i] = 1;
    }
  }
  return mask;
}

function findBlocks(grid, mapped, target) {
  const { n, cls, labels } = grid;
  const mask = markFootprints(grid, mapped);
  const blocks = [null];
  const queue = new Int32Array(n * n);
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] !== 0) continue;
    const id = blocks.length;
    let count = 1, street = 0, border = 0, occupied = 0, ground = 0;
    queue[0] = i;
    labels[i] = id;
    function visit(next) {
      if (labels[next] === 0) {
        labels[next] = id;
        queue[count++] = next;
      } else if (labels[next] === -1) street++;
      else if (labels[next] === -2) border++;
    }
    for (let j = 0; j < count; j++) {
      const cell = queue[j], x = cell % n;
      if (x === 0 || x === n - 1 || cell < n || cell >= labels.length - n) border++;
      if (settled(cls[cell])) {
        ground++;
        occupied += mask[cell];
      }
      if (x > 0) visit(cell - 1);
      if (x < n - 1) visit(cell + 1);
      if (cell >= n) visit(cell - n);
      if (cell < labels.length - n) visit(cell + n);
    }
    const area = ground * CELL ** 2;
    blocks.push(area >= 288 && count * CELL ** 2 <= MAX_BLOCK_AREA &&
      street >= 10 && street > border * 1.2 && occupied < ground * URBAN_COVERAGE.protect
      ? { remaining: area * target - occupied * CELL ** 2 } : null);
  }
  return blocks;
}

export function urbanInfillOrigin([, e, n]) {
  const halo = RADIUS + 48;
  return [Math.floor((e - halo) / CELL) * CELL, Math.floor((n - halo) / CELL) * CELL];
}

function streetWindow(tiles, ox, oy, size) {
  const bounds = new Map(), anchors = new Set();
  for (const tile of tiles) {
    const dx = tile.originX - ox, dy = tile.originY - oy;
    for (const road of tile.roads ?? []) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const { pts } = road;
      for (let i = 0; i + 1 < (pts?.length ?? 0); i += 2) {
        const x = pts[i], y = pts[i + 1];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
      bounds.set(road, { minX, minY, maxX, maxY });
      // Retain every fragment of a relevant way to keep its joined length,
      // frontage divisions and seeds. markStreet reaches at most 8 m.
      if (frontsStreet(road) && intersectsWindow(minX + dx, minY + dy, maxX + dx, maxY + dy, 8)) anchors.add(road.id);
    }
  }
  function intersectsWindow(minX, minY, maxX, maxY, pad) {
    return maxX >= -pad && maxY >= -pad && minX <= size + pad && minY <= size + pad;
  }
  return {
    anchors,
    roadWithinBounds(road, dx, dy, half) {
      const { minX, minY, maxX, maxY } = bounds.get(road);
      // offsetPolyline caps a regular miter at 2.5 widths and an inner
      // bevel's along-road reach at 45% of its shorter leg. Allow both,
      // the obstacle margin, and the final partially filled obstacle bin.
      const pad = 17 + Math.max(2.5 * half, half + .45 * Math.hypot(maxX - minX, maxY - minY));
      return intersectsWindow(minX + dx, minY + dy, maxX + dx, maxY + dy, pad);
    },
  };
}

function analyse(tile, tiles, centre, options, streetObstacles, reservedAreas, target) {
  // Work in a fixed, small local square so the same street halo yields the
  // same blocks and ordering regardless of which tile requests the plan.
  const halo = RADIUS + 48;
  const [ox, oy] = urbanInfillOrigin(centre);
  const size = halo * 2 + CELL, n = size / CELL;
  const grid = { n, step: CELL, cls: new Uint8Array(n * n), labels: new Int32Array(n * n) };
  grid.labels.fill(-2);
  const obstacles = obstacleIndex(size), mapped = [], streets = [], byTile = new Map();
  const window = streetWindow(tiles, ox, oy, size);
  for (const t of tiles) {
    const dx = t.originX - ox, dy = t.originY - oy;
    byTile.set(`${t.x}/${t.y}`, { tile: t, sample: terrainSampler(t) });
    const land = t.landcover;
    if (!land?.n || !land.cls) continue;
    for (let j = Math.max(0, dy / CELL); j < Math.min(n, (dy + t.size) / CELL); j++) {
      for (let i = Math.max(0, dx / CELL); i < Math.min(n, (dx + t.size) / CELL); i++) {
        const k = j * n + i;
        const li = Math.floor(((i + .5) * CELL - dx) * land.n / t.size);
        const lj = Math.floor(((j + .5) * CELL - dy) * land.n / t.size);
        grid.cls[k] = land.cls[lj * land.n + li];
        grid.labels[k] = 0;
      }
    }
    for (const b of t.buildings ?? []) {
      if (!b.ring) continue;
      const ring = ringAt(b.ring, dx, dy), holes = (b.holes ?? []).map(h => ringAt(h, dx, dy));
      mapped.push({ ring, holes });
      obstacles.add(ring, holes, b.landmark ? .6 : .1);
    }
    for (const area of t.areas ?? []) {
      if ((!reservedAreas.has(area.cls) && !OPEN_LAND.has(area.cls)) || !area.rings?.[0]) continue;
      const [ring, ...holes] = area.rings.map(r => ringAt(r, dx, dy));
      obstacles.add(ring, holes, .08);
    }
    for (const street of streetObstacles(t.roads, obstacles, dx, dy, true, frontsStreet, window)) {
      streets.push({ ...street, path: translateStreet(street.path, dx, dy) });
    }
  }
  for (const { ring, holes = [] } of options.landmarkFootprints) {
    const translate = r => ringAt(r, tile.originX - ox, tile.originY - oy);
    obstacles.add(translate(ring), holes.map(translate), .6);
  }
  for (const street of streets) markStreet(grid, street);
  const blocks = findBlocks(grid, mapped, target);
  return { ox, oy, grid, obstacles, blocks, streets: continuousStreets(streets), byTile };
}

function blockAt({ grid, blocks }, x, y) {
  const i = Math.floor(x / CELL), j = Math.floor(y / CELL);
  if (i < 0 || j < 0 || i >= grid.n || j >= grid.n) return null;
  return blocks[grid.labels[j * grid.n + i]];
}

function gradeAt(plan, x, y) {
  const e = plan.ox + x, n = plan.oy + y;
  const entry = plan.byTile.get(`${Math.floor(e / 512)}/${Math.floor(n / 512)}`);
  return entry?.sample(e - entry.tile.originX, n - entry.tile.originY);
}

function frontageHeightReferences(tiles) {
  const resolved = tiles.map(tile => settlementBuildings(tile, tiles));
  if (tiles.every((tile, i) => resolved[i] === tile.buildings)) return [];
  const references = [];
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    for (let j = 0; j < resolved[i].length; j++) {
      const b = resolved[i][j];
      if (!RESIDENTIAL_FRONTAGES.has(b.archetype) || b.landmark || !(b.levels > 0) ||
          b.flags & (BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND)) continue;
      const [x, y] = buildingCentre(b);
      const eave = b.height - (b.roofHeight ?? 0);
      if (Number.isFinite(x + y) && eave > 0 && Number.isFinite(eave)) {
        references.push({ x: tile.originX + x, y: tile.originY + y, id: b.id,
          levels: b.levels, eave, capped: b !== tile.buildings[j] });
      }
    }
  }
  return references;
}

function neighbouringHeight(references, plan, mx, my, dx, dy, box) {
  const east = plan.ox + box.x, north = plan.oy + box.y;
  let nearest, limit = HEIGHT_REFERENCE_REACH ** 2;
  for (const ref of references) {
    const x = ref.x - east, y = ref.y - north;
    const distance = x ** 2 + y ** 2;
    if (distance > limit || (ref.x - plan.ox - mx) * dx + (ref.y - plan.oy - my) * dy <= 0) continue;
    if (distance < limit || !nearest || ref.id < nearest.id) {
      nearest = ref;
      limit = distance;
    }
  }
  return nearest?.capped ? nearest : undefined;
}

function house(plan, tile, box, rank, distance, seed, village, detached, reference) {
  const grades = [gradeAt(plan, box.x, box.y)];
  for (let i = 0; i < box.ring.length; i += 2) grades.push(gradeAt(plan, box.ring[i], box.ring[i + 1]));
  const baseZ = Math.min(...grades);
  if (!Number.isFinite(baseZ) || Math.max(...grades) - baseZ > 6) return null;
  const planned = village ? 1 + Number((seed & 255) / 256 >= village.single) :
    rank === 1 ? 2 + Number(distance < 170 && seed % 4 !== 0) :
      2 + Number(distance < 220 || seed % 4 === 0) + Number(distance < 155 && seed % 3 !== 0);
  const levels = Math.min(planned, reference?.levels ?? planned);
  const ring = Float32Array.from(box.ring, (p, i) => p + (i % 2 ? plan.oy - tile.originY : plan.ox - tile.originX));
  const id = -(0x2_0000_0000 + seed);
  const crossRidge = village && ((seed >>> 8) & 255) / 256 < village.crossRidge;
  const roofDirection = (Math.atan2(-box.uy, box.ux) * 180 / Math.PI + (crossRidge ? 450 : 360)) % 360;
  const tags = { building: detached ? 'house' : 'terrace',
    'building:levels': String(levels), 'roof:direction': String(roofDirection) };
  if (village) {
    tags['roof:shape'] = (seed >>> 24) % 5 === 0 ? 'hipped' : 'gabled';
    if (village.material) tags['building:material'] = village.material;
  }
  const props = classifyBuilding({
    id, centroid: [box.x + plan.ox, box.y + plan.oy], rings: [ring], tags,
  }, { zone: tile.zone });
  if (village) {
    const eaveVariation = (((seed >>> 16) & 255) / 255 - .5) * .64;
    props.height += eaveVariation;
  }
  if (levels === reference?.levels) {
    // Keep a believable minimum floor height and allow small eave variation along a row.
    props.height = Math.min(props.height, props.roofHeight + Math.max(2.4 * levels, reference.eave + .4));
  }
  return { ...props, ring, id, holes: [], name: '', landmark: '', baseZ,
    groundZ: grades.reduce((a, b) => a + b, 0) / grades.length,
    seed: hash32(id), flags: props.flags | BF.HEIGHT_ESTIMATED, userData: { synthetic: true } };
}

function villageGaps(bays, run, seed) {
  const gaps = new Uint8Array(bays);
  for (let i = 1 + seed % run; i < bays; i += 2 + hash32(seed, i) % run) gaps[i] = 1;
  return gaps;
}

function reserveYard(plan, owner, box, block, dx, dy, village, seed, building) {
  const depth = village.yard - .5 + ((seed >>> 16) & 3) * .5;
  const reach = box.v + .35 + depth / 2;
  const x = box.x + dx * reach, y = box.y + dy * reach;
  const yard = rectangleBounds(x, y, box.ux, box.uy, box.u * 2 - .35, depth);
  if (blockAt(plan, x, y) !== block || !edgeClearance(yard, owner, plan) ||
      !entirelySettled(yard, plan.grid, settled) || plan.obstacles.conflicts(yard)) return;
  yard.ring = rectangleRing(yard);
  const grades = Array.from({ length: 4 }, (_, i) => gradeAt(plan, yard.ring[i * 2], yard.ring[i * 2 + 1]));
  if (!grades.every(Number.isFinite) || Math.max(...grades) - Math.min(...grades) > 2.4) return;
  const ring = Float32Array.from(yard.ring, (p, i) => p + (i % 2 ? plan.oy - owner.originY : plan.ox - owner.originX));
  building.userData.yard = { ring, grades, back: box.ux * dy - box.uy * dx > 0 ? 2 : 0 };
  plan.obstacles.add(yard.ring, [], .06);
  return { tile: owner, ring };
}

export function planUrbanInfill(tile, centres, options, streetObstacles, reservedAreas) {
  const tiles = [tile, ...options.neighbours.filter(t => t.zone === tile.zone && t.level === 0 &&
    (t.x !== tile.x || t.y !== tile.y))].sort((a, b) => a.x - b.x || a.y - b.y);
  if (tiles.length > 1) {
    const shared = new Set(tiles.flatMap(t => urbanCentresForTile(t) ?? []));
    centres = urbanCentres.filter(centre => shared.has(centre));
  }
  const owners = new Map(tiles.map(owner => [owner, []]));
  const previous = [];
  const heightReferences = frontageHeightReferences(tiles);
  for (const centre of centres) {
    const [zone, e, n, rank] = centre;
    const village = rank === 0 ? VILLAGE_FOR_STYLE[styleAt(zone, e, n)] ?? DEFAULT_VILLAGE : null;
    const plan = analyse(tile, tiles, centre, options, streetObstacles, reservedAreas,
      village ? VILLAGE_TARGET : URBAN_COVERAGE.target);
    const { ox, oy, grid, obstacles, streets, byTile } = plan;
    for (const entry of previous) {
      obstacles.add(ringAt(entry.ring, entry.tile.originX - ox, entry.tile.originY - oy));
    }
    for (const { id, path, left, right } of streets) {
      // Jitter the shared plot boundaries in villages, leaving complete empty
      // bays between small groups. Town and city terraces keep their W159 grid.
      const bays = Math.max(1, Math.round(path.length / (village?.pitch ?? 6.7)));
      const span = path.length / bays;
      if (span < 4.2) continue;
      const first = path.points[0];
      const rowSeed = village ? hash32(zone, id, Math.round((first.x + ox) * 10), Math.round((first.y + oy) * 10)) : 0;
      const gaps = village && [villageGaps(bays, village.run, rowSeed), villageGaps(bays, village.run, hash32(rowSeed, 1))];
      let start = 0;
      for (let i = 0, index = 0; i < bays; i++) {
        const end = (i + 1) * span + (village && i + 1 < bays
          ? ((hash32(rowSeed, i + 1) % 101) / 100 - .5) * span * .36 : 0);
        const a = pointAlong(path, start, index);
        const mid = pointAlong(path, village ? (start + end) / 2 : (i + .5) * span, a.index);
        const b = pointAlong(path, end, mid.index);
        const length = end - start;
        start = end;
        index = b.index;
        const width = Math.hypot(b.x - a.x, b.y - a.y);
        if (width < (village ? Math.max(4, length * .88) : span * .88)) continue;
        const ux = (b.x - a.x) / width, uy = (b.y - a.y) / width;
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        for (const side of [-1, 1]) {
          const breaks = gaps && gaps[(side + 1) / 2];
          if (breaks?.[i]) continue;
          const dx = -uy * side, dy = ux * side;
          const bend = Math.max(0, (mid.x - mx) * dx + (mid.y - my) * dy);
          const frontage = (side === 1 ? left : right) + bend;
          const block = blockAt(plan, mx + dx * (frontage + 4), my + dy * (frontage + 4));
          if (!block || block.remaining < 26) continue;
          const seed = hash32(tile.zone, id, Math.round((mx + ox) * 10), Math.round((my + oy) * 10), side);
          const depth0 = village ? village.depth - 1 + ((seed >>> 4) & 15) / 8 : 0;
          const depths = village ? [depth0, depth0 - 1.7, depth0 - 3.2] : [27 + (seed % 4), 23, 19, 15, 11, 8];
          const detached = Boolean(breaks && (i === 0 || breaks[i - 1]) && (i === bays - 1 || breaks[i + 1]));
          place: for (const setback of detached ? DETACHED_SETBACKS : TERRACE_SETBACKS) for (const depth of depths) {
            if (width * depth > block.remaining + 40) continue;
            const reach = frontage + setback + depth / 2;
            const x = mx + dx * reach, y = my + dy * reach;
            const distance = Math.hypot(x + ox - e, y + oy - n);
            if (distance > RADIUS || blockAt(plan, x, y) !== block ||
                blockAt(plan, x + dx * (depth / 2 + (village?.yard ?? 2.5)),
                  y + dy * (depth / 2 + (village?.yard ?? 2.5))) !== block) continue;
            const owner = byTile.get(`${Math.floor((x + ox) / 512)}/${Math.floor((y + oy) / 512)}`)?.tile;
            const houses = owners.get(owner);
            if (!houses || houses.length >= MAX_HOUSES) continue;
            const box = rectangleBounds(x, y, ux, uy, width - (detached ? .6 : .17), depth);
            // A decoded footprint can extend past its owner's edge. When a
            // neighbouring tile is unavailable, leave that strip unbuilt.
            if (!edgeClearance(box, owner, plan)) continue;
            if (!entirelySettled(box, grid, buildable) || obstacles.conflicts(box)) continue;
            box.ring = rectangleRing(box);
            const reference = neighbouringHeight(heightReferences, plan, mx, my, dx, dy, box);
            const building = house(plan, owner, box, rank, distance, seed, village, detached, reference);
            if (!building) continue;
            if (village) {
              const yard = reserveYard(plan, owner, box, block, dx, dy, village, seed, building);
              if (yard) previous.push(yard);
            }
            obstacles.add(box.ring, [], .06);
            block.remaining -= width * depth;
            previous.push({ tile: owner, ring: building.ring });
            houses.push(building);
            break place;
          }
        }
      }
    }
  }
  // Keep the original plot choices and quotas so clearing a road does not move other rows.
  const clearRoads = infillRoadFilter(tiles);
  return new Map([...owners].map(([owner, houses]) =>
    [`${owner.zone}/0/${owner.x}/${owner.y}`, clearRoads(owner, houses)]));
}

function edgeClearance(box, tile, { ox, oy, byTile }) {
  const left = box.minX + ox - tile.originX, right = tile.size - box.maxX - ox + tile.originX;
  const bottom = box.minY + oy - tile.originY, top = tile.size - box.maxY - oy + tile.originY;
  const dx = left < 24 ? -1 : right < 24 ? 1 : 0;
  const dy = bottom < 24 ? -1 : top < 24 ? 1 : 0;
  return (!dx || byTile.has(`${tile.x + dx}/${tile.y}`)) &&
    (!dy || byTile.has(`${tile.x}/${tile.y + dy}`)) &&
    (!dx || !dy || byTile.has(`${tile.x + dx}/${tile.y + dy}`));
}
