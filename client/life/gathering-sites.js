import { ARCH, AREA, LC, PLACE, PT, RF, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { insidePolygon, makeSites } from '../decor/sites.js';
import { ringBounds } from '../ground/water-footprint.js';
import { roadClearance } from './civic-sites.js';
import { gatheringWays } from './gathering-ways.js';

const publicSquares = new Set([AREA.PLAZA, AREA.FOOTWAY_AREA]);
const workingAprons = new Set([AREA.INDUSTRIAL_YARD, AREA.PLAZA, AREA.FOOTWAY_AREA, AREA.PIER]);
const trafficAreas = new Set([AREA.ROAD_AREA, AREA.PARKING]);
const hard = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.PLAZA, LC.ROAD_SURFACE, LC.INDUSTRIAL, LC.RAILWAY]);
const roofless = /\b(?:igreja|adro|capela|paroquial|matriz)\b/i;
const salt = 35814;
const unit = (id, i) => hash32(id, i, salt) / 2 ** 32;
const hyp = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const blockers = new Map([
  [PT.TREE, .54], [PT.BENCH, 1], [PT.FOUNTAIN, 1.65], [PT.KIOSK, 1.8],
  [PT.STATUE, 1.1], [PT.MEMORIAL, 1.1], [PT.BOLLARD, .22], [PT.STREET_LAMP, .28],
]);
const footprint = [[0, 0], [.28, 0], [-.28, 0], [0, .28], [0, -.28]];
const churchTypes = new Set([ARCH.CHURCH, ARCH.CHAPEL]);
const quayReach = 34;

function coverAt(tile, x, y) {
  const { n, cls } = tile.landcover ?? {};
  const i = Math.floor(x * n / tile.size), j = Math.floor(y * n / tile.size);
  if (i >= 0 && j >= 0 && i < n && j < n) return cls?.[j * n + i];
}

function* edges(points, closing = false) {
  for (let i = closing ? 0 : 2; i + 1 < points.length; i += 2) {
    const first = (i - 2 + points.length) % points.length, x = points[first], y = points[first + 1];
    const u = points[i] - x, v = points[i + 1] - y, length = Math.hypot(u, v);
    if (length >= .015) yield { x, y, dx: u / length, dy: v / length, length };
  }
}

function nearSegment(x, y, edge) {
  const { dx, dy } = edge;
  const s = Math.max(0, Math.min(edge.length, (x - edge.x) * dx + (y - edge.y) * dy));
  return Math.hypot(x - edge.x - s * dx, y - edge.y - s * dy);
}

function nearestDock(docks, x, y, reach = Infinity) {
  let nearest, distance = reach;
  for (const dock of docks) {
    const d = nearSegment(x, y, dock);
    if (d < distance) {
      nearest = dock;
      distance = d;
    }
  }
  return nearest && { id: nearest.id, distance };
}

function dockAccess(docks, sites, x, y) {
  for (const edge of docks) {
    const along = Math.max(0, Math.min(edge.length, (x - edge.x) * edge.dx + (y - edge.y) * edge.dy));
    for (const s of [along, 0, edge.length]) {
      const dx = edge.x + s * edge.dx - x, dy = edge.y + s * edge.dy - y;
      const length = Math.hypot(dx, dy);
      if (length >= quayReach) continue;
      const steps = Math.ceil(length / .75);
      let connected = true, wet = false;
      for (let i = 1; i <= steps; i++) {
        // A way can share its node with the boundary of the road polygon.
        // Check the approach up to that boundary, allowing for tile quantisation.
        const t = Math.min(i / steps, Math.max(0, length - .02) / length);
        const e = x + dx * t, n = y + dy * t;
        const wetHere = sites.wet(e, n);
        // A mapped pier can begin just offshore. Only allow the final
        // coastal raster strip, and reject another bank across the water.
        if (sites.barrier(e, n) || wetHere && length * (1 - t) > 3.2 || wet && !wetHere) {
          connected = false;
          break;
        }
        wet = wetHere;
      }
      if (connected) return { x: x + dx, y: y + dy };
    }
  }
  return false;
}

export function waitingCapacity(kind, buildings, rank) {
  if (rank === PLACE.CITY || rank == null && buildings >= 75) return kind === 'rail' ? 8 : 5;
  if (rank === PLACE.TOWN || rank == null && buildings >= 26) return kind === 'rail' ? 5 : 3;
  return kind === 'rail' ? 3 : 2;
}

