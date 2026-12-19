import { AREA, LC, RF, ROAD, TILE_SIZE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { waterSites } from '../decor/water-sites.js';
import { prepareCoast } from '../ground/coast-source.js';
import { hasSidewalk, roadWidth } from '../ground/styles.js';
import { terrainSampler } from '../ground/terrain.js';
import { contains, ringBounds } from '../ground/water-footprint.js';
import { BOAT_DIMENSIONS, BOAT_TYPE, FISHING_BOAT_EXCLUSIONS, FISHING_GROUNDS } from './fishing-grounds.js';

export { FISHING_BOAT_EXCLUSIONS };
const NEAR_EDGE = 25; // Maximum departure from a surveyed edge, including the hull.
const groundsByZone = [];
const tileKey = (x, y) => x + y * 1_048_576;
for (const ground of FISHING_GROUNDS) {
  const edges = ground.edges.map(([side, ...points]) => ({ side, points, ...ringExtent(points) }));
  const index = groundsByZone[ground.zone] ??= new Map();
  const site = { ...ground, edges };
  for (const edge of edges) {
    for (let x = Math.floor((edge.west - NEAR_EDGE) / 512); x <= Math.floor((edge.east + NEAR_EDGE) / 512); x++) {
      for (let y = Math.floor((edge.south - NEAR_EDGE) / 512); y <= Math.floor((edge.north + NEAR_EDGE) / 512); y++) {
        const key = tileKey(x, y);
        if (!index.has(key)) index.set(key, []);
        const nearby = index.get(key);
        if (nearby.at(-1) !== site) nearby.push(site);
      }
    }
  }
}

function ringExtent(points) {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity, length = 0;
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i], y = points[i + 1];
    west = Math.min(west, x); east = Math.max(east, x);
    south = Math.min(south, y); north = Math.max(north, y);
    if (i) length += Math.hypot(x - points[i - 2], y - points[i - 1]);
  }
  return { west, east, south, north, length };
}

function overlaps(bounds, west, south, east, north) {
  return bounds.west <= east && bounds.east >= west && bounds.south <= north && bounds.north >= south;
}

function groundSites(zone, ox, oy, size) {
  return groundsByZone[zone]?.get(tileKey(ox / size, oy / size));
}

export function prepareFishingBoats(tile, signal) {
  if (tile.level !== 0 || tile.sea) return;
  const size = tile.size ?? TILE_SIZE[0];
  if (groundSites(tile.zone, tile.originX ?? tile.x * size, tile.originY ?? tile.y * size, size)) {
    return prepareCoast(tile, signal);
  }
}

export function excludesFishingBoat(zone, e, n, clearance = 0) {
  return FISHING_BOAT_EXCLUSIONS.some(mask => mask.zone === zone &&
    (e - mask.e) ** 2 + (n - mask.n) ** 2 <= (mask.radius + clearance) ** 2);
}

function box(x, y, de, dn, halfLength, halfBeam) {
  const dx = Math.abs(de) * halfLength + Math.abs(dn) * halfBeam;
  const dy = Math.abs(dn) * halfLength + Math.abs(de) * halfBeam;
  return { x, y, de, dn, halfLength, halfBeam, west: x - dx, east: x + dx, south: y - dy, north: y + dy };
}

function meetsBox(b, ax, ay, bx, by, margin = 0) {
  const a = (ax - b.x) * b.de + (ay - b.y) * b.dn;
  const c = (ay - b.y) * b.de - (ax - b.x) * b.dn;
  const endA = (bx - b.x) * b.de + (by - b.y) * b.dn;
  const endC = (by - b.y) * b.de - (bx - b.x) * b.dn;
  const u = b.halfLength + margin, v = b.halfBeam + margin;
  if (Math.min(a, endA) > u || Math.max(a, endA) < -u ||
      Math.min(c, endC) > v || Math.max(c, endC) < -v) return false;
  // The segment normal is the third separating axis.
  return Math.abs(a * endC - c * endA) <= u * Math.abs(endC - c) + v * Math.abs(endA - a);
}

