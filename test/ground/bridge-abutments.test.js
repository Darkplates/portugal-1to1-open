import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { tileOf } from '../../shared/geo.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { abutmentRepairs } from '../../client/ground/bridge-abutment-repair-data.js';
import { ROAD_LIFT } from '../../client/ground/roads.js';
import { waterfrontDecks } from '../../client/ground/decks.js';
import { SAO_PEDRO_ACCESS, SAO_PEDRO_CREST, SAO_PEDRO_RESERVOIR } from '../../client/ground/sao-pedro-dam.js';
import { sharpJoins } from './bridge-abutment-plan.mjs';
import { abutmentCameraName } from './bridge-abutment-cameras.mjs';
import { bridgeHit } from './bridge-contact-cameras.mjs';
import { bridgeRays } from './bridge-contact-mesh.mjs';
import { readBridgeTile } from './bridge-contact-screen.mjs';
import { clientReader } from './w354-r10-client.mjs';
import views from '../../tools/qa/cameras/polish-w354-r20.json' with { type: 'json' };

const root = 'data/tiles-v10';
const requireBake = { skip: !existsSync(`${root}/manifest.json`) && 'The v10 bake is unavailable' };
const read = clientReader();

function tileAt(zone, e, n) {
  return readBridgeTile(root, `${zone}/${tileOf(0, e, n).join('/')}`);
}

function query(payload, e, n, expected, key, band = 0.3) {
  const point = { x: e - payload.originX, y: n - payload.originY, expected, rail: false };
  const meshes = key ? payload.meshes.filter(mesh => mesh.key === key).map(mesh => ({ ...mesh, key: 'gnd.asphalt' })) : payload.meshes;
  bridgeRays(meshes, [point], band);
  return point;
}

test('one absolute camera covers every corrected abutment and the São Pedro dam', () => {
  validateCameras(views);
  assert.deepEqual(views.map(view => view.name), abutmentRepairs.map(({ zone, id }) => abutmentCameraName(zone, id))
    .concat(abutmentCameraName(0, SAO_PEDRO_ACCESS)));
  assert.ok(views.every(view => view.eye === undefined && view.h > view.target.h));
});

test('the Coruche and Guimarães approaches close the full width of their sharp bends', requireBake, async t => {
  for (const { zone, id, other, e, n } of sharpJoins) {
    const tile = tileAt(zone, e, n);
    const old = bridgeHit(tile, id, e, n, false);
    const next = bridgeHit(tile, other, e, n);
    const deck = bridgeHit(tile, id, e, n);
    assert.ok(old.h - next.h > 4.9);
    assert.ok(Math.abs(deck.h - next.h) < 0.01);
    const body = await read(tile.x, tile.y, 0, zone);
    const [u, v] = [deck, next].map(({ road }) => {
      const { pts, z } = road;
      const from = Math.hypot(tile.originX + pts[0] - e, tile.originY + pts[1] - n) < 0.035;
      const i = from ? 1 : z.length - 2, dx = tile.originX + pts[i * 2] - e, dy = tile.originY + pts[i * 2 + 1] - n;
      const length = Math.hypot(dx, dy);
      return [dx / length, dy / length];
    });
    const turn = Math.sign(u[0] * v[1] - u[1] * v[0]);
    const heading = Math.atan2(-u[0] * turn, u[1] * turn);
    const angle = heading + Math.atan2(-(u[0] * v[1] - u[1] * v[0]), -(u[0] * v[0] + u[1] * v[1])) / 2;
    for (const r of [0, 0.8, 1.5, 2]) {
      const point = query(body, e + Math.cos(angle) * r, n + Math.sin(angle) * r, deck.h + ROAD_LIFT, 'gnd.asphalt');
      assert.ok(point.error < 0.025, `${id} outside bend has running pavement at radius ${r}`);
    }
    assert.equal(waterfrontDecks(tile).roads.get(tile.roads.find(road => road.id === id)), deck.road);
    const inside = query(body, e + u[0] * 2.4 - Math.cos(angle) * 2.1, n + u[1] * 2.4 - Math.sin(angle) * 2.1,
      deck.h + 0.88, 'gnd.kerb', 0.25);
    assert.equal(inside.h, undefined, `${id} has no parapet across the turning area`);
    t.diagnostic(`${id} step ${Math.abs(old.h - next.h).toFixed(3)} m -> ${Math.abs(deck.h - next.h).toFixed(3)} m`);
  }
});