function siteRules(tile, height, water) {
  const { inside, buildingAt, roadAt } = makeSites(tile);
  const travel = roadClearance(tile.roads);
  const driving = (tile.areas ?? []).filter(a => trafficAreas.has(a.cls) && a.rings?.length);
  const fixtures = (tile.points ?? []).filter(p => blockers.has(p.kind));
  const settlements = (tile.points ?? []).filter(p => [PLACE.CITY, PLACE.TOWN, PLACE.VILLAGE, PLACE.HAMLET].includes(p.attr) &&
    p.kind === PT.PLACE_LABEL);
  const buildings = (tile.buildings ?? []).filter(p => p.ring?.length >= 6).map(p => ({
    x: p.ring[0], y: p.ring[1],
  }));
  const wet = (x, y) => [LC.SEA, LC.WATER].includes(coverAt(tile, x, y)) || Number.isFinite(water?.level(x, y));
  const barrier = (x, y) => !inside(x, y) || buildingAt(x, y) || travel(x, y, .34, true) ||
    driving.some(a => insidePolygon(a.rings, x, y));
  function safe(x, y, allowed) {
    if (!inside(x, y, 2.2)) return;
    const h = height(x, y);
    if (!Number.isFinite(h)) return;
    for (const [a, b] of footprint) {
      const e = x + a, n = y + b;
      if (!allowed(e, n) || wet(e, n) || barrier(e, n) ||
          Math.abs(height(e, n) - h) > .14) return;
    }
    if (fixtures.some(p => Math.hypot(x - p.x, y - p.y) < blockers.get(p.kind) + .25)) return;
    return h;
  }
  function demand(kind, x, y) {
    let count = 0, rank;
    for (const p of buildings) if (Math.hypot(x - p.x, y - p.y) < 150) count++;
    for (const p of settlements) if (Math.hypot(x - p.x, y - p.y) < 375) rank = Math.min(rank ?? p.attr, p.attr);
    return waitingCapacity(kind, count, rank);
  }
  return { safe, wet, barrier, roadAt, demand, paved: (x, y) => hard.has(coverAt(tile, x, y)) };
}

function circle(sites, allowed, x, y, hash, count, first, radius = .8) {
  const people = [];
  for (let i = 0; i < count; i++) {
    const angle = first + i * Math.PI * 2 / count;
    const e = x + radius * Math.cos(angle), n = y + radius * Math.sin(angle), h = sites.safe(e, n, allowed);
    if (h === undefined) continue;
    people.push({ x: e, y: n, h, yaw: Math.atan2(e - x, y - n) + .3 * (unit(hash, i) - .5) });
  }
  return people;
}

function churchGroups(tile, sites, churches) {
  const groups = [];
  const plazas = (tile.areas ?? []).filter(a => publicSquares.has(a.cls) && a.rings?.length);
  for (const area of plazas) {
    const bounds = ringBounds(area.rings);
    if (!bounds) continue;
    const { west, east, south, north } = bounds;
    const churchesNear = churches.filter(c => {
      const { west: a, east: b, south: d, north: e } = c.bounds;
      return Math.hypot(Math.max(a - east, west - b, 0), Math.max(d - north, south - e, 0)) <= 21;
    });
    if (!churchesNear.length || east - west > 240 || north - south > 240) continue;
    const allowed = (x, y) => insidePolygon(area.rings, x, y);
    const id = hash32(area.id, tile.zone, tile.x, tile.y);
    const max = roofless.test(area.name ?? '') ? 3 : 2;
    let added = 0;
    for (let i = 0; i < 80 && added < max && groups.length < 5; i++) {
      const x = west + unit(id, 2 * i) * (east - west), y = south + unit(id, 2 * i + 1) * (north - south);
      if (groups.some(p => hyp(p, { x, y }) < 4.4) || !churchesNear.some(c =>
        c.edges.some(edge => nearSegment(x, y, edge) <= 23))) continue;
      const h = sites.safe(x, y, allowed);
      if (h === undefined) continue;
      const count = 2 + hash32(id, i) % 3, seed = hash32(id, i, 1);
      const people = circle(sites, allowed, x, y, seed, count, unit(seed, 2) * Math.PI * 2, count === 4 ? .93 : .77);
      if (people.length < 2) continue;
      groups.push({ kind: 'church', source: area.id, id: seed, x, y, h, people });
      added++;
    }
  }
  return groups;
}

