import { cpus } from 'node:os';
import { buildBuildings } from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import * as landscape from '../../client/landscape/build.js';
import * as ocean from '../../client/ocean/build.js';
import * as props from '../../client/props/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { percentile, total } from '../shared/paired-timing.mjs';
import { readTile, referenceBuildings } from './marine-support-audit.mjs';

const controls = [
  ['Cascais, south mole', 0, -219, -211],
  ['Cascais, north mole', 0, -218, -210],
  ['Lisbon, Parque das Nações', 0, -164, -197],
  ['Lisbon, Ribeira das Naus', 0, -172, -208],
  ['Funchal, Plaza Madeira', 1, -21, -44],
];

function hostTime() {
  let busy = 0, idle = 0;
  for (const { times } of cpus()) {
    busy += times.user + times.nice + times.sys + times.irq;
    idle += times.idle;
  }
  return [busy, idle];
}

const reference = await referenceBuildings(process.argv[2]);
const modules = [reference, buildBuildings].map(build => ({
  buildings: { buildBuildings: build }, ground, props,
  plugins: { ocean: ocean.build, landscape: landscape.build },
  adjustLakeTerrain: ocean.adjustLakeTerrain, styleRuralBuildings: landscape.styleRuralBuildings,
}));
const root = process.argv[3] ?? 'data/tiles-v10';
const passes = Number(process.argv[4] ?? 36);
if (!Number.isInteger(passes) || passes < 8) throw new RangeError('Expected at least eight timing pairs');

for (const [site, zone, x, y] of controls) {
  const tile = readTile(root, zone, 0, x, y);
  if (!tile) {
    console.log(JSON.stringify({ site, skipped: 'Tile data unavailable' }));
    continue;
  }
  await Promise.all([ocean.prepare(tile), landscape.prepare(tile)]);
  const request = { zone, level: 0, x, y, detail: 1, quality: 'high', baseOnly: true };
  const samples = modules.map(() => ({ wall: [], cpu: [], buildings: [] }));
  const [busyBefore, idleBefore] = hostTime(), processBefore = process.cpuUsage();
  for (let i = -8; i < passes; i++) {
    for (const v of i % 2 === 0 ? [0, 1] : [1, 0]) {
      const input = structuredClone(tile), stages = {};
      const begin = performance.now(), cpuBegin = process.threadCpuUsage();
      await buildTilePayload(request, input, modules[v], undefined, stages, () => Promise.resolve());
      const wall = performance.now() - begin, { user, system } = process.threadCpuUsage(cpuBegin);
      if (i < 0) continue;
      samples[v].wall.push(wall);
      samples[v].cpu.push((user + system) / 1000);
      samples[v].buildings.push(stages['build.buildings']);
    }
  }
  const [busyAfter, idleAfter] = hostTime(), used = process.cpuUsage(processBefore);
  const busy = busyAfter - busyBefore, idle = idleAfter - idleBefore;
  const otherCpu = Math.max(0, busy - (used.user + used.system) / 1000) / (busy + idle);
  const results = samples.map(({ wall, cpu, buildings }) => [percentile(wall, .5), percentile(wall, .95),
    total(cpu) / cpu.length, percentile(cpu, .95), percentile(buildings, .5), percentile(buildings, .95)]);
  const pairRatios = samples[1].wall.map((wall, i) => wall / samples[0].wall[i]);
  console.log(JSON.stringify({ site, passes, otherCpu, results,
    ratios: results[1].map((n, i) => n / results[0][i]),
    pairedWallQuartiles: [.25, .5, .75].map(p => percentile(pairRatios, p)) }));
}
