import { ARCH, BF, LC, TILE_SIZE } from '../../shared/enums.js';
import { tileKey } from './lod.js';

const CELL = 32;
const EPSILON = 1e-5;

function ringBounds(ring) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    const x = ring[i], y = ring[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return maxX > minX && maxY > minY ? { minX, minY, maxX, maxY } : null;
}

function validBounds(ring) {
  if (!ring || ring.length < 6 || ring.length % 2 !== 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, area = 0;
  let px = ring[ring.length - 2], py = ring[ring.length - 1];
  for (let i = 0; i < ring.length; i += 2) {
    const x = ring[i], y = ring[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    area += px * y - x * py;
    px = x;
    py = y;
  }
  return maxX > minX && maxY > minY && Math.abs(area) > EPSILON ? { minX, minY, maxX, maxY } : null;
}

function flattenContour(points) {
  const coordinates = new Float32Array(points.length * 2);
  for (let i = 0; i < points.length; i++) {
    coordinates[2 * i] = points[i][0];
    coordinates[2 * i + 1] = points[i][1];
  }
  return coordinates;
}

function appendArcadeColliders(colliders, collider, { fronts, groundRing, holes, baseZ, topZ }) {
  const { ceiling } = fronts[0];
  if (!(ceiling > baseZ && ceiling < topZ)) return false;
  const courts = holes.length ? holes.map(flattenContour) : collider.holes;
  // The cut stays inside the original footprint, so its bounds are also a valid broad phase.
  const lower = { ring: flattenContour(groundRing), holes: courts, bounds: collider.bounds, baseZ, topZ: ceiling };
  if (collider.synthetic) lower.synthetic = true;
  colliders.push(lower);
  collider.holes = courts;
  collider.baseZ = ceiling;
  collider.topZ = topZ;
  collider.vehicleBaseZ = baseZ;
  colliders.push(collider);
  for (const { a, ux, uy, reveal, piers } of fronts) {
    const dx = -uy * reveal, dy = ux * reveal;
    for (const [left, right] of piers) {
      const ax = a[0] + ux * left, ay = a[1] + uy * left;
      const bx = a[0] + ux * right, by = a[1] + uy * right;
      const pier = Float32Array.of(ax, ay, bx, by, bx + dx, by + dy, ax + dx, ay + dy);
      const bounds = {
        minX: Math.fround(Math.min(ax, bx) + Math.min(0, dx)), minY: Math.fround(Math.min(ay, by) + Math.min(0, dy)),
        maxX: Math.fround(Math.max(ax, bx) + Math.max(0, dx)), maxY: Math.fround(Math.max(ay, by) + Math.max(0, dy)),
      };
      const post = { ring: pier, holes: [], bounds, baseZ, topZ: ceiling };
      if (collider.synthetic) post.synthetic = true;
      colliders.push(post);
    }
  }
  return true;
}

export function buildingColliders(tile, { includeOutlines = false, infillPlan = [], arcadePlans } = {}) {
  if (tile.level !== 0) return [];
  const buildings = infillPlan.length ? [...tile.buildings, ...infillPlan] : tile.buildings;
  const colliders = [];
  for (const b of buildings) {
    if (b.flags & BF.UNDERGROUND || (!includeOutlines && b.flags & BF.OUTLINE_HAS_PARTS)) continue;
    const bounds = validBounds(b.ring);
    if (!bounds) continue;
    const topZ = b.groundZ + b.height;
    let baseZ = b.minHeight > 0 ? b.groundZ + b.minHeight : b.baseZ - 0.5;
    if (b.archetype === ARCH.ROOF_ONLY) {
      baseZ = Math.max(b.groundZ + (b.minHeight || 0), topZ - (b.roofHeight || 0) - 0.22);
    }
    if (!Number.isFinite(baseZ) || !Number.isFinite(topZ) || topZ <= baseZ) continue;
    const collider = { ring: b.ring, holes: b.holes?.length ? b.holes.filter(validBounds) : [], bounds, baseZ, topZ };
    if (b.userData?.synthetic) collider.synthetic = true;
    if (b.flags & BF.OUTLINE_HAS_PARTS) collider.outline = true;
    const arcade = arcadePlans?.get(b.ring);
    if (!arcade || !appendArcadeColliders(colliders, collider, arcade)) colliders.push(collider);
  }
  return colliders;
}

function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ay = ring[j + 1], by = ring[i + 1];
    if ((ay > y) !== (by > y) && x < ring[j] + (ring[i] - ring[j]) * (y - ay) / (by - ay)) {
      inside = !inside;
    }
  }
  return inside;
}

