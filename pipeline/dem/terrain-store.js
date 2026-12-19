import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { endianness } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { TILE_SIZE } from '../../shared/enums.js';
import { indexCoastalPlateaus } from './coastal-plateaus.js';
import { indexShoreCuts } from './shore-cuts.js';
import { applyWaterfront, indexWaterShapes, indexWaterfront, waterfrontTarget, waterfrontWaterLevel } from './waterfront-profiles.js';

export const STEP = 16;
export const CELL_SIZE = TILE_SIZE[2];
export const N = CELL_SIZE / STEP + 1;
const SPAN = N - 1;
const COUNT = N * N;
const HEADER = 24;
const BYTES = HEADER + COUNT * 9;
const MAX_CACHED_CELLS = 32;
const HOST_LE = endianness() === 'LE';

function pathOf(dir, zone, bx, by) {
  return join(dir, String(zone), bx + '_' + by + '.bin');
}

function validKey(zone, bx, by) {
  return Number.isInteger(zone) && zone >= 0 && zone <= 4 &&
    Number.isInteger(bx) && bx >= -2147483648 && bx <= 2147483647 &&
    Number.isInteger(by) && by >= -2147483648 && by <= 2147483647;
}

function readHeights(bytes, offset) {
  const view = bytes.subarray(offset, offset + COUNT * 4);
  if (HOST_LE && view.byteOffset % 4 === 0) {
    return new Float32Array(view.buffer, view.byteOffset, COUNT);
  }
  const heights = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) heights[i] = view.readFloatLE(i * 4);
  return heights;
}

function readCell(path, zone, bx, by) {
  let bytes;
  try {
    bytes = readFileSync(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (bytes.length !== BYTES || bytes.toString('ascii', 0, 4) !== 'PTR1' ||
      bytes[4] !== zone || bytes.readInt32LE(8) !== bx || bytes.readInt32LE(12) !== by ||
      bytes.readUInt32LE(16) !== N || bytes.readUInt32LE(20) !== STEP) {
    throw new Error('Invalid terrain cell: ' + path);
  }
  return {
    dsm: readHeights(bytes, HEADER),
    open: readHeights(bytes, HEADER + COUNT * 4),
    water: new Uint8Array(bytes.buffer, bytes.byteOffset + HEADER + COUNT * 8, COUNT),
    n: N, step: STEP, originX: bx * CELL_SIZE, originY: by * CELL_SIZE,
  };
}

/** Write a complete cell before publishing its final pathname. Return bytes written. */
export function writeTerrainCell(dir, zone, bx, by, { dsm, open, water }) {
  if (!validKey(zone, bx, by) || !(dsm instanceof Float32Array) || dsm.length !== COUNT ||
      !(open instanceof Float32Array) || open.length !== COUNT ||
      !(water instanceof Uint8Array) || water.length !== COUNT) {
    throw new TypeError('Invalid terrain cell key or sample arrays');
  }
  const bytes = Buffer.allocUnsafe(BYTES);
  bytes.write('PTR1', 0, 4, 'ascii');
  bytes.fill(0, 4, 8);
  bytes[4] = zone;
  bytes.writeInt32LE(bx, 8);
  bytes.writeInt32LE(by, 12);
  bytes.writeUInt32LE(N, 16);
  bytes.writeUInt32LE(STEP, 20);
  for (const [field, offset] of [[dsm, HEADER], [open, HEADER + COUNT * 4]]) {
    if (HOST_LE) {
      bytes.set(new Uint8Array(field.buffer, field.byteOffset, field.byteLength), offset);
    } else {
      for (let i = 0; i < COUNT; i++) bytes.writeFloatLE(field[i], offset + i * 4);
    }
  }
  bytes.set(water, HEADER + COUNT * 8);
  const path = pathOf(dir, zone, bx, by);
  const temp = path + '.' + randomUUID() + '.tmp';
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(temp, bytes, { flag: 'wx' });
    renameSync(temp, path);
  } catch (error) {
    try {
      unlinkSync(temp);
    } catch (cleanup) {
      if (cleanup.code !== 'ENOENT') {
        throw new AggregateError([error, cleanup], 'Terrain cell write and cleanup failed');
      }
    }
    throw error;
  }
  return bytes.length;
}

function cubic(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d +
    t * (3 * (b - c) + d - a)));
}

