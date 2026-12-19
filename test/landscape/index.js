import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, RF, ROAD, STYLE, ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile, emptyTile, encodeTile } from '../../shared/tilecodec.js';
import { BIOME, COVER, biomeAt, coverFor, seasonState } from '../../client/landscape/biomes.js';
import { MODEL, ROW, SALT_POND, STRIDE, TILE_INSTANCE_LIMIT, build, styleRuralBuildings } from '../../client/landscape/build.js';
import { contains, describeField, TERRACE_RISE, visitContours } from '../../client/landscape/fields.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { makePreviewTile, PRESETS, rectangle } from '../../client/landscape/preview-fixture.js';
import './render.js';

function entries(data, model) {
  const values = data.groups.find(group => group.model === model)?.values ?? [];
  return Array.from({ length: values.length / STRIDE }, (_, i) => Array.from(values.slice(i * STRIDE, (i + 1) * STRIDE)));
}

test('geographic samples use the intended biome and island restrictions', () => {
  for (const [name, { lon, lat }] of Object.entries(PRESETS)) {
    const zone = zoneForLonLat(lon, lat);
    const region = biomeAt(zone, ...project(zone, lon, lat));
    assert.equal(region.biome, BIOME[name], name);
  }
  const pico = biomeAt(ZONE.AZORES_C, ...project(ZONE.AZORES_C, -28.49, 38.50));
  const terceira = biomeAt(ZONE.AZORES_C, ...project(ZONE.AZORES_C, -27.13, 38.71));
  assert.equal(coverFor(LC.VINEYARD, pico, 70, 0.1, 0), COVER.CURRAL);
  assert.equal(coverFor(LC.VINEYARD, pico, 900, 0.1, 0), COVER.VINE);
  assert.equal(coverFor(LC.VINEYARD, terceira, 70, 0.1, 0), COVER.VINE);
  assert.equal(coverFor(LC.ORCHARD, { biome: BIOME.ALGARVE }, 70, 0, 0, 'laranjeiras citrus'), COVER.ORANGE);
  assert.equal(coverFor(LC.OLIVE_GROVE, { biome: BIOME.ALENTEJO, alqueva: true }, 70, 0, 0, 'olival em sebe'),
    COVER.OLIVE_HEDGE);
  assert.equal(coverFor(LC.FARMLAND, { biome: BIOME.RIBATEJO }, 8, 0, 0, 'arroz'), COVER.RICE);
});

test('season wraps and moves grass, deciduous leaves, bloom and harvest independently', () => {
  assert.deepEqual(seasonState(-0.02), seasonState(0.98));
  assert.deepEqual(seasonState(NaN), seasonState(0));
  assert.ok(seasonState(0.16).almond > 0.99);
  assert.ok(seasonState(0.59).hydrangea > 0.99);
  assert.ok(seasonState(0.67).dry > 0.99);
  assert.ok(seasonState(0.67).harvest > 0.99);
  assert.equal(seasonState(0).leaves, 0);
  assert.equal(seasonState(0.5).leaves, 1);
  assert.ok(seasonState(0.84).autumn > 0.94);
  assert.equal(seasonState(0.45).riceFlood, 1);
  assert.equal(seasonState(0.85).riceFlood, 0);
  assert.equal(seasonState(0.29).orangeBlossom, 1);
  assert.equal(seasonState(0.59).orangeBlossom, 0);
});

test('forest and field signatures depend on cover, altitude, slope and location', () => {
  const region = (zone, lon, lat) => biomeAt(zone, ...project(zone, lon, lat));
  const mondego = region(0, -8.67, 40.18);
  assert.ok(mondego.mondego);
  assert.ok(Array.from({ length: 10 }, (_, id) => coverFor(LC.FARMLAND, mondego, 5, 0.01, id)).includes(COVER.RICE));
  assert.equal(coverFor(LC.FARMLAND, mondego, 5, 0.2, 0, 'arroz'), COVER.WHEAT);
  assert.equal(coverFor(LC.VINEYARD, { biome: BIOME.BEIRAS, style: STYLE.BEIRA_SCHIST },
    330, 0.3, 0), COVER.SCHIST_TERRACE);
  const madeira = region(1, -17.11, 32.70);
  assert.equal(coverFor(LC.ORCHARD, madeira, 190, 0.25, 0), COVER.BANANA_POIO);
  assert.equal(coverFor(LC.ORCHARD, madeira, 290, 0.05, 0), COVER.BANANA);
  assert.equal(coverFor(LC.ORCHARD, madeira, 310, 0.25, 0), COVER.POIO);
  assert.equal(coverFor(LC.FOREST_BROADLEAF, madeira, 550, 0.25, 0), COVER.LAUREL);
  assert.equal(coverFor(LC.FOREST_CONIFER, region(3, -28.71, 38.58), 450, 0.12, 0), COVER.CRYPTOMERIA);
  assert.equal(coverFor(LC.FOREST_CONIFER, region(3, -27.13, 38.71), 450, 0.12, 0), COVER.PINE);
});

