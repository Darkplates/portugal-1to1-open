import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { ZONE } from '../../shared/enums.js';

export async function readJson(path, fallback = null) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return fallback;
    throw error;
  }
}

export async function atomicWrite(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, bytes, { flag: 'wx' });
    await rename(tmp, path);
  } finally {
    await rm(tmp, { force: true });
  }
}

export const writeJson = (path, value) => atomicWrite(path, `${JSON.stringify(value, null, 2)}\n`);
export const tilePath = (out, format, { zone, level, x, y }) =>
  join(out, String(zone), String(level), String(x), `${y}.${format}.gz`);
export const receiptPath = (out, format, { zone, bx, by }) =>
  join(out, '.bake', format, 'cells', String(zone), `${bx}_${by}.json`);

const asTypedArrays = tile => {
  tile.terrain.heights = Float32Array.from(tile.terrain.heights);
  tile.landcover.cls = Uint8Array.from(tile.landcover.cls);
  for (const building of tile.buildings) {
    building.ring = Float32Array.from(building.ring);
    building.holes = building.holes.map(ring => Float32Array.from(ring));
  }
  for (const line of tile.roads) {
    line.pts = Float32Array.from(line.pts);
    line.z = Float32Array.from(line.z);
  }
  for (const area of tile.areas) area.rings = area.rings.map(ring => Float32Array.from(ring));
  for (const guide of tile.ferryGuides ?? []) guide.pts = Float32Array.from(guide.pts);
  return tile;
};

export async function tileIO(format) {
  let codec;
  if (format === 'bin') {
    try { codec = await import('../../shared/tilecodec.js'); } catch (error) {
      if (error.code === 'ERR_MODULE_NOT_FOUND') {
        throw new Error('Cannot load shared/tilecodec.js. Use --debug-json only for local debugging.', { cause: error });
      }
      throw error;
    }
  }
  return {
    async write(out, tile) {
      const { zone, level, x, y, buildings } = tile;
      const bytes = gzipSync(codec ? codec.encodeTile(tile) :
        JSON.stringify(tile, (_, value) => ArrayBuffer.isView(value) ? Array.from(value) : value));
      const record = { zone, level, x, y, bytes: bytes.length, buildings: buildings.length };
      if (level === 2) record.hash = createHash('sha256').update(bytes).digest('hex');
      await atomicWrite(tilePath(out, format, record), bytes);
      return record;
    },
    async read(out, record) {
      const bytes = gunzipSync(await readFile(tilePath(out, format, record)));
      return codec ? codec.decodeTile(bytes) : asTypedArrays(JSON.parse(bytes.toString('utf8')));
    },
  };
}

const counts = [16, 4, 1];
const RECEIPT_VERSION = 7;
function owns({ zone, bx, by }, tile) {
  const factor = counts[tile?.level];
  return factor && tile.zone === zone && Number.isInteger(tile.x) && Number.isInteger(tile.y) &&
    Math.floor(tile.x / factor) === bx && Math.floor(tile.y / factor) === by;
}

export async function verifiedReceipt(out, format, job, source) {
  const receipt = await readJson(receiptPath(out, format, job));
  if (!receipt || receipt.v !== RECEIPT_VERSION || receipt.source !== source ||
      (receipt.enrichmentHash ?? null) !== (job.enrichmentHash ?? null) ||
      Boolean(receipt.sidecarOnly) !== Boolean(job.sidecarOnly) ||
      receipt.zone !== job.zone || receipt.bx !== job.bx || receipt.by !== job.by ||
      !Array.isArray(receipt.tiles) || !receipt.tiles.every(tile => owns(job, tile))) return null;
  const expected = job.enrichmentSources ?? {};
  const actual = receipt.enrichmentSources ?? {};
  const keys = Object.keys(expected);
  if (Object.keys(actual).length !== keys.length || keys.some(key => actual[key] !== expected[key])) return null;
  const files = await Promise.all(receipt.tiles.map(async tile => {
    try {
      const info = await stat(tilePath(out, format, tile));
      return info.isFile() && info.size === tile.bytes;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  }));
  return files.every(Boolean) ? receipt : null;
}

export async function writeCell(options, job, tiles, report, io, started) {
  const { out, format, source } = options;
  const path = receiptPath(out, format, job);
  await rm(path, { force: true });
  const published = new Set();
  for await (const tile of tiles) {
    const record = await io.write(out, tile);
    report.tiles.push(record);
    published.add(`${record.level}/${record.x}/${record.y}`);
  }
  // A partly written earlier run may have left output for a tile that is now sea.
  // Reconcile exactly this cell's coordinates and output format.
  for (const [level, count] of counts.entries()) {
    for (let x = job.bx * count; x < (job.bx + 1) * count; x++) {
      const dir = join(out, String(job.zone), String(level), String(x));
      const suffix = `.${format}.gz`;
      for (const entry of await entries(dir)) {
        if (!entry.isFile() || !entry.name.endsWith(suffix)) continue;
        const name = entry.name.slice(0, -suffix.length);
        if (!/^-?\d+$/.test(name)) continue;
        const y = Number(name);
        if (Math.floor(y / count) === job.by && !published.has(`${level}/${x}/${y}`)) {
          await rm(join(dir, entry.name));
        }
      }
    }
  }
  report.timeMs = performance.now() - started;
  await writeJson(path, { v: RECEIPT_VERSION, source, ...job, ...report });
}

export async function entries(path) {
  try { return await readdir(path, { withFileTypes: true }); } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export const CELL_FILE = /^(-?\d+)_(-?\d+)$/;
export async function scanCells(root, suffix) {
  const cells = [];
  for (const zone of Object.values(ZONE)) {
    const dir = join(root, String(zone));
    for (const entry of await entries(dir)) {
      if (!entry.isFile() || !entry.name.endsWith(suffix)) continue;
      const match = CELL_FILE.exec(entry.name.slice(0, -suffix.length));
      if (!match) continue;
      const bx = Number(match[1]), by = Number(match[2]);
      if (![bx, by].every(n => Number.isInteger(n) && Math.abs(n) <= 0x07ffffff)) continue;
      cells.push({ zone, bx, by });
    }
  }
  return cells;
}

export async function listReceipts({ out, format, source }) {
  const jobs = await scanCells(join(out, '.bake', format, 'cells'), '.json');
  const reports = [];
  for (const job of jobs.sort(cellOrder)) {
    const receipt = await readJson(receiptPath(out, format, job));
    if ([1, 2, 3, 4, 5, 6, RECEIPT_VERSION].includes(receipt?.v) && receipt.source === source && receipt.zone === job.zone &&
        receipt.bx === job.bx && receipt.by === job.by && Array.isArray(receipt.tiles) &&
        receipt.tiles.every(tile => owns(job, tile))) reports.push(receipt);
  }
  return reports;
}

export const cellOrder = (a, b) => a.zone - b.zone || a.by - b.by || a.bx - b.bx;
export const tileOrder = (a, b) => a.zone - b.zone || a.level - b.level || a.y - b.y || a.x - b.x;

export function sourceKey(features, terrain, out) {
  // Relative input paths keep receipts usable after moving a workspace together.
  return JSON.stringify([relative(out, features), terrain === 'none' ? 'none' : relative(out, terrain)]);
}
