import { RF, ROAD } from '../../shared/enums.js';
import { hash32, mulberry32 } from '../../shared/hash.js';
import { linearRGB } from './catalog.js';
import { carBody, carPaint } from './vehicle-fleet.js';

const MAX_CARS = 800;
const JUNCTION_CLEARANCE = 11;
const GRID_STEP = 16;
const END_CLEARANCE = 9;
const EDGE_CLEARANCE = 2.8;

function canPark(road) {
  return (road.cls === ROAD.RESIDENTIAL || road.cls === ROAD.SERVICE || road.cls === ROAD.LIVING_STREET)
    && !(road.flags & (RF.BRIDGE | RF.TUNNEL | RF.TRAM_TRACKS | RF.AREA_EDGE));
}

function isTrafficRoute(cls) {
  return (cls >= ROAD.MOTORWAY && cls <= ROAD.SERVICE)
    || cls === ROAD.TRACK || cls === ROAD.LINK || (cls >= ROAD.RAIL && cls <= ROAD.FUNICULAR);
}

function collectSegments(road, size) {
  const { pts, z } = road;
  if (!pts || pts.length < 4 || pts.length % 2 !== 0) return [];
  const segments = [];
  let distance = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const x = pts[i];
    const y = pts[i + 1];
    const x2 = pts[i + 2];
    const y2 = pts[i + 3];
    if (!(x >= 0 && x <= size && y >= 0 && y <= size
      && x2 >= 0 && x2 <= size && y2 >= 0 && y2 <= size)) continue;
    const dx = x2 - x;
    const dy = y2 - y;
    const length = Math.hypot(dx, dy);
    if (length < 0.001) continue;
    const startZ = z?.[i / 2];
    const endZ = z?.[i / 2 + 1];
    segments.push({ x, y, x2, y2, dx: dx / length, dy: dy / length, length,
      start: distance, z: startZ, dz: endZ - startZ, road });
    distance += length;
  }
  return segments;
}

function indexRoads(roads, size) {
  const stride = Math.max(1, Math.ceil(size / GRID_STEP));
  const grid = new Array(stride * stride);
  const parking = [];
  for (const road of roads) {
    if (!isTrafficRoute(road.cls) || road.flags & RF.AREA_EDGE) continue;
    const segments = collectSegments(road, size);
    if (segments.length === 0) continue;
    if (canPark(road)) parking.push(segments);
    for (const seg of segments) {
      const minI = Math.floor(Math.min(seg.x, seg.x2) / GRID_STEP);
      const minJ = Math.floor(Math.min(seg.y, seg.y2) / GRID_STEP);
      const maxI = Math.min(stride - 1, Math.floor(Math.max(seg.x, seg.x2) / GRID_STEP));
      const maxJ = Math.min(stride - 1, Math.floor(Math.max(seg.y, seg.y2) / GRID_STEP));
      for (let j = Math.min(stride - 1, minJ); j <= maxJ; j++) {
        for (let i = Math.min(stride - 1, minI); i <= maxI; i++) {
          const index = j * stride + i;
          (grid[index] ??= []).push(seg);
        }
      }
    }
  }
  return { grid, stride, parking };
}

