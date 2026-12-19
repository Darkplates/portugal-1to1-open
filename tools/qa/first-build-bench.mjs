// Paired first-build benchmark for L0 ground: every build decodes a fresh tile, so memo caches
// keyed on tile or road objects cannot hit across builds. Windows thread CPU ticks at ~15.6 ms,
// so compare the wall ratios, alternating order.
// node tools/qa/first-build-bench.mjs <baselineRoot> <candidateRoot> <tile path e.g. -79/319> [pairs=12] [edition=7]
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [baseRoot, candRoot, path, pairsArg = 12, edition = '7'] = process.argv.slice(2);
const pairs = Number(pairsArg);
if (!baseRoot || !candRoot || !path || !Number.isInteger(pairs) || pairs < 2 || !['7', '8'].includes(edition)) {
  throw new Error('Usage: first-build-bench.mjs <baselineRoot> <candidateRoot> <tile> [pairs=12] [edition=7]');
}
const bytes = gunzipSync(readFileSync(join(candRoot, `data/tiles-v${edition}/0/0`, path + '.bin.gz')));
async function load(root) {
  const imp = p => import(pathToFileURL(join(root, p)).href);
  const { decodeTile } = await imp('shared/tilecodec.js');
  const b = await imp('client/ground/build.js');
  const { prepareWaterfront } = await imp('client/ground/waterfront-source.js');
  const { mergeTileMeshes } = await imp('client/workers/merge.js');
  return async () => {
    const tile = decodeTile(bytes);
    await prepareWaterfront(tile);
    const start = process.threadCpuUsage(), t0 = performance.now();
    const opts = { level: 0, detail: 1, quality: 'high', time: 15 };
    mergeTileMeshes([...b.buildTerrain(tile, opts).meshes, ...b.buildRoads(tile, opts), ...b.buildAreas(tile, opts)]);
    const { user, system } = process.threadCpuUsage(start);
    return [(user + system) / 1000, performance.now() - t0];
  };
}
function cpuTimes() {
  let total = 0, idle = 0;
  for (const { times } of cpus()) {
    idle += times.idle;
    for (const time of Object.values(times)) total += time;
  }
  return { total, idle };
}
const runs = { base: await load(baseRoot), cand: await load(candRoot) };
for (let i = 0; i < 16; i++) { await runs.base(); await runs.cand(); }
const out = { base: { cpu: [], wall: [] }, cand: { cpu: [], wall: [] } };
const startLoad = cpuTimes();
for (let i = 0; i < pairs; i++) {
  for (const k of i % 2 ? ['cand', 'base'] : ['base', 'cand']) {
    const [c, w] = await runs[k](); out[k].cpu.push(c); out[k].wall.push(w);
  }
}
const endLoad = cpuTimes();
const loadPercent = 100 * (1 - (endLoad.idle - startLoad.idle) / (endLoad.total - startLoad.total));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const f = (k, m) => `p50 ${pct(out[k][m], .5).toFixed(2)} p95 ${pct(out[k][m], .95).toFixed(2)}`;
console.log(`v${edition} ${path}`, `${pairs} pairs, ${loadPercent.toFixed(1)}% system CPU load`,
  '| base cpu', f('base', 'cpu'), '| cand cpu', f('cand', 'cpu'),
  '| ratio p50', (pct(out.cand.cpu, .5) / pct(out.base.cpu, .5)).toFixed(3), 'p95', (pct(out.cand.cpu, .95) / pct(out.base.cpu, .95)).toFixed(3),
  '| base wall', f('base', 'wall'), '| cand wall', f('cand', 'wall'),
  '| wall ratio p50', (pct(out.cand.wall, .5) / pct(out.base.wall, .5)).toFixed(3));
