import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { ARCH, AREA, BF, LC, PT, ROAD, RF, STYLE, SURF } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { buildingColliders } from '../../client/engine/collision.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { loadPlugins, createMaterialRegistry } from '../../client/engine/plugins.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { createWeather } from '../../client/sky/weather.js';
import { build, ROAD_STRIDE, SOURCE } from '../../client/audio/build.js';
import { DEMO_START, demoTile } from '../../client/audio/demo-tile.js';
import { AudioMixer, MAX_VOICES } from '../../client/audio/mixer.js';
import { festivalAt } from '../../client/audio/places.js';
import plugin, { Soundscape, ferryForAudio, oceanForAudio, tramForAudio, weatherForAudio } from '../../client/audio/plugin.js';
import { BellClock, bellStrikes, bellTravel, birdVariant, fadoHours, localSoundTime, wildlife } from '../../client/audio/schedule.js';
import { AudioTiles, rayHitsBuilding, terrainShadows } from '../../client/audio/spatial.js';
import { BELL_PARTIALS, SAMPLE_RATE, SOUNDS, SURFACE_NAMES, accordionPhrase, guitarPhrase, impulse, synthesize } from '../../client/audio/synthesis.js';
import { FakeAudioContext } from './fake-audio.js';

const rect = (x, y, w, h) => Float32Array.of(x, y, x + w, y, x + w, y + h, x, y + h);
const payload = tile => ({ ...tile, colliders: buildingColliders(tile), plugins: { audio: build(tile).data } });
const inTile = (tile, x, y, h = 0) => ({ zone: tile.zone, e: tile.originX + x, n: tile.originY + y, h });

test('worker audio data is compact, deterministic and carries real source kinds', () => {
  const tile = demoTile();
  const one = build(tile), two = build(tile);
  assert.deepEqual(one, two);
  assert.equal(one.data.cover.n, 32);
  assert.equal(one.data.traffic.length, 64);
  assert.equal(one.data.segments.length % ROAD_STRIDE, 0);
  assert.deepEqual(one.data.sources.map(s => s.kind).sort(), [1, 2, 3, 3, 4, 5]);
  assert.ok(one.data.sources.find(s => s.kind === SOURCE.CHURCH).z > 24);
  assert.deepEqual(structuredClone(one), one);
  assert.deepEqual(build(tile, { level: 2 }), {});
  assert.deepEqual(build(tile, { level: 1 }).data.sources.map(s => s.kind), [SOURCE.CHURCH, SOURCE.CHAPEL]);
});

test('rejects tunnels, malformed geometry, underground bells and food outside Lisbon style masks', () => {
  const tile = demoTile();
  const old = build(tile).data;
  tile.roads.push({ ...tile.roads[0], flags: RF.TUNNEL }, { ...tile.roads[0], pts: Float32Array.of(0, 0, NaN, 5) });
  tile.buildings.push({ ...tile.buildings[0], ring: Float32Array.of(1, 1, 2, 2, 3, 3) });
  tile.buildings.push({ ...tile.buildings[0], flags: BF.UNDERGROUND });
  tile.points.push({ ...tile.points[0], id: 700, x: 1, y: 1 });
  assert.deepEqual(build(tile).data, old);
});

test('negative tile origins, shore, roads, plazas, woodland, harbours and removals', () => {
  const tile = demoTile();
  const index = new AudioTiles();
  index.add('demo', payload(tile));
  const plaza = index.probe(inTile(tile, 318, 278));
  assert.equal(plaza.surface, SURF.CALCADA);
  assert.ok(plaza.plaza && plaza.traffic > 100 && plaza.food && plaza.churches.length === 2);
  assert.equal(index.probe(inTile(tile, 80, 223)).surface, SURF.ASPHALT);
  assert.equal(index.probe(inTile(tile, 273, 401)).surface, SURF.SETT);
  assert.equal(index.probe(inTile(tile, 269, 401)).surface, SURF.CALCADA);
  assert.equal(index.probe(inTile(tile, 451, 168)).surface, SURF.WOOD);
  assert.equal(index.probe(inTile(tile, 301, 190)).surface, SURF.SAND);
  assert.equal(index.probe(inTile(tile, 227, 326)).surface, SURF.GRASS);
  assert.ok(index.probe(inTile(tile, 441, 195)).harbour);
  assert.ok(index.probe(inTile(tile, 155, 322)).fresh.distance2 < 40 ** 2);
  assert.equal(index.probe(inTile(tile, 200, 80)).sea.distance2, 0);
  assert.equal(index.probe({ ...inTile(tile, 318, 278), zone: 2 }).churches.length, 0);
  index.remove('demo');
  assert.equal(index.size, 0);
  assert.equal(index.probe(inTile(tile, 318, 278)).traffic, 0);
});

