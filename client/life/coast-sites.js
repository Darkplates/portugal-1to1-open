import { AREA, LC, PT, RF, ROAD } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { COAST_LAND, COAST_SEA } from '../ground/coastline.js';
import { contains, ringBounds } from '../ground/water-footprint.js';
import { roadWidth } from '../ground/styles.js';
import { beachShore, dryStrip } from './beach-rows.js';
import { coastalUses, nearRestrictedBeach, restrictedBeach } from './beach-access.js';
import { BOAT_DIMENSIONS, BOAT_STRIDE, BOAT_TYPE } from './fishing-grounds.js';
import { surfGroup } from './surf-group.js';

const places = [
  ['nazare', -9.0743, 39.5972, 850], ['caparica', -9.2425, 38.6363, 1400],
  ['supertubos', -9.3579, 39.3426, 750], ['ericeira', -9.4193, 38.9878, 820],
  ['cascais-estoril', -9.4013, 38.7041, 2000], ['foz-douro', -8.6744, 41.1495, 1500],
  ['figueira-foz', -8.8684, 40.1541, 1650],
].map(([name, lon, lat, radius]) => ({ name, centre: project(0, lon, lat), radius }));
const swimBreaks = new Set(['caparica', 'supertubos', 'ericeira']);
const promenades = new Set(['cascais-estoril', 'foz-douro', 'figueira-foz']);
// This mapped promenade cycleway is separated from the sea by Claridade beach.
const claridadeCycleway = 253788342;
const paths = new Set([ROAD.PEDESTRIAN, ROAD.FOOTWAY, ROAD.PATH, ROAD.CYCLEWAY]);
const samples = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [.707, .707], [-.707, .707], [.707, -.707], [-.707, -.707]];
const rand = (seed, i) => hash32(seed, i) / 2 ** 32;
const inside = (x, y, r = 1) => x > r && y > r && x < 512 - r && y < 512 - r;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function patch(tile, height, water, clear, shore) {
  const { n, cls } = tile.landcover ?? {};
  const land = (x, y) => cls?.[Math.floor(x * n / 512) + n * Math.floor(y * n / 512)];
  function foot(x, y, radius, sand, slope = .26, wetEdge = false) {
    if (!inside(x, y, radius + 1) || !clear(x, y, radius) || nearRestrictedBeach(tile, x, y)) return;
    const h = height(x, y);
    if (!(h > (wetEdge ? .42 : .95) && h < (sand ? 10 : 24))) return;
    for (const [e, n] of samples) {
      const a = x + radius * e, b = y + radius * n, c = land(a, b);
      if (sand && c !== LC.SAND || [LC.SEA, LC.WATER, LC.WETLAND, LC.ROCK].includes(c) ||
        shore && shore.side(a, b) !== COAST_LAND || Number.isFinite(water?.level(a, b)) ||
        Math.abs(height(a, b) - h) > slope) return;
    }
    return h;
  }
  return foot;
}

function nearestShore(shore, x, y) {
  let best, distance = Infinity;
  for (const e of shore.edges) {
    const t = Math.max(0, Math.min(e.length, (x - e.x) * e.dx + (y - e.y) * e.dy));
    const a = e.x + e.dx * t, b = e.y + e.dy * t, d = Math.hypot(a - x, b - y);
    if (d < distance) {
      distance = d;
      best = { x: a, y: b, dx: e.dx, dy: e.dy, distance };
    }
  }
  return best;
}

function route(road, foot, shore, kind, offset, mappedPromenade) {
  const limit = kind === 'ride' ? .88 : kind === 'board' ? .93 : .49;
  let longest = [], best = 0, line = [], length = 0;
  for (let i = 2; i < road.pts.length; i += 2) {
    const a = road.pts[i - 2], b = road.pts[i - 1], dx = road.pts[i] - a, dy = road.pts[i + 1] - b;
    const span = Math.hypot(dx, dy), steps = Math.ceil(span / .83);
    for (let j = 1; j <= steps; j++) {
      const x = a + j / steps * dx - offset * dy / span, y = b + j / steps * dy + offset * dx / span;
      const h = foot(x, y, limit, false, .24), prior = line.at(-1), gap = prior ? Math.hypot(x - prior.x, y - prior.y) : 0;
      if (h === undefined || prior && (gap > 1.65 || Math.abs(h - prior.h) > .27)) {
        line = [];
        length = 0;
      }
      if (h === undefined) continue;
      if (line.length) length += gap;
      line.push({ x, y, h, d: length });
      if (length > best) {
        best = length;
        longest = line;
      }
    }
  }
  const end = longest.at(-1);
  if (!end || best < (kind === 'board' ? 8 : kind === 'ride' ? 22 : 14)) return;
  const mid = longest[longest.length >> 1];
  if (!mappedPromenade && (nearestShore(shore, mid.x, mid.y)?.distance ?? Infinity) > (kind === 'board' ? 104 : 132)) return;
  return { kind, id: hash32(road.id, kind === 'board' ? 19 : kind === 'walk' ? 13 : kind === 'run' ? 77 : 91),
    source: road.id, line: longest, length: end.d, x: mid.x, y: mid.y, h: mid.h };
}

