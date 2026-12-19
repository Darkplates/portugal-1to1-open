import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithHistory } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, PLACE, PT, ROAD, RF, ZONE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { auditThree, describeProgram, materialAPIs } from '../../client/render/program-audit.mjs';
import { SETTLED_GUTTER, SETTLED_MASK_SIDE, settledSurface, settledSurfaceMask } from '../../client/ground/settled-surface.js';
import { rasterRings, urbanPavingCover } from '../../client/ground/urban-cover.js';
import { paintGroundTexture, rasterGroundColors } from '../../client/ground/texture.js';
import { createTerrainMaterial } from '../../client/ground/materials.js';
import { marineLandcover } from '../../client/ocean/build.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';

const side = SETTLED_MASK_SIDE;
const maskAt = (mask, x, y) => mask.slice(((side - 1 - y) * side + x) * 4, ((side - 1 - y) * side + x) * 4 + 4);
const isSettled = lc => lc === LC.RESIDENTIAL || lc === LC.BUILTUP;

function loadTile(x, y, edition = 'v8', zone = ZONE.MAINLAND) {
  const path = new URL(`../../data/tiles-${edition}/${zone}/0/${x}/${y}.bin.gz`, import.meta.url);
  try { return decodeTile(gunzipSync(readFileSync(path))); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

test('Glória material weights replace the bare pigment over at least 85% of settled ground', t => {
  const tile = loadTile(-86, -136);
  if (!tile) return t.skip('Glória v8 tile is unavailable');
  const mask = settledSurfaceMask(tile, tile.landcover, tile.size);
  const { cls, n } = tile.landcover;
  let settled = 0, shaded = 0, near = 0, open = 0;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const lc = cls[Math.floor((y + .5) * n / side) * n + Math.floor((x + .5) * n / side)];
    if (!isSettled(lc)) continue;
    settled++;
    const [enabled, hard] = maskAt(mask, x, y);
    if (enabled === 255) {
      shaded++;
      if (hard > 200) near++;
      if (hard < 125) open++;
    }
  }
  t.diagnostic(`Glória: ${shaded}/${settled} settled samples fully shaded, ${near} hard frontages, ${open} open lots`);
  assert.ok(settled > 100 && shaded / settled >= .85);
  assert.ok(near > 25 && open > 25);
});

const cores = [
  ['Boavista square', -83, 323, [[4, 31], [7, 31], [7, 37], [13, 28], [19, 28]]],
  ['Braga lots', -49, 408, [[41, 37], [47, 40], [50, 43], [23, 31], [26, 34], [29, 34]]],
  ['Nazaré near the Sítio square', -159, -13, [[35, 21], [41, 18], [44, 21], [44, 24], [47, 21], [53, 18]]],
];

for (const [name, tx, ty, samples] of cores) {
  test(`unmapped settled ground keeps the base pigment at ${name}`, t => {
    let bakes = 0;
    for (const edition of ['v5', 'v6', 'v7', 'v8']) {
      const tile = loadTile(tx, ty, edition);
      if (!tile) continue;
      const marine = marineLandcover(tile);
      const grid = urbanPavingCover(tile, marine) ?? marine;
      const mask = settledSurfaceMask(tile, grid, tile.size);
      const mapped = new Uint8Array(side ** 2);
      for (const { ring, holes } of tile.buildings) rasterRings([ring, ...holes], mapped, side, tile.size / side, 1);
      for (const area of tile.areas) rasterRings(area.rings, mapped, side, tile.size / side, 1);
      for (const [x, y] of samples) {
        const i = Math.floor((x + .5) * grid.n / side), j = Math.floor((y + .5) * grid.n / side);
        assert.ok(isSettled(grid.cls[j * grid.n + i]), `${edition} ${x}/${y} landcover`);
        assert.equal(mapped[y * side + x], 0, `${edition} ${x}/${y} mapped surface`);
        assert.deepEqual([...maskAt(mask, x, y)], [0, 0, 0, 255], `${edition} ${x}/${y} garden weights`);
      }
      bakes++;
    }
    if (!bakes) return t.skip('National tiles are unavailable');
    t.diagnostic(`${samples.length} open settled samples per bake, ${bakes} bakes`);
  });
}

function flatTile() {
  const cls = new Uint8Array(side ** 2).fill(LC.RESIDENTIAL);
  cls[2 * side + 3] = LC.ROAD_SURFACE;
  return { zone: ZONE.MAINLAND, level: 0, x: -86, y: -136, size: 512, originX: -44032, originY: -69632,
    landcover: { n: side, cls }, terrain: { n: 2, heights: new Float32Array(4).fill(50) },
    areas: [{ cls: AREA.PLAZA, rings: [[64, 64, 80, 64, 80, 80, 64, 80]] }],
    buildings: [{ ring: [128, 128, 144, 128, 144, 144, 128, 144] }] };
}

test('settled weights distinguish a street, a mapped yard and an open lot, and preserve a mapped plaza', () => {
  const tile = flatTile();
  const mask = settledSurfaceMask(tile, tile.landcover, tile.size);
  assert.equal(maskAt(mask, 3, 2)[0], 0);
  assert.equal(maskAt(mask, 8, 8)[0], 0);
  assert.equal(maskAt(mask, 4, 2)[0], 255);
  assert.ok(maskAt(mask, 4, 2)[1] > maskAt(mask, 17, 17)[1]);
  assert.ok(maskAt(mask, 17, 17)[1] > maskAt(mask, 40, 40)[1]);
  const island = settledSurfaceMask({ ...tile, zone: ZONE.AZORES_C }, tile.landcover, tile.size);
  assert.ok(maskAt(island, 40, 40)[2] < maskAt(mask, 40, 40)[2]);
});

function densityFixture(columns, labels = [PLACE.CITY]) {
  const tile = flatTile();
  tile.originX = tile.originY = 0;
  tile.areas = [];
  tile.buildings = [{ ring: [0, 96, 512, 96, 512, 208, 0, 208] }];
  tile.landcover.cls.fill(LC.RESIDENTIAL);
  for (let j = 0; j < side; j++) for (const i of columns) tile.landcover.cls[j * side + i] = LC.ROAD_SURFACE;
  tile.points = labels.map((attr, i) => ({ kind: PT.PLACE_LABEL, attr, x: 260 + 40 * i, y: 260 }));
  return tile;
}

const centreWeight = tile => maskAt(settledSurfaceMask(tile, tile.landcover, tile.size), 32, 32)[0];

test('dense streets and mapped coverage are both required around the sample', () => {
  const dense = densityFixture([10, 22, 34, 46, 58]);
  assert.equal(centreWeight(dense), 0);
  assert.equal(centreWeight(densityFixture([34])), 255);
  assert.equal(centreWeight(densityFixture([18, 19, 20, 21, 22, 23])), 255);
  const [building] = dense.buildings;
  building.holes = [[96, 100, 96, 192, 416, 192, 416, 100]];
  dense.buildings.push(building); // Coincident outlines must still count as one footprint.
  assert.equal(centreWeight(dense), 255);
});

test('the nearest place and the audited village rank control the coverage threshold', () => {
  const columns = [10, 22, 34, 46, 58];
  assert.equal(centreWeight(densityFixture(columns, [PLACE.TOWN])), 0);
  assert.equal(centreWeight(densityFixture(columns, [PLACE.HAMLET, PLACE.CITY])), 255);
  assert.equal(centreWeight(densityFixture(columns, [PLACE.CITY, PLACE.HAMLET])), 0);
  assert.equal(centreWeight(densityFixture(columns, [PLACE.SQUARE])), 255);
  const gloria = densityFixture(columns, [PLACE.TOWN]);
  gloria.originX = -43977.01 - 260;
  gloria.originY = -69350.32 - 260;
  assert.equal(centreWeight(gloria), 255);
});

test('surface street vectors supply density without a baked road footprint', () => {
  const tile = densityFixture([]);
  tile.roads = [180, 226, 290, 338].map(x => ({
    cls: ROAD.PEDESTRIAN, width: 5, pts: [x, 0, x, 512],
  }));
  assert.equal(centreWeight(tile), 0);
  for (const road of tile.roads) road.cls = ROAD.RESIDENTIAL;
  assert.equal(centreWeight(tile), 0);
  for (const road of tile.roads) road.flags = RF.BRIDGE;
  assert.equal(centreWeight(tile), 255);
});

function unknownGround(label = PLACE.VILLAGE) {
  const tile = densityFixture([10, 22, 33, 46, 58], [label]);
  tile.landcover.cls = Buffer.from(tile.landcover.cls.map(lc => lc === LC.RESIDENTIAL ? LC.DEFAULT : lc));
  tile.buildings = [{ ring: [96, 120, 420, 120, 420, 244, 96, 244] }];
  return tile;
}

test('only unknown land can be inferred and a village field 200 metres beyond the buildings keeps its pigment', () => {
  const tile = unknownGround();
  const { cls } = tile.landcover;
  const marked = [LC.GRASS, LC.PARK, LC.FARMLAND, LC.FOREST_MIXED, LC.SEA, LC.WATER];
  for (const [i, lc] of marked.entries()) cls[33 * side + 25 + i] = lc;
  tile.areas = [{ cls: AREA.GARDEN, rings: [[248, 264, 256, 264, 256, 272, 248, 272]] }];
  const original = Buffer.from(cls);
  const { cover, mask } = settledSurface(tile, tile.landcover, tile.size);
  assert.equal(cover.cls[32 * side + 32], LC.RESIDENTIAL);
  assert.deepEqual([...maskAt(mask, 32, 32)].slice(0, 2), [255, 246]);
  assert.deepEqual([...cover.cls.slice(33 * side + 25, 33 * side + 31)], marked);
  assert.equal(cover.cls[33 * side + 31], LC.DEFAULT, 'mapped vector garden');
  assert.equal(maskAt(mask, 31, 33)[0], 0);
  assert.equal(cover.cls[55 * side + 32], LC.DEFAULT); // 444 m northing minus the 244 m footprint limit.
  assert.equal(maskAt(mask, 32, 55)[0], 0);
  assert.deepEqual(cls, original);
  const fieldPixel = ((511 - 444) * 512 + 260) * 4;
  assert.deepEqual(rasterGroundColors(tile, 512).slice(fieldPixel, fieldPixel + 4),
    rasterGroundColors({ ...tile, buildings: [] }, 512).slice(fieldPixel, fieldPixel + 4));
});

test('unknown land takes the paved base in a city core and requires street evidence', () => {
  const tile = unknownGround(PLACE.CITY);
  const { cover, mask } = settledSurface(tile, tile.landcover, tile.size);
  assert.equal(cover.cls[32 * side + 32], LC.BUILTUP);
  assert.equal(maskAt(mask, 32, 32)[0], 0);
  tile.landcover.cls.fill(LC.DEFAULT);
  tile.roads = [{ cls: ROAD.RESIDENTIAL, width: 7, pts: [260, 0, 260, 512], flags: RF.BRIDGE }];
  assert.equal(settledSurface(tile, tile.landcover, tile.size), undefined);
});

test('Velas replaces the grass base and applies frontage weight between the mapped house rows', t => {
  let bakes = 0;
  for (const edition of ['v5', 'v6', 'v7', 'v8']) {
    const tile = loadTile(-36, 6, edition, ZONE.AZORES_C);
    if (!tile) continue;
    const original = Buffer.from(tile.landcover.cls);
    const marine = marineLandcover(tile);
    const grid = urbanPavingCover(tile, marine) ?? marine;
    const { cover, mask } = settledSurface(tile, grid, tile.size);
    const at = 83 * 128 + 71;
    assert.equal(grid.cls[at], LC.DEFAULT, edition);
    assert.equal(cover.cls[at], LC.RESIDENTIAL, edition);
    const [settled, hard] = maskAt(mask, 35, 41);
    assert.ok(settled >= 250 && hard >= 240, `${edition}: ${settled}/${hard}`);
    const pixel = ((511 - 332) * 512 + 284) * 4;
    const [beforeR, beforeG] = rasterGroundColors({ ...tile, buildings: [] }, 512).slice(pixel, pixel + 3);
    const [afterR, afterG, afterB] = rasterGroundColors(tile, 512).slice(pixel, pixel + 3);
    assert.ok(beforeG > beforeR && afterR > afterG, edition);
    assert.deepEqual(tile.landcover.cls, original);
    if (edition === 'v8') t.diagnostic(`v8 verge: grass R/G ${beforeR}/${beforeG}; settled RGB ${afterR}/${afterG}/${afterB}; mask ${settled}/${hard}`);
    bakes++;
  }
  if (!bakes) t.skip('Velas national tiles are unavailable');
});

function gardenAt(mask, x, y) {
  const u = x / 8 - 0.5, v = y / 8 - 0.5;
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
  const linear = code => code <= 10 ? code / 255 / 12.92 : ((code / 255 + 0.055) / 1.055) ** 2.4;
  let enabled = 0, hard = 0;
  for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) {
    const [red, green] = maskAt(mask, i + dx, j + dy);
    const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy);
    enabled += weight * linear(red);
    hard += weight * linear(green);
  }
  const blend = Math.max(0, Math.min(1, (hard / enabled - 0.20) / 0.77));
  return { enabled, garden: enabled * (1 - blend * blend * (3 - 2 * blend)) };
}

