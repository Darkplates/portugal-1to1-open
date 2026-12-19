import { ARCH, AREA, BF, LC, PT, RF, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { unproject } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { cleanRing } from '../buildings/polygon.js';
import { pitchedRoof } from '../buildings/roofs.js';
import { inPolygon, sampleTerrain } from '../engine/collision.js';
import { roadKind, roadWidth } from '../ground/styles.js';

// Reserved integration values. Existing PTT1 tiles do not contain these kinds.
export const WAYSIDE_SHRINE = PT.WAYSIDE_SHRINE ?? 30;
export const STORK_SUPPORT = PT.STORK_SUPPORT ?? 31;
export const isHeritagePoint = kind => kind === PT.CROSS || kind === PT.FOUNTAIN || kind === WAYSIDE_SHRINE;

const GRANITE = new Set([STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN, STYLE.MINHO_GRANITE,
  STYLE.TRAS_OS_MONTES, STYLE.BEIRA_SCHIST, STYLE.BEIRA_GRANITE, STYLE.COIMBRA,
  STYLE.CENTRO_LITORAL, STYLE.AVEIRO_NOUVEAU]);
const SOUTH = new Set([STYLE.ALENTEJO_WHITE, STYLE.EVORA_HISTORIC, STYLE.ALGARVE, STYLE.OESTE_RIBATEJO]);
const RURAL = new Set([STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES, STYLE.BEIRA_SCHIST, STYLE.BEIRA_GRANITE,
  STYLE.CENTRO_LITORAL, STYLE.OESTE_RIBATEJO, STYLE.ALENTEJO_WHITE, STYLE.ALGARVE, STYLE.MADEIRA, STYLE.AZORES]);

const CROSS = { halfWidth: 1.07, halfDepth: 1.07, forward: 0, skirt: .18 };
const SHRINE = { halfWidth: .45, halfDepth: .35, forward: .02, skirt: .15 };
const WALL = { halfWidth: 1.52, halfDepth: .54, forward: .48, skirt: .20 };
const BASIN = { halfWidth: 1.96, halfDepth: 1.96, forward: 0, skirt: .08, round: true };
const NEST = { halfWidth: .77, halfDepth: .77, forward: 0, round: true };

function bounds(ring) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    const x = ring[i], y = ring[i + 1];
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return maxX > minX && maxY > minY && Number.isFinite(minX + minY + maxX + maxY)
    ? { minX, minY, maxX, maxY } : undefined;
}

function rect(x, y, yaw, scale, shape) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: x - s * shape.forward * scale, y: y + c * shape.forward * scale, c, s,
    w: shape.halfWidth * scale, d: shape.halfDepth * scale,
    radius: (shape.round ? shape.halfWidth : Math.hypot(shape.halfWidth, shape.halfDepth)) * scale,
    round: shape.round };
}

function nearBounds(box, x, y, maxDistance) {
  return x >= box.minX - maxDistance && x <= box.maxX + maxDistance &&
    y >= box.minY - maxDistance && y <= box.maxY + maxDistance;
}

function segmentDistanceSquared(x, y, dx, dy) {
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, (x * dx + y * dy) / length)) : 0;
  return (x - dx * t) ** 2 + (y - dy * t) ** 2;
}