export function inPolygon(ring, holes, x, y) {
  return inRing(ring, x, y) && !holes.some(hole => inRing(hole, x, y));
}

function nearestEdge(rings, x, y) {
  let nearest = null, best = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ax = ring[j], ay = ring[j + 1], dx = ring[i] - ax, dy = ring[i + 1] - ay;
      const length2 = dx * dx + dy * dy;
      if (length2 <= EPSILON * EPSILON) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2));
      const vx = x - (ax + dx * t), vy = y - (ay + dy * t);
      const distance2 = vx * vx + vy * vy;
      if (distance2 < best) {
        nearest = { vx, vy, dx, dy, length2, distance2 };
        best = distance2;
      }
    }
  }
  return nearest;
}

export function circlePolygonPush(x, y, radius, ring, holes = []) {
  const inside = inPolygon(ring, holes, x, y);
  const edge = nearestEdge([ring, ...holes], x, y);
  if (!edge || (!inside && edge.distance2 >= radius * radius)) return null;
  const distance = Math.sqrt(edge.distance2);
  if (distance > EPSILON) {
    const factor = inside ? -(radius + distance + EPSILON) / distance : (radius - distance + EPSILON) / distance;
    return [edge.vx * factor, edge.vy * factor];
  }
  const inverse = 1 / Math.sqrt(edge.length2);
  const nx = edge.dy * inverse, ny = -edge.dx * inverse;
  const direction = inPolygon(ring, holes, x + nx * EPSILON, y + ny * EPSILON) ? -1 : 1;
  return [nx * direction * (radius + EPSILON), ny * direction * (radius + EPSILON)];
}

function cellRange(minX, minY, maxX, maxY, visit) {
  for (let x = Math.floor(minX / CELL); x <= Math.floor(maxX / CELL); x++) {
    for (let y = Math.floor(minY / CELL); y <= Math.floor(maxY / CELL); y++) visit(`${x}/${y}`);
  }
}

export class CollisionWorld {
  #terrain = new Map();
  #cells = new Map();
  #large = new Set();
  #members = new Map();