for (const fixture of [
  // Avenida da Gruta, east of its carriageway and in the yards beyond the row.
  { name: 'Velas', tx: -36, ty: 6, zone: ZONE.AZORES_C,
    front: [[304, 348], [306, 348], [308, 348], [304, 350], [308, 350]], rear: [[317, 356], [324, 352]] },
  // The mapped Glória road and the south-facing row north of its bend.
  { name: 'Glória', tx: -86, ty: -136, zone: ZONE.MAINLAND,
    front: [[140, 284], [171, 284], [172, 284], [173, 284], [173, 283]], rear: [[151, 304], [170, 306]] },
]) {
  test(`${fixture.name} keeps garden material in back yards and off the street frontage`, t => {
    const tile = loadTile(fixture.tx, fixture.ty, 'v8', fixture.zone);
    if (!tile) return t.skip('The v8 camera tile is unavailable');
    const marine = marineLandcover(tile);
    const mask = settledSurfaceMask(tile, urbanPavingCover(tile, marine) ?? marine, tile.size);
    const front = fixture.front.map(([x, y]) => gardenAt(mask, x, y));
    const rear = fixture.rear.map(([x, y]) => gardenAt(mask, x, y));
    const maxFront = Math.max(...front.map(value => value.garden));
    const minRear = Math.min(...rear.map(value => value.garden));
    assert.ok([...front, ...rear].every(value => value.enabled >= 0.99));
    assert.ok(maxFront <= 0.05 && minRear >= 0.39);
    t.diagnostic(`filtered garden weight at most ${maxFront.toFixed(3)} at the frontage, at least ${minRear.toFixed(3)} behind`);
  });
}

