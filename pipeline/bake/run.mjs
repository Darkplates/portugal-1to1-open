import { stat } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { ZONE } from '../../shared/enums.js';
import { project, tileBounds } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { readCoastlines } from './coastline.js';
import { createEnrichmentFingerprint, SPATIAL_SOURCES } from './enrichment.js';
import { finalize } from './finalize.js';
import { bounds, overlaps } from './geometry.js';
import { cellKey, loadDependencies } from './inputs.js';
import { cellOrder, listReceipts, scanCells, sourceKey, tileIO, verifiedReceipt } from './output.js';

const USAGE = 'Usage: node pipeline/bake/run.mjs --features DIR --terrain DIR|none --out DIR ' +
  '[--enrich DIR] [--zone Z] [--bbox west,south,east,north] [--cell Z/X/Y ...] ' +
  '[--shard i/N] [--threads K] [--force] [--debug-json]';

const ZONE_LONGITUDES = {
  [ZONE.MAINLAND]: [-12, 180], [ZONE.MADEIRA]: [-20, -12], [ZONE.AZORES_W]: [-180, -30],
  [ZONE.AZORES_C]: [-30, -26.5], [ZONE.AZORES_E]: [-26.5, -20],
};

function isWithin(parent, child) {
  const path = relative(parent, child);
  return path === '' || (!path.startsWith('..\\') && !path.startsWith('../') && path !== '..' && !isAbsolute(path));
}

export function parseArgs(args) {
  const options = { threads: Math.max(1, Math.min(4, availableParallelism() - 1)),
    shard: [0, 1], force: false, format: 'bin' };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--cell') {
      const value = args[++i];
      const match = /^(\d+)\/(-?\d+)\/(-?\d+)$/.exec(value ?? '');
      const [zone, bx, by] = match?.slice(1).map(Number) ?? [];
      if (!Object.values(ZONE).includes(zone) || !Number.isSafeInteger(bx) || !Number.isSafeInteger(by)) {
        throw new Error(`Invalid L2 cell: ${value ?? ''}`);
      }
      (options.cells ??= new Set()).add(cellKey(zone, bx, by));
      continue;
    }
    if (seen.has(arg)) throw new Error(`Repeated option: ${arg}`);
    seen.add(arg);
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--force') { options.force = true; continue; }
    if (arg === '--debug-json') { options.format = 'json'; continue; }
    if (!['--features', '--terrain', '--out', '--enrich', '--zone', '--bbox', '--shard', '--threads'].includes(arg)) {
      throw new Error(`Unknown option: ${arg}`);
    }
    const value = args[++i];
    if (!value || value.startsWith('--')) throw new Error(`Missing value for ${arg}`);
    if (['--features', '--terrain', '--out', '--enrich'].includes(arg)) {
      options[arg.slice(2)] = arg === '--terrain' && value === 'none' ? value : resolve(value);
    } else if (arg === '--zone') {
      const zone = /^\d+$/.test(value) ? Number(value) : ZONE[value.toUpperCase()];
      if (!Object.values(ZONE).includes(zone)) throw new Error(`Unknown zone: ${value}`);
      options.zone = zone;
    } else if (arg === '--bbox') {
      const values = value.split(',');
      const [west, south, east, north] = values.map(Number);
      if (values.length !== 4 || values.some(v => !v.trim() || !Number.isFinite(Number(v))) ||
          west < -180 || east > 180 || south <= -90 || north >= 90 || west >= east || south >= north) {
        throw new Error(`Invalid bbox: ${value}`);
      }
      options.bbox = [west, south, east, north];
    } else if (arg === '--shard') {
      const match = /^(\d+)\/(\d+)$/.exec(value);
      const index = Number(match?.[1]), total = Number(match?.[2]);
      if (!Number.isSafeInteger(index) || !Number.isSafeInteger(total) || total < 1 || index >= total) {
        throw new Error('--shard must be i/N with 0 <= i < N');
      }
      options.shard = [index, total];
    } else {
      const threads = Number(value);
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(threads) || threads < 1) {
        throw new Error('--threads must be a positive integer');
      }
      options.threads = threads;
    }
  }
  if (!options.features || !options.terrain || !options.out) throw new Error('--features, --terrain and --out are required');
  for (const dir of [options.features, options.terrain, ...(options.enrich ? [options.enrich] : [])]) {
    if (dir !== 'none' && (isWithin(dir, options.out) || isWithin(options.out, dir))) {
      throw new Error('--out must be separate from input directories');
    }
  }
  options.source = sourceKey(options.features, options.terrain, options.out);
  return options;
}

export function shardForCell(zone, bx, by, count) {
  return hash32(zone, bx, by) % count;
}

function projectedBounds(zone, bbox) {
  let [west, south, east, north] = bbox;
  const [min, max] = ZONE_LONGITUDES[zone];
  if (east < min || west > max) return null;
  // Keep the projection near each zone's relevant longitude range. Clamp the two
  // open-ended zones to a generous margin beyond Portuguese coverage.
  west = Math.max(west, min, zone === ZONE.AZORES_W ? -34 : -180);
  east = Math.min(east, max, zone === ZONE.MAINLAND ? -5 : 180);
  if (west > east) return null;
  const points = [];
  for (let i = 0; i <= 16; i++) {
    const lon = west + (east - west) * i / 16, lat = south + (north - south) * i / 16;
    points.push(project(zone, lon, south), project(zone, lon, north),
      project(zone, west, lat), project(zone, east, lat));
  }
  const box = bounds(points);
  // The geographic edges curve in TM, so allow a small perimeter-sampling tolerance.
  return { minX: box.minX - 16, minY: box.minY - 16, maxX: box.maxX + 16, maxY: box.maxY + 16 };
}

