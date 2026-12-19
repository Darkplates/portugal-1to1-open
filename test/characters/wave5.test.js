import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { PLACE, PT } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildingColliders, CollisionWorld } from '../../client/engine/collision.js';
import { tileKey } from '../../client/engine/lod.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { newMotion, stepMotion } from '../../client/characters/animation.js';
import { decodeAppearance, encodeAppearance, seededAppearance, WARDROBES } from '../../client/characters/appearance.js';
import { build } from '../../client/characters/build.js';
import { CAST_SITES } from '../../client/characters/cast-sites.js';
import { createEncounters, encounterDefinition, settleEncounter } from '../../client/characters/encounters.js';
import { buildHumanoid } from '../../client/characters/geometry.js';
import { bakeImpostor, seatImpostor } from '../../client/characters/impostor.js';
import { createPlaceWindow } from '../../client/characters/place-window.js';
import { createCharactersService } from '../../client/characters/plugin.js';
import { appearanceForLook, appearanceWeights, populationClock, regionalAppearance } from '../../client/characters/population.js';
import { buildSceneProps } from '../../client/characters/scene-props.js';
import * as THREE from './three-double.js';

const december = new Date('2026-12-04T14:00:00Z');
const summer = new Date('2026-07-14T13:00:00Z');
const noCollision = () => ({ hit: false });
const flat = () => ({ h: 12, water: false });
const tick = () => new Promise(resolve => setImmediate(resolve));

test('scene-local wardrobe and hand props preserve every W29 field and reject reserved outfit codes', () => {
  const plain = seededAppearance(886, 2);
  const scene = { ...plain, wardrobe: 'academic', handheld: 'cup' };
  assert.equal(encodeAppearance(scene), encodeAppearance(plain));
  assert.deepEqual(decodeAppearance(encodeAppearance(scene)), plain);
  assert.equal(decodeAppearance('p1AAAAAAAP'), null);
  const legacy = buildHumanoid(plain);
  const academic = buildHumanoid(scene);
  assert.ok(academic.indices.length > legacy.indices.length);
  assert.ok(academic.positions.every(Number.isFinite));
});

test('weighted looks follow location, season, civil hour and island weather deterministically', () => {
  const rush = { metro: 'lisbon', date: new Date('2026-07-14T07:00:00Z'), zone: 0 };
  const weekend = { ...rush, date: new Date('2026-07-18T07:00:00Z') };
  assert.ok(appearanceWeights(rush)['commuter-warm'] > appearanceWeights(weekend)['commuter-warm']);
  const porto = { metro: 'porto', date: december, zone: 0 };
  assert.ok(appearanceWeights(porto)['commuter-cool'] > 0);
  assert.ok(appearanceWeights({ date: summer, landmark: true })['tourist-warm'] >
    appearanceWeights({ date: summer })['tourist-warm']);
  assert.ok(appearanceWeights({ date: summer, landmark: true })['tourist-warm'] >
    appearanceWeights({ date: december, landmark: true })['tourist-cool']);
  assert.ok(appearanceWeights({ campus: true, date: december }).academic > 0);
  assert.equal(appearanceWeights({ campus: true, date: summer }).academic, undefined);
  assert.equal(appearanceWeights({ campus: false, date: december }).academic, undefined);
  assert.ok(appearanceWeights({ beach: true, date: summer }).nazare > 0);
  assert.ok(appearanceWeights({ harbour: true, date: rush.date }).fisher > 0);
  assert.equal(appearanceWeights({ harbour: true, date: new Date('2026-07-14T20:00:00Z') }).fisher, undefined);
  assert.ok(appearanceWeights({ zone: 4, date: summer, wetness: 0.6 })['island-wet'] >
    appearanceWeights({ zone: 4, date: summer })['island-wet']);
  assert.ok(appearanceWeights({ zone: 4, date: summer })['island-light'] >
    appearanceWeights({ zone: 1, date: summer })['island-light']);
  const midnight = new Date('2026-01-02T00:30:00Z');
  assert.deepEqual(populationClock(midnight, 0), { day: 2, month: 1, hour: 0.5, weekday: 5 });
  assert.deepEqual(populationClock(midnight, 2), { day: 1, month: 1, hour: 23.5, weekday: 4 });
  const context = { interior: true, date: december };
  const sample = Array.from({ length: 1_000 }, (_, i) => regionalAppearance(i, context));
  assert.deepEqual(sample, Array.from({ length: 1_000 }, (_, i) => regionalAppearance(i, context)));
  assert.ok(sample.filter(({ wardrobe }) => wardrobe === 'village-black').length > 20);
  assert.ok(sample.filter(({ wardrobe }) => wardrobe === 'village-cap').length > 50);
  assert.ok(new Set(sample.map(a => a.skin)).size === 8);
});

