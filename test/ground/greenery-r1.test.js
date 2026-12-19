import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { AREA, LC, ZONE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildAreas } from '../../client/ground/areas.js';
import { groundPaintLayers, rasterGroundColors } from '../../client/ground/texture.js';
import { managedPitch, managedTurfVertices, patchTerrainTurf, turfArea, turfLandcover } from '../../client/ground/turf.js';
import { nonTurfSports } from '../../client/ground/turf-sources.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import { readBridgeTile } from './bridge-contact-screen.mjs';
import { nativeAngle } from './ground-programs.mjs';

const bake = 'data/tiles-v10';
const hasBake = existsSync(`${bake}/manifest.json`);
const square = (west, south, east, north) => [west, south, east, south, east, north, west, north];

test('turf is applied after Landscape near detail and before Three builds the lit material', () => {
  const shader = { vertexShader: '', fragmentShader: `void main() {
    #include <normal_fragment_maps>
    #include <emissivemap_fragment>
    #include <lights_physical_fragment>
    #include <lights_fragment_begin>
  }` };
  patchTerrainTurf(shader, true);
  const source = shader.fragmentShader;
  const after = source.indexOf('groundTerrainTurf(diffuseColor.rgb');
  assert.ok(after > source.indexOf('#include <normal_fragment_maps>'));
  assert.ok(after < source.indexOf('#include <lights_physical_fragment>'));
  assert.match(source.slice(after), /\(1\.0 - groundFrontage\) \* \(1\.0 - lsGraniteWeight\)/);
});

test('only mapped formal turf gets stripes, and grass bathing grounds keep their water and holes', () => {
  const tile = emptyTile(ZONE.MAINLAND, 0, 0, 0);
  const area = { id: 372291352, cls: AREA.BEACH,
    rings: [square(40, 40, 160, 160), square(80, 80, 120, 120)] };
  tile.areas.push(area);
  tile.landcover.cls.fill(LC.SAND);
  const wet = 14 * 128 + 14;
  tile.landcover.cls[wet] = LC.WATER;
  const out = turfLandcover(tile, tile.landcover);
  assert.equal(out.cls[11 * 128 + 11], LC.GRASS);
  assert.equal(out.cls[25 * 128 + 25], LC.SAND);
  assert.equal(out.cls[wet], LC.WATER);
  assert.equal(tile.landcover.cls[11 * 128 + 11], LC.SAND);
  assert.equal(turfArea(tile, { id: 449874295, cls: AREA.GRASS }), 2);
  assert.equal(turfArea(tile, { id: 481879046, cls: AREA.GRASS }), 0);
  const formal = { id: 449874295, cls: AREA.GRASS, rings: [square(200, 200, 250, 250)] };
  const meadow = { id: 481879046, cls: AREA.GRASS, rings: [square(260, 260, 300, 300)] };
  tile.areas.push(formal, meadow);
  const grass = buildAreas(tile, { quality: 'high' }).find(mesh => mesh.key === 'gnd.grass');
  assert.deepEqual(new Set(grass.attrs.aGroundStyle.array), new Set([1, 2]));
});

