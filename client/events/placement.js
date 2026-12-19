import { ARCH, BF } from '../../shared/enums.js';
import { buildingStyleProfile, floorHeights, hash32 } from '../../shared/archetypes.js';

const CELL = 24;
const OMIT = BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const HOUSING = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.POMBALINE_BLOCK,
  ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.ART_DECO_APARTMENT,
  ARCH.MODERN_APARTMENT]);

export function facadeIndex(buildings, size) {
  const cells = new Map(), walls = [];
  for (const building of buildings) {
    const { ring, baseZ, groundZ, height, minHeight, roofHeight } = building;
    if (building.flags & OMIT || !(ring?.length >= 6) || ring.length % 2 || !Number.isFinite(groundZ + height)) continue;
    const top = groundZ + height - (roofHeight || 0);
    const bottom = (minHeight > 0) ? groundZ + minHeight : Math.min(baseZ ?? groundZ, groundZ);
    if (!(top > bottom)) continue;
    let twiceArea = 0;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      twiceArea += ring[j] * ring[i + 1] - ring[j + 1] * ring[i];
    }
    if (!Number.isFinite(twiceArea) || Math.abs(twiceArea) < 1) continue;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const x = ring[j], y = ring[j + 1], dx = ring[i] - x, dy = ring[i + 1] - y;
      const len = Math.hypot(dx, dy);
      if (len < .12) continue;
      const orientation = Math.sign(twiceArea);
      const wall = { x, y, dx, dy, len, nx: orientation * dy / len, ny: -orientation * dx / len,
        building, top, bottom, area: Math.abs(twiceArea) / 2, index: j };
      walls.push(wall);
      const lo = v => Math.max(-2, Math.floor(v / CELL));
      const hi = v => Math.min(Math.ceil(size / CELL) + 1, Math.floor(v / CELL));
      for (let cx = lo(Math.min(x, x + dx)); cx <= hi(Math.max(x, x + dx)); cx++) {
        for (let cy = lo(Math.min(y, y + dy)); cy <= hi(Math.max(y, y + dy)); cy++) {
          const key = cx * 1024 + cy;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(wall);
        }
      }
    }
  }
  function* query(x0, y0, x1, y1) {
    const seen = new Set();
    for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) {
      for (let y = Math.floor(y0 / CELL); y <= Math.floor(y1 / CELL); y++) {
        for (const wall of cells.get(x * 1024 + y) ?? []) {
          if (seen.has(wall)) continue;
          seen.add(wall);
          yield wall;
        }
      }
    }
  }
  return { walls, query };
}

export function facingWalls(index, x, y, nx, ny, reach) {
  const hits = [null, null];
  const rx = Math.abs(nx) * reach, ry = Math.abs(ny) * reach;
  for (const wall of index.query(x - rx, y - ry, x + rx, y + ry)) {
    const facing = wall.nx * nx + wall.ny * ny;
    const den = nx * wall.dy - ny * wall.dx;
    if (Math.abs(den) < 1e-6) continue;
    const ox = wall.x - x, oy = wall.y - y;
    const d = (ox * wall.dy - oy * wall.dx) / den;
    const t = (ox * ny - oy * nx) / den;
    if (t < 0 || t > 1 || Math.abs(d) > reach) continue;
    const side = d < 0 ? 0 : 1;
    if (hits[side] && Math.abs(hits[side].distance) <= Math.abs(d)) continue;
    // Keep an obstruction as the nearest hit even if it is unsuitable as an anchor.
    hits[side] = { wall, distance: d, x: x + nx * d, y: y + ny * d, along: t * wall.len,
      valid: -Math.sign(d) * facing >= .64 };
  }
  return hits;
}

function insideRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if ((ring[i + 1] > y) !== (ring[j + 1] > y) &&
      x < (ring[j] - ring[i]) * (y - ring[i + 1]) / (ring[j + 1] - ring[i + 1]) + ring[i]) inside = !inside;
  }
  return inside;
}

