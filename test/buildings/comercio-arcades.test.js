import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBuildings, planBuildingArcades } from '../../client/buildings/build.js';
import { buildingColliders, CollisionWorld } from '../../client/engine/collision.js';
import { tileKey } from '../../client/engine/lod.js';
import { Player, WALK_HEIGHT, WALK_RADIUS } from '../../client/engine/player.js';
import { findTeleportSpot } from '../../client/engine/teleport.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { readTile } from './infill-audit.mjs';

const root = 'data/tiles-v10';
const tile = readTile(-171, -208, root);
const neighbours = tile ? [-172, -171, -170].flatMap(x => [-209, -208, -207]
  .filter(y => x !== -171 || y !== -208).map(y => readTile(x, y, root))).filter(Boolean) : [];
const opts = { quality: 'high', neighbours };
const skipped = tile ? false : 'Praça do Comércio v10 fixture unavailable';
const expected = new Map([
  [-1388351, 'north'], [96313048, 'north'], [-3282309, 'north'], [96315937, 'north'],
  [-1388355, 'east'], [-275363, 'east'], [96315896, 'west'],
]);

function plansById() {
  const plans = planBuildingArcades(tile, opts);
  return new Map(tile.buildings.filter(b => plans.has(b.ring)).map(b => [b.id, plans.get(b.ring)]));
}

const median = values => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];

test('Comércio opens its surveyed wings at the mapped square and retains the three north openings', { skip: skipped }, () => {
  const plans = plansById();
  const visible = new Map();
  buildBuildings(tile, { ...opts, onArcades: (building, plan) => visible.set(building.id, plan) });
  assert.deepEqual(visible, plans);
  assert.equal(plans.size, expected.size);
  const lengths = { north: 0, east: 0, west: 0 };
  const widths = [], pitches = [], crowns = [], depths = [];
  for (const [id, direction] of expected) {
    const [front] = plans.get(id).fronts;
    assert.equal(front.kind, 'terreiro');
    assert.equal(front.wing, direction);
    lengths[direction] += front.len;
    depths.push(front.depth);
    for (const [from, to] of front.piers.slice(1, -1)) widths.push(to - from);
    for (const { from, to, start, end, spring, grade } of front.openings) {
      pitches.push(end - start);
      crowns.push(spring + (to - from) * .5 - grade);
    }
  }
  // Frontage lengths surveyed along v10 way 677181958, excluding Rua do Ouro,
  // Rua da Prata and the triumphal arch. The runs include their end piers.
  for (const [wing, surveyed] of Object.entries({ north: 143.02, east: 131.82, west: 132.31 })) {
    assert.ok(lengths[wing] >= .85 * surveyed && lengths[wing] < surveyed + 3, wing + ': ' + lengths[wing]);
  }
  assert.ok(median(pitches) >= 4.4 && median(pitches) <= 4.8);
  assert.ok(Math.min(...pitches) >= .75 * median(pitches) && Math.max(...pitches) < 6.2);
  assert.ok(median(widths) >= 1.15 && median(widths) <= 1.55);
  assert.ok(Math.min(...crowns) >= 5 && Math.max(...crowns) <= 7);
  assert.ok(median(depths) >= 4 && median(depths) <= 6);
  for (const [left, right] of [[-1388351, 96313048], [96313048, -3282309], [-3282309, 96315937]]) {
    const a = plans.get(left).fronts[0].b, b = plans.get(right).fronts[0].a;
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 12);
  }
  const northEast = plans.get(-1388355).fronts[0], southEast = plans.get(-275363).fronts[0];
  assert.ok(northEast.openEnd && southEast.openStart);
  assert.ok(Math.hypot(...northEast.back[1].map((x, i) => x - southEast.back[0][i])) < .05);
  assert.equal(planBuildingArcades({ ...tile, areas: [] }, opts).size, 0);
  for (const neighbour of neighbours) {
    assert.equal([...planBuildingArcades(neighbour, { ...opts, neighbours: [tile, ...neighbours] }).values()]
      .some(plan => plan.fronts.some(front => front.kind === 'terreiro')), false);
  }
});

