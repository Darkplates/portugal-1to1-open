import { AREA, BF, PT, RF, ROAD } from '../../shared/enums.js';
import { hash32, mulberry32 } from '../../shared/hash.js';
import { insidePolygon, makeSites } from '../decor/sites.js';
import { DECK_AREA_LIFT, waterfrontDecks } from '../ground/decks.js';
import { ringBounds } from '../ground/water-footprint.js';

const transitKinds = new Set([PT.SUBWAY_ENTRANCE, PT.BUS_STOP, PT.TRAM_STOP]);
const shopKinds = new Set([PT.POI_FOOD, PT.POI_SHOP, PT.PHARMACY]);
const furnishingRadius = { [PT.BENCH]: 1.05, [PT.FOUNTAIN]: 1.85, [PT.STATUE]: 2.4,
  [PT.MEMORIAL]: 2.4, [PT.KIOSK]: 1.85, [PT.SUBWAY_ENTRANCE]: 1.5, [PT.TREE]: .7 };
const traffic = road => road.cls <= ROAD.SERVICE || road.cls === ROAD.LINK || road.cls === ROAD.RAIL;
const minor = cls => cls === ROAD.SERVICE || cls === ROAD.LIVING_STREET;
const walkAccess = road => road.cls === ROAD.PEDESTRIAN || road.cls === ROAD.FOOTWAY ||
  road.cls === ROAD.PATH || road.cls === ROAD.STEPS;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const insideBounds = (b, x, y, margin = 0) => x >= b.west - margin && x <= b.east + margin &&
  y >= b.south - margin && y <= b.north + margin;

export function plazaRingArea(ring) {
  let twice = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    twice += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
  }
  return Math.abs(twice) / 2;
}

function crossesRing(ring, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const x = ring[i] - a.x, y = ring[i + 1] - a.y;
    const ex = ring[j] - ring[i], ey = ring[j + 1] - ring[i + 1];
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-8) {
      if (Math.abs(x * dy - y * dx) < 1e-8) {
        const p = x * dx + y * dy, q = p + ex * dx + ey * dy;
        if (Math.max(p, q) >= 0 && Math.min(p, q) <= dx * dx + dy * dy) return true;
      }
      continue;
    }
    const t = (x * ey - y * ex) / det, u = (x * dy - y * dx) / det;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  return false;
}

function trafficIndex(roads) {
  const cells = new Map(), cellSize = 12;
  const key = (x, y) => x + y * 1024;
  for (const road of roads ?? []) {
    if (!traffic(road) || road.layer || road.flags & (RF.TUNNEL | RF.BRIDGE | RF.AREA_EDGE)) continue;
    const half = Number.isFinite(road.width) && road.width > 0 ? Math.min(road.width, 22) / 2 : 2;
    for (let i = 2; i < (road.pts?.length ?? 0); i += 2) {
      const x = road.pts[i - 2], y = road.pts[i - 1], bx = road.pts[i], by = road.pts[i + 1];
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(bx), Math.abs(by)) > 4096) continue;
      const dx = bx - x, dy = by - y, length = Math.hypot(dx, dy);
      if (!(length > .02) || !Number.isFinite(length)) continue;
      const record = { x, y, dx: dx / length, dy: dy / length, length, half, road }, pad = half + 1.3;
      const west = Math.floor((Math.min(x, bx) - pad) / cellSize), east = Math.floor((Math.max(x, bx) + pad) / cellSize);
      const south = Math.floor((Math.min(y, by) - pad) / cellSize), north = Math.floor((Math.max(y, by) + pad) / cellSize);
      for (let j = south; j <= north; j++) for (let i = west; i <= east; i++) {
        const k = key(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(record);
      }
    }
  }
  return (x, y) => cells.get(key(Math.floor(x / cellSize), Math.floor(y / cellSize)));
}

