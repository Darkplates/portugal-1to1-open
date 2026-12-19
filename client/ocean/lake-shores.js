import { AREA, LC, ZONE } from '../../shared/enums.js';
import { hash32, mulberry32 } from '../../shared/hash.js';
import { MeshBatch } from '../ground/buffers.js';
import { terrainSampler } from '../ground/terrain.js';
import { isReservoirFeature, WATER_PROFILE, waterProfileForFeature } from './water-optics.js';

export const DEADWOOD_KEY = 'ocean.deadwood';
export const MAX_DEADWOOD_PER_TILE = 8;
const FOGO_BEACHES = new Set([1320771591, 1370682936]);

export const RESERVOIR_SOILS = Object.freeze({
  earth: Object.freeze([142, 128, 112]),
  schist: Object.freeze([149, 130, 109]),
});
const storage = (soil, fullSupply) => Object.freeze({
  kind: 'storage', soil, ...(fullSupply === undefined ? { maxFreeboard: 8 } : { fullSupply }),
});
const storageRegimes = new Map([
  [WATER_PROFILE.ALQUEVA, storage('schist', 152)],
  [WATER_PROFILE.CASTELO_DO_BODE, storage('schist')],
  [WATER_PROFILE.ALTO_LINDOSO, storage('earth')],
  [WATER_PROFILE.RESERVOIR, storage('earth')],
]);
const runOfRiver = Object.freeze({ kind: 'run-of-river', soil: 'earth', maxFreeboard: 1.5 });

/** Operating shore regime of a managed lake or a baked water feature. */
export function lakeShoreRegime(featureOrLake) {
  if (!featureOrLake || (featureOrLake.cls !== undefined && featureOrLake.cls !== AREA.WATER)) return;
  const { profile, tags } = featureOrLake;
  if (tags?.water === 'lake' || tags?.water === 'pond') return;
  const resolved = profile ?? waterProfileForFeature(featureOrLake);
  if (resolved === WATER_PROFILE.DOURO) {
    if (profile !== undefined || isReservoirFeature(featureOrLake)) return runOfRiver;
    return;
  }
  return storageRegimes.get(resolved);
}

export function hasPumiceBeach(tile) {
  return tile.zone === ZONE.AZORES_E && tile.level === 0 &&
    Boolean(tile.areas?.some(area => area.cls === AREA.BEACH && FOGO_BEACHES.has(area.id)));
}

function taperedBranch(writer, x, y, h, dx, dy, rise, radius, tip) {
  for (let side = 0; side < 4; side++) {
    const theta = side * Math.PI / 2;
    const nx = Math.cos(theta), ny = Math.sin(theta);
    const ax = nx - ny, ay = ny + nx, bx = nx + ny, by = ny - nx;
    const i = writer.vertex(x + ax * radius, y + ay * radius, h, nx, 0, -ny);
    writer.vertex(x + bx * radius, y + by * radius, h, nx, 0, -ny);
    writer.vertex(x + dx + bx * tip, y + dy + by * tip, h + rise, nx, 0, -ny);
    writer.vertex(x + dx + ax * tip, y + dy + ay * tip, h + rise, nx, 0, -ny);
    writer.quad(i, i + 3, i + 2, i + 1);
  }
}

function snag(writer, x, y, waterHeight, bed, random) {
  const lean = random() * Math.PI * 2;
  const dx = 0.6 * Math.cos(lean), dy = 0.6 * Math.sin(lean);
  const height = 1.65 + 2.9 * random();
  const radius = 0.085 + 0.13 * random();
  const root = Math.min(waterHeight - 0.55, bed);
  taperedBranch(writer, x, y, root, dx, dy, waterHeight + height - root, radius, radius * 0.21);
  const fork = lean + 0.65 + random() * 0.50;
  const length = height * (0.32 + 0.4 * random());
  taperedBranch(writer, x + dx * 0.6, y + dy * 0.6, waterHeight + height * 0.36,
    length * Math.cos(fork), length * Math.sin(fork), length * 0.94, radius * 0.61, radius * 0.08);
  taperedBranch(writer, x + dx * 0.7, y + dy * 0.7, waterHeight + height * 0.55,
    -length * 0.66 * Math.cos(lean), -length * 0.66 * Math.sin(lean), length * 0.45, radius * 0.40, 0);
}

/** Sparse procedural snags along mapped Alqueva banks, in one worker mesh per L0 tile. */
export function buildAlquevaDeadwood(tile) {
  const { n, cls } = tile.landcover ?? {};
  const { size, originX, originY } = tile;
  if (tile.zone !== ZONE.MAINLAND || tile.level !== 0 || !Number.isInteger(n) || n < 1 ||
      cls?.length !== n * n || !(size > 0) || !Number.isFinite(originX + originY)) return undefined;
  let batch, bed;
  const occupied = new Set();
  const cover = (x, y) => cls[Math.floor(y * n / size) * n + Math.floor(x * n / size)];
  const local = (x, y) => x >= 0 && y >= 0 && x < size && y < size;
  for (const area of tile.areas ?? []) {
    if (area.cls !== AREA.WATER || !Number.isFinite(area.z) ||
        waterProfileForFeature(area) !== WATER_PROFILE.ALQUEVA) continue;
    for (const ring of area.rings ?? []) {
      for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
        const x = ring[a], y = ring[a + 1], endX = ring[b], endY = ring[b + 1];
        if ((x === endX && (x === 0 || x === size)) || (y === endY && (y === 0 || y === size))) continue;
        const dx = endX - x, dy = endY - y, length = Math.hypot(dx, dy);
        if (!(length >= 2)) continue;
        const count = Math.ceil(length / 14);
        for (let i = 0; i < count; i++) {
          const t = (i + 0.5) / count;
          const edgeX = x + dx * t, edgeY = y + dy * t;
          const gridE = Math.floor((originX + edgeX) / 28), gridN = Math.floor((originY + edgeY) / 28);
          const seed = hash32(area.id, gridE, gridN);
          if (occupied.has(seed) || seed % 16 > 2) continue;
          const random = mulberry32(seed);
          const offset = 6 + 6 * random(), tx = edgeX - dy / length * offset, ty = edgeY + dx / length * offset;
          const lx = edgeX + dy / length * 7, ly = edgeY - dx / length * 7;
          if (!local(tx, ty) || !local(lx, ly) || cover(tx, ty) !== LC.WATER ||
              [LC.WATER, LC.ROAD_SURFACE, LC.BUILTUP, LC.RESIDENTIAL, LC.SAND].includes(cover(lx, ly))) continue;
          bed ??= terrainSampler(tile);
          const h = bed(tx, ty);
          if (h > area.z + 0.25 || h < area.z - 8 || bed(lx, ly) > area.z + 5.5) continue;
          occupied.add(seed);
          batch ??= new MeshBatch(tile);
          snag(batch.get(DEADWOOD_KEY), tx, ty, area.z, h, random);
          if (occupied.size === MAX_DEADWOOD_PER_TILE) return batch.finish();
        }
      }
    }
  }
  return batch?.finish();
}
