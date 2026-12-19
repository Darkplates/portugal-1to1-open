import { ROAD, RF, SURF } from '../../shared/enums.js';
import { lateralX, lateralY } from './lines.js';
import { RibbonClip } from './ribbon-clip.js';
import { roadSurface } from './styles.js';

const BIN = 16;
const EPSILON = 1e-7;
const GRADE_TOLERANCE = 0.65;
const APPROACH_JOIN_RADIUS = 1.5;
const MIN_SHARED_CARRIAGEWAY_WIDTH = 7;
const BIN_FIRST = -4;
const BIN_LAST = 36;
const BIN_STRIDE = BIN_LAST - BIN_FIRST;

class StreetBins {
  constructor() {
    // L0 roads normally occupy the tile and its small offset margin.
    this.local = new Array(BIN_STRIDE ** 2);
    this.overflow = new Map();
    this.insertionOrder = [];
    this.used = 0;
    this.wide = [0];
  }

  clear() {
    this.local.fill(undefined);
    this.overflow.clear();
    for (let i = 0; i < this.used; i++) this.insertionOrder[i][0] = 0;
    this.used = this.wide[0] = 0;
  }

  at(x, y, create = false) {
    const local = x >= BIN_FIRST && x < BIN_LAST && y >= BIN_FIRST && y < BIN_LAST;
    const key = local ? (y - BIN_FIRST) * BIN_STRIDE + x - BIN_FIRST : y * 65536 + x;
    let bin = local ? this.local[key] : this.overflow.get(key);
    if (!bin && create) {
      bin = this.insertionOrder[this.used] ??= [0];
      this.used++;
      if (local) this.local[key] = bin;
      else this.overflow.set(key, bin);
    }
    return bin;
  }
}

const STRIP_SIZE = 14; // six bounds and four XY pairs
const PLANE_SIZE = 5;

class StreetStrips {
  constructor(capacity) {
    this.data = new Float64Array(capacity * STRIP_SIZE);
    this.planes = new Float64Array(256 * PLANE_SIZE);
    this.nextPlane = 0;
    this.planeStarts = new Uint32Array(capacity);
    this.planeEnds = new Uint32Array(capacity);
    this.stamps = new Uint32Array(capacity);
    this.count = 0;
    this.entries = [];
    this.a = [];
    this.b = [];
    this.sides = [];
  }

  clear() {
    const count = this.count;
    this.planeEnds.fill(0, 0, count);
    this.stamps.fill(0, 0, count);
    this.entries.fill(undefined, 0, count);
    this.a.fill(undefined, 0, count);
    this.b.fill(undefined, 0, count);
    this.nextPlane = this.count = 0;
  }

  add(bounds, entry, a, b, side, p, q) {
    const id = this.count++, at = id * STRIP_SIZE, points = bounds.points;
    if (at === this.data.length) {
      this.data = double(this.data);
      this.planeStarts = double(this.planeStarts);
      this.planeEnds = double(this.planeEnds);
      this.stamps = double(this.stamps);
    }
    const data = this.data;
    const quad = !p;
    const x = points[0], y = points[1], bx = points[p], by = points[p + 1], cx = points[q], cy = points[q + 1];
    data[at] = quad ? bounds.minX : Math.min(x, bx, cx);
    data[at + 1] = quad ? bounds.maxX : Math.max(x, bx, cx);
    data[at + 2] = quad ? bounds.minY : Math.min(y, by, cy);
    data[at + 3] = quad ? bounds.maxY : Math.max(y, by, cy);
    data[at + 4] = Math.min(a.h, b.h) - GRADE_TOLERANCE;
    data[at + 5] = Math.max(a.h, b.h) + GRADE_TOLERANCE;
    if (quad) data.set(points, at + 6);
    else {
      data[at + 6] = x; data[at + 7] = y;
      data[at + 8] = bx; data[at + 9] = by;
      data[at + 10] = cx; data[at + 11] = cy;
      data[at + 12] = x; data[at + 13] = y;
    }
    this.entries[id] = entry; this.a[id] = a; this.b[id] = b; this.sides[id] = side;
    return id;
  }

