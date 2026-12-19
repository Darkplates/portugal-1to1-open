import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { percentile, withArchivedRevision } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
// Longer CPU batches keep the Windows thread clock's quantisation below
// the five-percent gate on the shorter river builds.
const warmups = 12, pairs = 12, batchSize = 24;

async function worker(revision) {
  const [tileWorker, codec, ground, buildings, props, ocean] = await Promise.all([
    'client/workers/tile-worker.js', 'shared/tilecodec.js', 'client/ground/build.js',
    'client/buildings/build.js', 'client/props/build.js', 'client/ocean/build.js',
  ].map(path => import(new URL(path, revision))));
  const modules = { ground, buildings, props, plugins: { ocean: ocean.build }, adjustLakeTerrain: ocean.adjustLakeTerrain };
  return {
    async fresh(bytes) {
      const tile = codec.decodeTile(bytes);
      await ocean.prepare(tile);
      return tile;
    },
    run(request, tile) {
      return tileWorker.buildTilePayload(request, tile, modules);
    },
  };
}

async function measure(candidate, baseline, name, x, y) {
  const key = `0/0/${x}/${y}`;
  const bytes = gunzipSync(readFileSync(new URL(`data/tiles-v10/${key}.bin.gz`, root)));
  const request = { key, zone: 0, level: 0, x, y, time: 15, quality: 'high', baseOnly: true };
  const variants = [baseline, candidate];
  const measurements = variants.map(() => ({ cpu: [], wall: [] }));
  for (let i = 0; i < warmups; i++) for (const variant of variants) await variant.run(request, await variant.fresh(bytes));
  for (let pair = 0; pair < pairs; pair++) for (const index of [pair % 2, 1 - pair % 2]) {
    const variant = variants[index], stats = measurements[index];
    const tiles = [];
    for (let i = 0; i < batchSize; i++) tiles.push(await variant.fresh(bytes));
    const start = process.threadCpuUsage();
    for (const tile of tiles) {
      const time = performance.now();
      await variant.run(request, tile);
      stats.wall.push(performance.now() - time);
    }
    const { user, system } = process.threadCpuUsage(start);
    stats.cpu.push((user + system) / 1000 / batchSize);
  }
  const [before, after] = measurements.map(({ cpu, wall }) => ({
    cpuP50: percentile(cpu, 0.50), cpuP95: percentile(cpu, 0.95),
    wallP50: percentile(wall, 0.50), wallP95: percentile(wall, 0.95),
  }));
  const ratios = Object.fromEntries(Object.keys(before).map(field => [field, after[field] / before[field]]));
  console.log(JSON.stringify({ name, key, buildsPerVariant: pairs * batchSize, before, after, ratios }));
}

// Archive the pre-W302 revision without disturbing other workers' edits.
await withArchivedRevision('d4fe53b', 'portugal-w302-', async baselineRoot => {
  const [candidate, baseline] = await Promise.all([worker(root), worker(baselineRoot)]);
  for (const site of [
    ['Seda at Vila Formosa', 58, -98], ['Ribeira de Seda', 58, -99],
    ['Ribeira Grande', 80, -130], ['Ribeira de Odivelas', -5, -325],
    ['Tagus at Belém', -185, -211], ['Douro at the Ribeira', -79, 319],
  ]) await measure(candidate, baseline, ...site);
});
