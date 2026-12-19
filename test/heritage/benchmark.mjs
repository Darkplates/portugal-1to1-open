import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { build } from '../../client/heritage/build.js';
import { selection, SITES } from '../../client/heritage/sites.js';
import * as props from '../../client/props/build.js';
import { decodeTile } from '../../shared/tilecodec.js';

const root = process.argv[2] ?? 'data/tiles-v2';
const quality = process.argv[3] ?? 'high';
const variants = [
  { ground, buildings, props },
  { ground, buildings, props, plugins: { heritage: build } },
];
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const measure = async (rows, modules) => {
  const start = performance.now();
  const results = [];
  for (const tile of rows) {
    results.push(await buildTilePayload({ ...tile, quality, key: `${tile.zone}/${tile.level}/${tile.x}/${tile.y}`,
      landmarkIds: tile.buildings.map(b => b.landmark).filter(Boolean) }, tile, modules));
  }
  return { elapsed: performance.now() - start, results };
};
const total = (rows, selector) => rows.reduce((sum, item) => sum + selector(item), 0);
const triangles = rows => total(rows, row => total(row.meshes, mesh => mesh.indices.length / 3));
const bytes = rows => total(rows, row => total(transferables(row), buffer => buffer.byteLength));
const batches = rows => total(rows, row => row.meshes.length);
for (const site of SITES) {
  const { zone, coordinates } = selection(site, 0);
  const input = coordinates.map(([x, y]) =>
    decodeTile(gunzipSync(readFileSync(`${root}/${zone}/0/${x}/${y}.bin.gz`))));
  const timings = [[], []], kitTimes = [];
  let first, last;
  for (let i = 0; i < 17; i++) {
    const order = i % 2 ? [1, 0] : [0, 1];
    for (const index of order) {
      const { elapsed, results } = await measure(input, variants[index]);
      if (i >= 4) timings[index].push(elapsed);
      if (index === 0) first = results;
      else last = results;
    }
    const now = performance.now();
    input.forEach(tile => build(tile, { quality }));
    if (i >= 4) kitTimes.push(performance.now() - now);
  }
  const histogram = {};
  for (const row of last) {
    const { triangles = {}, counts = {}, omitted = 0, coarseWalls = false } = row.plugins.heritage ?? {};
    for (const [type, count] of Object.entries(counts)) {
      const stat = histogram[type] ?? (histogram[type] = { count: 0, triangles: 0 });
      stat.count += count;
      stat.triangles += triangles[type];
    }
    if (omitted || coarseWalls) console.log({ tile: row.key, omitted, coarseWalls });
  }
  console.log(site.name, quality, `${input.length} L0`, {
    before: { ms: +median(timings[0]).toFixed(2), triangles: triangles(first), batches: batches(first), bytes: bytes(first) },
    after: { ms: +median(timings[1]).toFixed(2), triangles: triangles(last), batches: batches(last), bytes: bytes(last) },
    kitMs: +median(kitTimes).toFixed(2),
    elementTotals: histogram,
  });
}