test('shore probe spans a sea-only tile and its land neighbour', () => {
  const tile = demoTile();
  const index = new AudioTiles();
  tile.landcover.cls.fill(LC.GRASS);
  index.add('land', payload(tile));
  index.add('sea', { ...tile, originX: tile.originX - tile.size, sea: true });
  const a = index.probe(inTile(tile, 14, 244)), b = index.probe(inTile(tile, -14, 244));
  assert.equal(a.sea.distance2, 14 ** 2);
  assert.equal(b.dry.distance2, 14 ** 2);
});

test('W11 marine occupancy gives tidal channels the coastal soundscape', () => {
  const tile = demoTile();
  tile.landcover.cls.fill(LC.GRASS);
  const cells = new Uint8Array(4 * 32 ** 2);
  for (let y = 0; y < 9; y++) for (let x = 0; x < 32; x++) cells[(y * 32 + x) * 4] = 255;
  const data = payload(tile);
  data.plugins.ocean = { kind: 3, n: 32, cells, marine: true };
  const index = new AudioTiles();
  index.add('estuary', data);
  const { sea, dry } = index.probe(inTile(tile, 318, 106));
  assert.equal(sea.distance2, 0);
  assert.equal(dry.distance2, 38 ** 2);
});

test('footsteps respect area holes and a deck requires a matching elevation', () => {
  const tile = demoTile();
  tile.areas.push({ cls: AREA.PIER, id: 900, rings: [rect(70, 260, 100, 50), rect(90, 275, 30, 20)], z: 0 });
  tile.roads.push({ cls: ROAD.FOOTWAY, surface: SURF.WOOD, pts: Float32Array.of(70, 293, 170, 293),
    id: 901, z: Float32Array.of(12, 12), width: 2, flags: RF.BRIDGE });
  const index = new AudioTiles();
  index.add('test', payload(tile));
  assert.equal(index.probe(inTile(tile, 75, 280)).surface, SURF.WOOD);
  assert.equal(index.probe(inTile(tile, 100, 293)).surface, SURF.GRASS);
  assert.equal(index.probe(inTile(tile, 100, 293, 12)).surface, SURF.WOOD);
});

test('occlusion intersects the building prism, checks height and preserves courtyards', () => {
  const building = { ring: rect(0, 0, 40, 40), holes: [rect(5, 5, 30, 30)], baseZ: 2, topZ: 18 };
  const p = (e, n, h) => ({ e, n, h });
  assert.equal(rayHitsBuilding(p(-5, 20, 7), p(45, 20, 7), building), true);
  assert.equal(rayHitsBuilding(p(6, 20, 7), p(34, 20, 7), building), false);
  assert.equal(rayHitsBuilding(p(6, 20, 7), p(41, 20, 7), building), true);
  assert.equal(rayHitsBuilding(p(-5, 20, 20), p(45, 20, 26), building), false);
  assert.equal(rayHitsBuilding(p(-5, 20, 0), p(45, 20, 0), building), false);
  assert.equal(rayHitsBuilding(p(-5, 20, 24), p(45, 20, 4), building), true);
  assert.equal(rayHitsBuilding(p(2, 20, 22), p(2, 20, 5), building), true);
  assert.equal(rayHitsBuilding(p(2, 20, NaN), p(2, 20, 5), building), false);
});

test('sound rays hit overhanging colliders and room classification recognises an alley', () => {
  const tile = demoTile();
  const collider = (ring) => ({ ring, baseZ: 0, topZ: 20, holes: [] });
  const index = new AudioTiles();
  index.add('alley', { ...payload(tile), colliders: [
    collider(rect(-8, 0, 5, 30)), collider(rect(3, 0, 5, 30)),
  ] });
  const listener = inTile(tile, 0, 15, 1.7);
  assert.equal(index.room(tile.zone, listener, false), 'alley');
  assert.equal(index.room(tile.zone, listener, true), 'plaza');
  assert.equal(index.room(tile.zone, inTile(tile, 200, 200, 1.7), false), 'country');
  assert.ok(index.occluded(tile.zone, inTile(tile, -14, 15, 1.7), inTile(tile, -1, 15, 1.7)));
});

