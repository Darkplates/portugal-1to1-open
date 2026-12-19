import { AREA, LC, RF, ROAD, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { groundNoise, smoothstep } from '../ground/noise.js';
import { rockRegionWeights } from '../ground/rock-surface.js';
import { contains } from './fields.js';
import { graniteSeat } from './granite-seat.js';
import { terrainGrid } from '../ground/terrain.js';
import { UPLAND_FORM } from './tor-detail.js';

const CENTRE_E = 86960, CENTRE_N = 41415;
const SEAM_MARGIN = 18;
const BUILDING_CLEARANCE = 1.6;
const ROAD_CLEARANCE = 1.2;
const unit = (seed, part) => hash32(seed, part) / 4294967296;
const MONSANTO_COVER = new Set([LC.ROCK, LC.SCRUB, LC.GRASS, LC.DEFAULT, LC.FOREST_MIXED, LC.RESIDENTIAL]);
const PAVED_AREAS = new Set([AREA.PLAZA, AREA.PARKING, AREA.FOOTWAY_AREA, AREA.ROAD_AREA,
  AREA.CEMETERY, AREA.PITCH, AREA.SCHOOLYARD, AREA.SWIMMING_POOL, AREA.WATER]);
const UPLAND_COVER = new Set([LC.ROCK, LC.SCRUB, LC.GRASS, LC.DEFAULT]);
// Anchor and exclusion radius of torre-da-serra-da-estrela in the landmark registry.
const [torreE, torreN] = project(ZONE.MAINLAND, -7.61381034, 40.32181623);
const TORRE_RADIUS = 85;

export function clearsTorre(e, n, radius) {
  return Math.hypot(e - torreE, n - torreN) >= TORRE_RADIUS + radius;
}

function hillDistance(e, n) {
  return ((e - CENTRE_E) / 635) ** 2 + ((n - CENTRE_N) / 620) ** 2;
}

export function inMonsantoTorField(e, n) {
  return hillDistance(e, n) < 1;
}

export const MONSANTO_GROUND_GLSL = /* glsl */ `
float lsMonsantoWeight(vec2 p) {
  vec2 q = (p - vec2(${CENTRE_E}.0, ${CENTRE_N}.0)) / vec2(635.0, 620.0);
  return 1.0 - smoothstep(0.55, 1.25, dot(q, q));
}
vec4 lsMonsantoGround(vec2 p, float slope, vec4 cover, float footprint) {
  vec2 q = vec2(dot(p, vec2(0.838, 0.546)), dot(p, vec2(-0.546, 0.838)));
  float belts = lsNoise(q / vec2(127.0, 64.0));
  float pockets = lsNoise(q / vec2(47.0, 37.0) + vec2(71.0, 0.0));
  float outcrop = smoothstep(0.39, 0.72, 0.73 * belts + 0.27 * pockets);
  float grain = groundGraniteNoise(q, 0.76, footprint);
  float dry = groundGraniteNoise(q + 63.0, 0.14, footprint);
  float exposure = smoothstep(0.17, 0.97, 0.64 * outcrop + 0.36 * slope +
    0.31 * cover.g + 0.08 * dry);
  vec3 scrub = mix(vec3(0.130, 0.156, 0.066), vec3(0.220, 0.221, 0.117), dry);
  vec3 granite = vec3(0.313, 0.301, 0.256);
  return vec4(mix(scrub, granite, exposure) * (0.90 + 0.20 * grain), (grain - 0.5) * 0.044);
}
`;

// Jointed outcrops form bands of closely spaced blocks with much wider gaps.
// The field is continuous across the placement cells and streamed tiles.
export function graniteOutcrop(e, n) {
  const u = 0.838 * e + 0.546 * n, v = -0.546 * e + 0.838 * n;
  const belts = groundNoise(u / 127, v / 64);
  const pockets = groundNoise(u / 47 + 71, v / 37);
  return smoothstep(0.39, 0.72, 0.73 * belts + 0.27 * pockets);
}

function segment(a, b, x, y, clearance) {
  if (![a, b, x, y].every(Number.isFinite)) return null;
  const dx = x - a, dy = y - b, length2 = dx * dx + dy * dy;
  if (!length2) return null;
  return { a, b, dx, dy, length2, clearance,
    west: Math.min(a, x), south: Math.min(b, y), east: Math.max(a, x), north: Math.max(b, y) };
}

function intersects(edge, x, y, radius) {
  const { a, b, dx, dy, length2, clearance, west, south, east, north } = edge;
  const r = radius + clearance;
  if (x + r < west || x - r > east || y + r < south || y - r > north) return false;
  const u = x - a, v = y - b;
  const t = Math.max(0, Math.min(1, (u * dx + v * dy) / length2));
  return (u - t * dx) ** 2 + (v - t * dy) ** 2 < r * r;
}

export function graniteClearance(tile, seamMargin = SEAM_MARGIN, reservedAreas = []) {
  const { size } = tile;
  if (!Number.isFinite(size) || size <= 0) return () => false;
  const cell = 32, side = Math.ceil(size / cell);
  const footprints = new Array(side ** 2), edges = new Array(side ** 2);
  function index(grid, value, west, south, east, north) {
    const minX = Math.max(0, Math.floor(west / cell)), maxX = Math.min(side - 1, Math.floor(east / cell));
    const minY = Math.max(0, Math.floor(south / cell)), maxY = Math.min(side - 1, Math.floor(north / cell));
    for (let j = minY; j <= maxY; j++) for (let i = minX; i <= maxX; i++) {
      (grid[j * side + i] ??= []).push(value);
    }
  }
  function indexEdge(edge) {
    if (!edge) return;
    const { west, south, east, north, clearance } = edge;
    index(edges, edge, west - clearance, south - clearance, east + clearance, north + clearance);
  }
  function indexRings(rings, clearance) {
    if (!rings[0] || rings[0].length < 6 || !rings[0].every(Number.isFinite)) return;
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    const outer = rings[0];
    for (let i = 0; i < outer.length; i += 2) {
      west = Math.min(west, outer[i]);
      south = Math.min(south, outer[i + 1]);
      east = Math.max(east, outer[i]);
      north = Math.max(north, outer[i + 1]);
    }
    index(footprints, rings, west, south, east, north);
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        indexEdge(segment(ring[j], ring[j + 1], ring[i], ring[i + 1], clearance));
      }
    }
  }
  for (const { ring } of tile.buildings ?? []) indexRings([ring], BUILDING_CLEARANCE);
  for (const { rings } of reservedAreas) if (rings) indexRings(rings, ROAD_CLEARANCE);
  for (const { cls, flags, width, pts } of tile.roads ?? []) {
    if (flags & RF.TUNNEL || cls >= ROAD.RIVER && cls !== ROAD.WALL && cls !== ROAD.CITY_WALL || !pts) continue;
    const clearance = Math.max(1, width || 1) / 2 + ROAD_CLEARANCE;
    for (let i = 2; i < pts.length; i += 2) {
      indexEdge(segment(pts[i - 2], pts[i - 1], pts[i], pts[i + 1], clearance));
    }
  }
  // Buildings are stored in their centre tile and may overhang its boundary.
  // The mapped Monsanto controls extend less than this guard into neighbours.
  return (x, y, r) => {
    if (!(Math.min(x, y, size - x, size - y) >= r + seamMargin)) return false;
    if (footprints[Math.floor(y / cell) * side + Math.floor(x / cell)]?.some(rings => contains(rings, x, y))) return false;
    for (let j = Math.floor((y - r) / cell); j <= Math.min(side - 1, Math.floor((y + r) / cell)); j++) {
      for (let i = Math.floor((x - r) / cell); i <= Math.min(side - 1, Math.floor((x + r) / cell)); i++) {
        if (edges[j * side + i]?.some(edge => intersects(edge, x, y, r))) return false;
      }
    }
    return true;
  };
}

