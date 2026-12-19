import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildBuildings } from '../../client/buildings/build.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { urbanCentres } from '../../client/buildings/urban-centres.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { tileOf } from '../../shared/geo.js';
import { sizes } from './fixture.js';
import { measureCoverage } from './infill-audit.mjs';
import { urbanAuditWindow } from './urban-audit.mjs';

const ref = '4397ceb';
const root = process.argv[2] ?? 'data/tiles-v8';
const sites = [
  ['Glória do Ribatejo', urbanCentres[9]],
  ['Ervedosa do Douro', urbanCentres[2]],
  ['Murtosa', urbanCentres[13]],
  ['Caria', urbanCentres[11]],
  ['Santarém', [0, -47796.54, -47804.67, 2]],
  ['Cartaxo', [0, -56456.60, -56009.26, 1]],
  ['Torres Novas', [0, -34969.70, -20864.98, 1]],
];
const percentile = (values, q) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * q) - 1];

async function loadBaseline() {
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
      const source = execFileSync('git', ['show', ref + ':client/buildings/' + file], { encoding: 'utf8' });
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    const { buildBuildings } = await import('../../client/buildings/build.js?baseline');
    const { planBuildingInfill } = await import('../../client/buildings/infill.js?baseline');
    return { buildBuildings, planBuildingInfill };
  } finally {
    hooks.deregister();
  }
}

function counts(window, plan) {
  const houses = window.tiles.flatMap(tile => plan(tile, { neighbours: window.neighbours })
    .map(building => ({ tile, building })));
  const levels = houses.map(({ building }) => building.levels);
  return {
    coverage: measureCoverage(window, houses).coverage,
    houses: levels.length,
    oneStorey: levels.filter(n => n === 1).length,
    medianStoreys: percentile(levels, .5),
    maxStoreys: Math.max(...levels),
    yards: houses.filter(({ building }) => building.userData.yard).length,
  };
}

function benchmark(tile, neighbours, baseline) {
  const opts = { detail: 1, quality: 'high', neighbours };
  const builders = [baseline, buildBuildings];
  const runs = 20, buildsPerRun = 8;
  const times = [[], []], cpu = [[], []], ratios = [], cpuRatios = [];
  for (let run = -10; run < runs; run++) {
    const wall = [], thread = [];
    const builds = run < 0 ? 1 : buildsPerRun;
    for (const index of run % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now(), usage = process.threadCpuUsage();
      for (let i = 0; i < builds; i++) builders[index](tile, opts);
      const { user, system } = process.threadCpuUsage(usage);
      wall[index] = (performance.now() - start) / builds;
      thread[index] = (user + system) / (1000 * builds);
    }
    if (run < 0) continue;
    for (const index of [0, 1]) {
      times[index].push(wall[index]);
      cpu[index].push(thread[index]);
    }
    ratios.push(wall[1] / wall[0]);
    cpuRatios.push(thread[1] / thread[0]);
  }
  return {
    tile: [tile.zone, tile.x, tile.y], runs, buildsPerRun,
    geometry: builders.map(build => sizes(build(tile, opts))),
    wallP50: times.map(values => percentile(values, .5)),
    wallP95: times.map(values => percentile(values, .95)),
    wallPairedRatio: percentile(ratios, .5),
    cpuP50: cpu.map(values => percentile(values, .5)),
    cpuP95: cpu.map(values => percentile(values, .95)),
    cpuPairedRatio: percentile(cpuRatios, .5),
  };
}

async function main() {
  const baseline = await loadBaseline();
  for (const [site, [z, x, y, rank]] of sites) {
    const window = urbanAuditWindow(root, { z, x, y }, 300, 352);
    const [tx, ty] = tileOf(0, x, y);
    assert.ok(window.tiles.some(t => t.x === tx && t.y === ty), `Missing ${site} tile under ${root}`);
    const before = counts(window, baseline.planBuildingInfill), after = counts(window, planBuildingInfill);
    if (rank > 0) assert.ok(after.coverage >= before.coverage, `${site} lost coverage`);
    if (rank === 2) assert.ok(after.medianStoreys >= before.medianStoreys, `${site} lost storeys`);
    const tile = styleRuralBuildings(window.tiles.find(t => t.x === tx && t.y === ty));
    const timing = (site === 'Glória do Ribatejo' || rank === 2) && !process.argv.includes('--audit-only')
      ? benchmark(tile, window.neighbours, baseline.buildBuildings) : undefined;
    console.log(JSON.stringify({ site, rank, before, after, timing }));
  }
}

if (!process.env.NODE_TEST_CONTEXT && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
