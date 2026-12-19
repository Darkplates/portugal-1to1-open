import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { ARCH, AREA, MAT, PT, RF, ROAD, STYLE, SURF, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { encodeAppearanceCode } from '../../shared/appearance-code.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { NO_GROUND_ACCESS, PROFILES } from '../../client/buildings/appearance.js';
import { islandTownAt } from '../../client/buildings/island-towns.js';
import { buildAreas } from '../../client/ground/areas.js';
import { buildRoads, islandPavingVisibility, ROAD_LIFT } from '../../client/ground/roads.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { patchStreetPools } from '../../client/render/night-lighting.js';
import { building } from './fixture.js';

const sites = [
  [ZONE.MADEIRA, STYLE.MADEIRA, 32.64810, -16.90895, 'Funchal', 9],
  [ZONE.AZORES_E, STYLE.AZORES, 37.73926, -25.66802, 'Ponta Delgada', 10],
  [ZONE.AZORES_C, STYLE.AZORES, 38.65495, -27.21882, 'Angra', 11],
];

function fixture([zone, style, lat, lon]) {
  const [e, n] = project(zone, lon, lat);
  const tile = emptyTile(zone, 0, ...tileOf(0, e, n));
  const x = e - tile.originX, y = n - tile.originY;
  const ring = Float32Array.of(x - 5, y - 5, x + 5, y - 5, x + 5, y + 5, x - 5, y + 5);
  return { tile, x, y, house: building({ style, ring, archetype: ARCH.MODERN_APARTMENT, levels: 4 }) };
}

function facade(tile, house) {
  const mesh = buildBuildings({ ...tile, buildings: [house] }).find(({ key }) => key === 'bld.facade');
  return { profile: PROFILES[mesh.attrs.aAppearance.array[0]], mesh };
}

test('the three island centres select different frontages on undated apartment shells', () => {
  for (const site of sites) {
    const [zone, style, lat, lon, name, paving] = site;
    const { tile, house } = fixture(site);
    assert.equal(islandTownAt(zone, ...project(zone, lon, lat)).paving, paving);
    const { profile, mesh } = facade(tile, house);
    assert.equal(profile.label, name + ' historic frontage');
    assert.equal(profile.wall.finish, 'lime-render');
    assert.ok(profile.decoration.includes('basalt-surround'));
    assert.equal(profile.balcony.type, 'iron-guard');
    assert.equal(profile.shutters.colors.length, 2);
    assert.equal(mesh.attrs.aArch.array[0], ARCH.MODERN_APARTMENT);
    assert.equal(mesh.attrs.aStyle.array[0], style);
    assert.equal(mesh.attrs.aFinish.array[0], MAT.PLASTER);
    const withoutLocalProfile = buildBuildings({ ...tile, zone: ZONE.MAINLAND, buildings: [house] });
    const local = buildBuildings({ ...tile, buildings: [house] });
    for (let i = 0; i < local.length; i++) {
      assert.equal(local[i].key, withoutLocalProfile[i].key);
      assert.deepEqual(local[i].indices, withoutLocalProfile[i].indices);
      assert.deepEqual(local[i].positions, withoutLocalProfile[i].positions);
    }
    const far = buildBuildings({ ...tile, buildings: [house] }, { detail: 0 }).find(mesh => mesh.key === 'bld.facade.far');
    assert.deepEqual(far.colors.slice(0, 3), mesh.attrs.aColor.array.slice(0, 3).map(color => Math.round(color *
      (.96 + .08 * ((house.seed >>> 8) & 65535) / 65536) / 1.04)));
  }
});

test('regional frontages preserve dated modern buildings, named variants, taller shells and tagged finishes', () => {
  const { tile, house } = fixture(sites[0]);
  for (const overrides of [
    { appearanceCode: encodeAppearanceCode('1990+') }, { levels: 8 }, { minHeight: 3 },
    { material: MAT.BASALT }, { appearanceCode: encodeAppearanceCode(null, 'funchal-quinta') },
  ]) {
    assert.notEqual(facade(tile, { ...house, ...overrides }).profile.label, 'Funchal historic frontage');
  }
  const { profile, mesh } = facade(tile, { ...house, material: MAT.PLASTER, facadeColor: 0xff0000 });
  assert.equal(profile.label, 'Funchal historic frontage');
  assert.deepEqual([...mesh.attrs.aColor.array.slice(0, 3)], [95, 27, 23]);
  const tinyOffset = facade(tile, { ...house, minHeight: .00023 });
  assert.equal(tinyOffset.profile.label, 'Funchal historic frontage');
  assert.equal(tinyOffset.mesh.attrs.aFlags.array[0] & NO_GROUND_ACCESS, 0);
  const [x, y] = project(ZONE.MADEIRA, -16.805, 32.80);
  assert.equal(islandTownAt(ZONE.MADEIRA, x, y), undefined);
  assert.equal(islandTownAt(ZONE.MAINLAND, tile.originX, tile.originY), undefined);
});

test('island road paving follows pedestrian class and substrate and retains W83 lamps', () => {
  for (const site of sites) {
    const { tile, x, y } = fixture(site);
    tile.terrain.heights.fill(4);
    tile.points = [{ kind: PT.STREET_LAMP, x, y: y + 2, z: 4, dir: 0, attr: 0, id: 2 }];
    const walk = { id: 1, cls: ROAD.PEDESTRIAN, flags: RF.LIT, surface: SURF.SETT, width: 4,
      pts: Float32Array.of(x - 8, y, x + 8, y), z: Float32Array.of(3, 3) };
    const build = road => buildRoads({ ...tile, roads: [road] });
    const [paving] = build(walk);
    assert.equal(paving.key, 'gnd.calcada');
    assert.ok(paving.attrs.aGroundStyle.array.every(id => id === site[5]));
    assert.ok(paving.attrs.aStreetPools.array.some(value => value > -32768));
    const sample = terrainSampler(tile);
    for (let i = 0; i < paving.positions.length; i += 3) {
      const clearance = paving.positions[i + 1] - sample(paving.positions[i], -paving.positions[i + 2]);
      assert.ok(clearance >= ROAD_LIFT && clearance < ROAD_LIFT + .05);
    }
    assert.equal(build({ ...walk, cls: ROAD.FOOTWAY, surface: SURF.UNKNOWN })[0].key, 'gnd.calcada');
    assert.equal(build({ ...walk, surface: SURF.GRASS })[0].key, 'gnd.grass');
    assert.equal(build({ ...walk, surface: SURF.ASPHALT })[0].key, 'gnd.asphalt');
    const vehicular = build({ ...walk, cls: ROAD.RESIDENTIAL });
    assert.ok(vehicular.some(mesh => mesh.key === 'gnd.sett'));
    assert.ok(vehicular.find(mesh => mesh.key === 'gnd.calcada').attrs.aGroundStyle.array.every(id => id === site[5]));
    assert.equal(build({ ...walk, flags: RF.BRIDGE })[0].key, 'gnd.sett');
    assert.equal(build({ ...walk, flags: RF.TUNNEL }).length, 0);
    const ring = Float32Array.of(x - 6, y - 6, x + 6, y - 6, x + 6, y + 6, x - 6, y + 6);
    const [square] = buildAreas({ ...tile, areas: [{ cls: AREA.PLAZA, rings: [ring] }] });
    assert.equal(square.key, 'gnd.calcada');
    assert.ok(square.attrs.aGroundStyle.array.every(id => id < 9));
  }
});

test('island motifs and pebbles reach their mean before the Nyquist limit', () => {
  assert.equal(islandPavingVisibility(0.1), 1);
  let previous = 1;
  for (let i = 0; i <= 800; i++) {
    const footprint = i / 1000;
    const visibility = islandPavingVisibility(footprint);
    assert.ok(visibility >= 0 && visibility <= previous);
    if (footprint >= 0.25) assert.equal(visibility, 0);
    previous = visibility;
  }
});

test('the live calçada material covers areas and roads and composes with the W83 hook', async () => {
  const fakeThree = `
    class Material {
      constructor(options) { Object.assign(this, options); }
      dispose() {}
    }
    export class MeshStandardMaterial extends Material {}
    export class ShaderMaterial extends Material {}
    export class DataTexture {}
    export class DataArrayTexture {}
    export class Vector2 {}
    export class Vector3 {}
    export class Color { r = 1; g = 1; b = 1; multiplyScalar() { return this; } }
  `;
  const hook = registerHooks({ resolve(specifier, context, next) {
    return specifier === 'three' ? { url: 'data:text/javascript,' + encodeURIComponent(fakeThree), shortCircuit: true } :
      next(specifier, context);
  } });
  try {
    const { createBuildingMaterials } = await import('../../client/buildings/materials.js?wave10');
    const player = { zone: ZONE.MADEIRA };
    const material = createBuildingMaterials({ player })['gnd.calcada'];
    const night = { value: 1 };
    patchStreetPools(material, night);
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader: '#include <color_fragment>\n#include <emissivemap_fragment>' };
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uStreetPoolNight, night);
    assert.equal(shader.uniforms.uIslandPavingZone.value, ZONE.MADEIRA);
    player.zone = ZONE.AZORES_C;
    assert.equal(shader.uniforms.uIslandPavingZone.value, ZONE.AZORES_C);
    assert.match(shader.vertexShader, /aGroundOrigin \* 512\.0 - islandOrigin/);
    // W92 moved island paving into the shared geographic paving path (client/ground/paving.js).
    assert.match(shader.fragmentShader, /#define GEOGRAPHIC_PAVING/);
    assert.match(shader.fragmentShader, /vStreetPools\.x > -3000\.0/);
    assert.match(shader.fragmentShader, /float pool = vPavingPool/);
    assert.match(shader.fragmentShader, /diffuseColor\.rgb \* 1\.1/);
  } finally {
    hook.deregister();
  }
});
