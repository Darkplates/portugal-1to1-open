import { AREA, LC, PLACE, PT, RF, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { insidePolygon, makeSites } from '../decor/sites.js';
import { ringBounds } from '../ground/water-footprint.js';
import { roadWidth } from '../ground/styles.js';
import { marketAreas } from './market-areas.js';

const parks = new Set([AREA.PARK, AREA.GARDEN]);
const pedestrianAreas = new Set([AREA.PLAZA, AREA.FOOTWAY_AREA, AREA.PARK, AREA.GARDEN, AREA.PIER]);
const footways = new Set([ROAD.PEDESTRIAN, ROAD.FOOTWAY, ROAD.PATH]);
const localPlaces = new Set([PLACE.TOWN, PLACE.VILLAGE, PLACE.HAMLET, PLACE.SQUARE]);
const urban = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.PLAZA, LC.PARK, LC.ROAD_SURFACE]);
const amenities = new Set([PT.POI_SHOP, PT.POI_FOOD, PT.PHARMACY, PT.BUS_STOP, PT.SUBWAY_ENTRANCE]);
const fixedFurniture = new Map([
  [PT.TREE, .55], [PT.BENCH, 1], [PT.FOUNTAIN, 2], [PT.BOLLARD, .18], [PT.KIOSK, 1.8],
  [PT.STATUE, 1.3], [PT.MEMORIAL, 1.3], [PT.RECYCLING, 1], [PT.STREET_LAMP, .27],
]);
const mod = (x, n) => (x % n + n) % n;
const unit = (id, salt) => hash32(id, salt) / 2 ** 32;
const distance = (x, y, b) => Math.hypot(x - b.x, y - b.y);
const patch = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [.71, .71], [-.71, .71], [.71, -.71], [-.71, -.71]];

export const marketWeekday = (zone, id) => hash32(zone, id, 35812) % 7;

function coverAt(tile, x, y) {
  const { n, cls } = tile.landcover ?? {};
  const col = Math.floor(x * n / tile.size), row = Math.floor(y * n / tile.size);
  if (col >= 0 && col < n && row >= 0 && row < n) return cls?.[row * n + col];
}

export function roadClearance(roads = [], queryPadding = 1) {
  const cells = new Map(), cell = x => Math.floor(x / 32);
  const key = (i, j) => i + 2048 * j;
  for (const r of roads) {
    const road = r.cls <= ROAD.SERVICE || r.cls === ROAD.LINK || r.cls === ROAD.LIVING_STREET;
    const rail = r.cls >= ROAD.RAIL && r.cls <= ROAD.FUNICULAR;
    if ((!road && !rail) || r.flags & (RF.TUNNEL | RF.BRIDGE | RF.AREA_EDGE)) continue;
    const width = road ? roadWidth(r, 'road') / 2 : Math.max(1.25, (r.width || 0) / 2);
    for (let i = 2; i < r.pts.length; i += 2) {
      const x = r.pts[i - 2], y = r.pts[i - 1], X = r.pts[i], Y = r.pts[i + 1];
      const dx = X - x, dy = Y - y, d2 = dx * dx + dy * dy;
      if (!d2) continue;
      const segment = { x, y, dx, dy, d2, width, living: r.cls === ROAD.LIVING_STREET };
      const pad = width + queryPadding;
      for (let a = cell(Math.min(x, X) - pad); a <= cell(Math.max(x, X) + pad); a++) {
        for (let b = cell(Math.min(y, Y) - pad); b <= cell(Math.max(y, Y) + pad); b++) {
          const id = key(a, b);
          if (!cells.has(id)) cells.set(id, []);
          cells.get(id).push(segment);
        }
      }
    }
  }
  return (x, y, margin, market) => (cells.get(key(cell(x), cell(y))) ?? []).some(s => {
    if (!market && s.living) return false;
    const k = Math.min(1, Math.max(0, ((x - s.x) * s.dx + (y - s.y) * s.dy) / s.d2));
    return Math.hypot(x - s.x - s.dx * k, y - s.y - s.dy * k) < s.width + margin;
  });
}