test('the streamed capsule walks each Comércio wing and exits through an arch', { skip: skipped }, async t => {
  const plans = plansById();
  const key = tileKey(tile.zone, tile.level, tile.x, tile.y);
  const payload = await buildTilePayload({ ...tile, key, quality: 'high', neighbours,
    landmarkIds: ['arco-da-rua-augusta'] }, tile, { buildings: { buildBuildings } });
  const streamed = { ...tile, key, colliders: payload.colliders };
  const collision = new CollisionWorld();
  collision.add(streamed);
  for (const other of neighbours) collision.add({ ...other,
    key: tileKey(other.zone, other.level, other.x, other.y), colliders: buildingColliders(other) });
  let clearBays = 0;
  for (const { fronts } of plans.values()) for (const front of fronts) {
    const { a, ux, uy } = front;
    for (const bay of front.openings) {
      const u = (bay.from + bay.to) * .5;
      for (let i = 0; i <= 21; i++) {
        const depth = -.8 + i * .2;
        const e = tile.originX + a[0] + ux * u - uy * depth;
        const n = tile.originY + a[1] + uy * u + ux * depth;
        const { h, water } = collision.ground(0, e, n);
        assert.ok(!water);
        assert.ok(!collision.overlaps(0, e, n, WALK_RADIUS, h, h + WALK_HEIGHT));
      }
      clearBays++;
    }
  }
  assert.ok(clearBays >= 80, clearBays + ' clear bays');
  t.diagnostic(clearBays + ' clear bays across the three wings');
  const world = {
    ground: (e, n) => collision.ground(0, e, n),
    collideCircle: (...args) => collision.collide(0, ...args),
  };
  const move = (player, key, distance) => {
    player.keys = new Set([key]);
    for (let i = 0; i < Math.round(60 * distance / 1.4); i++) player.update(1 / 60, world);
  };
  const wingChecks = [[96313048, 6, 96313048], [-1388355, 42, -275363], [96315896, 6, 96315896]];
  for (const [id, u, exitId] of wingChecks) {
    const front = plans.get(id).fronts[0];
    const { a, ux, uy } = front;
    const e = tile.originX + a[0] + ux * u - uy * 3.5, n = tile.originY + a[1] + uy * u + ux * 3.5;
    const target = { zone: 0, e, n };
    const arrival = findTeleportSpot(target, [tile, ...neighbours], { buildingRequest: opts });
    assert.equal(arrival.surface, 'arcade');
    assert.deepEqual(arrival, findTeleportSpot(target, [streamed, ...neighbours], { buildingRequest: opts }));
    const player = new Player();
    player.teleport(0, e, n);
    assert.ok(player.finishTeleport(target, { ...arrival, yaw: Math.atan2(-ux, uy) }));
    move(player, 'KeyW', 33.6);
    const travelled = Math.hypot(player.e - e, player.n - n);
    assert.ok(travelled >= 33.5, front.wing + ': ' + travelled + ' m');
    const exit = plans.get(exitId).fronts[0];
    const offset = () => [player.e - tile.originX - exit.a[0], player.n - tile.originY - exit.a[1]];
    const [x, y] = offset();
    const along = x * exit.ux + y * exit.uy;
    const bay = exit.openings.find(bay => bay.end >= along);
    const slide = (bay.from + bay.to) * .5 - along;
    player.yaw = Math.atan2(-exit.ux, exit.uy);
    move(player, slide < 0 ? 'KeyS' : 'KeyW', Math.abs(slide));
    player.yaw = Math.atan2(-exit.uy, -exit.ux);
    move(player, 'KeyW', 7);
    const [dx, dy] = offset();
    const squareward = dx * exit.uy - dy * exit.ux;
    assert.ok(squareward > 2.8, front.wing + ': ' + squareward + ' m outside');
    t.diagnostic(front.wing + ': ' + travelled.toFixed(2) + ' m along the gallery, ' + squareward.toFixed(2) + ' m into the square');
  }
});
