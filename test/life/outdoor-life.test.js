import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { build } from '../../client/life/build.js';
import { LifeModels } from '../../client/life/models.js';
import { ANIMAL_MODELS, BEACH_MODELS } from '../../client/life/outdoor-geometry.js';
import { ANIMAL, BEACH, OUTDOOR_STRIDE } from '../../client/life/outdoor-layout.js';
import { beachOpen, OutdoorLife } from '../../client/life/outdoor-runtime.js';
import { isStcpArea } from '../../client/life/porto-buses.js';
import { alignPortoTram } from '../../client/life/porto-tram-support.js';
import routes from '../../client/life/routes.generated.js';
import { trafficCategory } from '../../client/life/simulation.js';
import { collectTransit, createService, decodePath, localServiceSeconds } from '../../client/life/transit.js';
import { THREE } from './three.mjs';

const row = (array, i) => array.subarray(i * OUTDOOR_STRIDE, (i + 1) * OUTDOOR_STRIDE);
const bounds = (x, y, w, h) => Float32Array.of(x, y, x + w, y, x + w, y + h, x, y + h);
const v10 = (zone, x, y) => new URL(`../../data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`, import.meta.url);
const readTile = url => decodeTile(gunzipSync(readFileSync(url)));

test('outdoor life uses the normal L0 worker payload, with deterministic grazing sites and blockers', () => {
  const tile = emptyTile(4, 0, -70, 64);
  tile.landcover.cls.fill(LC.GRASS);
  tile.terrain.heights.fill(320);
  // Half of the synthetic field is a building footprint. A track spans the other half.
  tile.buildings.push({ ring: bounds(0, 0, 256, 512), holes: [] });
  tile.roads.push({ id: 21, cls: ROAD.TRACK, flags: 0, width: 4, pts: Float32Array.of(256, 256, 512, 256),
    z: Float32Array.of(320, 320) });
  const first = build(tile).data.herds, next = build(tile).data.herds;
  assert.ok(first?.length >= 5 * OUTDOOR_STRIDE);
  assert.deepEqual(next, first);
  for (let i = 0; i < first.length / OUTDOOR_STRIDE; i++) {
    const [x, y, h, yaw, scale, kind, seed, grade] = row(first, i);
    assert.ok(x > 263 && x < 510 && y > 2 && y < 510 && Math.abs(y - 256) > 9);
    assert.equal(h, 320);
    assert.equal(grade, 0);
    assert.equal(kind, ANIMAL.COW);
    assert.ok(Number.isInteger(seed) && scale > 0 && Number.isFinite(yaw));
  }
  const copied = structuredClone(first, { transfer: [first.buffer] });
  assert.deepEqual(copied, next);
  assert.equal(first.byteLength, 0);
  tile.landcover.cls.fill(LC.PARK);
  assert.equal(build(tile).data.herds, undefined);
  assert.deepEqual(build(tile, { level: 1 }), {});
});

test('beach furniture needs dry mapped sand, and mapped shore length changes the capacity', () => {
  const place = (areas, h = 2) => {
    const tile = emptyTile(0, 0, -50, -500);
    tile.landcover.cls.fill(LC.SAND);
    tile.terrain.heights.fill(h);
    tile.areas = areas;
    return build(tile).data.beach;
  };
  const beach = { id: 20, cls: AREA.BEACH, name: 'Test beach' };
  const areas = [{ ...beach, rings: [bounds(10, 5, 240, 50), bounds(55, 17, 40, 20)] },
    { id: 21, cls: AREA.WATER, z: 3, rings: [bounds(110, 0, 50, 60)] }];
  assert.equal(place([]), undefined);
  const short = place([{ ...beach, rings: [bounds(10, 5, 65, 50)] }]);
  const longer = place(areas);
  assert.ok(short?.length && longer.length > short.length * 1.8);
  for (let i = 0; i < longer.length / OUTDOOR_STRIDE; i++) {
    const [x, y, h, , , kind] = row(longer, i);
    const radius = kind === BEACH.FLAG ? .9 : 1.65;
    assert.ok(h > 1 && (x <= 110 - radius || x >= 160 + radius));
    assert.ok(x <= 55 - radius || x >= 95 + radius || y <= 17 - radius || y >= 37 + radius);
  }
  assert.equal(place(areas, .6), undefined);
});

test('the beach season and live water level control instanced submission and retirement', () => {
  const fair = { preset: 'clear_nortada', wind: 10.5, rain: 0 };
  assert.ok(beachOpen(6, 10, {}, fair));
  assert.ok(beachOpen(9, 15, {}, fair));
  for (const [month, hour, uniforms, weather] of [
    [5, 15, {}, fair], [10, 15, {}, fair], [7, 9.99, {}, fair], [7, 19, {}, fair], [7, 23, {}, fair],
    [7, 15, { uNight: { value: 1 } }, fair],
    [7, 15, {}, { ...fair, preset: 'levante' }], [7, 15, {}, { ...fair, preset: 'storm' }],
    [7, 15, {}, { ...fair, rain: .2 }], [7, 15, {}, { ...fair, wind: 12 }],
  ]) assert.equal(beachOpen(month, hour, uniforms, weather), false);
  const outdoor = new OutdoorLife(), player = { zone: 0, e: 10, n: 10, h: 2 };
  const tile = { zone: 0, originX: 0, originY: 0, size: 512,
    beach: Float32Array.of(12, 12, 1.24, 0, 1, BEACH.PARASOL, 1, 0),
    herds: Float32Array.of(20, 20, 1.8, 0, 1, ANIMAL.COW, 2, 0) };
  outdoor.add('a', tile);
  const calls = [], models = { putOutdoor: (...args) => calls.push(args.slice(0, 3)) };
  const run = (active, ocean) => {
    calls.length = 0;
    outdoor.submit(models, player, 'high', () => true, active, ocean);
    return calls.slice();
  };
  assert.deepEqual(run(true, { sampleSurface: () => 1.2 }), [[true, ANIMAL.COW, false]]);
  assert.deepEqual(run(true, { sampleSurface: () => .9 }), [[true, ANIMAL.COW, false], [false, BEACH.PARASOL, false]]);
  assert.deepEqual(run(false), [[true, ANIMAL.COW, false]]);
  outdoor.add('a', {});
  assert.deepEqual(run(true), []);
});