function segmentHitsFootprint(box, ax, ay, bx, by, margin = 0) {
  const x = ax - box.x, y = ay - box.y, dx = bx - ax, dy = by - ay;
  if (box.round) return segmentDistanceSquared(-x, -y, dx, dy) <= (box.radius + margin) ** 2;
  const a = x * box.c + y * box.s, b = y * box.c - x * box.s;
  const u = dx * box.c + dy * box.s, v = dy * box.c - dx * box.s;
  const { w, d } = box;
  if ((u !== 0 || Math.abs(a) <= w) && (v !== 0 || Math.abs(b) <= d)) {
    const s = u === 0 ? -Infinity : (-w - a) / u, t = u === 0 ? Infinity : (w - a) / u;
    const p = v === 0 ? -Infinity : (-d - b) / v, q = v === 0 ? Infinity : (d - b) / v;
    if (Math.max(0, Math.min(s, t), Math.min(p, q)) <= Math.min(1, Math.max(s, t), Math.max(p, q))) return true;
  }
  if (!margin) return false;
  const reach = margin * margin;
  const endDistance = (e, n) => Math.max(0, Math.abs(e) - w) ** 2 + Math.max(0, Math.abs(n) - d) ** 2;
  return endDistance(a, b) <= reach || endDistance(a + u, b + v) <= reach ||
    segmentDistanceSquared(-w - a, -d - b, u, v) <= reach ||
    segmentDistanceSquared(w - a, -d - b, u, v) <= reach ||
    segmentDistanceSquared(-w - a, d - b, u, v) <= reach ||
    segmentDistanceSquared(w - a, d - b, u, v) <= reach;
}

function hitsBuilding(box, buildings) {
  for (const { ring, holes, box: extent } of buildings) {
    if (!nearBounds(extent, box.x, box.y, box.radius)) continue;
    if (inPolygon(ring, holes, box.x, box.y)) return true;
    for (const outline of [ring, ...holes]) {
      for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
        if (segmentHitsFootprint(box, outline[j], outline[j + 1], outline[i], outline[i + 1])) return true;
      }
    }
  }
  return false;
}

function wallMounts(buildings, x, y) {
  const mounts = [];
  for (const { ring, holes, box } of buildings) {
    if (!nearBounds(box, x, y, 2)) continue;
    for (const outline of [ring, ...holes]) {
      for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
        const ax = outline[j], ay = outline[j + 1], dx = outline[i] - ax, dy = outline[i + 1] - ay;
        const length = Math.hypot(dx, dy);
        if (length < .6) continue;
        const t = ((x - ax) * dx + (y - ay) * dy) / length;
        if (t < 0 || t > length) continue;
        const east = dy / length, north = -dx / length;
        const distance = (x - ax) * east + (y - ay) * north;
        if (Math.abs(distance) > 2) continue;
        mounts.push({ x: ax + dx * t / length + east * .09, y: ay + dy * t / length + north * .09,
          yaw: Math.atan2(-east, north), distance: Math.abs(distance) });
      }
    }
  }
  return mounts.sort((a, b) => a.distance - b.distance || a.x - b.x || a.y - b.y || a.yaw - b.yaw);
}

function squareAt(tile, x, y, cover) {
  return cover === LC.PLAZA || (tile.areas ?? []).some(({ cls, rings }) =>
    cls === AREA.PLAZA && rings.length && inPolygon(rings[0], rings.slice(1), x, y));
}

