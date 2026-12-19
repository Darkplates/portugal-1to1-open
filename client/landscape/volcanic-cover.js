import { LC, ZONE } from '../../shared/enums.js';
import { coastBox, coastForTile, coarseCoastForZone } from '../ground/coast-source.js';
import { smoothstep } from '../ground/noise.js';
import { isForestLandcover } from './biomes.js';
import { BEACH_HEIGHT } from './marinha.js';

const volcanicZones = new Set([ZONE.MADEIRA, ZONE.AZORES_W, ZONE.AZORES_C, ZONE.AZORES_E]);
export const volcanicCliffZone = zone => volcanicZones.has(zone);

export const VOLCANIC_SLOPE = Object.freeze({
  exposed: [0.82, 1.16], vegetated: [1.73, 2.48], soil: [0.28, 0.53],
  faceSoil: [0.53, 0.70],
  toe: BEACH_HEIGHT, dry: 3.2,
  seaCliff: [1.16, 1.95],
  coastalBeds: [0.75, 1.32],
});

const SHORE_NEAR = 90, SHORE_FAR = 520;

export function hasVolcanicTerrainFinish(tile) {
  return !tile.sea && (tile.level === 0 || tile.level === 1) && volcanicCliffZone(tile.zone) &&
    Number.isFinite(tile.originX) && Number.isFinite(tile.originY);
}

const cultivated = new Set([LC.FARMLAND, LC.VINEYARD, LC.ORCHARD, LC.OLIVE_GROVE]);
const protectedCover = new Set([LC.SEA, LC.WATER, LC.SAND, LC.WETLAND, LC.BUILTUP, LC.RESIDENTIAL, LC.INDUSTRIAL,
  LC.CEMETERY, LC.SPORTS, LC.AIRPORT, LC.RAILWAY, LC.PLAZA, LC.SALT_PAN, LC.ROAD_SURFACE, LC.QUARRY]);
const volcanicPigments = Array.from({ length: 256 }, (_, kind) => [
  isForestLandcover(kind) || kind === LC.GRASS || kind === LC.SCRUB || kind === LC.PARK
    ? 255 : cultivated.has(kind) ? 144 : 0,
  kind === LC.ROCK ? 255 : 0,
  protectedCover.has(kind) ? 255 : 0,
]);

const granitePigments = volcanicPigments.map(([, rock], kind) => {
  const open = kind === LC.DEFAULT || kind === LC.GRASS || kind === LC.SCRUB || kind === LC.PARK;
  return [open ? 255 : 0, rock, open || rock ? 0 : 255];
});

export function graniteCoverMask(landcover, size, sample, tors, stride) {
  const mask = coverMask(landcover, granitePigments);
  if (!mask || !sample || !(size > 0)) return mask;
  const { side, pixels } = mask, cell = size / side;
  const hollows = new Float32Array(side ** 2);
  const radius = Math.max(12, cell * 0.75);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const x = (i + 0.5) * cell, y = (j + 0.5) * cell;
    if (Math.min(x, size - x, y, size - y) < radius || pixels[(j * side + i) * 4 + 2] === 255) continue;
    const bowl = 0.25 * (sample(x - radius, y) + sample(x + radius, y) +
      sample(x, y - radius) + sample(x, y + radius)) - sample(x, y);
    hollows[j * side + i] = 0.85 * smoothstep(0.20, 1.8, bowl * 12 / radius);
  }
  const groups = Array.isArray(tors) ? tors : tors ? [tors] : [];
  for (const rocks of groups) for (let k = 0; k < rocks.length; k += stride) {
    if (rocks[k + 7] === 2) continue; // Capstones do not meet the ground.
    const x = rocks[k], y = -rocks[k + 2], reach = 0.79 * Math.max(rocks[k + 4], rocks[k + 6]);
    const x0 = Math.max(0, Math.floor((x - reach) / cell)), x1 = Math.min(side - 1, Math.floor((x + reach) / cell));
    const y0 = Math.max(0, Math.floor((y - reach) / cell)), y1 = Math.min(side - 1, Math.floor((y + reach) / cell));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const at = j * side + i;
      const distance = Math.hypot((i + 0.5) * cell - x, (j + 0.5) * cell - y) / reach;
      hollows[at] = Math.max(hollows[at], 0.85 * (1 - smoothstep(0.40, 1, distance)));
    }
  }
  for (let i = 0; i < hollows.length; i++) pixels[4 * i + 3] = 255 - Math.round(255 * hollows[i]);
  return mask;
}

export function volcanicCoverMask(landcover, tile) {
  const mask = coverMask(landcover, volcanicPigments);
  if (mask && tile?.zone === ZONE.MADEIRA) addMarineExposure(mask, tile);
  if (mask && volcanicCliffZone(tile?.zone) && tile.zone !== ZONE.MADEIRA && landcover.cls.includes(LC.WATER)) {
    addLakeFringe(mask, landcover, tile.size);
  } else if (mask && volcanicCliffZone(tile?.zone) && tile.zone !== ZONE.MADEIRA && addMarineExposure(mask, tile)) {
    mask.marine = true;
  }
  return mask;
}