/** Give each scrub candidate only the stones in its own 32 m bin. */
export function monsantoPlantClearance(values, stride, size) {
  const cell = 32, side = Math.ceil(size / cell), bins = new Array(side ** 2);
  for (let i = 0; i < values.length; i += stride) {
    if (values[i + 7] === 2) continue;
    const x = values[i], y = -values[i + 2], r = 0.48 * (6.6 + values[i + 4]);
    for (let j = Math.max(0, Math.floor((y - r) / cell)); j <= Math.min(side - 1, Math.floor((y + r) / cell)); j++) {
      for (let k = Math.max(0, Math.floor((x - r) / cell)); k <= Math.min(side - 1, Math.floor((x + r) / cell)); k++) {
        (bins[j * side + k] ??= []).push(i);
      }
    }
  }
  return (x, y, width) => !bins[Math.floor(y / cell) * side + Math.floor(x / cell)]?.some(i =>
    (values[i] - x) ** 2 + (values[i + 2] + y) ** 2 < (0.48 * (width + values[i + 4])) ** 2);
}

// Inclination and the instance height variant can shift the crown past the
// untilted footprint. Use the same envelope for roads and live infill.
export function monsantoTorRadius(width, height) {
  return width * 0.51 + height * 0.17;
}

/** Keep caps and the bases supporting them solid across all LODs. */
export function monsantoTorForm(values, i, stride) {
  const role = values[i + 7], seed = values[i + 8];
  if (role === 2 || seed < 0.47) return 0;
  if (role === 1) return 1;
  const next = values[i + stride + 7];
  if (next === 2 || (next === 1 && values[i + 2 * stride + 7] === 2)) return 0;
  return seed < 0.75 ? 1 : 2;
}