function nearJunction({ grid, stride }, seg, x, y, z) {
  const minI = Math.max(0, Math.floor((x - JUNCTION_CLEARANCE) / GRID_STEP));
  const minJ = Math.max(0, Math.floor((y - JUNCTION_CLEARANCE) / GRID_STEP));
  const maxI = Math.min(stride - 1, Math.floor((x + JUNCTION_CLEARANCE) / GRID_STEP));
  const maxJ = Math.min(stride - 1, Math.floor((y + JUNCTION_CLEARANCE) / GRID_STEP));

  for (let j = minJ; j <= maxJ; j++) {
    for (let i = minI; i <= maxI; i++) {
      const bucket = grid[j * stride + i];
      if (!bucket) continue;
      for (const other of bucket) {
        if (other.road === seg.road || (seg.road.id != null && other.road.id === seg.road.id)
            || (other.road.layer ?? 0) !== (seg.road.layer ?? 0)) continue;
        const parallel = Math.abs(other.dx * seg.dx + other.dy * seg.dy) > 0.94;
        const east = x - other.x;
        const north = y - other.y;
        let along = Math.max(0, Math.min(other.length, east * other.dx + north * other.dy));
        const dx = east - along * other.dx;
        const dy = north - along * other.dy;
        if (parallel && dx * dx + dy * dy >= 4) {
          // A shallow-angle merge can pass close without sharing a centreline.
          const cross = seg.dx * other.dy - seg.dy * other.dx;
          if (Math.abs(cross) < 0.001) continue;
          const distance = (north * other.dx - east * other.dy) / cross;
          const intersection = (north * seg.dx - east * seg.dy) / cross;
          if (Math.abs(distance) >= JUNCTION_CLEARANCE || intersection < -1
              || intersection > other.length + 1) continue;
          along = Math.max(0, Math.min(other.length, intersection));
        } else if (dx * dx + dy * dy >= JUNCTION_CLEARANCE ** 2) {
          continue;
        }
        const otherZ = other.z + other.dz * (along / other.length);
        if (!Number.isFinite(otherZ) || Math.abs(z - otherZ) < 3) return true;
      }
    }
  }
  return false;
}

function isSharpTurn(segments, index, inside, seg) {
  const adjacent = inside < 2.7 ? segments[index - 1]
    : seg.length - inside < 2.7 ? segments[index + 1] : undefined;
  return adjacent && adjacent.dx * seg.dx + adjacent.dy * seg.dy < 0.84;
}

export function addParkedCars(tile, size, add) {
  const roads = tile.roads ?? [];
  if (!roads.some(canPark)) return;
  const index = indexRoads(roads, size);
  let count = 0;
  for (const segments of index.parking) {
    const first = segments[0];
    const last = segments[segments.length - 1];
    const { road } = first;
    const end = last.start + last.length - END_CLEARANCE;
    if (end <= END_CLEARANCE) continue;
    const defaultWidth = road.cls === ROAD.SERVICE ? 5 : 6.6;
    const width = Number.isFinite(road.width) && road.width > 0 ? road.width : defaultWidth;
    if (width < 4.5) continue;
    const sideOffset = Math.min(7, width / 2 - 1.03);
    const seed = hash32(road.id, tile.zone, tile.x, tile.y, Math.round(first.x * 100),
      Math.round(first.y * 100));

    for (const side of [-1, 1]) {
      if (width < 6.2 && side !== (seed & 1 ? -1 : 1)) continue;
      const random = mulberry32(hash32(seed, side));
      let segment = 0;
      let distance = END_CLEARANCE + random() * 12;
      while (distance < end) {
        while (distance > segments[segment].start + segments[segment].length) segment++;
        const seg = segments[segment];
        const inside = distance - seg.start;
        distance += 5.65 + random() * 4.4 + (random() < 0.30 ? 6 + random() * 10 : 0);

        const x = seg.x + inside * seg.dx;
        const y = seg.y + inside * seg.dy;
        const z = seg.z + seg.dz * (inside / seg.length);
        const carX = x - side * seg.dy * sideOffset;
        const carY = y + side * seg.dx * sideOffset;
        if (!Number.isFinite(z) || isSharpTurn(segments, segment, inside, seg)
          || carX < EDGE_CLEARANCE || carY < EDGE_CLEARANCE
          || carX > size - EDGE_CLEARANCE || carY > size - EDGE_CLEARANCE
          || nearJunction(index, seg, x, y, z)) continue;

        const carSeed = Math.floor(random() * 0x100000000);
        const model = carBody(carSeed);
        // Consume the same paint draw so the curb placement sequence stays stable.
        random();
        const color = linearRGB(carPaint(carSeed, model));
        const scale = 0.95 + random() * 0.10;
        const yaw = Math.atan2(-seg.dx, seg.dy) + (side === 1 ? Math.PI : 0);
        const slope = Math.max(-0.4, Math.min(0.4, seg.dz / seg.length));
        const pitch = Math.atan(side === 1 ? -slope : slope);
        if (add(model, carX, carY, z + 0.055, yaw, scale, color, pitch) && ++count === MAX_CARS) {
          return;
        }
      }
    }
  }
}
