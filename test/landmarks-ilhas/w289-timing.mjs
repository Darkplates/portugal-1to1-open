import { execFileSync } from 'node:child_process';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { build } from '../../client/landmarks/ilhas/build.js';
import plugin from '../../client/landmarks/ilhas/plugin.js';
import { entries } from '../../client/landmarks/ilhas/w289-registry.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { claimedTile, ctx, frame, unclaimedTile } from './w289-fixture.mjs';

const baseline = '24b1834';
const islandPath = 'client/landmarks/ilhas/';
function fromGit(file, overrides = {}) {
  const path = islandPath + file, url = new URL('../../' + path, import.meta.url);
  const source = execFileSync('git', ['show', `${baseline}:${path}`], { encoding: 'utf8' });
  const module = source.replace(/from '(\.{1,2}\/[^']+)'/g, (_, ref) =>
    'from ' + JSON.stringify(overrides[ref] ?? new URL(ref, url).href));
  return 'data:text/javascript,' + encodeURIComponent(module);
}

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b), n = sorted.length;
  return (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2;
}

async function batch(variant, request, count) {
  const { tile, modules, mounts, pluginContext } = variant;
  const wall = performance.now(), cpu = process.threadCpuUsage();
  for (let i = 0; i < count; i++) {
    const payload = await buildTilePayload(request, tile, modules);
    const group = new ctx.THREE.Group(), resources = new Set();
    for (const { id, e, n, rotationDeg, create } of mounts) {
      const x = e - tile.originX, y = n - tile.originY;
      const groundZ = sampleTerrain(tile.terrain, tile.size, x, y);
      const model = create(id, { ...pluginContext, e, n, groundZ });
      model.position.set(x, groundZ, -y);
      model.rotation.y = -rotationDeg * Math.PI / 180;
      model.traverse(mesh => {
        if (mesh.geometry) resources.add(mesh.geometry);
        if (mesh.material) resources.add(mesh.material);
      });
      group.add(model);
    }
    group.updateMatrixWorld(true);
    plugin.onTileAdded(request.key, group, payload);
    if (!group.children.every(root => root.visible)) throw new Error('Unclaimed model in mount sample');
    plugin.onTileRemoved(request.key);
    for (const object of group.children) disposeLandmark(object);
  }
  const elapsed = process.threadCpuUsage(cpu);
  return [(performance.now() - wall) / count, (elapsed.user + elapsed.system) / (count * 1000)];
}

const original = await import(fromGit('index.js', { './registry.js': fromGit('registry.js') }));
const before = { ...original, build: (await import(fromGit('build.js'))).build };
const after = { createLandmark, LANDMARKS, build };
const at = tileReader(), affected = new Set();
for (const entry of entries) {
  const { e, n } = frame(entry);
  affected.add(await at(entry.zone, e, n));
}
const pluginContext = { ...ctx, world: {}, services: {} };
plugin.init(pluginContext);
globalThis.requestIdleCallback = () => { throw new Error('Unexpected follow-up build during the first mount'); };
try {
  for (const tile of affected) {
    const { zone, x, y } = tile, key = `${zone}/0/${x}/${y}`;
    const request = { zone, level: 0, x, y, key, quality: 'high' };
    const pair = [before, after].map((variant, i) => ({ tile: i ? claimedTile(tile) : unclaimedTile(tile), pluginContext,
      modules: { ground, buildings, props, plugins: { 'landmarks-ilhas': variant.build } },
      mounts: indexLandmarks([variant]).byTile.get(key) ?? [],
    }));
    // Windows thread CPU samples are coarse. Accumulate at least 250 ms
    // of work per sample even on the sparse chapel tile.
    const count = tile.buildings.length < 20 ? 64 : 14;
    await batch(pair[0], request, count);
    await batch(pair[1], request, count);
    const results = [];
    for (let i = 0; i < 10; i++) {
      const sample = [];
      for (const side of [i % 2, 1 - i % 2]) sample[side] = await batch(pair[side], request, count);
      results.push(sample);
    }
    const stats = Object.fromEntries(['wall', 'threadCpu'].map((metric, i) => [metric, {
      beforeMs: median(results.map(sample => sample[0][i])),
      afterMs: median(results.map(sample => sample[1][i])),
      ratio: median(results.map(sample => sample[1][i] / sample[0][i])),
    }]));
    console.log(JSON.stringify({ key, sampleBuilds: count, mounts: pair.map(side => side.mounts.length), ...stats }));
  }
} finally {
  plugin.dispose();
  delete globalThis.requestIdleCallback;
}