onlyWithHistory('atlas puts the north-first weights after the colour gutter and selects the settled terrain shader', async () => {
  const tile = unknownGround(), canvasWrites = [];
  class Canvas {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() {
      return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (image, x, y) => canvasWrites.push({ data: image.data, x, y }),
        save() {}, restore() {}, setTransform() {}, drawImage() {},
        beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, fill() {} };
    }
    transferToImageBitmap() { return { width: this.width, height: this.height }; }
  }
  const original = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = Canvas;
  let atlas;
  try { atlas = paintGroundTexture(tile, 256); }
  finally {
    if (original === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = original;
  }
  assert.deepEqual(atlas, { width: 256, height: 256 + SETTLED_GUTTER + side });
  assert.equal(canvasWrites.length, 3);
  assert.deepEqual(canvasWrites[0].data, rasterGroundColors(tile, 256));
  assert.equal(canvasWrites[1].y, 256 + SETTLED_GUTTER);
  assert.deepEqual(canvasWrites[1].data, settledSurfaceMask(tile, tile.landcover, tile.size));
  assert.equal(canvasWrites[2].x, side);
  assert.equal(canvasWrites[2].y, canvasWrites[1].y);
  assert.ok(canvasWrites[2].data.some((value, i) => i % 4 === 0 && value === 255));
  const ctx = { THREE: auditThree };
  const previous = await materialAPIs('24994b3');
  const variants = [undefined, { width: 256, height: 256 }, atlas];
  function count(create) {
    return new Set(variants.map(bitmap => describeProgram(create(ctx, bitmap)).signature)).size;
  }
  assert.equal(count(previous.ground.createTerrainMaterial), 2);
  assert.equal(count(createTerrainMaterial), 3); // Bare, colour-only, and settled atlas.
  const material = createTerrainMaterial(ctx, atlas);
  const shader = describeProgram(material).shader;
  assert.deepEqual(shader.uniforms.uSettledAtlas.value, [256 / atlas.height, 1 / 256]);
  assert.match(shader.fragmentShader, /textureLod\(map, maskUv, 0\.0\)/);
  assert.deepEqual(material.clone().settledAtlas.value, material.settledAtlas.value);
});