function promenade(tile, place, shore, foot, uses) {
  const roads = (tile.roads ?? []).filter(r => paths.has(r.cls) && !r.layer &&
    !(r.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE)));
  const available = [];
  for (const kind of (swimBreaks.has(place.name) ? ['board'] : ['walk', 'run', 'ride'])) {
    let best;
    for (const road of roads) {
      if (kind === 'ride' && road.cls !== ROAD.CYCLEWAY &&
          (road.cls !== ROAD.PEDESTRIAN || roadWidth(road, 'road') < 3.2)) continue;
      if (kind !== 'ride' && road.cls === ROAD.CYCLEWAY) continue;
      const offset = (kind === 'run' ? -.53 : kind === 'walk' ? .57 : 0) * (roadWidth(road, 'road') < 1.8 ? .4 : 1);
      const mappedPromenade = place.name === 'figueira-foz' && kind === 'ride' &&
        road.cls === ROAD.CYCLEWAY && road.id === claridadeCycleway;
      const use = route(road, foot, shore, kind, offset, mappedPromenade);
      if (use && (!best || use.length > best.length)) best = use;
    }
    if (best) available.push({ ...best, place: place.name });
  }
  if (!promenades.has(place.name)) return available;

  const anchors = uses.filter(([, kind]) => kind === 'ice').map(([id, , [x, y]]) => ({ id, x, y, mapped: true }));
  if (!anchors.length) {
    for (const p of tile.points ?? []) if (p.kind === PT.KIOSK) anchors.push({ ...p, mapped: true });
  }
  const grounds = (tile.areas ?? []).filter(a => [AREA.PLAZA, AREA.FOOTWAY_AREA].includes(a.cls))
    .map(a => ({ ...a, ...ringBounds(a.rings) }));
  if (!anchors.length && hash32(tile.x, tile.y, 991) % 4 === 0) for (const area of grounds) {
    const x = (area.west + area.east) / 2, y = (area.south + area.north) / 2;
    if (area.east - area.west >= 7 && area.north - area.south >= 7) anchors.push({ id: area.id, x, y });
  }
  if (!anchors.length) {
    const lane = available.find(p => p.kind === 'walk');
    if (lane && (tile.points ?? []).some(p => p.kind === PT.POI_FOOD || p.kind === PT.KIOSK) &&
        roads.some(r => r.id === lane.source && roadWidth(r, 'road') >= 2.8)) {
      const { x, y } = lane.line[Math.min(lane.line.length - 1, 8)];
      anchors.push({ id: lane.source, x, y });
    }
  }
  for (const anchor of anchors) {
    if (!inside(anchor.x, anchor.y)) continue;
    const edge = nearestShore(shore, anchor.x, anchor.y);
    if (!edge || edge.distance > 116) continue;
    for (const step of [2.4, 3.9, 5.1, 7.3, 9.5, 12]) for (const d of [1, -1, 0, 2, -2]) {
      const turn = Math.atan2(-edge.dy, -edge.dx) + d * Math.PI / 4;
      const de = -Math.sin(turn), dn = Math.cos(turn), x = anchor.x + de * step, y = anchor.y + dn * step;
      const path = available.find(p => p.kind === 'walk' && p.line.some(q => dist(q, { x, y }) < 2.2));
      const road = path && roads.find(r => r.id === path.source);
      const fits = grounds.some(a => samples.every(([u, v]) => contains(a, x + u * 2.8, y + v * 2.8))) ||
        road && roadWidth(road, 'road') >= 4 && path.line.some(p => dist(p, { x, y }) < .75);
      if (!fits && !path) continue;
      const h = foot(x, y, fits ? 1.47 : .53, false);
      if (h === undefined) continue;
      const spots = [[1.82,.18],[2.67,-.23],[3.57,.14],[4.32,-.35]].map(([u, v], i) => {
        const a = x + u * de - dn * v, b = y + u * dn + de * v;
        const z = foot(a, b, .36, false);
        if (z !== undefined && Math.abs(z - h) < .24 && (fits || path.line.some(p => dist(p, { x: a, y: b }) < 1.6)))
          return { x: a, y: b, h: z, yaw: turn + Math.PI + .35 * (rand(anchor.id, i) - .5) };
      }).filter(Boolean);
      if (spots.length < 3) continue;
      available.push({ kind: 'ice', place: place.name, source: anchor.id, id: hash32(anchor.id, 78),
        x, y, h, yaw: turn, kiosk: fits || anchor.mapped && foot(x, y, 1.15, false) !== undefined, spots });
      return available;
    }
  }
  return available;
}