test('montado avoids collocated stems and keeps cork and holm in their stands', () => {
  const tile = makePreviewTile('ALENTEJO');
  tile.areas = [];
  tile.landcover.cls.fill(LC.CORK_OAK);
  tile.landcover.cls.fill(LC.FOREST_BROADLEAF, tile.landcover.cls.length / 2);
  const trees = entries(build(tile).data, MODEL.OAK);
  assert.ok(trees.length > 200 && trees.length < 540);
  for (const [i, tree] of trees.entries()) {
    const [x, , z, , , , , kind] = tree;
    assert.ok(z > -256 ? kind === 1 || kind === 2 : kind === 0);
    for (let j = 0; j < i; j++) assert.ok(Math.hypot(x - trees[j][0], z - trees[j][2]) >= 6.49);
  }
});

test('salt mounds follow rotated dyke intersections and avoid holes and water', () => {
  const tile = emptyTile(0, 0, -90, 214);
  tile.landcover.cls.fill(LC.WETLAND);
  const ring = rectangle(252, 253, 360, 232, 24), hole = rectangle(251, 254, 94, 85);
  tile.areas.push({ id: 9219, cls: AREA.SALT_PAN, rings: [ring, hole] });
  tile.landcover.cls.fill(LC.WATER, 0, 64 * 128);
  const mounds = entries(build(tile).data, MODEL.SALT_MOUND);
  assert.ok(mounds.length > 10);
  const { angleByte, phaseByte } = describeField([ring, hole], tile.size, 9219, 0);
  const angle = angleByte * Math.PI / 255, c = Math.cos(angle), s = Math.sin(angle);
  for (const [x, , z] of mounds) {
    assert.ok(-z >= 256 && contains([ring, hole], x, -z));
    const e = tile.originX + x, n = tile.originY - z;
    const across = (-e * s + n * c) / SALT_POND.width - phaseByte / 255;
    const along = (e * c + n * s) / SALT_POND.length;
    assert.ok(Math.abs(across - Math.round(across)) < 0.00001);
    assert.ok(Math.abs(along - Math.round(along)) < 0.00001);
  }
});

test('mapped levadas retain their grades and Pico vineyard scatter leaves the landmark parcel clear', () => {
  const madeira = makePreviewTile('MADEIRA');
  madeira.roads = [0, RF.TUNNEL, 0].map((flags, i) => ({
    cls: ROAD.STREAM, flags, name: i === 2 ? 'Ribeira' : 'Levada do Norte', width: 0.9,
    pts: Float32Array.of(48, 100 + i * 10, 78, 100 + i * 10),
    z: Float32Array.of(100, 100.6),
  }));
  madeira.roads.push({ cls: ROAD.FOOTWAY, width: 1.4, pts: Float32Array.of(48, 101, 78, 101) });
  const channels = entries(build(madeira).data, MODEL.LEVADA);
  assert.equal(channels.length, 1);
  assert.ok(Math.abs(channels[0][9] - 0.02) < 0.00001);

  const pico = makePreviewTile('AZORES');
  pico.landcover.cls.fill(LC.VINEYARD);
  pico.areas = [{ id: 180637141, cls: AREA.VINEYARD, rings: [rectangle(180, 180, 200, 200)] }];
  pico.roads = [150, 360].map(y => ({ cls: ROAD.WALL, pts: Float32Array.of(110, y, 150, y) }));
  const result = build(pico).data;
  assert.equal(entries(result, MODEL.VINE).length, 0);
  assert.deepEqual(entries(result, MODEL.WALL).map(([, , z]) => z), [-360]);
});