function avoidsPolygons(b, shapes) {
  for (const shape of shapes) {
    if (!overlaps(shape, b.west, b.south, b.east, b.north)) continue;
    if (contains(shape, b.x, b.y)) return false;
    for (const ring of shape.rings) {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        if (meetsBox(b, ring[j], ring[j + 1], ring[i], ring[i + 1])) return false;
      }
    }
  }
  return true;
}

function clearOfRoads(b, roads) {
  for (const road of roads) {
    if (!overlaps(road, b.west - road.margin, b.south - road.margin,
      b.east + road.margin, b.north + road.margin)) continue;
    const { pts, margin } = road;
    for (let i = 2; i < pts.length; i += 2) {
      if (meetsBox(b, pts[i - 2], pts[i - 1], pts[i], pts[i + 1], margin)) return false;
    }
  }
  return true;
}

function separated(a, b) {
  const de = b.x - a.x, dn = b.y - a.y;
  const dot = Math.abs(a.de * b.de + a.dn * b.dn);
  const cross = Math.abs(a.de * b.dn - a.dn * b.de);
  return Math.abs(de * a.de + dn * a.dn) > a.halfLength + dot * b.halfLength + cross * b.halfBeam ||
    Math.abs(dn * a.de - de * a.dn) > a.halfBeam + dot * b.halfBeam + cross * b.halfLength;
}

const shape = rings => {
  const bounds = ringBounds(rings);
  return bounds && { ...bounds, rings };
};
const random = (seed, salt) => hash32(seed, salt) / 0x100000000;
const acceptedAreas = new Set([AREA.MARINA, AREA.PIER, AREA.SWIMMING_POOL, AREA.ROAD_AREA,
  AREA.FOOTWAY_AREA, AREA.PARKING, AREA.PLAZA]);

function tileObstacles(tile) {
  const areas = tile.areas ?? [];
  const obstacles = [
    ...(tile.buildings ?? []).map(b => shape([b.ring, ...(b.holes ?? [])])),
    ...areas.filter(a => acceptedAreas.has(a.cls)).map(a => shape(a.rings)),
  ].filter(Boolean);
  const roads = (tile.roads ?? []).filter(r => r.cls >= ROAD.MOTORWAY && r.cls <= ROAD.LINK &&
    !(r.flags & RF.TUNNEL) && r.pts?.length >= 4).map(r => ({
    pts: r.pts, ...ringExtent(r.pts),
    margin: roadWidth(r, 'road') / 2 + (hasSidewalk(r, -1) || hasSidewalk(r, 1) ? 1.6 : 0),
  }));
  return { obstacles, roads };
}

function support(b, water, beach, heightAt, sandAt) {
  const datum = water?.level(b.x, b.y) ?? -Infinity;
  if (!beach && !Number.isFinite(datum)) return;
  const along = Math.ceil(b.halfLength / .95), across = Math.ceil(b.halfBeam / .95);
  let low = Infinity, high = -Infinity;
  for (let i = -along; i <= along; i++) {
    const u = i * b.halfLength / along;
    for (let j = -across; j <= across; j++) {
      const v = j * b.halfBeam / across;
      const x = b.x + u * b.de - v * b.dn, y = b.y + u * b.dn + v * b.de;
      const level = water?.level(x, y) ?? -Infinity, h = heightAt(x, y);
      if (!Number.isFinite(h)) return;
      if (beach) {
        if (!contains(beach, x, y) || !sandAt(x, y) || Number.isFinite(level) || h < .4) return;
        low = Math.min(low, h);
        high = Math.max(high, h);
      } else if (!Number.isFinite(level) || Math.abs(level - datum) > .3 || h > level + .3) return;
    }
  }
  if (!beach) return datum;
  if (high - low <= .4) return heightAt(b.x, b.y) + .025;
}

function sampleEdge(edge, station) {
  const { points } = edge;
  for (let i = 2; i < points.length; i += 2) {
    const x = points[i - 2], y = points[i - 1];
    const dx = points[i] - x, dy = points[i + 1] - y, length = Math.hypot(dx, dy);
    if (station <= length && length > 0) {
      return { x: x + dx / length * station, y: y + dy / length * station, de: dx / length, dn: dy / length };
    }
    station -= length;
  }
}