test('regional wardrobe geometry and seated impostors remain finite and within mesh budgets', t => {
  let maxNear = 0, maxMid = 0;
  for (const name of Object.keys(WARDROBES)) {
    for (const frame of [0, 15]) {
      const appearance = { ...appearanceForLook(372, name), age: 31, hair: 5, frame, handheld: 'cup' };
      const near = buildHumanoid(appearance), mid = buildHumanoid(appearance, 'mid');
      maxNear = Math.max(maxNear, near.indices.length / 3);
      maxMid = Math.max(maxMid, mid.indices.length / 3);
      for (const mesh of [near, mid]) {
        assert.ok(mesh.positions.every(Number.isFinite), name);
        assert.ok(mesh.indices.every(index => index * 3 < mesh.positions.length), name);
      }
      assert.equal(near.bones.length, 18);
      assert.ok(near.indices.length / 3 < 8000, name);
      assert.ok(mid.indices.length < near.indices.length, name);
    }
  }
  const mesh = buildHumanoid(appearanceForLook(372, 'village-cap'), 'mid');
  const height = appearanceForLook(372, 'village-cap').height / 100;
  const standing = bakeImpostor(mesh, height);
  const sitting = bakeImpostor(seatImpostor(mesh, height / 1.75), height);
  const top = atlas => {
    for (let i = atlas.pixels.length - 1; i >= 0; i -= 4) {
      if (atlas.pixels[i]) return Math.floor(i / (atlas.width * 4));
    }
    return 0;
  };
  assert.equal(sitting.pixels.byteLength, 32768);
  assert.ok(top(standing) - top(sitting) > 10);
  t.diagnostic(`Worst Wave 5 rig: ${maxNear} near triangles, ${maxMid} mid triangles`);
});

test('all eight hero scenes produce geometry and distinct deterministic idle motion', () => {
  const roles = ['chestnuts', 'newspaper', 'varina', 'cards', 'nets', 'shoeshine', 'guitar', 'cafe'];
  const poses = [];
  for (const role of roles) {
    const definition = encounterDefinition(role);
    const make = activityTime => stepMotion(newMotion(), 1, { activity: definition.activity, activityTime,
      sit: definition.members[0].sit, activitySeed: 11 });
    const a = make(0.75), b = make(1.25);
    assert.equal(a.label, role);
    assert.deepEqual(a, make(0.75));
    assert.notDeepEqual(a.arms, b.arms);
    poses.push(JSON.stringify(a.arms));
    const props = buildSceneProps(role, definition.members.filter(member => member.sit));
    assert.ok(props.positions.every(Number.isFinite));
    assert.ok(props.indices.length > 0 && props.indices.every(index => index * 3 < props.positions.length));
  }
  assert.equal(new Set(poses).size, roles.length);
  assert.equal(encounterDefinition('cards').members.length, 4);
});

