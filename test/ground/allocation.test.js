import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { serialize } from 'node:v8';
import { gunzipSync } from 'node:zlib';
import { buildAreas, buildRoads, buildTerrain, prepareWaterfront } from '../../client/ground/build.js';
import { mergeTileMeshes } from '../../client/workers/merge.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sampleAllocations } from './allocated-bytes.mjs';

const ribeira = new URL('../../data/tiles-v7/0/0/-79/319.bin.gz', import.meta.url);
const aveiro = new URL('../../data/tiles-v7/0/0/-87/211.bin.gz', import.meta.url);

async function load(path) {
  const tile = decodeTile(gunzipSync(readFileSync(path)));
  assert.equal(await prepareWaterfront(tile), true);
  return tile;
}

function build(tile, waterfrontCollision = false) {
  const opts = { level: 0, detail: 1, quality: 'high', time: 15, waterfrontCollision };
  const { meshes, waterfrontCollision: collision } = buildTerrain(tile, opts);
  return [mergeTileMeshes([...meshes, ...buildRoads(tile, opts), ...buildAreas(tile, opts)]), collision];
}

test('Ribeira bounds sampled V8 allocation across fresh geometry builds', {
  skip: !existsSync(ribeira) && 'The v7 Ribeira control tile is unavailable',
}, async t => {
  const tile = await load(ribeira);
  const run = () => build(tile);
  for (let i = 0; i < 60; i++) run();
  const { bytesPerBuild } = await sampleAllocations(run, 45);
  t.diagnostic(`${bytesPerBuild.toLocaleString('en-GB')} sampled V8 heap bytes/build (45 builds)`);
  assert.ok(bytesPerBuild <= 20_000_000, `${bytesPerBuild} bytes/build exceeds the 20 MB bound`);
});

test('alternating shoreline tiles preserves the bytes of current and earlier builds', {
  skip: (!existsSync(ribeira) || !existsSync(aveiro)) && 'The v7 Ribeira or Aveiro control tile is unavailable',
}, async () => {
  const a = await load(ribeira), b = await load(aveiro);
  const isolated = new Map([
    [a, serialize(build(a, true))],
    [b, serialize(build(b, true))],
  ]);
  const builds = [a, b, a, b, b, a].map(tile => [tile, build(tile, true)]);
  for (const [tile, output] of builds) assert.deepEqual(serialize(output), isolated.get(tile));
});
