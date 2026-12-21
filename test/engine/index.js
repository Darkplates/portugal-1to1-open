import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { CollisionWorld, buildingColliders, circlePolygonPush, sampleTerrain } from '../../client/engine/collision.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { interpolatePose } from '../../client/engine/multiplayer.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { makeMockTile, START } from '../../client/engine/mock.js';
import { Player, RUN_SPEED, WALK_SPEED } from '../../client/engine/player.js';
import { TileCache } from '../../client/engine/cache.js';
import { TilePool, workerCount } from '../../client/engine/pool.js';
import { World } from '../../client/engine/world.js';
import { BF, LC, TILE_SIZE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { LOD_DISTANCE, planTiles, selectTiles, tileKey, tileLeaves } from '../../client/engine/lod.js';
import './wave2.js';
import './wave3.test.js';
import './wave4.test.js';
import './teleport.js';
test('Lisbon tile selection covers the full root region without overlaps', () => {
  const [e, n] = project(0, -9.1432, 38.7107);
  const roots = selectTiles(0, e, n);
  const leaves = tileLeaves(roots);
  assert.equal(roots.length, 29);
  assert.deepEqual(TILE_SIZE.map((_, level) => leaves.filter(tile => tile.level === level).length), [64, 60, 60, 25]);
  const area = leaves.reduce((sum, tile) => sum + TILE_SIZE[tile.level] ** 2, 0);
  assert.equal(area, roots.length * TILE_SIZE[3] ** 2);
  const covered = new Set(leaves.map(tile => tile.key));
  assert.equal(covered.size, leaves.length);
  for (const tile of leaves) {
    let { level, x, y } = tile;
    while (level < 3) {
      x = Math.floor(x / 4);
      y = Math.floor(y / 4);
      assert.equal(covered.has(tileKey(0, ++level, x, y)), false);
    }
  }
  for (let dy = -80_000; dy <= 80_000; dy += 777) {
    for (let dx = -80_000; dx <= 80_000; dx += 613) {
      const distance = Math.hypot(dx, dy);
      if (distance > 80_000) continue;
      const finest = LOD_DISTANCE.findIndex(radius => distance <= radius);
      const matches = TILE_SIZE.map((size, level) =>
        covered.has(tileKey(0, level, Math.floor((e + dx) / size), Math.floor((n + dy) / size))));
      assert.equal(matches.filter(Boolean).length, 1);
      assert.ok(matches.indexOf(true) <= finest);
    }
  }
  assert.deepEqual(selectTiles(0, NaN, 0), []);
});

test('sixteen siblings replace the parent atomically and old children cover coarsening', () => {
  const root = selectTiles(0, -7, -13).find(tile => tile.x === -1 && tile.y === -1);
  const loaded = new Set([root.key, ...root.children.slice(0, -1).map(tile => tile.key)]);
  const before = planTiles([root], key => loaded.has(key));
  assert.deepEqual([...before.visible.keys()], [root.key]);
  assert.equal(before.requests.size, 1);
  assert.equal(before.protectedKeys.size, 16);
  loaded.add(root.children.at(-1).key);
  const after = planTiles([root], key => loaded.has(key), before.visible);
  assert.deepEqual([...after.visible.keys()], root.children.map(tile => tile.key));
  loaded.delete(root.key);
  const coarse = { ...root, children: [] };
  const waiting = planTiles([coarse], key => loaded.has(key), after.visible);
  assert.equal(waiting.visible.size, 16);
  assert.equal(waiting.requests.get(root.key).essential, true);
  loaded.add(root.key);
  assert.deepEqual([...planTiles([coarse], key => loaded.has(key), waiting.visible).visible.keys()], [root.key]);
});

test('LRU evicts the coldest eligible tile and disposes resources once', () => {
  const disposed = [];
  const cache = new TileCache(12, value => disposed.push(value));
  cache.admit('a', 'A', 4);
  cache.admit('b', 'B', 4);
  cache.admit('c', 'C', 4);
  cache.touch('a');
  assert.equal(cache.admit('d', 'D', 6, new Set(['c'])), true);
  assert.deepEqual(disposed, ['B', 'A']);
  assert.equal(cache.bytes, 10);
  assert.equal(cache.admit('e', 'E', 9, new Set(['c'])), false);
  assert.deepEqual(disposed, ['B', 'A']);
  assert.equal(cache.admit('e', 'E', 9, new Set(['c', 'd']), true), true);
  assert.equal(cache.bytes, 19);
  cache.trim(new Set(['e']));
  assert.equal(cache.bytes, 9);
  cache.clear();
  assert.equal(cache.bytes, 0);
  assert.deepEqual(disposed, ['B', 'A', 'C', 'D', 'E']);
});

test('floating origin preserves tile, camera and negative northing positions', () => {
  const origin = new FloatingOrigin(-87_856, -105_823);
  const [e, n, h] = [-90_112, -106_496, 34.75];
  const tileBefore = origin.local(e, n, h);
  assert.equal(origin.rebase(origin.e + 2_000, origin.n), false);
  assert.equal(origin.rebase(-86_145, -103_582), true);
  const tileAfter = origin.local(e, n, h);
  assert.notDeepEqual(tileAfter, tileBefore);
  assert.deepEqual(origin.absolute(...tileAfter), [e, n, h]);
  const delta = origin.local(e + 80, n + 21, h + 1.68).map((value, i) => value - tileAfter[i]);
  assert.deepEqual(delta.map(value => +value.toFixed(5)), [80, 1.68, -21]);
});

test('world accepts sea tiles, rejects stale results, and disposes on a zone change', () => {
  const mounted = [], disposed = [], closed = [];
  let send, requests;
  const adapter = {
    landmarkIds: [], mount(tile) { mounted.push(tile.key); }, dispose(tile) { disposed.push(tile.key); },
    show() {}, position() {},
  };
  const world = new World({
    adapter, origin: new FloatingOrigin(), mock: true,
    createPool: receive => {
      send = receive;
      return { sync(value) { requests = value; }, pending: 0, close() {} };
    },
  });
  world.update(-100, 25, 15, 0);
  const first = [...requests.values()][0];
  const payload = { ...first, originX: first.x * TILE_SIZE[3], originY: first.y * TILE_SIZE[3],
    sea: true, meshes: [], colliders: [], places: [] };
  send(first, { type: 'tile', payload });
  world.update(-100, 25, 15, 16);
  assert.deepEqual(mounted, [first.key]);
  assert.equal(world.stats().tiles[3], 1);
  const stale = [...requests.values()][0];
  send(stale, { type: 'tile', payload: { bitmap: { close() { closed.push(stale.key); } } } });
  world.setZone(1);
  world.update(-100, 25, 15, 32);
  assert.deepEqual(disposed, [first.key]);
  assert.deepEqual(closed, [stale.key]);
  assert.equal([...requests.values()].every(request => request.zone === 1), true);
  world.close();
});


function near(actual, expected, tolerance = 0.0001) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected}`);
}

test('NOAA solar spreadsheet equations at Lisbon on the June and December solstices', () => {
  // Reference values use NOAA's GML workbook conventions: east-positive
  // longitude, azimuth clockwise from true north and corrected elevation.
  const cases = [
    ['2024-06-21', 15, '2024-06-21T14:00:00.000Z', 234.53153, 66.91857, -1.94295],
    ['2024-12-21', 9, '2024-12-21T09:00:00.000Z', 131.31454, 10.16599, 1.74000],
  ];
  for (const [day, localHour, utc, azimuth, elevation, equationOfTime] of cases) {
    const instant = localTimeToUtc(day, localHour, timeZoneFor(0));
    assert.equal(new Date(instant).toISOString(), utc);
    const actual = solarPosition(38.7107, -9.1432, instant);
    near(actual.azimuth, azimuth);
    near(actual.elevation, elevation);
    near(actual.equationOfTime, equationOfTime);
    near(Math.hypot(...actual.direction), 1);
  }
});

test('Portugal civil time handles daylight saving, skipped/repeated hours and Azores offset', () => {
  const at = (date, time, zone) => new Date(localTimeToUtc(date, time, timeZoneFor(zone))).toISOString();
  assert.equal(at('2024-06-21', 15, 4), '2024-06-21T15:00:00.000Z');
  assert.equal(at('2024-12-21', 9, 2), '2024-12-21T10:00:00.000Z');
  assert.equal(at('2024-06-21', 15, 1), '2024-06-21T14:00:00.000Z');
  assert.equal(at('2024-03-31', 1.5, 0), '2024-03-31T01:30:00.000Z');
  assert.equal(at('2024-10-27', 1.5, 0), '2024-10-27T00:30:00.000Z');
});

const square = new Float32Array([0, 0, 10, 0, 10, 10, 0, 10]);
const courtyard = new Float32Array([3, 3, 3, 7, 7, 7, 7, 3]);

test('circle resolves exterior edges, exact boundaries, interiors and holes', () => {
  assert.equal(circlePolygonPush(-2, 4, 1, square), null);
  const edge = circlePolygonPush(-0.2, 4, 1, square);
  near(edge[0], -0.8);
  near(edge[1], 0);
  assert.ok(circlePolygonPush(0, 4, 1, square)[0] < -1);
  assert.ok(circlePolygonPush(2, 4, 1, square)[0] < -3);
  assert.equal(circlePolygonPush(5, 5, 1, square, [courtyard]), null);
  assert.ok(circlePolygonPush(3.4, 5, 1, square, [courtyard])[0] > 0.6);
  assert.equal(circlePolygonPush(0, 0, 1, new Float32Array(6)), null);
});

test('loaded terrain and footprint collisions work across owner tile edges and by height', () => {
  const world = new CollisionWorld();
  const terrain = { n: 2, heights: new Float32Array([4, 8, 12, 20]) };
  const tile = {
    key: tileKey(0, 0, -1, -1), zone: 0, level: 0, originX: -512, originY: -512,
    terrain, landcover: { n: 1, cls: new Uint8Array([LC.BUILTUP]) },
    buildings: [
      { ring: new Float32Array([505, 5, 515, 5, 515, 15, 505, 15]), holes: [], groundZ: 5, baseZ: 4, minHeight: 4, height: 12, flags: BF.PART },
      { ring: square, holes: [], groundZ: 5, baseZ: 4, minHeight: 0, height: 5, flags: BF.UNDERGROUND },
      { ring: new Float32Array(8), holes: [], groundZ: 5, baseZ: 4, minHeight: 0, height: 5, flags: 0 },
    ],
  };
  tile.colliders = buildingColliders(tile);
  assert.equal(tile.colliders.length, 1);
  world.add(tile);
  assert.deepEqual(world.ground(0, -512, -512), { h: 4, water: false });
  assert.equal(world.ground(0, 0, -500), null);
  assert.equal(sampleTerrain(terrain, 512, 256, 256), 10);
  assert.equal(sampleTerrain(terrain, 512, 512, 512), 20);
  assert.equal(world.collide(0, 2.8, -502, 0.5, 5, 6.8).hit, false);
  assert.ok(world.collide(0, 2.8, -502, 0.5, 9, 10.8).e > 3.5);
  assert.equal(world.collide(1, 2.8, -502, 0.5, 9, 10.8).hit, false);
  world.remove(tile);
  assert.equal(world.collide(0, 2.8, -502, 0.5).hit, false);
});


const [e, n] = project(0, START.lon, START.lat);
const [x, y] = tileOf(0, e, n);

test('mock tiles use the real schema, share edges, and include roads and buildings', () => {
  const tile = makeMockTile(0, 0, x, y);
  const east = makeMockTile(0, 0, x + 1, y);
  assert.equal(tile.terrain.n, 129);
  assert.equal(tile.size, TILE_SIZE[0]);
  assert.deepEqual(tile.terrain.heights, makeMockTile(0, 0, x, y).terrain.heights);
  for (let j = 0; j < tile.terrain.n; j++) {
    assert.equal(tile.terrain.heights[j * 129 + 128], east.terrain.heights[j * 129]);
  }
  assert.ok(tile.buildings.length > 100 && tile.roads.length > 10);
  assert.equal(tile.points[0].name, START.name);
  assert.equal(makeMockTile(0, 0, x - 30, y), null);
});

test('worker payloads support codec data, empty sea, transfer and finite fallback geometry', async () => {
  const tile = decodeTile(encodeTile(makeMockTile(0, 0, x, y)));
  const request = { zone: 0, level: 0, x, y, key: tileKey(0, 0, x, y), time: 15 };
  const data = await buildTilePayload(request, tile, {});
  assert.deepEqual(data.meshes.map(mesh => mesh.key), ['fallback.terrain', 'fallback.roads', 'fallback.buildings']);
  assert.equal(data.colliders.length, tile.buildings.length);
  for (const mesh of data.meshes) {
    assert.ok(mesh.positions.every(Number.isFinite));
    assert.ok(mesh.normals.every(Number.isFinite));
    assert.ok(mesh.indices.every(index => index < mesh.positions.length / 3));
  }
  assert.equal(data.landcover.cls[0], LC.BUILTUP);
  const transfer = transferables(data);
  assert.equal(new Set(transfer).size, transfer.length);
  const copy = structuredClone(data, { transfer });
  assert.equal(data.terrain.heights.byteLength, 0);
  assert.equal(copy.terrain.heights.length, 129 * 129);
  const sea = await buildTilePayload(request, null, {});
  assert.equal(sea.sea, true);
  assert.equal(sea.meshes[0].indices.length, 6);
  assert.deepEqual(sea.colliders, []);
});

test('worker prioritizes by distance and discards cancelled responses', () => {
  class WorkerDouble extends EventTarget {
    messages = [];
    postMessage(data) { this.messages.push(data); }
    respond(data) { this.dispatchEvent(new MessageEvent('message', { data })); }
    terminate() {}
  }
  const worker = new WorkerDouble(), delivered = [];
  const pool = new TilePool(1, () => worker, (request, data) => delivered.push([request.key, data.type]));
  const closeCalls = [];
  const far = { key: 'far', distance: 300 }, near = { key: 'near', distance: 10 };
  pool.sync(new Map([['far', far], ['near', near]]));
  assert.equal(pool.pending, 2);
  const first = worker.messages[0];
  assert.equal(first.request, near);
  pool.sync(new Map([['far', far]]));
  assert.deepEqual(worker.messages[1], { type: 'cancel', id: first.id });
  worker.respond({ id: first.id, type: 'tile', payload: { bitmap: { close() { closeCalls.push(first.id); } } } });
  assert.equal(pool.pending, 1);
  const second = worker.messages[2];
  assert.equal(second.request, far);
  worker.respond({ id: second.id, type: 'tile', payload: {} });
  assert.deepEqual(delivered, [['far', 'tile']]);
  assert.deepEqual(closeCalls, [first.id]);
  assert.deepEqual([1, 2, 4, 20].map(workerCount), [1, 1, 3, 6]);
  pool.close();
});

const openWorld = {
  ground: () => ({ h: 0, water: false }), spawn: (e, n) => ({ e, n, h: 0 }), collideCircle: (e, n) => ({ e, n, hit: false }),
};

test('walk, sprint, drive and flight use fixed progression on terrain', () => {
  const ground = (east, north) => ({ h: 12 + north / 30, water: false });
  const world = {
    ground, spawn: (east, north) => ({ e: east, n: north, h: ground(east, north).h }),
    collideCircle: (east, north) => ({ e: east, n: north, hit: false }),
  };
  const player = new Player();
  player.teleport(0, 5, 0);
  player.keys.add('KeyW');
  for (let i = 0; i < 20; i++) player.update(0.1, world);
  assert.ok(Math.abs(player.speed - WALK_SPEED) < 1e-8);
  assert.equal(player.h, ground(player.e, player.n).h);
  player.keys.add('ShiftLeft');
  for (let i = 0; i < 20; i++) player.update(0.1, world);
  assert.ok(Math.abs(player.speed - RUN_SPEED) < 1e-8);
  player.keys.delete('ShiftLeft');
  player.cycle();
  for (let i = 0; i < 200; i++) player.update(0.1, world);
  assert.equal(player.mode, 'drive');
  assert.ok(Math.abs(player.speed * 3.6 - 120) < 1e-7);
  player.cycle();
  player.zoomSpeed(-10_000);
  for (let i = 0; i < 60; i++) player.update(0.1, world);
  assert.equal(player.mode, 'fly');
  assert.ok(Math.abs(player.speed - 2_000) < 1e-8);
  player.pitch = 1.4;
  player.keys.add('Space');
  for (let i = 0; i < 60; i++) player.update(0.1, world);
  assert.ok(Math.abs(player.speed - 2_000) < 1e-8);
  player.zoomSpeed(10_000);
  assert.equal(player.flySpeed, 10);
  player.keys.clear();
  player.cycle();
  player.update(0, world);
  assert.equal(player.mode, 'walk');
  assert.equal(player.h, ground(player.e, player.n).h);
});

test('A and D strafe at a right angle to the view for every heading', () => {
  for (let i = 0; i < 16; i++) {
    const yaw = i * Math.PI / 8;
    for (const [key, side] of [['KeyD', 1], ['KeyA', -1]]) for (const mode of ['walk', 'fly']) {
      const player = Object.assign(new Player(), { yaw, mode, spawning: false });
      player.keys.add(key);
      for (let k = 0; k < 30; k++) player.update(1 / 60, openWorld);
      const ahead = -Math.sin(yaw) * player.e + Math.cos(yaw) * player.n;
      const right = Math.cos(yaw) * player.e + Math.sin(yaw) * player.n;
      assert.ok(Math.abs(ahead) < 1e-9 && right * side > 0.5, `${mode} ${key} at ${yaw}: ${ahead}, ${right}`);
    }
  }
});

test('walking distance does not depend on the frame rate', () => {
  const run = fps => {
    const player = Object.assign(new Player(), { spawning: false });
    player.keys.add('KeyW');
    for (let i = 0; i < 2 * fps; i++) player.update(1 / fps, openWorld);
    return player.n;
  };
  assert.ok(Math.abs(run(120) - run(10)) < 1e-9);
});

test('a jump leaves the ground once and lands on it, also against a wall', () => {
  const walled = { ...openWorld, collideCircle: (e, n) => n > 1 ? { e, n: n - 9, hit: true } : { e, n, hit: false } };
  for (const world of [openWorld, walled]) {
    const player = Object.assign(new Player(), { spawning: false });
    player.keys = new Set(['KeyW', 'Space']);
    player.update(1 / 60, world);
    player.keys.delete('Space');
    let top = 0, airborne = 0;
    for (let i = 0; i < 120; i++) {
      player.update(1 / 60, world);
      top = Math.max(top, player.h);
      airborne += Number(!player.grounded);
    }
    assert.ok(top > 0.6 && top < 1.2, String(top));
    assert.ok(airborne > 20 && player.grounded && player.h === 0);
  }
});

test('a car set down facing a wall turns to the open road and scrapes along walls instead of stopping', () => {
  // A street along east with façades at n = 4 and n = -4.
  const street = {
    ...openWorld,
    collideCircle(e, n, radius) {
      const y = Math.max(-4 + radius, Math.min(4 - radius, n));
      return { e, n: y, hit: y !== n };
    },
  };
  const player = Object.assign(new Player(), { mode: 'walk', spawning: false, yaw: 0.2 });
  player.cycle();
  player.keys.add('KeyW');
  player.update(1 / 60, street);
  assert.ok(Math.abs(Math.cos(player.azimuth)) < 0.45, String(player.azimuth));
  player.azimuth = player.yaw = Math.PI / 2 - 0.5;
  for (let i = 0; i < 180; i++) player.update(1 / 60, street);
  assert.ok(player.e < -20, String(player.e));
  assert.ok(player.speed > 12, String(player.speed));
});

test('remote pose interpolation takes the short yaw path and snaps on zone changes', () => {
  const a = { zone: 0, e: 10, n: 20, h: 6, yaw: 3.1 };
  const b = { zone: 0, e: 20, n: 40, h: 4, yaw: -3.1 };
  const half = interpolatePose(a, b, 0.5);
  assert.deepEqual([half.e, half.n, half.h], [15, 30, 5]);
  assert.ok(Math.abs(half.yaw - Math.PI) < 1e-8);
  const crossing = { ...b, zone: 1 };
  assert.equal(interpolatePose(a, crossing, 0.5), crossing);
});


test('refinement children are essential so a full cache cannot pin the coarse parent', () => {
  const root = selectTiles(0, -7, -13).find(tile => tile.x === -1 && tile.y === -1);
  const plan = planTiles([root], key => key === root.key);
  assert.deepEqual([...plan.visible.keys()], [root.key]);
  for (const child of root.children) assert.equal(plan.requests.get(child.key)?.essential, true);
  const cache = new TileCache(10, () => {});
  cache.admit(root.key, 'parent', 10);
  assert.equal(cache.admit(root.children[0].key, 'child', 4, new Set([root.key]), plan.requests.get(root.children[0].key).essential), true);
});
