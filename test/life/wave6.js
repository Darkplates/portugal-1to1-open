import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { LC, RF, ROAD } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile, encodeTile } from '../../shared/tilecodec.js';
import { ferryForAudio, tramForAudio } from '../../client/audio/plugin.js';
import { WARDROBES } from '../../client/characters/appearance.js';
import { placeContext } from '../../client/characters/cast-sites.js';
import { populationClock, regionalAppearance } from '../../client/characters/population.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { crowdLook, WalkerLooks } from '../../client/life/appearance.js';
import { build } from '../../client/life/build.js';
import { demoTile } from '../../client/life/demo.js';
import { LifeGraph, sampleLane } from '../../client/life/graph.js';
import legacyWays from '../../client/life/legacy-directions.generated.js';
import { LifeRuntime } from '../../client/life/plugin.js';
import { LifeSimulation } from '../../client/life/simulation.js';
import { collectTransit, createPath, createService, localServiceSeconds } from '../../client/life/transit.js';
import { Group, THREE } from './three.mjs';

const juneNoon = Date.UTC(2026, 5, 21, 12) / 1000;
const context = (e = 256, n = 256) => ({
  THREE, scene: new Group(), origin: new FloatingOrigin(e, n), player: { zone: 0, e, n },
  settings: { date: new Date(juneNoon * 1000), quality: 'high' },
  events: new EventTarget(), uniforms: {}, services: {},
});

test('walker appearances cache per spawn and refresh across civil and spatial context boundaries', () => {
  const looks = new WalkerLooks(), calls = [];
  const service = {
    appearanceAt(seed, at) {
      calls.push({ seed, ...at });
      return { wardrobe: at.e < 0 ? 'commuter-cool' : 'tourist-cool', skin: 3 };
    },
  };
  const person = { seed: 912, lane: { path: { style: 2 } } }, at = { e: -5, n: 9 };
  const civil = localServiceSeconds(juneNoon);
  looks.begin(service, 0, civil, {});
  const first = looks.at(person, at);
  assert.equal(first.top, WARDROBES['commuter-cool'].top);
  assert.deepEqual(calls, [{ seed: 912, zone: 0, e: -5, n: 9 }]);
  looks.begin(service, 0, civil + 2, {});
  assert.equal(looks.at(person, { ...at, e: -7 }), first);
  assert.equal(calls.length, 1);
  const across = { ...at, e: 5 };
  assert.equal(looks.at(person, across).top, WARDROBES['tourist-cool'].top);
  person.lane.path.style = 3;
  assert.notStrictEqual(looks.at(person, across), first);
  for (const [zone, seconds, uniforms, expected] of [
    [0, civil + 3600, {}, 4],
    [0, civil + 86400 * 180, {}, 5],
    [0, civil + 86400 * 180, { uWetness: { value: 0.36 } }, 6],
    [1, civil + 86400 * 180, {}, 7],
  ]) {
    looks.begin(service, zone, seconds, uniforms);
    looks.at(person, across);
    assert.equal(calls.length, expected);
    assert.equal(calls.at(-1).zone, zone);
  }
  looks.begin(undefined, 1, civil, {});
  assert.equal(looks.at(person, at), undefined);
  const respawn = { seed: person.seed, lane: person.lane };
  looks.begin(service, 0, civil, {});
  looks.at(respawn, at);
  assert.equal(calls.length, 8);
});

test('real Porto December and Algarve July contexts yield different crowd palettes and shapes', () => {
  function looks(lon, lat, date) {
    const [e, n] = project(0, lon, lat);
    const ctx = { ...placeContext(0, e, n), clock: populationClock(date, 0) };
    return Array.from({ length: 256 }, (_, seed) => crowdLook(regionalAppearance(seed, ctx)));
  }
  const porto = looks(-8.6135, 41.1412, new Date('2026-12-04T13:00:00Z'));
  const algarve = looks(-7.9304, 37.0194, new Date('2026-07-14T12:00:00Z'));
  assert.ok(porto.filter(look => look.shape & 1).length > algarve.filter(look => look.shape & 1).length * 2);
  assert.ok(algarve.some(look => look.shape & 4));
  assert.ok(porto.some(look => look.top === WARDROBES['commuter-cool'].top));
  assert.deepEqual(looks(-8.6135, 41.1412, new Date('2026-12-04T13:00:00Z')), porto);
});

