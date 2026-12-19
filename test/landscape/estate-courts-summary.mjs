import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { distanceToTileBounds } from '../../client/engine/prop-lod.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import { forestPropFilter } from '../../client/landscape/plugin.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { streetScene } from './tiers1-scene.mjs';

const root = new URL('./estate-courts/', import.meta.url);
const cameraFile = new URL('./estate-court-cameras.json', import.meta.url);
const cameras = JSON.parse(readFileSync(cameraFile, 'utf8'));
const timingLine = /^([^:]+): GPU ms p50\/p95 before [\d.]+\/([\d.]+), after [\d.]+\/([\d.]+)/;

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/props/build.js?court-audit') && specifier === './estate-courts.js') {
      return next('./estate-courts.js?court-audit', context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith('/props/estate-courts.js?court-audit')) return next(url, context);
    return { format: 'module', shortCircuit: true, source: 'export function planEstateCourts() { return []; }' };
  },
});
const { buildProps: controlProps } = await import('../../client/props/build.js?court-audit');
hook.deregister();
const { buildProps } = await import('../../client/props/build.js');
const readTile = tileReader('data/tiles-v10');

function sceneTiles(camera) {
  const zone = zoneForLonLat(camera.lon, camera.lat), [e, n] = project(zone, camera.lon, camera.lat);
  const [tileX, tileY] = tileOf(0, e, n);
  const tiles = [];
  for (let x = tileX - 2; x <= tileX + 2; x++) for (let y = tileY - 2; y <= tileY + 2; y++) {
    const tile = readTile(zone, x, y);
    if (tile && distanceToTileBounds(e, n, tile) <= 600) tiles.push(tile);
  }
  return { ...camera, zone, e, n, tiles };
}

function workerBatches(camera, quality) {
  let batches = 0;
  for (const tile of sceneTiles(camera).tiles) {
    const options = { quality, detail: 1 };
    const names = builder => builder(tile, options).instances.map(batch => batch.model).sort();
    const previous = names(controlProps), current = names(buildProps);
    assert.deepEqual(current, previous, camera.name + ' ' + quality + ' worker batch keys changed');
    batches += current.length;
  }
  return batches;
}

function views(tier) {
  const run = JSON.parse(readFileSync(new URL(tier + '/all.json', root), 'utf8'));
  assert.deepEqual(run.resolution, [2560, 1440]);
  const times = new Map(run.report.flatMap(line => {
    const match = line.match(timingLine);
    return match ? [[match[1], match.slice(2).map(Number)]] : [];
  }));
  return new Map(run.cameras.map(view => {
    const { name, changed, terrainDraws, staticDraws, scatter, propCounts } = view;
    assert.ok(times.has(name), name + ' returned no GPU timing');
    const after = view.draws, before = view.before.draws;
    const draws = staticDraws.map((count, i) => count + terrainDraws + scatter[i].draws);
    const added = Object.entries(propCounts[1]).flatMap(([model, count]) => {
      const difference = count - (propCounts[0][model] ?? 0);
      return difference > 0 ? [[model, difference]] : [];
    });
    return [name, { changed, draws, staticDraws: [staticDraws[0] - before, staticDraws[1] - after],
      vegetation: [before, after], scatter: scatter.map(s => s.draws),
      timing: times.get(name), added }];
  }));
}

const high = views('high'), ultra = views('ultra');
assert.equal(high.size, cameras.length);
assert.equal(ultra.size, cameras.length);
const maxReplayDrawIncrease = Math.max(0,
  ...[...high.values(), ...ultra.values()].map(view => view.draws[1] - view.draws[0]));