function localSites(tile, heightAt, water, marketRows) {
  const { inside, buildingAt } = makeSites(tile, { includeRoads: false });
  const nearTraffic = roadClearance(tile.roads);
  const furnishings = (tile.points ?? []).filter(p => fixedFurniture.has(p.kind));
  const dry = (x, y, h = heightAt(x, y)) => {
    const level = water?.level(x, y);
    const cover = coverAt(tile, x, y);
    return cover !== LC.SEA && cover !== LC.WATER && Number.isFinite(h) && (!Number.isFinite(level) || h > level + .3);
  };
  function clear(x, y, clearance, market = false, hint) {
    if (!inside(x, y, 1.1 + clearance) || !dry(x, y, hint) || buildingAt(x, y)) return false;
    if (nearTraffic(x, y, clearance, market)) return false;
    return !furnishings.some(p => distance(x, y, p) < fixedFurniture.get(p.kind) + clearance);
  }
  const polygons = (tile.areas ?? []).filter(a => pedestrianAreas.has(a.cls) && a.rings?.length);
  const settlementPoints = (tile.points ?? []).filter(p => p.kind === PT.PLACE_LABEL && localPlaces.has(p.attr));
  const shops = (tile.points ?? []).filter(p => amenities.has(p.kind));
  const local = (x, y) => settlementPoints.some(p => distance(x, y, p) < 130);
  const publicSpace = (x, y) => polygons.some(a => insidePolygon(a.rings, x, y));
  const townFabric = (x, y) => urban.has(coverAt(tile, x, y)) || local(x, y) ||
    shops.some(p => distance(x, y, p) < 65);
  function promenade(x, y) {
    if (!townFabric(x, y) && !publicSpace(x, y) && (tile.buildings?.length ?? 0) < 14) return false;
    return [[22, 0], [-22, 0], [0, 22], [0, -22], [53, 0], [-53, 0], [0, 53], [0, -53],
      [34, 34], [-34, -34], [-34, 34], [34, -34]]
      .some(([a, b]) => Number.isFinite(water?.level(x + a, y + b)) ||
        [LC.SEA, LC.WATER].includes(coverAt(tile, x + a, y + b)));
  }
  const marketAt = (x, y) => marketRows.some(([, , rings]) => insidePolygon(rings, x, y));
  return { clear, dry, polygons, townFabric, local, publicSpace, promenade, marketAt };
}

function candidateBenches(tile, places, heightAt) {
  const benches = [];
  for (const p of tile.points ?? []) {
    if (p.kind !== PT.BENCH || !Number.isFinite(p.z) || !places.dry(p.x, p.y, heightAt(p.x, p.y))) continue;
    const nearSpace = places.publicSpace(p.x, p.y) || patch.some(([a, b]) => places.publicSpace(p.x + a * 4, p.y + b * 4));
    if ((!nearSpace && !places.local(p.x, p.y)) || !places.townFabric(p.x, p.y) || places.marketAt(p.x, p.y)) continue;
    benches.push({ id: p.id, x: p.x, y: p.y });
  }
  return benches.sort((a, b) => a.id - b.id);
}