function shoreSamples(shore, centreX, centreY) {
  const list = [];
  for (const edge of shore.edges) for (let t = 3; t < edge.length; t += 12) {
    const x = edge.x + edge.dx * t, y = edge.y + edge.dy * t;
    if (inside(x, y, 4)) list.push({ x, y, dx: edge.dx, dy: edge.dy, d: Math.hypot(x - centreX, y - centreY) });
  }
  return list.sort((a, b) => a.d - b.d).slice(0, 48);
}

function sandPick(tile, beaches, shore, foot, boats, place, kind) {
  const centre = place?.centre ?? [tile.originX + 256, tile.originY + 256];
  const forBoats = kind === 'dry-fish';
  const drawn = [];
  for (let i = 0; boats && i < boats.length; i += BOAT_STRIDE) if (boats[i + 7]) drawn.push({ x: boats[i], y: boats[i + 1],
    radius: BOAT_DIMENSIONS[boats[i + 5]].length * boats[i + 4] * .5, type: boats[i + 5] });
  const seeds = shoreSamples(shore, centre[0] - tile.originX, centre[1] - tile.originY);
  for (const edge of seeds) for (const depth of (kind === 'haul' ? [4, 6, 8, 10, 12, 14] : [25, 33, 41, 18, 49, 56, 68])) {
    const x = edge.x - depth * edge.dy, y = edge.y + depth * edge.dx;
    const beach = beaches.find(a => contains(a, x, y));
    if (!beach || kind === 'guard' && !beach.named) continue;
    if (kind !== 'haul' && !dryStrip(shore, x, y)) continue;
    const half = kind === 'haul' ? 3.25 : kind === 'dry-fish' ? 3.1 : 2.28;
    if (drawn.some(b => dist(b, { x, y }) < b.radius + half + 2.5)) continue;
    if (forBoats && !drawn.some(b => b.type === BOAT_TYPE.XAVEGA && dist(b, { x, y }) < 57)) continue;
    const h = foot(x, y, half, true, kind === 'haul' ? .4 : .22, kind === 'haul');
    if (h === undefined) continue;
    const yaw = Math.atan2(edge.dy, edge.dx), id = hash32(tile.x, tile.y, beach.id, kind === 'haul' ? 71 : kind === 'guard' ? 52 : 8);
    if (kind === 'haul') {
      const poses = [[0, 0, 'tractor'], [-.1, 5.6, 'net'], [2, 3.7, 'hauler'], [-2, 4.7, 'hauler'], [1.65, 6.1, 'hauler']];
      const travel = 3.6;
      const items = poses.map(([side, back, role], i) => {
        const ax = x + side * edge.dx + back * edge.dy, ay = y + side * edge.dy - back * edge.dx;
        const radius = role === 'tractor' ? 2.44 : role === 'net' ? 2.33 : .47;
        const heights = [], grades = [];
        for (let j = 0; j <= 10; j++) {
          const a = ax - travel * j / 10 * edge.dy, b = ay + travel * j / 10 * edge.dx;
          const z = foot(a, b, radius + .18, true, role === 'net' ? .32 : .45, true);
          if (z === undefined || !samples.every(([u, v]) => contains(beach, a + u * radius, b + v * radius))) return;
          if (role === 'net') {
            const front = foot(a - 2.05 * edge.dy, b + 2.05 * edge.dx, .18, true, .18, true);
            const back = foot(a + 2.05 * edge.dy, b - 2.05 * edge.dx, .18, true, .18, true);
            if (!Number.isFinite(front + back)) return;
            grades.push(Math.atan2(front - back, 4.1));
            heights.push((front + back) * .5 + .085);
          } else heights.push(z);
        }
        return { role, x: ax, y: ay, yaw, radius, dx: -travel * edge.dy, dy: travel * edge.dx,
          heights, ...(grades.length ? { grades } : {}), seed: hash32(id, i) };
      });
      if (items.every(Boolean)) return { kind, id, source: beach.id, place: place.name, x, y, h, yaw, items };
      continue;
    }
    const spots = kind === 'dry-fish' ? [[0,0,'rack'], [-2.2,1.15,'skirts'], [1.9,-1.35,'skirts']].map(([a,b,role], i) => {
      const e = x + edge.dx * a - edge.dy * b, n = y + edge.dy * a + edge.dx * b;
      const z = foot(e, n, role === 'rack' ? 2.6 : .45, true);
      return z === undefined ? undefined : { role, x: e, y: n, h: z, yaw: yaw + (i === 0 ? 0 : i === 1 ? -Math.PI / 2 : Math.PI / 2) };
    }) : [];
    if (spots.every(Boolean)) return { kind, id, source: beach.id, place: place?.name ?? 'bathing-beach', x, y, h, yaw, spots };
  }
}