test('life writes many wardrobes to shared LOD batches and restores the seeded fallback', () => {
  const ctx = context(), runtime = new LifeRuntime(ctx, []), calls = new Map();
  const wardrobes = ['academic', 'fisher', 'village-black', 'commuter-warm', 'tourist-cool'];
  const service = {
    appearanceAt(seed) {
      if (!calls.has(seed)) calls.set(seed, 0);
      calls.set(seed, calls.get(seed) + 1);
      return { wardrobe: wardrobes[seed % wardrobes.length] };
    },
  };
  runtime.onTileAdded('a', { plugins: { life: build(demoTile(0, 0, false)).data } });
  runtime.setDensity(0, 1);
  try {
    runtime.update(0.1);
    const walkerBatches = () => [...runtime.models.batches.values()].filter(batch => batch.gait && batch.mesh.count);
    const batchCount = walkerBatches().length;
    assert.ok(batchCount >= 2 && batchCount <= 3);
    const caster = runtime.models.batches.get('walkerShadow');
    assert.ok(caster.shadowOnly && caster.used > 0);
    assert.equal(caster.mesh.count, 0, 'The shared caster is submitted only during the shadow pass');
    assert.ok(walkerBatches().every(batch => batch.look.array.every(value => value === 0)));
    ctx.services.characters = service;
    runtime.update(0);
    const { walkers, squareGuests } = runtime.simulation;
    assert.equal(calls.size, walkers.length + squareGuests.length);
    assert.ok([...calls.values()].every(count => count === 1));
    runtime.update(0);
    assert.ok([...calls.values()].every(count => count === 1));
    assert.equal(walkerBatches().length, batchCount);
    const outfits = new Set(walkerBatches().flatMap(batch => {
      const { array } = batch.look;
      return Array.from({ length: batch.used }, (_, i) => array[i * batch.look.itemSize + 1]);
    }));
    assert.ok(outfits.size >= 4);
    delete ctx.services.characters;
    runtime.update(0);
    assert.equal(walkerBatches().length, batchCount);
    assert.ok(walkerBatches().every(batch => batch.look.array.every(value => value === 0)));
  } finally {
    runtime.dispose();
  }
});

function roadRecord(id, pts, flags, elevations = pts.filter((_, i) => i % 2).map(() => 0)) {
  return { id, cls: ROAD.RESIDENTIAL, width: 7, lanes: 1, flags, layer: 0,
    pts: Float32Array.from(pts), z: Float32Array.from(elevations) };
}

test('legacy source order and rebaked reverse order agree on driving and both directions along the same sidewalk', () => {
  const [zone, id, [e1, n1, e2, n2]] = legacyWays[0];
  const [tx, ty] = tileOf(0, e1, n1), tile = emptyTile(zone, 0, tx, ty);
  tile.landcover.cls.fill(LC.BUILTUP);
  const points = [e1 - tile.originX, n1 - tile.originY, e2 - tile.originX, n2 - tile.originY];
  const [a, b, c, d] = points;
  const forwardFlags = RF.ONEWAY | RF.SIDEWALK_RIGHT;
  const legacy = roadRecord(id, points, forwardFlags, [10, 15]);
  const rebaked = roadRecord(id, [c, d, a, b], RF.ONEWAY | RF.SIDEWALK_LEFT, [15, 10]);
  const graph = new LifeGraph();
  for (const [key, road] of [['legacy', legacy], ['rebaked', rebaked]]) {
    tile.roads = [road];
    graph.add(key, build(tile).data);
  }
  assert.equal(graph.edges.size, 1);
  assert.deepEqual(Array.from(legacy.pts), Array.from(Float32Array.from(points)));
  const { driving, walking } = graph.tiles.get('legacy');
  assert.equal(driving.length, 1);
  assert.ok(Math.abs(driving[0].from.e - e2) < 0.01 && Math.abs(driving[0].to.e - e1) < 0.01);
  assert.deepEqual([driving[0].from.h, driving[0].to.h], [15, 10]);
  assert.equal(walking.length, 2);
  const middle = walking[0].path.length / 2;
  const [outward, back] = walking.map(lane => sampleLane(lane, middle));
  const track = sampleLane(driving[0], middle);
  assert.ok(Math.hypot(outward.e - back.e, outward.n - back.n) < 0.001);
  assert.ok((outward.e - track.e) * track.dn - (outward.n - track.n) * track.de < -4);
  assert.deepEqual(graph.tiles.get('rebaked').driving, driving);
});