function nearRoad(s, x, y, margin) {
  const dx = x - s.x, dy = y - s.y;
  const t = Math.max(0, Math.min(s.length, dx * s.dx + dy * s.dy));
  return (dx - t * s.dx) ** 2 + (dy - t * s.dy) ** 2 < (s.half + margin) ** 2;
}

function mappedCrossing(s, x, y, surroundings) {
  if (s.road.cls < ROAD.PRIMARY || s.road.cls > ROAD.RESIDENTIAL) return false;
  if (surroundings.crossingPoints.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 <= 9)) return true;
  // V10 retains footways but has no crossing tag. A short mapped link
  // with an end on each kerb is evidence of a crossing.
  return surroundings.crossingLinks.some(([a, b]) => {
    const ax = a.x - x, ay = a.y - y, bx = b.x - x, by = b.y - y;
    const sideA = ax * s.dy - ay * s.dx, sideB = bx * s.dy - by * s.dx;
    if (sideA * sideB >= 0 || Math.min(Math.abs(sideA), Math.abs(sideB)) < s.half * .75 ||
        Math.max(Math.abs(sideA), Math.abs(sideB)) > s.half + 4) return false;
    const t = sideA / (sideA - sideB);
    return Math.abs((ax + (bx - ax) * t) * s.dx + (ay + (by - ay) * t) * s.dy) <= 2;
  });
}

function siteGeometry(area, surroundings, sites, roadsAt, water, heightAt) {
  const { furnishings, gardens, buildings } = surroundings;
  const obstacles = [...buildings, ...gardens];
  function onRoad(x, y, margin) {
    return roadsAt(x, y)?.some(s => nearRoad(s, x, y, margin));
  }
  function paved(x, y, margin) {
    return !onRoad(x, y, margin) && !sites.buildingAt(x, y) &&
      !gardens.some(shape => insideBounds(shape, x, y) && insidePolygon(shape.rings, x, y)) &&
      (water?.level(x, y) ?? -Infinity) === -Infinity;
  }
  function clear(x, y, margin = .65, ignore) {
    return sites.inside(x, y, margin) && insidePolygon(area.rings, x, y) &&
      paved(x, y, margin) && clearFurniture(x, y, margin, ignore);
  }
  function clearFurniture(x, y, margin, ignore) {
    for (const p of furnishings) {
      const radius = p.kind === PT.TREE && !ignore ? 1.1 : furnishingRadius[p.kind] + margin;
      if (p !== ignore && (p.x - x) ** 2 + (p.y - y) ** 2 < radius ** 2) return false;
    }
    return true;
  }

  function segment(a, b) {
    const length = dist(a, b);
    if (!(length >= 2)) return;
    const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length;
    const ox = dy * .82, oy = -dx * .82;
    const steps = Math.ceil(length / 1.5);
    const wet = water?.touches(Math.min(a.x, b.x) - 1, Math.min(a.y, b.y) - 1,
      Math.max(a.x, b.x) + 1, Math.max(a.y, b.y) + 1);
    for (const p of furnishings) {
      const x = p.x - a.x, y = p.y - a.y;
      const t = Math.max(0, Math.min(length, x * dx + y * dy));
      // The tree mesh has a narrow trunk. Keep the walking offset and body
      // clearance here, with the original envelopes for street furniture.
      const radius = p.kind === PT.TREE ? 1.1 : furnishingRadius[p.kind] + 1.27;
      if ((x - t * dx) ** 2 + (y - t * dy) ** 2 < radius ** 2) return;
    }
    for (const sign of [-1, 0, 1]) {
      const start = { x: a.x + sign * ox, y: a.y + sign * oy }, end = { x: b.x + sign * ox, y: b.y + sign * oy };
      if (!insidePolygon(area.rings, start.x, start.y) || area.rings.some(ring => crossesRing(ring, start, end)) ||
          wet && water.crossesWater(start.x, start.y, heightAt(start.x, start.y), end.x, end.y, heightAt(end.x, end.y))) return;
      for (const shape of obstacles) {
        if (Math.max(start.x, end.x) < shape.west || Math.min(start.x, end.x) > shape.east ||
            Math.max(start.y, end.y) < shape.south || Math.min(start.y, end.y) > shape.north) continue;
        if (insidePolygon(shape.rings, start.x, start.y) || shape.rings.some(ring => crossesRing(ring, start, end))) return;
      }
    }
    let encounters;
    for (let i = 0; i <= steps; i++) {
      const t = length * i / steps, x = a.x + dx * t, y = a.y + dy * t;
      if (wet && water.level(x, y) > -Infinity) return;
      const roads = roadsAt(x, y);
      if (!roads) continue;
      for (const s of roads) {
        if (!nearRoad(s, x, y, 1.27)) continue;
        const sine = dx * s.dy - dy * s.dx;
        if (Math.abs(sine) < Math.SQRT1_2 || i === 0 || i === steps || !minor(s.road.cls) &&
            (s.road.cls < ROAD.PRIMARY || s.road.cls > ROAD.RESIDENTIAL)) return;
        encounters ??= new Map();
        let encounter = encounters.get(s.road.id);
        if (!encounter) {
          encounter = { first: t, last: t, samples: new Set(), crossings: [] };
          encounters.set(s.road.id, encounter);
        }
        encounter.last = t;
        if (encounter.samples.has(s)) continue;
        encounter.samples.add(s);
        const qx = s.x - a.x, qy = s.y - a.y;
        const at = (qx * s.dy - qy * s.dx) / sine;
        const along = (qx * dy - qy * dx) / sine;
        if (along < -.001 || along > s.length + .001) continue;
        const e = a.x + dx * at, n = a.y + dy * at;
        if (!minor(s.road.cls) && !mappedCrossing(s, e, n, surroundings)) continue;
        const reach = (s.half + 1.27) / Math.abs(sine);
        if (at > reach + .25 && at + reach + .25 < length) {
          encounter.crossings.push({ id: s.road.id, at, reach, x: e, y: n });
        }
      }
    }
    const gates = [];
    for (const { first, last, crossings } of encounters?.values() ?? []) {
      const crossing = crossings.find(({ at, reach }) => first >= at - reach && last <= at + reach);
      if (!crossing) return;
      gates.push(crossing);
    }
    return gates;
  }
  return { clear, clearFurniture, paved, segment };
}