  add(tile) {
    if (tile.level !== 0) return;
    this.remove(tile);
    this.#terrain.set(tile.key, tile);
    const members = [];
    this.#members.set(tile.key, members);
    for (const collider of tile.colliders) {
      const bounds = collider.bounds ?? ringBounds(collider.ring);
      if (!bounds) continue;
      const { originX, originY } = tile;
      const minX = bounds.minX + originX, minY = bounds.minY + originY;
      const maxX = bounds.maxX + originX, maxY = bounds.maxY + originY;
      const entry = { ...collider, zone: tile.zone, originX, originY, minX, minY, maxX, maxY };
      if ((maxX - minX) / CELL > 32 || (maxY - minY) / CELL > 32) {
        this.#large.add(entry);
        members.push([null, entry]);
        continue;
      }
      cellRange(minX, minY, maxX, maxY, key => {
        if (!this.#cells.has(key)) this.#cells.set(key, new Set());
        this.#cells.get(key).add(entry);
        members.push([key, entry]);
      });
    }
  }

  remove(tile) {
    this.#terrain.delete(tile.key);
    for (const [key, entry] of this.#members.get(tile.key) ?? []) {
      if (key === null) {
        this.#large.delete(entry);
      } else {
        const cell = this.#cells.get(key);
        cell.delete(entry);
        if (!cell.size) this.#cells.delete(key);
      }
    }
    this.#members.delete(tile.key);
  }

  ground(zone, e, n) {
    const size = TILE_SIZE[0];
    const tile = this.#terrain.get(tileKey(zone, 0, Math.floor(e / size), Math.floor(n / size)));
    if (!tile) return null;
    const x = e - tile.originX, y = n - tile.originY;
    const water = tile.landcover;
    const cell = water ? water.cls[Math.floor(y * water.n / size) * water.n + Math.floor(x * water.n / size)] : LC.SEA;
    return { h: sampleTerrain(tile.terrain, size, x, y), water: cell === LC.SEA || cell === LC.WATER };
  }

  dryDisk(zone, e, n, radius) {
    if (!Number.isFinite(e) || !Number.isFinite(n) || !Number.isFinite(radius) || radius <= 0) return false;
    const size = TILE_SIZE[0];
    for (let ty = Math.floor((n - radius) / size); ty <= Math.floor((n + radius) / size); ty++) {
      for (let tx = Math.floor((e - radius) / size); tx <= Math.floor((e + radius) / size); tx++) {
        const x = e - tx * size, y = n - ty * size;
        const dx = Math.max(0, -x, x - size), dy = Math.max(0, -y, y - size);
        if (dx * dx + dy * dy >= radius * radius) continue;
        const grid = this.#terrain.get(tileKey(zone, 0, tx, ty))?.landcover;
        if (!grid) return false;
        const step = size / grid.n;
        for (let j = Math.max(0, Math.floor((y - radius) / step)); j <= Math.min(grid.n - 1, Math.floor((y + radius) / step)); j++) {
          for (let i = Math.max(0, Math.floor((x - radius) / step)); i <= Math.min(grid.n - 1, Math.floor((x + radius) / step)); i++) {
            const cell = grid.cls[j * grid.n + i];
            if (cell !== LC.SEA && cell !== LC.WATER) continue;
            const dx = Math.max(0, i * step - x, x - (i + 1) * step);
            const dy = Math.max(0, j * step - y, y - (j + 1) * step);
            if (dx * dx + dy * dy < radius * radius) return false;
          }
        }
      }
    }
    return true;
  }

  #nearby(x, y, radius) {
    const nearby = new Set(this.#large);
    cellRange(x - radius, y - radius, x + radius, y + radius, key => {
      for (const entry of this.#cells.get(key) ?? []) nearby.add(entry);
    });
    return nearby;
  }

  #contact(entry, zone, x, y, radius, feet, head, vehicle = false) {
    const baseZ = vehicle ? entry.vehicleBaseZ ?? entry.baseZ : entry.baseZ;
    if (entry.zone !== zone || feet >= entry.topZ || head <= baseZ || x + radius < entry.minX ||
        x - radius > entry.maxX || y + radius < entry.minY || y - radius > entry.maxY) return null;
    return circlePolygonPush(x - entry.originX, y - entry.originY, radius, entry.ring, entry.holes);
  }

  overlaps(zone, e, n, radius, feet = -Infinity, head = Infinity, ignoreOutlines = false) {
    if (![e, n, radius].every(Number.isFinite) || radius <= 0) return false;
    for (const entry of this.#nearby(e, n, radius)) {
      if (ignoreOutlines && entry.outline) continue;
      if (this.#contact(entry, zone, e, n, radius, feet, head)) return true;
    }
    return false;
  }

  underArcade(zone, e, n, head) {
    for (const entry of this.#nearby(e, n, 0)) {
      if (entry.zone === zone && entry.vehicleBaseZ !== undefined && head <= entry.baseZ &&
          e >= entry.minX && e <= entry.maxX && n >= entry.minY && n <= entry.maxY &&
          inPolygon(entry.ring, entry.holes, e - entry.originX, n - entry.originY)) return true;
    }
    return false;
  }

  clearFlightHeight(zone, e, n, height, radius = 0.1) {
    const volumes = [...this.#nearby(e, n, radius)].filter(entry =>
      this.#contact(entry, zone, e, n, radius, -Infinity, Infinity));
    volumes.sort((a, b) => a.baseZ - b.baseZ);
    for (const { baseZ, topZ } of volumes) {
      if (baseZ > height + radius) break;
      if (topZ >= height - radius) height = topZ + 0.5;
    }
    return height;
  }

  collide(zone, e, n, radius, feet = -Infinity, head = Infinity, vehicle = false) {
    let x = e, y = n;
    if (!Number.isFinite(e) || !Number.isFinite(n) || !Number.isFinite(radius) || radius <= 0) {
      return { e, n, hit: false };
    }
    let hit = false;
    for (let i = 0; i < 8; i++) {
      let push = null;
      for (const entry of this.#nearby(x, y, radius)) {
        const candidate = this.#contact(entry, zone, x, y, radius, feet, head, vehicle);
        if (candidate && (!push || Math.hypot(...candidate) > Math.hypot(...push))) push = candidate;
      }
      if (!push) break;
      hit = true;
      x += push[0];
      y += push[1];
    }
    return { e: x, n: y, hit };
  }
}

export function sampleTerrain(grid, size, x, y) {
  if (!grid || grid.n < 2) return 0;
  const { n, heights } = grid;
  const sx = Math.max(0, Math.min(n - 1, x * (n - 1) / size));
  const sy = Math.max(0, Math.min(n - 1, y * (n - 1) / size));
  const i = Math.min(n - 2, Math.floor(sx)), j = Math.min(n - 2, Math.floor(sy));
  const tx = sx - i, ty = sy - j, index = j * n + i;
  const se = heights[index + 1], nw = heights[index + n];
  const result = tx + ty <= 1
    ? heights[index] * (1 - tx - ty) + se * tx + nw * ty
    : heights[index + n + 1] * (tx + ty - 1) + se * (1 - ty) + nw * (1 - tx);
  return Number.isFinite(result) ? result : 0;
}
