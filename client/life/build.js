import { AREA, LC, PT, RF, ROAD, SURF, TILE_SIZE } from '../../shared/enums.js';
import { planHarbourTraffic } from './harbour-traffic.js';
import { hash32, mulberry32 } from '../../shared/hash.js';
import { styleAt } from '../../shared/regions.js';
import { waterSites } from '../decor/water-sites.js';
import { waterfrontDecks } from '../ground/decks.js';
import { terrainSampler } from '../ground/terrain.js';
import { planFishingBoats, prepareFishingBoats } from './fishing-boats.js';
import { planMarinaBoats } from './marina-boats.js';
import { legacyWay, normalizeRoadDirection } from './road-direction.js';
import { bridgeForLandmark, bridgeForLine } from '../landmarks/bridge-decks.js';
import { bridgeLineParts } from '../landmarks/bridge-line-profile.js';
import { EDGE_STRIDE, WALK } from './lane-layout.js';
import { planOutdoorLife, prepareBeachLife } from './outdoor-placement.js';
import { planCivic } from './civic-sites.js';
import { planGatherings } from './gathering-sites.js';
import { planRuralLife } from './rural-sites.js';
import { planPlazaCrowds } from './plaza-crowd.js';
import { isStcpArea } from './porto-buses.js';
import { clipWalking } from './walk-routes.js';
import { activityCells } from './trail-demand.js';

export { EDGE_STRIDE, WALK } from './lane-layout.js';
export function prepare(tile, signal) {
  const beach = prepareBeachLife(tile, signal), fishing = prepareFishingBoats(tile, signal);
  return beach && fishing ? Promise.all([beach, fishing]) : beach ?? fishing;
}

const VEHICLE = new Set([
  ROAD.MOTORWAY, ROAD.TRUNK, ROAD.PRIMARY, ROAD.SECONDARY, ROAD.TERTIARY,
  ROAD.UNCLASSIFIED, ROAD.RESIDENTIAL, ROAD.LIVING_STREET, ROAD.SERVICE, ROAD.LINK,
]);
const vehicleRoad = road => VEHICLE.has(road.cls) && road.surface !== SURF.GRASS;
const FOOT = new Set([ROAD.PEDESTRIAN, ROAD.FOOTWAY, ROAD.PATH, ROAD.STEPS]);
const GREEN = new Set([AREA.PARK, AREA.GARDEN, AREA.GRASS]);
const URBAN = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.PLAZA, LC.PARK, LC.ROAD_SURFACE]);
const WALK_AREAS = new Set([AREA.PLAZA, AREA.FOOTWAY_AREA, AREA.PARK, AREA.GARDEN]);
const POIS = new Set([PT.POI_SHOP, PT.POI_FOOD, PT.POI_OTHER, PT.BUS_STOP, PT.TRAM_STOP,
  PT.SUBWAY_ENTRANCE, PT.PHARMACY, PT.VIEWPOINT]);

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const vertexKey = (x, y, layer) => [Math.round(x * 100), Math.round(y * 100), layer].join('/');
const binKey = (x, y) => Math.floor(x / 32) + '/' + Math.floor(y / 32);

function localConditions(tile, size, foodVenues) {
  const { n, cls } = tile.landcover ?? {};
  const pois = new Map();
  for (const point of tile.points ?? []) {
    if (!POIS.has(point.kind) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    if (point.kind === PT.POI_FOOD && Number.isFinite(point.id)) foodVenues.push(point.id, point.x, point.y);
    const key = binKey(point.x, point.y);
    pois.set(key, (pois.get(key) ?? 0) + 1);
  }
  return (x, y) => {
    const cell = cls?.[clamp(Math.floor(y * n / size), 0, n - 1) * n +
      clamp(Math.floor(x * n / size), 0, n - 1)];
    let visits = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) visits += pois.get(binKey(x + dx * 32, y + dy * 32)) ?? 0;
    }
    return { urban: URBAN.has(cell) || visits >= 3, weight: Math.min(7, 0.45 +
      (URBAN.has(cell) ? 0.95 : (cell === LC.GRASS ? 0.4 : 0)) + visits * 0.25) };
  };
}

function sidewalkMask(road, urban) {
  if (FOOT.has(road.cls)) return WALK.CENTRE;
  const tagged = (road.flags & RF.SIDEWALK_LEFT ? WALK.LEFT : 0) |
    (road.flags & RF.SIDEWALK_RIGHT ? WALK.RIGHT : 0);
  if (tagged) return tagged;
  if (road.cls === ROAD.LIVING_STREET) return WALK.CENTRE;
  return urban && road.cls >= ROAD.PRIMARY && road.cls <= ROAD.RESIDENTIAL &&
    !(road.flags & RF.BRIDGE) ? WALK.LEFT | WALK.RIGHT : 0;
}