export function heritagePlacement(tile, size, originX, originY, styleAt) {
  let buildings, roads;
  const inTile = (x, y) => x >= 0 && y >= 0 && x < size && y < size;
  const style = (x, y) => styleAt(tile.zone, originX + x, originY + y);
  function footprints() {
    return buildings ??= (tile.buildings ?? []).flatMap(building => {
      if (!building.ring || building.flags & BF.UNDERGROUND || building.minHeight > 2.8) return [];
      const box = bounds(building.ring);
      return box ? [{ ring: building.ring, holes: building.holes ?? [], box }] : [];
    });
  }
  function hitsRoad(box) {
    roads ??= (tile.roads ?? []).flatMap(road => {
      const kind = roadKind(road);
      if (!road.pts || !kind || kind === 'water' || road.flags & (RF.TUNNEL | RF.AREA_EDGE)) return [];
      return [{ points: road.pts, margin: roadWidth(road, kind) / 2 + .12 }];
    });
    for (const { points, margin } of roads) {
      const reach = box.radius + margin;
      for (let i = 2; i < points.length; i += 2) {
        const ax = points[i - 2], ay = points[i - 1], bx = points[i], by = points[i + 1];
        if (Math.min(ax, bx) > box.x + reach || Math.max(ax, bx) < box.x - reach ||
            Math.min(ay, by) > box.y + reach || Math.max(ay, by) < box.y - reach) continue;
        if (segmentHitsFootprint(box, ax, ay, bx, by, margin)) return true;
      }
    }
    return false;
  }
  function coverAt(x, y) {
    const { n, cls } = tile.landcover ?? {};
    return cls?.[Math.floor(y * n / size) * n + Math.floor(x * n / size)];
  }
  function groundProp(model, x, y, yaw, scale, shape, elevation) {
    if (!inTile(x, y)) return;
    const box = rect(x, y, yaw, scale, shape);
    if (hitsRoad(box) || hitsBuilding(box, footprints())) return;
    const at = (u, v) => [box.x + u * box.c - v * box.s, box.y + u * box.s + v * box.c];
    const samples = box.round
      ? [[box.x, box.y], at(-box.w, 0), at(box.w, 0), at(0, -box.d), at(0, box.d)]
      : [[box.x, box.y], at(-box.w, -box.d), at(box.w, -box.d), at(-box.w, box.d), at(box.w, box.d)];
    let low = Infinity, high = -Infinity;
    for (const [e, n] of samples) {
      // Neighbouring road segments are clipped at the tile edge. Keep these
      // footprints inside the available tile so the checks cover the whole base.
      if (!inTile(e, n)) return;
      const cover = coverAt(e, n);
      if (cover === LC.SEA || cover === LC.WATER) return;
      const z = tile.terrain ? sampleTerrain(tile.terrain, size, e, n) : elevation;
      low = Math.min(low, z);
      high = Math.max(high, z);
    }
    if (high - low > .44) return;
    const z = Math.min(high, low + (shape.skirt - .015) * scale);
    if (Number.isFinite(z)) return { model, x, y, z, yaw, scale };
  }

  function point({ id, kind, x, y, z, dir }) {
    const region = style(x, y);
    const seed = hash32(id);
    const scale = .96 + .08 * (seed / 2 ** 32);
    const yaw = dir >= 0 && Number.isFinite(dir) ? -dir * Math.PI / 180 : 0;
    if (kind === PT.CROSS) {
      const model = SOUTH.has(region) && (seed & 1) ? 'cross-whitewash'
        : GRANITE.has(region) ? 'cross' : 'cross-limestone';
      return groundProp(model, x, y, yaw, scale, CROSS, z);
    }
    if (kind === WAYSIDE_SHRINE) {
      const model = GRANITE.has(region) ? 'alminha' : 'alminha-whitewash';
      return groundProp(model, x, y, yaw, scale, SHRINE, z);
    }
    const wall = GRANITE.has(region) ? 'fountain-wall' : 'fountain-wall-limestone';
    const mounts = wallMounts(footprints(), x, y);
    for (const mount of mounts) {
      const placement = groundProp(wall, mount.x, mount.y, mount.yaw, 1, WALL, z);
      if (placement) return placement;
    }
    if (!mounts.length && squareAt(tile, x, y, coverAt(x, y))) {
      return groundProp('fountain', x, y, yaw, scale, BASIN, z);
    }
    if (mounts.length || GRANITE.has(region) || RURAL.has(region)) {
      for (const turn of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const placement = groundProp(wall, x, y, yaw + turn, 1, WALL, z);
        if (placement) return placement;
      }
      return;
    }
    return groundProp('fountain', x, y, yaw, scale, BASIN, z);
  }

  function nestPerches() {
    if (tile.zone !== ZONE.MAINLAND) return [];
    if (!storkRegion(style(size / 2, size / 2), originX + size / 2, originY + size / 2)) return [];
    const candidates = [];
    const records = tile.buildings ?? [];
    for (const building of records) {
      const { id, archetype, name = '', ring, flags, height, landmark } = building;
      if (!ring || height < 7 || landmark || flags & (BF.LANDMARK | BF.UNDERGROUND | BF.OUTLINE_HAS_PARTS)
          || building.minHeight > 2.8 || building.holes?.length) continue;
      const chimney = /\bchimney\b|chamin[ée]/i.test(name);
      const namedTower = /torre sineira|campan[áa]rio|bell tower/i.test(name);
      if (!chimney && !namedTower && (archetype !== ARCH.CHURCH || name)) continue;
      const box = bounds(ring);
      if (!box) continue;
      const w = box.maxX - box.minX, d = box.maxY - box.minY;
      const x = (box.minX + box.maxX) / 2, y = (box.minY + box.maxY) / 2;
      if (chimney ? height < 10 || Math.min(w, d) < 1 || Math.max(w, d) > 8
        : Math.min(w, d) < 2.5 || Math.max(w, d) > 11 || Math.max(w, d) / Math.min(w, d) > 1.8) continue;
      if (!chimney && !namedTower && !records.some(church => {
        if (church.archetype !== ARCH.CHURCH || !church.name || church.landmark || !church.ring) return false;
        const footprint = bounds(church.ring);
        return footprint && nearBounds(footprint, x, y, 10);
      })) continue;
      const perch = roofPerch(building, x, y);
      if (perch) candidates.push({ id, ...perch, explicit: false });
    }
    for (const { id, kind, x, y, z, attr } of tile.points ?? []) {
      // The future bake carries explicit top height over the point's ground.
      if (kind === STORK_SUPPORT && Number.isInteger(attr) && attr >= 700 && attr <= 10000) {
        candidates.push({ id, x, y, z: z + attr / 100, explicit: true });
      }
    }
    const selected = [];
    candidates.sort((a, b) => Number(b.explicit) - Number(a.explicit) || a.id - b.id);
    for (const { id, x, y, z } of candidates) {
      if (!inTile(x, y) || !Number.isFinite(z) || !storkRegion(style(x, y), originX + x, originY + y)) continue;
      const seed = hash32(id, 0x53544f52);
      if (seed >= 0x80000000) continue;
      const yaw = seed / 0x80000000 * 2 * Math.PI;
      if (hitsRoad(rect(x, y, yaw, 1, NEST)) ||
          selected.some(other => Math.hypot(x - other.x, y - other.y) < 1.55)) continue;
      selected.push({ x, y, z, yaw, scale: 1 });
    }
    return selected;
  }
  return { point, nestPerches };
}

