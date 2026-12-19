import { AREA, RF, ROAD, STYLE, TILE_SIZE, ZONE } from '../../shared/enums.js';
import { styleAt } from '../../shared/regions.js';
import { MeshBatch } from '../ground/buffers.js';
import { roadWidth } from '../ground/styles.js';
import { contains, ringBounds } from '../ground/water-footprint.js';
import { WATER_PROFILE, waterProfileForFeature } from './water-optics.js';

export const SMALL_RIVER_KEY = 'ocean.small-river';
const GRID = 2;
const INTERIOR_GRID = 2 * GRID;
const BANK_RANGE = 12;
const SURFACE_LIFT = 0.18;
const BED_CLEARANCE = 0.10;
const SEAM_BLEND = 18;
const BIN = 16;
const LINE_REACH = 64;
const ALENTEJO = new Set([STYLE.ALENTEJO_WHITE, STYLE.EVORA_HISTORIC]);
const plans = new WeakMap();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

function segments(points, closed = false, size = 0) {
  const edges = [];
  for (let i = closed ? 0 : 2; i < points.length; i += 2) {
    const j = (i + points.length - 2) % points.length;
    const ax = points[j], ay = points[j + 1], bx = points[i], by = points[i + 1];
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
    if (!(length > 0) || !Number.isFinite(length)) continue;
    const edge = { ax, ay, bx, by, dx, dy, length, inverse: 1 / length ** 2, i: j / 2, j: i / 2,
      west: Math.min(ax, bx), south: Math.min(ay, by), east: Math.max(ax, bx), north: Math.max(ay, by) };
    if (closed && ax === bx && (ax === 0 || ax === size)) edge.seam = 0;
    if (closed && ay === by && (ay === 0 || ay === size)) edge.seam = 1;
    edges.push(edge);
  }
  return edges;
}

function fraction(edge, x, y) {
  return clamp(((x - edge.ax) * edge.dx + (y - edge.ay) * edge.dy) * edge.inverse, 0, 1);
}

function distanceSquared(edge, x, y, t = fraction(edge, x, y)) {
  return (x - edge.ax - edge.dx * t) ** 2 + (y - edge.ay - edge.dy * t) ** 2;
}

function nearby(point, min, max, range) {
  return point >= min - range && point <= max + range;
}

function binsFor(edges, range, stride) {
  const bins = new Map();
  for (const edge of edges) {
    for (let j = Math.floor((edge.south - range) / BIN); j <= Math.floor((edge.north + range) / BIN); j++) {
      for (let i = Math.floor((edge.west - range) / BIN); i <= Math.floor((edge.east + range) / BIN); i++) {
        const key = i + j * stride;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(edge);
      }
    }
  }
  return bins;
}

function pathFor(line) {
  const edges = segments(line.pts);
  if (!edges.length || line.z?.length !== line.pts.length / 2 || !line.z.every(Number.isFinite)) return;
  const levels = Float64Array.from(line.z);
  // Smooth the draped DEM noise in the interior. Tile crossings retain the
  // line's shared endpoint heights, which are independent of clip area means.
  const length = edges.reduce((sum, edge) => sum + edge.length, 0);
  let along = 0;
  for (const edge of edges) {
    along += edge.length;
    const grade = lerp(line.z[0], line.z.at(-1), along / length);
    levels[edge.j] = grade;
  }
  for (let i = 1; i < levels.length - 1; i++) {
    const start = Math.max(0, i - 3), end = Math.min(levels.length - 1, i + 3);
    let sum = 0, weight = 0;
    for (let j = start; j <= end; j++) {
      const w = 4 - Math.abs(i - j);
      sum += w * line.z[j];
      weight += w;
    }
    levels[i] = lerp(levels[i], sum / weight, 0.25);
  }
  return { line, edges, levels, half: roadWidth(line, 'water') * 0.5 };
}

function crosses(area, path) {
  return path.edges.some(edge => contains(area, edge.ax, edge.ay) ||
    contains(area, edge.bx, edge.by) || contains(area, edge.ax + edge.dx * 0.5, edge.ay + edge.dy * 0.5));
}