export function openGround(index, x, y, clearance) {
  // Inspect the nearest crossing on either side to detect the interior of a wide footprint.
  const [west, east] = facingWalls(index, x, y, 1, 0, 40);
  for (const hit of [west, east]) {
    const b = hit?.wall.building;
    if (b && insideRing(x, y, b.ring) && !b.holes?.some(ring => insideRing(x, y, ring))) return false;
  }
  for (const wall of index.query(x - clearance, y - clearance, x + clearance, y + clearance)) {
    const t = Math.max(0, Math.min(1, ((x - wall.x) * wall.dx + (y - wall.y) * wall.dy) / wall.len ** 2));
    if (Math.hypot(wall.x + t * wall.dx - x, wall.y + t * wall.dy - y) < clearance) return false;
  }
  return true;
}

export function sillAt(wall, preferred) {
  const { building: b, area, len, top, bottom } = wall;
  if (!HOUSING.has(b.archetype) || len < 2.2 || (b.minHeight ?? 0) > .3) return null;
  const seed = b.seed ?? hash32(b.id);
  const randomUnit = ((seed >>> 8) & 65_535) / 65_536;
  const profile = buildingStyleProfile(b.archetype, b.style, b.appearanceEra);
  const { floor, ground } = floorHeights(b.archetype, b.style, area, seed, profile);
  const levels = Math.max(1, b.levels || 1);
  const scale = Math.min(1.7, Math.max(.60, (top - b.groundZ) / (ground + (levels - 1) * floor)));
  const irregular = profile.bays.rhythm === 'irregular';
  const targetBay = profile.bays.width * (irregular ? .87 + randomUnit * .28 : 1);
  const count = Math.max(1, Math.round(len / Math.max(targetBay, 1)));
  const bay = len / count;
  let column = Math.min(count - 1, Math.max(0, Math.floor(preferred / bay)));
  if (levels === 1) {
    const door = Math.min(count - 1, Math.floor(count * (.34 + randomUnit * .32)));
    if (column === door) {
      if (count === 1) return null;
      column += column < count - 1 ? 1 : -1;
    }
  }
  // Match W05's regular bay grid and its metre placement for irregular styles.
  const fract = x => x - Math.floor(x);
  const q = fract(column * .1031), r = fract(randomUnit * 39 * .1031);
  const mixed = q * (r + 33.33) + r * (q + 33.33) + q * (q + 33.33);
  const offset = irregular ? (fract((q + r + 2 * mixed) * (q + mixed)) - .5) * .15 : 0;
  const along = (column + .5 - offset) * bay;
  if (!(along > .45 && along < len - .4)) return null;
  const storey = (levels > 1 ? floor : ground) * scale;
  const apertureH = profile.window.height * storey;
  const height = b.groundZ + (levels > 1 ? ground * scale : 0) + .55 * storey - .5 * apertureH;
  if (height + .65 >= top || height <= bottom) return null;
  return [wall.x + along * wall.dx / len + wall.nx * .035,
    wall.y + along * wall.dy / len + wall.ny * .035, height, Math.atan2(wall.ny, wall.nx),
    profile.window.width * bay, apertureH];
}

export function* roadSamples(road, tile, spacing) {
  const { pts, z } = road;
  if (pts?.length !== 2 * z?.length || pts.length < 4) return;
  for (let j = 0, i = 0; i + 3 < pts.length; i += 2, j++) {
    const x = pts[i], y = pts[i + 1], dx = pts[i + 2] - x, dy = pts[i + 3] - y;
    const length = Math.hypot(dx, dy);
    if (!Number.isFinite(length + z[j] + z[j + 1]) || length < .1) continue;
    const east = Math.abs(dx) >= Math.abs(dy);
    const start = east ? tile.originX + x : tile.originY + y;
    const delta = east ? dx : dy;
    const end = start + delta;
    const phase = hash32(road.id, east ? 1 : 0) / 2 ** 32 * spacing;
    for (let p = Math.ceil((Math.min(start, end) - phase) / spacing) * spacing + phase;
      p <= Math.max(start, end); p += spacing) {
      const t = (p - start) / delta;
      const sx = x + t * dx, sy = y + t * dy;
      if (t < 0 || t >= 1 || !owns(tile, sx, sy)) continue;
      yield { x: sx, y: sy, z: z[j] + t * (z[j + 1] - z[j]), nx: -dy / length, ny: dx / length,
        seed: hash32(road.id, Math.round(p * 100), east ? 1 : 0) };
    }
  }
}

export function owns(tile, x, y) {
  return x >= 0 && y >= 0 && x < tile.size && y < tile.size;
}