/** Reuse the live building colliders, including the houses placed by infill. */
export function filterMonsantoTors(group, colliders, stride, size) {
  const buildings = colliders?.filter(collider => collider.synthetic);
  if (!buildings?.length) return group;
  const clear = graniteClearance({ buildings, size }, 0);
  const { values, tilts } = group;
  let written = 0, baseClear = false, output, slopes;
  for (let i = 0, k = 0; i < values.length; i += stride, k += 2) {
    const role = values[i + 7];
    const keep = (role !== 2 || baseClear) && clear(values[i], -values[i + 2],
      monsantoTorRadius(values[i + 4], values[i + 5]));
    if (role === 0) baseClear = keep;
    if (!keep) {
      if (!output) {
        output = values.slice();
        slopes = tilts.slice();
      }
      continue;
    }
    if (output) {
      output.set(values.subarray(i, i + stride), written * stride);
      slopes.set(tilts.subarray(k, k + 2), 2 * written);
    }
    written++;
  }
  return output ? { ...group, values: output.subarray(0, written * stride), tilts: slopes.subarray(0, 2 * written) } : group;
}

/** Place clusters of rounded granite on the local inselberg, using metre units. */
export function visitMonsantoTors(tile, sample, landcoverAt, add) {
  const { originX, originY, size } = tile;
  if (tile.zone !== ZONE.MAINLAND || originX + size < CENTRE_E - 635 || originX > CENTRE_E + 635 ||
      originY + size < CENTRE_N - 620 || originY > CENTRE_N + 620) return;
  const density = (e, n, lc) => {
    if (!MONSANTO_COVER.has(lc)) return 0;
    const distance = hillDistance(e, n);
    if (distance >= 1) return 0;
    const exposure = lc === LC.ROCK ? 1 : lc === LC.SCRUB || lc === LC.GRASS ? 0.83 :
      lc === LC.FOREST_MIXED ? 0.24 : 0.70;
    return exposure * (1 - 0.56 * distance) * (0.055 + 1.08 * graniteOutcrop(e, n) ** 1.40);
  };
  visitTorClusters(tile, sample, landcoverAt, add, density);
}

/** Place exposed granite on the regional lithology mask above 1,600 m. */
export function visitUplandGraniteTors(tile, sample, landcoverAt, add) {
  const { zone, originX, originY, size } = tile;
  if (zone !== ZONE.MAINLAND || rockRegionWeights(zone, originX + size / 2, originY + size / 2).granite <= 0 ||
      !tile.terrain?.heights.some(height => height >= 1600)) return;
  const pitch = 22, clear = graniteClearance(tile);
  const gridStep = size / (terrainGrid(tile).n - 1);
  for (let row = Math.floor(originY / pitch); row * pitch < originY + size; row++) {
    for (let col = Math.floor(originX / pitch); col * pitch < originX + size; col++) {
      const seed = hash32(col, row, 572703);
      const e = (col + 0.06 + 0.88 * unit(seed, 1)) * pitch;
      const n = (row + 0.06 + 0.88 * unit(seed, 2)) * pitch;
      const x = e - originX, y = n - originY;
      const cover = landcoverAt(x, y), h = sample(x, y);
      if (!(h >= 1600) || !UPLAND_COVER.has(cover)) continue;
      const exposure = cover === LC.ROCK ? 0.91 : cover === LC.SCRUB ? 0.54 : 0.42;
      const patches = 0.018 + 1.20 * graniteOutcrop(e, n) ** 2.1;
      const density = exposure * patches * (0.32 + 0.68 * smoothstep(1600, 1740, h));
      const roll = unit(seed, 3);
      if (roll >= density || roll >= density * rockRegionWeights(zone, e, n).granite) continue;

      const choice = unit(seed, 15);
      const form = choice < 0.37 ? UPLAND_FORM.WHALEBACK : choice < 0.58 ? UPLAND_FORM.LEDGE :
        choice < 0.72 ? UPLAND_FORM.TALL : UPLAND_FORM.STACK;
      const low = form === UPLAND_FORM.WHALEBACK, tall = form === UPLAND_FORM.TALL;
      const width = (low ? 4.0 : 3.5) + (low ? 10.2 : 7.8) * unit(seed, 4) ** 4;
      const ratio = low ? 0.32 + 0.10 * unit(seed, 5) : (tall ? 0.95 : 0.72) + 0.30 * unit(seed, 5);
      const height = Math.min(6.7, width * ratio);
      const depth = width * (0.73 + 0.23 * unit(seed, 7));
      // The clearance circle includes the beveled corners at any yaw and the
      // horizontal displacement of the tilted crown.
      if (!clearsTorre(e, n, width * 0.73) || !clear(x, y, width * 0.73)) continue;
      const seat = graniteSeat(sample, gridStep, x, y, width, depth, height * 0.16, width * 0.62);
      if (h - seat.h > height * (low ? 0.52 : 0.42)) continue;
      add(form, x, y, seat.h, 2 * Math.PI * unit(seed, 6), width, height, depth, 0, seat);
    }
  }
}

