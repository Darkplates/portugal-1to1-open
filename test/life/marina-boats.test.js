import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD, SURF } from '../../shared/enums.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { build } from '../../client/life/build.js';
import { planFishingBoats } from '../../client/life/fishing-boats.js';
import { planMarinaBoats } from '../../client/life/marina-boats.js';
import { MarinaFleet } from '../../client/life/marina-fleet.js';
import { MARINA_BOAT_DIMENSIONS, MARINA_BOAT_STRIDE } from '../../client/life/marina-geometry.js';
import { LifeModels } from '../../client/life/models.js';
import { THREE, Group } from './three.mjs';

const ring = (x, y, e, n) => Float32Array.of(x, y, e, y, e, n, x, n);
const basin = (id, x, y, e, n) => ({ id, cls: AREA.MARINA, z: 0, rings: [ring(x, y, e, n)] });
const pier = (id, ...pts) => ({
  id, cls: ROAD.FOOTWAY, surface: SURF.WOOD, width: 1.8, flags: 0, layer: 0,
  pts: Float32Array.from(pts), z: new Float32Array(pts.length / 2),
});

function fixture() {
  const tile = emptyTile(0, 0, -2, -3);
  tile.landcover.cls.fill(LC.WATER);
  tile.areas.push(basin(40, 30, 50, 470, 450));
  tile.roads.push(pier(1, 120, 230, 190, 230, 370, 230));
  return tile;
}

function records(values) {
  const boats = [];
  for (let i = 0; i < (values?.length ?? 0); i += MARINA_BOAT_STRIDE) {
    const [x, y, h, yaw, length, beam, type, seed] = values.subarray(i, i + MARINA_BOAT_STRIDE);
    boats.push({ x, y, h, yaw, length, beam, type, seed, de: -Math.sin(yaw), dn: Math.cos(yaw) });
  }
  return boats;
}

function corners(boat, halfLength = boat.length / 2, halfBeam = boat.beam / 2, along = 0) {
  const { x, y, de, dn } = boat;
  return [[-1,-1],[-1,1],[1,1],[1,-1]].map(([u, v]) =>
    [x + de * (along + halfLength * u) - dn * halfBeam * v,
      y + dn * (along + halfLength * u) + de * halfBeam * v]);
}

function intersects(a, b) {
  const axes = polygon => polygon.slice(0, 2).map(([x, y], i) => [y - polygon[i + 1][1], polygon[i + 1][0] - x]);
  return [...axes(a), ...axes(b)].every(([nx, ny]) => {
    const project = polygon => polygon.map(([x, y]) => x * nx + y * ny);
    const pa = project(a), pb = project(b);
    return Math.min(...pa) <= Math.max(...pb) && Math.min(...pb) <= Math.max(...pa);
  });
}

function checkAisles(boats) {
  const polygons = boats.map(boat => corners(boat));
  for (const [i, boat] of boats.entries()) {
    const aisle = corners(boat, 7.5, .65, boat.length / 2 + 7.5 + .24);
    for (let j = 0; j < boats.length; j++) {
      if (i !== j) assert.ok(!intersects(polygons[i], polygons[j]) && !intersects(aisle, polygons[j]));
    }
  }
}

test('pontoons get seeded perpendicular rows on both sides, with an empty fairway at every bow', () => {
  const tile = fixture(), summary = [];
  const packed = planMarinaBoats(tile, undefined, undefined, summary), boats = records(packed);
  assert.deepEqual(planMarinaBoats(tile), packed);
  assert.equal(summary[0].occupied, boats.length);
  assert.ok(summary[0].occupied / summary[0].eligible >= .7 && summary[0].occupied / summary[0].eligible <= .9);
  assert.equal(summary[0].eligible, 2 * Math.floor(250 / 4.25));
  const above = boats.filter(boat => boat.y > 230), below = boats.filter(boat => boat.y < 230);
  assert.ok(above.length > 35 && below.length > 35);
  assert.ok(boats.every(boat => Math.abs(boat.de) < .000001 && Math.abs(boat.y - 230) - boat.length / 2 > .9));
  assert.ok(above.every(boat => boat.dn > .999) && below.every(boat => boat.dn < -.999));
  checkAisles(boats);
});