// Find a straight, gently graded run on a public way. At every probe the
// dog can keep to the same side of its walker through either turnaround.
function paths(tile, places, heightAt, activities) {
  const routes = [], squares = places.polygons.filter(a => a.cls === AREA.PLAZA || a.cls === AREA.FOOTWAY_AREA);
  for (const road of tile.roads ?? []) {
    if (!footways.has(road.cls) || road.flags & (RF.TUNNEL | RF.BRIDGE | RF.AREA_EDGE) || road.layer) continue;
    const { pts, z } = road;
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay;
      const length = Math.hypot(dx, dy), width = road.width > 0 ? road.width : 1.8;
      if (length < 7 || width < 1.25) continue;
      const mx = ax + dx / 2, my = ay + dy / 2;
      const park = places.polygons.some(a => parks.has(a.cls) && insidePolygon(a.rings, mx, my));
      const water = places.promenade(mx, my), square = squares.some(a => insidePolygon(a.rings, mx, my));
      const local = places.local(mx, my);
      const isDog = park || water;
      if (!isDog && !local && !square) continue;
      const ix = dx / length, iy = dy / length;
      const inset = isDog ? 1.2 : .5;
      const path = [];
      let start = 0;
      const steps = Math.ceil(length / .75);
      const checked = (x, y, h) => places.clear(x, y, .26, false, h) && !places.marketAt(x, y);
      for (let j = 0; j <= steps; j++) {
        const x = ax + dx * j / steps, y = ay + dy * j / steps;
        const h = z ? z[i / 2 - 1] + (z[i / 2] - z[i / 2 - 1]) * j / steps : heightAt(x, y);
        const valid = checked(x, y, h) && (!isDog || [-1, 1].every(s => {
          const a = x + s * iy * .78, b = y - s * ix * .78;
          return checked(a, b, h) && Math.abs(heightAt(a, b) - heightAt(x, y)) < .23;
        })) && (!path.length || Math.abs(path.at(-1).h - h) < .17);
        if (valid) path.push({ x, y, h, d: (j - start) * length / steps });
        if (valid && j < steps) continue;
        const distance = path.at(-1)?.d ?? 0;
        if (distance > 6 + 2 * inset) {
          const id = hash32(tile.zone, tile.x, tile.y, road.id, i, start);
          const first = Math.ceil(inset / (length / steps)), last = path.length - 1 - first;
          const count = Math.floor(34 / (length / steps));
          const index = first + Math.floor(unit(id, 12) * Math.max(0, last - first - count));
          const line = path.slice(index, Math.min(last, index + count) + 1);
          const centre = line[line.length >> 1];
          const base = line[0].d;
          for (const p of line) p.d -= base;
          const route = { id, x: centre.x, y: centre.y, h: centre.h, line, length: line.at(-1).d };
          if (isDog) routes.push({ ...route, kind: 'dog', waterside: water });
          if (local || square) routes.push({ ...route, kind: 'shopper' });
        }
        path.length = 0;
        start = j + 1;
      }
    }
  }
  for (const activity of activities ?? []) {
    if (activity.kind !== 'run' || activity.length < 24) continue;
    const first = activity.line.findIndex(p => p.d > Math.max(2, (activity.length - 30) / 2));
    const base = activity.line[first].d;
    const line = activity.line.slice(first).filter(p => p.d - base < 30).map(p => ({ ...p, d: p.d - base }));
    const p = line[line.length >> 1];
    routes.push({ id: hash32(tile.zone, activity.id, 12), x: p.x, y: p.y, h: p.h, line,
      length: line.at(-1).d, kind: 'dog', waterside: true });
  }
  const picked = [];
  for (const route of routes.sort((a, b) => Number(Boolean(b.waterside)) - Number(Boolean(a.waterside)) ||
    b.length - a.length || a.id - b.id)) {
    if (picked.filter(p => p.kind === route.kind).length >= 3 ||
        picked.some(p => distance(route.x, route.y, p) < (p.kind === route.kind ? 42 : 13))) continue;
    picked.push(route);
  }
  return picked;
}

function cardTable(tile, benches, places, heightAt) {
  for (const b of benches) {
    for (let i = 0; i < 12; i++) {
      const yaw = (i / 12 + unit(b.id, 4)) * 2 * Math.PI;
      const x = b.x + Math.cos(yaw) * 4.1, y = b.y + Math.sin(yaw) * 4.1, h = heightAt(x, y);
      if (!places.townFabric(x, y) || !places.publicSpace(x, y) ||
          ![LC.BUILTUP, LC.RESIDENTIAL, LC.PLAZA, LC.ROAD_SURFACE].includes(coverAt(tile, x, y))) continue;
      const flat = patch.every(([a, b]) => {
        const u = x + a * 1.7, v = y + b * 1.7;
        return places.publicSpace(u, v) && places.clear(u, v, .3) && Math.abs(heightAt(u, v) - h) < .075;
      });
      if (flat && !places.marketAt(x, y)) return { id: b.id, x, y, h, yaw };
    }
  }
}