function cleanPaths(tile, heightAt, originX, originY) {
  const paths = [];
  const decks = waterfrontDecks(tile).roads;
  const infante = bridgeForLandmark('ponte-do-infante');
  for (const sourceRoad of tile.roads ?? []) {
    const mounted = decks.get(sourceRoad);
    const infanteDeck = !mounted && tile.zone === infante.zone && infante.ids.includes(sourceRoad.id)
      ? bridgeForLine(tile.zone, sourceRoad.id) : undefined;
    const road = mounted ?? (infanteDeck ? bridgeLineParts(tile, sourceRoad, infanteDeck)[0].road : sourceRoad);
    if (!(VEHICLE.has(road.cls) || FOOT.has(road.cls)) || road.flags & (RF.TUNNEL | RF.AREA_EDGE)) continue;
    const layer = Number.isInteger(road.layer) ? road.layer : 0;
    const source = legacyWay(tile, road);
    let vertices = [];
    function finish() {
      if (vertices.length >= 2) {
        paths.push({ road: normalizeRoadDirection(road, vertices, originX, originY, source), vertices });
      }
      vertices = [];
    }
    for (let i = 0; i + 1 < (road.pts?.length ?? 0); i += 2) {
      const x = road.pts[i], y = road.pts[i + 1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) { finish(); continue; }
      const key = vertexKey(x, y, layer);
      if (vertices.at(-1)?.key === key) continue;
      const z = Number.isFinite(road.z?.[i / 2]) ? road.z[i / 2] : heightAt(x, y);
      vertices.push({ x, y, z: Number.isFinite(z) ? z : 0, layer, key });
    }
    finish();
  }
  return paths;
}

function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = ring[i + 1], b = ring[j + 1];
    if ((a > y) !== (b > y) && x < ring[i] + (ring[j] - ring[i]) * (y - a) / (b - a)) {
      inside = !inside;
    }
  }
  return inside;
}

function vehicleEndSpace(tile, size) {
  const { n, cls } = tile.landcover ?? {};
  const mappedPark = cls?.includes(LC.PARK);
  const areas = (tile.areas ?? []).filter(a => (GREEN.has(a.cls) || a.cls === AREA.PARKING) && a.rings?.[0]?.length >= 6);
  if (!mappedPark && !areas.some(a => GREEN.has(a.cls))) return () => true;
  const inside = (a, x, y) => inRing(a.rings[0], x, y) && !a.rings.slice(1).some(ring => inRing(ring, x, y));
  function clear(x, y) {
    if (x < 0 || y < 0 || x >= size || y >= size) return true;
    const park = mappedPark && cls[Math.floor(y * n / size) * n + Math.floor(x * n / size)] === LC.PARK;
    if (!park && !areas.some(a => GREEN.has(a.cls) && inside(a, x, y))) return true;
    return areas.some(a => a.cls === AREA.PARKING && inside(a, x, y));
  }
  return (end, adjacent) => {
    if (end.x <= .02 || end.y <= .02 || end.x >= size - .02 || end.y >= size - .02) return true;
    const dx = end.x - adjacent.x, dy = end.y - adjacent.y, length = Math.hypot(dx, dy);
    if (!length) return false;
    const e = dx / length, n = dy / length;
    // At a dead end, the car body and its outer wheels reach beyond the
    // last centreline vertex. A tile cut is handled by the adjacent way.
    const x = end.x + e * 2.6, y = end.y + n * 2.6;
    return clear(end.x, end.y) && clear(x, y) &&
      clear(x + n * 1.15, y - e * 1.15) && clear(x - n * 1.15, y + e * 1.15);
  };
}

