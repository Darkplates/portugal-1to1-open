import { LANDCOVER_N, LC, ROAD, RF, TERRAIN_N } from '../../shared/enums.js';
import { COAST_SEA } from '../../client/ground/coastline.js';
import { FOREST_LC, isWater } from './mappings.js';
import { paintPolygon, paintStroke, unionCoverage } from './raster.js';

const STEP = 16;
const HALO = 8; // 48 m coverage + 32 m blend + bicubic neighbours, with margin.
export const CONTEXT_MARGIN = (HALO * STEP) + 128;
export const flatGround = Object.freeze({ sample: () => 0 });

function disc(radius) {
  const offsets = [];
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      if (x * x + y * y <= radius * radius) offsets.push([x, y, Math.hypot(x, y)]);
    }
  }
  return offsets.sort((a, b) => a[2] - b[2]);
}

const COVERAGE_DISC = disc(3), BLEND_DISC = disc(2);
const GENERIC_GRASS = 255; // Scratch paint value, resolved before encoding.
const smoothstep = t => t * t * (3 - 2 * t);
const finiteHeight = value => Number.isFinite(value) ? value : 0;

function cubic(a, b, c, d, t) {
  if (t === 0) return b;
  return b + (t * ((c - a) + t * ((2 * a - 5 * b + 4 * c - d) +
    t * (3 * (b - c) + d - a)))) / 2;
}

export function waterAt(store, zone, x, y, cut) {
  const mask = store?.sampleWater(zone, x, y);
  const water = cut?.water === 3 && mask === 1 ? 1 : cut?.water ?? mask;
  return water === 1 ? LC.SEA : water === 2 || water === 3 ? LC.WATER : LC.DEFAULT;
}

export function areaAt(areas, x, y, pointInPolygon) {
  // The area index returns candidates in bucket order, so compare explicit paint precedence.
  let best;
  for (const area of areas.search({ minX: x, maxX: x, minY: y, maxY: y })) {
    if (area.lc === LC.DEFAULT || (best && compareAreas(area, best) <= 0)) continue;
    if (pointInPolygon(area.rings, x, y)) best = area;
  }
  return best?.lc ?? LC.DEFAULT;
}

const compareAreas = (a, b) => a.priority - b.priority || a.id - b.id || (a.part ?? 0) - (b.part ?? 0);

export function groundSurface(store, zone, box, buildings, areas, cos, coast) {
  if (!store) return flatGround;
  const x = box.minX - HALO * STEP, y = box.minY - HALO * STEP;
  const n = box.size / STEP + 1 + 2 * HALO;
  const grid = { x: x - STEP / 2, y: y - STEP / 2, n, step: STEP };
  const coverage = unionCoverage(buildings, grid);
  const land = new Uint8Array(n * n);
  cos?.seed(grid, land);
  for (const area of [...areas].sort(compareAreas)) {
    if (area.lc) paintPolygon(area.rings, area.box, grid, land, area.lc);
  }
  const dsm = store.sampleGrid(zone, x, y, STEP, n, 'dsm');
  const opened = store.sampleGrid(zone, x, y, STEP, n, 'open');
  const values = Float32Array.from(dsm, finiteHeight);
  const core = new Uint8Array(values.length);
  for (let j = 3; j < n - 3; j++) {
    for (let i = 3; i < n - 3; i++) {
      const index = j * n + i;
      if (FOREST_LC.has(land[index])) {
        core[index] = 1;
        continue;
      }
      let total = 0;
      for (const [di, dj] of COVERAGE_DISC) total += coverage[index + dj * n + di];
      if (total > 0.15 * COVERAGE_DISC.length) core[index] = 1;
    }
  }
  for (let j = 2; j < n - 2; j++) {
    for (let i = 2; i < n - 2; i++) {
      const index = j * n + i;
      for (const [di, dj, distance] of BLEND_DISC) {
        if (!core[index + dj * n + di]) continue;
        const weight = smoothstep(1 - distance / 2);
        const height = Number.isFinite(opened[index]) ? opened[index] : values[index];
        values[index] += (height - values[index]) * weight;
        break;
      }
      if (waterAt(store, zone, x + i * STEP, y + j * STEP) === LC.SEA) {
        values[index] = Math.min(0, values[index]);
      }
    }
  }
  const cuts = store.shoreCutsFor?.(zone, { minX: x, minY: y,
    maxX: x + (n - 1) * STEP, maxY: y + (n - 1) * STEP }, coast);
  function sampleUncut(e, north) {
    const sx = (e - x) / STEP, sy = (north - y) / STEP;
    const i = Math.floor(sx), j = Math.floor(sy);
    let height;
    if (i < 1 || j < 1 || i + 2 >= n || j + 2 >= n) {
      height = finiteHeight(store.sample(zone, e, north));
    } else {
      const t = sx - i, u = sy - j;
      const row = k => cubic(values[k - 1], values[k], values[k + 1], values[k + 2], t);
      const index = j * n + i;
      height = u === 0 ? row(index) :
        cubic(row(index - n), row(index), row(index + n), row(index + 2 * n), u);
      if (waterAt(store, zone, e, north) === LC.SEA) height = Math.min(0, height);
    }
    // Keep the Wave 7 platform treatment before cutting the underwater side.
    return store.sampleWaterfront ? store.sampleWaterfront(zone, e, north, height) : height;
  }
  if (!cuts) return { sample: sampleUncut };
  return { sampleUncut, sample(e, north) {
    const height = sampleUncut(e, north);
    const cut = cuts(e, north);
    if (cut?.ceiling !== undefined) return Math.min(height, cut.ceiling);
    return cut?.floor === undefined ? height : Math.max(height, cut.floor);
  } };
}