export async function discoverCells(options) {
  const [features, terrain, sidecars, receipts] = await Promise.all([
    scanCells(options.features, '.ndjson.gz'),
    options.terrain === 'none' ? [] : scanCells(options.terrain, '.bin'),
    options.enrich ? Promise.all(SPATIAL_SOURCES.map(source =>
      scanCells(join(options.enrich, source.dir), source.suffix))) : [],
    options.out ? listReceipts(options) : [],
  ]);
  // Keep a removed sidecar-only cell in the queue once, so its obsolete tiles and credits are pruned.
  const removed = receipts.filter(receipt => receipt.sidecarOnly && receipt.tiles.length > 0);
  const files = [...features, ...terrain, ...[...sidecars.flat(), ...removed].map(({ zone, bx, by }) =>
    ({ zone, bx, by, sidecarOnly: true }))];
  const boxes = new Map();
  const cells = new Map();
  for (const cell of files) {
    const { zone, bx, by } = cell;
    const key = cellKey(zone, bx, by);
    if (options.cells && !options.cells.has(key)) continue;
    if (options.zone !== undefined && zone !== options.zone) continue;
    if (shardForCell(zone, bx, by, options.shard[1]) !== options.shard[0]) continue;
    if (options.bbox) {
      if (!boxes.has(zone)) boxes.set(zone, projectedBounds(zone, options.bbox));
      const box = boxes.get(zone);
      if (!box || !overlaps(box, tileBounds(2, bx, by))) continue;
    }
    if (!cells.has(key)) cells.set(key, cell);
  }
  return [...cells.values()].sort(cellOrder);
}

function request(worker, cell) {
  return new Promise((resolve, reject) => {
    const finish = (error, value) => {
      worker.off('message', message);
      worker.off('error', fail);
      worker.off('exit', exit);
      if (error) reject(error);
      else resolve(value);
    };
    const message = response => finish(response.error ? new Error(response.error) : null, response);
    const fail = error => finish(error);
    const exit = code => finish(new Error(`Bake worker exited with code ${code}`));
    worker.once('message', message);
    worker.once('error', fail);
    worker.once('exit', exit);
    worker.postMessage(cell);
  });
}

async function bakeJobs(options, jobs, log) {
  const workers = [];
  let next = 0, completed = 0, shared = 0, fallback = 0, fallbackReason;
  const coastlines = jobs.length ? await readCoastlines(options.features, new Set(jobs.map(job => job.zone))) : {};
  try {
    for (let i = 0; i < Math.min(options.threads, jobs.length); i++) {
      workers.push(new Worker(new URL('./worker.mjs', import.meta.url), { workerData: { ...options, coastlines } }));
    }
    await Promise.all(workers.map(async worker => {
      while (next < jobs.length) {
        const job = jobs[next++];
        try {
          const result = await request(worker, job);
          shared += result.classifier.shared;
          fallback += result.classifier.fallback;
          fallbackReason ??= result.classifier.firstFallback;
          completed++;
          log(`[bake] ${completed}/${jobs.length} cell ${cellKey(job.zone, job.bx, job.by)}: ${result.count} tiles, ${result.timeMs.toFixed(0)} ms`);
        } catch (error) {
          throw new Error(`Cell ${cellKey(job.zone, job.bx, job.by)} failed: ${error.message}`, { cause: error });
        }
      }
    }));
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
  }
  log(`[bake] Building classifications on processed cells: ${shared} shared, ${fallback} fallback` +
    (fallbackReason ? ` (${fallbackReason})` : ''));
}

export async function runBake(options, log = console.log) {
  const started = performance.now();
  if (options.help) { log(USAGE); return null; }
  for (const dir of [options.features, options.terrain]) {
    if (dir !== 'none' && !(await stat(dir)).isDirectory()) throw new Error(`Input is not a directory: ${dir}`);
  }
  const io = await tileIO(options.format);
  const { landmarks } = await loadDependencies({ terrain: 'none' }, log);
  const cells = await discoverCells(options);
  const fingerprint = options.enrich ? createEnrichmentFingerprint(options.enrich) : null;
  const jobs = [];
  let skipped = 0;
  for (const cell of cells) {
    if (fingerprint) {
      const { hash, sources } = await fingerprint.details(cell);
      cell.enrichmentHash = hash;
      cell.enrichmentSources = sources;
    }
    const receipt = !options.force && await verifiedReceipt(options.out, options.format, cell, options.source);
    const remote = receipt?.remoteCos ?? {};
    if (receipt && (fingerprint ? await fingerprint.matchesRemoteCos(remote) : !Object.values(remote).some(Boolean))) skipped++;
    else jobs.push(cell);
  }
  log(`[bake] Shard ${options.shard.join('/')}: ${jobs.length} cells queued, ${skipped} complete; terrain ${options.terrain}`);
  await bakeJobs(options, jobs, log);
  const stats = await finalize(options, io, landmarks, started, {
    cellsProcessed: jobs.length, cellsSkipped: skipped, format: options.format,
  });
  log(`[bake] Output: ${stats.tilesWritten} tiles, ${stats.bytes} bytes, ${stats.elapsedMs.toFixed(0)} ms`);
  return stats;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await runBake(parseArgs(process.argv.slice(2)));
  } catch (error) {
    console.error(`[bake] ${error.message}\n${USAGE}`);
    process.exitCode = 1;
  }
}
