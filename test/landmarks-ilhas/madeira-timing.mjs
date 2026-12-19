import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { decodeTile } from '../../shared/tilecodec.js';

const root = new URL('../../', import.meta.url);
const baseline = process.argv[2] ?? 'acc1f5d';
const batchSize = 12;

function baselineModuleUrl(path, dependencies = {}) {
  const file = new URL(path, root);
  const source = execFileSync('git', ['show', `${baseline}:${path}`], { encoding: 'utf8' });
  const local = source.replace(/from '(\.\.?\/.+?)'/g, (_, relative) =>
    'from ' + JSON.stringify(dependencies[relative] ?? new URL(relative, file).href));
  return 'data:text/javascript,' + encodeURIComponent(local);
}

const previous = {
  ...ground,
  buildTerrain: (await import(baselineModuleUrl('client/ground/terrain.js'))).buildTerrain,
  buildRoads: (await import(baselineModuleUrl('client/ground/roads.js', {
    '../landmarks/bridge-decks.js': baselineModuleUrl('client/landmarks/bridge-decks.js'),
  }))).buildRoads,
};

async function run(variant, bytes, request) {
  const tiles = Array.from({ length: batchSize }, () => decodeTile(bytes));
  const start = performance.now(), cpuStart = process.threadCpuUsage();
  for (const tile of tiles) await buildTilePayload(request, tile, { ground: variant, buildings });
  const cpu = process.threadCpuUsage(cpuStart);
  return [(performance.now() - start) / batchSize, (cpu.user + cpu.system) / (1000 * batchSize)];
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor(sorted.length / 2)] + sorted[Math.ceil(sorted.length / 2) - 1]) / 2;
}

for (const [x, y] of [[5, -33], [5, -32], [6, -32], [-19, -38], [-33, -45], [-20, -44]]) {
  const key = `1/0/${x}/${y}`;
  const bytes = gunzipSync(readFileSync(new URL(`data/tiles-v10/${key}.bin.gz`, root)));
  const request = { key, zone: 1, level: 0, x, y, quality: 'high' };
  await run(previous, bytes, request);
  await run(ground, bytes, request);
  const pairs = [];
  for (let i = 0; i < 10; i++) {
    const first = await run(i % 2 ? ground : previous, bytes, request);
    const second = await run(i % 2 ? previous : ground, bytes, request);
    pairs.push(i % 2 ? [second, first] : [first, second]);
  }
  const timing = Object.fromEntries(['wall', 'threadCpu'].map((metric, i) => [metric, {
    baselineMs: median(pairs.map(([a]) => a[i])),
    updatedMs: median(pairs.map(([, b]) => b[i])),
    pairedRatio: median(pairs.map(([a, b]) => b[i] / a[i])),
  }]));
  console.log(JSON.stringify({ key, ...timing }));
}
