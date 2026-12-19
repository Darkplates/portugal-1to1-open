import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { AREA, LC, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { insidePolygon } from '../../client/decor/sites.js';
import { local } from '../../client/decor/batches.js';
import { CivicLife, civicMotion, civicOpen, terraceCount } from '../../client/life/civic-runtime.js';
import { marketWeekday, planCivic } from '../../client/life/civic-sites.js';
import { marketAreas } from '../../client/life/market-areas.js';
import { LifeModels } from '../../client/life/models.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { terrainSampler } from '../../client/ground/terrain.js';
import views from '../../tools/qa/cameras/polish-w358-r12.json' with { type: 'json' };
import decorViews from '../../tools/qa/cameras/polish-w353-r10.json' with { type: 'json' };
import { THREE } from './three.mjs';

const skip = !existsSync('data/tiles-v10/places.json') && 'The v10 fixture is absent';
const calendarDay = iso => Date.parse(iso) / 86_400_000;
const day = calendarDay('2026-09-18');
const position = (x, y, h = 0, yaw = 0) => ({ x, y, h, yaw });
const line = [{ x: 10, y: 33, h: 0, d: 0 }, { x: 25, y: 33, h: 0, d: 15 }];

function fixture({ benches = [], terraces = [], routes = [], market = [], table, originX = 0 } = {}) {
  return { benches, seats: benches, terraces, routes, market, table, originX, originY: 0, size: 512, zone: 0,
    ground: (_x, _y, hint) => hint, clear: () => true, waiters: [] };
}

function capture(tiles, clock = {}, eye = { zone: 0, e: 10, n: 9, h: 1.65 }, quality = 'high', legacy = [], visible = () => true) {
  const civic = new CivicLife(), calls = [];
  for (const [key, tile] of tiles.entries()) civic.tiles.set(key, tile);
  const runtime = new LifeModels({ THREE, player: eye, scene: new THREE.Group(), uniforms: {}, services: {} });
  try {
    const models = {
      batch: name => runtime.batch(name),
      put(name, pose, yaw, grade, seed) {
        const batch = runtime.batch(name);
        batch.used++;
        calls.push({ name, ...pose, yaw, grade, seed, cost: batch.triangles });
      },
    };
    const used = civic.submit(models, eye, quality, visible, { day, hour: 10, weekday: 5, time: 8.76667, dry: true,
      density: 1, ...clock }, legacy);
    assert.equal(used, calls.reduce((sum, p) => sum + p.cost, 0));
    return { calls, used, civic };
  } finally { runtime.dispose(); }
}

test('civic civil-time boundaries and date-seeded terrace capacity', () => {
  for (const [name, ranges] of [
    ['bench', [[9, 12], [15, 19]]], ['cards', [[9, 12], [15, 19]]],
    ['shopper', [[8, 12]]], ['dog', [[6, 9], [17, 22]]],
  ]) {
    for (const [a, b] of ranges) {
      assert.equal(civicOpen(name, a - .001), false);
      assert.equal(civicOpen(name, a), true);
      assert.equal(civicOpen(name, b - .001), true);
      assert.equal(civicOpen(name, b), false);
    }
  }
  let different = 0, busy = 0, thin = 0;
  for (let id = 0; id < 350; id++) {
    const counts = [9, 10.999, 13, 14.499, 19.5, 21.999].map(h => terraceCount(id, day, h, 3));
    assert.ok(counts.every(n => n === 2 || n === 3));
    assert.equal(terraceCount(id, day, 3, 3), 0);
    assert.ok(terraceCount(id, day, 23, 3) <= 1);
    assert.ok(terraceCount(id, day, 10, 2) <= 2);
    assert.equal(terraceCount(id, day, 10, 0), 0);
    busy += counts[0];
    thin += terraceCount(id, day, 23, 3);
    different += Number(terraceCount(id, day, 10, 3) !== terraceCount(id, day + 1, 10, 3));
  }
  assert.ok(different > 55 && busy > 800 && thin < 70);
  for (let zone = 0; zone < 5; zone++) {
    for (const id of [-11354, 24578]) {
      const weekday = marketWeekday(zone, id);
      assert.equal(Array.from({ length: 7 }, (_, i) => civicOpen('stall', 10, i, weekday)).filter(Boolean).length, 1);
      assert.equal(civicOpen('stall', 6.999, weekday, weekday), false);
      assert.equal(civicOpen('stall', 7, weekday, weekday), true);
      assert.equal(civicOpen('stall', 12.999, weekday, weekday), true);
      assert.equal(civicOpen('stall', 13, weekday, weekday), false);
    }
  }
});

test('Terrace mounts and bench surfaces supply seat heights and retain existing occupants', () => {
  const terrace = { ...position(10, 12, 4), id: 12, people: [
    { x: 9.41, y: 12, z: 3.93, seat: .46, yaw: -Math.PI / 2 },
    { x: 10.59, y: 12, z: 4.02, seat: .46, yaw: Math.PI / 2 },
  ] };
  const bench = { ...position(14, 14, 4.1), seat: .438, id: 37 };
  const existing = [{ kind: 'terrace', at: { e: 9.41, n: 12, h: 3.93 } }];
  const tile = fixture({ benches: [bench], terraces: [terrace] });
  const { calls } = capture([tile], { hour: 10 }, undefined, 'high', existing);
  const diners = calls.filter(p => p.name.startsWith('civic-diner'));
  assert.ok(diners.length <= 1);
  assert.ok(diners.every(p => p.e === 10.59 && Math.abs(p.h + .434 - (4.02 + .46)) < 1e-8));
  const coffee = calls.filter(p => p.name === 'civic-coffee');
  assert.ok(coffee.length >= 1);
  assert.ok(coffee.every(p => p.h === 4.746 && Math.abs(p.e - 10) < .20));
  const dinner = capture([tile], { hour: 20.5 }).calls;
  assert.ok(dinner.some(p => p.name === 'civic-meal' && p.h === 4.746));
  assert.ok(dinner.every(p => !p.name.startsWith('civic-elder') && !p.name.startsWith('civic-news')));
});

test('Walking poses stay on their route, turn at its ends and select LOD by distance', () => {
  const id = 9154, route = { ...position(17, 33), id, kind: 'dog', line, length: 15 };
  const tile = fixture({ routes: [route] });
  const seed = hash32(id, day);
  for (let t = 0; t < 63; t += .1) {
    const p = civicMotion(route, t, seed, 1.12), q = civicMotion(route, t + .1, seed, 1.12);
    assert.deepEqual(p, civicMotion(route, t, seed, 1.12));
    assert.ok(p.x >= 10 && p.x <= 25 && p.y === 33 && p.h === 0);
    assert.ok(Math.hypot(p.x - q.x, p.y - q.y) <= .11201);
    const [x, y] = local(p, .78, 0, -.47);
    assert.ok(Math.hypot(x - p.x, y - p.y) < .92);
  }
  const near = capture([tile], { hour: 8 }).calls.find(p => p.name.startsWith('civic-dog'));
  const far = capture([tile], { hour: 8 }, { zone: 0, e: 10, n: -33 }).calls.find(p => p.name.startsWith('civic-dog'));
  assert.ok(near && far && !near.name.endsWith('@far') && far.name.endsWith('@far'));
  assert.ok(far.cost < near.cost * .25);
  assert.equal(near.e, far.e);
  assert.equal(near.n, far.n);
  assert.deepEqual(capture([tile], { hour: 13 }).calls, []);
});

test('crowded market is bounded, stream-order independent and submits attached actors only with furniture', () => {
  const weekday = 5, stamp = { hour: 10, weekday };
  const stalls = Array.from({ length: 120 }, (_, i) => ({ ...position(10 + i % 12 * 4, 12 + Math.floor(i / 12) * 6.1),
    id: i + 1, weekday }));
  const table = { ...position(6, 13), id: 23 };
  const tiles = [fixture({ market: stalls.slice(0, 60), table }), fixture({ market: stalls.slice(60) })];
  for (const [quality, budget] of [['low', 4200], ['medium', 6800], ['high', 10400], ['ultra', 13800]]) {
    const { calls, used, civic } = capture(tiles, stamp, undefined, quality);
    assert.ok(used <= budget && used > budget - 420);
    assert.deepEqual(capture([...tiles].reverse(), stamp, undefined, quality).calls, calls);
    const furniture = calls.filter(p => p.name.startsWith('civic-stall'));
    assert.ok(furniture.length >= 3, `${quality} has ${furniture.length} booths`);
    assert.ok(furniture.every(p => civic.blocked(p.e, p.n, p.h)));
    assert.ok(calls.filter(p => /civic-(vendor|market-shopper)/.test(p.name))
      .every(p => furniture.some(s => s.seed === p.seed && Math.hypot(s.e - p.e, s.n - p.n) < 2)));
    assert.deepEqual(capture(tiles, stamp, undefined, quality, [], () => false).calls, []);
  }
  assert.ok(capture(tiles, { hour: 10, weekday: 6 }).calls.every(p => p.name.startsWith('civic-game') || p.name.startsWith('civic-cards')));
  assert.ok(capture(tiles, { hour: 13, weekday: 5 }).calls.every(p => !p.name.startsWith('civic-stall')));
});

test('an appointed market keeps its footprints inside the mapped area on v10', { skip }, () => {
  const read = tileReader('data/tiles-v10');
  for (const id of [104213923, -19113876, 619416530]) {
    let count = 0;
    for (const [key, polygons] of Object.entries(marketAreas)) {
      const rows = polygons.filter(row => row[0] === id);
      if (!rows.length) continue;
      const [zone, x, y] = key.split('/').map(Number), tile = read(zone, x, y);
      if (!tile) continue;
      const sites = planCivic(tile, terrainSampler(tile));
      for (const stall of sites?.stalls.filter(p => p.market === id) ?? []) {
        count++;
        assert.equal(stall.weekday, marketWeekday(zone, id));
        for (const a of [-1.46, 1.46]) for (const b of [-1.06, 1.06]) {
          const [sx, sy] = local(stall, a, 0, b);
          assert.ok(rows.some(row => insidePolygon(row[2], sx, sy)));
        }
      }
    }
    assert.ok(count >= 5, `${id} has only ${count} fitted stalls`);
  }
});

test('urban park walking needs dry grade and is kept clear of aboveground tram and link segments', () => {
  const tile = emptyTile(0, 0, 2, 3);
  tile.landcover.cls.fill(LC.GRASS);
  tile.terrain.heights.fill(12);
  tile.areas.push({ cls: AREA.PARK, rings: [[10, 10, 100, 10, 100, 100, 10, 100]] });
  const footprint = Float32Array.of(20, 42, 84, 42);
  tile.roads.push({ id: 1, cls: ROAD.FOOTWAY, width: 3, pts: footprint, z: Float32Array.of(12, 12) });
  const ground = terrainSampler(tile);
  assert.ok(planCivic(tile, ground)?.routes.some(p => p.kind === 'dog'));
  for (const cls of [ROAD.LINK, ROAD.TRAM]) {
    tile.roads.push({ id: 2, cls, width: 4, pts: footprint });
    assert.equal(planCivic(tile, ground)?.routes.length ?? 0, 0);
    tile.roads.pop();
  }
  assert.equal(planCivic(tile, ground, { level: () => 12.05 })?.routes.length ?? 0, 0);
});

test('Round 12 manifest preserves the terrace camera transforms at 10:00 and 20:30', () => {
  validateCameras(views, { complete: true });
  assert.ok(views.length >= 16 && views.length <= 20 && views.every(v => Number.isFinite(v.h) && v.eye == null));
  for (const v of views.filter(v => v.name.startsWith('terrace'))) {
    assert.ok([10, 20.5].includes(v.time));
    assert.ok(decorViews.some(p => ['lat', 'lon', 'h', 'yaw', 'pitch'].every(k => v[k] === p[k])));
  }
});

test('ground, buildings, fitted furniture and Life share depth at the civic cameras', { skip }, async t => {
  const { civicScene } = await import('./civic-scene.mjs');
  for (const view of views) await t.test(view.name, async () => {
    const { hits } = await civicScene(view);
    const role = view.name.split('-')[0];
    const expected = {
      terrace: /^civic-diner/,
      bench: /^civic-(elder|news)/,
      cards: /^civic-cards/,
      market: /^civic-stall/,
      dog: /^civic-dog/,
      shopper: /^civic-shopper/,
      waiter: /^civic-waiter/,
    }[role];
    assert.ok(hits.some(p => expected.test(p.name) && p.pixels >= 180 && p.d < 24), JSON.stringify(hits.slice(0, 12)));
    if (role === 'market') {
      assert.ok(hits.filter(p => /^civic-stall/.test(p.name) && p.d < 30).length >= 3);
      assert.ok(hits.some(p => /^civic-(vendor|market-shopper)/.test(p.name) && p.pixels >= 120));
    }
    if (role === 'terrace') assert.ok(hits.some(p => p.name === (view.time === 10 ? 'civic-coffee' : 'civic-meal') && p.pixels >= 12));
    if (view.name === 'terrace-viseu-coffee') assert.ok(hits.some(p => p.name.startsWith('civic-waiter') && p.pixels >= 400));
    if (role === 'cards') assert.ok(hits.some(p => p.name === 'civic-game-table' && p.pixels >= 150));
    if (role === 'dog') assert.ok(hits.some(p => p.dogPixels >= 90));
  });
});
