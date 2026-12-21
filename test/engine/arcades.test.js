import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { rayHitsBuilding } from '../../client/audio/spatial.js';
import { buildBuildings, planBuildingArcades } from '../../client/buildings/build.js';
import { CollisionWorld, buildingColliders } from '../../client/engine/collision.js';
import { Player, WALK_HEIGHT, WALK_RADIUS } from '../../client/engine/player.js';
import { findTeleportSpot } from '../../client/engine/teleport.js';
import { World } from '../../client/engine/world.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { ARCH, AREA, BF, LC, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { siteTiles } from '../buildings/infill-audit.mjs';

const rect = (w, s, e, n) => Float32Array.of(w, s, e, s, e, n, w, n);

function fixture(style = STYLE.EVORA_HISTORIC, outline = false) {
  const tile = emptyTile(0, 0, 0, 0);
  tile.key = '0/0/0/0';
  tile.terrain.heights.fill(20);
  tile.landcover.cls.fill(LC.PLAZA);
  const building = {
    id: 21, ring: rect(100, 100, 109, 114), holes: [], style,
    archetype: ARCH.HISTORIC_TOWNHOUSE, roofShape: ROOF.FLAT, roofHeight: 0,
    height: 11, minHeight: 0.001, levels: 3, groundZ: 20, baseZ: 20,
    flags: BF.HISTORIC,
  };
  tile.buildings.push(building);
  if (outline) tile.buildings.push({ ...building, id: 22, flags: BF.OUTLINE_HAS_PARTS, ring: rect(100, 100, 109, 114) });
  tile.areas.push({ name: style === STYLE.EVORA_HISTORIC ? 'Praça de Giraldo' : 'Praça', cls: AREA.PLAZA,
    rings: [rect(95, 88, 114, 100)] });
  tile.roads.push({ name: 'Arcadas', cls: ROAD.FOOTWAY, flags: 0, width: 1.8,
    pts: Float32Array.of(100, 100, 109, 100), z: Float32Array.of(20, 20) });
  return { tile, building };
}

function setup(tile) {
  const colliders = buildingColliders(tile, { arcadePlans: planBuildingArcades(tile) });
  const collision = new CollisionWorld();
  collision.add({ ...tile, colliders });
  const world = {
    ground: (e, n) => collision.ground(0, e, n),
    collideCircle: (...args) => collision.collide(0, ...args),
    spawn: World.prototype.spawn,
  };
  return { world, collision, colliders };
}

function move(player, world, key, seconds) {
  player.keys = new Set([key]);
  for (let i = 0; i < Math.round(60 * seconds); i++) player.update(1 / 60, world);
}

test('a player walks in, along and out of a Giraldo gallery and stops at shop fronts and at piers', () => {
  const { tile } = fixture();
  const { world, collision } = setup(tile);
  const player = new Player();
  player.teleport(0, 101.5, 98.5);
  move(player, world, 'KeyW', 3);
  assert.ok(player.n > 102.65 && player.n <= 103.1 - WALK_RADIUS + .002, player.n);
  move(player, world, 'KeyD', 4.3);
  assert.ok(player.e > 107.4 && player.n > 102);
  move(player, world, 'KeyS', 3.5);
  assert.ok(player.n < 98);
  player.teleport(0, 103, 98.5);
  move(player, world, 'KeyW', 3);
  assert.ok(Math.abs(player.n - (100 - WALK_RADIUS)) < .002, player.n);
  assert.ok(collision.overlaps(0, 101.5, 101.5, WALK_RADIUS, 24, 24 + WALK_HEIGHT));
});