  planeEnd(id) {
    if (this.planeEnds[id]) return this.planeEnds[id] - 1;
    if (this.nextPlane + 4 * PLANE_SIZE > this.planes.length) this.planes = double(this.planes);
    const data = this.data, planes = this.planes, start = id * STRIP_SIZE + 6;
    let end = this.planeStarts[id] = this.nextPlane;
    for (let i = start, j = start + 6; i < start + 8; j = i, i += 2) {
      const x = data[j], y = data[j + 1];
      const dx = data[i] - x, dy = data[i + 1] - y, length = Math.hypot(dx, dy);
      if (!(length > EPSILON)) continue;
      const nx = -dy / length, ny = dx / length;
      planes[end] = x; planes[end + 1] = y;
      planes[end + 2] = nx; planes[end + 3] = ny; planes[end + 4] = x * nx + y * ny;
      end += PLANE_SIZE;
    }
    this.nextPlane = end;
    this.planeEnds[id] = end + 1;
    return end;
  }
}

function double(array) {
  const result = new array.constructor(array.length * 2);
  result.set(array);
  return result;
}

function laneBounds(a, b, low, high, bounds) {
  const ax = lateralX(a, low), ay = lateralY(a, low);
  const bx = lateralX(b, low), by = lateralY(b, low);
  const cx = lateralX(b, high), cy = lateralY(b, high);
  const dx = lateralX(a, high), dy = lateralY(a, high);
  bounds.minX = Math.min(ax, bx, cx, dx); bounds.minY = Math.min(ay, by, cy, dy);
  bounds.maxX = Math.max(ax, bx, cx, dx); bounds.maxY = Math.max(ay, by, cy, dy);
  const p = bounds.points;
  p[0] = ax; p[1] = ay; p[2] = bx; p[3] = by;
  p[4] = cx; p[5] = cy; p[6] = dx; p[7] = dy;
  return bounds;
}

function boundarySide(planes, i, x, y) {
  const t = (x - planes[i]) * planes[i + 2] + (y - planes[i + 1]) * planes[i + 3];
  return Math.abs(t) <= EPSILON ? 0 : t;
}

function occupiedInterval(points, table, id, interval) {
  const end = table.planeEnd(id), planes = table.planes;
  let first = 0, last = 1;
  for (let i = table.planeStarts[id]; i < end; i += PLANE_SIZE) {
    const nx = planes[i + 2], ny = planes[i + 3], origin = planes[i + 4];
    const start = Math.max(points[0] * nx + points[1] * ny, points[6] * nx + points[7] * ny) - origin;
    const end = Math.max(points[2] * nx + points[3] * ny, points[4] * nx + points[5] * ny) - origin;
    if (start < -EPSILON && end < -EPSILON) return;
    if (start < -EPSILON) first = Math.max(first, start / (start - end));
    else if (end < -EPSILON) last = Math.min(last, start / (start - end));
    if (last - first <= EPSILON) return;
  }
  interval[0] = first;
  interval[1] = last;
  return true;
}

// Each outside fragment is final for this obstacle. Only the single inside
// fragment needs to continue to the next half-plane of the convex strip.
function subtract(face, table, strip, output, scratch, size) {
  const first = output.length;
  const sides = scratch.sides;
  const end = table.planeEnd(strip), planes = table.planes;
  for (let k = table.planeStarts[strip]; k < end; k += PLANE_SIZE) {
    const data = scratch.coords, points = face.items;
    let hasInside = false, hasOutside = false;
    for (let i = 0; i < face.length; i++) {
      const p = points[i];
      const side = sides[i] = boundarySide(planes, k, data[p], data[p + 1]);
      hasInside ||= side > 0;
      hasOutside ||= side < 0;
    }
    if (!hasOutside) continue;
    if (!hasInside) {
      // The uncut face was already outside at least one plane.
      output.length = first;
      return false;
    }
    const inside = scratch.list(), outside = scratch.list();
    for (let i = 0, j = face.length - 1; i < face.length; j = i++) {
      const a = sides[j], b = sides[i];
      if (a * b < 0) {
        const crossing = scratch.crossing(points[j], points[i], a / (a - b), size);
        inside.push(crossing);
        outside.push(crossing);
      }
      if (b >= 0) inside.push(points[i]);
      if (b <= 0) outside.push(points[i]);
    }
    output.push(outside);
    face = inside;
  }
  return true;
}