test('walking through adjacent sections of a way preserves the physical sidewalk', () => {
  const west = emptyTile(0, 0, -1, 0), east = emptyTile(0, 0, 0, 0);
  west.landcover.cls.fill(LC.DEFAULT);
  east.landcover.cls.fill(LC.DEFAULT);
  const flags = RF.ONEWAY | RF.SIDEWALK_RIGHT | RF.SIDEWALK_LEFT;
  west.roads = [roadRecord(51, [447, 66, 512, 66], flags)];
  east.roads = [roadRecord(51, [0, 66, 68, 66], flags)];
  const sim = new LifeSimulation(), player = { zone: 0, e: 0, n: 66 };
  sim.graph.add('west', build(west).data);
  sim.graph.add('east', build(east).data);
  sim.update(0, player);
  sim.refreshAt = Infinity;
  const lane = sim.graph.tiles.get('west').walking.find(entry => entry.dir === 1 && entry.offset > 0);
  sim.populate({ driving: [], walking: [{ lane, seed: 2, s: lane.path.length - 1 }] }, 0, 1, 13);
  for (let i = 0; i < 24; i++) sim.update(1 / 12, player, { hour: 13 });
  const walker = sim.walkers[0];
  assert.equal(walker.lane, sim.graph.tiles.get('east').walking.find(entry => entry.dir === 1 && entry.offset > 0));
  assert.ok(walker.at.n < 66);
});

const [legacyZone, legacyId, [legacyE, legacyN]] = legacyWays[0];
const [legacyX, legacyY] = tileOf(0, legacyE, legacyN);
const realRoadTile = `data/tiles-v3/${legacyZone}/0/${legacyX}/${legacyY}.bin.gz`;
test('national v3 reverse way retains its correctly routed lane after decode', {
  skip: !existsSync(realRoadTile) && 'National v3 tile is absent',
}, () => {
  const tile = decodeTile(gunzipSync(readFileSync(realRoadTile)));
  const sourceRoad = tile.roads.find(({ id }) => id === legacyId);
  assert.ok(sourceRoad.flags & RF.ONEWAY);
  const graph = new LifeGraph();
  graph.add('v3', build(tile).data);
  const driving = graph.tiles.get('v3').driving.filter(lane => lane.path.source === legacyId);
  assert.ok(driving.length > 0);
  assert.ok(driving.some(lane => Math.hypot(lane.to.e - legacyE, lane.to.n - legacyN) < 0.02));
  assert.ok(driving.every(lane => lane.dir === 1));
});

function service(id, model, points, stops = []) {
  return createService({ id, model, zone: 0, every: 10, speed: 6, dwell: 20,
    hours: [5, 26], water: model === 'ferry' }, [createPath(Float64Array.from(points), stops)]);
}

function atFixture(runtime, ctx, predicate) {
  for (let t = juneNoon; t < juneNoon + 1200; t += 2) {
    ctx.settings.date.setTime(t * 1000);
    runtime.update(0);
    const result = predicate(runtime);
    if (result) return result;
  }
  assert.fail('No active service matched the fixture');
}

function guide(relationId, pts, overrides = {}) {
  return { relationId, wayId: 9001, memberIndex: 2, offset: 0, role: '', name: 'Ferry fixture',
    pts: Float32Array.from(pts), ...overrides };
}

test('ferry service preserves the old timetable, consumes encoded guides, and supplies the audio pose', async () => {
  const ctx = context();
  const runtime = new LifeRuntime(ctx, [service('Cacilhas', 'ferry', [20, 200, 0, 492, 200, 0]),
    service('rabelo', 'rabelo', [20, 200, 0, 492, 200, 0])]);
  assert.deepEqual(runtime.getNearbyFerries(0, 256, 200, 250), []);
  try {
    const original = atFixture(runtime, ctx, life =>
      life.getNearbyFerries(0, 256, 200, 25).find(pose => pose.speed > 0.5));
    assert.equal(original.route, 'Cacilhas');
    assert.equal(original.n, 200);
    assert.deepEqual(runtime.getNearbyFerries(1, original.e, original.n, 60), []);
    assert.deepEqual(runtime.getNearbyFerries(0, original.e, original.n, 0), []);
    const tile = emptyTile(0, 0, 0, 0);
    tile.ferryGuides = [guide(-18019610, [60, 220, 450, 220])];
    const payload = await buildTilePayload({ zone: 0, level: 0, x: 0, y: 0, key: 'ferry' },
      decodeTile(encodeTile(tile)), { plugins: { life: build } });
    assert.ok(transferables(payload).includes(payload.plugins.life.ferryGuides[0].pts.buffer));
    assert.equal(payload.plugins.life.edges.length, 0);
    runtime.onTileAdded('ferry', payload);
    runtime.update(0);
    const mapped = runtime.getNearbyFerries(0, original.e, original.n, 25)[0];
    assert.equal(mapped.id, original.id);
    assert.equal(mapped.speed, original.speed);
    assert.ok(mapped.n > 218 && mapped.n <= 220);
    assert.deepEqual(runtime.getNearbyFerries(0, original.e, original.n, 10), []);
    const drawn = runtime.transit.find(pose => pose.id === original.id).at;
    assert.equal(mapped.n, drawn.n);
    const audio = ferryForAudio(runtime, ctx.player);
    assert.deepEqual([audio.key, audio.e, audio.n, audio.h], [mapped.id, mapped.e, mapped.n, mapped.h + 1.8]);
    runtime.onTileRemoved('ferry');
    runtime.update(0);
    assert.deepEqual(runtime.getNearbyFerries(0, original.e, original.n, 25)[0], original);
  } finally {
    runtime.dispose();
  }
});