function storkRegion(style, e, n) {
  if (style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC) return true;
  const [lon, lat] = unproject(ZONE.MAINLAND, e, n);
  if (style === STYLE.OESTE_RIBATEJO && lon >= -8.97) return true;
  if (style === STYLE.ALGARVE && lon <= -8.15) return true;
  // The regional built-style masks change around Setúbal and the Sado estuary.
  return lon >= -8.96 && lon <= -8.40 && lat >= 38.32 && lat <= 38.56;
}

function roofPerch(building, x, y) {
  const { ring, groundZ, height, roofShape, roofHeight, roofDirection } = building;
  const top = groundZ + height;
  const points = cleanRing(ring);
  if (!points || !Number.isFinite(top) || !inPolygon(ring, [], x, y)) return;
  if (roofShape === ROOF.NONE) return;
  if (roofShape !== ROOF.FLAT && roofHeight > 0) {
    const pitch = pitchedRoof(points, roofShape, roofDirection, top - roofHeight, roofHeight, false);
    const z = pitch?.heightAt?.([x, y]);
    // A complex pitched roof or a spire has no reliable bearing here.
    return Number.isFinite(z) ? { x, y, z } : undefined;
  }
  // The renderer can recess a flat deck but keeps its perimeter at top.
  // Seat the nest over the narrow cap rather than over the recessed deck.
  let bestLength = 0, perch;
  for (let i = 0; i < points.length; i++) {
    const [a, b] = points[i], [c, d] = points[(i + 1) % points.length];
    const length = Math.hypot(c - a, d - b);
    if (length <= bestLength) continue;
    const east = (a + c) / 2 - (d - b) * .10 / length;
    const north = (b + d) / 2 + (c - a) * .10 / length;
    if (!inPolygon(ring, [], east, north)) continue;
    bestLength = length;
    perch = { x: east, y: north, z: top };
  }
  return perch;
}
