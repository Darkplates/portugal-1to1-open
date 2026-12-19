import assert from 'node:assert/strict';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { buildBuildings } from '../../client/buildings/build.js';
import { measurePairedRound, percentile, total, withArchivedRevision } from '../shared/paired-timing.mjs';
import { denseTile, sizes } from './fixture.js';

const BUILDINGS_BASELINE = '3c81b0d9909208c0aa35538b4711f8e54b7411aa';
const wallRatioLimit = 1.055;
const cpuRatioFloor = 1.02;
const batchSize = 8;
const pairCount = 16;
const warmBuilds = 25;

const rounded = (number, places = 2) => Number(number.toFixed(places));

function median(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function historicalTimings(run, tile) {
  const start = performance.now();
  const meshes = run(tile);
  const coldMs = performance.now() - start;
  const times = [];
  for (let i = 0; i < warmBuilds; i++) {
    const t = performance.now();
    run(tile);
    if (i >= 5) times.push(performance.now() - t);
  }
  return {
    ...sizes(meshes),
    coldMs: rounded(coldMs),
    medianMs: rounded(median(times)),
    p95Ms: rounded(percentile(times, 0.95)),
    maxMs: rounded(Math.max(...times)),
  };
}

function summarize({ wall, cpu }) {
  return {
    wallMedianMs: rounded(median(wall)),
    wallP95Ms: rounded(percentile(wall, 0.95)),
    cpuMeanMs: rounded(total(cpu) / cpu.length),
    cpuBatchP50Ms: rounded(percentile(cpu, 0.50)),
    cpuBatchP95Ms: rounded(percentile(cpu, 0.95)),
  };
}

async function pairedTimings(reference, candidate, slowdown) {
  const variants = [reference, candidate];
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  const injection = { fraction: slowdown / 100, target: 0, spent: 0 };
  let wallRatio, cpuRatio, firstWallRatio;
  for (let round = 0; round < 3; round++) {
    await measurePairedRound(variants, samples, { batchSize, pairCount, injection });
    const [before, after] = samples;
    wallRatio = median(after.wall) / median(before.wall);
    cpuRatio = total(after.cpu) / total(before.cpu);
    assert.ok(Number.isFinite(wallRatio) && Number.isFinite(cpuRatio) && cpuRatio > 0,
      'Paired builds must record elapsed time and thread CPU time');
    if (round === 0) {
      firstWallRatio = wallRatio;
      if (wallRatio < 1.02 && cpuRatio < 1.055) break;
    }
    if (round === 1) {
      if (wallRatio < 1.04 && cpuRatio < 1.04) break;
      const recent = samples.map(({ wall }) => median(wall.slice(-pairCount * batchSize)));
      if (wallRatio > 1.075 && cpuRatio > 1.04 &&
          firstWallRatio > wallRatioLimit && recent[1] / recent[0] > wallRatioLimit) break;
    }
  }
  return {
    baseline: BUILDINGS_BASELINE,
    batchSize,
    buildsPerVariant: samples[0].wall.length,
    wallRatio: rounded(wallRatio, 4),
    cpuRatio: rounded(cpuRatio, 4),
    wallRatioLimit,
    cpuRatioFloor,
    requestedSlowdownPercent: slowdown,
    addedWallPercent: slowdown ? rounded(slowdown * injection.spent / injection.target) : 0,
    reference: summarize(samples[0]),
    candidate: summarize(samples[1]),
    regression: wallRatio > wallRatioLimit && cpuRatio > cpuRatioFloor,
  };
}

async function measure() {
  const slowdown = Number(process.env.PORTUGAL_BUILDINGS_SLOWDOWN ?? 0);
  assert.ok(Number.isFinite(slowdown) && slowdown >= 0 && slowdown <= 100,
    'PORTUGAL_BUILDINGS_SLOWDOWN must be a percentage from 0 to 100');
  const tile = denseTile();
  const opts = { detail: 1 };
  const run = tile => buildBuildings(tile, opts);
  const historical = historicalTimings(run, tile);
  const timing = await withArchivedRevision(BUILDINGS_BASELINE, 'portugal-buildings-', async root => {
    const { buildBuildings: referenceBuild } = await import(new URL('client/buildings/build.js', root));
    const before = tile => referenceBuild(tile, opts);
    for (let i = 0; i <= warmBuilds; i++) before(tile);
    const freshTile = () => tile;
    return pairedTimings({ freshTile, run: before }, { freshTile, run }, slowdown);
  });
  const failures = [];
  if (historical.triangles > 120_000) failures.push('triangles');
  if (historical.groups > 4) failures.push('groups');
  if (timing.regression) failures.push('timing');
  return { node: process.version, buildings: tile.buildings.length, ...historical, timing, failures };
}

if (isMainThread) {
  const worker = new Worker(new URL(import.meta.url));
  worker.on('message', result => {
    console.log(JSON.stringify(result, null, 2));
    if (result.failures.length) process.exitCode = 1;
  });
} else parentPort.postMessage(await measure());