test('animal triangle ranges, grazing attributes and per-tile submissions stay within brief budgets', () => {
  const model = new LifeModels({ THREE, scene: new THREE.Group(), uniforms: {}, services: {} });
  try {
    for (const name of ANIMAL_MODELS) {
      const near = model.batch(name), far = model.batch(name + '@far');
      assert.ok(near.triangles >= 150 && near.triangles <= 400, name);
      assert.ok(far.triangles >= 30 && far.triangles <= 60, name);
      assert.ok(near.mesh.geometry.attributes.lifeJoint.array.some(x => x > 0));
      assert.ok(near.mesh.geometry.attributes.lifeJoint.array.some(x => x === 0));
    }
    const tile = emptyTile(0, 0, -158, -16);
    tile.landcover.cls.fill(LC.SAND);
    tile.terrain.heights.fill(3);
    tile.areas.push({ id: -6143763, cls: AREA.BEACH, name: 'Praia da Nazaré', rings: [bounds(0, 0, 512, 512)] });
    const { beach } = build(tile).data;
    assert.ok(beach.some((value, i) => i % OUTDOOR_STRIDE === 5 && value === BEACH.TENT));
    assert.ok(beach.some((value, i) => i % OUTDOOR_STRIDE === 5 && value === BEACH.PARASOL));
    let total = 0;
    for (let i = 5; i < beach.length; i += OUTDOOR_STRIDE) total += model.batch(BEACH_MODELS[beach[i]]).triangles;
    assert.ok(total + 12 * 400 < 30_000, total);
  } finally { model.dispose(); }
});

test('v10 sample tiles reproduce mapped herds in all five livestock regions and both signature beaches', t => {
  const samples = [
    [4, -70, 64], [3, 118, 16], [0, -75, 455], [0, 25, -251], [0, -144, -154], [0, -145, -153],
    [0, -70, -554], [0, -158, -15],
  ];
  if (!samples.every(([zone, x, y]) => existsSync(v10(zone, x, y)))) return t.skip('National v10 tile fixtures are absent');
  for (const [zone, x, y] of samples) {
    const tile = readTile(v10(zone, x, y));
    const data = build(tile).data;
    assert.ok((data.herds ?? data.beach)?.length > 0, `${zone}/${x}/${y}`);
    if (x === -158) assert.ok(data.beach.some((value, i) => i % OUTDOOR_STRIDE === 5 && value === BEACH.TENT));
  }
});

test('Porto tram timetable runs all mapped routes and STCP selection preserves other regions', () => {
  const porto = routes.filter(r => r.model === 'portoTram').map(r => createService(r, r.paths.map(decodePath)));
  assert.deepEqual(porto.map(r => [r.id, r.directions.length]), [
    ['Porto-Tram-1', 2], ['Porto-Tram-18', 2], ['Porto-Tram-22', 1],
  ]);
  const [e, n] = project(0, -8.628, 41.145);
  const day = localServiceSeconds(Date.UTC(2026, 7, 15, 13) / 1000), player = { zone: 0, e, n };
  const poses = [];
  for (let minute = 0; minute < 35; minute++) poses.push(...collectTransit(porto, day + minute * 60, player, 5500));
  assert.equal(new Set(poses.map(p => p.route)).size, 3);
  assert.ok(poses.every(p => p.model === 'portoTram' && Number.isFinite(p.at.h)));
  assert.equal(collectTransit(porto, day + 11 * 3600, player, 5500).length, 0);
  for (const [lon, lat, supported] of [[-8.628, 41.145, true], [-8.611, 41.126, true], [-8.687, 41.185, true],
    [-8.620, 41.235, true], [-9.142, 38.714, false], [-8.615, 41.536, false]]) {
    assert.equal(isStcpArea(0, ...project(0, lon, lat)), supported);
  }
  const seed = Math.floor(.92 * 2 ** 32);
  const lane = { path: { cls: ROAD.SECONDARY, style: STYLE.PORTO_HISTORIC, stcp: true } };
  assert.equal(trafficCategory(lane, seed, 12), 'busStcp');
  lane.path = { cls: ROAD.SECONDARY, style: STYLE.LISBOA_BAIXA_CHIADO };
  assert.equal(trafficCategory(lane, seed, 12), 'bus');
});

test('a Porto tram seats on the streamed street bed and falls back on a disconnected surface', () => {
  const makePose = () => ({ at: { e: 10, n: 9, h: 5.38, de: 1, dn: 0 }, grade: .12 });
  const pose = makePose();
  alignPortoTram(pose, e => 5 + (e - 10) * .03);
  assert.ok(Math.abs((pose.at.h + .067) - 5.008) < 1e-8);
  assert.ok(Math.abs(pose.grade - Math.atan(.03)) < 1e-8);
  for (const sample of [undefined, () => NaN, () => 6.8, () => 2]) {
    const disconnected = makePose();
    alignPortoTram(disconnected, sample);
    assert.deepEqual(disconnected, makePose());
  }
});
