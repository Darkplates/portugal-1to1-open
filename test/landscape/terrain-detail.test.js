import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AREA, LC } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { build } from '../../client/landscape/build.js';
import { COVER_DETAIL } from '../../client/landscape/cover-filter.js';
import { createLandscapeMaterial, landscapeTerrainUniforms, patchLandscapeTerrain } from '../../client/landscape/materials.js';
import { standardShader } from '../../client/render/program-audit.mjs';
import {
  TERRAIN_DETAIL_PERIODS, TERRAIN_DETAIL_SIDE, terrainDetailPhases, terrainDetailPixels,
} from '../../client/landscape/terrain-detail.js';

test('procedural detail has four deterministic and distinct height fields with neutral means', () => {
  const pixels = terrainDetailPixels();
  const count = TERRAIN_DETAIL_SIDE ** 2;
  assert.equal(pixels.length, 4 * count);
  assert.deepEqual(pixels, terrainDetailPixels());
  for (let channel = 0; channel < 4; channel++) {
    let sum = 0, variance = 0, matches = 0;
    for (let i = channel; i < pixels.length; i += 4) {
      sum += pixels[i];
      variance += (pixels[i] - 127.5) ** 2;
      if (pixels[i] === pixels[i - channel + (channel + 1) % 4]) matches++;
    }
    assert.ok(Math.abs(sum / count - 127.5) < 0.3);
    assert.ok(variance / count > 1000);
    assert.ok(matches / count < 0.3);
  }
});

test('phase anchors agree across signed tile boundaries at both scales', () => {
  for (const [east, north] of [[-278528, -1536], [-512, 0], [163840, 278528]]) {
    const same = (a, b) => assert.ok(Math.abs(a - b - Math.round(a - b)) < 0.00003);
    const phases = new Float32Array(terrainDetailPhases(east, north));
    assert.ok(phases.every(value => value >= 0 && value <= 1));
    const eastNeighbour = terrainDetailPhases(east + 512, north);
    const northNeighbour = terrainDetailPhases(east, north + 512);
    for (const [i, period] of TERRAIN_DETAIL_PERIODS.entries()) {
      same(phases[2 * i] + Math.fround(512 * Math.fround(1 / period)), eastNeighbour[2 * i]);
      same(phases[2 * i + 1] + Math.fround(512 * Math.fround(1 / period)), northNeighbour[2 * i + 1]);
      same(phases[2 * i], northNeighbour[2 * i]);
      same(phases[2 * i + 1], eastNeighbour[2 * i + 1]);
    }
  }
});

test('terrain materials share and release one mipmapped detail texture without changing their program keys', () => {
  class DataTexture {
    constructor(pixels, side) { Object.assign(this, { pixels, side }); }
    dispose() { this.disposed = (this.disposed ?? 0) + 1; }
  }
  const THREE = { DataTexture, RepeatWrapping: 1000, LinearFilter: 1006, LinearMipmapLinearFilter: 1008 };
  const service = createLandscapeMaterial({ THREE }, { value: 2 });
  const makeMaterial = () => ({ isMeshStandardMaterial: true, customProgramCacheKey: () => 'gnd.terrain',
    terrainEffects: { landscape: landscapeTerrainUniforms() } });
  const makeData = (originX, mask = Uint8Array.of(5, COVER.GRASS, 0, 0)) =>
    ({ side: 1, mask, originX, originY: -512, size: 512, biome: BIOME.MINHO });
  const a = makeMaterial(), b = makeMaterial(), blank = makeMaterial(), neutral = makeMaterial();
  const releaseA = service.apply(a, makeData(-512)), releaseB = service.apply(b, makeData(0));
  service.apply(blank, makeData(512, new Uint8Array()));
  const releaseNeutral = service.apply(neutral, {
    ...makeData(512, Uint8Array.of(LC.PARK, COVER.NONE, 0, COVER_DETAIL.LAWN)), detailOnly: true,
  });
  const stateA = a.terrainEffects.landscape, stateB = b.terrainEffects.landscape;
  const detail = stateA.lsDetailMap.value;
  assert.equal(detail, stateB.lsDetailMap.value);
  assert.equal(stateA.lsDetailEnabled.value, 1);
  assert.equal(blank.terrainEffects.landscape.lsDetailEnabled.value, 0);
  assert.equal(neutral.terrainEffects.landscape.lsDetailEnabled.value, -1);
  assert.equal(neutral.terrainEffects.landscape.lsDetailMap.value, detail);
  assert.equal(detail.side, 256);
  assert.equal(detail.wrapS, THREE.RepeatWrapping);
  assert.equal(detail.wrapT, THREE.RepeatWrapping);
  assert.equal(detail.generateMipmaps, true);
  assert.equal(detail.minFilter, THREE.LinearMipmapLinearFilter);
  assert.notDeepEqual(stateA.lsDetailPhase.value, stateB.lsDetailPhase.value);
  assert.equal(a.customProgramCacheKey(), blank.customProgramCacheKey());
  releaseA();
  assert.equal(stateA.lsDetailEnabled.value, 0);
  assert.equal(stateA.lsDetailMap.value, null);
  assert.equal(stateB.lsDetailMap.value, detail);
  assert.equal(detail.disposed, undefined);
  releaseB();
  releaseNeutral();
  service.dispose();
  assert.equal(detail.disposed, 1);
});

