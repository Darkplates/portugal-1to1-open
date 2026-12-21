import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, BF, LC, RF, ROAD } from '../../shared/enums.js';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { buildingColliders, CollisionWorld } from '../../client/engine/collision.js';
import { Player, WALK_RADIUS, WALK_SPEED } from '../../client/engine/player.js';
import { connectTeleport, findTeleportSpot, teleportTileRequests } from '../../client/engine/teleport.js';

const ring = (w, s, e, n) => Float32Array.of(w, s, e, s, e, n, w, n);
const target = { zone: 0, e: 260, n: 260 };

function land(x = 0, y = 0) {
  const tile = emptyTile(0, 0, x, y);
  tile.landcover.cls.fill(LC.GRASS);
  tile.terrain.heights.fill(19);
  return tile;
}

function building(outer, { holes = [], height = 20, flags = 0 } = {}) {
  return { ring: outer, holes, height, flags, baseZ: 19, groundZ: 19 };
}

function road(cls, a, b, y, { flags = 0, width = 4 } = {}) {
  return { cls, flags, width, pts: Float32Array.of(a, y, b, y) };
}

test('a block interior snaps to the closest sidewalk and faces along the street', () => {
  const tile = land();
  tile.buildings.push(building(ring(244, 244, 276, 276)));
  tile.roads.push(
    road(ROAD.FOOTWAY, 180, 400, 310),
    road(ROAD.FOOTWAY, 180, 400, 261, { flags: RF.TUNNEL }),
    road(ROAD.PEDESTRIAN, 180, 400, 278, { flags: RF.BRIDGE }),
    road(ROAD.RESIDENTIAL, 180, 400, 286, { width: 7 }),
  );
  const spawn = findTeleportSpot(target, [tile]);
  assert.equal(spawn.mode, 'walk');
  assert.equal(spawn.surface, 'sidewalk');
  assert.equal(spawn.e, 260);
  assert.ok(spawn.n > 280 && spawn.n < 282);
  assert.equal(spawn.yaw, -Math.PI / 2);
  assert.equal(spawn.h, 19);
  assert.equal(spawn.pitch, 0);
});

test('a narrow alley between footprints cannot satisfy the 1.5 m radius', () => {
  const tile = land();
  tile.buildings.push(building(ring(244, 244, 276, 270)), building(ring(244, 272, 276, 285)));
  tile.roads.push(road(ROAD.FOOTWAY, 254, 266, 271, { width: 2 }),
    road(ROAD.FOOTWAY, 250, 270, 287, { width: 1 }));
  const spawn = findTeleportSpot(target, [tile]);
  assert.equal(spawn.surface, 'pedestrian');
  assert.equal(spawn.n, 287);
  const alley = { ...target, n: 271 };
  assert.deepEqual(findTeleportSpot(alley, [tile], { exact: true }),
    { e: 260, n: 271, h: 19, mode: 'walk', surface: 'exact' });
});

test('a blocked arrival faces away from a wall that cuts across the street', () => {
  const tile = land();
  tile.buildings.push(building(ring(253, 263, 267, 273)));
  tile.roads.push(road(ROAD.FOOTWAY, 180, 400, 260, { width: 3 }), {
    cls: ROAD.WALL, flags: 0, width: 1, pts: Float32Array.of(262, 257, 262, 273),
  });
  const spawn = findTeleportSpot({ ...target, n: 267 }, [tile], { faceTarget: true });
  assert.equal(spawn.surface, 'pedestrian');
  assert.equal(spawn.n, 260);
  assert.equal(spawn.yaw, Math.PI / 2);
  const fromWall = findTeleportSpot({ ...target, e: 262 }, [tile]);
  assert.equal(fromWall.surface, 'pedestrian');
  assert.ok(Math.abs(fromWall.e - 262) >= 2 && Math.abs(fromWall.e - 262) <= 3);
});