export function outsideStreetStrips(faces, { table, strips }, scratch, size) {
  for (let i = 0; i < strips.length && faces.length; i++) {
    const strip = strips[i], remaining = scratch.list();
    for (let j = 0; j < faces.length; j++) {
      const face = faces.items[j];
      if (!subtract(face, table, strip, remaining, scratch, size)) remaining.push(face);
    }
    faces = remaining;
  }
  return faces;
}

function isCarriageway(road) {
  return road.cls >= ROAD.MOTORWAY && (road.cls <= ROAD.PEDESTRIAN || road.cls === ROAD.LINK);
}

function nodeKey(point) {
  // Baked roads are clipped to a 512 m tile and quantized to centimetres.
  return Math.round(point.y * 100) * 1048576 + Math.round(point.x * 100);
}

function isJunctionRoad(entry) {
  // Wide carriageways can share a full ribbon on flat junction approaches.
  return entry.kind === 'road' && !entry.owner && entry.width >= MIN_SHARED_CARRIAGEWAY_WIDTH &&
    (entry.road.cls <= ROAD.LIVING_STREET || entry.road.cls === ROAD.LINK);
}

function connectLevelJunctions(entries) {
  const terminals = new Map(), flatRoads = [];
  for (const entry of entries) {
    if (!isJunctionRoad(entry)) continue;
    const points = entry.path.points;
    if (!points.some((point, i) => i > 0 && point.h === points[i - 1].h)) continue;
    flatRoads.push(entry);
    for (const point of [points[0], points.at(-1)]) {
      const key = nodeKey(point);
      let bin = terminals.get(key);
      if (!bin) terminals.set(key, bin = []);
      bin.push({ point, entry });
    }
  }
  for (const entry of flatRoads) {
    for (const point of entry.path.points) {
      const ends = terminals.get(nodeKey(point));
      if (!ends) continue;
      for (const { point: end, entry: other } of ends) {
        if (entry === other || entry.road.cls !== other.road.cls ||
            entry.layer !== other.layer || point.h !== end.h) continue;
        const lower = entry.rank > other.rank ? entry : other;
        (lower.levelJunctions ??= new Set()).add(lower === entry ? other : entry);
      }
    }
  }
}

function connectBridgeApproaches(entries) {
  const ends = new Map(), terminals = [];
  function connect(entry, point, end) {
    if ((entry.road.layer ?? 0) === (end.entry.road.layer ?? 0) ||
        Math.abs(end.point.h - point.h) > GRADE_TOLERANCE) return;
    (entry.approaches ??= new Set()).add(end.entry);
    (end.entry.approaches ??= new Set()).add(entry);
  }
  for (const entry of entries) {
    if (!(entry.road.flags & RF.BRIDGE) || !isCarriageway(entry.road)) continue;
    for (const point of [entry.path.points[0], entry.path.points.at(-1)]) {
      const key = nodeKey(point);
      let nodes = ends.get(key);
      if (!nodes) ends.set(key, nodes = []);
      const end = { entry, point };
      nodes.push(end);
      terminals.push(end);
    }
  }
  if (!ends.size) return;
  for (const entry of entries) {
    if (entry.road.flags & RF.BRIDGE || !isCarriageway(entry.road)) continue;
    const points = entry.path.points;
    for (const point of points) {
      for (const end of ends.get(nodeKey(point)) ?? []) connect(entry, point, end);
    }
    // Surveyed ways can end on either side of the same deck joint.
    for (const point of [points[0], points.at(-1)]) {
      for (const end of terminals) {
        if ((point.x - end.point.x) ** 2 + (point.y - end.point.y) ** 2 <= APPROACH_JOIN_RADIUS ** 2) connect(entry, point, end);
      }
    }
  }
}

/** Spatial index of the actual offset carriageways and their raised sidewalks. */
let layoutWorkspace;

function newLayoutWorkspace(entries) {
  // Most spans contribute one strip per band. Only folded joins need
  // additional slots, so the common build avoids copying growing buffers.
  let capacity = 0;
  for (const { road, left, right, path } of entries) {
    capacity += (path.sections.length - 1) * (Number(isCarriageway(road)) + Number(left) + Number(right));
  }
  return {
    carriageways: new StreetBins(), sidewalks: new StreetBins(),
    table: new StreetStrips(Math.max(256, Math.ceil(capacity * 1.125))),
  };
}