/** Open a synchronously readable, bounded LRU over the terrain store. */
export function openTerrainStore(dir) {
  const root = resolve(dir);
  const cache = new Map();
  let active;
  let activeZone;
  let x0;
  let y0;

  function getCell(zone, bx, by) {
    if (!validKey(zone, bx, by)) return null;
    const key = zone + '/' + bx + '/' + by;
    let cell = cache.get(key);
    if (cell === undefined) cell = readCell(pathOf(root, zone, bx, by), zone, bx, by);
    else cache.delete(key);
    cache.set(key, cell);
    if (cache.size > MAX_CACHED_CELLS) cache.delete(cache.keys().next().value);
    return cell;
  }

  function gridValue(zone, i, j, field) {
    if (active && activeZone === zone && i >= x0 && i < x0 + N && j >= y0 && j < y0 + N) {
      return active[field][(j - y0) * N + i - x0];
    }
    let bx = Math.floor(i / SPAN);
    let by = Math.floor(j / SPAN);
    const atWest = i === bx * SPAN;
    const atSouth = j === by * SPAN;
    let cell = getCell(zone, bx, by);
    // Either copy of an inclusive edge can supply it when one of the cells is absent.
    if (!cell && atWest && (cell = getCell(zone, bx - 1, by))) bx--;
    if (!cell && atSouth && (cell = getCell(zone, bx, by - 1))) by--;
    if (!cell && atWest && atSouth && (cell = getCell(zone, bx - 1, by - 1))) {
      bx--;
      by--;
    }
    if (!cell) return field === 'water' ? 1 : 0;
    active = cell;
    activeZone = zone;
    x0 = bx * SPAN;
    y0 = by * SPAN;
    return cell[field][(j - y0) * N + i - x0];
  }

  function sample(zone, x, y, field = 'dsm') {
    if (field !== 'dsm' && field !== 'open') throw new RangeError('Unknown terrain height field: ' + field);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    const gx = x / STEP;
    const gy = y / STEP;
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    const fx = gx - i;
    const fy = gy - j;
    const row = k => fx === 0 ? gridValue(zone, i, k, field) : cubic(
      gridValue(zone, i - 1, k, field), gridValue(zone, i, k, field),
      gridValue(zone, i + 1, k, field), gridValue(zone, i + 2, k, field), fx,
    );
    if (fy === 0) return row(j);
    return cubic(row(j - 1), row(j), row(j + 1), row(j + 2), fy);
  }

  function sampleGrid(zone, x0, y0, step, n, field) {
    if (!Number.isInteger(n) || n < 0 || !Number.isFinite(step) || step <= 0) {
      throw new RangeError('Invalid terrain sample grid');
    }
    const grid = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      const y = y0 + j * step;
      for (let i = 0; i < n; i++) {
        grid[j * n + i] = sample(zone, x0 + i * step, y, field);
      }
    }
    return grid;
  }

  function sampleWater(zone, x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 1;
    return gridValue(zone, Math.round(x / STEP), Math.round(y / STEP), 'water');
  }

  const store = { getCell, sample, sampleGrid, sampleWater };
  let waterfront, mappedWater, profiles;
  try {
    const sidecar = JSON.parse(readFileSync(join(root, 'waterfront.json'), 'utf8'));
    if (sidecar.version !== 1 || !Array.isArray(sidecar.profiles)) throw new Error('Invalid terrain waterfront profiles');
    profiles = sidecar.profiles;
    waterfront = indexWaterfront(profiles);
    if (sidecar.waters) mappedWater = indexWaterShapes(sidecar.waters);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (waterfront) {
    // Apply after the baker's usual DSM/open interpolation. The original PTR1
    // methods retain their sampled-height and Copernicus water-mask contracts.
    store.sampleWaterfront = (zone, x, y, height) => {
      const pieces = waterfront.near(zone, x, y);
      if (!pieces.length) return height;
      const target = waterfrontTarget(pieces, x, y, mappedWater);
      if (target?.wetSide && sampleWater(zone, x, y) !== 0) {
        // The raw lattice still preserves all wet samples. The baked DTM can
        // carry landward interpolation across those samples and above the river.
        return target.capWet && height > target.height ? applyWaterfront(target, height) : height;
      }
      return applyWaterfront(target, height);
    };
    store.waterfrontLevel = (zone, waterId, ring) => waterfrontWaterLevel(waterfront, zone, waterId, ring);
  }
  try {
    const sidecar = JSON.parse(readFileSync(join(root, 'shore-cuts.json'), 'utf8'));
    if (sidecar.version !== 1 || !Array.isArray(sidecar.feet) || !Array.isArray(sidecar.beaches) ||
        !Array.isArray(sidecar.beachEdges)) {
      throw new Error('Invalid terrain shore cuts');
    }
    store.shoreCutsFor = indexShoreCuts(sidecar, profiles ?? [], mappedWater);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  try {
    const sidecar = JSON.parse(readFileSync(join(root, 'coastal-plateaus.json'), 'utf8'));
    store.shoreCutsFor = indexCoastalPlateaus(sidecar, store.shoreCutsFor, sampleWater);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return store;
}