export function perimeterPortals(ring, spacing = 12) {
  const edges = [];
  let perimeter = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const x = ring[j], y = ring[j + 1], dx = ring[i] - x, dy = ring[i + 1] - y;
    const length = Math.hypot(dx, dy);
    if (length > 0) edges.push({ x, y, dx, dy, start: perimeter, length });
    perimeter += length;
  }
  const count = Math.min(120, Math.max(4, Math.ceil(perimeter / spacing)));
  if (!(perimeter > 0)) return [];
  let edge = 0;
  return Array.from({ length: count }, (_, i) => {
    const arc = perimeter * (i + .5) / count;
    while (arc > edges[edge].start + edges[edge].length) edge++;
    const { x, y, dx, dy, start, length } = edges[edge];
    return { x: x + dx * (arc - start) / length, y: y + dy * (arc - start) / length, arc };
  });
}

function crossings(area, anchors, trees, geometry, random, heightAt) {
  const { west, east, south, north } = area;
  const step = Math.max(2.5, (east - west) / 45, (north - south) / 45);
  const cells = [];
  let inside = 0, paved = 0;
  for (let y = south + step / 2; y < north; y += step) for (let x = west + step / 2; x < east; x += step) {
    if (!insidePolygon(area.rings, x, y)) continue;
    inside++;
    if (!geometry.paved(x, y, .3)) continue;
    paved++;
    if (geometry.clearFurniture(x, y, 1)) cells.push({ x, y });
  }
  const portals = [];
  function add(target, limit, spacing) {
    let best, nearest = limit ** 2;
    for (const cell of cells) {
      const d = (cell.x - target.x) ** 2 + (cell.y - target.y) ** 2;
      if (d >= nearest) continue;
      best = cell; nearest = d;
    }
    if (best && portals.every(p => (p.x - best.x) ** 2 + (p.y - best.y) ** 2 >= spacing ** 2)) portals.push(best);
  }
  const perimeter = perimeterPortals(area.rings[0]);
  // Keep the perimeter allocation independent of the number of mapped doors.
  for (const p of perimeter) add(p, 14, 6);
  const limit = portals.length + Math.min(28, Math.max(6, Math.ceil(area.metres / 800)));
  for (const p of anchors) if (portals.length < limit) add(p, p.kind ? 13 : 7, 7);
  // A sparse interior lattice covers the ends of long promenades and
  // links across open paving between distant pairs of approaches.
  const interval = Math.max(12, Math.sqrt(area.metres / 28));
  for (let y = south + interval / 2; y < north; y += interval) {
    for (let x = west + interval / 2; x < east; x += interval) add({ x, y }, interval * .44, interval * .62);
  }
  const pairs = [];
  // Sample the centre of tight gaps explicitly. A regular portal grid
  // can miss the clear passage between otherwise walkable tree rows.
  const gaps = Math.min(10, Math.ceil(area.metres / 700));
  const firstGapPortal = portals.length;
  for (let i = 0; i < trees.length && pairs.length < gaps; i++) {
    for (let j = i + 1; j < trees.length && pairs.length < gaps; j++) {
      const a = trees[i], b = trees[j], de = b.x - a.x, dn = b.y - a.y;
      const length2 = de * de + dn * dn;
      if (length2 < 2.35 ** 2 || length2 > 4 ** 2) continue;
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, scale = 7 / Math.sqrt(length2);
      const start = { x: x + dn * scale, y: y - de * scale }, end = { x: x - dn * scale, y: y + de * scale };
      if (!geometry.clear(start.x, start.y) || !geometry.clear(end.x, end.y)) continue;
      pairs.push({ a: portals.length, b: portals.length + 1, order: -1 });
      portals.push(start, end);
    }
  }
  const narrow = Math.max(east - west, north - south) > Math.min(east - west, north - south) * 2;
  const minSpan = Math.min(narrow ? 8 : 12, Math.max(east - west, north - south) * .29);
  for (let a = 0; a < portals.length; a++) for (let b = a + 1; b < portals.length; b++) {
    const span = dist(portals[a], portals[b]);
    if (span < minSpan) continue;
    const order = random() * (1 + span / 42);
    if (a >= firstGapPortal && (a - firstGapPortal) % 2 === 0 && b === a + 1) continue;
    pairs.push({ a, b, order });
  }
  const flows = [], crossings = [], used = new Uint8Array(portals.length);
  const flowLimit = Math.min(98, 23 + Math.ceil(area.metres / (narrow ? 260 : 430)));
  const perPortal = area.metres >= 10000 ? 7 : 5;
  pairs.sort((a, b) => a.order - b.order);
  function connect(pair) {
    const { a, b } = pair;
    if (pair.checked || used[a] >= perPortal || used[b] >= perPortal) return;
    pair.checked = true;
    const start = portals[a], end = portals[b];
    const gates = geometry.segment(start, end);
    if (!gates) return;
    const points = [start.x, start.y, heightAt(start.x, start.y), end.x, end.y, heightAt(end.x, end.y)];
    flows.push(Float32Array.from(points));
    if (gates.length) crossings[flows.length - 1] = gates;
    used[a]++; used[b]++;
  }
  if (narrow) for (const pair of pairs) {
    if (!used[pair.a] || !used[pair.b]) connect(pair);
    if (flows.length >= flowLimit * .65) break;
  }
  for (const pair of pairs) {
    connect(pair);
    if (flows.length === flowLimit) break;
  }
  return { flows, crossings, walkable: area.metres * (inside ? paved / inside : 0) };
}