export function streetLayout(entries, sidewalkWidth) {
  const workspace = layoutWorkspace ?? newLayoutWorkspace(entries);
  layoutWorkspace = undefined;
  const { table, carriageways, sidewalks } = workspace;
  const probe = { minX: 0, minY: 0, maxX: 0, maxY: 0, points: new Float64Array(8) };
  let stamp = 0;
  connectBridgeApproaches(entries);
  const ranked = entries.slice().sort((a, b) => a.road.cls - b.road.cls || (a.road.id ?? 0) - (b.road.id ?? 0));
  for (const [rank, entry] of ranked.entries()) {
    entry.rank = rank;
    entry.layer = entry.road.layer ?? 0;
    const carriageway = isCarriageway(entry.road);
    if (!carriageway && !entry.left && !entry.right) continue;
    const { sections } = entry.path;
    for (let i = 1; i < sections.length; i++) {
      const a = sections[i - 1], b = sections[i];
      if (carriageway) add(entry, a, b, -entry.half, entry.half, 0);
      if (entry.left) add(entry, a, b, entry.half, entry.half + sidewalkWidth, 1);
      if (entry.right) add(entry, a, b, -entry.half - sidewalkWidth, -entry.half, -1);
    }
  }
  connectLevelJunctions(ranked);

  function add(entry, a, b, low, high, side) {
    laneBounds(a, b, low, high, probe);
    const p = probe.points;
    const first = turn(p, 0, 2, 4), second = turn(p, 0, 4, 6);
    if (first > EPSILON && second > EPSILON && turn(p, 2, 4, 6) >= 0 && turn(p, 4, 6, 0) >= 0) {
      insert(table.add(probe, entry, a, b, side, 0, 0), side);
      return;
    }
    // At a folded bevel use the same individual front faces as the ribbon.
    if (first > EPSILON) insert(table.add(probe, entry, a, b, side, 2, 4), side);
    if (second > EPSILON) insert(table.add(probe, entry, a, b, side, 4, 6), side);
  }

  function insert(strip, side) {
    const at = strip * STRIP_SIZE, data = table.data;
    const x0 = Math.floor(data[at] / BIN), x1 = Math.floor(data[at + 1] / BIN);
    const y0 = Math.floor(data[at + 2] / BIN), y1 = Math.floor(data[at + 3] / BIN);
    const bins = side ? sidewalks : carriageways;
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) {
      bins.wide[++bins.wide[0]] = strip;
    } else {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const bin = bins.at(x, y, true);
        bin[++bin[0]] = strip;
      }
    }
  }

  function collect(bin, bounds, entry, minH, maxH, found) {
    const { data, stamps, entries, sides } = table;
    const minX = bounds.minX - EPSILON, maxX = bounds.maxX + EPSILON;
    const minY = bounds.minY - EPSILON, maxY = bounds.maxY + EPSILON;
    for (let i = 1, count = bin[0]; i <= count; i++) {
      const strip = bin[i];
      if (stamps[strip] === stamp) continue;
      stamps[strip] = stamp;
      const other = entries[strip], at = strip * STRIP_SIZE;
      if (entry === other || sides[strip] && other.rank >= entry.rank ||
          minH > data[at + 5] || maxH < data[at + 4] ||
          !(data[at] <= maxX && data[at + 1] >= minX && data[at + 2] <= maxY && data[at + 3] >= minY) ||
          entry.layer !== other.layer && !entry.approaches?.has(other)) continue;
      found.push(strip);
    }
  }

  function scan(bins, bounds, entry, minH, maxH, found, x0, x1, y0, y1) {
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) {
      for (let i = 0; i < bins.used; i++) collect(bins.insertionOrder[i], bounds, entry, minH, maxH, found);
    } else if (x0 >= BIN_FIRST && x1 < BIN_LAST && y0 >= BIN_FIRST && y1 < BIN_LAST) {
      const { local } = bins;
      for (let y = y0; y <= y1; y++) {
        const row = (y - BIN_FIRST) * BIN_STRIDE - BIN_FIRST;
        for (let x = x0; x <= x1; x++) {
          const bin = local[row + x];
          if (bin) collect(bin, bounds, entry, minH, maxH, found);
        }
      }
    } else {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const bin = bins.at(x, y);
        if (bin) collect(bin, bounds, entry, minH, maxH, found);
      }
    }
    collect(bins.wide, bounds, entry, minH, maxH, found);
  }

  // Queries are consumed synchronously by the ribbon and sidewalk emitters.
  const found = [], cuts = { table, strips: found };
  const interval = new Float64Array(2);
  function query(bounds, entry, minH, maxH, includeSidewalks = false) {
    stamp++;
    found.length = 0;
    const x0 = Math.floor(bounds.minX / BIN), x1 = Math.floor(bounds.maxX / BIN);
    const y0 = Math.floor(bounds.minY / BIN), y1 = Math.floor(bounds.maxY / BIN);
    scan(carriageways, bounds, entry, minH, maxH, found, x0, x1, y0, y1);
    if (includeSidewalks) scan(sidewalks, bounds, entry, minH, maxH, found, x0, x1, y0, y1);
    return found.length ? found : undefined;
  }

  function carriagewayCuts(entry, low, high) {
    return (a, b) => query(laneBounds(a, b, low, high, probe), entry, Math.min(a.h, b.h), Math.max(a.h, b.h)) && cuts;
  }

  const junctionClip = new RibbonClip();
  function sharedJunctionArea(entry) {
    const { levelJunctions, half, path: { sections } } = entry;
    const sharedArea = new Map();
    for (let i = 1; i < sections.length; i++) {
      const a = sections[i - 1], b = sections[i];
      if (a.h !== b.h) continue;
      const bounds = laneBounds(a, b, -half, half, probe);
      const candidates = query(bounds, entry, a.h, a.h);
      if (!candidates) continue;
      for (const strip of candidates) {
        const other = table.entries[strip];
        if (!levelJunctions.has(other) || table.a[strip].h !== a.h || table.b[strip].h !== a.h) continue;
        const area = stripOverlapArea(bounds.points, table, strip, junctionClip);
        if (area > EPSILON) sharedArea.set(other, (sharedArea.get(other) ?? 0) + area);
      }
    }
    return sharedArea;
  }

  const sharedAreas = new Map(), sharedRoads = new Set();
  for (const entry of ranked) {
    if (!entry.levelJunctions) continue;
    const overlaps = sharedJunctionArea(entry);
    if (!overlaps.size) continue;
    sharedAreas.set(entry, overlaps);
    for (const [other, area] of overlaps) {
      // One metre of the narrower carriageway distinguishes a shared ribbon
      // from an ordinary miter. Clear smaller overlaps at its adjoining ends.
      if (area >= Math.min(entry.width, other.width)) {
        sharedRoads.add(entry);
        sharedRoads.add(other);
      }
    }
  }
  const junctionOwners = new Map();
  for (const [entry, overlaps] of sharedAreas) {
    const peers = new Set([...overlaps.keys()].filter(other => sharedRoads.has(entry) || sharedRoads.has(other)));
    if (peers.size) junctionOwners.set(entry, peers);
  }

  function levelJunctionCuts(entry, low, high) {
    const owners = junctionOwners.get(entry);
    const peers = entry.drapePeers;
    const crossings = entry.crossings;
    if (!owners && !peers && !crossings) return;
    return (a, b) => {
      const draped = peers && a.drape === 1 && b.drape === 1;
      const level = owners && a.h === b.h;
      if (!draped && !level && !crossings) return;
      const candidates = query(laneBounds(a, b, low, high, probe), entry, Math.min(a.h, b.h), Math.max(a.h, b.h));
      if (!candidates) return;
      let count = 0;
      for (let i = 0; i < candidates.length; i++) {
        const strip = candidates[i], other = table.entries[strip];
        if (crossings?.has(other) ||
            level && owners.has(other) && table.a[strip].h === a.h && table.b[strip].h === a.h ||
            draped && peers.has(other) && other.rank < entry.rank && table.a[strip].drape === 1 && table.b[strip].drape === 1) {
          candidates[count++] = strip;
        }
      }
      candidates.length = count;
      return count ? cuts : undefined;
    };
  }

  const blocked = [];
  const clear = [];
  function sidewalkIntervals(entry, low, high, a, b) {
    const bounds = laneBounds(a, b, low, high, probe);
    const candidates = query(bounds, entry, Math.min(a.h, b.h), Math.max(a.h, b.h), true);
    if (!candidates) return;
    let occupied = 0;
    clear.length = 0;
    for (const strip of candidates) {
      if (!occupiedInterval(bounds.points, table, strip, interval)) continue;
      const first = interval[0], last = interval[1];
      if (first === 0 && last === 1) return clear;
      let i = occupied++;
      while (i > 0 && blocked[(i - 1) * 2] > first) {
        blocked[i * 2] = blocked[(i - 1) * 2];
        blocked[i * 2 + 1] = blocked[(i - 1) * 2 + 1];
        i--;
      }
      blocked[i * 2] = first;
      blocked[i * 2 + 1] = last;
    }
    if (!occupied) return;
    let from = 0;
    for (let i = 0; i < occupied * 2; i += 2) {
      const first = blocked[i], last = blocked[i + 1];
      if (from + EPSILON < first) clear.push(from, first);
      from = Math.max(from, last);
    }
    if (from + EPSILON < 1) clear.push(from, 1);
    return clear;
  }

  function streetAt(entry, x, y, h, dx, dy, margin = 0, minAlignment = 0) {
    probe.minX = x - margin; probe.minY = y - margin;
    probe.maxX = x + margin; probe.maxY = y + margin;
    const strips = query(probe, entry, h, h);
    if (!strips) return;
    let best, alignment = -1;
    candidate: for (const strip of strips) {
      const end = table.planeEnd(strip), planes = table.planes;
      for (let p = table.planeStarts[strip]; p < end; p += PLANE_SIZE) {
        if (!(boundarySide(planes, p, x, y) >= -margin)) continue candidate;
      }
      const a = table.a[strip], b = table.b[strip], other = table.entries[strip];
      const ex = b.x - a.x, ey = b.y - a.y, length = Math.hypot(ex, ey);
      if (length <= EPSILON) continue;
      const parallel = Math.abs(dx * ex + dy * ey) / length;
      if (parallel < minAlignment) continue;
      const score = parallel + 0.15 * Number(Boolean(other.road.flags & RF.TRAM_TRACKS));
      if (score < alignment || score === alignment && other.rank >= best.rank) continue;
      const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (length * length)));
      const surface = roadSurface(other.road);
      if (surface !== SURF.ASPHALT && surface !== SURF.SETT && surface !== SURF.CALCADA && surface !== SURF.CONCRETE) continue;
      best = { surface, h: a.h + t * (b.h - a.h), rank: other.rank };
      alignment = score;
    }
    return best;
  }

  function release() {
    if (table.stamps.length > 16384 || carriageways.used + sidewalks.used > 4096) return;
    table.clear();
    carriageways.clear();
    sidewalks.clear();
    layoutWorkspace = workspace;
  }

  return { carriagewayCuts, levelJunctionCuts, sidewalkIntervals, streetAt, release };
}

