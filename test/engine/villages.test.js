import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { ARCH, BF, LC, ROAD, STYLE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { buildingInfillStats } from '../../client/buildings/infill-metadata.js';
import { CollisionWorld, inPolygon } from '../../client/engine/collision.js';
import { Player, WALK_RADIUS } from '../../client/engine/player.js';
import { connectTeleport, findTeleportSpot, TELEPORT_CLEARANCE, teleportTileRequests } from '../../client/engine/teleport.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';

const noGround = { buildTerrain: () => [], buildRoads: () => [] };
const rectangle = (x, y, w, d) => Float32Array.of(x, y, x + w, y, x + w, y + d, x, y + d);
const targetAt = (tile, x, y) => ({ zone: tile.zone, e: tile.originX + x, n: tile.originY + y });

function monsantoFixture() {
  const [x, y] = tileOf(0, ...project(0, -7.115, 40.0385));
  const tile = emptyTile(0, 0, x, y);
  tile.key = `0/0/${x}/${y}`;
  tile.terrain.heights.fill(620);
  const { cls, n } = tile.landcover;
  cls.fill(LC.GRASS);
  for (let j = 25; j < 65; j++) cls.fill(LC.RESIDENTIAL, j * n + 21, j * n + 65);
  tile.roads.push({ id: 100, cls: ROAD.LIVING_STREET, width: 3, flags: 0,
    pts: Float32Array.of(100, 145, 245, 145), z: Float32Array.of(620, 620) });
  tile.buildings.push({ id: 1, ring: rectangle(108, 222, 8, 8), holes: [], height: 6, levels: 2,
    baseZ: 620, groundZ: 620, archetype: ARCH.TERRACED_HOUSE, style: STYLE.BEIRA_GRANITE,
    flags: BF.OUTLINE_HAS_PARTS });
  return tile;
}

function collisionWorld(tiles) {
  const collision = new CollisionWorld();
  for (const tile of tiles) collision.add(tile);
  return collision;
}

test('the Monsanto worker plan matches a fresh builder plan and the transferred footprints', async () => {
  const tile = monsantoFixture();
  const [first, second] = planBuildingInfill(tile);
  assert.ok(first && second);
  const other = emptyTile(0, 0, tile.x - 1, tile.y);
  other.buildings.push({ ring: Float32Array.from(first.ring, (value, i) => value + (i % 2 ? 0 : tile.size)) });
  const request = { ...tile, time: 15, quality: 'high', neighbours: [other], landmarkFootprints: [{ ring: second.ring }] };
  let plan, styled;
  const payload = await buildTilePayload(request, tile, {
    ground: noGround,
    buildings: {
      buildBuildings(input, { infillPlan, ...opts }) {
        assert.equal(input, styled);
        assert.equal(opts.level, 0);
        assert.equal(opts.neighbours, request.neighbours);
        assert.equal(opts.landmarkFootprints, request.landmarkFootprints);
        assert.deepEqual(infillPlan, planBuildingInfill(input, opts));
        plan = infillPlan;
        const meshes = buildBuildings(input, { ...opts, infillPlan });
        assert.deepEqual(meshes, buildBuildings(input, opts));
        return meshes;
      },
    },
    styleRuralBuildings(input) { return styled = { ...input }; },
  });
  const copy = structuredClone(payload, { transfer: transferables(payload) });
  const colliders = copy.colliders.filter(collider => collider.synthetic);
  assert.ok(plan.length > 0);
  assert.equal(buildingInfillStats(copy.meshes).syntheticBuildings, plan.length);
  assert.equal(colliders.length, plan.length);
  // The fixture's only mapped building is an outline with parts: walking colliders omit it.
  assert.equal(copy.colliders.length, plan.length);
  for (const [i, house] of plan.entries()) {
    const collider = colliders[i];
    assert.deepEqual(collider.ring, house.ring);
    assert.equal(collider.baseZ, house.baseZ - 0.5);
    assert.equal(collider.topZ, house.groundZ + house.height);
    assert.equal(collider.ring.buffer, copy.colliders[0].ring.buffer);
  }
});

test('a Monsanto walking capsule stops at a synthetic facade and teleports onto the lane', async () => {
  const tile = monsantoFixture();
  const payload = await buildTilePayload(tile, tile, { ground: noGround, buildings: { buildBuildings } });
  const collision = collisionWorld([payload]);
  const house = payload.colliders.find(collider => collider.synthetic);
  assert.ok(house);
  const target = targetAt(tile, (house.bounds.minX + house.bounds.maxX) / 2, (house.bounds.minY + house.bounds.maxY) / 2);
  assert.ok(collision.overlaps(target.zone, target.e, target.n, WALK_RADIUS));
  const spot = findTeleportSpot(target, [{ ...tile, colliders: payload.colliders }]);
  assert.deepEqual(spot, findTeleportSpot(target, [tile]));
  assert.equal(spot.surface, 'pedestrian');
  assert.ok(Math.hypot(spot.e - target.e, spot.n - target.n) <= 60);
  assert.equal(collision.overlaps(target.zone, spot.e, spot.n, TELEPORT_CLEARANCE), false);
  assert.equal(Math.abs(spot.yaw), Math.PI / 2);

  const player = Object.assign(new Player(), spot, {
    yaw: target.n > spot.n ? 0 : Math.PI, spawning: false,
  });
  let contacts = 0;
  const world = {
    ground: (e, n) => collision.ground(target.zone, e, n),
    collideCircle(...args) {
      const result = collision.collide(target.zone, ...args);
      contacts += Number(result.hit);
      return result;
    },
  };
  player.keys.add('KeyW');
  for (let i = 0; i < 360; i++) {
    player.update(1 / 60, world);
    assert.equal(collision.overlaps(target.zone, player.e, player.n, WALK_RADIUS - 1e-5, player.h, player.h + 1.8), false);
  }
  assert.ok(contacts > 0);
  assert.ok(Math.abs(player.n - spot.n) < 4);
});

test('the connected teleport prefers loaded colliders to a cold reconstruction', async () => {
  const tile = monsantoFixture();
  const payload = await buildTilePayload(tile, tile, { ground: noGround, buildings: { buildBuildings } });
  const [house] = payload.colliders.filter(collider => collider.synthetic);
  let target = targetAt(tile, (house.bounds.minX + house.bounds.maxX) / 2, (house.bounds.minY + house.bounds.maxY) / 2);
  const player = Object.assign(new Player(), { zone: target.zone });
  const events = new EventTarget();
  const scope = { __game: { player, teleport() {
    player.teleport(target.zone, target.e, target.n);
    events.dispatchEvent(new CustomEvent('teleport', { detail: target }));
    return true;
  } } };
  const raw = { ...tile, buildings: [] };
  // The cold path cannot produce a house from this unlabelled tile without mapped buildings.
  assert.equal(planBuildingInfill(raw).length, 0);
  const cachedSea = { ...tile, x: tile.x + 1, terrain: undefined, landcover: undefined,
    originX: tile.originX + tile.size, areas: undefined, roads: undefined, colliders: [], sea: true };
  const world = {
    cache: { peek: key => key === tile.key ? payload : key === `0/0/${tile.x + 1}/${tile.y}` ? cachedSea : undefined },
    retargetSpawn() {},
  };
  const disconnect = connectTeleport({ events, player, world }, [], true, {
    scope, load: ({ key }) => key === tile.key ? raw : null,
  });
  try {
    scope.__game.teleport(0, 0);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(await scope.__game.teleport(0, 0, { exact: true }), true);
    assert.equal(player.mode, 'fly');
    assert.ok(player.h < 1_000);
    assert.equal(await scope.__game.teleport(0, 0, { mode: 'walk' }), true);
    assert.equal(player.mode, 'walk');
    assert.equal(collisionWorld([payload]).overlaps(target.zone, player.e, player.n, TELEPORT_CLEARANCE), false);
    target = targetAt(cachedSea, 256, 256);
    assert.equal(await scope.__game.teleport(0, 0, { mode: 'fly', h: 40 }), true);
    assert.equal(player.h, 40);
  } finally { disconnect(); }
});

test('the Funchal v8 reproduction lands on a street with 1.5 m clearance', async t => {
  const lat = 32.6478, lon = -16.9084, zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  const target = { zone, e, n };
  const tiles = await Promise.all(teleportTileRequests(target).map(async request => {
    try {
      const tile = decodeTile(gunzipSync(await readFile(new URL(`../../data/tiles-v8/${request.key}.bin.gz`, import.meta.url))));
      const payload = await buildTilePayload(request, tile, { ground: noGround, buildings: { buildBuildings: () => [] } });
      return { ...tile, key: request.key, colliders: payload.colliders };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }
  }));
  const land = tiles.filter(Boolean);
  if (!land.length) return t.skip('Local v8 bake is unavailable');
  const world = collisionWorld(land);
  assert.ok(world.overlaps(zone, e, n, TELEPORT_CLEARANCE));
  const spot = findTeleportSpot(target, tiles, { faceTarget: true });
  assert.equal(spot.mode, 'walk');
  assert.ok(['pedestrian', 'sidewalk', 'street'].includes(spot.surface));
  assert.equal(world.overlaps(zone, spot.e, spot.n, TELEPORT_CLEARANCE), false);
  assert.equal(world.dryDisk(zone, spot.e, spot.n, TELEPORT_CLEARANCE), true);
  assert.ok(Math.hypot(spot.e - e, spot.n - n) < 60);
  const x = spot.e - Math.sin(spot.yaw) * 2, y = spot.n + Math.cos(spot.yaw) * 2;
  assert.equal(world.overlaps(zone, x, y, WALK_RADIUS), false);
  assert.ok(land.some(tile => tile.roads.some(road => {
    if (road.cls !== ROAD.FOOTWAY && road.cls !== ROAD.PEDESTRIAN) return false;
    for (let i = 2; i < road.pts.length; i += 2) {
      const dx = road.pts[i] - road.pts[i - 2], dy = road.pts[i + 1] - road.pts[i - 1];
      const sx = spot.e - tile.originX - road.pts[i - 2], sy = spot.n - tile.originY - road.pts[i - 1];
      const length = Math.hypot(dx, dy), along = (sx * dx + sy * dy) / length;
      if (along >= 0 && along <= length && Math.abs(sx * dy - sy * dx) < length &&
          Math.abs(dx * Math.cos(spot.yaw) + dy * Math.sin(spot.yaw)) < length * 1e-6) return true;
    }
    return false;
  })));
});
