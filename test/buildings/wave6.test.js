import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { STYLE_DATA, STYLE_VARIANTS } from '../../shared/style-data.js';
import { emptyTile, encodeTile, decodeTile } from '../../shared/tilecodec.js';
import { FACADE_DEPTH_BIAS, profileRows } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { AZULEJO_LAYER_SIZE, createCeramicAtlas } from '../../client/buildings/ceramic-atlas.js';
import { periodicLine } from '../../client/buildings/pattern-filter.js';
import { PATTERNS } from '../../client/decor/azulejo.js';
import { building } from './fixture.js';

test('grilles, shutters and rails keep mean coverage and lose contrast as their period shrinks', () => {
  for (const halfWidth of [.077, .285, .078]) {
    const duty = 2 * halfWidth;
    const footprints = [.01, .08, .16, .19, .22, .25, .6, 2];
    let previousVariance = 1;
    for (const footprint of footprints) {
      let sum = 0, variance = 0;
      const count = 8192;
      for (let i = 0; i < count; i++) {
        const coverage = periodicLine(-219 + (i + .5) / count, halfWidth, footprint, true, .25);
        sum += coverage;
        variance += (coverage - duty) ** 2;
        assert.ok(coverage >= 0 && coverage <= 1);
        if (footprint >= .25) assert.equal(coverage, duty);
      }
      assert.ok(Math.abs(sum / count - duty) < 1e-6);
      assert.ok(variance / count <= previousVariance + 1e-10);
      previousVariance = variance / count;
    }
    assert.equal(periodicLine(.5, halfWidth, 2, false, .25), 0);
  }
});

test('packed appearance drives L0 and L1 with exact variant/era priority and a legacy fallback', () => {
  const [originX, originY] = project(0, -7.843, 37.026);
  const base = building({ style: STYLE.ALGARVE, archetype: ARCH.DETACHED_HOUSE, levels: 2, material: MAT.AUTO,
    roofShape: ROOF.FLAT, roofHeight: 0 });
  const attributes = candidate => buildBuildings({ zone: 0, originX, originY, buildings: [candidate] })[0].attrs;
  const legacy = attributes(base);
  assert.equal(legacy.aAppearance.array[0], profileRows.get(STYLE_VARIANTS['olhao-terrace']));
  assert.deepEqual(attributes({ ...base, appearanceCode: 0 }), legacy);
  assert.deepEqual(attributes({ ...base, appearanceCode: 255 }), legacy);
  assert.equal(attributes({ ...base, appearanceCode: 24, appearanceEra: '1990+', appearanceVariant: 'fort-bastioned' })
    .aAppearance.array[0], profileRows.get(STYLE_VARIANTS['porto-townhouse']));
  const late = attributes({ ...base, appearanceCode: 6, appearanceVariant: 'fort-bastioned' });
  assert.equal(late.aAppearance.array[0], profileRows.get(STYLE_DATA[STYLE.ALGARVE]['1990+']));
  assert.equal(attributes({ ...base, appearanceCode: 3 }).aAppearance.array[0],
    profileRows.get(STYLE_DATA[STYLE.ALGARVE]['1880-1930']));

  const tile = emptyTile(0, 0, 0, 0);
  tile.buildings.push({ ...base, roofShape: ROOF.GABLED, roofHeight: 2 });
  const oldTile = decodeTile(encodeTile(tile));
  const oldBatches = buildBuildings(oldTile, { detail: 0 });
  const coded = decodeTile(encodeTile({ ...oldTile, buildings: [{ ...oldTile.buildings[0], appearanceCode: 24 }] }));
  assert.equal(coded.buildings[0].appearanceCode, 24);
  const [near, roofNear] = buildBuildings(coded, { detail: 1 });
  const [far, roofFar] = buildBuildings(coded, { detail: 0 });
  assert.equal(far.key, 'bld.facade.far');
  assert.deepEqual(far.positions, oldBatches[0].positions);
  assert.deepEqual(far.indices, oldBatches[0].indices);
  assert.deepEqual(roofNear.colors, roofFar.colors);
  assert.notDeepEqual(far.colors, oldBatches[0].colors);
  const tagged = { ...coded, buildings: [{ ...coded.buildings[0], material: MAT.BRICK, facadeColor: 0x805034 }] };
  const [taggedFacade] = buildBuildings(tagged);
  assert.equal(taggedFacade.attrs.aFinish.array[0], MAT.BRICK);
  assert.notDeepEqual(taggedFacade.attrs.aColor, near.attrs.aColor);
});

