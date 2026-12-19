import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, PLACE, PT, ROAD, SURF, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { describeProgram, auditThree } from '../../client/render/program-audit.mjs';
import { createTerrainMaterial } from '../../client/ground/materials.js';
import { buildRoads, SIDEWALK_WIDTH } from '../../client/ground/roads.js';
import { SETTLED_GUTTER, SETTLED_MASK_SIDE, settledSurface } from '../../client/ground/settled-surface.js';
import { paintGroundTexture } from '../../client/ground/texture.js';

function frontageTile(attr, zone = ZONE.MAINLAND, originX = 0, originY = 0) {
  const n = 128;
  return {
    zone, level: 0, size: 512, originX, originY,
    landcover: { n, cls: new Uint8Array(n ** 2).fill(LC.RESIDENTIAL) },
    terrain: { n: 2, heights: new Float32Array(4) },
    points: [{ kind: PT.PLACE_LABEL, attr, x: 128, y: 256 }],
    roads: [{ id: 1, cls: ROAD.RESIDENTIAL, width: 8, surface: SURF.ASPHALT,
      pts: [128, 188, 128, 320], z: [0, 0] }],
    areas: [],
    buildings: [{ ring: [146, 204, 160, 204, 160, 304, 146, 304] }],
  };
}

function pavingAt(field, x, y) {
  if (!field) return 0;
  return pavingSample(field, x, y)[0];
}

function pavingSample(field, x, y) {
  const { side, pixels } = field;
  const i = Math.floor(x * side / 512), j = Math.floor(y * side / 512);
  const pixel = ((side - 1 - j) * side + i) * 4;
  return pixels.subarray(pixel, pixel + 3);
}

test('frontage is paved in a town and an existing historic core, with earth kept in a rural hamlet', () => {
  const town = frontageTile(PLACE.TOWN);
  const hamlet = frontageTile(PLACE.HAMLET);
  const [e, n] = project(0, -7.3767, 39.3938); // Existing Marvão historic catchment.
  const historic = frontageTile(PLACE.HAMLET, 0, e - 128, n - 256);
  const [urban, rural, core] = [town, hamlet, historic].map(tile => settledSurface(tile, tile.landcover, tile.size));
  assert.equal(pavingAt(urban.paving, 138, 250), 255);
  assert.equal(pavingAt(core.paving, 138, 250), 255);
  assert.equal(rural.paving, undefined);
  const oldMask = ((63 - Math.floor(250 / 8)) * 64 + Math.floor(138 / 8)) * 4;
  assert.equal(rural.mask[oldMask + 1], 255, 'street-facing rural samples keep their compacted-earth weight');
  assert.equal(pavingAt(urban.paving, 166, 250), 0, 'rear yards stay open');
  assert.equal(pavingAt(urban.paving, 186, 250), 0, 'open lots stay open');
});

test('frontage uses the same limestone, granite and basalt families as the regional sidewalks', () => {
  for (const [zone, lon, lat, expected] of [
    [ZONE.MAINLAND, -7.4554, 39.4152, [255, 0, 0]],
    [ZONE.MAINLAND, -8.5838, 41.7672, [255, 255, 0]],
    [ZONE.AZORES_C, -28.6294, 38.5344, [255, 0, 255]],
    [ZONE.MADEIRA, -16.9002, 32.6480, [255, 0, 255]],
  ]) {
    const [e, n] = project(zone, lon, lat);
    const tile = frontageTile(PLACE.TOWN, zone, e - 128, n - 256);
    const { paving } = settledSurface(tile, tile.landcover, tile.size);
    assert.deepEqual([...pavingSample(paving, 138, 250)], expected);
  }
});