test('L0 detail keeps raw cover and soil under mapped hardscape is excluded', () => {
  const tile = emptyTile(0, 0, -170, -210);
  const { cls } = tile.landcover;
  cls.fill(LC.BUILTUP);
  cls[0] = LC.PARK;
  cls[1] = LC.RESIDENTIAL;
  cls[2] = LC.PLAZA;
  cls[3] = LC.WATER;
  cls[4] = LC.ROAD_SURFACE;
  cls[5] = LC.GRASS;
  cls[6] = LC.SCRUB;
  cls[7] = LC.FARMLAND;
  const ring = (a, b, c, d) => Float32Array.of(a, b, c, b, c, d, a, d);
  tile.areas = [
    { id: 1, cls: AREA.PLAZA, rings: [ring(48, 0, 56, 8)] },
    { id: 2, cls: AREA.GARDEN, rings: [ring(40, 0, 64, 12), ring(56, 0, 64, 8)] },
  ];
  const { mask } = build(tile).data;
  const cell = i => [mask[4 * i], mask[4 * i + 1], mask[4 * i + 3]];
  assert.deepEqual(cell(0), [LC.PARK, COVER.NONE, COVER_DETAIL.LAWN]);
  assert.deepEqual(cell(1), [LC.RESIDENTIAL, COVER.NONE, COVER_DETAIL.SOIL]);
  for (const i of [2, 3, 4]) assert.deepEqual(cell(i), [cls[i], COVER.NONE, 0]);
  assert.deepEqual(cell(5), [LC.GRASS, COVER.GRASS, 0]);
  assert.deepEqual(cell(6), [LC.SCRUB, COVER.SCRUB, 0]);
  assert.ok([COVER.WHEAT, COVER.CORN].includes(cell(7)[1]));
  assert.deepEqual(cell(10), [LC.BUILTUP, COVER.NONE, COVER_DETAIL.LAWN]);
  assert.deepEqual(cell(12), [LC.BUILTUP, COVER.NONE, 0]);
  assert.deepEqual(cell(14), [LC.BUILTUP, COVER.NONE, COVER_DETAIL.SOIL]);
  cls.fill(LC.BUILTUP);
  assert.equal(build(tile).data.detailOnly, true);
  assert.equal(build({ ...tile, level: 1 }).data.mask.length, 0);
});

test('near-field cover detail falls off at 30 m and shares the existing detail sampler', () => {
  const shader = standardShader();
  patchLandscapeTerrain(shader, landscapeTerrainUniforms(), true);
  const source = shader.fragmentShader;
  assert.match(source, /float near = 1\.0 - smoothstep\(100\.0, 900\.0, distance2\)/);
  assert.match(source, /weight \*= near \* unpaved/);
  assert.match(source, /float organic = float\(lawn \|\| grass \|\| kind == C_SCRUB\)/);
  assert.match(source, /float aggregate = float\(soil \|\| kind == C_QUARRY \|\| kind == C_WHEAT \|\| kind == C_CORN\)/);
  assert.match(source, /lsDistance2, 1\.0 - groundFrontage\)/);
  assert.equal(source.match(/uniform sampler2D lsDetailMap;/g)?.length, 1);
});

test('baked closed canopy samples the high-contrast litter channel and montado keeps pasture', () => {
  for (const [lc, kind] of [[LC.FOREST_CONIFER, COVER.PINE], [LC.EUCALYPTUS, COVER.EUCALYPTUS],
    [LC.FOREST_MIXED, COVER.HUMID_FOREST], [LC.CORK_OAK, COVER.MONTADO]]) {
    const tile = emptyTile(0, 0, -20, 85);
    tile.landcover.cls.fill(lc);
    tile.terrain.heights.fill(230);
    const { mask, side } = build(tile).data;
    assert.equal(mask.length, side * side * 4);
    assert.deepEqual([...mask.subarray(0, 2)], [lc, kind]);
  }
  const shader = standardShader();
  patchLandscapeTerrain(shader, landscapeTerrainUniforms(), true);
  assert.match(shader.fragmentShader, /float litter = lsClosedCanopy\(max\(kind, 0.0\)\) \? 0\.78 : 0\.0/);
  const pixels = terrainDetailPixels();
  const variance = channel => pixels.reduce((sum, byte, i) =>
    sum + (i % 4 === channel ? (byte - 127.5) ** 2 : 0), 0) * 4 / pixels.length;
  assert.ok(variance(3) > 1.35 * 1227.74, 'litter contrast increases over the W320 litter atlas');
});
