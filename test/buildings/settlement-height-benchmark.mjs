import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { buildBuildings } from '../../client/buildings/build.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { urbanCentres } from '../../client/buildings/urban-centres.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { tileOf } from '../../shared/geo.js';
import { sizes } from './fixture.js';
import { readUrbanTile, urbanAuditWindow } from './urban-audit.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const root = process.argv[2] ?? 'data/tiles-v8';
const ref = process.argv[3] ?? '3848fca';
const includePlanning = process.argv.includes('--include-planning');
const files = new Set(['./build.js', './infill.js', './urban-infill.js']);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('?baseline') && files.has(specifier)) {
      return { url: new URL(specifier, context.parentURL).href + '?baseline', shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith('?baseline')) return next(url, context);
    const file = new URL(url).pathname.split('/').at(-1);
    const source = execFileSync('git', ['show', `${ref}:client/buildings/${file}`], { encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
const baseline = {};
try {
  baseline.build = (await import('../../client/buildings/build.js?baseline')).buildBuildings;
  baseline.plan = (await import('../../client/buildings/infill.js?baseline')).planBuildingInfill;
} finally {
  hooks.deregister();
}

const percentile = (values, q) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * q) - 1];
const options = { detail: 1, quality: 'high' };
const runs = 16, buildsPerRun = 8;
const sites = [
  ['Monsaraz', 0, 128, -266], ['Baixa', 0, -172, -207], ['Boavista', 0, -83, 323], ['Coimbra', 0, -50, 116],
  ...[['Santarém', [0, -47796.54, -47804.67]], ['Glória do Ribatejo', urbanCentres[9]],
    ['Ervedosa do Douro', urbanCentres[2]]].map(([name, [z, e, n]]) => {
    const { neighbours } = urbanAuditWindow(root, { z, x: e, y: n }, 300, 352);
    return [name, z, ...tileOf(0, e, n), neighbours];
  }),
];
for (const [site, zone, x, y, neighbours] of sites) {
  if (includePlanning && !neighbours) continue;
  const tile = styleRuralBuildings(readUrbanTile(root, zone, x, y));
  const request = { ...options, neighbours };
  const plans = [baseline.plan(tile, request), planBuildingInfill(tile, request)];
  const opts = plans.map(infillPlan => ({ ...request, infillPlan }));
  const builders = [baseline.build, buildBuildings];
  const meshes = builders.map((build, i) => build(tile, opts[i]));
  const requests = includePlanning ? builders.map(build => () => build(tile, request)) :
    builders.map((build, i) => () => build(tile, opts[i]));
  if (['Baixa', 'Boavista', 'Coimbra'].includes(site)) assert.deepEqual(meshes[0], meshes[1]);
  assert.deepEqual(plans[0].map(b => b.id), plans[1].map(b => b.id));
  const wall = [[], []], cpu = [[], []], wallRatio = [], cpuRatio = [];
  for (let run = -10; run < runs; run++) {
    const elapsed = [], thread = [], count = run < 0 ? 1 : buildsPerRun;
    for (const i of run % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now(), usage = process.threadCpuUsage();
      for (let j = 0; j < count; j++) requests[i]();
      const { user, system } = process.threadCpuUsage(usage);
      elapsed[i] = (performance.now() - start) / count;
      thread[i] = (user + system) / (1000 * count);
    }
    if (run < 0) continue;
    for (const i of [0, 1]) {
      wall[i].push(elapsed[i]);
      cpu[i].push(thread[i]);
    }
    wallRatio.push(elapsed[1] / elapsed[0]);
    if (thread[0]) cpuRatio.push(thread[1] / thread[0]);
  }
  const quantiles = arrays => arrays.map(a => [.5, .95].map(q => +percentile(a, q).toFixed(3)));
  console.log(JSON.stringify({ site, zone, x, y, includePlanning, runs, buildsPerRun, geometry: meshes.map(sizes),
    inferred: plans[1].length, adjustedInfill: plans[1].filter((b, i) => b.height !== plans[0][i].height).length,
    wall: quantiles(wall), cpu: quantiles(cpu), wallPairedRatio: percentile(wallRatio, .5),
    cpuPairedRatio: percentile(cpuRatio, .5) }));
}