test('river-adjacent grass is greener than equal dry turf while preserving the original grid', () => {
  const tile = emptyTile(ZONE.MAINLAND, 0, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  tile.landcover.cls[63 * 128 + 63] = LC.WATER;
  const sample = (image, x, y) => Array.from(image.slice(4 * ((127 - y) * 128 + x), 4 * ((127 - y) * 128 + x) + 3));
  const damp = rasterGroundColors(tile, 128);
  const previous = tile.landcover.cls.slice();
  const dry = rasterGroundColors({ ...tile, landcover: { ...tile.landcover, cls: new Uint8Array(128 ** 2).fill(LC.GRASS) } }, 128);
  const a = sample(damp, 64, 63), b = sample(dry, 64, 63);
  assert.ok(a[0] < b[0] - 4 && a[1] > b[1] + 4, JSON.stringify({ a, b }));
  assert.deepEqual(sample(damp, 67, 63), sample(dry, 67, 63));
  assert.deepEqual(tile.landcover.cls, previous);
});

test('real terrain concavity deepens turf green without tinting a level control', () => {
  const tile = emptyTile(ZONE.MAINLAND, 0, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  tile.terrain = { n: 129, heights: new Float32Array(129 ** 2).fill(10) };
  const before = rasterGroundColors(tile, 128);
  for (let y = 0; y < 129; y++) tile.terrain.heights[y * 129 + 65] = 5;
  const after = rasterGroundColors(tile, 128);
  const sample = 4 * (63 * 128 + 65);
  assert.ok(after[sample] < before[sample] - 4 && after[sample + 1] > before[sample + 1] + 4);
  const control = 4 * (63 * 128 + 85);
  assert.deepEqual(after.slice(control, control + 4), before.slice(control, control + 4));
});

test('the Janeiro foreground keeps its pine cover and its grass-tagged bathing area uses grass in both render layers',
  { skip: !hasBake }, () => {
    const tile = readBridgeTile(bake, '0/55/82');
    const data = buildLandscape(tile).data;
    const x = 28279.87 - tile.originX, y = 42100.28 - tile.originY;
    const at = 4 * (Math.floor(y / tile.size * data.side) * data.side + Math.floor(x / tile.size * data.side));
    assert.equal(data.biome, BIOME.BEIRAS);
    assert.deepEqual(Array.from(data.mask.subarray(at, at + 2)), [LC.FOREST_CONIFER, COVER.PINE]);
    const area = tile.areas.find(area => area.id === 372291352);
    const lawn = { ...tile, areas: [area], roads: [] };
    const uncorrected = { ...lawn, areas: [{ ...area, id: -1 }] };
    assert.equal(groundPaintLayers(uncorrected)[0].color, '#d8bc88');
    assert.equal(groundPaintLayers(lawn)[0].color, '#7b914e');
    assert.deepEqual(buildAreas(uncorrected).map(mesh => mesh.key), ['gnd.sand']);
    assert.deepEqual(buildAreas(lawn).map(mesh => mesh.key), ['gnd.grass']);
  });

test('ANGLE readback proves turf variation, the absence of a 512 m repeat and muted schist-village soil',
  { skip: !nativeAngle || !hasBake }, t => {
    const log = execFileSync(process.execPath, ['test/ground/greenery-angle.mjs', 'calibration|janeiro|azores-pasture|algarve-pasture'],
      { encoding: 'utf8' });
    const { frames, repeat } = JSON.parse(log.trim().split('\n').at(-1));
    assert.ok(repeat.rms.every(value => value > 0.008));
    assert.ok(Math.abs(repeat.correlation) < 0.75, JSON.stringify(repeat));
    assert.ok(frames.find(frame => frame.name === 'azores-pasture').changedFraction > 0.20);
    const june = frames.find(frame => frame.name === 'algarve-pasture-june');
    const april = frames.find(frame => frame.name === 'algarve-pasture-april');
    assert.ok(june.changedFraction > 0.20 && june.redMinusGreen > april.redMinusGreen + 0.025,
      JSON.stringify({ june, april }));
    for (const frame of frames.filter(frame => frame.name.startsWith('janeiro'))) {
      assert.ok(frame.orangeBefore > 1500 && frame.orangeAfter < frame.orangeBefore * 0.30,
        JSON.stringify(frame));
    }
    t.diagnostic(JSON.stringify({ repeat, frames: frames.map(({ name, changedFraction, orangeBefore, orangeAfter }) =>
      ({ name, changedFraction, orangeBefore, orangeAfter })) }));
  });

test('mapped grass and managed sports protect turf from drought without protecting a meadow or hard court', () => {
  const tile = emptyTile(ZONE.MAINLAND, 0, 0, 0);
  const grass = { id: 1525889400, cls: AREA.GRASS, rings: [square(40, 40, 95, 95)] };
  const meadow = { id: 282361132, cls: AREA.GRASS, rings: [square(100, 40, 150, 95)] };
  const pitch = { id: -1, cls: AREA.PITCH, rings: [square(160, 40, 210, 95)] };
  const court = { id: nonTurfSports[0], cls: AREA.PITCH, rings: [square(65, 50, 80, 80)] };
  const garden = { id: -2, cls: AREA.GARDEN, rings: [square(230, 40, 270, 95)] };
  tile.areas.push(grass, meadow, pitch, court, garden);
  const positions = [55, 75, 120, 185, 245, 300].flatMap(x => [x, 0, -60]);
  assert.deepEqual([...managedTurfVertices(tile, positions)], [1, 0, 0, 1, 1, 0]);
  assert.equal(managedPitch(pitch), true);
  assert.equal(managedPitch(court), false);
});

test('June park-turf luminance and saturation stay close to the unmodified finish in Lisbon and Coimbra',
  { skip: !nativeAngle || !hasBake }, t => {
    const captures = 'estrela-garden|coimbra-botanico|porto-serralves|algarve-managed-june';
    const log = execFileSync(process.execPath, ['test/ground/greenery-angle.mjs', captures], { encoding: 'utf8' });
    const { frames } = JSON.parse(log.trim().split('\n').at(-1));
    for (const name of ['lisboa-estrela-garden', 'coimbra-botanico', 'porto-serralves']) {
      const { count, tone: [reference, candidate] } = frames.find(frame => frame.name === name);
      assert.ok(count > 200000, name);
      assert.ok(candidate.light >= 0.92 * reference.light && candidate.light <= 1.08 * reference.light,
        JSON.stringify({ name, reference, candidate }));
      assert.ok(candidate.saturation >= 0.93 * reference.saturation && candidate.saturation <= 1.10 * reference.saturation,
        JSON.stringify({ name, reference, candidate }));
      assert.ok(candidate.green >= Math.max(0.040, reference.green * 0.85),
        JSON.stringify({ name, reference, candidate }));
      t.diagnostic(JSON.stringify({ name, reference, candidate }));
    }
    const lawn = frames.find(frame => frame.name === 'algarve-managed-june');
    assert.ok(lawn.tone[1].green > 0.030, JSON.stringify(lawn));
    t.diagnostic(JSON.stringify({ name: lawn.name, tone: lawn.tone }));
  });
