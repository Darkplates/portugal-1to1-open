import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { ZONES } from '../../shared/geo.js';
import { buildCell } from './cell-builder.js';
import { openCopernicus, planCells } from './copernicus.js';
import { writeTerrainCell } from './terrain-store.js';

const BATCH_SIZE = 8;
const USAGE = 'Usage: node pipeline/dem/build.mjs --dem data/raw/dem --out data/terrain [--zone Z] [--cell Z/BX/BY ...] [--threads K]';

function workerLoop({ dem, out }) {
  const mosaic = openCopernicus(dem);
  parentPort.on('message', batch => {
    if (batch === null) {
      mosaic.close();
      parentPort.close();
      return;
    }
    const completed = batch.map(({ zone, bx, by }) => {
      try {
        const cell = buildCell(mosaic, zone, bx, by);
        if (!cell) return { zone, bytes: 0 };
        const { minDsm, maxDsm, minOpen, maxOpen } = cell;
        const bytes = writeTerrainCell(out, zone, bx, by, cell);
        return { zone, bytes, minDsm, maxDsm, minOpen, maxOpen };
      } catch (error) {
        throw new Error('Failed to build terrain cell ' + [zone, bx, by].join('/') + ': ' +
          error.message, { cause: error });
      }
    });
    parentPort.postMessage(completed);
  });
}

async function runWorkers(config, cells, report) {
  const workers = [];
  let next = 0;
  let completed = 0;

  function assign(worker) {
    if (next === cells.length) {
      worker.postMessage(null);
      return;
    }
    worker.postMessage(cells.slice(next, next + BATCH_SIZE));
    next = Math.min(next + BATCH_SIZE, cells.length);
  }

  try {
    await Promise.all(Array.from({ length: Math.min(config.threads, cells.length) }, () =>
      new Promise((resolveWorker, rejectWorker) => {
        const worker = new Worker(new URL(import.meta.url), {
          workerData: { dem: config.dem, out: config.out },
        });
        workers.push(worker);
        worker.on('error', rejectWorker);
        worker.on('message', results => {
          for (const result of results) report(result);
          completed += results.length;
          if (completed % 128 === 0 || completed === cells.length) {
            console.error('Terrain cells processed: ' + completed + '/' + cells.length);
          }
          assign(worker);
        });
        worker.on('exit', code => {
          if (code === 0) resolveWorker();
          else rejectWorker(new Error('Terrain worker exited with code ' + code));
        });
        assign(worker);
      }),
    ));
    if (completed !== cells.length) throw new Error('Terrain workers exited before finishing all cells');
  } catch (error) {
    await Promise.allSettled(workers.map(worker => worker.terminate()));
    throw error;
  }
}

function options() {
  const { values } = parseArgs({
    options: {
      dem: { type: 'string' },
      out: { type: 'string' },
      zone: { type: 'string' },
      cell: { type: 'string', multiple: true },
      threads: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return null;
  if (!values.dem || !values.out) throw new Error('Both --dem and --out are required');
  const threads = values.threads === undefined
    ? Math.max(1, Math.min(availableParallelism() - 1, 8))
    : Number(values.threads);
  if (!Number.isSafeInteger(threads) || threads < 1) throw new Error('--threads must be a positive integer');
  let zones = Object.keys(ZONES).map(Number);
  if (values.zone !== undefined) {
    const zone = Number(values.zone);
    if (!/^[0-4]$/.test(values.zone) || !zones.includes(zone)) throw new Error('--zone must be 0 to 4');
    zones = [zone];
  }
  const cells = values.cell && [...new Set(values.cell)].map(key => {
    if (!/^[0-4]\/(?:0|-?[1-9]\d*)\/(?:0|-?[1-9]\d*)$/.test(key)) {
      throw new Error('--cell must use Z/BX/BY with integer cell coordinates');
    }
    const [zone, bx, by] = key.split('/').map(Number);
    if (!zones.includes(zone) || [bx, by].some(n => n < -2147483648 || n > 2147483647)) {
      throw new Error('--cell is out of range or conflicts with --zone: ' + key);
    }
    return { zone, bx, by };
  });
  return { dem: resolve(values.dem), out: resolve(values.out), zones, threads, cells };
}

async function main() {
  const config = options();
  if (!config) {
    console.log(USAGE);
    return;
  }
  const start = performance.now();
  const mosaic = openCopernicus(config.dem);
  let cells;
  let pairs;
  try {
    pairs = mosaic.pairs.length;
    cells = config.cells ?? planCells(mosaic, config.zones);
  } finally {
    mosaic.close();
  }
  console.error('Planned ' + cells.length + ' cells from ' + pairs + ' DEM/WBM pairs');
  const zones = Object.fromEntries(config.zones.map(zone => [zone, {
    cells: 0, skippedOcean: 0, bytes: 0, minDsm: null, maxDsm: null, minOpen: null, maxOpen: null,
  }]));
  await runWorkers(config, cells, result => {
    const zone = zones[result.zone];
    if (!result.bytes) {
      zone.skippedOcean++;
      return;
    }
    zone.cells++;
    zone.bytes += result.bytes;
    zone.minDsm = Math.min(zone.minDsm ?? Infinity, result.minDsm);
    zone.maxDsm = Math.max(zone.maxDsm ?? -Infinity, result.maxDsm);
    zone.minOpen = Math.min(zone.minOpen ?? Infinity, result.minOpen);
    zone.maxOpen = Math.max(zone.maxOpen ?? -Infinity, result.maxOpen);
  });
  const result = {
    pairs, candidates: cells.length, threads: Math.min(config.threads, cells.length),
    cells: Object.values(zones).reduce((sum, zone) => sum + zone.cells, 0),
    bytes: Object.values(zones).reduce((sum, zone) => sum + zone.bytes, 0),
    wallSeconds: (performance.now() - start) / 1000, zones,
  };
  console.log(JSON.stringify(result, null, 2));
}

if (isMainThread) {
  try {
    await main();
  } catch (error) {
    console.error(error);
    console.error(USAGE);
    process.exitCode = 1;
  }
} else {
  workerLoop(workerData);
}