test('church clock uses Lisbon and Azores time, counts hours and marks peals', () => {
  const instant = new Date('2026-07-12T11:00:00Z');
  const mainland = localSoundTime(instant, 0), azores = localSoundTime(instant, 4);
  const clock = new BellClock();
  assert.deepEqual([mainland.hour, azores.hour, mainland.weekday], [12, 11, 0]);
  assert.deepEqual(clock.poll(mainland), { count: 12, quarter: 0, peal: 'angelus' });
  assert.equal(clock.poll(mainland), null);
  assert.deepEqual(clock.poll(azores), { count: 11, quarter: 0, peal: 'mass' });
  assert.equal(clock.poll(localSoundTime(new Date('2026-07-12T10:00:00Z'), 0)).peal, 'mass');
  assert.equal(clock.poll(localSoundTime(new Date('2026-07-13T10:00:00Z'), 0)).peal, null);
  assert.equal(clock.poll(localSoundTime(new Date('2026-07-13T17:00:00Z'), 0)).peal, 'angelus');
  assert.equal(bellStrikes({ count: 12, quarter: 0, peal: 'angelus' }, 13).length, 21);
  assert.equal(bellStrikes({ count: 11, quarter: 0, peal: 'mass' }, 13).length, 18);
});

test('clock crosses an accelerated hour and quarters and de-duplicates the repeated civil hour', () => {
  const clock = new BellClock();
  const local = iso => localSoundTime(new Date(iso), 0);
  assert.equal(clock.poll(local('2026-07-12T10:59:49Z'), 0.25, 120), null);
  assert.deepEqual(clock.poll(local('2026-07-12T11:00:19Z'), 0.25, 120), { count: 12, quarter: 0, peal: 'angelus' });
  assert.equal(clock.poll(local('2026-07-12T12:15:12Z'), 0.25, 120), null);
  assert.equal(clock.poll(local('2026-07-12T12:29:55Z'), 0.25, 120), null);
  assert.deepEqual(clock.poll(local('2026-07-12T12:30:07Z'), 0.25, 120), { count: 2, quarter: 2, peal: null });
  assert.deepEqual(clock.poll(local('2026-07-12T12:45:00Z')), { count: 3, quarter: 3, peal: null });
  assert.equal(local('2026-10-25T00:00:00Z').slot, local('2026-10-25T01:00:00Z').slot);
  assert.deepEqual(clock.poll(local('2026-10-25T00:00:00Z')), { count: 1, quarter: 0, peal: null });
  assert.equal(clock.poll(local('2026-10-25T01:00:00Z')), null);
});

test('wildlife changes by region, season, woodland, day and storm', () => {
  assert.ok(wildlife({ hour: 15, month: 7 }, 0, LC.GRASS, STYLE.ALENTEJO_WHITE, 0, 5).cicadas > 0.5);
  assert.equal(wildlife({ hour: 15, month: 1 }, 0, LC.GRASS, STYLE.ALGARVE, 0, 5).cicadas, 0);
  assert.equal(wildlife({ hour: 15, month: 7 }, 0, LC.GRASS, STYLE.MINHO_GRANITE, 0, 5).cicadas, 0);
  assert.equal(wildlife({ hour: 15, month: 7 }, 0, LC.GRASS, STYLE.ALGARVE, 0, 5, { temperature: 19 }).cicadas, 0);
  assert.ok(wildlife({ hour: 22, month: 8 }, 1, LC.GRASS, STYLE.ALGARVE, 0, 5).crickets > 0.6);
  const dawn = wildlife({ hour: 6, month: 5 }, 0, LC.GRASS, 0, 0, 5);
  const storm = wildlife({ hour: 6, month: 5 }, 0, LC.GRASS, 0, 1, 22);
  assert.ok(dawn.birds > storm.birds * 5);
  assert.notEqual(birdVariant(LC.FOREST_MIXED, 5, false, 5), birdVariant(LC.PLAZA, 1, false, 5));
});

