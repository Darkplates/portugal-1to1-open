import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildTerrain } from '../../client/ground/terrain.js';
import * as landscape from '../../client/landscape/build.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { CLIFF_ROCK } from '../../client/landscape/cliff-lithology.js';
import { coastalShards, prepareCoastalSurvey } from '../../client/landscape/coastal-survey.js';
import { measureCliffs, readCliffTiles } from '../../client/landscape/lithology-audit.mjs';
import { buildTilePayload, prepareTileBuilders } from '../../client/workers/tile-worker.js';
import { LC, ZONE } from '../../shared/enums.js';
import { createRegionalData } from '../../shared/regional-data.js';
import { emptyTile } from '../../shared/tilecodec.js';

const controls = [
  // Pool cuts (OSM ways) 472516604, 1329842940, 1329842941, 1330484969, 1530202308, 1530202311,
  // 1560001226, 1560001233, 1560235555, 1560235558, 1560235569, 1560235570.
  ['Marinha', 37.0893, -8.4135, '9f79248c052d922f86ed0b28ffc47607069386ad3676e7f8710332f63436d0e4'],
  // Pool cuts (OSM ways) 223054764, 1330469807, 1330469854, 1330469855, 1330469856, 1330469863,
  // 1330473452, 1330473453, 1330484969, 1330489042, 1560001226, 1560001233, 1560235555, 1560235558.
  ['Benagil', 37.0872, -8.4237, '8f39110cf1ba5147508a6be33d70c6f23fb1e5979af8805a52e6ac01c663ba12'],
  // Pool cuts (OSM ways) 563285433, 1420903928, 1421049850.
  ['Peniche', 39.361, -9.405, 'a2d40eea84a2d1cbf625d9e61aabda8a35feeb4c51fd6d49682f9ccd3e403840'],
  // Pool cuts (OSM ways) 616753561, 616753765, 616754345, 776858355, 987876827, 987876828, 987876829,
  // 987876835, 987876836, 987876837, 987876838, 987876839, 987876840, 988766693, 988766702, 990836464,
  // 990836465, 990836466, 990836469, 990836470, 990836472, 990836473, 990836475, 990836476, 990836477,
  // 990836510, 1511056948, 1521914939, 1521914940, 1521914941, 1521914942, 1521914943, 1521914944,
  // 1521914945, 1521914946, 1521914947, 1521914948, 1521914950, 1521914951, 1521914952, 1521914954,
  // 1521914956, 1521914958, 1521914962, 1521914964, 1521914966, 1521914968.
  ['Piedade', 37.0808, -8.6687, 'f8c64af6640f44d81190cd4036f967b45ec4fe288c98841135bae2d389873234'],
];
// High ground just outside national beach outlines previously fell to 0.56 m.
const highShoulders = new Map([
  ['-52/-560', [44, 152]], // Benagil, 36.10 m in the live terrain
  ['-95/-561', [236, 452]], // Piedade, 45.38 m in the live terrain
]);

const disk = url => readFile(url, 'utf8');

