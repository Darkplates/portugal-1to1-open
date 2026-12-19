import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { serialize } from 'node:v8';
import { buildBuildings } from '../../client/buildings/build.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { sizes } from './fixture.js';
import { readUrbanTile } from './urban-audit.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const root = process.argv[2] ?? 'data/tiles-v8';
const ref = process.argv[3] ?? 'c87b005';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('?baseline') && specifier === './settlement-heights.js') {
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
let baseline;
try {
  baseline = (await import('../../client/buildings/build.js?baseline')).buildBuildings;
} finally {
  hooks.deregister();
}

const controls = [
  ['Baixa', 0, -172, -207], ['Boavista', 0, -83, 323], ['Coimbra', 0, -50, 116],
  ['Funchal Sé', 1, -20, -44], ['Funchal Avenida Arriaga', 1, -21, -44],
];
const shots = JSON.parse(readFileSync('tools/qa/cameras/wave29-W174.json'));
const sites = [...controls, ...shots.map(({ name, lat, lon }) => {
  const zone = zoneForLonLat(lon, lat);
  return [name, zone, ...tileOf(0, ...project(zone, lon, lat))];
})];
const percentile = (values, q) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * q) - 1];
const rounded = value => +value.toFixed(3);
const digest = value => createHash('sha256').update(serialize(value)).digest('hex');
const runs = 16, buildsPerRun = 8;
const opts = { detail: 1, quality: 'high' };
for (const [site, zone, x, y] of sites) {
  const tile = styleRuralBuildings(readUrbanTile(root, zone, x, y));
  const builders = [baseline, buildBuildings];
  const meshes = builders.map(build => build(tile, opts));
  const control = controls.some(([name]) => name === site);
  if (control) {
    assert.deepEqual(meshes[0], meshes[1]);
    for (const detail of [0, 2]) assert.deepEqual(...builders.map(build => build(tile, { ...opts, detail })));
  }
  const wall = [[], []], cpu = [[], []], wallRatio = [], cpuRatio = [];
  for (let run = -10; run < runs; run++) {
    const count = run < 0 ? 1 : buildsPerRun;
    for (const i of run % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now(), usage = process.threadCpuUsage();
      for (let j = 0; j < count; j++) builders[i](tile, opts);
      const { user, system } = process.threadCpuUsage(usage);
      if (run < 0) continue;
      wall[i].push((performance.now() - start) / count);
      cpu[i].push((user + system) / (1000 * count));
    }
    if (run < 0) continue;
    wallRatio.push(wall[1][run] / wall[0][run]);
    if (cpu[0][run]) cpuRatio.push(cpu[1][run] / cpu[0][run]);
  }
  const quantiles = arrays => arrays.map(a => [.5, .95].map(q => rounded(percentile(a, q))));
  console.log(JSON.stringify({ site, zone, x, y, runs, buildsPerRun, geometry: meshes.map(sizes), hashes: meshes.map(digest),
    wall: quantiles(wall), cpu: quantiles(cpu), pairedWall: rounded(percentile(wallRatio, .5)),
    pairedCpu: rounded(percentile(cpuRatio, .5)) }));
}