test('weather, swell and tram adapters consume service snapshots and fall back', () => {
  const weather = createWeather({ initial: 'storm' });
  assert.deepEqual(weatherForAudio({ weather }), { rain: 1, storm: 1, wind: 22, heat: 0, temperature: undefined });
  assert.equal(weatherForAudio({}, { uWindSpeed: { value: 9 } }).wind, 9);
  const player = { e: -100, n: -100, h: 0, zone: 2 };
  const service = { getSwell: (zone, e, n) => ({ height: zone + 1, period: 10 - (e - n) }) };
  assert.deepEqual(oceanForAudio(service, player), { amplitude: 3, period: 10 });
  assert.deepEqual(oceanForAudio(null, player), { amplitude: 1.65, period: 12 });
  const shore = { e: -99, n: -97 };
  assert.deepEqual(oceanForAudio(service, player, shore), { amplitude: 3, period: 12 });
  assert.equal(oceanForAudio({ waveHeight: 0 }, player, player, { wind: 23, storm: 1 }).amplitude, 0);
  assert.ok(oceanForAudio(null, player, shore, { wind: 23, storm: 1 }).amplitude > 3.5);
  const track = { ...player, dx: 4, dy: 10, curvature: 0.052, distance2: 12 };
  const tram = tramForAudio({ getTrams: () => [
    { ...player, id: 12, zone: 1 }, { ...player, id: 7, e: -96, speed: 5, bell: true },
  ] }, player, track, 0);
  assert.equal(tram.key, 7);
  assert.ok(tram.bell && tram.curvature === 0.052 && tram.distance === 4);
  assert.equal(tramForAudio({ trams: [] }, player, track, 0), undefined);
  const fallback = Array.from({ length: 42 }, (_, elapsed) => tramForAudio(null, player, track, elapsed)).filter(Boolean);
  assert.equal(fallback.length, 14);
});

test('every procedural sound produces finite, repeatable PCM with a bounded peak', () => {
  for (const [name, spec] of Object.entries(SOUNDS)) {
    const pcm = synthesize(name), repeated = synthesize(name);
    assert.deepEqual(pcm, repeated);
    let power = 0;
    for (const sample of pcm) {
      assert.ok(Number.isFinite(sample) && Math.abs(sample) <= 1, name);
      power += sample ** 2;
    }
    assert.ok(Math.sqrt(power / pcm.length) > 0.015, name);
    if (!spec.loop) {
      assert.equal(pcm[0], 0);
      assert.equal(pcm.at(-1), 0);
    }
  }
});

test('surface steps are distinct and inharmonic bell modes are audible in the spectrum', () => {
  const surfaces = Object.keys(SURFACE_NAMES).map(Number);
  const signatures = surfaces.map(surface => synthesize('footstep', 0, surface));
  for (let i = 0; i < signatures.length; i++) {
    for (let j = 0; j < i; j++) assert.notDeepEqual(signatures[i], signatures[j]);
  }
  const church = synthesize('church', 0);
  const energyAt = (f) => {
    let real = 0, imaginary = 0;
    for (let i = 0; i < 8192; i++) {
      const phase = i * f * 2 * Math.PI / SAMPLE_RATE;
      const sample = church[i] * Math.sin(i * Math.PI / 8192) ** 2;
      real += sample * Math.cos(phase);
      imaginary += sample * Math.sin(phase);
    }
    return Math.hypot(real, imaginary);
  };
  const tierce = BELL_PARTIALS[2] * 218;
  assert.ok(energyAt(tierce) > 10 * energyAt(tierce + 15));
});

test('guitar uses generated minor and dominant phrases and room impulses are distinct', () => {
  const phrase = guitarPhrase(0);
  assert.deepEqual(phrase, guitarPhrase(0));
  assert.notDeepEqual(phrase.notes, guitarPhrase(1).notes);
  assert.equal(phrase.notes.at(-1).note, 62);
  assert.ok(phrase.notes.some(({ note }) => note % 12 === 1)); // major third of the dominant
  for (const room of ['alley', 'plaza', 'country']) {
    const pcm = impulse(room, SAMPLE_RATE);
    assert.ok(pcm.some(s => s > 0.6));
    assert.equal(pcm[0], 0);
  }
  assert.ok(impulse('country', SAMPLE_RATE).length < impulse('alley', SAMPLE_RATE).length);
});