test('a dry courtyard remains usable and a plaza hole excludes the area it encloses', () => {
  const tile = land();
  const hole = ring(250, 250, 270, 270);
  tile.buildings.push(building(ring(233, 233, 287, 287), { holes: [hole] }));
  assert.deepEqual(findTeleportSpot(target, [tile]), { e: 260, n: 260, h: 19, mode: 'walk', pitch: 0, surface: 'open' });
  tile.areas.push({ cls: AREA.PLAZA, rings: [ring(224, 224, 296, 296),
    Float32Array.of(232, 232, 232, 288, 288, 288, 288, 232)] });
  const spawn = findTeleportSpot(target, [tile]);
  assert.equal(spawn.surface, 'pedestrian');
  assert.ok(spawn.e < 232 || spawn.e > 288 || spawn.n < 232 || spawn.n > 288);
});

test('a clear point already inside a square stays at the requested coordinates', () => {
  const tile = land();
  tile.areas.push({ cls: AREA.PLAZA, rings: [ring(252, 252, 277, 277)] });
  assert.deepEqual(findTeleportSpot(target, [tile]), {
    e: 260, n: 260, h: 19, mode: 'walk', pitch: 0, surface: 'pedestrian',
  });
});

test('a sidewalk uses the indicated side and takes precedence over open countryside', () => {
  const tile = land();
  assert.deepEqual(findTeleportSpot(target, [tile]), {
    e: 260, n: 260, h: 19, mode: 'walk', pitch: 0, surface: 'open',
  });
  tile.roads.push(road(ROAD.PRIMARY, 180, 400, 266, { flags: RF.SIDEWALK_LEFT }));
  const spawn = findTeleportSpot(target, [tile]);
  assert.equal(spawn.surface, 'sidewalk');
  assert.ok(spawn.n >= 268.42 && spawn.n <= 269.6);
  assert.equal(spawn.e, target.e);
  assert.equal(findTeleportSpot(target, [tile], { exact: true }).surface, 'exact');
});

test('water prefers a dry opposite bank and falls back to flight if no bank is in range', () => {
  const tile = land();
  tile.areas.push({ cls: AREA.WATER, rings: [ring(240, 240, 280, 280)] });
  tile.roads.push(road(ROAD.FOOTWAY, 240, 280, 259), road(ROAD.FOOTWAY, 230, 290, 284));
  const bank = findTeleportSpot(target, [tile]);
  assert.equal(bank.surface, 'pedestrian');
  assert.ok(bank.n > 282);
  assert.equal(findTeleportSpot(target, [tile], { exact: true }).surface, 'flight');
  tile.landcover.cls.fill(LC.WATER);
  const fly = findTeleportSpot(target, [tile]);
  assert.equal(fly.mode, 'fly');
  assert.equal(fly.h, 44);
  assert.equal(fly.e, target.e);
  assert.equal(fly.n, target.n);
  assert.equal(findTeleportSpot(target, [null]).h, 25);
});

test('unsafe precise destinations and oversized outlines stay at the target above the roofs', () => {
  const tile = land();
  tile.buildings.push(building(ring(50, 50, 470, 470), { height: 85, flags: BF.OUTLINE_HAS_PARTS }));
  for (const exact of [false, true]) {
    const spawn = findTeleportSpot(target, [tile], { exact });
    assert.equal(spawn.mode, 'fly');
    assert.equal(spawn.h, 129);
    assert.equal(spawn.e, target.e);
    assert.equal(spawn.n, target.n);
  }
});

test('flight preserves horizontal position and clears stacked roofs only when necessary', () => {
  const tile = land();
  const footprint = ring(250, 250, 270, 270);
  tile.buildings.push(building(footprint), { ...building(footprint, { height: 24 }), minHeight: 20.25 },
    building(ring(278, 248, 298, 272), { height: 85 }));
  for (const [height, expected] of [[22, 43.5], [40, 43.5], [60, 60]]) {
    assert.deepEqual(findTeleportSpot(target, [tile], { flightHeight: height }),
      { e: 260, n: 260, h: expected, mode: 'fly', surface: 'flight' });
  }
});

test('a flying arrival can ask for a clearance above the ground (the map fast travel)', () => {
  const tile = land();
  const low = findTeleportSpot(target, [tile], { flightHeight: 0 });
  const high = findTeleportSpot(target, [tile], { flightHeight: 0, flightClearance: 220 });
  assert.equal(high.mode, 'fly');
  assert.equal(high.h - low.h, 219, 'the default clearance stays one metre');
  assert.equal(findTeleportSpot(target, [tile], { flightHeight: 5_000, flightClearance: 220 }).h, 5_000);
});

