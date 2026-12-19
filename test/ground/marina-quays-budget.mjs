import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { percentile, total, withArchivedRevision } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const target = [
  [0, -219, -211], [0, -218, -210], [0, -219, -210], [0, -218, -211], [1, -55, -53],
];
const controls = [
  ['Belém', 38.693, -9.212], ['Ribeira', 41.141, -8.613], ['Culatra', 37.006, -7.844],
  ['Vilamoura', 37.076, -8.121], ['Lagos', 37.111, -8.673], ['Oeiras', 38.676, -9.317],
  ['Doca de Santo Amaro', 38.703, -9.177], ['Doca dos Olivais', 38.768, -9.094],
];
const paths = [
  'client/workers/tile-worker.js', 'shared/tilecodec.js', 'client/ground/build.js', 'client/ground/offshore.js',
  'client/ground/coast-source.js', 'client/buildings/build.js', 'client/props/build.js', 'client/ocean/build.js',
  'client/landscape/build.js',
];

const tilePath = (l, x, y) => new URL(`data/tiles-v10/0/${l}/${x}/${y}.bin.gz`, root);

function readTile(l, x, y) {
  const path = tilePath(l, x, y);
  if (existsSync(path)) return gunzipSync(readFileSync(path));
}

async function worker(revision) {
  const [tileWorker, codec, ground, offshore, coast, buildings, props, ocean, landscape] =
    await Promise.all(paths.map(path => import(new URL(path, revision))));
  const modules = { ground, buildings, props, plugins: { ocean: ocean.build, landscape: landscape.build },
    adjustLakeTerrain: ocean.adjustLakeTerrain, styleRuralBuildings: landscape.styleRuralBuildings };
  return {
    async fresh(bytes) {
      const tile = codec.decodeTile(bytes);
      await Promise.all([ocean.prepare(tile), landscape.prepare(tile)]);
      return tile;
    },
    run(request, tile) {
      return tileWorker.buildTilePayload(request, tile, modules);
    },
    inspect(tile) {
      return { land: offshore.renderLandcover(tile), ocean: ocean.build(tile).data,
        terrain: ground.buildTerrain(tile, { quality: 'high' }).meshes };
    },
    diagnose(tile, field) {
      const index = coast.coastForTile(tile, { raw: true })?.index;
      if (!field?.cells || !index) return 0;
      const { n, cells } = field, step = tile.size / n, sample = ground.terrainSampler(tile);
      let count = 0;
      for (let i = 0; i < n * n; i++) {
        if (cells[i * 4] !== ocean.SHELTERED) continue;
        const x = (i % n + .5) * step, y = (Math.floor(i / n) + .5) * step;
        if (sample(x, y) >= 1.3 && index.side(tile.originX + x, tile.originY + y) === 1) count++;
      }
      return count;
    },
  };
}

async function audit(baseline, candidate) {
  for (const [site, lat, lon] of controls) {
    const [e, n] = project(0, lon, lat);
    const [cx, cy] = tileOf(0, e, n);
    let tiles = 0, raisedSheltered = 0;
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) {
      const bytes = readTile(0, x, y);
      if (!bytes) continue;
      const [old, tile] = await Promise.all([baseline.fresh(bytes), candidate.fresh(bytes)]);
      const actual = candidate.inspect(tile);
      assert.deepEqual(actual, baseline.inspect(old), `${site} 0/0/${x}/${y}`);
      raisedSheltered += candidate.diagnose(tile, actual.ocean);
      tiles++;
    }
    console.log(JSON.stringify({ site, identicalTiles: tiles, raisedSheltered }));
  }
}

const hostTime = () => cpus().reduce(([busy, idle], { times }) =>
  [busy + times.user + times.nice + times.sys + times.irq, idle + times.idle], [0, 0]);

async function measure(variants, level, x, y, passes) {
  const key = `0/${level}/${x}/${y}`;
  const bytes = readTile(level, x, y);
  assert.ok(bytes, key);
  const request = { key, zone: 0, level, x, y, time: 15, quality: 'high', baseOnly: true };
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  const [busyBefore, idleBefore] = hostTime(), processBefore = process.cpuUsage();
  for (let pair = -8; pair < passes; pair++) {
    for (const i of pair % 2 === 0 ? [0, 1] : [1, 0]) {
      const tile = await variants[i].fresh(bytes);
      const start = performance.now(), cpuStart = process.threadCpuUsage();
      await variants[i].run(request, tile);
      const { user, system } = process.threadCpuUsage(cpuStart);
      if (pair < 0) continue;
      samples[i].wall.push(performance.now() - start);
      samples[i].cpu.push((user + system) / 1000);
    }
  }
  const [busyAfter, idleAfter] = hostTime(), used = process.cpuUsage(processBefore);
  const busy = busyAfter - busyBefore, idle = idleAfter - idleBefore;
  const externalCpu = Math.max(0, busy - (used.user + used.system) / 1000) / (busy + idle);
  const [before, after] = samples.map(({ cpu, wall }) => ({
    cpuMean: total(cpu) / passes, wallP50: percentile(wall, .5), wallP95: percentile(wall, .95),
  }));
  const ratios = Object.fromEntries(Object.keys(before).map(field => [field, after[field] / before[field]]));
  console.log(JSON.stringify({ key, passes, externalCpu, before, after, ratios }));
}

const passes = Number(process.argv[2] ?? 72);
assert.ok(Number.isInteger(passes) && passes >= 8);
if (target.every(address => existsSync(tilePath(...address)))) {
  await withArchivedRevision('786b520', 'portugal-w305-', async archive => {
    const [baseline, candidate] = await Promise.all([worker(archive), worker(root)]);
    await audit(baseline, candidate);
    for (const address of target) await measure([baseline, candidate], ...address, passes);
  });
} else {
  console.log('Cascais preparation benchmark skipped: requires the local v10 tile bake.');
}