test('mixer never exceeds 32 voices including releases and drops low-priority requests', () => {
  const context = new FakeAudioContext();
  const mixer = new AudioMixer(context);
  for (let i = 0; i < 45; i++) mixer.play('wind', { key: i });
  assert.equal(mixer.count, MAX_VOICES);
  assert.equal(context.playing().length, MAX_VOICES);
  const thunder = mixer.play('thunder', { key: 'main', position: [70, 2, 0] });
  assert.equal(thunder, 'main');
  assert.equal(context.playing().length, MAX_VOICES);
  mixer.stop(thunder);
  assert.equal(mixer.count, MAX_VOICES);
  context.advance(0.23);
  assert.equal(mixer.count, MAX_VOICES - 1);
  mixer.setLimit(12);
  assert.equal(context.playing().length, 12);
  mixer.dispose();
  assert.equal(context.playing().length, 0);
});

test('mixer configures HRTF, handles volume/mute, filters occlusion and ducks ambience', () => {
  const context = new FakeAudioContext();
  const mixer = new AudioMixer(context);
  mixer.setListener([2, 3, 4], [1, 0, 0]);
  const key = mixer.play('church', { position: [7, 9, -6], occluded: true });
  assert.equal(context.panners[0].panningModel, 'HRTF');
  assert.equal(context.listener.forwardX.value, 1);
  assert.equal(context.filters[0].frequency.value, 940);
  assert.ok(mixer.ambient.gain.value < 1);
  mixer.adjust(key, { position: [9, 9, -7], occluded: false });
  assert.equal(context.filters[0].frequency.value, 14_000);
  assert.equal(context.panners[0].positionZ.value, -7);
  context.advance(2);
  mixer.tick();
  assert.equal(mixer.ambient.gain.value, 1);
  mixer.setRoom('alley');
  assert.equal(context.rooms.length, 2);
  mixer.setVolume(0.5);
  assert.equal(mixer.master.gain.value, 0.25);
  mixer.setMuted(true);
  assert.equal(mixer.master.gain.value, 0);
  mixer.setMuted(false);
  assert.equal(mixer.master.gain.value, 0.25);
  mixer.dispose();
});

test('module synthesis worker transfers a PCM buffer that the mixer reuses', async t => {
  const url = new URL('../../client/audio/synth-worker.js', import.meta.url).href;
  const bootstrap = `
    const { parentPort, workerData } = require('node:worker_threads');
    globalThis.self = {
      addEventListener: (type, callback) => parentPort.on(type, data => callback({ data })),
      postMessage: (data, transfers) => parentPort.postMessage(data, transfers),
    };
    import(workerData);
  `;
  const nodeWorker = new Worker(bootstrap, { eval: true, workerData: url });
  t.after(() => nodeWorker.terminate());
  const sampleWorker = {
    addEventListener: (type, callback) => nodeWorker.on(type, data => callback({ data })),
    postMessage: data => nodeWorker.postMessage(data),
    terminate: () => void nodeWorker.terminate(),
  };
  const context = new FakeAudioContext();
  const mixer = new AudioMixer(context, { sampleWorker });
  const first = mixer.prepare('tramBell');
  assert.strictEqual(first, mixer.prepare('tramBell'));
  await first;
  assert.equal(mixer.prepare('tramBell'), null);
  mixer.play('tramBell');
  assert.deepEqual(context.sources[0].buffer.data, synthesize('tramBell'));
  mixer.dispose();
});

function runtime(tile, date) {
  const player = { ...inTile(tile, ...DEMO_START), mode: 'walk', speed: 1.8, yaw: 0, eye: 1.7 };
  const ctx = {
    player, origin: new FloatingOrigin(player.e, player.n), settings: { quality: 'high', date },
    events: new EventTarget(), services: {}, uniforms: { uNight: { value: 0 } },
    world: { sampleGround: () => 0 },
  };
  const audio = new FakeAudioContext();
  const sound = new Soundscape(ctx, { createContext: () => audio, gestures: new EventTarget() });
  sound.addTile('demo', payload(tile));
  return { ctx, player, sound, audio };
}

