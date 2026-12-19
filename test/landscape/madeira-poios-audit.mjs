import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { measurePairedRound, percentile, withArchivedRevision } from '../shared/paired-timing.mjs';
import * as build from '../../client/landscape/build.js';
import * as models from '../../client/landscape/models.js';
import * as plugin from '../../client/landscape/plugin.js';

const root = new URL('../../', import.meta.url);
const quality = 'high';
const cameraFile = JSON.parse(readFileSync(new URL('tools/qa/cameras/infra-w35.json', root)));
const tour = JSON.parse(readFileSync(new URL('tools/qa/cameras/tour-national.json', root)));
const cameras = [...cameraFile.filter(({ name }) => name.startsWith('madeira-socalcos-')),
  ...tour.filter(({ name }) => ['pinhao', 'sete-cidades', 'sintra-overcast', 'evora-montado'].includes(name))];

function readTile(zone, x, y) {
  const file = new URL(`data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`, root);
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : null;
}

function summary(api, entries, observer) {
  const catalogue = api.modelData();
  const { triangles, draws, groups } = api.planScatter(entries, observer, quality, catalogue);
  const counts = Object.fromEntries(Object.entries(api.MODEL)
    .filter(([, id]) => groups[id].length)
    .map(([name, id]) => [name, groups[id].length]));
  return { triangles, draws, counts };
}

function timing(values) {
  return [percentile(values, 0.5), percentile(values, 0.95)].map(value => Number(value.toFixed(3)));
}

const sites = [['Câmara de Lobos', 1, -32, -42], ['Dense banana', 1, -30, -43], ['Estreito', 1, -38, -39],
  ['Funchal', 1, -20, -44], ['Porto Moniz', 1, -66, 0], ['Seixal, São Vicente', 1, -55, -8]];

async function main() {
  await withArchivedRevision(process.argv[2] ?? '2e555f6', 'portugal-poios-', async baseline => {
    const old = {};
    for (const name of ['build', 'models', 'plugin']) {
      Object.assign(old, await import(new URL(`client/landscape/${name}.js`, baseline)));
    }
    const variants = [old, { ...build, ...models, ...plugin }];
    for (const [site, zone, x, y] of sites) {
      const tile = readTile(zone, x, y);
      if (!tile) continue;
      const runs = variants.map(api => ({ freshTile: () => tile, run: () => api.build(tile, { quality }) }));
      for (let i = 0; i < 12; i++) for (const run of runs) run.run();
      const samples = variants.map(() => ({ cpu: [], wall: [] }));
      await measurePairedRound(runs, samples, { batchSize: 16, pairCount: 15 });
      const measurements = samples.map(({ cpu, wall }) => ({ cpuMs: timing(cpu), wallMs: timing(wall) }));
      const pairedRatio = percentile(samples[1].cpu.map((value, i) => value / samples[0].cpu[i])
        .filter(Number.isFinite), 0.5);
      const counts = variants.map(api => Object.fromEntries(api.build(tile, { quality }).data.groups
        .map(({ model, values }) => [Object.keys(api.MODEL)[model], values.length / api.STRIDE])));
      console.log(site, JSON.stringify({ measurements, pairedRatio, counts }));
    }
    for (const { name, lat, lon, h } of cameras) {
      const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat), [x, y] = tileOf(0, e, n);
      const loaded = [];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const tile = readTile(zone, x + dx, y + dy);
        if (tile) loaded.push(tile);
      }
      if (!loaded.length) continue;
      const entries = variants.map(api => loaded.map(tile => api.build(tile, { quality }).data).filter(Boolean));
      const control = zone !== 1;
      if (control) assert.deepEqual(entries[1], entries[0], name);
      console.log(name, JSON.stringify({ tiles: loaded.length, identical: control,
        scatter: variants.map((api, i) => summary(api, entries[i], { zone, e, n, h })) }));
    }
  });
}

if (!process.env.NODE_TEST_CONTEXT) await main();
