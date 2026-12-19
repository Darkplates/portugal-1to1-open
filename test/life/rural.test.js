import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from '../bake.mjs';
import { MODEL, STRIDE } from '../../client/landscape/build.js';
import { RURAL_REACH, RURAL_SCATTER, mountRuralLife, ruralOpen, ruralPose, RuralLife } from '../../client/life/rural-runtime.js';
import { inspectRuralViews, readRuralViews } from './rural-client.mjs';

test('Rural schedules follow the work season, hour and weather', () => {
  for (const [kind, date, outside, start, closed] of [
    ['cork', 707, 531, 7, 13], ['vine', 922, 1008, 8, 14], ['tractor', 1007, 914, 9, 14],
    ['flock', 515, undefined, 7, 12], ['crossing', 615, undefined, 7, 14],
    ['fountain', 614, undefined, 8, 14], ['bench', 614, undefined, 9, 13],
    ['dog', 614, undefined, 9, 14], ['chickens', 614, undefined, 9, 21],
  ]) {
    assert.ok(ruralOpen(kind, date, start, true), kind);
    assert.equal(ruralOpen(kind, date, closed, true), false, kind);
    assert.equal(ruralOpen(kind, date, start, false), false, kind);
    if (outside) assert.equal(ruralOpen(kind, outside, start, true), false, kind);
  }
  for (const [kind, first, last] of [['cork', 601, 831], ['vine', 915, 1007], ['tractor', 915, 1007]]) {
    assert.ok(ruralOpen(kind, first, 9, true));
    assert.ok(ruralOpen(kind, last, 17, true));
  }
  assert.equal(ruralOpen('cork', 901, 9, true), false);
});

test('Vine and cork workers require the matching Landscape or Props worker payload', () => {
  assert.deepEqual(RURAL_SCATTER, { VINE: MODEL.VINE, TRELLIS: MODEL.TRELLIS, OAK: MODEL.OAK,
    MONTADO_OAK: MODEL.MONTADO_OAK, STRIDE });
  const points = [{ x: 14, y: 12, h: 4, id: 33, source: 89 }, { x: 16, y: 12, h: 4, id: 34, source: 89 }];
  const rural = { groups: [], vine: points, oak: points, seed: 474 };
  assert.deepEqual(mountRuralLife(rural, { plugins: {} }), []);
  const rows = new Float32Array([15, 4, -10.5, 0, 8, 1, .6, 10, 0, 0, 15, 4, -13.5, 0, 8, 1, .6, 10, 0, 0]);
  const fixture = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 13, 4, -12, 1]);
  const mounted = { plugins: { landscape: { groups: [{ model: MODEL.VINE, values: rows }] } },
    instances: [{ model: 'montado-cork-stripped', matrices: fixture }] };
  const groups = mountRuralLife(rural, mounted);
  assert.deepEqual(groups.map(p => p.kind), ['cork', 'vine']);
  assert.deepEqual(groups, mountRuralLife(rural, mounted));
  assert.ok(groups[1].members.every(p => p.y > 10.5 && p.y < 13.5));
});

test('Rural instances respect the 250 metre cutoff, debit the published cost and keep the tractor heading', () => {
  const member = { role: 'tractor', x: 25, y: 32, dx: 12, dy: 0, heights: [4, 4], yaw: -Math.PI / 2, radius: 3.45, seed: 25 };
  const site = { kind: 'tractor', id: 49, members: [member] }, tile = { key: 'trial', zone: 0, originX: 0, originY: 0, size: 512, events: [site] };
  const clock = { monthDay: 924, day: 20720, hour: 10, dry: true, time: 19 };
  const a = ruralPose(tile, site, member, clock), b = ruralPose(tile, site, member, { ...clock, time: 41 });
  assert.equal(a.yaw, b.yaw);
  assert.notDeepEqual(a.pose, b.pose);
  const life = new RuralLife(), batch = { max: 32, used: 0, triangles: 73 };
  const player = { zone: 0, e: a.pose.e - RURAL_REACH - .01, n: a.pose.n, h: a.pose.h };
  const models = { batch: () => batch, put: () => { batch.used++; } };
  life.tiles.set(tile.key, tile);
  life.submit(models, player, 'high', () => true, clock, 100, [], true);
  assert.equal(batch.used, 0);
  player.e += .02;
  life.submit(models, player, 'high', () => true, clock, 72, [], true);
  assert.equal(batch.used, 0);
  life.submit(models, player, 'high', () => true, clock, 73, [], true);
  assert.equal(batch.used, 1);
  assert.equal(life.triangles, 73);
  assert.equal(life.witnesses[0].model, 'rural-tractor@far');
});

test('A complete flock fits the local budget by drawing distant animal geometry first', () => {
  const member = (role, i) => ({ role, x: 25 + i, y: 32, dx: 5, dy: 0, heights: [4, 4], yaw: -Math.PI / 2,
    radius: .5, seed: i });
  const members = [member('shepherd', 0), member('dog', 1), ...Array.from({ length: 9 }, (_, i) => member('sheep', i + 2))];
  const site = { kind: 'flock', id: 49, members };
  const tile = { key: 'trial', zone: 0, originX: 0, originY: 0, size: 512, events: [site] };
  const clock = { monthDay: 615, day: 20720, hour: 10, dry: true, time: 19 };
  const life = new RuralLife(), storage = new Map();
  function batch(name) {
    if (!storage.has(name)) storage.set(name, { max: 30, used: 0, triangles: name.endsWith('@far') ? 60 : 315 });
    return storage.get(name);
  }
  const models = { batch, put: name => batch(name).used++, putOutdoor: (_a, _b, far) => batch(far ? 'sheep@far' : 'sheep').used++ };
  life.tiles.set(tile.key, tile);
  life.submit(models, { zone: 0, e: 5, n: 32, h: 4 }, 'high', () => true, clock, 4700, [], true);
  assert.equal(life.witnesses.length, members.length);
  assert.equal(batch('sheep').used, 0);
  assert.equal(batch('sheep@far').used, 9);
  assert.equal(batch('rural-shepherd').used, 1);
  assert.equal(batch('rural-dog').used, 1);
  assert.equal(life.triangles, 1170);
});

test('The rural cameras publish worker-anchored actors through the complete Life plugin', {
  skip: !existsSync('data/tiles-v10/places.json'),
}, async t => {
  const views = readRuralViews();
  assert.ok(views.length >= 12 && views.length <= 16);
  assert.deepEqual([...new Set(views.map(view => view.rural.kind))].sort(),
    ['bench', 'chickens', 'cork', 'crossing', 'dog', 'flock', 'fountain', 'tractor', 'vine']);
  await inspectRuralViews(views, { report: result =>
    t.diagnostic(`${result.name}: ${result.nearby.length} target instances, ${result.ruralTriangles} rural triangles`) });
});
