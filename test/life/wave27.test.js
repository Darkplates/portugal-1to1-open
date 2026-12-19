import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { CAR_MODELS } from '../../client/props/catalog.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { build as buildCharacters } from '../../client/characters/build.js';
import { ShoppingCrowd } from '../../client/characters/shopping-crowd.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { build as buildLife } from '../../client/life/build.js';
import { LifeModels } from '../../client/life/models.js';
import { ParkedVehicles } from '../../client/life/parked-vehicles.js';
import { LifeRuntime } from '../../client/life/plugin.js';
import { WALKER_SPACE, WalkerSpace } from '../../client/life/walker-space.js';
import { THREE } from './three.mjs';

function context(e = 0, n = 0, h = .8) {
  return { THREE, player: { zone: 0, e, n, h }, scene: new THREE.Group(),
    origin: new FloatingOrigin(e, n), services: {}, uniforms: {},
    settings: { quality: 'high', date: new Date('2026-06-22T15:00:00Z') } };
}

test('300 parked and 100 moving cars share bounded batches across tile seams and LODs', () => {
  const ctx = context(), models = new LifeModels(ctx);
  const parked = new ParkedVehicles(), group = new THREE.Group(), fallbacks = [];
  for (let tile = 0; tile < 20; tile++) {
    const instances = CAR_MODELS.map((model, index) => {
      const mesh = { isInstancedMesh: true, layers: { mask: 1 }, userData: { meshKey: 'prop.' + model } };
      group.add(mesh);
      fallbacks.push(mesh);
      const matrices = new Float32Array(16 * 3);
      for (let i = 0; i < 3; i++) matrices.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 12 + index, 0, -40 * i], i * 16);
      return { model, matrices, colors: new Float32Array(9).fill(.5) };
    });
    parked.add(String(tile), group, { instances, zone: 0, level: 0, originX: tile * .5, originY: 0 });
    group.children.length = 0;
  }
  assert.ok(fallbacks.every(mesh => mesh.layers.mask === 0));
  models.begin();
  parked.submit(models, ctx.player, 'high', () => true);
  for (let i = 0; i < 100; i++) models.put(CAR_MODELS[i % CAR_MODELS.length], { e: 10, n: 40 + i, h: 0 }, 0, 0, i);
  models.end();
  assert.ok(models.stats().instances >= 400 && models.stats().instances < 660);
  assert.ok(models.stats().draws <= CAR_MODELS.length * 3);
  assert.equal(models.batches.get('hatchback').mesh.instanceMatrix.array[12], 12);
  assert.ok([...models.batches.values()].some(batch => batch.parked > 0 && batch.used > batch.parked));
  const bay = models.batches.get('hatchback@mid');
  assert.ok(bay.vehicleFade.array.some(value => value > 0));
  assert.ok(models.batches.get('hatchback@far').vehicleFade.array.some(value => value < 0));
  ctx.origin.rebase(5, 6, true);
  models.begin();
  parked.submit(models, ctx.player, 'high', () => true);
  models.end();
  assert.equal(models.batches.get('hatchback').mesh.instanceMatrix.array[12], 7);
  assert.equal(models.batches.get('hatchback').mesh.instanceMatrix.array[14], 6);
  parked.remove('0');
  assert.ok(fallbacks.slice(0, 5).every(mesh => mesh.layers.mask === 1));
  parked.dispose();
  assert.ok(fallbacks.every(mesh => mesh.layers.mask === 1));
  models.dispose();
});

test('coincident walkers separate across populations while different floors remain independent', () => {
  const space = new WalkerSpace();
  const body = { e: -3, n: -2, h: 4 };
  space.begin();
  const a = space.place(body, 0, 10, 0);
  const b = space.place(body, Math.PI, 10, 1);
  const upstairs = space.place({ ...body, h: 7 }, 0, 11, 0);
  assert.ok(Math.hypot(a.e - b.e, a.n - b.n) >= WALKER_SPACE);
  assert.equal(upstairs.e, body.e);
  assert.equal(upstairs.n, body.n);
  const previous = b.e;
  space.begin();
  space.place(body, 0, 10, 0);
  assert.equal(space.place(body, Math.PI, 10, 1).e, previous);
  space.canOccupy = e => e >= body.e;
  space.begin();
  space.place(body, 0, 10, 0);
  assert.ok(space.place(body, Math.PI, 10, 1).e > body.e + WALKER_SPACE);
});

test('the 60 second Baixa crowd keeps body centres spaced at 16:00', {
  skip: !existsSync('data/tiles-v8/manifest.json') && 'The national v8 bake is unavailable',
}, t => {
  const [e, n] = project(0, -9.13682, 38.70962), [tx, ty] = tileOf(0, e, n);
  const ctx = context(e, n, 18);
  const life = new LifeRuntime(ctx, []), shopping = new ShoppingCrowd(ctx);
  ctx.services.life = life;
  life.setDensity(0, 1);
  for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
    const key = `0/0/${x}/${y}`;
    const path = `data/tiles-v8/${key}.bin.gz`;
    if (!existsSync(path)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const payload = { zone: 0, level: 0, originX: tile.originX, originY: tile.originY,
      plugins: { life: buildLife(tile).data, characters: buildCharacters(tile).data } };
    life.onTileAdded(key, payload);
    shopping.add(key, payload);
  }
  let close = 0, neighboring = 0, checks = 0;
  for (let frame = 0; frame < 60 * 12; frame++) {
    life.update(1 / 12);
    shopping.update(1 / 12);
    const { slots, used } = life.walkerSpace;
    for (let i = 0; i < used; i++) {
      const a = slots[i];
      for (let j = 0; j < i; j++) {
        const b = slots[j];
        if (Math.abs(a.h - b.h) > .9) continue;
        const d2 = (a.e - b.e) ** 2 + (a.n - b.n) ** 2;
        if (d2 < 1) neighboring++;
        if (d2 < WALKER_SPACE ** 2 - 1e-8) close++;
        checks++;
      }
    }
  }
  assert.ok(checks > 100_000 && neighboring > 100);
  assert.equal(shopping.people.length, 84);
  assert.ok(life.simulation.walkers.length >= 1200);
  assert.ok(close / neighboring < .02, `${close} of ${neighboring} neighboring pair samples`);
  t.diagnostic(`${close} overlaps in ${neighboring} neighboring pair samples (${checks} same-floor pair samples)`);
  shopping.dispose();
  life.dispose();
});