test('coincident frontages prefer measured heights and then building parts', () => {
  const mapped = building({ roofShape: ROOF.FLAT, roofHeight: 0 });
  const estimated = building({ id: 2, roofShape: ROOF.FLAT, roofHeight: 0, flags: BF.HEIGHT_ESTIMATED,
    ring: Float32Array.of(0, 0, 16, 0, 16, 5, 0, 5) });
  const neighbour = { ...estimated, ring: Float32Array.of(16, 0, 0, 0, 0, -5, 16, -5) };
  const above = { ...estimated, minHeight: 14, height: 20 };
  const buffers = buildings => buildBuildings({ buildings })[0];
  const biasedCount = mesh => mesh.attrs.aAppearance.array.filter((word, i) => i % 4 === 3 && word >= FACADE_DEPTH_BIAS).length;
  const result = buffers([mapped, estimated]);
  assert.equal(biasedCount(result), 4);
  assert.equal(biasedCount(buffers([estimated, mapped])), 4);
  assert.equal(biasedCount(buffers([mapped, neighbour])), 0);
  assert.equal(biasedCount(buffers([mapped, above])), 0);
  assert.deepEqual(result.positions, buffers([{ ...mapped, flags: BF.HEIGHT_ESTIMATED }, estimated]).positions);

  const part = { ...estimated, flags: BF.PART };
  for (const buildings of [[mapped, part], [part, mapped]]) {
    const mesh = buffers(buildings);
    const biased = mesh.attrs.aAppearance.array.filter((word, i) => i % 4 === 3 && word >= FACADE_DEPTH_BIAS);
    assert.equal(biased.length, 4);
    const firstBias = mesh.attrs.aAppearance.array.findIndex((word, i) => i % 4 === 3 && word >= FACADE_DEPTH_BIAS);
    assert.equal(firstBias, buildings[0] === mapped ? 3 : 16 * 4 + 3);
  }
  assert.equal(biasedCount(buffers([mapped, { ...neighbour, flags: BF.PART }])), 0);
  assert.equal(biasedCount(buffers([mapped, { ...above, flags: BF.PART }])), 0);
  assert.equal(biasedCount(buffers([mapped, { ...part, flags: BF.PART | BF.LANDMARK }])), 0);
  assert.equal(biasedCount(buffers([mapped, { ...part, flags: BF.PART | BF.HEIGHT_ESTIMATED }])), 4);
});

test('late W19 atlas creates isolated mip layers with the source orientation and ownership', () => {
  const size = AZULEJO_LAYER_SIZE;
  const width = 2 * (size + 2), height = size + 2;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set([x < size + 2 ? 31 : 233, y, 0, 255], (y * width + x) * 4);
  }
  const image = { width, height, getContext: () => ({ getImageData: () => ({ data }) }) };
  const repeat = Object.freeze({ x: 1, y: 1 }), offset = Object.freeze({ x: 0, y: 0 });
  const original = Object.freeze({ image, repeat, offset, flipY: true, colorSpace: 'srgb', generateMipmaps: false });
  const patterns = [0, PATTERNS.length - 1].map((i, order) => {
    const x = 1 + order * (size + 2);
    return { ...PATTERNS[i], uv: [(x + .5) / width, 1.5 / height, (x + size - .5) / width, 1 - 1.5 / height] };
  });
  class DataArrayTexture {
    constructor(data, width, height, depth) { this.image = { data, width, height, depth }; }
    dispose() { this.disposed = (this.disposed ?? 0) + 1; }
  }
  const services = {};
  const atlas = createCeramicAtlas({ services }, { DataArrayTexture, LinearFilter: 1, LinearMipmapLinearFilter: 2 });
  const { uBldHasAtlas, uBldAtlas, uBldCeramicLayers, uBldAtlasDimensions } = atlas.uniforms;
  assert.equal(uBldHasAtlas.value, 0);
  services.azulejo = { texture: original, patterns };
  const filtered = uBldCeramicLayers.value;
  const layers = filtered.image.data;
  assert.equal(uBldAtlas.value, original);
  assert.equal(uBldCeramicLayers.value, filtered);
  assert.equal(filtered.minFilter, 2);
  assert.equal(filtered.colorSpace, 'srgb');
  assert.equal(filtered.generateMipmaps, true);
  assert.equal(uBldAtlasDimensions.value[2], 1);
  assert.deepEqual([...layers.slice(0, 4)], [31, size, 0, 255]);
  assert.deepEqual([...layers.slice((size - 1) * size * 4, (size - 1) * size * 4 + 4)], [31, 1, 0, 255]);
  assert.deepEqual([...layers.slice(-4)], [233, 1, 0, 255]);
  assert.ok(layers.slice(size * size * 4, 2 * size * size * 4).every(channel => channel === 0));
  delete services.azulejo;
  assert.equal(uBldHasAtlas.value, 0);
  assert.equal(uBldCeramicLayers.value, null);
  assert.equal(filtered.disposed, 1);
  services.azulejo = { texture: { ...original, image: null }, patterns };
  assert.equal(uBldHasAtlas.value, 1);
  assert.equal(uBldCeramicLayers.value, null);
  assert.equal(uBldAtlasDimensions.value[2], 0);
  services.azulejo.texture = original;
  const replacement = uBldCeramicLayers.value;
  assert.ok(replacement);
  atlas.dispose();
  assert.equal(replacement.disposed, 1);
  assert.equal(original.generateMipmaps, false);
  assert.equal(original.repeat, repeat);
  assert.equal(original.offset, offset);
});