test('field placement follows its quantised primary edge and respects a hole', () => {
  const tile = emptyTile(0, 0, -450, -500);
  const field = rectangle(255, 230, 160, 76, 29);
  const hole = rectangle(240, 216, 32, 29, 10);
  tile.landcover.cls.fill(LC.GRASS);
  tile.areas = [{ id: -9825, cls: AREA.ORCHARD, name: 'Pera Rocha', rings: [field, hole] }];
  const { data } = build(tile, { biome: 'RIBATEJO' });
  const [originX, originY] = [tile.originX, tile.originY];
  const planted = entries(data, MODEL.ORCHARD);
  const { angleByte, phaseByte } = describeField([field, hole], tile.size, -9825, 0);
  assert.ok(planted.length > 200);
  assert.ok(Math.abs(angleByte * 180 / 255 - 29) < 0.5);
  for (const [x, h, z, direction, , , , kind] of planted) {
    assert.equal(h, 0);
    assert.equal(kind, COVER.PEAR);
    assert.ok(contains([field], x, -z) && !contains([hole], x, -z));
    const across = -(originX + x) * Math.sin(direction) + (originY - z) * Math.cos(direction);
    const row = across / ROW[kind][1] - phaseByte / 255;
    assert.ok(Math.abs(row - Math.round(row)) < 0.004);
  }
});

test('equally oriented, clipped negative-coordinate tiles keep the same row phase', () => {
  const tiles = [-2, -1].map(x => emptyTile(0, 0, x, -1));
  const angle = 13;
  for (const [i, tile] of tiles.entries()) {
    tile.landcover.cls.fill(LC.GRASS);
    const shell = i === 0 ? [420, 160, 512, 181.24, 512, 223, 420, 201.76] :
      [0, 181.24, 104, 205.25, 104, 247.01, 0, 223];
    tile.areas.push({ id: 8, cls: AREA.ORCHARD, rings: [Float32Array.from(shell)], name: 'Pear' });
    const data = build(tile).data;
    const rows = entries(data, MODEL.ORCHARD);
    assert.ok(rows.length > 100);
    assert.ok(Math.abs(rows[0][3] * 180 / Math.PI - angle) < 0.5);
    const spacing = ROW[COVER.PEAR][1];
    for (const [x, , z, dir] of rows) {
      const worldPhase = (-(tile.originX + x) * Math.sin(dir) + (tile.originY - z) * Math.cos(dir)) / spacing;
      const expected = describeField(tile.areas[0].rings, tile.size, 8, 0).phaseByte / 255;
      assert.ok(Math.abs(worldPhase - expected - Math.round(worldPhase - expected)) < 0.001);
    }
  }
});

test('baked parcel bearings take precedence on differently shaped fragments at a negative seam', () => {
  const bearing = 0;
  const west = emptyTile(0, 0, -2, -1), east = emptyTile(0, 0, -1, -1);
  for (const [tile, shell] of [[west, [380, 100, 512, 120, 512, 184, 380, 160]],
    [east, [0, 120, 84, 155, 44, 217, 0, 184]]]) {
    tile.landcover.cls.fill(LC.GRASS);
    tile.areas = [{ id: -9825, cls: AREA.ORCHARD, name: 'Pera Rocha', z: 0, angleByte: bearing,
      rings: [Float32Array.from(shell)] }];
  }
  const fallbackBearings = [west, east].map(tile => describeField(tile.areas[0].rings, tile.size, -9825, 0).angleByte);
  assert.notEqual(fallbackBearings[0], fallbackBearings[1]);
  const phase = describeField(west.areas[0].rings, west.size, -9825, 0).phaseByte;
  for (const tile of [west, east]) {
    const { data } = build(decodeTile(encodeTile(tile)), { biome: 'RIBATEJO' });
    const rows = entries(data, MODEL.ORCHARD);
    assert.ok(rows.length > 30);
    for (const [x, , z, yaw] of rows) {
      const cell = Math.floor(-z / 4) * data.side + Math.floor(x / 4);
      assert.equal(yaw, 0);
      assert.equal(data.mask[cell * 4 + 2], bearing);
      assert.equal(data.mask[cell * 4 + 3], phase);
      const row = (tile.originY - z) / ROW[COVER.PEAR][1] - phase / 255;
      assert.ok(Math.abs(row - Math.round(row)) < 0.00001);
    }
  }
});