test('the 15 m aisle, basin holes, a dry bank, pier decks and buildings veto unsafe berths', () => {
  const tile = fixture();
  tile.areas[0].rings.push(Float32Array.of(150, 231.1, 150, 251, 225, 251, 225, 231.1));
  tile.areas.push({ id: 8, cls: AREA.PIER, z: .5, rings: [ring(250, 233, 262, 255)] });
  tile.buildings.push({ ring: ring(275, 232, 300, 240), holes: [] });
  // Another bank only 12 m away even before allowing for a hull.
  tile.areas.push({ id: 9, cls: AREA.FOOTWAY_AREA, z: .5, rings: [ring(95, 250 - 8, 145, 275)] });
  for (let y = 57; y <= 67; y++) tile.landcover.cls.fill(LC.BUILTUP, y * 128 + 80, y * 128 + 86);
  const fishing = Float32Array.of(356, 224, 0, 0, 1, 2, 1, 0);
  const boats = records(planMarinaBoats(tile, undefined, fishing));
  const above = boats.filter(boat => boat.y > 230).map(boat => boat.x);
  assert.ok(above.length > 4);
  assert.ok(above.every(x => x > 145 && (x < 150 || x > 225) && (x < 250 || x > 262) &&
    (x < 275 || x > 300) && (x < 320 || x > 344)));
  assert.ok(boats.filter(boat => boat.y < 230).every(boat => Math.abs(boat.x - 356) > 2));
  const narrow = fixture();
  narrow.areas[0] = basin(40, 30, 222, 470, 241);
  assert.equal(planMarinaBoats(narrow), undefined);
  const dry = fixture();
  assert.equal(planMarinaBoats(dry, () => 1.1), undefined);
  const noMarina = fixture();
  noMarina.areas[0].cls = AREA.WATER;
  assert.equal(planMarinaBoats(noMarina), undefined);
});

test('pier polygons seed their actual outer edge and the tile seam keeps the full hull inside', () => {
  const tile = fixture();
  tile.roads.length = 0;
  tile.areas[0] = basin(40, 0, 55, 490, 450);
  tile.areas.push({ id: 23, cls: AREA.PIER, z: 1, rings: [ring(0, 236, 145, 242)] });
  const boats = records(planMarinaBoats(tile));
  assert.ok(boats.length > 30);
  for (const boat of boats) {
    const shell = corners(boat);
    assert.ok(shell.every(([x, y]) => x > 0 && x < 512 && (y < 236 || y > 242)));
  }
  checkAisles(boats);
});

test('the worker transfers marina records and the fleet follows Ocean, distance LOD and tile ownership', async () => {
  const tile = fixture(), { zone, level, x, y } = tile, key = [zone, level, x, y].join('/');
  const payload = await buildTilePayload({ zone, level, x, y, key, extension: true }, tile, { plugins: { life: build } });
  const { life } = payload.plugins;
  assert.ok(life.marinaBoats.length && transferables(payload).includes(life.marinaBoats.buffer));
  assert.equal(life.fishingBoats, undefined);
  assert.equal(build({ ...tile, level: 1 }).data, undefined);
  const fleet = new MarinaFleet(), seen = [];
  const player = { zone, e: tile.originX + 200, n: tile.originY + 205, h: 2 };
  const models = { putMarinaBoat: (type, far, at, yaw, scale, width, seed, pitch, roll) =>
    seen.push({ type, far, h: at.h, pitch, roll }) };
  const ocean = { sampleSurface: () => .58 }, visible = () => true;
  fleet.add(key, life);
  fleet.submit(models, player, 'high', ocean, visible, 2, .5);
  assert.ok(seen.length && seen.every(p => Math.abs(p.h - .58) <= .036 && Math.abs(p.roll) <= .012));
  const near = seen.slice();
  seen.length = 0;
  fleet.submit(models, player, 'high', ocean, visible, 4, .5);
  assert.notDeepEqual(seen, near);
  seen.length = 0;
  fleet.submit(models, { ...player, h: 900 }, 'high', ocean, visible, 4, .5);
  assert.ok(seen.length && seen.every(p => p.far && p.type !== 2));
  seen.length = 0;
  fleet.submit(models, { ...player, h: 1600 }, 'ultra', ocean, visible, 4, .5);
  assert.equal(seen.length, 0);
  fleet.add(key, {});
  assert.equal(fleet.tiles.size, 0);
});

