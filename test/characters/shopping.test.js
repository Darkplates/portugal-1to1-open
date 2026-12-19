import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from '../../client/characters/build.js';
import { ShoppingCrowd } from '../../client/characters/shopping-crowd.js';
import { PT, RF, ROAD } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { THREE } from '../life/three.mjs';

function fixture(shops) {
  const tile = emptyTile(0, 0, -171, -207);
  tile.terrain.heights.fill(19);
  tile.roads.push({ id: 100, cls: shops ? ROAD.PEDESTRIAN : ROAD.RESIDENTIAL, width: 7,
    flags: RF.SIDEWALK_RIGHT | RF.SIDEWALK_LEFT, pts: Float32Array.of(64, 250, 164, 250), z: Float32Array.of(19, 19) });
  if (shops) for (let i = 0; i < 10; i++) {
    tile.points.push({ id: 1000 + i, kind: i % 2 ? PT.POI_SHOP : PT.POI_FOOD, x: 68 + 10 * i, y: 258, name: '' });
  }
  return tile;
}

test('a Baixa corridor gains daytime walkers, reserves a centre lane and quietens at night', () => {
  const town = fixture(true), quiet = fixture(false);
  const data = build(town, { quality: 'high' }).data;
  assert.ok(data.shopping.length > 0);
  assert.deepEqual(build(quiet), {});
  const origin = { local: (e, n, h) => [e - town.originX, h, town.originY - n] };
  const settings = { quality: 'high' };
  const scene = new THREE.Group();
  const ctx = { THREE, settings, origin, scene, services: {},
    player: { e: town.originX + 114, n: town.originY + 250, zone: town.zone } };
  const crowd = new ShoppingCrowd(ctx);
  const payload = structuredClone({ zone: town.zone, originX: town.originX, originY: town.originY,
    plugins: { characters: data } });
  crowd.add('town', payload);
  const counts = [11, 16, 3].map(hour => {
    settings.date = new Date(Date.UTC(2026, 5, 22, hour - 1));
    crowd.update(1 / 12);
    for (const { mesh, used } of crowd.models.batches.values()) {
      for (const [x, h, z] of mesh.positions.slice(0, used)) {
        assert.ok(x >= 64 && x <= 164 && Math.abs(z + 250) >= 1.1 && Math.abs(z + 250) <= 3.5);
        assert.ok(h >= 19 && h < 19.1);
      }
    }
    assert.ok(crowd.stats().draws <= 3);
    return crowd.stats().instances;
  });
  assert.ok(counts[0] >= 12, String(counts));
  assert.ok(counts[1] > counts[0] && counts[2] <= 3, String(counts));
  crowd.remove('town');
  crowd.update(1 / 12);
  assert.deepEqual(crowd.stats(), { instances: 0, draws: 0, triangles: 0 });
  crowd.dispose();
  assert.equal(scene.children.length, 0);
});

test('rain drops stable shopping slots, quickens the walkers, and adds rain gear', () => {
  const tile = fixture(true), data = build(tile).data, state = { rain: 0 };
  const ctx = { THREE, settings: { quality: 'high', date: new Date('2026-06-22T15:00:00Z') },
    origin: { local: (e, n, h) => [e - tile.originX, h, tile.originY - n] }, scene: new THREE.Group(),
    services: { weather: { getState: () => state } },
    player: { e: tile.originX + 114, n: tile.originY + 250, zone: tile.zone } };
  const crowd = new ShoppingCrowd(ctx), submitted = new Map();
  crowd.add('tile', { zone: tile.zone, originX: tile.originX, originY: tile.originY, plugins: { characters: data } });
  crowd.update(.5);
  const put = crowd.models.putWalker;
  crowd.models.putWalker = function (at, yaw, seed, gait, speed, look) {
    submitted.set(seed, speed);
    put.call(this, at, yaw, seed, gait, speed, look);
  };
  crowd.update(.5);
  const dry = new Map(submitted);
  state.rain = .63;
  submitted.clear();
  crowd.update(.5);
  const wet = [...submitted];
  assert.ok(wet.length > 0 && wet.length < dry.size);
  for (const [seed, speed] of wet) assert.ok(speed > dry.get(seed));
  assert.ok([...crowd.models.batches.values()].some(batch => batch.hasRainGear));
  submitted.clear();
  crowd.update(.5);
  assert.deepEqual([...submitted], wet);
  state.rain = 0;
  crowd.update(4);
  assert.ok([...crowd.models.batches.values()].every(batch => !batch.hasRainGear));
  crowd.dispose();
});