function coastalSurf(tile, place, beaches, shore, clear, height, water) {
  const [x0, y0] = place.centre.map((p, i) => p - (i ? tile.originY : tile.originX));
  if (!['caparica', 'supertubos'].includes(place.name) || Math.hypot(x0 - 256, y0 - 256) > 655) return [];
  if (place.name === 'supertubos' && tile.x === -208 && tile.y === -69) return [];
  for (const edge of shoreSamples(shore, x0, y0)) {
    const beach = beaches.find(a => contains(a, edge.x - 12 * edge.dy, edge.y + 12 * edge.dx));
    if (!beach) continue;
    for (const depth of [81, 69, 55]) {
      const x = edge.x + depth * edge.dy, y = edge.y - depth * edge.dx, yaw = Math.atan2(edge.dy, edge.dx);
      const lane = { kind: 'surf', place: place.name, id: beach.id, x, y, yaw };
      const group = surfGroup(lane, (a, b) => inside(a, b, 2) && shore.side(a, b) === COAST_SEA &&
        Math.abs(water?.level(a, b) ?? Infinity) < .1 && height(a, b) < .45 && clear(a, b, .8));
      if (group.length >= 5) return group;
    }
  }
  return [];
}

export function planCoast(tile, height, water, clear, boats) {
  if (tile.sea || tile.level !== 0 || !tile.landcover) return;
  const place = tile.zone === 0 ? places.find(p => Math.hypot(p.centre[0] - tile.originX - 256,
    p.centre[1] - tile.originY - 256) < p.radius + 320) : undefined;
  const areas = (tile.areas ?? []).filter(a => a.cls === AREA.BEACH && !restrictedBeach(a));
  if (!place && !areas.length) return;
  const shore = beachShore(tile);
  if (!shore) return;
  const beaches = areas.map(a => ({ ...a, ...ringBounds(a.rings), named: Boolean(a.name) }));
  const foot = patch(tile, height, water, clear, shore), uses = coastalUses(tile), sites = [];
  if (place?.name === 'nazare') sites.push(sandPick(tile, beaches, shore, foot, boats, place, 'dry-fish'));
  if (place?.name === 'caparica') sites.push(sandPick(tile, beaches, shore, foot, boats, place, 'haul'));
  if (place && (promenades.has(place.name) || swimBreaks.has(place.name))) sites.push(...promenade(tile, place, shore, foot, uses));
  if (beaches.some(a => a.named) && (place || uses.some(([, kind]) => kind === 'bath-zone' || kind === 'bath-beach'))) {
    sites.push(sandPick(tile, beaches, shore, foot, boats, place, 'guard'));
  }
  if (place && swimBreaks.has(place.name)) sites.push(...coastalSurf(tile, place, beaches, shore, clear, height, water));
  const ready = sites.filter(Boolean);
  if (ready.length) return ready;
}
