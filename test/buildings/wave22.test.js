import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ARCH, AREA, BF, LC, MAT, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { classifyBuilding } from '../../shared/archetypes.js';
import { MINHO_TOWN_CENTRES } from '../../shared/style-data.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { createBlockMaterial } from '../../client/buildings/block-material.js';
import { PROFILES, ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { aerialPerspectiveGLSL, fogGLSL, patchMaterial } from '../../client/sky/chunks.js';
import { WEATHER_PRESETS } from '../../client/sky/weather.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { building } from './fixture.js';
import { cameraRay, pixelHits } from './wave21-audit.mjs';

const ring = Float32Array.of(10, 10, 18, 10, 18, 24, 10, 24);
const makeHouse = (attrs = {}) => building({
  ring, roofShape: ROOF.FLAT, roofHeight: 0, style: STYLE.MINHO_GRANITE,
  archetype: ARCH.MODERN_APARTMENT, flags: BF.HAS_SHOPS, material: MAT.PLASTER, seed: 1, ...attrs,
});
const plaza = {
  cls: AREA.PLAZA, name: 'Largo da Oliveira',
  rings: [Float32Array.of(7, 0, 20, 0, 20, 10, 7, 10)],
};

function townTile(name, record, { cover = LC.RESIDENTIAL, areas = [], roads = [] } = {}) {
  const { e, n } = MINHO_TOWN_CENTRES.find(centre => centre.name === name);
  return {
    zone: 0, level: 0, size: 512, originX: e - 14, originY: n - 17, buildings: [record],
    landcover: { n: 1, cls: Uint8Array.of(cover) }, terrain: { n: 2, heights: new Float32Array(4).fill(20) },
    areas, roads,
  };
}

function geometry(tile, options = {}) {
  return Object.fromEntries(buildBuildings(tile, { infillPlan: [], ...options }).map(mesh => [mesh.key, mesh]));
}

for (const [name, type, original] of [
  ['Braga', 'apartments', ARCH.MODERN_APARTMENT],
  ['Guimarães', 'retail', ARCH.RETAIL_BOX],
]) {
  test(`${name} classifies eligible OSM records and legacy tile records as street houses`, () => {
    const record = makeHouse({ archetype: original });
    const tile = townTile(name, record);
    const { lon, lat, e, n } = MINHO_TOWN_CENTRES.find(centre => centre.name === name);
    function classify(extraTags, area = 112, context = {}) {
      return classifyBuilding({ id: 1, area, centroid: [e, n], rings: [ring],
        tags: { building: type, 'building:levels': 4, shop: 'bakery', ...extraTags } }, { zone: 0, lon, lat, ...context });
    }
    const fresh = classify({ start_date: '1950' });
    assert.equal(fresh.archetype, ARCH.HISTORIC_TOWNHOUSE);
    assert.equal(fresh.flags & BF.HAS_SHOPS, BF.HAS_SHOPS);
    assert.ok([ROOF.GABLED, ROOF.HIPPED].includes(fresh.roofShape));
    assert.equal(classify({ 'roof:shape': 'flat' }).roofShape, ROOF.FLAT);
    assert.equal(classify({ start_date: '1951' }).archetype, original);
    assert.equal(classify({ 'building:material': 'concrete' }).archetype, original);
    assert.equal(classify({ 'building:levels': 6 }).archetype, original);
    assert.equal(classify({}, name === 'Guimarães' ? 361 : 321).archetype, original);
    const censusOnly = classify({ 'building:levels': undefined }, 112, { bgri: { epoch: '1991-2011' } });
    assert.equal(censusOnly.archetype, ARCH.HISTORIC_TOWNHOUSE);
    assert.equal(censusOnly.appearanceCode, undefined);

    const meshes = geometry(tile);
    const facade = meshes['bld.facade'];
    assert.ok(facade.attrs.aArch.array.every(value => value === ARCH.HISTORIC_TOWNHOUSE));
    const profile = PROFILES[facade.attrs.aAppearance.array[0]];
    assert.ok(profile.decoration.includes('stone-quoins'));
    assert.match(profile.door, /granite/);
    assert.equal(profile.cornice, 'continuous-stone');
    assert.ok(meshes['bld.roof.tile'].attrs.aRoofDetail.array.includes(ROOF_SURFACE.canal));
    assert.ok(meshes['bld.roof.tile'].attrs.aRoofDetail.array.includes(ROOF_SURFACE.stack));
    assert.equal(Math.max(...meshes['bld.roof.tile'].positions.filter((_, i) => i % 3 === 1)), 33);
    assert.ok(geometry(tile, { detail: 0 })['bld.roof.tile.far']);

    for (const negative of [
      townTile(name, makeHouse({ archetype: original, material: MAT.CONCRETE })),
      townTile(name, makeHouse({ archetype: original, appearanceEra: '1990+' })),
      townTile(name, makeHouse({ archetype: original, appearanceCode: 4 })),
      townTile(name, makeHouse({ archetype: original, minHeight: 2 })),
      townTile(name, record, { cover: LC.INDUSTRIAL }),
      { ...tile, originX: tile.originX + 500 },
    ]) {
      assert.equal(geometry(negative)['bld.facade'].attrs.aArch.array[0], original);
    }
  });
}

test('a Guimarães sobrado leaves open archways beneath a continuous upper frontage', () => {
  const record = makeHouse({ material: MAT.WOOD });
  const tile = townTile('Guimarães', record, { areas: [plaza] });
  const baseline = geometry({ ...tile, areas: [] });
  const built = geometry(tile);
  const facade = built['bld.facade'];
  const profile = PROFILES[facade.attrs.aAppearance.array[0]];
  assert.match(profile.balcony.type, /timber/);
  assert.ok(built['bld.roof.tile'].indices.length > baseline['bld.roof.tile'].indices.length);
  const cast = (tile, x, height) => {
    const ranges = [];
    const meshes = buildBuildings(tile, { infillPlan: [],
      onGeometry: (record, key, start, end) => ranges.push({ record, key, start, end }) });
    const shot = { yaw: 0, pitch: 0, h: height };
    const px = 639, py = 359;
    const d = cameraRay(shot, px, py);
    const hit = pixelHits({ e: tile.originX + x - d[0] * 5, n: tile.originY + 5 }, shot,
      [{ tile, ranges, byKey: new Map(meshes.map(mesh => [mesh.key, mesh])) }],
      { crop: [px, py, px + 1, py + 1], step: 1 })[0];
    return hit;
  };
  assert.equal(cast({ ...tile, areas: [] }, 12, 21.65).key, 'bld.facade');
  assert.ok(cast(tile, 12, 21.65).depth > 5.7, 'eye ray enters the recessed ground storey');
  assert.ok(cast(tile, 14, 21.65).depth < 5.1, 'granite pier blocks the eye ray');
  assert.equal(cast(tile, 12, 24.7).key, 'bld.facade');
  assert.deepEqual(geometry({ ...tile, areas: [{ ...plaza, name: 'Unnamed square' }] }), baseline);
  assert.deepEqual(geometry({ ...tile, areas: [], roads: [{ cls: ROAD.LIVING_STREET, name: 'Rua de Santa Maria',
    pts: Float32Array.of(7, 7, 20, 7) }] }), built);
});

test('far blocks use the terrain atmosphere uniforms and formula at rain strength, while dry blocks keep stock fog', () => {
  const names = ['uSunDir', 'uFogColor', 'uFogDensity', 'uSkyFogHeight', 'uSkyFogBase', 'uWetness',
    'tAerialPerspective', 'uSkyAerialEnabled'];
  const uniforms = Object.fromEntries(names.map(name => [name, { value: 0 }]));
  const three = { MeshLambertMaterial: class { constructor(props) { Object.assign(this, props); } } };
  const shaderFixture = () => ({
    vertexShader: '#include <common>\n#include <worldpos_vertex>',
    fragmentShader: '#include <common>\n#include <opaque_fragment>\n#include <fog_fragment>',
    uniforms: {},
  });
  const terrain = { isMeshStandardMaterial: true }, ground = shaderFixture(), blocks = shaderFixture();
  patchMaterial(terrain, { uniforms, THREE: three });
  terrain.onBeforeCompile(ground);
  const material = createBlockMaterial(three, { uniforms });
  material.onBeforeCompile(blocks);
  for (const chunk of [aerialPerspectiveGLSL, fogGLSL]) {
    assert.ok(ground.fragmentShader.includes(chunk));
    assert.ok(blocks.fragmentShader.includes(chunk));
  }
  for (const [suffix, shared] of [['FogDensity', 'uFogDensity'], ['FogHeight', 'uSkyFogHeight'], ['FogBase', 'uSkyFogBase']]) {
    assert.equal(blocks.uniforms['bldBlock' + suffix], uniforms[shared]);
    assert.equal(ground.uniforms['portugal' + suffix], uniforms[shared]);
  }
  assert.match(blocks.vertexShader, /modelMatrix \* vec4\(transformed, 1\.0\)/);
  assert.match(blocks.fragmentShader, /length\(bldBlockView\)/);
  assert.match(blocks.fragmentShader, /portugalLocalFog\(cameraPosition - bldBlockOrigin, vBldBlockPosition - bldBlockOrigin,/);
  assert.match(blocks.fragmentShader, /if \(bldStorm < 1\.0\) \{[^}]*#include <fog_fragment>/);
  assert.equal(material.color, 0xffffff);
  assert.equal(material.vertexColors, true);

  const smooth = (lo, hi, value) => {
    const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };
  const stormWeight = weather => smooth(.015, .12, weather.rain * .62) * smooth(.00006, .00013, weather.fog);
  assert.equal(stormWeight(WEATHER_PRESETS.atlantic_front), 1);
  assert.equal(stormWeight(WEATHER_PRESETS.clear_nortada), 0);
  assert.equal(stormWeight(WEATHER_PRESETS.morning_mist_douro), 0);
});

test('the Wave 22 camera set includes the rain reproduction and five complete Minho poses', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/wave22-W149.json', import.meta.url), 'utf8'));
  validateCameras(shots, { complete: true });
  assert.equal(shots.length, 6);
  assert.ok(shots.some(shot => shot.name === 'braga-rain' && shot.weather === 'atlantic_front'));
});
