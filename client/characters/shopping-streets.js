import { AREA, RF, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { isCommercePoint } from '../decor/poi.js';
import { insidePolygon, makeSites, sampleRoute } from '../decor/sites.js';

const CELL = 32;
const PLAZA = new Set([AREA.PLAZA, AREA.FOOTWAY_AREA]);
const sidewalk = [RF.SIDEWALK_RIGHT, RF.SIDEWALK_LEFT];

export function planShoppingStreets(tile, sites) {
  const shops = new Map();
  for (const point of tile.points ?? []) {
    if (!isCommercePoint(point) || !Number.isFinite(point.x + point.y)) continue;
    const key = Math.floor(point.x / CELL) + '/' + Math.floor(point.y / CELL);
    if (!shops.has(key)) shops.set(key, []);
    shops.get(key).push(point);
  }
  if (!shops.size) return [];
  sites ??= makeSites(tile);
  const lanes = [];
  const walkableAreas = (tile.areas ?? []).filter(area => PLAZA.has(area.cls) && area.rings?.[0]?.length >= 6);
  const pedestrian = road => road.cls === ROAD.PEDESTRIAN;
  const vehicle = road => road.cls < ROAD.PEDESTRIAN;
  function demand(x, y, radius) {
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL);
    let count = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const point of shops.get((i + dx) + '/' + (j + dy)) ?? []) {
        if ((point.x - x) ** 2 + (point.y - y) ** 2 < radius ** 2) count++;
      }
    }
    return count;
  }
  function add(points, id, density) {
    let length = 0;
    let previous = points[0];
    const trace = [previous.x, previous.y, previous.h, 0];
    for (let i = 1; i < points.length; i++) {
      const { x, y, h } = points[i];
      const step = Math.hypot(x - previous.x, y - previous.y);
      if (step < .02) continue;
      length += step;
      trace.push(x, y, h, length);
      previous = points[i];
    }
    if (length < 8) return;
    const { x, y } = points[Math.floor(points.length / 2)];
    lanes.push({ seed: hash32(id, Math.round(tile.originX + x), Math.round(tile.originY + y)), style: sites.localStyle(x, y),
      x, y, length, density, trace: Float32Array.from(trace) });
  }

  for (const road of sites.roads) {
    const walking = pedestrian(road);
    const sides = [-1, 1].filter((side, i) => walking || road.flags & sidewalk[i]);
    if (!sides.length || road.length < 8 || (!walking && !vehicle(road))) continue;
    const crossingTraffic = route => route !== road && vehicle(route);
    const sections = Math.ceil(road.length / 38);
    const size = road.length / sections;
    for (let section = 0; section < sections; section++) {
      const start = section * size, centre = sampleRoute(road, start + size / 2);
      const count = demand(centre.x, centre.y, 26);
      if (count < (walking ? 2 : 4)) continue;
      const steps = Math.ceil(size / 2);
      const samples = Array.from({ length: steps + 1 }, (_, i) => sampleRoute(road, start + i * size / steps));
      for (const side of sides) {
        const offset = (walking ? Math.max(1.15, Math.min(2.2, road.width * .32)) : road.width / 2 + .75) * side;
        const density = Math.min(walking ? .16 : .115, (walking ? .075 : .055) + count * .012);
        let run = [];
        for (const point of samples) {
          const x = point.x - point.dy * offset, y = point.y + point.dx * offset;
          const cross = sites.roadAt(x, y, 10, crossingTraffic);
          if (!sites.inside(x, y, .2) || sites.buildingAt(x, y) ||
              (cross && cross.d2 < (cross.segment.route.width / 2 + .22) ** 2)) {
            if (run.length > 1) add(run, hash32(road.id, side), density);
            run = [];
          } else {
            const ground = sites.ground(x, y, point.h);
            const h = Math.max(ground, Number.isFinite(point.h) ? point.h : ground);
            run.push({ x, y, h: h + .055 });
          }
        }
        if (run.length > 1) add(run, hash32(road.id, side), density);
      }
    }
  }
  // Use short paths within the polygon, away from road lanes and courtyard holes.
  for (const area of walkableAreas) {
    const ring = area.rings[0];
    let minX = tile.size, minY = tile.size, maxX = 0, maxY = 0;
    for (let i = 0; i < ring.length; i += 2) {
      minX = Math.min(minX, ring[i]); maxX = Math.max(maxX, ring[i]);
      minY = Math.min(minY, ring[i + 1]); maxY = Math.max(maxY, ring[i + 1]);
    }
    for (let y = Math.max(8, Math.ceil(minY / 16) * 16); y < Math.min(tile.size - 8, maxY); y += 16) {
      for (let x = Math.max(8, Math.ceil(minX / 16) * 16); x < Math.min(tile.size - 8, maxX); x += 16) {
        if (!insidePolygon(area.rings, x, y) || demand(x, y, 26) < 3 || sites.roadAt(x, y, 7)) continue;
        const angle = (hash32(area.id, x, y) % 512) * Math.PI / 256;
        const points = [];
        for (let d = -7; d <= 7; d++) {
          const px = x + d * Math.cos(angle), py = y + d * Math.sin(angle);
          if (!insidePolygon(area.rings, px, py) || sites.buildingAt(px, py)) break;
          points.push({ x: px, y: py, h: sites.ground(px, py, area.z ?? 0) + .055 });
        }
        if (points.length === 15) add(points, area.id, .135);
      }
    }
  }
  return lanes;
}

export function walkShoppingLane(lane, time, index, slots, at) {
  const seed = hash32(lane.seed, index);
  const speed = 1.04 + (seed % 47) / 100;
  const phase = ((index + .5) / slots * lane.length + time * speed + seed % 7) % (2 * lane.length);
  const reverse = phase > lane.length;
  const distance = reverse ? 2 * lane.length - phase : phase;
  const trace = lane.trace;
  let end = 7;
  while (end < trace.length - 1 && trace[end] < distance) end += 4;
  const start = end - 7;
  const fraction = Math.max(0, Math.min(1, (distance - trace[start + 3]) / (trace[end] - trace[start + 3])));
  const dx = trace[start + 4] - trace[start], dy = trace[start + 5] - trace[start + 1];
  at.x = trace[start] + dx * fraction;
  at.y = trace[start + 1] + dy * fraction;
  at.h = trace[start + 2] + (trace[start + 6] - trace[start + 2]) * fraction;
  at.yaw = Math.atan2(-dx, dy) + (reverse ? Math.PI : 0);
  at.speed = speed;
  at.seed = seed;
  return at;
}