function* plazaPaths(tile, size, heightAt, conditions) {
  for (const area of tile.areas ?? []) {
    if (!WALK_AREAS.has(area.cls) || !area.rings?.length ||
        !area.rings.every(r => r.length >= 6 && r.length % 2 === 0 && r.every(Number.isFinite))) continue;
    const [outer, ...holes] = area.rings;
    let minX = size, minY = size, maxX = 0, maxY = 0;
    for (let i = 0; i < outer.length; i += 2) {
      minX = Math.min(minX, outer[i]); maxX = Math.max(maxX, outer[i]);
      minY = Math.min(minY, outer[i + 1]); maxY = Math.max(maxY, outer[i + 1]);
    }
    minX = clamp(minX, 0, size); maxX = clamp(maxX, 0, size);
    minY = clamp(minY, 0, size); maxY = clamp(maxY, 0, size);
    const squareMetres = (maxX - minX) * (maxY - minY);
    const random = mulberry32(hash32(tile.zone, tile.x, tile.y, area.id));
    const lanes = clamp(Math.ceil(squareMetres / 130), 1, 180);
    let remaining = lanes;
    for (let attempt = 0; attempt < lanes * 6 && remaining; attempt++) {
      const x = minX + random() * (maxX - minX), y = minY + random() * (maxY - minY);
      const angle = random() * Math.PI * 2, length = 2 + random() * 5;
      const dx = Math.cos(angle) * length, dy = Math.sin(angle) * length;
      if (!inRing(outer, x, y) || holes.some(r => inRing(r, x, y))) continue;
      // Intersection with every ring bounds the full segment, including narrow holes.
      const ax = x - dx, ay = y - dy, bx = x + dx, by = y + dy;
      if (ax < 0 || ax >= size || ay < 0 || ay >= size || bx < 0 || bx >= size || by < 0 || by >= size ||
          area.rings.some(ring => crossesRing(ring, ax, ay, bx, by))) continue;
      const az = heightAt(ax, ay), bz = heightAt(bx, by);
      if (!Number.isFinite(az) || !Number.isFinite(bz)) continue;
      remaining--;
      yield [ax, ay, az, bx, by, bz, conditions(x, y).weight + (area.cls === AREA.PLAZA ? 1.65 : 0.3)];
    }
  }
}

function crossesRing(ring, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const vx = ring[j] - ring[i], vy = ring[j + 1] - ring[i + 1];
    const det = dx * vy - dy * vx;
    const x = ring[i] - ax, y = ring[i + 1] - ay;
    if (Math.abs(det) < 1e-8) {
      if (Math.abs(x * dy - y * dx) < 1e-8 &&
          (x * dx + y * dy) * ((x + vx) * dx + (y + vy) * dy) <= 0) return true;
      continue;
    }
    const t = (x * vy - y * vx) / det, u = (x * dy - y * dx) / det;
    if (0 <= t && t <= 1 && 0 <= u && u <= 1) return true;
  }
  return false;
}