test('soundscape runs tile-driven beds, local-hour strikes, steps and teleport cleanup', async () => {
  const tile = demoTile();
  const { ctx, player, sound, audio } = runtime(tile, new Date('2026-07-12T11:00:00Z'));
  sound.update(0.25);
  assert.equal(audio.sources.length, 0);
  assert.deepEqual(await Promise.all([sound.unlock(), sound.unlock()]), [true, true]);
  assert.equal(audio.resumes, 1);
  sound.update(0);
  assert.equal(sound.stats().room, 'plaza');
  assert.equal(sound.stats().limit, 24);
  assert.equal(sound.stats().activeVoices.church, undefined);
  assert.ok(audio.sources.some(x => x.loop && x.buffer.duration === SOUNDS.waves.duration));
  for (let i = 0; i < 12; i++) {
    ctx.settings.date = new Date(ctx.settings.date.getTime() + 500);
    audio.advance(0.5);
    sound.update(0.5);
  }
  assert.ok(sound.stats().activeVoices.church);
  for (let i = 0; i < 18; i++) {
    audio.advance(0.1);
    player.e += 0.18;
    sound.update(0.1);
  }
  assert.ok(audio.sources.some(x => x.buffer.duration === SOUNDS.footstep.duration));
  const before = audio.sources.length;
  ctx.events.dispatchEvent(new Event('teleport'));
  assert.equal(sound.stats().voices, 0);
  sound.update(0.24);
  assert.ok(audio.sources.length > before);
  assert.equal(audio.sources.slice(before).filter(x => x.buffer.duration === SOUNDS.church.duration).length, 0);
  sound.dispose();
  assert.equal(audio.state, 'closed');
  assert.equal(sound.stats().tiles, 0);
});

test('soundscape keeps HRTF positions aligned after an origin rebase and respects weather events', async () => {
  const { ctx, player, sound, audio } = runtime(demoTile(), new Date('2026-07-12T22:17:00Z'));
  ctx.services.weather = createWeather({ initial: 'storm' });
  ctx.uniforms.uNight.value = 1;
  await sound.unlock();
  sound.update(0.25);
  const original = audio.panners.map(panner => panner.positionX.value);
  ctx.origin.rebase(player.e + 120, player.n, true);
  sound.update(0);
  assert.equal(audio.listener.positionX.value, -120);
  audio.panners.forEach((panner, i) => assert.equal(panner.positionX.value, original[i] - 120));
  const event = new Event('thunder');
  Object.defineProperty(event, 'detail', { value: { ...player, e: player.e + 40 } });
  ctx.events.dispatchEvent(event);
  assert.ok(audio.sources.some(x => Math.abs(x.buffer.duration - SOUNDS.thunder.duration) < 1 / SAMPLE_RATE));
  sound.dispose();
});

test('W20 tram events and the live snapshot play one bell, a motor and a curve squeal', async () => {
  const tile = demoTile();
  const { ctx, sound, audio } = runtime(tile, new Date('2026-07-12T10:35:00Z'));
  const tram = { ...inTile(tile, 389, 258), id: 'tram-28', route: '28E', speed: 4, bell: true };
  ctx.services.life = { getNearbyTrams: () => [tram] };
  await sound.unlock();
  ctx.events.dispatchEvent(new CustomEvent('trambell', { detail: tram }));
  sound.update(0.25);
  const matches = name => audio.sources.filter(voice => Math.abs(voice.buffer.duration - SOUNDS[name].duration) < 1 / SAMPLE_RATE);
  assert.equal(matches('tramBell').length, 1);
  assert.equal(matches('tramMotor').length, 1);
  assert.equal(matches('tramCurve').length, 1);
  assert.deepEqual(matches('tramBell')[0].buffer.data, synthesize('tramBell', 1));
  sound.dispose();
});

test('distant bells retain church locations from L1 and carry across a valley', () => {
  const coarse = emptyTile(0, 1, 0, 0), fine = emptyTile(0, 0, 2, 0);
  const church = { id: 82, archetype: ARCH.CHURCH, ring: rect(1100, 9, 20, 20), groundZ: 100, height: 18 };
  coarse.buildings.push(church);
  fine.buildings.push({ ...church, ring: rect(76, 9, 20, 20) });
  const index = new AudioTiles();
  index.add('coarse', payload(coarse));
  const ear = { zone: 0, e: -40, n: 19, h: 82 };
  const [distant] = index.probe(ear).churches;
  assert.equal(distant.level, 1);
  assert.equal(distant.e, 1110);
  assert.equal(terrainShadows(() => 51, ear, distant), false);
  assert.equal(terrainShadows(e => e > 525 && e < 625 ? 131 : 51, ear, distant), true);
  assert.equal(terrainShadows(() => null, ear, distant), false);
  assert.ok(bellTravel(1_100, distant.seed).delay - bellTravel(0, distant.seed).delay > 3);
  assert.notEqual(bellTravel(100, 82).delay, bellTravel(100, 83).delay);
  assert.ok(bellTravel(1_850, distant.seed).gain < 0.6 && bellTravel(1_850, distant.seed).gain > 0);
  assert.equal(bellTravel(2_200, distant.seed).gain, 0);
  index.add('fine', payload(fine));
  assert.deepEqual(index.probe(ear).churches.map(source => source.level), [0]);
});

