import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { ARCH, AREA, LC, MAT, PT, RF, ROAD, SURF } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { BIOME, COVER, biomeAt, coverFor, seasonState } from '../../client/landscape/biomes.js';
import { build, MODEL, PADDY, STRIDE, styleRuralBuildings, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { duneMatProbability } from '../../client/landscape/dunes.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { rectangle } from '../../client/landscape/preview-fixture.js';

const row = (data, model) => data.groups.find(g => g.model === model)?.values ?? [];
const count = (data, model) => row(data, model).length / STRIDE;
const region = (lon, lat) => biomeAt(0, ...project(0, lon, lat));
const building = (id, x, y, w = 12, d = 10) => ({
  id, ring: rectangle(x, y, w, d), archetype: ARCH.RURAL_HOUSE,
  flags: 0, name: '', facadeColor: -1, material: MAT.AUTO,
});
const line = (pts, options = {}) => ({ id: 1, cls: ROAD.FOOTWAY, surface: SURF.SAND,
  flags: 0, layer: 0, width: 1.8, pts: Float32Array.from(pts), ...options });

function fixture(lon, lat, cover, h) {
  const tile = emptyTile(0, 0, ...tileOf(0, ...project(0, lon, lat)));
  tile.landcover.cls.fill(cover);
  tile.terrain.heights.fill(h);
  return tile;
}

function loadTile(x, y) {
  const file = new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`, import.meta.url);
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : null;
}

test('Sado and Sorraia inference requires arable cover, low ground and a gentle grade', () => {
  const sado = region(-8.80, 38.41), sorraia = region(-8.536, 38.946);
  assert.equal(sado.paddyDistrict, 1);
  assert.equal(sorraia.paddyDistrict, 2);
  assert.equal(coverFor(LC.FARMLAND, sado, 2, 0.02, 0), COVER.RICE);
  assert.equal(coverFor(LC.FARMLAND, sorraia, 17, 0.02, 0), COVER.RICE);
  assert.equal(coverFor(LC.FARMLAND, sado, 18, 0.02, 0), COVER.WHEAT);
  assert.equal(coverFor(LC.FARMLAND, sado, 2, 0.15, 0), COVER.WHEAT);
  assert.equal(coverFor(LC.FARMLAND, sado, 2, 0.02, 0, 'trigo'), COVER.WHEAT);
  assert.equal(coverFor(LC.WATER, sado, 2, 0.02, 0), COVER.NONE);
  assert.equal(coverFor(LC.FARMLAND, region(-8.72, 37.75), 2, 0.02, 0), COVER.WHEAT);
  assert.equal(seasonState(0.36).riceCanopy, 0);
  assert.ok(seasonState(0.36).riceFlood > 0.93);
  assert.equal(seasonState(0.55).riceCanopy, 1);
  assert.equal(seasonState(0.85).riceFlood + seasonState(0.85).riceCanopy, 0);
  const tile = fixture(-8.80, 38.41, LC.FARMLAND, 2);
  const data = build(tile).data, values = row(data, MODEL.CROP);
  let rice = 0;
  for (let i = 0; i < values.length; i += STRIDE) {
    if (values[i + 7] !== COVER.RICE) continue;
    rice++;
    const e = tile.originX + values[i], n = tile.originY - values[i + 2], yaw = values[i + 3];
    const x = e * Math.cos(yaw) + n * Math.sin(yaw), y = -e * Math.sin(yaw) + n * Math.cos(yaw);
    assert.ok(Math.abs(x - PADDY.length * Math.round(x / PADDY.length)) > PADDY.endBank);
    assert.ok(Math.abs(y - PADDY.width * Math.round(y / PADDY.width)) > PADDY.sideBank);
  }
  assert.ok(rice > 1000 && rice <= TILE_INSTANCE_LIMIT);
});

test('Comporta v10 shows rice on at least 40% of agricultural cells', t => {
  const [tx, ty] = tileOf(0, ...project(0, -8.780, 38.380));
  if (!loadTile(tx, ty)) return t.skip('Comporta v10 tiles unavailable');
  let crops = 0, rice = 0;
  for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
    const tile = loadTile(x, y);
    if (!tile) continue;
    const { mask } = build(tile).data;
    for (let i = 0; i < mask.length; i += 4) {
      if (mask[i] !== LC.FARMLAND) continue;
      crops++;
      rice += Number(mask[i + 1] === COVER.RICE);
    }
  }
  t.diagnostic(`${rice} rice / ${crops} farmland cells (${(rice * 100 / crops).toFixed(2)}%)`);
  assert.ok(crops > 0 && rice / crops >= 0.4);
});

test('a Barroso eira seats two to six granite granaries, with village and clearance gates', () => {
  const tile = fixture(-7.948, 41.840, LC.GRASS, 1100);
  tile.areas = [{ id: 44, cls: AREA.GRASS, rings: [rectangle(250, 245, 100, 92)], name: 'Eira' }];
  for (const [i, x] of [215, 232, 247, 264].entries()) tile.buildings.push(building(i, x, 178));
  const first = build(tile).data;
  assert.equal(count(first, MODEL.EIRA), 1);
  assert.ok(count(first, MODEL.GRANARY) >= 2 && count(first, MODEL.GRANARY) <= 6);
  for (let i = 0; i < row(first, MODEL.GRANARY).length; i += STRIDE) {
    const values = row(first, MODEL.GRANARY);
    assert.ok(Math.hypot(values[i] - row(first, MODEL.EIRA)[0], values[i + 2] - row(first, MODEL.EIRA)[2]) < 8);
    assert.ok(values[i + 1] < 1100 && values[i + 5] > 2.7 && values[i + 5] < 3.4);
  }
  assert.deepEqual(first, build(tile).data);
  tile.buildings = [];
  assert.equal(count(build(tile).data, MODEL.GRANARY), 0);
  const granary = modelData()[MODEL.GRANARY];
  const heights = granary.positions.filter((_, i) => i % 3 === 1);
  assert.ok(heights.includes(Math.fround(0.227)) && heights.includes(Math.fround(0.304)));
  assert.ok(Math.max(...heights) > 1, 'a cross projects above the gable');
});

test('Douro estate finishes keep explicit materials and row pairs follow the mapped access', () => {
  const tile = fixture(-7.539, 41.188, LC.VINEYARD, 150);
  tile.areas = [{ id: 5, cls: AREA.VINEYARD,
    rings: [rectangle(250, 250, 260, 210), rectangle(190, 262, 28, 22)] }];
  tile.buildings = [building(1, 237, 259), building(2, 190, 262), building(3, 464, 340),
    { ...building(4, 323, 260), facadeColor: 0xababab },
    { ...building(5, 335, 260), material: MAT.SCHIST }, building(6, 233, 278, 3, 4)];
  tile.roads = [line([222, 243, 264, 243, 319, 243], { cls: ROAD.SERVICE, surface: SURF.DIRT, width: 3.6 })];
  tile.points = [{ kind: PT.TREE, x: 261, y: 247 }];
  const styled = styleRuralBuildings(tile, BIOME.DOURO).buildings;
  assert.equal(styled[0].facadeColor, 0xf0ebdc);
  assert.equal(styled[0].material, MAT.PLASTER);
  assert.deepEqual(styled.slice(1), tile.buildings.slice(1));
  const trees = row(build(tile).data, MODEL.CYPRESS);
  assert.ok(trees.length >= 4 * STRIDE && trees.length <= 24 * STRIDE);
  for (let i = 0; i < trees.length; i += 2 * STRIDE) {
    assert.equal(trees[i], trees[i + STRIDE]);
    assert.ok(Math.abs(trees[i + 2] + trees[i + 2 + STRIDE] + 486) < 0.001);
    assert.ok(Math.abs(-trees[i + 2] - 243) > tile.roads[0].width / 2);
  }
  tile.roads[0].flags = RF.BRIDGE;
  assert.equal(count(build(tile).data, MODEL.CYPRESS), 0);
});

test('dune boardwalk has shared graded ends and avoids tunnels, waters and non-coastal sand', () => {
  const seam = (offset, endpoints) => {
    const tile = emptyTile(0, 0, -100 + offset, 219);
    tile.landcover.cls.fill(LC.SAND);
    tile.landcover.cls.fill(LC.SEA, 0, 128);
    tile.terrain.heights.fill(5);
    tile.roads = [line(endpoints), line([45, 80, 73, 80], { id: 2, flags: RF.TUNNEL }),
      line([65, 110, 75, 110], { id: 3, surface: SURF.ASPHALT })];
    return { tile, data: build(tile).data };
  };
  const a = seam(0, [504, 72, 512, 72]);
  const b = seam(1, [0, 72, 8, 72, 15, 75]);
  const first = row(a.data, MODEL.BOARDWALK), next = row(b.data, MODEL.BOARDWALK);
  assert.equal(first.length / STRIDE, 3);
  assert.equal(next.length / STRIDE, 6);
  assert.ok(Math.abs(first[first.length - STRIDE] + first[first.length - 6] / 2 - 512) < 0.001);
  assert.ok(Math.abs(next[0] - next[4] / 2) < 0.001);
  assert.equal(first[first.length - 9], next[1]);
  // The intersection of the two outer deck edges is the same at the bend.
  const outgoing = 3 * STRIDE, incoming = 2 * STRIDE;
  assert.ok(Math.abs(next[incoming + 8] * next[incoming + 4] + next[outgoing + 7] * next[outgoing + 4]) < 1e-6);
  const land = fixture(-8.536, 38.946, LC.SAND, 5);
  land.roads = [line([20, 200, 46, 200])];
  assert.equal(count(build(land).data, MODEL.BOARDWALK), 0);
  const data = [a.data, b.data].map(data => ({ ...data, groups: data.groups.filter(g => g.model === MODEL.BOARDWALK) }));
  const catalogue = modelData();
  for (const [quality, { budget }] of Object.entries(QUALITY)) {
    const plan = planScatter(data, { zone: 0, e: b.tile.originX, n: b.tile.originY + 72, h: 6 }, quality, catalogue);
    assert.equal(plan.groups[MODEL.BOARDWALK].length, 9);
    assert.ok(plan.triangles <= budget && plan.draws === 1);
  }
  assert.ok(duneMatProbability((x, y) => 7 - (x ** 2 + y ** 2) / 140, 0, 0, 7, 0, 0, 0) > 0);
  assert.equal(duneMatProbability(() => 7, 0, 0, 7, 0, 0, 0), 0);
  const plant = catalogue[MODEL.ICE_PLANT];
  assert.ok(plant.parts.includes(1) && plant.parts.includes(2));
  assert.ok(plant.tris < 350 && catalogue[MODEL.BOARDWALK].tris < 50);
});
