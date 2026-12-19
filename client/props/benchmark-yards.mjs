import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { cpus } from 'node:os';
import { auditThree } from '../render/program-audit.mjs';
import { YARD_FIXTURES, yardFixture } from '../../test/props/yard-fixtures.mjs';
import { buildProps } from './build.js';
import { createPropModels } from './models.js';
import { planYardProps } from './yards.js';

const root = new URL('../../', import.meta.url);
const propsRoot = new URL('./', import.meta.url).href;
const baseline = process.argv[2] ?? '98b2b5d';
const marker = '?yardBenchmarkBaseline';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const resolved = next(specifier, context);
    if (context.parentURL?.endsWith(marker) && resolved.url.startsWith(propsRoot)) resolved.url += marker;
    return resolved;
  },
  load(url, context, next) {
    if (!url.startsWith(propsRoot) || !url.endsWith(marker)) return next(url, context);
    const path = url.slice(root.href.length, -marker.length);
    const source = execFileSync('git', ['show', `${baseline}:${path}`],
      { cwd: root, encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
const [before, beforeModels] = await Promise.all([import('./build.js' + marker), import('./models.js' + marker)]);
hooks.deregister();

class BufferGeometry extends auditThree.BufferGeometry {
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
}
const catalogues = [beforeModels.createPropModels, createPropModels].map(create =>
  create({ THREE: { ...auditThree, BufferGeometry } }));
const percentile = (values, p) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * p) - 1];
const quantiles = values => [.50, .95].map(p => +percentile(values, p).toFixed(3));
const cpuSnapshot = () => cpus().reduce(([idle, total], { times }) =>
  [idle + times.idle, total + Object.values(times).reduce((a, b) => a + b)], [0, 0]);
for (const name of Object.keys(YARD_FIXTURES)) {
  const fixture = yardFixture(name);
  if (!fixture) {
    console.log(name, 'v8 tile unavailable');
    continue;
  }
  const { tile, opts } = fixture;
  const run = [before.buildProps, buildProps].map(build => () => build(tile, opts));
  for (let i = 0; i < 32; i++) for (const build of i % 2 ? run.toReversed() : run) build();
  const results = run.map((build, variant) => {
    const { instances } = build();
    return { draws: instances.length, triangles: instances.reduce((total, { model, matrices }) =>
      total + catalogues[variant][model].geometry.attributes.position.values[0].length / 9 * matrices.length / 16, 0),
    wall: [], cpu: [] };
  });
  const batchSize = 64;
  const [idle0, total0] = cpuSnapshot();
  for (let i = 0; i < 24; i++) for (const variant of i % 2 ? [1, 0] : [0, 1]) {
    const start = performance.now(), cpuStart = process.threadCpuUsage();
    for (let j = 0; j < batchSize; j++) run[variant]();
    const elapsed = process.threadCpuUsage(cpuStart);
    results[variant].wall.push((performance.now() - start) / batchSize);
    results[variant].cpu.push((elapsed.user + elapsed.system) / (1000 * batchSize));
  }
  const [idle1, total1] = cpuSnapshot();
  const plots = planYardProps(tile, opts).filter(entry => entry.model.startsWith('horta-')).length;
  console.log(name, { plots, hostCpuPct: +(100 * (1 - (idle1 - idle0) / (total1 - total0))).toFixed(1) });
  for (const [i, { draws, triangles, wall, cpu }] of results.entries()) {
    console.log(i === 0 ? baseline : 'workspace', { draws, triangles, wall: quantiles(wall), cpu: quantiles(cpu) });
  }
  const [a, b] = results;
  const ratio = (value, base) => +(value / base).toFixed(3);
  console.log('workspace/baseline ratios', { draws: ratio(b.draws, a.draws), triangles: ratio(b.triangles, a.triangles),
    wallMedianPaired: +percentile(b.wall.map((ms, i) => ms / a.wall[i]), .5).toFixed(3),
    cpuMedianPaired: +percentile(b.cpu.flatMap((ms, i) => a.cpu[i] ? [ms / a.cpu[i]] : []), .5).toFixed(3),
    wallP95: ratio(percentile(b.wall, .95), percentile(a.wall, .95)),
    cpuP95: ratio(percentile(b.cpu, .95), percentile(a.cpu, .95)) });
}