test('fado and the two arraiais respect local civil dates, times and districts', () => {
  const location = (lon, lat, zone = 0) => {
    const [e, n] = project(0, lon, lat);
    return { e, n, h: 0, zone };
  };
  const alfama = location(-9.12931, 38.71156);
  const porto = location(-8.60363, 41.14190);
  const date = civil => localSoundTime(new Date(`2026-${civil}+01:00`), 0);
  assert.equal(fadoHours(date('06-12T20:59:59')), false);
  assert.equal(fadoHours(date('06-12T21:00:00')), true);
  assert.equal(fadoHours(date('06-13T00:59:59')), true);
  assert.equal(fadoHours(date('06-13T01:00:00')), false);
  assert.match(festivalAt(alfama, date('06-12T22:00:00')).name, /Alfama/);
  assert.ok(festivalAt(alfama, date('06-13T02:00:00')));
  assert.equal(festivalAt(alfama, date('06-11T22:00:00')), undefined);
  assert.equal(festivalAt(alfama, date('06-23T22:00:00')), undefined);
  assert.equal(festivalAt(porto, date('06-23T22:00:00')).name, 'Fontainhas');
  assert.ok(festivalAt(porto, date('06-24T02:00:00')));
  assert.equal(festivalAt(porto, date('06-24T15:00:00')), undefined);
  const phrase = accordionPhrase(2);
  assert.deepEqual(phrase, accordionPhrase(2));
  assert.notDeepEqual(phrase, accordionPhrase(3));
  assert.ok(phrase.notes.some(note => note.note < 48) && phrase.notes.some(note => note.note >= 72));
});

test('the festival mixer uses three spatial beds and the tasca filter remains active without occlusion', async () => {
  const [e, n] = project(0, -9.12931, 38.71156);
  const tile = emptyTile(0, 0, ...tileOf(0, e, n));
  const x = e - tile.originX, y = n - tile.originY;
  tile.points.push({ x: x + 5, y, z: 0, id: 302, kind: PT.POI_FOOD });
  const { ctx, player, sound, audio } = runtime(tile, new Date('2026-06-12T22:10:00+01:00'));
  Object.assign(player, { e, n });
  await sound.unlock();
  sound.update(0.25);
  const voices = sound.stats().activeVoices;
  for (const name of ['accordion', 'crowd', 'grill', 'guitar']) assert.equal(voices[name], 1, name);
  assert.ok(audio.filters.some(filter => filter.frequency.value === 1250));
  ctx.settings.date = new Date('2026-06-13T01:00:00+01:00');
  sound.update(0.3);
  audio.advance(0.3);
  assert.equal(sound.stats().activeVoices.guitar, undefined);
  assert.equal(sound.stats().activeVoices.accordion, 1);
  sound.setMuted(true);
  assert.equal(audio.gains[2].gain.value, 0);
  sound.dispose();
});

test('Cacilhas horn and funicular cable follow separate W20 vehicles', async () => {
  const tile = demoTile();
  const { ctx, player, sound, audio } = runtime(tile, new Date('2026-07-12T17:10:00Z'));
  const ferry = { id: 'Cacilhas/1/1/1', route: 'Cacilhas', at: { e: player.e + 110, n: player.n - 40, h: 0 }, speed: 6 };
  const cable = { id: 'Bica/1/1/1', route: 'Bica', e: player.e - 25, n: player.n, h: 0, speed: 1.65 };
  const life = { transit: [{ ...ferry, route: 'Seixal' }, ferry], getNearbyTrams: () => [cable] };
  assert.equal(ferryForAudio(life, player).e, ferry.at.e);
  assert.equal(ferryForAudio(life, { ...player, zone: 1 }), undefined);
  ctx.services.life = life;
  await sound.unlock();
  sound.update(0.25);
  const voices = sound.stats().activeVoices;
  assert.equal(voices.ferryHorn, 1);
  assert.equal(voices.funicularCable, 1);
  assert.equal(voices.tramMotor, undefined);
  cable.e += 10;
  sound.update(0.25);
  assert.ok(audio.panners.some(panner => panner.positionX.value === ctx.origin.local(cable.e, cable.n, 1.8)[0]));
  audio.advance(5);
  sound.update(0.25);
  assert.equal(sound.stats().activeVoices.ferryHorn, undefined);
  sound.dispose();
});