test('marina batches share Life transport shading, preserve mast height and reduce far geometry', () => {
  const scene = new Group();
  const models = new LifeModels({ THREE, scene, uniforms: {}, origin: { local: (e, n, h) => [e, h, -n] } });
  models.begin();
  for (const [type, dim] of MARINA_BOAT_DIMENSIONS.entries()) {
    for (const far of [false, true]) {
      models.putMarinaBoat(type, far, { e: 40, n: 60, h: .15 }, 1.5, 1, 1, 6574, 0, 0);
    }
    const near = models.batch(dim.model), far = models.batch(dim.model + '@far');
    assert.ok(near.triangles <= 240 && far.triangles <= 48 && far.triangles < near.triangles / 2);
    for (const batch of [near, far]) {
      assert.equal(batch.mesh.material, models.roadMaterial);
      assert.ok(!batch.mesh.castShadow);
      if (type !== 0) continue;
      const positions = batch.mesh.geometry.attributes.position.array;
      const top = Math.max(...positions.filter((_, i) => i % 3 === 1));
      assert.ok(top * dim.min / dim.length >= 10 && top * dim.max / dim.length <= 18);
    }
  }
  models.end();
  assert.equal(models.stats().instances, 6);
  models.dispose();
});

const v10 = new URL('../../data/tiles-v10/', import.meta.url);
// Conservative floors from ~1.1 km, ~1.7 km and ~0.49 km of mapped
// pontoon spine, allowing one occupied berth per 10 m of single-sided spine.
const controls = [
  ['Cascais', 0, [-219, -218], [-211, -210], 155209387, 110],
  ['Vilamoura', 0, [1, 2], [-563, -562], 450048113, 170],
  ['Horta', 3, [-107], [-26, -25], 605374997, 49],
];

const reservoir = new URL('0/0/-8/435.bin.gz', v10);
test('the Caniçada reservoir marina floats at the baked water datum without Atlantic tide', {
  skip: !existsSync(reservoir) && 'v10 Caniçada fixture is absent',
}, () => {
  const tile = decodeTile(gunzipSync(readFileSync(reservoir)));
  const { data } = build(tile), boats = records(data.marinaBoats);
  assert.ok(boats.length > 10);
  assert.ok(boats.every(boat => Math.abs(boat.h - 150.53) < .001));
  checkAisles(boats);
  const fleet = new MarinaFleet(), seen = [];
  fleet.add('0/0/-8/435', data);
  const player = { zone: tile.zone, e: tile.originX + 80, n: tile.originY + 420, h: 160 };
  fleet.submit({ putMarinaBoat: (_, __, { h }) => seen.push(h) }, player, 'high',
    { sampleSurface: () => assert.fail('an inland marina must not sample Atlantic tide') }, () => true, 3, 1 / 60);
  assert.equal(seen.length, boats.length);
  assert.ok(seen.every(h => Math.abs(h - 150.53) <= .036));
});

for (const [name, zone, xs, ys, id, floor] of controls) {
  const paths = xs.flatMap(x => ys.map(y => new URL(`${zone}/0/${x}/${y}.bin.gz`, v10)));
  test(`${name} v10 fills mapped berths while preserving the original fishing placements`, {
    skip: !paths.every(existsSync) && 'v10 marina fixtures are absent',
  }, () => {
    let eligible = 0, occupied = 0;
    const types = new Set();
    for (const path of paths) {
      const tile = decodeTile(gunzipSync(readFileSync(path))), summary = [];
      const original = planFishingBoats(tile), { data } = build(tile);
      assert.deepEqual(data.fishingBoats, original);
      assert.deepEqual(data.marinaBoats, planMarinaBoats(tile, undefined, original, summary));
      for (const group of summary) if (group.id === id) {
        eligible += group.eligible;
        occupied += group.occupied;
      }
      const boats = records(data.marinaBoats);
      for (const boat of boats) {
        types.add(boat.type);
        assert.ok(corners(boat).every(([x, y]) => x > 0 && x < 512 && y > 0 && y < 512));
      }
      checkAisles(boats);
    }
    assert.ok(occupied > floor, `${occupied} occupied berths; expected more than ${floor}`);
    assert.ok(occupied / eligible >= .7 && occupied / eligible <= .9);
    assert.equal(types.size, 3);
  });
}