function quayGroups(tile, sites, mapped) {
  const candidates = [];
  const mappedEdges = mapped.flatMap(([id, , way]) => [...edges(way)].map(edge => ({ ...edge, id })));
  const approachEdges = mapped.flatMap(([id, , way]) => {
    if (way[0] === way.at(-2) && way[1] === way.at(-1)) return [];
    const segments = [...edges(way)];
    if (!segments.length) return [];
    // Sample landward of an open way's end as well as beside its edges.
    return [[segments[0], false], [segments.at(-1), true]].map(([p, end]) => ({
      id, dx: -p.dy, dy: p.dx, length: 8,
      x: p.x + (end ? p.length * p.dx : 0) + 4 * p.dy,
      y: p.y + (end ? p.length * p.dy : 0) - 4 * p.dx,
    }));
  });
  const piers = (tile.areas ?? []).filter(a => a.cls === AREA.PIER && a.rings?.length);
  const aprons = (tile.areas ?? []).filter(a => workingAprons.has(a.cls) && a.rings?.length);
  const piersById = new Map(piers.map(p => [p.id, p]));
  const dockEdges = [...mappedEdges, ...piers.flatMap(p => [...edges(p.rings[0], true)].map(edge => ({ ...edge, id: p.id })))];
  if (!dockEdges.length) return [];
  const apronEdges = aprons.filter(a => a.cls !== AREA.PIER)
    .flatMap(a => [...edges(a.rings[0], true)].map(edge => ({ ...edge, apron: a })));
  const distances = new Map();
  for (const edge of dockEdges) {
    if (!distances.has(edge.id)) distances.set(edge.id, []);
    distances.get(edge.id).push(edge);
  }
  const contains = (id, x, y) => {
    const pier = piersById.get(id);
    return pier && insidePolygon(pier.rings, x, y);
  };
  // Finger piers and gangways can terminate offshore. A group on the adjacent
  // apron still needs a measured link to the original mapped way from every foot.
  const allPaved = (x, y) => sites.paved(x, y) || aprons.some(p => insidePolygon(p.rings, x, y));
  const order = (a, b) => b.length - a.length || (a.id ?? a.apron.id) - (b.id ?? b.apron.id);
  for (const edge of [...approachEdges, ...dockEdges.sort(order), ...apronEdges.sort(order)]) {
    if (edge.length < 6) continue;
    const { dx, dy } = edge;
    for (const fraction of [.5, .68, .25, .83, .12]) {
      const ax = edge.x + dx * edge.length * fraction, ay = edge.y + dy * edge.length * fraction;
      if (edge.apron && !nearestDock(dockEdges, ax, ay, quayReach)) continue;
      const wet = direction => [5, 10, 17].some(d => sites.wet(ax + dy * d * direction, ay - dx * d * direction));
      for (const sign of [-1, 1]) {
        if (!wet(-sign)) continue;
        for (const setback of [2.8, 4.1, 6.5, 8.8, 12, 16, 20, 24, 28, 33]) {
          const x = ax + sign * dy * setback, y = ay - sign * dx * setback;
          const id = edge.id ?? nearestDock(dockEdges, x, y, quayReach)?.id;
          if (id === undefined) continue;
          const distance = (e, n) => contains(id, e, n) ? 0 : nearestDock(distances.get(id), e, n).distance;
          const allowed = edge.apron ? (e, n) => insidePolygon(edge.apron.rings, e, n) : allPaved;
          const bound = (e, n) => allowed(e, n) && distance(e, n) < quayReach;
          const h = sites.safe(x, y, bound);
          if (h === undefined) continue;
          const withinPier = contains(id, x, y);
          const access = withinPier ? undefined : dockAccess(distances.get(id), sites, x, y);
          if (!withinPier && !access) continue;
          const seed = hash32(id, tile.zone, tile.x, tile.y, Math.round(x * 2), Math.round(y * 2));
          const people = [[-.95, -.36], [1.01, .22], [.54, 1.24]].flatMap(([along, inset]) => {
            const e = x + along * dx + inset * sign * dy, n = y + along * dy - inset * sign * dx;
            const z = sites.safe(e, n, bound);
            return z !== undefined && Math.abs(z - h) < .24
              ? [{ x: e, y: n, h: z, yaw: Math.atan2(e - x, y - n) }] : [];
          });
          if (people.length < 2) continue;
          const sourceDistance = Math.max(distance(x, y), ...people.map(p => distance(p.x, p.y)));
          candidates.push({ kind: 'quay', source: id, sourceDistance, access, id: seed, x, y, h, yaw: Math.atan2(dy, dx), people });
          break;
        }
      }
    }
  }
  const groups = [];
  candidates.sort((a, b) => a.sourceDistance - b.sourceDistance || b.people.length - a.people.length || a.id - b.id);
  for (const p of candidates) {
    if (groups.some(q => hyp(p, q) < 17)) continue;
    groups.push(p);
    if (groups.length === 5) break;
  }
  return groups;
}

