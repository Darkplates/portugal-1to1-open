import { LC, ROAD, SURF } from '../../shared/enums.js';
import { SIDEWALK_WIDTH } from '../ground/roads.js';
import { COVER, ROAD_STRIDE, SOURCE } from './build.js';
import { BELL_RANGE } from './schedule.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const squared = (x, y) => x * x + y * y;
const finite = Number.isFinite;
const EPS = 1e-7;

function bounds(ring, ox, oy) {
  if (!ring || ring.length < 6 || ring.length % 2) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    x0 = Math.min(x0, ring[i]); y0 = Math.min(y0, ring[i + 1]);
    x1 = Math.max(x1, ring[i]); y1 = Math.max(y1, ring[i + 1]);
  }
  if (!finite(x0 + y0 + x1 + y1) || x0 === x1 || y0 === y1) return null;
  return { x0: x0 + ox, y0: y0 + oy, x1: x1 + ox, y1: y1 + oy };
}

function rectDistance(e, n, rect) {
  return squared(e - clamp(e, rect.x0, rect.x1), n - clamp(n, rect.y0, rect.y1));
}

function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ay = ring[j + 1], by = ring[i + 1];
    if ((ay > y) !== (by > y) && x < ring[j] + (ring[i] - ring[j]) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

function inPolygon(ring, holes, x, y) {
  return inRing(ring, x, y) && !holes.some(hole => inRing(hole, x, y));
}

function rayBox(a, b, rect) {
  return !(Math.max(a.e, b.e) < rect.x0 || Math.min(a.e, b.e) > rect.x1
    || Math.max(a.n, b.n) < rect.y0 || Math.min(a.n, b.n) > rect.y1);
}

function marineCover(cover, ocean) {
  // W11 FIELD pages interleave marine occupancy, distance, slope, and beach.
  if (ocean?.kind !== 3 || !ocean.marine || ocean.cells?.length !== 4 * ocean.n ** 2) return cover;
  const n = cover?.n ?? Math.min(32, ocean.n);
  const cells = cover?.cells.slice() ?? new Uint8Array(n ** 2);
  const occupancy = new Uint8Array(n ** 2);
  for (let y = 0; y < ocean.n; y++) {
    const row = Math.floor(y * n / ocean.n) * n;
    for (let x = 0; x < ocean.n; x++) {
      occupancy[row + Math.floor(x * n / ocean.n)] |= ocean.cells[(y * ocean.n + x) * 4] === 255 ? 1 : 2;
    }
  }
  for (let i = 0; i < occupancy.length; i++) {
    if (occupancy[i] === 1) cells[i] = COVER.SEA;
    else if (occupancy[i] === 3) cells[i] |= COVER.SEA;
    else if (!cover && occupancy[i] === 2) cells[i] = COVER.DRY;
  }
  return { n, cells };
}

export function rayHitsBuilding(a, b, collider) {
  const { ring, holes = [], baseZ, topZ } = collider;
  const ox = collider.originX ?? 0, oy = collider.originY ?? 0;
  const dx = b.e - a.e, dy = b.n - a.n, dz = b.h - a.h;
  if (!finite(dx + dy + dz + baseZ + topZ) || topZ <= baseZ || !ring?.length) return false;
  const span = Math.hypot(dx, dy, dz);
  if (span < 0.6) return false;
  const x = a.e - ox, y = a.n - oy;
  let lo = 0.24 / span, hi = 1 - lo;
  if (Math.abs(dz) < EPS) {
    if (a.h <= baseZ || a.h >= topZ) return false;
  } else {
    const t0 = (baseZ - a.h) / dz, t1 = (topZ - a.h) / dz;
    lo = Math.max(lo, Math.min(t0, t1));
    hi = Math.min(hi, Math.max(t0, t1));
    if (hi <= lo) return false;
  }
  const times = [lo, hi];
  for (const boundary of [ring, ...holes]) {
    for (let i = 0, j = boundary.length - 2; i < boundary.length; j = i, i += 2) {
      const rx = boundary[i] - boundary[j], ry = boundary[i + 1] - boundary[j + 1];
      const cross = dx * ry - dy * rx;
      if (Math.abs(cross) < EPS) continue;
      const sx = boundary[j] - x, sy = boundary[j + 1] - y;
      const t = (sx * ry - sy * rx) / cross, u = (sx * dy - sy * dx) / cross;
      if (t > lo && t < hi && u >= 0 && u <= 1) times.push(t);
    }
  }
  times.sort((a, b) => a - b);
  for (let i = 1; i < times.length; i++) {
    if (times[i] - times[i - 1] <= EPS) continue;
    const t = (times[i] + times[i - 1]) / 2;
    if (inPolygon(ring, holes, x + t * dx, y + t * dy)) return true;
  }
  return false;
}

function getTile(payload, data) {
  const { zone, level, originX, originY, size } = payload;
  if (![originX, originY, size].every(finite) || size <= 0) return null;
  const box = { x0: originX, y0: originY, x1: originX + size, y1: originY + size };
  const collisionBox = { ...box };
  const colliders = [];
  for (const collider of payload.colliders ?? []) {
    const box = bounds(collider.ring, originX, originY);
    if (!box || !finite(collider.baseZ) || !finite(collider.topZ)) continue;
    colliders.push({ ...collider, ...box, originX, originY });
    collisionBox.x0 = Math.min(collisionBox.x0, box.x0);
    collisionBox.y0 = Math.min(collisionBox.y0, box.y0);
    collisionBox.x1 = Math.max(collisionBox.x1, box.x1);
    collisionBox.y1 = Math.max(collisionBox.y1, box.y1);
  }
  const areas = [];
  for (const area of data?.areas ?? []) {
    const [ring, ...holes] = area.rings;
    const rect = bounds(ring, originX, originY);
    if (rect) areas.push({ ...rect, ring, holes, surface: area.surface, plaza: area.plaza });
  }
  const ocean = payload.plugins?.ocean;
  return {
    ...box, collisionBox, colliders, areas, level, zone, size, sea: payload.sea || ocean?.kind === 2, landcover: payload.landcover,
    cover: marineCover(data?.cover, ocean), traffic: data?.traffic, segments: data?.segments,
    sources: data?.sources?.map(({ x, y, z, kind, seed }) => ({ e: x + originX, n: y + originY, h: z, kind, seed })),
  };
}

function nearer(previous, e, n, h, distance2, extra) {
  return previous && previous.distance2 <= distance2 ? previous : { e, n, h, distance2, ...extra };
}

function probeCover(tile, e, n, result) {
  const { cover } = tile;
  if (tile.sea) {
    result.sea = nearer(result.sea, clamp(e, tile.x0, tile.x1), clamp(n, tile.y0, tile.y1), 0,
      rectDistance(e, n, tile));
    return;
  }
  if (!cover) return;
  const { n: count, cells } = cover;
  const step = tile.size / count;
  const x = (e - tile.x0) / step, y = (n - tile.y0) / step;
  const radius = 420 / step;
  const col0 = Math.max(0, Math.floor(x - radius)), col1 = Math.min(count - 1, Math.floor(x + radius));
  const row0 = Math.max(0, Math.floor(y - radius)), row1 = Math.min(count - 1, Math.floor(y + radius));
  for (let row = row0; row <= row1; row++) {
    for (let col = col0; col <= col1; col++) {
      const mask = cells[row * count + col];
      const px = clamp(x, col, col + 1), py = clamp(y, row, row + 1);
      const distance2 = squared((px - x) * step, (py - y) * step);
      const east = tile.x0 + px * step, north = tile.y0 + py * step;
      if (mask & COVER.SEA) result.sea = nearer(result.sea, east, north, 0, distance2);
      if (mask & COVER.FRESH) result.fresh = nearer(result.fresh, east, north, 0, distance2);
      if (mask & COVER.DRY) result.dry = nearer(result.dry, east, north, 0, distance2);
      if (distance2 > 230 ** 2) continue;
      if (mask & COVER.GRAZING) result.grazing = nearer(result.grazing, east, north, 0, distance2);
      if (mask & COVER.PINE) result.pine = nearer(result.pine, east, north, 0, distance2);
      if (mask & COVER.EUCALYPTUS) result.eucalyptus = nearer(result.eucalyptus, east, north, 0, distance2);
      if (mask & COVER.WETLAND) result.wetland = nearer(result.wetland, east, north, 0, distance2);
      if (mask & COVER.RICE) result.rice = nearer(result.rice, east, north, 0, distance2);
    }
  }
}

function probeSegments(tile, player, result, trackOnly = false) {
  const segments = tile.segments;
  if (!segments) return;
  const x = player.e - tile.x0, y = player.n - tile.y0;
  for (let i = 0; i < segments.length; i += ROAD_STRIDE) {
    const cls = segments[i + 7];
    if (trackOnly && cls !== ROAD.TRAM) continue;
    const x0 = segments[i], y0 = segments[i + 1], dx = segments[i + 2] - x0, dy = segments[i + 3] - y0;
    const t = clamp(((x - x0) * dx + (y - y0) * dy) / squared(dx, dy), 0, 1);
    const px = x0 + dx * t, py = y0 + dy * t, d2 = squared(px - x, py - y);
    const h = segments[i + 4];
    const e = px + tile.x0, n = py + tile.y0;
    if (cls >= ROAD.RIVER && cls <= ROAD.DRAIN) {
      if (d2 < 180 ** 2) result.fresh = nearer(result.fresh, e, n, h, d2);
      if (d2 < 90 ** 2 && segments[i + 8] === 1) result.levada = nearer(result.levada, e, n, h + 0.3, d2);
      continue;
    }
    if (cls === ROAD.TRAM && d2 < 150 ** 2) {
      result.tram = nearer(result.tram, e, n, h + 1.5, d2, { curvature: segments[i + 8], dx, dy });
    }
    const width = segments[i + 5], sidewalkFlags = segments[i + 9];
    if (!trackOnly && d2 <= (width / 2 + (sidewalkFlags ? SIDEWALK_WIDTH : 0.45)) ** 2 && Math.abs(h - player.h) < 3) {
      const distance = Math.sqrt(d2);
      const side = dx * (y - py) - dy * (x - px) >= 0 ? 1 : 2;
      const sidewalk = Boolean(sidewalkFlags & side) && distance > width / 2;
      if (!sidewalk && distance > width / 2 + 0.45) continue;
      const score = distance / width + Math.abs(h - player.h) * 0.7;
      if (score < result.roadScore) {
        result.roadScore = score;
        result.roadSurface = sidewalk ? SURF.CALCADA : segments[i + 6];
      }
    }
  }
}

const coverSurface = (cover) => {
  if ([LC.PLAZA, LC.BUILTUP, LC.RESIDENTIAL, LC.CEMETERY].includes(cover)) return SURF.CALCADA;
  if ([LC.SAND, LC.SEA, LC.WATER].includes(cover)) return SURF.SAND;
  if ([LC.ROAD_SURFACE, LC.AIRPORT, LC.INDUSTRIAL].includes(cover)) return SURF.ASPHALT;
  if ([LC.ROCK, LC.RAILWAY, LC.QUARRY].includes(cover)) return SURF.GRAVEL;
  if ([LC.FARMLAND, LC.SALT_PAN].includes(cover)) return SURF.DIRT;
  return SURF.GRASS;
};

export class AudioTiles {
  #tiles = new Map();
  get size() { return this.#tiles.size; }
  add(key, payload) {
    if (!payload) return;
    const data = payload.plugins?.audio;
    if (!data && !payload.sea && payload.level !== 0) return;
    const tile = getTile(payload, data);
    if (tile) this.#tiles.set(key, tile);
  }
  remove(key) { this.#tiles.delete(key); }
  clear() { this.#tiles.clear(); }

  probe(player) {
    const { e, n, zone } = player;
    const result = { churches: [], traffic: 0, roadScore: Infinity, cover: LC.DEFAULT, plaza: false };
    let tx = 0, ty = 0, areaSurface;
    for (const tile of this.#tiles.values()) {
      if (tile.zone !== zone) continue;
      const dist = rectDistance(e, n, tile);
      if (dist > BELL_RANGE ** 2) continue;
      if (dist <= 420 ** 2) probeCover(tile, e, n, result);
      if (dist <= 180 ** 2) probeSegments(tile, player, result);
      const localX = e - tile.x0, localY = n - tile.y0;
      if (tile.landcover && localX >= 0 && localY >= 0 && localX < tile.size && localY < tile.size) {
        const { n: length, cls } = tile.landcover;
        result.cover = cls[Math.floor(localY * length / tile.size) * length + Math.floor(localX * length / tile.size)];
      }
      if (dist === 0) {
        for (const area of tile.areas) {
          if (rectDistance(e, n, area) || !inPolygon(area.ring, area.holes, localX, localY)) continue;
          if (areaSurface === undefined || area.surface === SURF.WOOD || areaSurface === SURF.GRASS) areaSurface = area.surface;
          result.plaza ||= area.plaza;
        }
      }
      if (tile.traffic && dist < 550 ** 2) {
        for (let i = 0; i < 64; i++) {
          if (!tile.traffic[i]) continue;
          const x = tile.x0 + (i % 8 + 0.5) * tile.size / 8;
          const y = tile.y0 + ((i >> 3) + 0.5) * tile.size / 8;
          const d2 = squared(x - e, y - n);
          if (d2 > 550 ** 2) continue;
          const weight = tile.traffic[i] * Math.exp(-d2 / 30_000);
          result.traffic += weight;
          tx += x * weight;
          ty += y * weight;
        }
      }
      for (const source of tile.sources ?? []) {
        const d2 = squared(source.e - e, source.n - n);
        const { h, kind, seed } = source;
        switch (kind) {
          case SOURCE.CHURCH:
          case SOURCE.CHAPEL:
            if (d2 <= BELL_RANGE ** 2) result.churches.push({ ...source, distance2: d2, level: tile.level });
            break;
          case SOURCE.HARBOUR:
            if (d2 < 420 ** 2) result.harbour = nearer(result.harbour, source.e, source.n, h, d2, { seed });
            break;
          case SOURCE.FOOD:
            if (d2 < 75 ** 2) result.food = nearer(result.food, source.e, source.n, h, d2, { seed });
            break;
          case SOURCE.TRAM_STOP:
            if (d2 < 150 ** 2) result.stop = nearer(result.stop, source.e, source.n, h, d2, { seed });
            break;
        }
      }
    }
    const fineSources = new Set(result.churches.filter(source => source.level === 0).map(source => source.seed));
    result.churches = result.churches.filter(source => source.level === 0 || !fineSources.has(source.seed));
    result.churches.sort((a, b) => a.distance2 - b.distance2 || a.seed - b.seed);
    if (result.traffic) result.trafficSource = { e: tx / result.traffic, n: ty / result.traffic, h: player.h + 1 };
    result.surface = areaSurface === SURF.WOOD ? areaSurface : result.roadSurface ?? areaSurface ?? coverSurface(result.cover);
    return result;
  }

  occluded(zone, a, b) {
    for (const tile of this.#tiles.values()) {
      if (tile.zone !== zone || !tile.colliders.length || !rayBox(a, b, tile.collisionBox)) continue;
      for (const collider of tile.colliders) {
        if (rayBox(a, b, collider) && rayHitsBuilding(a, b, collider)) return true;
      }
    }
    return false;
  }

  trackAt(zone, position) {
    const result = {};
    for (const tile of this.#tiles.values()) {
      if (tile.zone === zone && rectDistance(position.e, position.n, tile) <= 24 ** 2) {
        probeSegments(tile, position, result, true);
      }
    }
    return result.tram?.distance2 <= 24 ** 2 ? result.tram : undefined;
  }

  room(zone, listener, plaza) {
    if (plaza) return 'plaza';
    let hits = 0;
    for (const [e, n] of [[16, 0], [8, 14], [-8, 14], [-16, 0], [-8, -14], [8, -14]]) {
      if (this.occluded(zone, listener, { e: listener.e + e, n: listener.n + n, h: listener.h })) hits++;
      if (hits >= 2) return 'alley';
    }
    return hits ? 'plaza' : 'country';
  }
}

export function terrainShadows(sampleGround, a, b) {
  const distance = Math.hypot(a.e - b.e, a.n - b.n);
  if (distance < 90) return false;
  const samples = Math.min(20, Math.ceil(distance / 50));
  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    const ground = sampleGround(a.e + (b.e - a.e) * t, a.n + (b.n - a.n) * t);
    if (finite(ground) && ground > a.h + (b.h - a.h) * t + 3) return true;
  }
  return false;
}
