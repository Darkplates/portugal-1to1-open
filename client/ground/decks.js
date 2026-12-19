import { AREA, RF, ROAD, SURF } from '../../shared/enums.js';
import { roadWidth } from './styles.js';
import { terrainSampler } from './terrain.js';
import { DECK_ROAD_LIFT, MAX_DECK_LIFT, contains, ringBounds, waterFootprint } from './water-footprint.js';
import { mappedQuayAt } from './waterfront.js';
import { profiledBridgeRoad } from './bridge-roads.js';
import { promenadeDeck, promenadeGrade } from './promenade-repairs.js';

export const DECK_AREA_LIFT = 0.035;
const TRANSITION_GRADE = 0.075;
const cache = new WeakMap();
const stone = new Set([SURF.SETT, SURF.CALCADA, SURF.CONCRETE]);
const pavedAreas = new Set([AREA.PLAZA, AREA.ROAD_AREA, AREA.FOOTWAY_AREA, AREA.PARKING, AREA.INDUSTRIAL_YARD]);

export function deckFreeboard(feature) {
  const { tags, cls, surface } = feature;
  const kind = tags?.man_made, floating = tags?.floating;
  if (kind === 'pontoon' || feature.pontoon === true || feature.floating === true ||
      floating === 'yes' || floating === 'true' || floating === '1') return 0.5;
  if (kind === 'quay') return 1;
  if (kind === 'pier' || kind === 'wharf' || cls === AREA.PIER && feature.rings) {
    return stone.has(surface) || /^(?:stone|masonry|concrete)$/.test(tags?.material ?? '') ? 1 : 0.5;
  }
  // PTT1 encodes untagged-surface linear piers as wooden footways, including gangways.
  return cls === ROAD.FOOTWAY && surface === SURF.WOOD ? 0.5 : 0;
}

function followsQuay(points, at, closed) {
  if (!at.hasCandidates) return false;
  for (let i = closed ? 0 : 2; i < points.length; i += 2) {
    const j = (i + points.length - 2) % points.length;
    const dx = points[i] - points[j], dy = points[i + 1] - points[j + 1];
    if (dx * dx + dy * dy < 1) continue;
    const x = points[j], y = points[j + 1];
    if (at(x + dx * 0.5, y + dy * 0.5) && at(x + dx * 0.15, y + dy * 0.15) &&
        at(x + dx * 0.85, y + dy * 0.85)) return true;
  }
  return false;
}

function deckProfile(road, level, freeboard, size, ground) {
  const points = [], source = [], targets = [];
  let distance = 0, wet = false;
  const half = freeboard === 1 ? roadWidth(road, 'road') / 2 : 0;
  for (let i = 0; i < road.pts.length; i += 2) {
    const x = road.pts[i], y = road.pts[i + 1];
    const z = Number.isFinite(road.z?.[i / 2]) ? road.z[i / 2] : ground(x, y);
    const previous = points.at(-1);
    const length = previous ? Math.hypot(x - previous.x, y - previous.y) : 0;
    // Keep baked vertices and insert grade controls where the line spans a bank.
    const steps = length > 2 ? Math.ceil(length / 2) : 1;
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      const px = j === steps ? x : previous.x + (x - previous.x) * t;
      const py = j === steps ? y : previous.y + (y - previous.y) * t;
      const h = j === steps ? z : previous.z + (z - previous.z) * t;
      let water = level(px, py);
      if (half && length && water === -Infinity) {
        const nx = (previous.y - y) / length * half, ny = (x - previous.x) / length * half;
        water = Math.max(level(px + nx, py + ny), level(px - nx, py - ny));
      }
      wet ||= water !== -Infinity;
      const target = Math.max(h, water + freeboard - DECK_ROAD_LIFT);
      if (target - h > MAX_DECK_LIFT) return { rejected: true };
      points.push({ x: px, y: py, z: h, s: distance + length * t, original: j === steps, wet: water !== -Infinity });
      source.push(h);
      targets.push(target);
    }
    distance += length;
  }
  // Both fragments of a clipped way inherit the same baked seam elevation.
  for (const i of [0, points.length - 1]) {
    const { x, y, wet } = points[i];
    if (!wet || x <= 0 || y <= 0 || x >= size || y >= size) {
      targets[i] = source[i];
      points[i].fixed = true;
    }
  }
  return { road, points, source, targets, wet };
}