function watchGroup(tile, sites, rails, docks, work) {
  const mapped = docks.flatMap(([id, , xy]) => [...edges(xy)].map(p => ({ ...p, id })));
  const paths = (tile.roads ?? []).filter(r => [ROAD.PEDESTRIAN, ROAD.FOOTWAY].includes(r.cls) &&
    !(r.flags & (RF.TUNNEL | RF.BRIDGE)));
  const exposed = (tile.areas ?? []).filter(a => publicSquares.has(a.cls) && a.rings?.length)
    .flatMap(a => [...edges(a.rings[0], true)].map(p => ({ ...p })));
  const publicEdges = [
    ...exposed,
    ...paths.flatMap(p => [...edges(p.pts)].map(edge => ({ ...edge, width: p.width }))),
  ];
  if (!mapped.length) return;
  const options = rails.flatMap(([, , xy]) => [...edges(xy)]);
  options.push(...publicEdges.map(edge => ({ ...edge, exposed: true })));
  for (const edge of options) {
    if (edge.length < 3.2) continue;
    const { dx, dy } = edge;
    for (const side of [-1, 1]) {
      // Keep any modelled guard on the waterside verge of the public footway.
      const outer = edge.exposed && edge.width ? Math.max(.72, edge.width / 2 + .16) : 0;
      const ax = edge.x + dx * edge.length / 2 - side * dy * outer;
      const ay = edge.y + dy * edge.length / 2 + side * dx * outer;
      const dock = nearestDock(mapped, ax, ay, quayReach - 2);
      if (!dock || work.some(p => hyp(p, { x: ax, y: ay }) < 4.5)) continue;
      if (!(edge.exposed ? [1.5, 3.4, 5.2] : [3, 5, 10, 15])
        .some(d => sites.wet(ax - side * dy * d, ay + side * dx * d))) continue;
      const x = ax + side * dy * 1.25, y = ay - side * dx * 1.25;
      const h = sites.safe(x, y, sites.paved);
      if (h === undefined || edge.exposed && (h < 1.05 ||
        [-1.4, 0, 1.4].some(d => sites.safe(ax + d * dx, ay + d * dy, sites.paved) === undefined))) continue;
      const yaw = Math.atan2(side * dy, side * dx), people = [];
      for (const d of [-.68, .68]) {
        const e = x + d * dx, n = y + d * dy, z = sites.safe(e, n, sites.paved);
        if (z !== undefined && Math.abs(z - h) < .17) people.push({ x: e, y: n, h: z, yaw: yaw + d * .16 });
      }
      const source = dock.id;
      if (people.length === 2) return {
        kind: 'watch', source, sourceDistance: Math.max(dock.distance, ...people.map(p =>
          nearestDock(mapped.filter(e => e.id === source), p.x, p.y).distance)),
        id: hash32(tile.zone, source, salt), x, y, h, people,
        rail: { x: ax, y: ay, h, yaw: Math.atan2(dy, dx) },
      };
    }
  }
}