/** Area-average cover weights, with a second interpolation step on the GPU. */
function coverMask(landcover, pigments) {
  const { n, cls } = landcover ?? {};
  if (!Number.isInteger(n) || n < 1 || !(cls instanceof Uint8Array) || cls.length !== n * n) return undefined;
  const step = n % 2 === 0 ? 2 : 1, side = n / step;
  const pixels = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const src = (y * n + x) * step, dst = 4 * (y * side + x);
    const a = pigments[cls[src]];
    if (step === 2) {
      const b = pigments[cls[src + 1]], c = pigments[cls[src + n]], d = pigments[cls[src + n + 1]];
      for (let channel = 0; channel < 3; channel++) {
        pixels[dst + channel] = Math.round((a[channel] + b[channel] + c[channel] + d[channel]) * 0.25);
      }
    } else {
      pixels.set(a, dst);
    }
    pixels[dst + 3] = 255;
  }
  return { side, pixels };
}

function addMarineExposure({ side, pixels }, tile) {
  const { size, originX, originY } = tile;
  if (!Number.isFinite(originX + originY) || !(size > 0)) return;
  // Use one metric shoreline at every LOD. The precise coast's halo is sized
  // for swash and does not cover this inland reach.
  const coast = tile.coastlines?.length ? coastForTile(tile) :
    { index: coarseCoastForZone(tile.zone), ox: originX, oy: originY };
  if (!coast?.index) return;
  const { index, ox, oy } = coast;
  const edges = Array.from(index.edges(coastBox(ox, oy, size, SHORE_FAR)), edge => {
    const dx = edge.bx - edge.x, dy = edge.by - edge.y;
    return { x: edge.x - ox, y: edge.y - oy, dx, dy, length2: dx * dx + dy * dy };
  }).filter(edge => edge.length2 > 0);
  if (!edges.length) return;

  // The range varies over hundreds of metres. Resolve distance at 32 m or
  // 64 m and interpolate it into the existing, finer cover alpha channel.
  const samples = Math.min(side, Math.max(2, Math.ceil(size / 32)));
  const resolution = samples / size;
  const distance = new Float64Array((samples + 1) ** 2).fill(SHORE_FAR ** 2);
  for (const edge of edges) {
    const { dx, dy, length2 } = edge;
    const west = Math.max(0, Math.ceil((Math.min(edge.x, edge.x + dx) - SHORE_FAR) * resolution));
    const east = Math.min(samples, Math.floor((Math.max(edge.x, edge.x + dx) + SHORE_FAR) * resolution));
    const south = Math.max(0, Math.ceil((Math.min(edge.y, edge.y + dy) - SHORE_FAR) * resolution));
    const north = Math.min(samples, Math.floor((Math.max(edge.y, edge.y + dy) + SHORE_FAR) * resolution));
    for (let j = south; j <= north; j++) for (let i = west; i <= east; i++) {
      const x = i * size / samples, y = j * size / samples;
      const u = x - edge.x, v = y - edge.y;
      const along = Math.max(0, Math.min(1, (u * dx + v * dy) / length2));
      const at = j * (samples + 1) + i;
      distance[at] = Math.min(distance[at], (u - along * dx) ** 2 + (v - along * dy) ** 2);
    }
  }
  for (let i = 0; i < distance.length; i++) distance[i] = Math.fround(Math.sqrt(distance[i]));
  const blend = (a, b, t) => a + (b - a) * t;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const u = (i + 0.5) * samples / side, v = (j + 0.5) * samples / side;
    const x = Math.floor(u), y = Math.floor(v), a = y * (samples + 1) + x, b = a + samples + 1;
    const metres = blend(blend(distance[a], distance[a + 1], u - x),
      blend(distance[b], distance[b + 1], u - x), v - y);
    pixels[4 * (j * side + i) + 3] = Math.round(smoothstep(SHORE_NEAR, SHORE_FAR, metres) * 255);
  }
  return true;
}

function addLakeFringe({ side, pixels }, { n, cls }, size) {
  if (!(size > 0)) return;
  const stride = n / side;
  const distance = new Float32Array(side ** 2).fill(Infinity);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (cls[j * n + i] === LC.WATER) distance[Math.floor(j / stride) * side + Math.floor(i / stride)] = 0;
  }
  // Two-sweep chamfer distance. Diagonal weights keep the feather round
  // enough that a solitary wet cell does not cast a square shadow.
  for (const direction of [1, -1]) {
    for (let k = 0; k < distance.length; k++) {
      const p = direction > 0 ? k : distance.length - 1 - k;
      const x = p % side, y = Math.floor(p / side);
      for (let dx = -1; dx <= 1; dx++) {
        const row = y - direction, col = x + dx;
        if (row >= 0 && row < side && col >= 0 && col < side) {
          distance[p] = Math.min(distance[p], distance[row * side + col] + (dx ? Math.SQRT2 : 1));
        }
      }
      const col = x - direction;
      if (col >= 0 && col < side) distance[p] = Math.min(distance[p], distance[y * side + col] + 1);
    }
  }
  for (let p = 0; p < distance.length; p++) {
    pixels[4 * p + 3] = Math.round(smoothstep(8, 52, distance[p] * size / side) * 255);
  }
}