export function terrainGrid(ground, box) {
  const n = TERRAIN_N, step = box.size / (n - 1);
  const heights = new Float32Array(n * n);
  if (ground !== flatGround) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        heights[j * n + i] = ground.sample(box.minX + i * step, box.minY + j * step);
      }
    }
  }
  return { n, heights };
}

export function landcoverGrid(store, zone, box, areas, lines, cos, coast) {
  const n = LANDCOVER_N, step = box.size / n;
  const grid = { x: box.minX, y: box.minY, n, step };
  const cls = new Uint8Array(n * n);
  const coastMask = coast?.raster?.(box, n) ?? coast;
  const cuts = store?.shoreCutsFor?.(zone, box, coast);
  const base = cos && new Uint8Array(cls.length);
  if (base) cos.seed(grid, base);
  const wet = new Uint8Array(cls.length);
  for (const area of [...areas].sort(compareAreas)) {
    if (!area.lc) continue;
    const genericGrass = base && area.lc === LC.GRASS && (area.tags?.natural === 'grassland' ||
      ['grass', 'meadow', 'pasture'].includes(area.tags?.landuse));
    paintPolygon(area.rings, area.box, grid, cls, genericGrass ? GENERIC_GRASS : area.lc);
  }
  for (const line of lines) {
    if (line.cls >= ROAD.RIVER && line.cls <= ROAD.DRAIN) paintStroke(line.pts, line.width, grid, cls, LC.WATER);
  }
  for (let i = 0; i < cls.length; i++) if (isWater(cls[i])) wet[i] = cls[i];
  for (const line of lines) {
    if (line.cls <= ROAD.RESIDENTIAL && !(line.flags & (RF.BRIDGE | RF.TUNNEL))) {
      paintStroke(line.pts, line.width, grid, cls, LC.ROAD_SURFACE);
    }
  }
  let cosUsed = false;
  const uniformCoast = typeof coastMask === 'number';
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const index = j * n + i;
      const e = grid.x + (i + 0.5) * step, north = grid.y + (j + 0.5) * step;
      const side = uniformCoast ? coastMask : coastMask?.[index];
      const cut = cuts?.(e, north, side);
      const water = waterAt(store, zone, e, north, cut);
      // WBM already distinguishes ocean from inland water in some estuaries
      // where the OSM coastline runs across the mouth. Keep that coverage.
      if (water === LC.SEA) cls[index] = water;
      else if (cut?.water === 3) cls[index] = LC.WATER;
      else if (wet[index]) cls[index] = wet[index];
      else if (side === COAST_SEA && water !== LC.WATER &&
          (!store || store.sample(zone, e, north) <= 0)) cls[index] = LC.SEA;
      else if (!cls[index] && water === LC.WATER) cls[index] = water;
      else if (cls[index] === GENERIC_GRASS) {
        const keepOak = base[index] === LC.CORK_OAK && water !== LC.WATER;
        cls[index] = keepOak ? LC.CORK_OAK : LC.GRASS;
        cosUsed ||= keepOak;
      } else if (!cls[index] && base?.[index]) {
        cls[index] = base[index];
        cosUsed = true;
      }
    }
  }
  return { n, cls, cosUsed };
}