const sequence = ([a, b]) => a + ' → ' + b;
const timing = view => sequence(view.timing.map(ms => ms.toFixed(3)));
const props = view => view.added.map(([model, count]) => '+' + count + ' ' + model).join(', ') || 'none';
const table = [
  '| Pose | Absolute h (m) | High GPU p95 (ms) | Ultra GPU p95 (ms) | Total draws High / Ultra | Changed pixels High / Ultra |',
  '| --- | ---: | ---: | ---: | ---: | ---: |',
];
const layers = [
  '| Pose | Unculled Props batches High / Ultra | Architecture and Props replay draws High / Ultra | Near vegetation draws High / Ultra | Landscape scatter draws High / Ultra | Additional submitted Props High / Ultra |',
  '| --- | ---: | ---: | ---: | ---: | --- |',
];
for (const camera of cameras) {
  const { name, h } = camera;
  const a = high.get(name), b = ultra.get(name);
  assert.ok(a && b, name);
  const paired = field => sequence(a[field]) + ' / ' + sequence(b[field]);
  table.push('| [' + name + '](high/' + name + '.png) · [Ultra](ultra/' + name + '.png) | ' + h.toFixed(3) +
    ' | ' + timing(a) + ' | ' + timing(b) + ' | ' + paired('draws') +
    ' | ' + a.changed.toFixed(3) + '% / ' + b.changed.toFixed(3) + '% |');
  const worker = ['high', 'ultra'].map(tier => workerBatches(camera, tier));
  layers.push('| ' + name + ' | ' + worker.join(' / ') + ' | ' +
    paired('staticDraws') + ' | ' + paired('vegetation') +
    ' | ' + paired('scatter') + ' | ' + props(a) + ' / ' + props(b) + ' |');
}

const faroCamera = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/buildings-sample-r43.json', import.meta.url), 'utf8'))
  .find(view => view.name === 'faro-alto-rodes-facades-street');
assert.ok(faroCamera, 'Missing the Faro retention control');
const faro = sceneTiles(faroCamera);
const faroDraws = ['high', 'ultra'].map(quality => {
  workerBatches(faro, quality);
  const [before, after, counts] = streetScene(faro, quality,
    tile => forestPropFilter(buildLandscape(tile, { detail: 1, quality }).data), controlProps);
  assert.equal(after.length, before.length, 'Faro replay draws changed on ' + quality);
  assert.deepEqual(counts[1], counts[0], 'Faro replay Props changed on ' + quality);
  return after.length;
});

const report = [
  '# Estate courtyards · native ANGLE replay',
  'Both arms use identical tier settings, camera poses and v10 tile inputs. The control bypasses the new courtyard placement pass. ANGLE D3D11 times 24 samples after warm-up at 2560 × 1440. The PNGs are 1280 × 720 and have matching `-before.png` controls. A changed pixel differs by at least 1/255 in one RGB channel.',
  'The native static replay contains terrain, architecture, Props and Landscape. It omits dynamic Life and Decor, production shadows and post-processing. GPU p95 here does not establish full-client frame-time limits.',
  'Bela Vista uses the original street and 150 m review poses from `buildings-sample-r49.json`. The Olivais and Aldoar cameras aim at mapped inter-block lawns. Camera altitudes are absolute.',
  table.join('\n'), layers.join('\n'),
  'Every worker tile retains its original model batch keys in both tiers. The static replay culls individual instances. ' +
    'Existing batches whose courtyard instances enter its view contribute up to ' + maxReplayDrawIncrease + ' additional replay draws. ' +
    'A live frame can have a different count because it culls instanced meshes by their aggregate bounds.',
  'The exact Faro r43 regression control compares CPU scene submissions with and without the courtyard pass. ' +
    'It retains ' + faroDraws[0] + ' High and ' + faroDraws[1] + ' Ultra architecture and Props replay draws and identical submitted Props counts, preserving the approved Faro treatment.',
  'The Bela Vista street view has a mature tree to the left and a clear central lawn and facade. The aerial view shows open and enclosed courts with scattered trees and several unplanted foreground pockets. Olivais and Aldoar show planting near inter-block paths. Individual shrubs, benches and parked cars are small at the aerial camera altitudes.',
  'Run `node test/landscape/estate-courts-angle.mjs --quality=high` and then repeat with `--quality=ultra`. Run `node test/landscape/estate-courts-summary.mjs` to refresh these tables.',
].join('\n\n');
writeFileSync(new URL('report.md', root), report + '\n');
console.log(report);
