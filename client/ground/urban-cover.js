import { AREA, LC, RF, ROAD, SURF } from '../../shared/enums.js';
import { pavingRegion, roadSurface, roadWidth } from './styles.js';
import { useSquareCover } from './square-cover.js';
import { tileSize } from './terrain.js';

const PAVEMENT_REACH = 18;
const FRONTAGE_REACH = 22;
const GREEN = new Set([AREA.GARDEN, AREA.GRASS, AREA.PARK, AREA.PITCH, AREA.FOREST, AREA.PLAYGROUND]);

function rasterBox(n, step, minX, minY, maxX, maxY, visit) {
  const firstX = Math.max(0, Math.ceil(minX / step - 0.5)), lastX = Math.min(n - 1, Math.floor(maxX / step - 0.5));
  const firstY = Math.max(0, Math.ceil(minY / step - 0.5)), lastY = Math.min(n - 1, Math.floor(maxY / step - 0.5));
  for (let j = firstY; j <= lastY; j++) visit(j, firstX, lastX);
}

export function ringBounds(rings) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of rings) for (let i = 0; i + 1 < ring.length; i += 2) {
    minX = Math.min(minX, ring[i]); maxX = Math.max(maxX, ring[i]);
    minY = Math.min(minY, ring[i + 1]); maxY = Math.max(maxY, ring[i + 1]);
  }
  return { minX, minY, maxX, maxY };
}

export function rasterRings(rings, mask, n, step, value) {
  const valid = rings?.filter(ring => ring?.length >= 6 && ring.length % 2 === 0 && ring.every(Number.isFinite));
  if (!valid?.length || valid[0] !== rings[0]) return;
  const { minX, minY, maxX, maxY } = ringBounds(valid);
  rasterBox(n, step, minX, minY, maxX, maxY, j => {
    const y = (j + 0.5) * step;
    const crossings = [];
    for (const ring of valid) for (let i = 0, k = ring.length - 2; i < ring.length; k = i, i += 2) {
      const ay = ring[k + 1], by = ring[i + 1];
      if ((ay > y) !== (by > y)) crossings.push(ring[k] + (ring[i] - ring[k]) * (y - ay) / (by - ay));
    }
    crossings.sort((a, b) => a - b);
    for (let i = 1; i < crossings.length; i += 2) {
      const first = Math.max(0, Math.ceil(crossings[i - 1] / step - 0.5));
      const end = Math.min(n, Math.ceil(crossings[i] / step - 0.5));
      if (first < end) mask.fill(value, j * n + first, j * n + end);
    }
  });
}

export function rasterStreet(road, mask, n, step) {
  const half = roadWidth(road, 'road') / 2;
  const radius = half + step * 0.5;
  for (let i = 2; i + 1 < (road.pts?.length ?? 0); i += 2) {
    const ax = road.pts[i - 2], ay = road.pts[i - 1], bx = road.pts[i], by = road.pts[i + 1];
    const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
    if (!(length2 > 0) || !Number.isFinite(length2)) continue;
    rasterBox(n, step, Math.min(ax, bx) - radius, Math.min(ay, by) - radius,
      Math.max(ax, bx) + radius, Math.max(ay, by) + radius, (j, first, last) => {
        const y = (j + 0.5) * step - ay;
        for (let k = first; k <= last; k++) {
          const x = (k + 0.5) * step - ax;
          const t = Math.max(0, Math.min(1, (x * dx + y * dy) / length2));
          if ((x - t * dx) ** 2 + (y - t * dy) ** 2 <= radius ** 2) mask[j * n + k] = 1;
        }
      });
  }
}

function pavingStreet(road) {
  if (road.layer || road.flags & (RF.BRIDGE | RF.TUNNEL)) return false;
  if (road.cls === ROAD.PEDESTRIAN || road.cls === ROAD.LIVING_STREET) return true;
  return road.cls === ROAD.FOOTWAY && Boolean(road.name) && roadSurface(road) === SURF.CALCADA;
}

/** Render-only coverage repair at the baked raster resolution. */
export function urbanPavingCover(tile, grid) {
  const n = grid?.n, step = tileSize(tile) / n;
  if ((tile.level ?? 0) !== 0 || !Number.isInteger(n) || n < 2 || step > 8 || grid.cls?.length !== n * n) return;
  const paved = tile.areas?.filter(area => area.cls === AREA.PLAZA || area.cls === AREA.FOOTWAY_AREA) ?? [];
  const streets = tile.roads?.filter(pavingStreet) ?? [];
  if (!paved.length && !streets.length) return;
  const cover = new Uint8Array(n * n);
  const native = new Uint8Array(n * n);
  const inferred = new Uint8Array(n * n);
  const protectedGreen = new Uint8Array(n * n);
  const clipSand = paved.length > 0 && grid.cls.includes(LC.SAND) && useSquareCover(tile, pavingRegion(tile));
  for (const area of paved) rasterRings(area.rings, cover, n, step, 2);
  for (const street of streets) rasterStreet(street, native, n, step);
  for (const area of tile.areas ?? []) {
    if (GREEN.has(area.cls)) rasterRings(area.rings, protectedGreen, n, step, area.cls);
  }
  const frontages = new Uint8Array(n * n);
  for (const building of tile.buildings ?? []) {
    if (!(building.ring?.length >= 6)) continue;
    const { minX, minY, maxX, maxY } = ringBounds([building.ring]);
    rasterBox(n, step, minX - FRONTAGE_REACH, minY - FRONTAGE_REACH, maxX + FRONTAGE_REACH, maxY + FRONTAGE_REACH,
      (j, first, last) => { if (first <= last) frontages.fill(1, j * n + first, j * n + last + 1); });
  }
  const radius = Math.floor(PAVEMENT_REACH / step);
  let repaired = 0;
  for (let i = 0; i < cover.length; i++) {
    const cls = grid.cls[i];
    if (cls === LC.SEA || cls === LC.WATER || cls === LC.WETLAND) continue;
    if (cover[i] === 2) {
      if (cls === LC.DEFAULT || cls === LC.GRASS || cls === LC.PARK || clipSand && cls === LC.SAND) repaired++;
      continue;
    }
    if (protectedGreen[i] || !frontages[i] || cls !== LC.DEFAULT && cls !== LC.GRASS && cls !== LC.PARK) continue;
    const x = i % n, y = Math.floor(i / n);
    let near = false;
    for (let j = Math.max(0, y - radius); j < Math.min(n, y + radius + 1) && !near; j++) {
      const reach = Math.floor(Math.sqrt((PAVEMENT_REACH / step) ** 2 - (j - y) ** 2));
      for (let k = Math.max(0, x - reach); k < Math.min(n, x + reach + 1); k++) {
        if (cover[j * n + k] === 2 || native[j * n + k]) { near = true; break; }
      }
    }
    if (near) { inferred[i] = 1; repaired++; }
  }
  if (!repaired) return;
  const cls = new Uint8Array(grid.cls);
  for (let i = 0; i < cls.length; i++) {
    if (cls[i] === LC.SEA || cls[i] === LC.WATER || cls[i] === LC.WETLAND) continue;
    if (inferred[i] || cover[i] === 2 && (cls[i] === LC.DEFAULT || cls[i] === LC.GRASS ||
        cls[i] === LC.PARK || clipSand && cls[i] === LC.SAND)) cls[i] = LC.PLAZA;
    else if (protectedGreen[i] && !cover[i] && cls[i] === LC.DEFAULT) cls[i] = LC.GRASS;
  }
  return { n, cls };
}