test('worker carries only contextual points from L0 and preserves signed coordinates and OSM IDs', () => {
  const point = (kind, id, fields = {}) => ({ kind, id, x: 4, y: 7, dir: 210, name: '', ...fields });
  const tile = { level: 0, originX: -512, originY: -1024, points: [
    point(PT.TREE, 1),
    point(PT.BENCH, 11000000003),
    point(PT.POI_FOOD, 4, { attr: 2 }),
    point(PT.KIOSK, 5, { name: 'Tabacaria Rossio' }),
    point(PT.KIOSK, 6, { name: 'Quiosque de petiscos' }),
    point(PT.PLACE_LABEL, 7, { attr: PLACE.VILLAGE }),
    point(PT.BUS_STOP, 8),
  ] };
  assert.deepEqual(build(tile).data.points.map(p => p.kind), ['bench', 'cafe', 'newspaper', 'village', 'stop']);
  assert.deepEqual(build(tile).data.points[0], { id: 11000000003, kind: 'bench', e: -508, n: -1017, dir: 210 });
  assert.deepEqual(build({ ...tile, level: 1 }), {});
});

test('place window rejects stale responses, reuses successful windows and retries a failed query', async () => {
  const calls = [];
  const window = createPlaceWindow((url, { signal }) => new Promise(resolve => calls.push({ url, signal, resolve })));
  window.update({ zone: 0, e: -1, n: -1 }, 0);
  await tick();
  assert.match(calls[0].url, /zone=0&bbox=-1584,-1584,560,560/);
  window.update({ zone: 1, e: -1, n: -1 }, 1);
  await tick();
  assert.equal(calls[0].signal.aborted, true);
  const place = { z: 1, x: -1, y: -1, n: 'Largo', k: 'square' };
  calls[1].resolve({ ok: true, json: () => [place] });
  await tick();
  calls[0].resolve({ ok: true, json: () => [{ ...place, z: 0 }] });
  await tick();
  assert.deepEqual(window.entries, [place]);
  window.update({ zone: 1, e: -2, n: -2 }, 100);
  await tick();
  assert.equal(calls.length, 2);
  window.update({ zone: 2, e: -2, n: -2 }, 101);
  await tick();
  calls[2].resolve({ ok: false });
  await tick();
  window.update({ zone: 2, e: -2, n: -2 }, 102);
  await tick();
  assert.equal(calls.length, 3);
  window.update({ zone: 2, e: -2, n: -2 }, 114);
  await tick();
  window.dispose();
  assert.equal(calls[3].signal.aborted, true);
  assert.deepEqual(window.entries, []);
});

test('real service schedules winter smoke, uses impostors with distance, and releases a zone', () => {
  const site = CAST_SITES.find(site => site.id === 'camoes-chestnuts');
  const player = { ...site, h: 12, mode: 'walk' };
  const scene = new THREE.Group(), camera = new THREE.Group();
  const settings = { quality: 'high', date: december };
  const origin = new FloatingOrigin(player.e, player.n);
  const world = { ground: flat, sampleGround: () => 12, collideCircle: noCollision };
  const service = createCharactersService({ THREE, scene, camera, world, player, origin, settings });
  camera.position.set(0, 14, 3);
  service.update(1 / 60);
  const smoke = scene.children.find(child => child.name === 'Character scene: chestnuts').children[1];
  assert.ok(smoke.geometry.attributes.opacity.array.some(alpha => alpha > 0));
  assert.ok(service.populationStats().near >= 1);
  camera.position.x = 100;
  service.update(1 / 60);
  assert.ok(service.populationStats().far >= 1);
  settings.date = summer;
  service.update(0.4);
  assert.equal(service.populationStats().actors, 0);
  assert.ok(smoke.geometry.disposed);
  settings.date = december;
  service.update(0.4);
  assert.equal(service.populationStats().actors, 1);
  player.zone = 4;
  service.update(1 / 60);
  assert.equal(service.populationStats().actors, 0);
  service.dispose();
  assert.equal(scene.children.length, 0);
});