function faceArea(face, data) {
  const points = face.items, first = points[0];
  const x = data[first], y = data[first + 1];
  let twice = 0;
  for (let i = 2; i < face.length; i++) {
    const a = points[i - 1], b = points[i];
    twice += (data[a] - x) * (data[b + 1] - y) - (data[a + 1] - y) * (data[b] - x);
  }
  return twice;
}

function stripOverlapArea(points, table, strip, scratch) {
  scratch.reset();
  for (let i = 0; i < 4; i++) {
    scratch.coords[i * 8] = points[i * 2];
    scratch.coords[i * 8 + 1] = points[i * 2 + 1];
  }
  const a = overlapFace(scratch.triangle(0, 8, 16), table, strip, scratch);
  const b = overlapFace(scratch.triangle(0, 16, 24), table, strip, scratch);
  return (a + b) * 0.5;
}

function overlapFace(face, table, strip, scratch) {
  const area = faceArea(face, scratch.coords);
  if (area <= EPSILON) return 0;
  const remaining = scratch.list();
  if (!subtract(face, table, strip, remaining, scratch, 2)) return 0;
  let outside = 0;
  for (let i = 0; i < remaining.length; i++) outside += faceArea(remaining.items[i], scratch.coords);
  return area - outside;
}

function turn(p, a, b, c) {
  return (p[b] - p[a]) * (p[c + 1] - p[b + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[b]);
}