const loadCameras = name => validateCameras(JSON.parse(readFileSync(new URL(`../../tools/qa/cameras/${name}`, import.meta.url),
  'utf8')), { complete: true });

test('Wave 27 yard QA ships the five aerial controls and the Glória eye pose', () => {
  const cameras = loadCameras('wave27-W164.json');
  const aerials = [...loadCameras('wave27-W162.json').slice(0, 4), loadCameras('wave27-W159.json')[0]];
  assert.deepEqual(cameras.slice(0, 5), aerials);
  assert.equal(cameras.length, 6);
  assert.equal(cameras[5].name, 'gloria-yard-eye');
});

test('Wave 27 paving QA reuses the three national views and the Glória aerial', () => {
  const names = ['boavista', 'braga-rain', 'nazare'];
  const tour = loadCameras('tour-national.json');
  const village = loadCameras('wave27-W164.json').find(camera => camera.name === 'gloria-do-ribatejo-aerial');
  assert.deepEqual(loadCameras('wave27-W166.json'), [...names.map(name => tour.find(camera => camera.name === name)), village]);
});

test('Wave 29 terrain QA preserves the Velas eye bearing and includes the two audit towns', () => {
  const [eye, aerial, calheta, pico] = loadCameras('wave29-W173.json');
  const survey = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/wave29-islands.json', import.meta.url), 'utf8'))
    .find(camera => camera.name === eye.name);
  for (const field of ['lat', 'lon', 'yaw', 'pitch', 'date', 'time']) assert.equal(eye[field], survey[field], field);
  assert.deepEqual([aerial.name, calheta.name, pico.name],
    ['velas-aerial', 'calheta-sao-jorge-eye', 'sao-roque-do-pico-aerial']);
  assert.ok(aerial.h - eye.h > 100 && pico.h - calheta.h > 100);
});

test('Wave 29 frontage and junction QA reuses the four eye poses', () => {
  assert.deepEqual(loadCameras('wave29-W175.json'), [
    loadCameras('wave29-W173.json')[0],
    loadCameras('wave27-W164.json').find(camera => camera.name === 'gloria-yard-eye'),
    ...loadCameras('wave28-W170.json').slice(0, 2),
  ]);
});