function visitTorClusters(tile, sample, landcoverAt, add, density) {
  const { originX, originY, size } = tile;
  const pitch = 16, seedOffset = 220401;
  const clear = graniteClearance(tile, SEAM_MARGIN, tile.areas?.filter(area => PAVED_AREAS.has(area.cls)));
  const gridStep = size / (terrainGrid(tile).n - 1);
  const natural = (x, y, r) => MONSANTO_COVER.has(landcoverAt(x, y)) &&
    MONSANTO_COVER.has(landcoverAt(x - r, y)) && MONSANTO_COVER.has(landcoverAt(x + r, y)) &&
    MONSANTO_COVER.has(landcoverAt(x, y - r)) && MONSANTO_COVER.has(landcoverAt(x, y + r));
  function grounded(x, y, width, height, angle, depth, variant) {
    const radius = monsantoTorRadius(width, height);
    if (!natural(x, y, radius) || !clear(x, y, radius)) return undefined;
    const h = sample(x, y);
    if (!Number.isFinite(h) || h < 480) return undefined;
    const d = width * 0.32;
    const low = Math.min(sample(x + d, y), sample(x - d, y), sample(x, y + d), sample(x, y - d), h);
    const burial = Math.min(height * 0.48, height * 0.23 + (h - low) * 0.36);
    const seat = graniteSeat(sample, gridStep, x, y, width, depth, burial);
    if (h - seat.h > height * 0.72) return undefined;
    return add(x, y, seat.h, angle, width, height, depth, variant, seat) ? seat : undefined;
  }
  for (let row = Math.floor(originY / pitch); row * pitch < originY + size; row++) {
    for (let col = Math.floor(originX / pitch); col * pitch < originX + size; col++) {
      const seed = hash32(col, row, seedOffset);
      const e = (col + 0.06 + 0.88 * unit(seed, 1)) * pitch;
      const n = (row + 0.06 + 0.88 * unit(seed, 2)) * pitch;
      const x = e - originX, y = n - originY;
      if (unit(seed, 3) >= density(e, n, landcoverAt(x, y))) continue;
      const width = 5.2 + 9.8 * unit(seed, 4) ** 1.35;
      const height = width * (0.70 + 0.32 * unit(seed, 5));
      const yaw = 2 * Math.PI * unit(seed, 6);
      const base = grounded(x, y, width, height, yaw, width * (0.72 + 0.25 * unit(seed, 7)), 0);
      if (base === undefined) continue;
      const bearing = 2 * Math.PI * unit(seed, 8);
      const c = Math.cos(bearing), s = Math.sin(bearing);
      const companion = 1 + width * 0.58 * unit(seed, 9);
      const offset = (width + companion) * (0.36 + 0.14 * unit(seed, 10));
      if (unit(seed, 11) < 0.83) {
        grounded(x + c * offset, y + s * offset, companion, companion * 0.69, yaw + 0.22,
          companion * (0.74 + 0.22 * unit(seed, 12)), 1);
      }
      if (width > 9.1 && unit(seed, 13) < 0.27) {
        const px = x - c * width * 0.19, py = y - s * width * 0.19;
        const cap = width * (0.49 + 0.18 * unit(seed, 14));
        const radius = monsantoTorRadius(cap, cap * 0.65);
        if (natural(px, py, radius) && clear(px, py, radius)) {
          // Two offset blocks share a joint inside their overlapping volume.
          const capBase = base.h + base.east * (px - x) + base.north * (py - y) + height * 0.68;
          add(px, py, capBase, yaw + 0.38, cap, cap * 0.65,
            cap * 0.86, 2, base);
        }
      }
    }
  }
}
