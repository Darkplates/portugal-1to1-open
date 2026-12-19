import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { project, tileOf } from '../../shared/geo.js';
import { createTileAdapter } from '../../client/engine/render.js';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import * as heritage from '../../client/heritage/build.js';
import * as landscape from '../../client/landscape/build.js';
import * as ocean from '../../client/ocean/build.js';
import * as props from '../../client/props/build.js';
import * as sul from '../../client/landmarks/sul/index.js';
import { plans } from '../../client/landmarks/sul/w240-plans.js';
import { tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { tileAdapterContext } from '../engine/tile-adapter-fixture.mjs';
import { adapter, draw, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { percentile } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const target = new URL('./evidence/w250/', import.meta.url);
const revision = 'e1d00f5';
const directory = 'client/landmarks/sul/';
const cathedral = 'w240-cathedral.js';
const id = 'se-de-silves';
const query = '?w250-baseline';
const baselineModel = new URL(directory + cathedral + query, root).href;
const baselineIndex = new URL(directory + 'index.js' + query, root).href;

async function before(run) {
  const source = execFileSync('git', ['show', revision + ':' + directory + cathedral], { cwd: root, encoding: 'utf8' });
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === './landmarks/sul/index.js' && context.parentURL === new URL('client/plugins.js', root).href) {
        return { url: baselineIndex, shortCircuit: true };
      }
      if (specifier === './' + cathedral && context.parentURL === baselineIndex) {
        return { url: baselineModel, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      return url === baselineModel ? { source, format: 'module', shortCircuit: true } : next(url, context);
    },
  });
  try { return await run(); }
  finally { hook.deregister(); }
}

async function render() {
  const prior = await before(() => import(baselineIndex));
  const context = { THREE: adapter, settings: { quality: 'high' } };
  const views = [
    { name: 'plan', view: ([x, y, z]) => [x, -z, y], bounds: { minX: -22, maxX: 22, minY: -28, maxY: 31 },
      survey: plans[id].parts.main.rings.map(ring => ring.map(([x, z]) => [x, -z])) },
    { name: 'west-elevation', view: ([x, y, z]) => [x, y, z],
      bounds: { minX: -22, maxX: 22, minY: -5, maxY: 30 }, survey: [] },
  ];
  for (const [label, models] of [['before', prior], ['after', sul]]) {
    const model = models.createLandmark(id, context);
    try {
      console.log(label, model.levels.map(({ object }) => meshStats(object)));
      const parts = partsFor(model);
      for (const { name, view, bounds, survey } of views) {
        await writeFile(new URL(`${id}-${name}-${label}.png`, target), draw(parts, survey, view, bounds, { shaded: true }));
      }
    } finally { models.disposeLandmark(model); }
  }
}

function makeAdapter() {
  const ctx = tileAdapterContext();
  ctx.THREE = { ...ctx.THREE, Group: class extends ctx.THREE.Group {
    add(object) {
      object.parent?.remove(object);
      HEADLESS_THREE.Group.prototype.add.call(this, object);
    }
  } };
  return createTileAdapter(ctx, false);
}

async function timing() {
  const prior = await before(makeAdapter), candidate = await makeAdapter();
  assert.notEqual(prior.places.find(row => row.id === id).create, candidate.places.find(row => row.id === id).create);
  const row = sul.LANDMARKS.find(row => row.id === id);
  const [x, y] = tileOf(0, ...project(0, row.lon, row.lat));
  const key = `0/0/${x}/${y}`;
  const readTile = tileReader(new URL('data/tiles-v10/', root));
  const tile = readTile(0, x, y);
  const origin = { e: tile.originX, n: tile.originY };
  const modules = { ground, buildings, props, styleRuralBuildings: landscape.styleRuralBuildings,
    adjustLakeTerrain: ocean.adjustLakeTerrain,
    plugins: { heritage: heritage.build, landscape: landscape.build, ocean: ocean.build } };
  const request = { zone: 0, level: 0, x, y, key, time: 14.5, quality: 'high',
    landmarkIds: candidate.landmarkIds };
  const batchSize = 8, pairCount = 12;

  async function measure(renderer) {
    const inputs = Array.from({ length: batchSize }, () => structuredClone(tile));
    for (const input of inputs) await Promise.all([ocean.prepare(input), landscape.prepare(input)]);
    const cpu = process.threadCpuUsage(), wall = performance.now();
    for (const input of inputs) {
      const payload = await buildTilePayload(request, input, modules);
      const mounted = { ...payload, payload, meshes: [], instances: [] };
      // The worker is measured in full. Submit landmarks through the actual
      // tile adapter, leaving identical ground/prop GPU submissions out.
      renderer.mount(mounted, origin);
      assert.ok(mounted.node.children.some(child => child.userData.landmark === id));
      renderer.dispose(mounted);
    }
    const { user, system } = process.threadCpuUsage(cpu);
    return { cpu: (user + system) / 1000 / batchSize, wall: (performance.now() - wall) / batchSize };
  }

  try {
    const variants = [prior, candidate], samples = [[], []];
    for (let pair = -2; pair < pairCount; pair++) {
      for (const i of pair % 2 ? [1, 0] : [0, 1]) {
        const sample = await measure(variants[i]);
        if (pair >= 0) samples[i].push(sample);
      }
    }
    const stats = Object.fromEntries(['cpu', 'wall'].map(clock => {
      const [a, b] = samples.map(runs => runs.map(sample => sample[clock]));
      return [clock, { before: [.5, .95].map(p => percentile(a, p)), after: [.5, .95].map(p => percentile(b, p)),
        pairedRatio: percentile(b.map((ms, i) => ms / a[i]), .5) }];
    }));
    const report = { revision, key, quality: request.quality, time: request.time, batchSize, pairCount, stats, samples };
    await writeFile(new URL('timing.json', target), JSON.stringify(report, null, 2) + '\n');
    console.log({ revision, key, batchSize, pairCount, stats });
    assert.ok(stats.cpu.pairedRatio <= 1.10, 'first-build CPU budget exceeded');
  } finally { [prior, candidate].forEach(renderer => renderer.close()); }
}

await mkdir(target, { recursive: true });
const command = process.argv[2] ?? 'render';
await ({ render, timing })[command]();