/** Build only L0 life data. Edge records share intersection nodes, while shape samples retain grade. */
export function build(tile, opts = {}) {
  if (!tile || (opts.level ?? tile.level) !== 0) return {};
  const size = tile.size ?? TILE_SIZE[0];
  const originX = tile.originX ?? tile.x * size, originY = tile.originY ?? tile.y * size;
  const heightAt = terrainSampler(tile);
  const foodVenues = [];
  const conditions = localConditions(tile, size, foodVenues);
  const paths = cleanPaths(tile, heightAt, originX, originY);
  const appearances = new Map(), vehicleVertices = new Map(), vehicleJunctions = new Set();
  for (const { road, vertices } of paths) {
    for (const vertex of vertices) {
      appearances.set(vertex.key, (appearances.get(vertex.key) ?? 0) + 1);
      if (vehicleRoad(road) && vertex.layer === 0) {
        if (vehicleVertices.has(vertex.key)) vehicleJunctions.add(vertex.key);
        vehicleVertices.set(vertex.key, vertex);
      }
    }
  }
  const signals = new Set(), bins = new Map();
  for (const vertex of vehicleVertices.values()) {
    const key = binKey(vertex.x, vertex.y);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(vertex);
  }
  for (const point of tile.points ?? []) {
    if (point.kind !== PT.TRAFFIC_SIGNALS) continue;
    let nearest, distance = 15 * 15;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const vertex of bins.get(binKey(point.x + dx * 32, point.y + dy * 32)) ?? []) {
          const d = (vertex.x - point.x) ** 2 + (vertex.y - point.y) ** 2;
          const score = d + (appearances.get(vertex.key) > 1 ? 0 : 25);
          if (score < distance) { nearest = vertex; distance = score; }
        }
      }
    }
    if (nearest) signals.add(nearest.key);
  }

  const nodes = [], nodeMeta = [], nodeIndex = new Map();
  function addNode(vertex) {
    if (!nodeIndex.has(vertex.key)) {
      nodeIndex.set(vertex.key, nodeIndex.size);
      nodes.push(vertex.x, vertex.y, vertex.z);
      nodeMeta.push(vertex.layer, Number(signals.has(vertex.key)));
    }
    return nodeIndex.get(vertex.key);
  }
  const edges = [], attrs = [], coords = [], ids = [], fitsVehicleEnd = vehicleEndSpace(tile, size);
  for (const { road, vertices } of paths) {
    const motorClass = VEHICLE.has(road.cls);
    const vehicle = vehicleRoad(road);
    const width = Number.isFinite(road.width) && road.width > 0 ? road.width : (motorClass ? 5 : 2);
    const lanes = clamp(road.lanes || (width >= 4.5 && !(road.flags & RF.ONEWAY) ? 2 : 1), 1, 12);
    const checkEnd = vehicle && road.cls >= ROAD.UNCLASSIFIED && road.cls <= ROAD.SERVICE &&
      !vertices[0].layer && !(road.flags & RF.BRIDGE);
    const blockedStart = checkEnd && !vehicleJunctions.has(vertices[0].key) && !fitsVehicleEnd(vertices[0], vertices[1]);
    const blockedEnd = checkEnd && !vehicleJunctions.has(vertices.at(-1).key) && !fitsVehicleEnd(vertices.at(-1), vertices.at(-2));
    let first = 0, distance = 0;
    for (let last = 1; last < vertices.length; last++) {
      const prev = vertices[last - 1], end = vertices[last];
      distance += Math.hypot(end.x - prev.x, end.y - prev.y);
      if (last !== vertices.length - 1 && (appearances.get(end.key) ?? 0) < 2 &&
          !signals.has(end.key) && distance < 110) continue;
      const start = vertices[first];
      const { urban, weight } = conditions((start.x + end.x) * 0.5, (start.y + end.y) * 0.5);
      const walk = sidewalkMask(road, urban);
      const driving = vehicle && !(first === 0 && blockedStart) && !(last === vertices.length - 1 && blockedEnd);
      if (distance > 0.015 && (motorClass || walk)) {
        const offset = coords.length / 3;
        for (let i = first; i <= last; i++) coords.push(vertices[i].x, vertices[i].y, vertices[i].z);
        edges.push(addNode(start), addNode(end), offset, last - first + 1, road.cls, (road.flags ?? 0));
        // A negative lane count retains the road's sampling slots without
        // adding any driveable directions to the streamed graph.
        attrs.push(width, motorClass && !driving ? -lanes : lanes, walk, weight);
        ids.push(Number.isSafeInteger(road.id) ? road.id : 0);
      }
      first = last;
      distance = 0;
    }
  }
  const plazas = [...plazaPaths(tile, size, heightAt, conditions)].flat();
  const stcp = isStcpArea(tile.zone, originX + size / 2, originY + size / 2);
  const data = {
    activity: activityCells(tile),
    zone: tile.zone, originX, originY, size,
    style: styleAt(tile.zone, originX + size / 2, originY + size / 2),
    nodes: new Float32Array(nodes), nodeMeta: new Int32Array(nodeMeta), edges: new Int32Array(edges),
    attrs: new Float32Array(attrs), ids: new Float64Array(ids), coords: new Float32Array(coords),
    plazas: new Float32Array(plazas),
    ...(foodVenues.length ? { foodVenues: new Float64Array(foodVenues) } : {}),
    ...(tile.ferryGuides?.length ? { ferryGuides: tile.ferryGuides } : {}),
    ...(stcp ? { stcp: true } : {}),
    ...(stcp && tile.roads?.some(road => road.cls === ROAD.TRAM) ? { portoTramTrack: true } : {}),
  };
  const water = waterSites(tile);
  const traffic=planHarbourTraffic(tile,water,heightAt);
  if(traffic) data.harbourTraffic=traffic;
  const fishingBoats = planFishingBoats(tile, water, heightAt);
  if (fishingBoats) data.fishingBoats = fishingBoats;
  const marinaBoats = planMarinaBoats(tile, undefined, fishingBoats);
  if (marinaBoats) data.marinaBoats = marinaBoats;
  Object.assign(data, planOutdoorLife(tile, data.style, heightAt, water, fishingBoats));
  const civic = planCivic(tile, heightAt, water, data.activities);
  if (civic) data.civic = civic;
  const gatherings = planGatherings(tile, heightAt, water);
  if (gatherings) (data.civic ??= {}).gatherings = gatherings;
  const rural = planRuralLife(tile, data.style, heightAt, water, data.herds);
  if (rural) data.rural = rural;
  const walking = clipWalking(data, water);
  if (walking) data.walking = walking;
  const squares = planPlazaCrowds(tile, paths, heightAt, water);
  if (squares.length) data.squares = squares;
  return { data };
}