test('a masked wall still reserves its mapped field border', () => {
  const tile = emptyTile(0, 0, -5, -2);
  tile.landcover.cls.fill(LC.GRASS);
  tile.areas = [{ id: 8, cls: AREA.GRASS, rings: [Float32Array.of(40, 40, 70, 40, 70, 70, 40, 70)] }];
  tile.roads = [{ id: 157691212, cls: ROAD.WALL,
    pts: Float32Array.of(40, 40, 46, 40, 52, 40, 58, 40, 64, 40, 70, 40) }];
  const { data } = build(tile, { biome: 'ALENTEJO' });
  const catalogue = modelData(), observer = { zone: 0, e: tile.originX + 55, n: tile.originY + 45, h: 1 };
  const unmasked = planScatter([data], observer, 'high', catalogue);
  let samples = 0;
  const masked = planScatter([data], observer, 'high', catalogue, { maskedLineIds(zone) {
    assert.equal(zone, 0);
    samples++;
    return new Set([157691212]);
  } });
  assert.equal(samples, 1);
  assert.equal(unmasked.count - masked.count, 5);
  assert.ok(masked.groups[MODEL.WALL].length > 0);
  assert.ok(masked.groups[MODEL.WALL].every(item => item.n !== tile.originY + 40));
});

test('contours follow the triangulated terrain plane and meet at an adjacent tile edge', () => {
  function side(x) {
    const tile = emptyTile(0, 0, x, -2);
    tile.terrain.heights = Float32Array.from({ length: 129 ** 2 }, (_, i) => 0.23 * (i % 129 * 4 + tile.originX)
      + 0.26 * (Math.floor(i / 129) * 4 + tile.originY));
    const edge = [];
    visitContours(tile, () => true, (x, y, u, v, h) => {
      assert.equal(Math.abs(h % TERRACE_RISE), 0);
      assert.ok(Math.abs(0.23 * (x + tile.originX) + 0.26 * (y + tile.originY) - h) < 0.00004);
      assert.ok(Math.abs(0.23 * (u + tile.originX) + 0.26 * (v + tile.originY) - h) < 0.00004);
      for (const [e, n] of [[x, y], [u, v]]) {
        if (e + tile.originX === -512 && n > 0 && n < 512) edge.push([h, n]);
      }
    });
    return edge.sort((a, b) => a[0] - b[0]);
  }
  const west = side(-2), east = side(-1);
  assert.ok(west.length > 25);
  assert.deepEqual(west, east);
});

test('all preview biomes use the real worker path and remain deterministic', () => {
  const expected = {
    DOURO: [MODEL.TERRACE, MODEL.VINE], MINHO: [MODEL.GRANARY, MODEL.TRELLIS, MODEL.ENFORCADO, MODEL.PINE, MODEL.EUCALYPTUS],
    TRAS_OS_MONTES: [MODEL.ORCHARD, MODEL.SCRUB], BEIRAS: [MODEL.WALL, MODEL.GRANITE_BOULDER, MODEL.PINE, MODEL.EUCALYPTUS],
    RIBATEJO: [MODEL.GREENHOUSE, MODEL.CROP], ALENTEJO: [MODEL.OAK, MODEL.OLIVE_HEDGE],
    ALGARVE: [MODEL.WALL, MODEL.SALT_MOUND, MODEL.ORCHARD], COAST: [MODEL.GRASS, MODEL.PINE, MODEL.EUCALYPTUS],
    MADEIRA: [MODEL.LEVADA, MODEL.BANANA, MODEL.POIO, MODEL.TALL_TREE],
    AZORES: [MODEL.WALL, MODEL.SCRUB, MODEL.CRYPTOMERIA],
  };
  for (const [name, models] of Object.entries(expected)) {
    const tile = makePreviewTile(name), result = build(tile, { biome: name });
    assert.deepEqual(result, build(tile, { biome: name }));
    assert.deepEqual(structuredClone(result), result);
    for (const model of models) assert.ok(entries(result.data, model).length, `${name}/${model}`);
    const total = result.data.groups.reduce((sum, group) => sum + group.values.length / STRIDE, 0);
    assert.ok(total <= TILE_INSTANCE_LIMIT);
    for (const group of result.data.groups) {
      assert.ok(group.values.every(Number.isFinite));
      for (const [x, , z] of entries(result.data, group.model)) assert.ok(x >= 0 && x < 512 && z <= 0 && z > -512);
    }
    if (name === 'DOURO' || name === 'ALENTEJO') {
      const edited = styleRuralBuildings(tile, BIOME[name]);
      assert.notEqual(edited.buildings[0].facadeColor, -1);
      assert.equal(tile.buildings[0].facadeColor, -1);
      assert.equal(edited.buildings[0].ring, tile.buildings[0].ring);
    }
  }
});