function makePlan(tile, size) {
  if (tile.zone !== ZONE.MAINLAND || tile.level !== 0 || !tile.areas?.length ||
      !tile.areas.some(area => area.cls === AREA.WATER)) return;
  if (!ALENTEJO.has(styleAt(tile.zone, tile.originX + size / 2, tile.originY + size / 2))) return;
  const waterways = (tile.roads ?? []).filter(line => (line.cls === ROAD.STREAM || line.cls === ROAD.RIVER) &&
    !(line.flags & RF.TUNNEL) && roadWidth(line, 'water') <= 20);
  const paths = waterways.filter(line => waterProfileForFeature(line) === WATER_PROFILE.FRESH).map(pathFor).filter(Boolean);
  if (!paths.length) return;
  // Prefer the named stem to short drainage lines entering it. IDs break ties
  // consistently even when an OSM way is split into several tile records.
  paths.sort((a, b) => Number(Boolean(b.line.name)) - Number(Boolean(a.line.name)) ||
    a.line.id - b.line.id || b.edges.length - a.edges.length);
  const waters = tile.areas.filter(area => area.cls === AREA.WATER);
  const protectedWaters = waters.filter(area => waterProfileForFeature(area) !== WATER_PROFILE.FRESH);
  const eligible = paths.filter(path => !protectedWaters.some(area => crosses(area, path)));
  const bodies = [], stride = Math.ceil((size + 2 * LINE_REACH) / BIN) + 2;
  for (const area of waters) {
    if (protectedWaters.includes(area)) continue;
    const bounds = ringBounds(area.rings);
    if (!bounds) continue;
    const path = eligible.find(candidate => crosses(area, candidate));
    if (!path) continue;
    const banks = area.rings.flatMap(ring => segments(ring, true, size));
    if (!banks.some(edge => edge.seam === undefined)) continue;
    const bankBins = binsFor(banks.filter(edge => edge.seam === undefined), BANK_RANGE, stride);
    bodies.push({ area, bounds, banks, bankBins, stem: path.line.id });
  }
  if (!bodies.length) return;
  const ribbons = eligible.filter(path => bodies.some(({ area }) => crosses(area, path)));
  const areas = new Set(bodies.map(body => body.area)), roads = new Set(ribbons.map(path => path.line));
  const limits = { west: size, south: size, east: 0, north: 0 };
  function extend(west, south, east, north) {
    limits.west = Math.min(limits.west, west);
    limits.south = Math.min(limits.south, south);
    limits.east = Math.max(limits.east, east);
    limits.north = Math.max(limits.north, north);
  }
  for (const { bounds } of bodies) extend(bounds.west, bounds.south, bounds.east, bounds.north);
  const lines = ribbons.flatMap(path => path.edges.map(edge => {
    const { half } = path;
    const { west, south, east, north } = edge;
    extend(west - half, south - half, east + half, north + half);
    return { ...edge, path };
  }));
  const lineBins = binsFor(lines, LINE_REACH, stride);
  for (const body of bodies) {
    body.seams = body.banks.filter(edge => edge.seam !== undefined).flatMap(edge => {
      const horizontal = edge.seam === 1;
      const endpoint = lines.find(line => line.path.line.id === body.stem && [0, 1].some(end => {
        const x = end ? line.bx : line.ax, y = end ? line.by : line.ay;
        const along = horizontal ? x : y, start = horizontal ? edge.ax : edge.ay, stop = horizontal ? edge.bx : edge.by;
        return (horizontal ? y === edge.ay : x === edge.ax) &&
          along >= Math.min(start, stop) && along <= Math.max(start, stop);
      }));
      if (!endpoint) return [];
      const first = horizontal ? endpoint.ay === edge.ay : endpoint.ax === edge.ax;
      return [{ edge, height: endpoint.path.levels[first ? endpoint.i : endpoint.j] + SURFACE_LIFT }];
    });
  }

  function bankAt(x, y) {
    // Sample just inside the tile when a polygon has been clipped there.
    // Clipping edges determine coverage but are never treated as banks.
    const insideX = clamp(x, 0.0001, size - 0.0001), insideY = clamp(y, 0.0001, size - 0.0001);
    const key = Math.floor(x / BIN) + Math.floor(y / BIN) * stride;
    let bank = -BANK_RANGE, stem;
    for (const body of bodies) {
      const { area, bounds, bankBins } = body;
      if (!nearby(x, bounds.west, bounds.east, BANK_RANGE) || !nearby(y, bounds.south, bounds.north, BANK_RANGE)) continue;
      let squared = BANK_RANGE ** 2;
      for (const edge of bankBins.get(key) ?? []) squared = Math.min(squared, distanceSquared(edge, x, y));
      const inside = contains(area, insideX, insideY);
      let distance = Math.sqrt(squared);
      for (const { edge } of body.seams) {
        const across = edge.seam === 0 ? Math.abs(x - edge.ax) : Math.abs(y - edge.ay);
        const along = edge.seam === 0 ? y : x;
        const start = edge.seam === 0 ? edge.ay : edge.ax, end = edge.seam === 0 ? edge.by : edge.bx;
        if (across >= GRID * 2 || !nearby(along, Math.min(start, end), Math.max(start, end), BANK_RANGE)) continue;
        const edgeDistance = Math.min(Math.abs(along - start), Math.abs(along - end), BANK_RANGE);
        distance = lerp(edgeDistance, distance, across / (GRID * 2));
      }
      const signed = inside ? distance : -distance;
      if (signed > bank) { bank = signed; stem = body; }
    }
    let closest, nearest = Infinity, at = 0, stemClosest, stemDistance = Infinity, stemAt = 0;
    for (const edge of lineBins.get(key) ?? lines) {
      const t = fraction(edge, x, y), squared = distanceSquared(edge, x, y, t);
      if (nearby(x, edge.west, edge.east, edge.path.half) && nearby(y, edge.south, edge.north, edge.path.half)) {
        bank = Math.max(bank, edge.path.half - Math.sqrt(squared));
      }
      if (squared < nearest) { closest = edge; nearest = squared; at = t; }
      if (edge.path.line.id === stem?.stem && squared < stemDistance) {
        stemClosest = edge; stemDistance = squared; stemAt = t;
      }
    }
    if (stemClosest && bank >= 0 && contains(stem.area, insideX, insideY)) { closest = stemClosest; at = stemAt; }
    const { levels } = closest.path;
    let height = lerp(levels[closest.i], levels[closest.j], at) + SURFACE_LIFT;
    let seamDistance = SEAM_BLEND;
    for (const seam of stem?.seams ?? []) {
      const d = Math.sqrt(distanceSquared(seam.edge, x, y));
      if (d >= seamDistance) continue;
      seamDistance = d;
      height = lerp(seam.height, height, d / SEAM_BLEND);
    }
    return { bank, height, east: closest.dx / closest.length, north: closest.dy / closest.length };
  }
  return { areas, roads, limits, bankAt, size };
}