test('São Pedro retains the v10 reservoir and seats the intake walkway on the documented dam crest', requireBake, async t => {
  const e = 33466.89, n = -174946.65, south = [33434.11, -175005.88];
  const tile = tileAt(0, e, n), body = await read(tile.x, tile.y);
  const reservoir = tile.areas.find(area => area.id === SAO_PEDRO_RESERVOIR);
  assert.ok(reservoir && Math.abs(reservoir.z - 134.41) < 0.01);
  const crest = bridgeHit(tile, 503888906, e, n), deck = bridgeHit(tile, SAO_PEDRO_ACCESS, e, n);
  assert.ok(Math.abs(crest.h - 144.5) < 0.005 && Math.abs(deck.h - crest.h) < 0.005);
  assert.equal(deck.road.width, 2.4);
  const west = [33343.87, -174857.59], westTile = tileAt(0, ...west);
  assert.ok(Math.abs(bridgeHit(westTile, 503890084, ...west).h - bridgeHit(westTile, 503890078, ...west).h) < 0.005);
  for (const t of [0.2, 0.5, 0.8]) {
    const x = e + t * (south[0] - e), y = n + t * (south[1] - n);
    const water = query(body, x, y, reservoir.z, 'gnd.water');
    assert.ok(water.error < 0.015 && Math.abs(water.h - 134.41) < 0.015);
    const running = query(body, x, y, SAO_PEDRO_CREST + ROAD_LIFT, 'gnd.asphalt');
    assert.ok(running.error < 0.015 && running.h - water.h > 10);
  }
  const length = Math.hypot(south[0] - e, south[1] - n);
  const end = [south[0] + (south[0] - e) * 0.65 / length, south[1] + (south[1] - n) * 0.65 / length];
  assert.ok(query(body, ...end, SAO_PEDRO_CREST + ROAD_LIFT, 'gnd.kerb').error < 0.02);
  const e0 = (2 * e + south[0]) / 3, n0 = (2 * n + south[1]) / 3;
  const e1 = (e + 2 * south[0]) / 3, n1 = (n + 2 * south[1]) / 3;
  for (const [x, y] of [[e0, n0], [e1, n1]]) {
    const top = query(body, x, y, SAO_PEDRO_CREST - 0.4, 'gnd.kerb', 0.12);
    assert.ok(top.error < 0.015, 'Each of the two intake walkway piers meets the deck');
  }
  t.diagnostic(`v10 water ${reservoir.z.toFixed(3)} m, crest ${crest.h.toFixed(3)} m`);
});

test('the national water-floor correction ties into both EN 125 approaches', requireBake, async () => {
  for (const [id, other, e, n] of [
    [18502960, 18502957, -48502.09, -283418.90],
    [18502961, 18502954, -48499.25, -283412.12],
  ]) {
    const tile = tileAt(0, e, n);
    const original = bridgeHit(tile, id, e, n, false), road = bridgeHit(tile, other, e, n);
    const deck = bridgeHit(tile, id, e, n);
    assert.ok(Math.abs(original.h - bridgeHit(tile, other, e, n, false).h - 5) < 0.01);
    assert.ok(Math.abs(deck.h - road.h) < 0.01);
    const body = await read(tile.x, tile.y);
    assert.ok(query(body, e, n, deck.h + ROAD_LIFT, 'gnd.asphalt').error < 0.04);
  }
});