function lingering(area, surroundings, geometry, random, heightAt) {
  const groups = [], occupied = [];
  const scale = Math.max(1, area.metres / 10000);
  const groupLimit = Math.min(48, Math.ceil(16 * scale));
  const seatLimit = Math.min(66, Math.ceil(22 * scale));
  const edgeLimit = Math.min(33, Math.ceil(9 * scale));
  function add(x, y, count, kind, anchor) {
    if (groups.length >= groupLimit || occupied.some(p => Math.hypot(x - p.x, y - p.y) < 5)) return;
    const yaw = random() * Math.PI * 2, people = [];
    for (let i = 0; i < count; i++) {
      const facing = yaw + i * Math.PI * 2 / count;
      const e = x - Math.sin(facing) * .66, n = y + Math.cos(facing) * .66;
      if (!geometry.canLinger(e, n)) return;
      people.push({ x: e, y: n, z: heightAt(e, n), yaw: facing });
    }
    occupied.push({ x, y });
    groups.push({ kind, people, anchor });
  }
  // Waiting groups stand to one side of the entrance or stop.
  for (const p of surroundings.transit) {
    const first = random() * Math.PI * 2;
    for (let i = 0; i < 6; i++) {
      const yaw = first + i * Math.PI / 3;
      const before = groups.length;
      const kind = p.kind === PT.BUS_STOP ? 'bus-approach' : 'transit';
      add(p.x + Math.cos(yaw) * 3.3, p.y + Math.sin(yaw) * 3.3, 2, kind, p.id);
      if (groups.length > before) break;
    }
  }
  // Use dry space near mapped basins. Their polygon gives a shoreline, but
  // no seat height, so only model-backed furniture is used for sitting.
  for (const basin of surroundings.basins) {
    const ring = basin.rings[0];
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const dx = ring[i] - ring[j], dy = ring[i + 1] - ring[j + 1], length = Math.hypot(dx, dy);
      if (length < 2) continue;
      const x = (ring[i] + ring[j]) / 2, y = (ring[i + 1] + ring[j + 1]) / 2;
      for (const side of [-1, 1]) add(x + side * dy / length * 1.9, y - side * dx / length * 1.9,
        2 + Number(random() < .35), 'basin');
    }
  }
  const { west, east, south, north } = area;
  if (area.metres > 10000) {
    for (const point of surroundings.furnishings) {
      if (point.kind !== PT.STATUE && point.kind !== PT.MEMORIAL) continue;
      const phase = random() * Math.PI * 2;
      for (let i = 0; i < 8; i++) {
        const yaw = phase + i * Math.PI / 4;
        add(point.x + Math.cos(yaw) * 7, point.y + Math.sin(yaw) * 7, 3, 'monument', point.id);
      }
    }
    for (const portal of perimeterPortals(area.rings[0], 24)) {
      const dx = (west + east) / 2 - portal.x, dy = (south + north) / 2 - portal.y;
      const shift = 5 / Math.hypot(dx, dy);
      add(portal.x + dx * shift, portal.y + dy * shift, 2, 'edge');
      if (groups.length >= edgeLimit) break;
    }
  }
  for (let i = 0; i < 30 && groups.length < edgeLimit; i++) {
    const x = west + random() * (east - west), y = south + random() * (north - south);
    // Keep casual conversation near an edge, rather than forming islands in the main flow.
    if (Math.min(x - west, east - x, y - south, north - y) > 11) continue;
    add(x, y, random() < .35 ? 3 : 2, 'edge');
  }
  for (const point of surroundings.furnishings) {
    if (point.kind !== PT.BENCH && point.kind !== PT.FOUNTAIN || !Number.isFinite(point.z)) continue;
    const scale = .97 + mulberry32(hash32(point.id))() * .06;
    const yaw = point.kind === PT.BENCH
      ? Number.isFinite(point.dir) && point.dir >= 0 ? -(point.dir % 360) * Math.PI / 180 : 0
      : Math.round(random() * 6) * Math.PI / 3;
    const offset = point.kind === PT.BENCH ? 0 : -1.32 * scale;
    const x = point.x + Math.sin(yaw) * offset, y = point.y - Math.cos(yaw) * offset;
    const footX = x - Math.sin(yaw) * .39, footY = y + Math.cos(yaw) * .39;
    if (!geometry.canLinger(footX, footY, point) || !geometry.canLinger(x, y, point) ||
        occupied.some(p => Math.hypot(x - p.x, y - p.y) < 2)) continue;
    const z = heightAt(footX, footY);
    const seat = point.z + (point.kind === PT.BENCH ? .49 : .62) * scale - z;
    if (seat < .24 || seat > .75) continue;
    occupied.push({ x, y });
    groups.push({ kind: point.kind === PT.BENCH ? 'bench' : 'fountain',
      people: [{ x, y, z, yaw, seat }], anchor: point.id });
    if (groups.length >= seatLimit) break;
  }
  return groups;
}

