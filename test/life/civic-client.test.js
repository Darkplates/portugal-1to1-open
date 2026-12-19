import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from '../bake.mjs';
import { createUniforms } from '../../client/engine/plugins.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { LifeRuntime } from '../../client/life/plugin.js';
import { CivicLife } from '../../client/life/civic-runtime.js';
import { WalkerSpace } from '../../client/life/walker-space.js';
import { makeClientProbe, withBundle } from './civic-client.mjs';
import { THREE } from './civic-matrix.mjs';
import views from '../../tools/qa/cameras/polish-w358-r13.json' with { type: 'json' };

test('Round 13 copies the original 19 poses, dates and hours verbatim', () => {
  const load = round => readFileSync(new URL(`../../tools/qa/cameras/polish-w358-r${round}.json`, import.meta.url));
  assert.deepEqual(load(13), load(12));
});

test('cards-nazare retains the HEAD pedestrians and publishes the card game through the real worker and Life plugin',
  { skip: !existsSync('data/tiles-v10/places.json') }, async t => {
    const view = views.find(pose => pose.name === 'cards-nazare');
    const base = await withBundle(false, async url => (await makeClientProbe(url))(view));
    const candidate = await withBundle(true, async url => (await makeClientProbe(url))(view, true));
    assert.ok(base.pedestrians > 0, 'Empty control scene');
    assert.equal(base.civic, 0);
    assert.equal(candidate.graphTiles, base.graphTiles);
    assert.equal(candidate.weekday, 5);
    assert.ok(candidate.pedestrians >= base.pedestrians, `${base.pedestrians} → ${candidate.pedestrians}`);
    assert.ok(candidate.civic > 0 && candidate.roles['civic-cards'] > 0);
    assert.ok(candidate.subjects.some(p => p.name === 'civic-cards' && p.pixels > 180));
    assert.ok(candidate.subjects.some(p => p.name === 'civic-game-table' && p.pixels > 150));
    t.diagnostic(`HEAD ${base.pedestrians} unique pedestrians, candidate ${candidate.pedestrians}, ${candidate.civic} civic instances in view`);
  });

test('Market fitting keeps only the stalls that clear the mounted Props instance footprint', () => {
  const civic = new CivicLife(), config = { zone: 0, originX: 0, originY: 0, size: 512 };
  const placements = [8, 24].map((x, id) => ({ id, x, y: 8, h: 2, yaw: .44, weekday: 0 }));
  const data = { ...config, civic: { stalls: placements } };
  const clearance = { blocked: () => false, surface: () => undefined };
  civic.add('test', data, config, undefined, clearance);
  assert.deepEqual(civic.tiles.get('test').market, placements);
  const transform = new THREE.Object3D();
  transform.position.set(8, 2, -8);
  transform.updateMatrix();
  const props = { model: 'market-stall@far', matrices: Float32Array.from(transform.matrix.elements) };
  civic.add('test', data, { ...config, instances: [props] }, undefined, clearance);
  assert.deepEqual(civic.tiles.get('test').market, [placements[1]]);
});

test('A furniture bypass moves the spacing reservation with the pedestrian', () => {
  const space = new WalkerSpace();
  space.begin();
  const first = space.place({ e: 10, n: 10, h: 2 }, 0, 9, 0);
  const other = space.place({ e: 10.6, n: 10, h: 2 }, 0, 11, 0);
  space.relocate(first, { e: 9.2, n: 10, h: 2 });
  assert.equal(space.clearance(10, 10, 2), .55 ** 2);
  assert.equal(space.clearance(other.e, other.n, 2), 0);
  assert.equal(space.clearance(9.2, 10, 2), 0);
  space.relocate(other, { e: 9.8, n: 10, h: 2 });
  assert.equal(space.clearance(9.8, 10, 2), 0);
  assert.equal(space.clearance(10.6, 10, 2), .55 ** 2);
});

test('Development reports missing worker detail and unpublished budget without suspending Life', t => {
  const spy = t.mock.method(console, 'error', () => {});
  const ctx = { THREE, scene: new THREE.Group(), uniforms: createUniforms(THREE),
    player: { zone: 0, e: 0, n: 0, h: 1.65 }, origin: new FloatingOrigin(),
    settings: { quality: 'high', lifeDiagnostics: true }, services: {} };
  const life = new LifeRuntime(ctx, []);
  try {
    life.onTileAdded('base', { level: 0, plugins: { ocean: {} } });
    life.onTileAdded('sea', { level: 0, sea: true, plugins: { decor: {} } });
    assert.equal(spy.mock.callCount(), 0);
    life.onTileAdded('detail', { level: 0, plugins: { decor: {} } });
    life.onTileAdded('next-detail', { level: 0, plugins: { decor: {} } });
    assert.equal(spy.mock.callCount(), 1);
    assert.match(spy.mock.calls[0].arguments[0], /without the Life worker payload/);
    life.civic.submit = () => {
      life.civic.submission.attempts = 1;
      life.civic.submission.instances = 1;
      return 240;
    };
    life.updateModels();
    assert.equal(spy.mock.callCount(), 2);
    assert.match(spy.mock.calls[1].arguments[0], /produced no scene instances/);
    assert.equal(spy.mock.calls[1].arguments[1].civicCost, 240);
    assert.equal(life.models.group.parent, ctx.scene);
  } finally { life.dispose(); }
});
