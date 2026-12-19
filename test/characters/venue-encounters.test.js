import assert from 'node:assert/strict';
import test from 'node:test';
import { PT, ROAD } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { build } from '../../client/characters/build.js';
import { createEncounters } from '../../client/characters/encounters.js';
import { ShoppingCrowd } from '../../client/characters/shopping-crowd.js';
import { venueActivity } from '../../client/characters/venue-hours.js';
import { THREE } from '../life/three.mjs';

const originX = -512, originY = 0;
const player = { zone: 0, e: originX + 80, n: 132, h: 12 };
const ground = () => ({ h: 12, water: false });
const venue = (id, x, y = 110) => ({ kind: PT.POI_FOOD, id, x, y, attr: 2, name: '', dir: -1 });
const date = (day, hour, minute = 0) => new Date(Date.UTC(2026, 5, day, hour - 1, minute));

function fixture(points) {
  const tile = emptyTile(0, 0, -1, 0);
  tile.terrain.heights.fill(12);
  tile.roads.push({ id: 20, cls: ROAD.PEDESTRIAN, width: 5, flags: 0, layer: 0, name: '',
    pts: Float32Array.of(35, 110, 190, 110), z: Float32Array.of(12, 12) });
  tile.points.push(...points);
  return { zone: 0, originX, originY, level: 0, plugins: { characters: build(tile).data } };
}

function renderCast(payload) {
  const scene = new THREE.Group();
  const uniforms = { uWetness: { value: 0 } };
  const weather = { rain: 0 };
  const settings = { quality: 'high' };
  const ctx = { player, world: { ground }, scene, settings, uniforms, THREE,
    services: { weather: { getState: () => weather } }, origin: { local: (e, n, h) => [e, h, -n] } };
  const crowd = new ShoppingCrowd(ctx);
  const cast = createEncounters(ctx, () => assert.fail('Evening guests must use the existing crowd batches'), undefined,
    (...args) => crowd.createGuest(...args));
  cast.addTile('food', payload);
  crowd.add('food', payload);
  const update = when => {
    settings.date = when;
    cast.update(.36);
    crowd.update(.36);
    return [...crowd.guests];
  };
  return { cast, crowd, weather, uniforms, update };
}

test('a mapped café seats guests at 22:30 and is empty at 01:30, with no separate mesh', () => {
  const payload = fixture([venue(9, 75)]);
  const { cast, crowd, update } = renderCast(payload);
  assert.equal(venueActivity(9, 22.5), 1);
  const seated = update(date(20, 22, 30));
  assert.equal(seated.length, 2);
  assert.ok(seated.every(({ pose, mode }) => pose.sit && pose.activity === 'cafe' && mode >= 2));
  assert.equal(cast.stats().draws, 0);
  assert.equal(crowd.stats().draws, 1);
  const batch = [...crowd.models.batches.values()].find(item => item.hasVenues === false);
  const { start, count } = batch.mesh.geometry.drawRange;
  assert.equal(start, batch.rainIndexCount);
  assert.ok(start + count > batch.walkIndexCount);
  assert.ok(batch.look.array[0] >= 2 * 32);
  assert.ok(update(date(20, 23)).every(({ mode }) => mode !== 1), 'one venue cannot form a group');
  assert.deepEqual(update(date(21, 1, 30)), []);
  assert.equal(crowd.stats().draws, 0);
  cast.dispose();
  crowd.dispose();
});

test('outdoor café seating closes, and a rendered bus shelter can host standing passengers at noon', async () => {
  const payload = fixture([venue(9, 75)]);
  const matrix = Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 80, 12, -130, 1);
  payload.instances = [{ model: 'bus-shelter', matrices: matrix }];
  const uniforms = { uWetness: { value: 0 } }, weather = { rain: 0 };
  const actors = new Set();
  const ctx = { player, world: { ground }, uniforms, settings: { quality: 'high', date: date(22, 12) },
    characterPlaceFetch: async () => ({ ok: true, json: async () => [{ z: 0, k: 'square', n: 'Test square',
      x: originX + 70, y: 110 }] }), services: { weather: { getState: () => weather } } };
  const cast = createEncounters(ctx, () => {
    const actor = { setPose(pose) { this.pose = pose; }, setAppearance() {}, dispose() { actors.delete(this); } };
    actors.add(actor);
    return actor;
  });
  cast.addTile('food', payload);
  cast.update(.36);
  await new Promise(resolve => setImmediate(resolve));
  cast.update(.36);
  const poses = () => [...actors].map(({ pose }) => pose);
  assert.equal(poses().filter(pose => pose.activity === 'cafe' && pose.sit).length, 2);
  weather.rain = .63;
  cast.update(.36);
  assert.equal(poses().length, 2);
  for (const { e, n, h, sit } of poses()) {
    assert.ok(Math.abs(e - (originX + 80.27)) < 1e-8 && Math.abs(n - 130) < .5);
    assert.equal(h, 12.11);
    assert.equal(sit, false);
  }
  weather.rain = 0;
  uniforms.uWetness.value = .8;
  cast.update(.36);
  assert.deepEqual(poses(), []);
  cast.dispose();
});

test('a seated outdoor encounter leaves a wet square and returns in dry weather', () => {
  const player = { zone: 0, e: 65634.6, n: -135820.4 };
  const uniforms = { uWetness: { value: 0 } };
  const ctx = { player, world: { ground }, uniforms, settings: { date: date(22, 12) },
    characterPlaceFetch: async () => ({ ok: true, json: async () => [] }) };
  const cast = createEncounters(ctx, () => ({ setPose() {}, setAppearance() {}, dispose() {} }));
  cast.update(.36);
  assert.equal(cast.stats().actors, 4);
  uniforms.uWetness.value = .55;
  cast.update(.36);
  assert.equal(cast.stats().actors, 0);
  uniforms.uWetness.value = 0;
  cast.update(.36);
  assert.equal(cast.stats().actors, 4);
  cast.dispose();
});

test('a four-venue cluster supports standing drinks on Saturday and disappears in rain', () => {
  const points = [venue(9, 60), venue(10, 78), venue(11, 96), venue(12, 114)];
  const { cast, crowd, weather, uniforms, update } = renderCast(fixture(points));
  const standing = guests => guests.filter(({ mode }) => mode === 1);
  const saturday = standing(update(date(20, 23)));
  assert.ok(saturday.length >= 2);
  assert.ok(saturday.every(({ pose }) => !pose.sit && pose.activity === 'chat'));
  assert.ok(standing(update(date(23, 23))).length < saturday.length);
  assert.ok(standing(update(date(21, 0, 10))).length >= 2, 'Saturday continues after midnight');
  weather.rain = .25;
  assert.deepEqual(update(date(20, 23)), []);
  weather.rain = 0;
  uniforms.uWetness.value = .8;
  assert.deepEqual(update(date(20, 22, 30)), []);
  uniforms.uWetness.value = 0;
  assert.ok(update(date(20, 23)).length >= 2);
  cast.removeTile('food');
  crowd.remove('food');
  assert.deepEqual(update(date(20, 23)), []);
  cast.dispose();
  crowd.dispose();
});