/** Reconstruct one water coverage field from the baked vectors and draped centre lines. */
export function smallRiverPlan(tile) {
  const identity = tile?.areas;
  if (!identity || tile.zone !== ZONE.MAINLAND || tile.level !== 0) return;
  const cached = plans.get(identity);
  if (cached?.roads === tile.roads && cached?.x === tile.originX && cached?.y === tile.originY) return cached.plan;
  const plan = makePlan(tile, tile.size ?? TILE_SIZE[tile.level]);
  // The terrain, paint and the worker's inland copy share the decoded arrays.
  plans.set(identity, { roads: tile.roads, x: tile.originX, y: tile.originY, plan });
  return plan;
}

export function buildSmallRiver(tile, plan) {
  const { limits, bankAt, size } = plan;
  const batch = new MeshBatch(tile);
  const writer = batch.get('gnd.water');
  const minX = Math.max(0, Math.floor(limits.west / INTERIOR_GRID) * INTERIOR_GRID);
  const minY = Math.max(0, Math.floor(limits.south / INTERIOR_GRID) * INTERIOR_GRID);
  const maxX = Math.min(size, Math.ceil(limits.east / INTERIOR_GRID) * INTERIOR_GRID);
  const maxY = Math.min(size, Math.ceil(limits.north / INTERIOR_GRID) * INTERIOR_GRID);
  const width = (maxX - minX) / GRID + 1;
  const nodes = new Array(width * ((maxY - minY) / GRID + 1));
  function point(x, y) {
    return { x, y, ...bankAt(x, y) };
  }
  function node(x, y) {
    const index = (y - minY) / GRID * width + (x - minX) / GRID;
    return nodes[index] ??= point(x, y);
  }
  function vertex(p) {
    return p.index ??= writer.vertex(p.x, p.y, p.height, 0, 1, 0, p.bank, p.east, p.north);
  }
  function triangle(a, b, c) {
    if (Math.max(a.bank, b.bank, c.bank) > 0) writer.triangle(vertex(a), vertex(b), vertex(c));
  }
  function fineCell(x, y) {
    const sw = node(x, y), se = node(x + GRID, y), ne = node(x + GRID, y + GRID), nw = node(x, y + GRID);
    const max = Math.max(sw.bank, se.bank, ne.bank, nw.bank);
    if (max < -GRID * Math.SQRT1_2) return;
    if (Math.min(sw.bank, se.bank, ne.bank, nw.bank) > 0) {
      triangle(sw, se, nw);
      triangle(se, ne, nw);
    } else {
      // The centre retains sub-grid channels without adding any overdraw.
      const centre = point(x + GRID / 2, y + GRID / 2);
      triangle(sw, se, centre);
      triangle(se, ne, centre);
      triangle(ne, nw, centre);
      triangle(nw, sw, centre);
    }
  }
  function coarse(x, y) {
    // Keep fine sampling at tile cuts so a neighbour can share every node.
    if (x <= 0 || y <= 0 || x + INTERIOR_GRID >= size || y + INTERIOR_GRID >= size ||
        x < minX || y < minY || x + INTERIOR_GRID > maxX || y + INTERIOR_GRID > maxY) return false;
    const min = Math.min(node(x, y).bank, node(x + INTERIOR_GRID, y).bank,
      node(x + INTERIOR_GRID, y + INTERIOR_GRID).bank, node(x, y + INTERIOR_GRID).bank);
    return min > INTERIOR_GRID * Math.SQRT2;
  }
  for (let y = minY; y < maxY; y += INTERIOR_GRID) for (let x = minX; x < maxX; x += INTERIOR_GRID) {
    if (!coarse(x, y)) {
      fineCell(x, y);
      fineCell(x + GRID, y);
      fineCell(x, y + GRID);
      fineCell(x + GRID, y + GRID);
      continue;
    }
    const right = x + INTERIOR_GRID, top = y + INTERIOR_GRID;
    const sw = node(x, y), se = node(right, y), ne = node(right, top), nw = node(x, top);
    const south = coarse(x, y - INTERIOR_GRID), east = coarse(right, y);
    const north = coarse(x, top), west = coarse(x - INTERIOR_GRID, y);
    if (south && east && north && west) {
      triangle(sw, se, nw);
      triangle(se, ne, nw);
      continue;
    }
    // Include the fine neighbour's midpoint to prevent T-junction cracks.
    const rim = [sw];
    if (!south) rim.push(node(x + GRID, y));
    rim.push(se);
    if (!east) rim.push(node(right, y + GRID));
    rim.push(ne);
    if (!north) rim.push(node(x + GRID, top));
    rim.push(nw);
    if (!west) rim.push(node(x, y + GRID));
    const centre = node(x + GRID, y + GRID);
    for (let i = 0, j = rim.length - 1; i < rim.length; j = i++) triangle(rim[j], rim[i], centre);
  }
  return batch.finish().map(mesh => ({ ...mesh, key: SMALL_RIVER_KEY }));
}

/** Seat the render bed under the same channel datum. Collision keeps the bake's DTM. */
export function lowerSmallRiverFloor(positions, plan) {
  const { limits: { west, south, east, north }, bankAt } = plan;
  let lowered = positions;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = -positions[i + 2];
    if (x < west || x > east || y < south || y > north) continue;
    const { bank, height } = bankAt(x, y), bed = height - BED_CLEARANCE;
    if (bank <= 0 || positions[i + 1] <= bed) continue;
    if (lowered === positions) lowered = positions.slice();
    lowered[i + 1] = bed;
  }
  return lowered;
}