function platformGroups(tile, sites, platforms) {
  const groups = [];
  const seatAnchors = [];
  const tracks = (tile.roads ?? []).filter(r => r.cls === ROAD.RAIL && !(r.flags & (RF.TUNNEL | RF.BRIDGE)))
    .flatMap(r => [...edges(r.pts)].map(edge => ({ ...edge, route: r })));
  for (const [source, , xy] of platforms) {
    const bounds = ringBounds([xy]);
    if (!bounds) continue;
    const { west, east, south, north } = bounds;
    const overlaps = b => b && b.west <= east + 16 && b.east >= west - 16 &&
      b.south <= north + 16 && b.north >= south - 16;
    const roadways = (tile.roads ?? []).filter(r =>
      (r.cls <= ROAD.SERVICE || r.cls === ROAD.LIVING_STREET || r.cls === ROAD.LINK ||
        r.cls >= ROAD.RAIL && r.cls <= ROAD.FUNICULAR) && overlaps(ringBounds([r.pts])))
      .map(({ cls, width, flags, pts }) => ({ cls, width, flags, pts }));
    const carAreas = (tile.areas ?? []).filter(a => trafficAreas.has(a.cls) && overlaps(ringBounds(a.rings))).map(a => a.rings);
    const allowed = (x, y) => insidePolygon([xy], x, y);
    const border = [...edges(xy, true)];
    const id = hash32(tile.zone, tile.x, tile.y, source);
    let added = 0;
    for (let i = 0; i < 66 && groups.length < 5 && added < 2; i++) {
      const x = west + unit(id, 2 * i) * (east - west), y = south + unit(id, 2 * i + 1) * (north - south);
      if (!allowed(x, y) || groups.some(p => hyp(p, { x, y }) < 12)) continue;
      const h = sites.safe(x, y, allowed);
      if (h === undefined || border.some(edge => nearSegment(x, y, edge) < .66)) continue;
      let track, distance = 15;
      for (const edge of tracks) {
        const d = nearSegment(x, y, edge);
        if (d < distance) { track = edge; distance = d; }
      }
      if (!track) continue;
      const side = Math.sign(track.dx * (y - track.y) - track.dy * (x - track.x)) || 1;
      const yaw = arrivalYaw(track, side, railApproach(track, tracks, x, y, side, tile.size));
      const groupId = hash32(id, i);
      const people = waitingCluster(sites, { x, y, h, yaw }, track,
        (e, n) => allowed(e, n) && border.every(edge => nearSegment(e, n, edge) >= .29),
        sites.demand('rail', x, y), groupId, 3.35);
      if (people.length < 2) continue;
      groups.push({ kind: 'rail', source, id: groupId, x, y, h, yaw, polygon: xy, roadways, carAreas, people });
      added++;
    }
    if (!added) seatAnchors.push({ kind: 'rail', source, id, x: (west + east) / 2, y: (south + north) / 2,
      h: 0, yaw: 0, polygon: xy, roadways, carAreas, people: [] });
  }
  return [...groups, ...seatAnchors];
}

function railApproach(track, tracks, x, y, side, size) {
  const { route } = track;
  if (route.flags & RF.ONEWAY) return -1;
  const pts = route.pts, start = { x: pts[0], y: pts[1] }, end = { x: pts.at(-2), y: pts.at(-1) };
  const open = p => p.x <= 3 || p.x >= size - 3 || p.y <= 3 || p.y >= size - 3 ||
    tracks.some(other => other.route.id !== route.id && nearSegment(p.x, p.y, other) < 1.15);
  // A mapped terminal end is local to the platform. Through tracks retain
  // the platform-side convention unless OSM gives a running direction.
  if (hyp(start, { x, y }) < 36 && !open(start) && hyp(end, { x, y }) >= 36) return 1;
  if (hyp(end, { x, y }) < 36 && !open(end) && hyp(start, { x, y }) >= 36) return -1;
  return side;
}

function arrivalYaw({ dx, dy }, side, incoming) {
  const e = incoming * dx + .53 * side * dy, n = incoming * dy - .53 * side * dx;
  return Math.atan2(-e, n);
}

function waitingCluster(sites, centre, axis, allowed, count, id, reach) {
  const { x, y, yaw } = centre, { dx, dy } = axis;
  const people = [];
  for (let i = 0; i < 84 && people.length < count; i++) {
    const u = (unit(id, i * 2 + 787) * 2 - 1) * reach;
    const v = (unit(id, i * 2 + 788) * 2 - 1) * 1.36;
    const e = x + dx * u - dy * v, n = y + dy * u + dx * v;
    const near = people.length ? Math.min(...people.map(p => Math.hypot(p.x - e, p.y - n))) : 1;
    if (near < .66 || near > 2.35) continue;
    const h = sites.safe(e, n, allowed);
    if (h === undefined) continue;
    people.push({ x: e, y: n, h, yaw: yaw + (unit(id, i + 124) * 2 - 1) * Math.PI / 4.5 });
  }
  // A pair can glance toward each other without looking away from arrivals.
  if (people.length >= 3) {
    let pairDistance = 1.8;
    let pair;
    for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
      const d = hyp(people[i], people[j]);
      if (d < pairDistance) { pair = [people[i], people[j]]; pairDistance = d; }
    }
    if (pair) for (const [p, q] of [pair, [pair[1], pair[0]]]) {
      const angle = Math.atan2(p.x - q.x, q.y - p.y) - yaw;
      const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
      p.yaw = yaw + Math.max(-.66, Math.min(.66, turn * .65));
    }
  }
  return people;
}