// The grid is anchored in absolute metres in the longest boundary edge
// frame. Adjacent L0 tiles therefore agree on aisle alignment and weekday.
function planMarket(tile, row, places, heightAt) {
  const [id, part, rings] = row, outer = rings[0], bounds = ringBounds(rings);
  let axis = 0, longest = 0;
  for (let i = 0, j = outer.length - 2; i < outer.length; j = i, i += 2) {
    const dx = outer[i] - outer[j], dy = outer[i + 1] - outer[j + 1], d = dx * dx + dy * dy;
    if (d > longest) { axis = mod(Math.atan2(dy, dx), Math.PI); longest = d; }
  }
  const c = Math.cos(axis), s = Math.sin(axis), e = tile.originX, n = tile.originY;
  const west = Math.max(bounds.west, 0), east = Math.min(bounds.east, tile.size);
  const south = Math.max(bounds.south, 0), north = Math.min(bounds.north, tile.size);
  const uv = [[west, south], [east, south], [west, north], [east, north]].map(([x, y]) =>
    [(x + e) * c + (y + n) * s, (y + n) * c - (x + e) * s]);
  const stalls = [];
  const u0 = Math.ceil(Math.min(...uv.map(p => p[0])) / 4);
  const u1 = Math.floor(Math.max(...uv.map(p => p[0])) / 4);
  const v0 = Math.ceil(Math.min(...uv.map(p => p[1])) / 6.1);
  const v1 = Math.floor(Math.max(...uv.map(p => p[1])) / 6.1);
  for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
    const x = u * 4 * c - v * 6.1 * s - e, y = u * 4 * s + v * 6.1 * c - n;
    if (x < west || x > east || y < south || y > north) continue;
    const h = heightAt(x, y), sign = v % 2 ? 1 : -1;
    const safe = [-1.52, 0, 1.52].every(a => [-1.12, 0, 1.12, -1.96 * sign].every(b => {
      const px = x + a * c - b * s, py = y + a * s + b * c;
      return insidePolygon(rings, px, py) && places.clear(px, py, .2, true) &&
        Math.abs(heightAt(px, py) - h) < .13;
    }));
    if (safe) stalls.push({ id: hash32(id, part, u, v), x, y, h, yaw: axis + (sign > 0 ? Math.PI : 0), row: v, col: u });
  }
  if (stalls.length < 2) return [];
  // Use contiguous pairs first, so an obstruction cannot turn a row into
  // a scatter of isolated tents. Keep a bound on worker and render output.
  const slots = new Set(stalls.map(p => `${p.row}/${p.col}`));
  const preferred = stalls.filter(p => slots.has(`${p.row}/${p.col - 1}`) || slots.has(`${p.row}/${p.col + 1}`));
  return (preferred.length >= 2 ? preferred : stalls).slice(0, 24).map(p => ({
    ...p, market: id, weekday: marketWeekday(tile.zone, id),
  }));
}

export function planCivic(tile, heightAt, water, activities) {
  if (tile.sea) return;
  const marketRows = !tile.mock && tile.size === 512 && tile.originX === tile.x * 512 && tile.originY === tile.y * 512
    ? marketAreas[[tile.zone, tile.x, tile.y].join('/')] ?? [] : [];
  const hasBenches = tile.points?.some(p => p.kind === PT.BENCH);
  if (!marketRows.length && !hasBenches && !tile.roads?.some(r => footways.has(r.cls))) return;
  const places = localSites(tile, heightAt, water, marketRows);
  const benches = hasBenches ? candidateBenches(tile, places, heightAt) : [];
  const table = benches.length ? cardTable(tile, benches, places, heightAt) : undefined;
  const routes = paths(tile, places, heightAt, activities);
  const stalls = marketRows.flatMap(row => planMarket(tile, row, places, heightAt));
  if (benches.length || table || routes.length || stalls.length) return { benches, table, routes, stalls };
}