test('dynamic cafe is selected from tile points and an indexed square, and is removed with the tile', async () => {
  const scene = new THREE.Group(), player = { zone: 4, e: 20, n: -100 };
  const entries = [{ z: 4, k: 'square', x: 16, y: -100, n: 'Largo' }];
  const settings = { quality: 'low', date: december };
  const world = { ground: flat, collideCircle: noCollision };
  const active = new Set();
  const cast = createEncounters({ scene, player, world, settings,
    services: {}, characterPlaceFetch: async () => ({ ok: true, json: async () => entries }),
  }, appearance => {
    const actor = { appearance, setPose(pose) { this.pose = pose; }, dispose() { active.delete(actor); } };
    active.add(actor);
    return actor;
  });
  cast.update(1 / 60);
  await tick();
  cast.addTile('a', { zone: 4, level: 0, originX: 0, originY: -512,
    plugins: { characters: { points: [{ id: 5, e: 16, n: -100, kind: 'cafe', dir: 0 }] } } });
  cast.update(1 / 60);
  assert.equal(active.size, 2);
  assert.ok([...active].every(actor => actor.pose.sit && actor.pose.activity === 'cafe'));
  cast.removeTile('a');
  cast.update(1 / 60);
  assert.equal(active.size, 0);
  cast.dispose();
});

test('landmark visitors step outside a building footprint and avoid open water', () => {
  const site = { role: 'visitors', e: 0, n: 0, yaw: 0 };
  const world = {
    ground: e => ({ h: 12, water: e < -2 }),
    collideCircle: (e, n) => ({ hit: Math.hypot(e, n) < 14 }),
  };
  const layout = settleEncounter(world, site);
  assert.ok(layout);
  assert.ok(Math.hypot(layout.center.e, layout.center.n) >= 14);
  assert.equal(world.ground(layout.center.e, layout.center.n).water, false);
  assert.deepEqual(settleEncounter(world, site), layout);
});

test('population caps and distance retirement apply even with a crowded place window', async () => {
  const player = { zone: 3, e: 0, n: 0 };
  const settings = { quality: 'high', date: summer };
  const places = Array.from({ length: 60 }, (_, i) => {
    const angle = i * Math.PI / 10, radius = 31 + Math.floor(i / 20) * 25;
    return { z: 3, k: 'landmark', x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, n: `Landmark ${i}` };
  });
  let live = 0;
  const cast = createEncounters({ player, settings, world: { ground: flat, collideCircle: noCollision },
    characterPlaceFetch: async () => ({ ok: true, json: async () => places }),
  }, () => {
    live++;
    return { setPose() {}, dispose() { live--; } };
  });
  cast.update(1 / 60);
  await tick();
  cast.update(0.35);
  assert.equal(live, 16);
  settings.quality = 'low';
  cast.update(0.35);
  assert.equal(live, 6);
  player.e = -800;
  cast.update(0.35);
  assert.equal(live, 0);
  cast.dispose();
});

test('all surveyed encounters settle against national bake ground and real footprint collision', async t => {
  const present = new Map(), missing = new Set();
  for (const site of CAST_SITES) {
    const { zone, e, n } = site;
    const [tx, ty] = tileOf(0, e, n);
    const collision = new CollisionWorld();
    for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
      const key = tileKey(zone, 0, x, y);
      if (!present.has(key) && !missing.has(key)) {
        const path = new URL(`../../data/tiles-v2/${zone}/0/${x}/${y}.bin.gz`, import.meta.url);
        const bytes = await readFile(path).catch(error => {
          if (error.code !== 'ENOENT') throw error;
          missing.add(key);
        });
        if (bytes) {
          const tile = decodeTile(gunzipSync(bytes));
          present.set(key, { ...tile, key, colliders: buildingColliders(tile) });
        }
      }
      if (present.has(key)) collision.add(present.get(key));
    }
    if (!present.has(tileKey(zone, 0, tx, ty))) {
      t.diagnostic(`National L0 unavailable at ${site.id}`);
      continue;
    }
    const world = { ground: (e, n) => collision.ground(zone, e, n),
      collideCircle: (e, n, ...rest) => collision.collide(zone, e, n, ...rest) };
    const layout = settleEncounter(world, site);
    assert.ok(layout, site.id);
    assert.ok(layout.cast.every(spot => Number.isFinite(spot.h)), site.id);
  }
  if (!present.size) t.skip('data/tiles-v2 is absent');
});