test('paving to the first facade suppresses only the outer course of the joined sidewalk', () => {
  const [e, n] = project(0, -6.976985, 38.131054);
  const town = frontageTile(PLACE.TOWN, 0, e - 128, n - 256);
  const rural = frontageTile(PLACE.HAMLET, 0, e - 128, n - 256);
  const urban = settledSurface(town, town.landcover, town.size);
  const inner = 128 + town.roads[0].width / 2;
  const outer = inner + SIDEWALK_WIDTH;
  for (let x = inner; x <= 146; x += 0.125) {
    assert.equal(pavingAt(urban.paving, x, 250), 255, `paving at ${x} m`);
  }
  const urbanRoads = buildRoads(town), ruralRoads = buildRoads(rural);
  assert.deepEqual(urbanRoads.map(mesh => {
    const { aPavingEdges, ...attrs } = mesh.attrs;
    return { ...mesh, attrs };
  }), ruralRoads.map(mesh => {
    const { aPavingEdges, ...attrs } = mesh.attrs;
    return { ...mesh, attrs };
  }));
  assert.ok(urbanRoads.some(mesh => mesh.key === 'gnd.kerb'));
  const sidewalk = urbanRoads.find(mesh => mesh.key === 'gnd.calcada');
  assert.ok(sidewalk.positions.some((value, i) => i % 3 === 0 && Math.abs(value - outer) < 0.00001));
  const edges = sidewalk.attrs.aPavingEdges.array;
  for (let i = 0; i < sidewalk.positions.length; i += 3) {
    const x = sidewalk.positions[i], y = -sidewalk.positions[i + 2], edge = i / 3 * 2;
    if (y < 228 || y > 282) continue;
    if (Math.abs(x - outer) < 0.00001) assert.ok(edges[edge] >= 0.59, 'joined outer course has no ink');
    if (Math.abs(x - inner) < 0.00001) assert.equal(edges[edge + 1], 0, 'inner course retains its original distance');
    if (Math.abs(x - (128 - 4 - SIDEWALK_WIDTH)) < 0.00001) assert.equal(edges[edge + 1], 0, 'opposite outer course remains');
  }

  town.areas.push({ cls: AREA.GARDEN, rings: [[136, 232, 142, 232, 142, 272, 136, 272]] });
  const protectedField = settledSurface(town, town.landcover, town.size).paving;
  assert.equal(pavingAt(protectedField, 138, 250), 0, 'a mapped garden masks out the inference');
});

test('the same terrain program reads the optional native frontage field from the existing colour atlas', () => {
  const town = frontageTile(PLACE.TOWN);
  const data = settledSurface(town, town.landcover, town.size);
  const writes = [];
  class Canvas {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() {
      return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: ({ data }, x, y) => writes.push({ data, x, y }), setTransform() {}, save() {}, restore() {},
        drawImage() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {} };
    }
    transferToImageBitmap() { return { width: this.width, height: this.height }; }
  }
  const original = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = Canvas;
  let bitmap;
  try { bitmap = paintGroundTexture(town, 256); }
  finally {
    if (original === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = original;
  }
  const frontageRow = bitmap.width + SETTLED_GUTTER + SETTLED_MASK_SIDE;
  assert.equal(bitmap.height - frontageRow, 128);
  assert.deepEqual(writes[2], { data: data.paving.pixels, x: 0, y: frontageRow });
  const ctx = { THREE: auditThree, origin: { e: -1024, n: 512 }, player: { zone: ZONE.MADEIRA } };
  const material = createTerrainMaterial(ctx, bitmap);
  const older = createTerrainMaterial(ctx, { width: bitmap.width, height: frontageRow });
  const plain = describeProgram(createTerrainMaterial({ THREE: auditThree }, { width: 2, height: 2 }));
  const program = describeProgram(material);
  assert.equal(program.signature, describeProgram(older).signature);
  assert.notEqual(program.key, plain.key);
  assert.equal(program.signature, describeProgram(material.clone()).signature);
  assert.deepEqual(plain.shader.uniforms.uSettledAtlas.value, [1, 0]);
  assert.doesNotMatch(plain.shader.vertexShader, /uGroundZoneFrame/);
  assert.doesNotMatch(plain.shader.fragmentShader, /groundFrontage|groundSettledSurface/);
  assert.equal(program.shader.uniforms.uSettledFrontageSide.value, 128);
  assert.equal(describeProgram(older).shader.uniforms.uSettledFrontageSide.value, 0);
  assert.equal(material.clone().settledFrontageSide.value, 128);
  const frame = program.shader.uniforms.uGroundZoneFrame;
  assert.deepEqual([...frame.value], [-1024, 512, ZONE.MADEIRA]);
  ctx.origin.e += 512;
  assert.deepEqual([...frame.value], [-512, 512, ZONE.MADEIRA]);
});