function rampLimits({ points, source, targets }) {
  const limits = source.map(z => z + MAX_DECK_LIFT);
  for (const direction of [1, -1]) {
    let limit = Infinity, s = 0;
    for (let i = direction > 0 ? 0 : points.length - 1; i >= 0 && i < points.length; i += direction) {
      if (points[i].fixed) limit = Math.min(limit + TRANSITION_GRADE * Math.abs(points[i].s - s), targets[i]);
      else limit += TRANSITION_GRADE * Math.abs(points[i].s - s);
      s = points[i].s;
      limits[i] = Math.max(source[i], Math.min(limits[i], limit));
    }
  }
  return limits;
}

function blend({ points, source, targets }, limits) {
  for (let i = 0; i < targets.length; i++) targets[i] = Math.min(targets[i], limits[i]);
  // Preserve the baked approach and bound the induced grade at its connections.
  for (const direction of [1, -1]) {
    const end = direction > 0 ? points.length : -1;
    for (let i = direction > 0 ? 1 : points.length - 2; i !== end; i += direction) {
      const j = i - direction;
      if (points[i].fixed) continue;
      const slope = TRANSITION_GRADE * Math.abs(points[i].s - points[j].s);
      targets[i] = Math.min(limits[i], Math.max(targets[i], source[i] + targets[j] - source[j] - slope));
    }
  }
}

function areaFloor(area, freeboard, water) {
  const bounds = ringBounds(area.rings);
  if (!bounds) return -Infinity;
  const upper = water.upperLevel(bounds);
  if (upper === -Infinity) return -Infinity;
  let height = -Infinity;
  for (const ring of area.rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const dx = ring[i] - ring[j], dy = ring[i + 1] - ring[j + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));
      for (let k = 0; k < steps; k++) {
        height = Math.max(height, water.level(ring[j] + dx * k / steps, ring[j + 1] + dy * k / steps));
        if (height === upper) return height + freeboard - DECK_AREA_LIFT;
      }
    }
  }
  // A water polygon can be enclosed by the deck outline.
  let shapeOfDeck;
  for (const shape of water.shapes) {
    if (shape.height <= height || shape.east < bounds.west || shape.west > bounds.east ||
        shape.north < bounds.south || shape.south > bounds.north) continue;
    shapeOfDeck ??= { ...bounds, rings: area.rings };
    for (const ring of shape.rings) for (let i = 0; i < ring.length; i += 2) {
      if (contains(shapeOfDeck, ring[i], ring[i + 1])) height = Math.max(height, shape.height);
    }
  }
  return height + freeboard - DECK_AREA_LIFT;
}