test('wetland, rice-flat, montado and Madeira waterways reach the soundscape from worker tiles', () => {
  const [e, n] = project(0, -8.97, 38.93);
  const tile = emptyTile(0, 0, ...tileOf(0, e, n));
  tile.landcover.cls.fill(LC.FARMLAND);
  tile.landcover.cls[32] = LC.WETLAND;
  tile.landcover.cls[64] = LC.CORK_OAK;
  tile.landcover.cls[72] = LC.EUCALYPTUS;
  tile.landcover.cls[80] = LC.FOREST_CONIFER;
  const index = new AudioTiles();
  index.add('farmland', payload(tile));
  const habitats = index.probe(inTile(tile, 265, 5));
  for (const field of ['wetland', 'rice', 'grazing', 'eucalyptus', 'pine']) assert.ok(habitats[field], field);
  const island = emptyTile(1, 0, -1, -1);
  island.roads.push({ cls: ROAD.CANAL, id: 90, pts: Float32Array.of(0, 85, 100, 85), z: Float32Array.of(80, 80), width: 1 });
  index.add('madeira', payload(island));
  const levada = index.probe(inTile(island, 30, 104, 80)).levada;
  assert.equal(levada.distance2, 19 ** 2);
  assert.equal(levada.h, 80.3);
});

test('grazing tiles schedule sheep on the mainland and cattle in the Azores', async () => {
  for (const [zone, cover, expected] of [[0, LC.CORK_OAK, 'sheepBells'], [4, LC.GRASS, 'cattle']]) {
    const tile = emptyTile(zone, 0, 0, 0);
    tile.landcover.cls.fill(cover);
    const { ctx, sound, audio } = runtime(tile, new Date('2026-07-12T14:07:00Z'));
    await sound.unlock();
    const active = new Set();
    for (let frame = 0; frame < 60; frame++) {
      ctx.settings.date.setTime(ctx.settings.date.getTime() + 500);
      audio.advance(0.5);
      sound.update(0.5);
      for (const name of Object.keys(sound.stats().activeVoices)) active.add(name);
    }
    assert.ok(active.has(expected), expected);
    assert.equal(active.has(expected === 'cattle' ? 'sheepBells' : 'cattle'), false);
    sound.dispose();
  }
});

test('W26 plugin loader and real worker payload deliver the data contract', async () => {
  const tile = demoTile();
  const { zone, level, x, y } = tile;
  const request = { zone, level, x, y, key: 'worker-demo', time: 12 };
  const data = await buildTilePayload(request, tile, { plugins: { audio: build } });
  assert.equal(data.plugins.audio.sources.length, 6);
  assert.ok(transferables(data).includes(data.plugins.audio.segments.buffer));
  const { ctx } = runtime(tile, new Date());
  ctx.services.materials = createMaterialRegistry();
  const loader = await loadPlugins(ctx, { ids: ['audio'] });
  assert.deepEqual(loader.plugins, [plugin]);
  assert.equal(ctx.services.audio.stats().tiles, 0);
  loader.onTileAdded(request.key, {}, data);
  assert.equal(ctx.services.audio.stats().tiles, 1);
  loader.onTileRemoved(request.key);
  assert.equal(ctx.services.audio.stats().tiles, 0);
  loader.dispose();
  assert.equal(ctx.services.audio, undefined);
  plugin.dispose();
});

const realFixture = new URL('../../data/tiles-v2/0/0/-171/-207.bin.gz', import.meta.url);
test('baked Alfama tile exercises road classes and nearby places of worship', {
  skip: !existsSync(realFixture) && 'National Lisbon tiles are unavailable',
}, async () => {
  const tile = decodeTile(gunzipSync(await readFile(realFixture)));
  const baked = build(tile).data;
  assert.ok(tile.buildings.some(b => b.archetype === ARCH.CHURCH || b.archetype === ARCH.CHAPEL));
  assert.ok(baked.traffic.some(x => x > 0));
  assert.ok(baked.sources.some(s => s.kind === SOURCE.FOOD && [s.x, s.y, s.z].every(Number.isFinite)));
  assert.ok(baked.segments.length > 200);
});
