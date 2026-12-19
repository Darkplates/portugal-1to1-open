import { cells, prepare, REGIONAL_CELL_SIZE } from '../../shared/regional-data.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { indexCoastline } from './coastline.js';
import { COASTLINE } from './coastline-data.js';
import { prepareWaterfront } from './waterfront-source.js';
import { prepareSolar } from './solar-source.js';
import { platformCoast } from './platform-coast.js';
import { beachCoast } from './beach-profile.js';

const zones = new Map();
const regional = new WeakMap();
const tileCoasts = new WeakMap();
export const VECTOR_RANGE = 160;
export const COAST_MARGIN = VECTOR_RANGE + 16; // L1 signed-distance ghost sample.

export function coastlineChains(zone) {
  return (COASTLINE[zone] ?? []).map(deltas => {
    const points = deltas.slice();
    for (let i = 2; i < points.length; i++) points[i] += points[i - 2];
    return points;
  });
}

function coastBounds(tile) {
  const { originX, originY, size = TILE_SIZE[tile.level] } = tile;
  if (!Number.isFinite(originX + originY) || !(size > 0) || tile.hasLand !== undefined || tile.coastlines?.length) return;
  return coastBox(originX, originY, size);
}

export function prepareCoast(tile, signal) {
  const box = coastBounds(tile);
  const coast = box && prepare('coast', tile.zone, box, signal);
  const waterfront = prepareWaterfront(tile, signal);
  const solar = prepareSolar(tile, signal);
  if (waterfront || solar) return Promise.all([coast, waterfront, solar]).then(([ready]) => ready);
  return coast;
}

function preciseIndex({ x, y, data }, fallback) {
  if (!regional.has(data)) {
    if (!Array.isArray(data.chains) || !Array.isArray(data.depth) ||
      data.depth.length % 2 !== 0 || !data.depth.every(Number.isFinite) ||
      !data.chains.every(chain => Array.isArray(chain) && chain.length >= 4 &&
        chain.length % 2 === 0 && chain.every(Number.isSafeInteger))) return;
    const ox = x * REGIONAL_CELL_SIZE, oy = y * REGIONAL_CELL_SIZE;
    const min = -COAST_MARGIN * 100, max = (REGIONAL_CELL_SIZE + COAST_MARGIN) * 100;
    const chains = [];
    for (const deltas of data.chains) {
      const points = new Float64Array(deltas.length);
      let east = 0, north = 0;
      for (let i = 0; i < points.length; i += 2) {
        east += deltas[i];
        north += deltas[i + 1];
        if (east < min || east > max || north < min || north > max) return;
        points[i] = ox + east / 100;
        points[i + 1] = oy + north / 100;
      }
      chains.push(points);
    }
    const depth = data.depth.map((value, i) => i % 2 ? value : oy + value / 100);
    regional.set(data, indexCoastline(chains, { west: ox - COAST_MARGIN, depth, fallback }));
  }
  return regional.get(data);
}

// L2 and L3 sample several cells. Overlay each aligned patch on the coarse
// raster with the exact same sample centres and keep the uncovered cells.
function mosaic(shards, fallback) {
  const indices = new Map(shards.map(shard => [`${shard.x}_${shard.y}`, preciseIndex(shard, fallback)]));
  const at = (x, y) => indices.get(`${Math.floor(x / REGIONAL_CELL_SIZE)}_${Math.floor(y / REGIONAL_CELL_SIZE)}`) ?? fallback;
  return {
    side: (x, y) => at(x, y).side(x, y),
    edges(box) {
      const result = new Set([...fallback.edges(box)].filter(edge =>
        at((edge.x + edge.bx) / 2, (edge.y + edge.by) / 2) === fallback));
      for (const index of indices.values()) for (const edge of index?.edges(box) ?? []) result.add(edge);
      return result;
    },
    uniform: box => indices.size ? 0 : fallback.uniform(box),
    raster(box, n) {
      const coarse = fallback.raster(box, n);
      const samples = REGIONAL_CELL_SIZE * n / box.size;
      if (!Number.isInteger(samples) || box.minX % REGIONAL_CELL_SIZE || box.minY % REGIONAL_CELL_SIZE) return coarse;
      const result = typeof coarse === 'number' ? new Uint8Array(n * n).fill(coarse) : coarse;
      for (const shard of shards) {
        const x = shard.x * REGIONAL_CELL_SIZE, y = shard.y * REGIONAL_CELL_SIZE;
        const i = (x - box.minX) * n / box.size, j = (y - box.minY) * n / box.size;
        if (i < 0 || j < 0 || i + samples > n || j + samples > n) continue;
        const patch = at(x, y).raster(coastBox(x, y, REGIONAL_CELL_SIZE), samples);
        for (let row = 0; row < samples; row++) {
          const start = (j + row) * n + i;
          if (typeof patch === 'number') result.fill(patch, start, start + samples);
          else result.set(patch.subarray(row * samples, (row + 1) * samples), start);
        }
      }
      return result;
    },
  };
}

/** The national fallback index is stable across regional shard loads. */
export function coarseCoastForZone(zone) {
  if (!COASTLINE[zone]) return undefined;
  if (!zones.has(zone)) zones.set(zone, indexCoastline(coastlineChains(zone)));
  return zones.get(zone);
}

/** National indexes use zone metres. Fixture chains use tile-local metres.
 * The prepared L0 render coast can be reconciled with supported intertidal terrain.
 * Pass raw for the source coastline. */
export function coastForTile(tile, { raw = false, swash = true } = {}) {
  if (tile.coastlines?.length) return { index: indexCoastline(tile.coastlines), ox: 0, oy: 0 };
  const { zone, originX: ox, originY: oy } = tile;
  if (!COASTLINE[zone] || !Number.isFinite(ox + oy)) return;
  const fallback = coarseCoastForZone(zone);
  const box = coastBounds(tile);
  if (box) {
    const shards = cells('coast', zone, box);
    if (shards.length === 1 && box.size <= REGIONAL_CELL_SIZE) {
      const index = preciseIndex(shards[0], fallback);
      if (index) {
        let cached = tileCoasts.get(tile);
        if (cached?.source.index !== index) {
          let grid;
          const raster = samples => samples === 128 ? (grid ??= index.raster(box, samples)) : index.raster(box, samples);
          cached = { source: { index, ox, oy, precise: true, raster }, render: undefined };
          tileCoasts.set(tile, cached);
        }
        if (raw || !tile.terrain) return cached.source;
        if (!cached.render) {
          const rendered = platformCoast(index, tile, cached.source.raster);
          cached.render = rendered === index ? cached.source : { index: rendered, ox, oy, precise: true, shelfWaterline: true };
        }
        if (!swash) return cached.render;
        return cached.swash ??= beachCoast(tile, cached.render);
      }
    } else if (shards.length && box.size > REGIONAL_CELL_SIZE) {
      return { index: mosaic(shards, fallback), ox, oy, precise: true };
    }
  }
  if (tile.hasLand === undefined) return { index: fallback, ox, oy };
}

export function coastBox(ox, oy, size, padding = 0) {
  return { minX: ox - padding, minY: oy - padding, maxX: ox + size + padding,
    maxY: oy + size + padding, size: size + 2 * padding };
}