test('raster water in a diagonal cell or across a tile edge rules out a landing', () => {
  const west = land(-1, 0), east = land();
  east.landcover.cls[65 * east.landcover.n] = LC.WATER;
  const point = { zone: 0, e: -0.8, n: 259.2 };
  west.roads.push(road(ROAD.FOOTWAY, 511.2, 512, point.n, { width: 1 }),
    road(ROAD.FOOTWAY, 480, 508, point.n, { width: 1 }));
  const spawn = findTeleportSpot(point, [west, east]);
  assert.equal(spawn.e, -4);
  assert.ok(Math.abs(spawn.n - point.n) < 0.0001);
  assert.equal(findTeleportSpot(point, [west, east], { exact: true }).surface, 'exact');
});

test('the tile window covers negative coordinates and collisions owned across a tile seam', () => {
  const west = land(-1, 0), east = land();
  east.buildings.push(building(ring(-10, 248, 40, 272)));
  const destination = { ...target, e: -5 };
  const requests = teleportTileRequests(destination);
  assert.equal(requests.length, 12);
  assert.ok(requests.some(({ key }) => key === '0/0/0/0'));
  const spawn = findTeleportSpot(destination, [west, east]);
  assert.equal(spawn.surface, 'open');
  assert.ok(spawn.e <= -11.5);
});

test('a landmark uses the nearest clear square position and faces the subject', () => {
  const tile = land();
  tile.areas.push({ cls: AREA.PLAZA, rings: [ring(215, 215, 305, 305)] });
  tile.buildings.push(building(ring(254, 254, 266, 266)));
  const landmark = { ...target, heightM: 20, mode: 'replace' };
  const spawn = findTeleportSpot(target, [tile], { landmark });
  assert.equal(spawn.surface, 'pedestrian');
  const distance = Math.hypot(spawn.e - 260, spawn.n - 260);
  assert.ok(distance >= 7.5 && distance < 10);
  assert.ok(spawn.pitch > 0);
  assert.equal(spawn.yaw, Math.atan2(spawn.e - 260, 260 - spawn.n));
});

test('the game hook is awaitable without frames and the newest teleport owns the landing', async () => {
  const player = new Player(), events = new EventTarget(), scope = {};
  const awaiting = [];
  const disconnect = connectTeleport({ events, player }, [], true, {
    scope,
    load(request, signal) {
      return new Promise(resolve => awaiting.push({ request, signal, resolve }));
    },
  });
  function teleport(n, e) {
    if (!Number.isFinite(n)) return false;
    player.teleport(0, e, n);
    events.dispatchEvent(new CustomEvent('teleport', { detail: { n, e, zone: 0 } }));
    return true;
  }
  try {
    teleport(260, 260);
    scope.__game = { player, teleport };
    await Promise.resolve();
    assert.equal(player.h, 3_000);
    assert.equal(player.grounded, false);
    player.update(1 / 60, { spawn() { throw new Error('Pending teleports must not use legacy spawn'); } });
    const superseded = scope.__game.teleport(261, 261);
    player.yaw = 0.9;
    player.pitch = 0.25;
    const exact = scope.__game.teleport(262, 262, { exact: true });
    const tile = land();
    tile.roads.push(road(ROAD.FOOTWAY, 180, 400, 310));
    for (const { request, resolve } of awaiting.splice(0)) resolve(request.key === '0/0/0/0' ? tile : null);
    assert.equal(await superseded, false);
    assert.equal(await exact, true);
    assert.deepEqual([player.e, player.n, player.h, player.grounded], [262, 262, 19, true]);
    assert.deepEqual([player.yaw, player.pitch], [0.9, 0.25]);
    assert.equal(scope.__game.teleport(NaN, 0), false);
    const snapped = scope.__game.teleport(262, 262);
    for (const { request, resolve } of awaiting.splice(0)) resolve(request.key === '0/0/0/0' ? tile : null);
    assert.equal(await snapped, true);
    assert.ok(player.n >= 309.5);
    player.mode = 'fly';
    player.h = 50;
    player.yaw = 0.9;
    const flight = scope.__game.teleport(263, 264);
    for (const { request, resolve } of awaiting.splice(0)) resolve(request.key === '0/0/0/0' ? tile : null);
    assert.equal(await flight, true);
    assert.deepEqual([player.e, player.n, player.h, player.yaw, player.mode], [264, 263, 50, 0.9, 'fly']);
    // The shell's place search calls its own teleport function, so it lands even from flight.
    teleport(263, 264);
    for (const { request, resolve } of awaiting.splice(0)) resolve(request.key === '0/0/0/0' ? tile : null);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(player.mode, 'walk');
    assert.ok(player.n >= 309.5);
  } finally { disconnect(); }
  assert.equal(scope.__game.teleport, teleport);
});