test('preloaded shards reproduce the expected cliff buffers byte for byte', async t => {
  // W326 updates Marinha and Piedade for detached stack relief and wet facets.
  // The regional survey still loads the same inputs. Its unsupported shelf
  // cuts now seat against the rendered ground outside the authored sectors.
  // The beach padding preserves the high shoulders at Benagil and Piedade.
  const loader = createRegionalData({ read: disk });
  for (const [site, lat, lon, expected] of controls) await t.test(site, async t => {
    const tiles = readCliffTiles(8, lat, lon, 0), hash = createHash('sha256');
    if (!tiles.length) return t.skip('The v8 coastal fixture tiles are unavailable');
    for (const tile of tiles) {
      assert.equal(await prepareCoastalSurvey(tile, undefined, loader), true);
      const { meshes } = buildTerrain(tile);
      const shards = coastalShards(tile, loader);
      assert.ok(shards);
      const patch = buildCliffPatch(meshes[0], tile, 'high', undefined, shards);
      hash.update(JSON.stringify([tile.x, tile.y, patch?.faces.map(face => [face.rock, face.cutTriangles])]));
      if (!patch) continue;
      const shoulder = highShoulders.get(`${tile.x}/${tile.y}`);
      if (shoulder) {
        const [x, y] = shoulder;
        const sample = 3 * (y / 4 * 129 + x / 4) + 1;
        assert.ok(Math.abs(patch.ground.positions[sample] - meshes[0].positions[sample]) < 0.25);
      }
      for (const batch of [patch.ground, ...patch.faces]) for (const key of ['positions', 'normals', 'indices', 'uv', 'colors']) {
        const array = batch[key];
        if (array) hash.update(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
      }
    }
    assert.equal(hash.digest('hex'), expected);
  });
});

test('preloaded Cabo Girão keeps the surveyed low shore strips and leaves high terrain in place', async t => {
  const tiles = readCliffTiles(8, 32.655, -17.005, 0);
  if (!tiles.length) return t.skip('The v8 Cabo Girão fixture tiles are unavailable');
  const loader = createRegionalData({ read: disk });
  let low = 0, high = 0;
  for (const tile of tiles) {
    assert.equal(await prepareCoastalSurvey(tile, undefined, loader), true);
    const source = buildTerrain(tile).meshes[0];
    const shards = coastalShards(tile, loader);
    const patch = buildCliffPatch(source, tile, 'high', undefined, shards);
    for (const { positions, cutTriangles } of patch?.faces ?? []) {
      for (let i = 1; i < cutTriangles * 9; i += 3) assert.ok(positions[i] < 215);
      low += cutTriangles;
    }
    const ground = patch?.ground ?? source;
    for (let i = 1; i < source.positions.length; i += 3) if (source.positions[i] > 460) {
      assert.equal(ground.positions[i], source.positions[i]);
      high++;
    }
  }
  assert.ok(low > 100 && high > 1000, `${low} strips, ${high} preserved high vertices`);
});

test('the worker prepare hook and a failed browser shard preserve a usable base tile', async () => {
  const tile = emptyTile(0, 0, -94, -561);
  tile.terrain.heights.fill(19);
  tile.landcover.cls.fill(LC.ROCK);
  const source = buildTerrain(tile).meshes[0];
  const loader = createRegionalData({ read: url => {
    if (!url.pathname.endsWith('/index.json')) throw new Error('Shard unavailable');
    return disk(url);
  } });
  assert.equal(coastalShards(tile, loader), undefined);
  assert.equal(await prepareCoastalSurvey(tile, undefined, loader), false);
  assert.equal(coastalShards(tile, loader), undefined);
  assert.equal(buildCliffPatch(source, tile, 'high', undefined, null), undefined);
  const timings = {};
  await prepareTileBuilders(tile, [['landscape', landscape]], undefined, timings);
  assert.ok(timings.prepare > 0);
  assert.ok(landscape.build(tile).data.cliffScatterFiltered);
  assert.ok(buildCliffPatch(source, tile)?.faces.some(face => face.cutTriangles > 0));
});

test('L2 and L3 volcanic cliffs keep the live geometry and the basalt finish across the four island zones', async () => {
  for (const zone of [ZONE.MADEIRA, ZONE.AZORES_W, ZONE.AZORES_C, ZONE.AZORES_E]) {
    for (const level of [2, 3]) {
      const tile = emptyTile(zone, level, -1, -1);
      tile.landcover.cls.fill(LC.ROCK);
      for (const [i] of tile.terrain.heights.entries()) tile.terrain.heights[i] = 50 + i % 129 * tile.size / 128;
      const payload = await buildTilePayload({ ...tile, quality: 'high' }, tile, { ground: { buildTerrain } });
      assert.equal(payload.landcover, undefined);
      const source = payload.meshes.find(mesh => mesh.key === 'gnd.terrain');
      const patch = buildCliffPatch(source, payload, 'high', undefined, null);
      assert.equal(patch.rasterOnly, true);
      assert.equal(patch.ground.positions, source.positions);
      assert.deepEqual(patch.faces.map(face => face.rock), [CLIFF_ROCK.BASALT]);
      assert.equal(patch.ground.indices.length + patch.face.positions.length / 3, source.indices.length);
    }
  }
});

test('real Cabo Girão and three Azores controls show basalt at High L2 and L3', async t => {
  const sites = [['Cabo Girão', 32.655, -17.005], ['Flores', 39.45, -31.25], ['Pico', 38.46, -28.3],
    ['Sete Cidades', 37.856, -25.853]];
  for (const [site, lat, lon] of sites) for (const level of [2, 3]) {
    const tiles = readCliffTiles(8, lat, lon, level);
    if (!tiles.length) return t.skip(`The v8 ${site} L${level} tiles are unavailable`);
    let triangles = 0;
    for (const tile of tiles) {
      const payload = await buildTilePayload({ ...tile, quality: 'high' }, tile, { ground: { buildTerrain } });
      const source = payload.meshes.find(mesh => mesh.key === 'gnd.terrain');
      const patch = buildCliffPatch(source, payload);
      if (!patch) continue;
      assert.deepEqual(patch.faces.map(face => face.rock), [CLIFF_ROCK.BASALT]);
      assert.equal(patch.ground.indices.length + patch.face.positions.length / 3, source.indices.length);
      triangles += patch.face.positions.length / 9;
    }
    assert.ok(triangles > 0);
    t.diagnostic(`${site} L${level}: ${triangles} basalt triangles in ${tiles.length} tiles`);
  }
});

test('Cabo Girão High L0 cliff preparation stays within the 55 ms budget', t => {
  const result = measureCliffs(8, 32.655, -17.005, 0);
  if (!result.tiles) return t.skip('The v8 Cabo Girão fixture tiles are unavailable');
  assert.equal(result.tiles, 7);
  t.diagnostic(JSON.stringify(result));
  assert.ok(result.ms[1] <= 55, `Cabo Girão p95 ${result.ms[1]} ms exceeds 55 ms`);
});