test('new ferry relation waits for connected guides and retires when a tile leaves', () => {
  const ctx = context(512, 221), runtime = new LifeRuntime(ctx, []);
  const west = emptyTile(0, 0, 0, 0), east = emptyTile(0, 0, 1, 0);
  const outbound = 'Ferry fixture: West → East', inbound = 'Ferry fixture: East → West';
  west.ferryGuides = [guide(-123, [400, 221, 512, 221], { name: outbound }),
    guide(-124, [400, 221, 512, 221], { name: inbound })];
  east.ferryGuides = [guide(-123, [0, 221, 100, 221], { name: outbound, offset: 112 }),
    guide(-124, [0, 221, 100, 221], { name: inbound, offset: 112 })];
  function add(key, tile) { runtime.onTileAdded(key, { plugins: { life: build(tile).data } }); }
  try {
    add('east', east);
    runtime.update(0);
    assert.equal(runtime.ferryGuides.services.length, 0);
    add('west', west);
    const pose = atFixture(runtime, ctx, life => life.getNearbyFerries(0, 512, 221, 600)
      .find(pose => pose.route === outbound));
    assert.match(pose.id, /^osm-ferry-123\//);
    assert.deepEqual(runtime.ferryGuides.services.map(route => route.directions[0].path.points[0]), [400, 612]);
    assert.equal(pose.n, 221);
    runtime.onTileRemoved('east');
    runtime.update(0);
    assert.deepEqual(runtime.getNearbyFerries(0, 512, 221, 600), []);
  } finally {
    runtime.dispose();
  }
});

test('tram event and snapshot share their position and ID, including with a clipped articulated cab', () => {
  const ctx = context(492, 256);
  const tram = service('15E', 'articulated', [40, 256, 4, 488, 256, 4, 500, 256, 4], [[452, 'Test Stop']]);
  const cable = service('Cable fixture', 'funicular', [420, 270, 4, 488, 270, 4, 500, 270, 4], [[72, 'Cable Stop']]);
  const runtime = new LifeRuntime(ctx, [tram, cable]), events = [];
  ctx.events.addEventListener('trambell', event => events.push(event.detail));
  try {
    const start = localServiceSeconds(juneNoon);
    let bellAt, cableAt;
    for (let t = start; t < start + 1200; t++) {
      const poses = collectTransit([tram, cable], t, ctx.player, 300);
      cableAt ??= poses.find(pose => pose.route === cable.id)?.bellAt;
      const arrival = poses.find(pose => pose.route === tram.id && pose.bellAt !== undefined);
      if (arrival) {
        assert.ok(arrival.index > 0);
        bellAt = arrival.bellAt;
      }
      if (bellAt && cableAt) break;
    }
    assert.ok(bellAt && cableAt);
    function advanceArrival(at) {
      ctx.settings.date.setTime(Math.floor((at - 3600 - 0.1) * 1000));
      runtime.update(0.1);
      ctx.settings.date.setTime(Math.ceil((at - 3600 + 0.1) * 1000));
      runtime.update(0.2);
    }
    advanceArrival(cableAt);
    assert.equal(events.length, 0);
    assert.equal(runtime.getNearbyTrams(0, 492, 256, 20).find(pose => pose.route === cable.id).model, 'funicular');
    advanceArrival(bellAt);
    const [snapshot] = runtime.getNearbyTrams(0, 492, 256, 20);
    assert.equal(events.length, 1);
    assert.equal(snapshot.bell, true);
    for (const key of ['id', 'route', 'zone', 'e', 'n', 'h']) assert.equal(events[0][key], snapshot[key]);
    const audio = tramForAudio(runtime, ctx.player, null, 0, () => ({ curvature: 0.03 }));
    assert.deepEqual([audio.key, audio.route, audio.curvature, audio.bell], [snapshot.id, '15E', 0.03, true]);
    runtime.update(0.1);
    assert.equal(events.length, 1);
  } finally {
    runtime.dispose();
  }
});