test('the car stops outside a Giraldo gallery and switching to drive inside relocates it', () => {
  const { tile } = fixture();
  const { world, collision } = setup(tile);
  const player = new Player();
  player.teleport(0, 101.5, 96);
  player.cycle();
  player.update(0, world);
  // Entering the car turns it to the open road; face the gallery again.
  player.azimuth = player.yaw = 0;
  move(player, world, 'KeyW', 3);
  assert.ok(Math.abs(player.n - 99.05) < .02, player.n);
  player.teleport(0, 101.5, 101.5);
  player.cycle();
  player.keys.clear();
  player.update(1 / 60, world);
  assert.ok(player.grounded);
  assert.ok(!collision.collide(0, player.e, player.n, .95, player.h, player.h + WALK_HEIGHT, true).hit);
});

test('cold and transferred worker colliders allow teleport into the same gallery, including under an outline', async () => {
  const { tile } = fixture(STYLE.EVORA_HISTORIC, true);
  const target = { zone: 0, e: 101.5, n: 101.5 };
  const expected = { e: target.e, n: target.n, h: 20, mode: 'walk' };
  const payload = await buildTilePayload({ ...tile, quality: 'high' }, structuredClone(tile), { buildings: { buildBuildings } });
  const transfer = transferables(payload);
  const worker = structuredClone(payload, { transfer });
  const cold = buildingColliders(tile, { arcadePlans: planBuildingArcades(tile, { quality: 'high' }) });
  assert.deepEqual(worker.colliders, cold);
  for (const source of [tile, { ...tile, colliders: worker.colliders }]) {
    assert.deepEqual(findTeleportSpot(target, [source], { exact: true }), { ...expected, surface: 'exact' });
    assert.deepEqual(findTeleportSpot(target, [source]), { ...expected, pitch: 0, surface: 'arcade' });
    for (const blocked of [{ ...target, e: 103, n: 100.15 }, { ...target, n: 103.3 }]) {
      assert.equal(findTeleportSpot(blocked, [source], { exact: true }).surface, 'flight');
    }
  }
});

test('audio entering a gallery bay stays clear at ear height and hits a pier, the upper wall and the shop wall', () => {
  const { tile } = fixture();
  const { colliders } = setup(tile);
  const occluded = (e, n, h) => colliders.some(collider =>
    rayHitsBuilding({ e, n: 98, h }, { e, n, h }, collider));
  assert.equal(occluded(101.5, 102, 21.68), false);
  assert.equal(occluded(103, 102, 21.68), true);
  assert.equal(occluded(101.5, 102, 24.5), true);
  assert.equal(occluded(101.5, 104, 21.68), true);
});

for (const [style, kind] of [[STYLE.ALENTEJO_WHITE, 'alentejo'], [STYLE.PORTO_HISTORIC, 'porto']]) {
  test(`the ${kind} frontage planner opens the rendered arcade`, () => {
    const { tile, building } = fixture(style);
    const cold = planBuildingArcades(tile).get(building.ring);
    assert.equal(cold?.fronts[0]?.kind, kind);
    let visual;
    buildBuildings(tile, { onArcades(record, plan) { if (record === building) visual = plan; } });
    assert.deepEqual(visual, cold);
    const { collision } = setup(tile);
    assert.equal(collision.overlaps(0, 101.5, 100.6, WALK_RADIUS, 20, 20 + WALK_HEIGHT), false);
    assert.equal(planBuildingArcades({ ...tile, roads: [] }).size, 0);
  });
}

test('the three baked camera poses are walkable at eye height', t => {
  const shots = validateCameras(JSON.parse(readFileSync(new URL(
    '../../tools/qa/cameras/wave24-W152.json', import.meta.url), 'utf8')), { complete: true });
  assert.equal(shots.length, 3);
  for (const shot of shots) {
    const { tiles, neighbours, e, n } = siteTiles(shot);
    if (!tiles.length) return t.skip(`Baked tiles unavailable for ${shot.name}`);
    const target = { zone: 0, e, n };
    const arrival = findTeleportSpot(target, neighbours, { buildingRequest: { quality: 'high' } });
    assert.equal(arrival.surface, 'arcade', shot.name);
    assert.equal(arrival.e, e);
    assert.equal(arrival.n, n);
    assert.ok(Math.abs(shot.h - arrival.h - 1.68) < .002, shot.name);
  }
});