function touchesSquare(a, b) {
  const margin = 3;
  if (a.east + margin < b.west || b.east + margin < a.west ||
      a.north + margin < b.south || b.north + margin < a.south) return false;
  const ring = a.rings[0], outer = b.rings[0];
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const x = ring[i], y = ring[i + 1];
    if (insidePolygon(b.rings, x, y) || crossesRing(outer, { x, y }, { x: ring[j], y: ring[j + 1] })) return true;
    for (let k = 0, l = outer.length - 2; k < outer.length; l = k, k += 2) {
      const dx = outer[k] - outer[l], dy = outer[k + 1] - outer[l + 1];
      const ex = x - outer[l], ny = y - outer[l + 1];
      const t = Math.max(0, Math.min(1, (ex * dx + ny * dy) / (dx * dx + dy * dy || 1)));
      if ((ex - dx * t) ** 2 + (ny - dy * t) ** 2 <= margin ** 2) return true;
    }
  }
  return false;
}

/** Plan tile-local crossings and social groups from baked geometry and footfall proxies. */
export function planPlazaCrowds(tile, paths, heightAt, water) {
  const decks = waterfrontDecks(tile).areas;
  const mapped = (tile.areas ?? []).flatMap(area => {
    if (area.cls !== AREA.PLAZA && area.cls !== AREA.FOOTWAY_AREA) return [];
    const bounds = ringBounds(area.rings);
    if (!bounds) return [];
    const metres = plazaRingArea(area.rings[0]) - area.rings.slice(1).reduce((sum, ring) => sum + plazaRingArea(ring), 0);
    return metres >= (area.cls === AREA.PLAZA && area.name ? 650 : 850)
      ? [{ ...area, ...bounds, metres, deckFloor: decks.get(area)?.deckFloor }] : [];
  }).sort((a, b) => a.cls - b.cls || Number(Boolean(b.name)) - Number(Boolean(a.name)) || b.metres - a.metres || a.id - b.id);
  if (mapped[0]?.cls !== AREA.PLAZA) return [];

  const relevant = (tile.points ?? []).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y) &&
    (transitKinds.has(p.kind) || shopKinds.has(p.kind) || furnishingRadius[p.kind]));
  const shapes = (tile.areas ?? []).filter(a => [AREA.GARDEN, AREA.WATER, AREA.SWIMMING_POOL].includes(a.cls))
    .map(a => ({ ...a, ...ringBounds(a.rings) })).filter(a => a.west !== undefined);
  const footprints = (tile.buildings ?? []).flatMap(b => {
    if (b.flags & BF.UNDERGROUND || b.minHeight > 1) return [];
    const rings = [b.ring, ...(b.holes ?? [])];
    if (!b.ring) return [];
    const bounds = ringBounds(rings);
    return bounds ? [{ rings, ...bounds }] : [];
  });
  const sites = makeSites(tile, { includeRoads: false }), roadsAt = trafficIndex(tile.roads);
  const signals = (tile.points ?? []).filter(p => p.kind === PT.TRAFFIC_SIGNALS);
  const crossingLinks = paths.flatMap(({ road, vertices }) => {
    if (road.cls !== ROAD.FOOTWAY || road.layer || road.flags & (RF.TUNNEL | RF.BRIDGE)) return [];
    const endpoints = [vertices[0], vertices.at(-1)];
    return dist(...endpoints) <= 26 ? [endpoints] : [];
  });
  const crowds = [], admitted = [];
  for (const area of mapped) {
    const { west, east, south, north } = area;
    const x = (west + east) / 2, y = (south + north) / 2;
    if (admitted.some(other => insidePolygon(other.rings, x, y) && area.metres < other.metres * .8)) continue;
    const parent = area.cls === AREA.FOOTWAY_AREA && admitted.find(other =>
      other.cls === AREA.PLAZA && (touchesSquare(area, other) || touchesSquare(other, area)));
    if (area.cls === AREA.FOOTWAY_AREA && !parent) continue;
    const points = relevant.filter(p => insideBounds(area, p.x, p.y, 36));
    const shopPoints = points.filter(p => shopKinds.has(p.kind));
    const shops = shopPoints.length;
    const transit = points.filter(p => transitKinds.has(p.kind));
    if (!parent && (shops < 2 && !transit.length || !area.name && shops < 5 && transit.length < 2)) continue;
    const close = a => a.west <= east + 6 && a.east >= west - 6 && a.south <= north + 6 && a.north >= south - 6;
    const surroundings = {
      transit,
      furnishings: points.filter(p => furnishingRadius[p.kind]),
      gardens: shapes.filter(s => s.cls === AREA.GARDEN && close(s)),
      basins: shapes.filter(s => s.cls === AREA.WATER && close(s) && plazaRingArea(s.rings[0]) < 1600),
      buildings: footprints.filter(close),
      crossingPoints: signals.filter(p => insideBounds(area, p.x, p.y)),
      crossingLinks: crossingLinks.filter(([a, b]) => insideBounds(area, a.x, a.y, 6) && insideBounds(area, b.x, b.y, 6)),
    };
    const random = mulberry32(hash32(tile.zone, tile.x, tile.y, area.id, Math.round(west), Math.round(south)));
    const deck = area.deckFloor === undefined ? undefined : { floor: area.deckFloor, rings: area.rings };
    const plazaHeight = deck ? (x, y) => Math.max(heightAt(x, y), deck.floor) + DECK_AREA_LIFT : heightAt;
    const geometry = siteGeometry(area, surroundings, sites, roadsAt, water, plazaHeight);
    geometry.canLinger = (x, y, point) => geometry.clear(x, y, .38, point);
    const anchors = [...transit];
    for (const { road, vertices } of paths) {
      if (!walkAccess(road)) continue;
      for (const vertex of [vertices[0], vertices.at(-1)]) {
        if (insideBounds(area, vertex.x, vertex.y, 6)) anchors.push(vertex);
      }
    }
    const trees = surroundings.furnishings.filter(p => p.kind === PT.TREE && insideBounds(area, p.x, p.y));
    const { flows, crossings: gates, walkable } = crossings(area, anchors, trees, geometry, random, plazaHeight);
    if (!flows.length) continue;
    admitted.push(area);
    crowds.push({ id: area.id, bounds: [west, south, east, north], metres: area.metres, shops, transit: transit.length,
      capacityId: parent?.id ?? area.id, walkable, flows, gates, shopIds: shopPoints.map(p => p.id),
      transitIds: transit.map(p => p.id),
      ...(deck ? { deck } : {}), groups: lingering(area, surroundings, geometry, random, plazaHeight) });
  }
  return crowds;
}

