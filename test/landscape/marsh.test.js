import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { serialize } from 'node:v8';
import { LC, ZONE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { createTerrainMaterial } from '../../client/ground/materials.js';
import { COVER } from '../../client/landscape/biomes.js';
import { build, MODEL, STRIDE } from '../../client/landscape/build.js';
import { auditMarshFixture, FIXTURES, readMarshTile } from '../../client/landscape/marsh-audit.mjs';
import { HALOPHYTE_VARIANT, sampleTidalMarsh } from '../../client/landscape/marsh.js';
import { createLandscapeMaterial, landscapeTerrainUniforms, patchLandscapeTerrain } from '../../client/landscape/materials.js';
import { auditThree, describeProgram, standardShader } from '../../client/render/program-audit.mjs';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';

const tiles = 'data/tiles-v8';
const skip = !existsSync(tiles + '/manifest.json') && 'The national v8 bake is unavailable';

function coastalTile() {
  const tile = emptyTile(ZONE.MAINLAND, 0, 36, -577);
  tile.landcover.cls.fill(LC.WETLAND);
  tile.landcover.cls.fill(LC.SEA, 0, 8 * 128);
  tile.terrain.heights.fill(0.9);
  return tile;
}

test('mapped water distance reconstructs across marsh cells and leaves other cover bytes intact', () => {
  const tile = coastalTile();
  tile.landcover.cls.fill(LC.SALT_PAN, 128 * 40, 128 * 42);
  const { mask, side, size } = build(tile).data;
  assert.equal(mask[(8 * side + 10) * 4 + 1], COVER.TIDAL_MARSH);
  assert.equal(mask[(40 * side + 10) * 4 + 1], COVER.SALT);
  assert.equal(mask[(7 * side + 10) * 4 + 1], COVER.NONE);
  const shore = (x, y) => sampleTidalMarsh(mask, side, size, x, y).shore;
  assert.ok(shore(0.1, 34) < 3);
  assert.ok(shore(0.1, 62) > 27);
  const a = shore(0.1, 36 - 0.001);
  const b = shore(0.1, 36 + 0.001);
  assert.ok(Math.abs(a - b) < 0.40, `shore distance jumps from ${a} to ${b}`);
  tile.terrain.heights.fill(7);
  assert.equal(build(tile).data.mask[(8 * side + 10) * 4 + 1], COVER.MARSH);
});

test('tidal network becomes denser at the shore without affecting freshwater marsh', () => {
  const { mask, side, size } = build(coastalTile()).data;
  let nearWater = 0, farWater = 0, nearMud = 0, farMud = 0, mouths = 0, nearWidth = 0, farWidth = 0;
  for (let y = 32.5; y < 42; y++) for (let x = 0.5; x < size; x++) {
    const near = sampleTidalMarsh(mask, side, size, x, y);
    const far = sampleTidalMarsh(mask, side, size, x, y + 75);
    nearWater += near.creek;
    farWater += far.creek;
    nearWidth += near.width * near.creek;
    farWidth += far.width * far.creek;
    nearMud += near.mud;
    farMud += far.mud;
    if (y === 32.5 && near.creek >= 0.8) mouths++;
  }
  assert.ok(mouths > 35, `only ${mouths} creek-core samples touch the mapped water margin`);
  assert.ok(nearWater > farWater * 1.5);
  assert.ok(nearWidth / nearWater > 1.6 * farWidth / farWater);
  assert.ok(nearMud > farMud * 1.5);
  assert.ok(sampleTidalMarsh(mask, side, size, 1, 44).highMarsh < 0.1);
  assert.ok(sampleTidalMarsh(mask, side, size, 1, 115).highMarsh > 0.9);
  const inland = emptyTile(ZONE.MAINLAND, 0, -68, -61);
  inland.landcover.cls.fill(LC.WETLAND);
  inland.landcover.cls.fill(LC.WATER, 0, 40 * 128);
  inland.terrain.heights.fill(2);
  assert.equal(build(inland).data.mask[(40 * 128 + 10) * 4 + 1], COVER.MARSH);
});

test('independent adjacent tidal tiles taper creeks before a dry seam', () => {
  const left = coastalTile(), right = coastalTile();
  right.originX += right.size;
  right.x++;
  const a = build(left).data, b = build(right).data;
  for (let y = 32.5; y < a.size; y += 0.5) {
    const west = sampleTidalMarsh(a.mask, a.side, a.size, a.size - 0.001, y);
    const east = sampleTidalMarsh(b.mask, b.side, b.size, 0.001, y);
    assert.equal(west.creek, 0);
    assert.equal(east.creek, 0);
  }
});

test('the v8 Ria Formosa ground has distinct creek, mud and halophyte patches', { skip }, () => {
  const ria = auditMarshFixture(tiles, FIXTURES.formosa);
  const total = ria.creek + ria.mud + ria.vegetation;
  assert.ok(ria.tidal > 600);
  assert.equal(ria.fresh, 0);
  assert.ok(total > 10_000);
  assert.ok(ria.creek / total > 0.06 && ria.creek / total < 0.15);
  assert.ok(ria.mud / total > 0.10 && ria.mud / total < 0.30);
  assert.ok(ria.vegetation / total > 0.60 && ria.vegetation / total < 0.85);
  assert.ok(Math.abs(ria.tufts / 49 - 1) <= 0.10);
  assert.equal(ria.marshDraws, 1);
});

test('v8 Faro creek axes have circular variance above 0.45', { skip }, () => {
  const { axisSpread, axisSamples } = auditMarshFixture(tiles, FIXTURES.formosa);
  assert.ok(axisSamples > 500, `only ${axisSamples} creek-core samples`);
  assert.ok(axisSpread > 0.45, `axial circular variance was ${axisSpread.toFixed(3)}`);
});

test('halophyte cushions use the grass batch and avoid channels and mudflats', async () => {
  const tile = coastalTile();
  const result = await buildTilePayload({ ...tile, extension: true }, tile, { plugins: { landscape: build } });
  const { mask, side, size, groups } = result.plugins.landscape;
  const [{ model, values }] = groups;
  assert.equal(groups.length, 1);
  assert.equal(model, MODEL.GRASS);
  assert.ok(transferables(result).includes(mask.buffer));
  assert.ok(transferables(result).includes(values.buffer));
  assert.ok(values.length > 200 * STRIDE);
  for (let i = 0; i < values.length; i += STRIDE) {
    const x = values[i], y = -values[i + 2];
    assert.equal(values[i + 7], HALOPHYTE_VARIANT);
    assert.ok(values[i + 5] < 0.32);
    const sample = sampleTidalMarsh(mask, side, size, x, y);
    assert.equal(sample.vegetation, 1);
    assert.ok(sample.clearance > 1.24);
  }
});

test('tidal, freshwater and plain terrain share one painted program and one categorical mask sample', () => {
  const plain = createTerrainMaterial({ THREE: auditThree }, {});
  const tidal = createTerrainMaterial({ THREE: auditThree }, {});
  const lake = createTerrainMaterial({ THREE: auditThree }, {});
  const service = createLandscapeMaterial({ THREE: auditThree }, { value: 2 });
  const tile = coastalTile();
  service.apply(tidal, build(tile).data);
  tile.terrain.heights.fill(7);
  service.apply(lake, build(tile).data);
  const effects = [plain, tidal, lake].map(material => describeProgram(material));
  assert.equal(new Set(effects.map(effect => effect.signature)).size, 1);
  const fragment = effects[1].shader.fragmentShader;
  // Ground can sample the mask for its own turf shading. Count only the
  // Landscape patch when checking the categorical lookup contract.
  const landscape = standardShader();
  patchLandscapeTerrain(landscape, landscapeTerrainUniforms());
  assert.equal((landscape.fragmentShader.match(/texture2D\(lsMask,/g) ?? []).length, 1);
  assert.ok(fragment.indexOf('diffuseColor.rgb = mix(diffuseColor.rgb, lsMud, lsCreek)') >
    fragment.indexOf('groundDrawdown(diffuseColor.rgb)'));
  assert.notDeepEqual(tidal.terrainEffects.landscape.lsMask.value.image, lake.terrainEffects.landscape.lsMask.value.image);
});

test('v8 dune, salina and freshwater ground and existing scatter match the pre-wave bytes', { skip }, () => {
  const controls = [
    [-126, 87, COVER.DUNE, '3d5477d37a0f0ad536a6cc72b777e5fd89c85c05a851d95e90fdb82ed4f90b9d'],
    [-89, 214, COVER.SALT, '631b650fff1bc4525ee0eefb57bb83d33d2ec5854f428adc96ce274ac1665da4'],
    [-68, -61, COVER.MARSH, 'a9a7a2e1e88681e7e0ba1fe205854ae0202fd3bbb24637aa6f58d2c728b9090d'],
  ];
  for (const [x, y, expectedCover, digest] of controls) {
    const payload = build(readMarshTile(tiles, x, y));
    assert.ok(payload.data.mask.some((value, i) => i % 4 === 1 && value === expectedCover));
    if (expectedCover === COVER.DUNE) {
      // Verify the new, separate root-cell list before comparing the original
      // payload with the unchanged pre-wave digest.
      assert.equal(createHash('sha256').update(payload.data.shoreSites).digest('hex'),
        'fce070abda1b96e393a0e8de19419cab216dc46bf68e7a7a8943ccb231f65716');
      delete payload.data.shoreSites;
      payload.data.groups = payload.data.groups.filter(({ model }) =>
        model !== MODEL.ICE_PLANT && model !== MODEL.BOARDWALK);
    }
    // The local planting index has no effect on the existing cover or scatter.
    const { greenery, greeneryGround, ...legacy } = payload.data;
    assert.equal(createHash('sha256').update(serialize({ ...payload, data: legacy })).digest('hex'), digest, `${x}/${y}`);
  }
});