function compactStopPositions(sites, group, allowed) {
  const { stop, yaw, id } = group;
  const average = group.people.reduce((sum, p) => sum + hyp(stop, p), 0) / group.people.length;
  if (average < 2.45) return;
  const points = [];
  for (const [ring, radius] of [.8, 1.12, 1.53, 1.95, 2.33, 2.68, 3.04, 3.45].entries()) {
    const steps = Math.ceil(2 * Math.PI * radius / .46);
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps + unit(id, 213 + ring)) * 2 * Math.PI;
      const step = radius + .17 * (unit(id, ring * 53 + i + 257) - .5);
      const x = stop.x + Math.cos(angle) * step, y = stop.y + Math.sin(angle) * step;
      const h = sites.safe(x, y, allowed);
      if (h === undefined) continue;
      points.push({ x, y, h, yaw: yaw + (unit(id, ring * 53 + i + 1024) * 2 - 1) * Math.PI / 4.5 });
      if (points.length >= 35) return points;
    }
  }
  if (points.length >= group.people.length) return points;
}

function busGroups(tile, sites, stops) {
  const groups = [];
  for (const pt of stops) {
    if (groups.length >= 7) break;
    if (groups.some(p => hyp(p, pt) < 29)) continue;
    const road = sites.roadAt(pt.x, pt.y, 13, r => r.cls < ROAD.PEDESTRIAN);
    if (!road) continue;
    const { dx, dy, route } = road.segment;
    const side = Math.sign(dx * (pt.y - road.y) - dy * (pt.x - road.x)) || 1;
    const width = Math.max(Math.sqrt(road.d2), route.width / 2 + .70);
    const id = hash32(pt.id, tile.zone, salt), count = sites.demand('bus', pt.x, pt.y);
    const yaw = arrivalYaw(road.segment, side, route.flags & RF.ONEWAY ? -1 : side);
    const allowed = (x, y) => sites.paved(x, y) && Math.hypot(x - pt.x, y - pt.y) <= 4 &&
      Math.hypot(x - pt.x, y - pt.y) >= .44 && side * (dx * (y - road.y) - dy * (x - road.x)) > 0;
    let found;
    for (const [i, extra] of [.35, .9, 1.5].entries()) {
      for (const [j, along] of [1.35, -1.35, 2.6, -2.6, 0].entries()) {
        const x = road.x + dx * along - side * dy * (width + extra);
        const y = road.y + dy * along + side * dx * (width + extra);
        const h = sites.safe(x, y, allowed);
        if (h === undefined) continue;
        const people = waitingCluster(sites, { x, y, h, yaw }, road.segment, allowed, count, hash32(id, i, j), 2.15);
        if (people.length < 2 || found && found.people.length >= people.length) continue;
        found = { kind: 'bus', source: pt.id, id, x, y, h, yaw, stop: { x: pt.x, y: pt.y }, people };
        if (people.length === count) break;
      }
      if (found?.people.length === count) break;
    }
    if (found) {
      const compact = compactStopPositions(sites, found, allowed);
      groups.push(compact ? { ...found, compact } : found);
    }
  }
  return groups;
}

export function planGatherings(tile, height, water) {
  if (tile.sea) return;
  const ways = tile.size === 512 && !tile.mock && tile.x * 512 === tile.originX && tile.y * 512 === tile.originY
    ? gatheringWays[[tile.zone, tile.x, tile.y].join('/')] ?? [] : [];
  const stops = (tile.points ?? []).filter(p => p.kind === PT.BUS_STOP && Number.isFinite(p.x + p.y));
  const churches = (tile.buildings ?? []).filter(b => churchTypes.has(b.archetype) && b.ring?.length >= 6 &&
    !['orthodox', 'protestant', 'anglican'].includes(b.tags?.denomination)).map(b => ({
    bounds: ringBounds([b.ring]), edges: [...edges(b.ring, true)],
  })).filter(c => c.bounds);
  const piers = tile.areas?.some(a => a.cls === AREA.PIER);
  if (!ways.length && !stops.length && !churches.length && !piers) return;
  const sites = siteRules(tile, height, water);
  const docks = ways.filter(w => w[1] === 'quay');
  const quays = quayGroups(tile, sites, docks);
  const watching = watchGroup(tile, sites, ways.filter(w => w[1] === 'railing'), docks, quays);
  const result = [
    ...quays,
    ...(watching ? [watching] : []),
    ...churchGroups(tile, sites, churches),
    ...platformGroups(tile, sites, ways.filter(w => w[1] === 'platform')),
    ...busGroups(tile, sites, stops),
  ];
  if (result.length) return result;
}