export function planFishingBoats(tile, water, heightAt, sites) {
  if (tile.level !== 0 || tile.sea) return;
  const size = tile.size ?? TILE_SIZE[0];
  const ox = tile.originX ?? tile.x * size, oy = tile.originY ?? tile.y * size;
  const nearby = sites ?? groundSites(tile.zone, ox, oy, size);
  if (!nearby?.length) return;
  water ??= waterSites(tile);
  heightAt ??= terrainSampler(tile);
  const result = [], used = [];
  const { cls, n } = tile.landcover ?? {};
  const sandAt = (x, y) => cls?.[Math.floor(y / size * n) * n + Math.floor(x / size * n)] === LC.SAND;
  let blockers;
  for (const site of nearby) {
    const beach = site.beach && shape(tile.areas?.find(a => a.cls === AREA.BEACH && a.id === site.beach)?.rings);
    if (site.beach ? !beach : !water) continue;
    const edges = site.edges.map(edge => Array.isArray(edge) ?
      { side: edge[0], points: edge.slice(1), ...ringExtent(edge.slice(1)) } : edge);
    const length = edges.reduce((total, edge) => total + edge.length, 0);
    if (!(length > 0)) continue;
    const spacing = site.large ? 24 : site.traditional ? 16 : site.beach ? 10 : 9;
    const slots = Math.min(40, Math.max(5, Math.round(length / spacing)));
    let walked = 0, slot = 0;
    for (const edge of edges) {
      const offset = walked;
      walked += edge.length;
      for (; slot < slots && (slot + .5) * length / slots < walked; slot++) {
        if (!overlaps(edge, ox - NEAR_EDGE, oy - NEAR_EDGE, ox + size + NEAR_EDGE, oy + size + NEAR_EDGE)) continue;
        const pos = sampleEdge(edge, (slot + .5) * length / slots - offset);
        if (!pos) continue;
        const siteSeed = hash32(tile.zone, site.source[0], slot);
        const kind = site.large && random(siteSeed, 1) > .17 ? BOAT_TYPE.SEINER :
          site.traditional && slot % 3 !== 2 ? BOAT_TYPE.XAVEGA : BOAT_TYPE.BOTE;
        const dims = BOAT_DIMENSIONS[kind];
        const scale = (kind === BOAT_TYPE.SEINER ? .77 : .83) + random(siteSeed, 2) * (kind === BOAT_TYPE.SEINER ? .46 : .34);
        const halfLength = dims.length * scale / 2 + .35, halfBeam = dims.beam * scale / 2 + .28;
        const direction = random(siteSeed, 3) < .5 ? 1 : -1;
        const turn = (random(siteSeed, 4) - .5) * (beach ? .38 : .14);
        const yaw = Math.atan2(-pos.de * direction, pos.dn * direction) + turn;
        const de = -Math.sin(yaw), dn = Math.cos(yaw);
        const shifts = beach ? [1.2, 3.2, 6, 9, 13, 18, 22] : [1.8, 4.5, 7.5, 12, 17];
        const ownerOffset = edge.side * (shifts[2] + halfBeam);
        const ownerX = pos.x - ox - pos.dn * ownerOffset, ownerY = pos.y - oy + pos.de * ownerOffset;
        if (ownerX < 0 || ownerY < 0 || ownerX >= size || ownerY >= size) continue;
        for (const shift of shifts) {
          const away = edge.side * (shift + halfBeam);
          const x = pos.x - ox - pos.dn * away, y = pos.y - oy + pos.de * away;
          const b = box(x, y, de, dn, halfLength, halfBeam);
          if (b.west < .5 || b.south < .5 || b.east > size - .5 || b.north > size - .5 ||
              excludesFishingBoat(tile.zone, ox + x, oy + y, halfLength) ||
              used.some(a => !separated(a, b) && !separated(b, a))) continue;
          const h = support(b, water, beach, heightAt, sandAt);
          if (!Number.isFinite(h)) continue;
          blockers ??= tileObstacles(tile);
          if (!avoidsPolygons(b, blockers.obstacles) || !clearOfRoads(b, blockers.roads)) continue;
          const seed = hash32(siteSeed, Math.floor(ox / size), Math.floor(oy / size)) & 0x00ffffff;
          result.push(x, y, h, yaw, scale, kind, seed, Number(Boolean(beach)));
          used.push(b);
          break;
        }
      }
    }
  }
  if (result.length) return new Float32Array(result);
}