for (const bake of ['tiles-v5', 'tiles-v6']) {
  for (const [place, lat, lon] of [['Alfama stairs', 38.7122, -9.1299], ['Funchal old town', 32.6478, -16.9084]]) {
    test(`${bake}: sprinting from the ${place} landing stops at a mapped façade`, async t => {
      const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
      const tiles = await Promise.all(teleportTileRequests({ zone, e, n }).map(async ({ key }) => {
        try {
          return decodeTile(gunzipSync(await readFile(new URL(`../../data/${bake}/${key}.bin.gz`, import.meta.url))));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          return null;
        }
      }));
      if (!tiles.some(Boolean)) return t.skip('Local national bake is unavailable');
      const spot = findTeleportSpot({ zone, e, n }, tiles);
      assert.equal(spot.mode, 'walk');
      const collision = new CollisionWorld();
      tiles.filter(Boolean).forEach(tile => collision.add({ ...tile, key: `${zone}/0/${tile.x}/${tile.y}`,
        colliders: buildingColliders(tile) }));
      assert.equal(collision.dryDisk(zone, spot.e, spot.n, 1.5), true);
      assert.equal(collision.overlaps(zone, spot.e, spot.n, 1.5), false);
      const clear = player => !collision.overlaps(zone, player.e, player.n, WALK_RADIUS - 1e-5, player.h, player.h + 1.8);
      let contacts = 0, blocked = false;
      const world = {
        ground: (x, y) => collision.ground(zone, x, y),
        collideCircle(...args) {
          const result = collision.collide(zone, ...args);
          contacts += Number(result.hit);
          return result;
        },
      };
      for (let bearing = 0; bearing < 16; bearing++) {
        const player = Object.assign(new Player(), spot, { zone, yaw: bearing * Math.PI / 8, spawning: false });
        player.keys.add('KeyW');
        player.keys.add('ShiftLeft');
        const before = contacts;
        let travel = 0;
        for (let i = 0; i < 180; i++) {
          const { e, n } = player;
          player.update(1 / 60, world);
          travel += Math.hypot(player.e - e, player.n - n);
          assert.ok(clear(player), `Walking capsule crossed a footprint at bearing ${bearing}`);
        }
        blocked ||= contacts > before && travel < 17;
      }
      assert.ok(blocked, 'At least one sprint is blocked by a real façade');
      t.diagnostic(`16 × 180 steps, ${contacts} collision contacts`);
    });
  }
}

test('the existing player pose exposes authoritative ground contact and vertical speed to its actor', () => {
  const player = new Player();
  const surface = { ground: (e, n) => ({ h: n }), spawn: (e, n) => ({ e, n, h: n }),
    collideCircle: (e, n) => ({ e, n, hit: false }) };
  player.teleport(0, 50, 50);
  assert.equal(player.grounded, false);
  player.keys.add('KeyW');
  player.update(1, surface);
  assert.equal(player.grounded, true);
  player.update(1, surface);
  assert.ok(Math.abs(player.verticalSpeed - WALK_SPEED) < 1e-4);
  player.cycle();
  player.cycle();
  assert.equal(player.grounded, false);
  assert.equal(player.verticalSpeed, 0);
  player.keys.add('Space');
  player.update(1, surface);
  assert.ok(player.verticalSpeed > 0);
});