function buildDecks(tile) {
  const roads = new Map(), areas = new Map();
  const rejectedLifts = { roads: 0, areas: 0 };
  const result = { roads, areas, rejectedLifts };
  if ((tile.level ?? 0) !== 0) return result;
  let surveyedQuay;
  const roadCandidates = [], areaCandidates = [];
  for (const road of tile.roads ?? []) {
    if (!(road.cls >= ROAD.MOTORWAY && road.cls <= ROAD.LINK) || road.flags & (RF.TUNNEL | RF.AREA_EDGE) ||
        road.layer < 0 || !(road.pts?.length >= 4)) continue;
    // Props samples this same local surface line for road-derived lamps.
    const promenade = promenadeGrade(tile, road);
    if (promenade) {
      roads.set(road, promenade);
      continue;
    }
    const profiled = profiledBridgeRoad(tile, road);
    if (profiled && profiled.road !== road) {
      roads.set(road, profiled.road);
      continue;
    }
    const freeboard = deckFreeboard(road);
    if ((freeboard || stone.has(road.surface)) && road.pts.every(Number.isFinite) &&
        (freeboard || followsQuay(road.pts, surveyedQuay ??= mappedQuayAt(tile), false))) roadCandidates.push(road, freeboard || 1);
  }
  for (const area of tile.areas ?? []) {
    if (!area.rings?.length) continue;
    const promenade = promenadeDeck(tile, area);
    if (promenade) {
      areas.set(area, promenade);
      continue;
    }
    const freeboard = deckFreeboard(area);
    if (freeboard || pavedAreas.has(area.cls) && area.rings.some(ring => followsQuay(ring, surveyedQuay ??= mappedQuayAt(tile), true))) {
      areaCandidates.push(area, freeboard || 1);
    }
  }
  if (!roadCandidates.length && !areaCandidates.length) return result;
  const water = waterFootprint(tile);
  if (!water) return result;
  const ground = terrainSampler(tile);
  const profiles = [];
  for (let i = 0; i < roadCandidates.length; i += 2) {
    const road = roadCandidates[i], freeboard = roadCandidates[i + 1];
    const profile = deckProfile(road, water.level, freeboard, water.size, ground);
    if (profile.rejected) {
      rejectedLifts.roads++;
      roads.set(road, { ...road, waterfrontDeck: true, deckLiftRejected: true });
    } else if (profile.wet) {
      profile.limits = rampLimits(profile);
      blend(profile, profile.limits);
      profiles.push(profile);
    } else {
      profiles.push(profile);
    }
  }
  // The mapped gangway and floating deck often meet at an interior vertex.
  const joints = new Map();
  const key = ({ x, y, z }, layer) =>
    Math.round(x * 100) + '/' + Math.round(y * 100) + '/' + Math.round(z * 100) + '/' + (layer ?? 0);
  for (const { road, points, targets, limits } of profiles) {
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      if (!point.original) continue;
      const id = key(point, road.layer);
      const joint = joints.get(id);
      const limit = point.fixed ? targets[i] : limits?.[i] ?? point.z + MAX_DECK_LIFT;
      if (joint) {
        joint.height = Math.max(joint.height, targets[i]);
        joint.limit = Math.min(joint.limit, limit);
        joint.count++;
      } else joints.set(id, { height: targets[i], limit, count: 1 });
    }
  }
  for (const profile of profiles) {
    const { road, points, source, targets, wet } = profile;
    let adjusted = false;
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      const joint = point.original && joints.get(key(point, road.layer));
      if (!(joint?.count > 1)) continue;
      const height = Math.min(joint.height, joint.limit);
      adjusted ||= targets[i] !== height;
      targets[i] = height;
      point.fixed = true;
    }
    if (adjusted) blend(profile, rampLimits(profile));
    const pts = [], z = [];
    let raised = false;
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      raised ||= targets[i] > source[i] + 0.0001;
      if (!point.original) {
        const t = (point.s - points[i - 1].s) / (points[i + 1].s - points[i - 1].s);
        const h = targets[i - 1] + t * (targets[i + 1] - targets[i - 1]);
        if (Math.abs(targets[i] - h) <= 1e-5) continue;
      }
      pts.push(point.x, point.y);
      z.push(targets[i]);
    }
    if (raised || wet) roads.set(road, raised
      ? { ...road, pts: Float32Array.from(pts), z: Float32Array.from(z), waterfrontDeck: true, waterfrontRaised: true }
      : { ...road, waterfrontDeck: true });
  }
  for (let i = 0; i < areaCandidates.length; i += 2) {
    const area = areaCandidates[i], freeboard = areaCandidates[i + 1];
    const floor = areaFloor(area, freeboard, water);
    if (!Number.isFinite(floor)) continue;
    const base = Number.isFinite(area.z) ? area.z : ground(area.rings[0][0], area.rings[0][1]);
    if (floor - base > MAX_DECK_LIFT) {
      rejectedLifts.areas++;
      areas.set(area, { ...area, deckLiftRejected: true });
    } else {
      areas.set(area, { ...area, deckFloor: Math.max(floor, base) });
    }
  }
  return result;
}

export function waterfrontDecks(tile) {
  if (!cache.has(tile)) cache.set(tile, buildDecks(tile));
  return cache.get(tile);
}