test('ocean, coarse levels, invalid geometry and urban surfaces stay within contract', () => {
  assert.deepEqual(build(null), {});
  const sea = emptyTile(0, 1, -8, -9);
  assert.deepEqual(build(sea), {});
  sea.landcover.cls.fill(LC.VINEYARD);
  assert.equal(build(sea).data.mask.byteLength, 64 ** 2 * 4);
  assert.equal(build(sea).data.groups.length, 0);
  const urban = emptyTile(0, 0, -9, -9);
  urban.landcover.cls.fill(LC.PLAZA);
  urban.areas = [{ id: 1, cls: AREA.VINEYARD, rings: [rectangle(250, 250, 470, 450)] }];
  assert.deepEqual(build(urban).data.mask, new Uint8Array());
  assert.equal(build(urban).data.groups.length, 0);
  urban.landcover.cls.fill(LC.DEFAULT);
  urban.areas.push({ id: 2, cls: AREA.ORCHARD, rings: [Float32Array.of(0, 0, NaN, 0, 2, 1)] });
  urban.roads.push({ id: 1, cls: ROAD.WALL, pts: Float32Array.of(34, 30, 34, 30, NaN, 2) });
  urban.terrain.heights[257] = NaN;
  const { data } = build(urban);
  assert.ok(data.groups.length);
  for (const group of data.groups) assert.ok(group.values.every(Number.isFinite));
});

test('aggregate scatter budget is based on actual model triangles and distance', t => {
  const catalogue = modelData();
  for (const [id, model] of catalogue.entries()) {
    const limit = id === MODEL.TOR_COURSES_NEAR ? 310 :
      id === MODEL.TOR_NEAR || id === MODEL.TOR_SPLIT_NEAR ? 304 : id === MODEL.CHESTNUT_NEAR ? 264 : 250;
    assert.ok(model.tris > 0 && model.tris <= limit);
    assert.equal(model.positions.length, model.parts.length * 3);
    assert.ok(model.positions.every(Number.isFinite));
  }
  const tiles = [];
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    tiles.push(build(makePreviewTile('MINHO', x, y), { biome: 'MINHO' }).data);
  }
  const center = tiles[4];
  const view = { zone: center.zone, e: center.originX + 252, n: center.originY + 254, h: 237 };
  const results = Object.keys(QUALITY).map(name => {
    const plan = planScatter(tiles, view, name, catalogue);
    assert.equal(plan.triangles, plan.groups.reduce((sum, group, i) => sum + group.length * catalogue[i].tris, 0));
    assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY[name].budget);
    return plan;
  });
  for (let i = 1; i < results.length; i++) assert.ok(results[i].triangles >= results[i - 1].triangles);
  const far = planScatter(tiles, { ...view, h: 2000 }, 'high', catalogue);
  assert.equal(far.count, 0);
  assert.equal(planScatter(tiles, { ...view, zone: ZONE.MADEIRA }, 'high', catalogue).count, 0);
  assert.ok(results[2].triangles > 50000);
  t.diagnostic(`Nine-tile ring, high: ${results[2].draws} draws, ${results[2].count} instances, ${results[2].triangles} triangles`);
});

const [x, y] = tileOf(0, ...project(0, -9.191, 38.732));
const lisbon = `data/tiles-lisbon-flat/0/0/${x}/${y}.bin.gz`;
test('local flat Lisbon binary tile works through the shared codec', {
  skip: !existsSync(lisbon) && 'Optional local Lisbon bake is unavailable',
}, t => {
  const tile = decodeTile(gunzipSync(readFileSync(lisbon)));
  const { data } = build(tile);
  assert.ok(data?.mask.byteLength);
  assert.equal(data.originX, tile.originX);
  t.diagnostic(`Lisbon (${x},${y}): ${tile.buildings.length} buildings, ${tile.areas.length} areas, ${data.groups.length} scatter batches`);
});
