import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { buildBuildings } from '../../client/buildings/build.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { project, tileOf } from '../../shared/geo.js';
import { readUrbanTile } from './urban-audit.mjs';
import { sizes } from './fixture.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const ref = '11662b2';
const files = new Set(['build.js', 'infill.js']);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('?baseline') && files.has(specifier.slice(2))) {
      return { url: new URL(specifier, context.parentURL).href + '?baseline', shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith('?baseline')) return next(url, context);
    const file = new URL(url).pathname.split('/').at(-1);
    const source = execFileSync('git', ['show', ref + ':client/buildings/' + file], { encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
const { buildBuildings: baseline } = await import('../../client/buildings/build.js?baseline');
hooks.deregister();

const percentile = (values, q) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * q) - 1];
const options = { detail: 1, level: 0, quality: 'high' };
const root = process.argv[2] ?? 'data/tiles-v8';
const runs = 20, buildsPerRun = 12;
for (const [site, coords] of [['Santarém', [-94, -94]], ['Baixa', tileOf(0, ...project(0, -9.13868, 38.71054))]]) {
  const tile = styleRuralBuildings(readUrbanTile(root, 0, ...coords));
  const before = baseline(tile, options), after = buildBuildings(tile, options);
  if (site === 'Baixa') assert.deepEqual(before, after);
  const times = [[], []], cpu = [[], []], ratios = [], cpuRatios = [];
  const planners = [baseline, buildBuildings];
  for (let run = -10; run < runs; run++) {
    const measured = [], thread = [];
    const builds = run < 0 ? 1 : buildsPerRun;
    for (const index of run % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now();
      const usage = process.threadCpuUsage();
      for (let i = 0; i < builds; i++) planners[index](tile, options);
      const { user, system } = process.threadCpuUsage(usage);
      measured[index] = (performance.now() - start) / builds;
      thread[index] = (user + system) / (1000 * builds);
    }
    if (run < 0) continue;
    times[0].push(measured[0]);
    times[1].push(measured[1]);
    ratios.push(measured[1] / measured[0]);
    cpu[0].push(thread[0]);
    cpu[1].push(thread[1]);
    if (thread[0] > 0) cpuRatios.push(thread[1] / thread[0]);
  }
  console.log(JSON.stringify({ site, coords, runs, buildsPerRun,
    mapped: tile.buildings.length, added: planBuildingInfill(tile).length,
    before: sizes(before), after: sizes(after),
    medianMs: times.map(values => percentile(values, .5)), p95Ms: times.map(values => percentile(values, .95)),
    medianPairedRatio: percentile(ratios, .5), cpuMedianMs: cpu.map(values => percentile(values, .5)),
    cpuP95Ms: cpu.map(values => percentile(values, .95)), cpuMedianPairedRatio: percentile(cpuRatios, .5) }));
}
