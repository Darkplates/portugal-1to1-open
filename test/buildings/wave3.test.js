import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { buildingStyleProfile, classifyBuilding, floorHeights, hash32 } from '../../shared/archetypes.js';
import { localCeramicVariant, styleProfile } from '../../shared/regions.js';
import { STYLE_DATA, STYLE_VARIANTS } from '../../shared/style-data.js';
import { PLACEMENT, profileRows, selectAzulejo } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { periodicLine } from '../../client/buildings/pattern-filter.js';
import { PATTERNS } from '../../client/decor/azulejo.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { BIOME } from '../../client/landscape/biomes.js';
import { building } from './fixture.js';

const feature = tags => ({ id: 713434, rings: [[[0, 0], [16, 0], [16, 10], [0, 10]]], tags });
const porto = { zone: 0, lon: -8.611, lat: 41.1426, sharedWallRatio: .55 };
const house = { building: 'terrace', 'roof:shape': 'flat' };

test('style-data profiles drive architecture, render rows, bays, materials and roof finishes', () => {
  const era = '1880-1930';
  const profile = STYLE_DATA[STYLE.PORTO_HISTORIC][era];
  assert.equal(styleProfile(STYLE.PORTO_HISTORIC, era), profile);
  assert.equal(styleProfile(-100, era, 'porto-townhouse'), STYLE_VARIANTS['porto-townhouse']);
  const tagged = classifyBuilding(feature({ ...house, start_date: '1894' }), porto);
  assert.equal(tagged.appearanceEra, era);
  assert.deepEqual(floorHeights(tagged.archetype, tagged.style, 160, 1, profile),
    { floor: profile.floors.upper, ground: profile.floors.ground });
  const batches = buildBuildings({ buildings: [building({ ...tagged, roofShape: ROOF.GABLED, roofHeight: 2 })] });
  const facade = batches.find(mesh => mesh.key === 'bld.facade');
  assert.equal(facade.attrs.aAppearance.array[0], profileRows.get(profile));
  assert.ok(Math.abs(facade.attrs.aBayW.array[0] - profile.bays.width) < 1e-6);
  assert.ok(batches.find(mesh => mesh.key === 'bld.roof.tile').colors.length > 0);
  assert.equal(buildingStyleProfile(ARCH.POMBALINE_BLOCK, STYLE.LISBOA_BAIXA_CHIADO), STYLE_VARIANTS.pombaline);
});

test('survey priors nudge housing; OSM, low-quality samples and specialized buildings take precedence', () => {
  const baseline = classifyBuilding(feature(house), porto);
  const ctx = { ...porto, bgri: { epoch: '1886-1910', floorsEst: baseline.levels === 3 ? 5 : 3 } };
  const withCensus = classifyBuilding(feature(house), ctx);
  assert.equal(withCensus.appearanceEra, '1880-1930');
  assert.equal(Math.abs(withCensus.levels - baseline.levels), 1);
  assert.ok(withCensus.flags & BF.HEIGHT_ESTIMATED);

  const lidar = { height: withCensus.height + .50, coverage: .7, samples: 9 };
  const observed = classifyBuilding(feature(house), { ...ctx, lidar });
  assert.equal(observed.height, lidar.height);
  assert.equal(observed.levels, withCensus.levels);
  assert.ok(observed.flags & BF.HEIGHT_ESTIMATED);
  assert.deepEqual(classifyBuilding(feature(house), { ...ctx, lidar: { ...lidar, samples: 2 } }), withCensus);
  assert.deepEqual(classifyBuilding(feature(house), { ...ctx, lidar: { ...lidar, height: 75 } }), withCensus);
  const explicit = { ...house, height: '15', 'building:levels': '4', start_date: '1973', 'building:material': 'granite' };
  const tagged = classifyBuilding(feature(explicit), { ...ctx, lidar });
  assert.deepEqual(tagged, classifyBuilding(feature(explicit), porto));
  assert.equal(tagged.appearanceEra, '1960-1990');
  for (const tags of [
    { ...house, 'building:part': 'yes' },
    { ...house, building: 'church' },
    { ...house, building: 'industrial' },
  ]) {
    assert.deepEqual(classifyBuilding(feature(tags), { ...ctx, lidar }), classifyBuilding(feature(tags), porto));
  }
  assert.deepEqual(classifyBuilding(feature(house), { ...ctx, lidar, landmark: true }),
    classifyBuilding(feature(house), { ...porto, landmark: true }));
});

test('ceramic selection follows the style families, authored frequencies and one motif per building', () => {
  const profile = STYLE_VARIANTS['porto-townhouse'];
  let count = 0, blue = 0, relief = 0;
  for (let id = 1; id <= 5000; id++) {
    const seed = hash32(id);
    const tile = selectAzulejo(profile, seed, MAT.AUTO, ARCH.HISTORIC_TOWNHOUSE);
    assert.deepEqual(tile, selectAzulejo(profile, seed, MAT.AUTO, ARCH.HISTORIC_TOWNHOUSE));
    if (!tile[0]) continue;
    count++;
    const motif = PATTERNS[tile[0] - 1];
    assert.equal(tile[1], PLACEMENT.field);
    assert.ok(['industrial', 'porto-blue'].includes(motif.family));
    if (motif.family === 'porto-blue') blue++;
    if (motif.id.startsWith('sacavem')) relief++;
  }
  assert.ok(Math.abs(count / 5000 - profile.azulejo.probability) < .02);
  assert.ok(Math.abs(blue / count - .28) < .025);
  assert.ok(relief > 0);
  const [id, placement] = selectAzulejo(styleProfile(STYLE.DEFAULT), 44, MAT.AZULEJO, ARCH.DETACHED_HOUSE);
  assert.equal(PATTERNS[id - 1].family, 'industrial');
  assert.equal(placement, PLACEMENT.field);
  assert.deepEqual(selectAzulejo(profile, 1, MAT.GRANITE, ARCH.DETACHED_HOUSE), [0, PLACEMENT.none]);
  const aveiro = styleProfile(STYLE.AVEIRO_NOUVEAU);
  const aveiroPlacements = new Set();
  for (let id = 1; id <= 500; id++) {
    const [motif, placement] = selectAzulejo(aveiro, hash32(id), MAT.AUTO, ARCH.HISTORIC_TOWNHOUSE);
    if (motif) aveiroPlacements.add(placement);
  }
  assert.deepEqual(aveiroPlacements, new Set([PLACEMENT.field, PLACEMENT.frieze]));
  const facade = buildBuildings({ buildings: [building({ material: MAT.AZULEJO, holes: [[2,2,2,6,6,6,6,2]] })] })
    .find(mesh => mesh.key === 'bld.facade');
  const { array } = facade.attrs.aAppearance;
  const indices = array.filter((_, i) => i % 4 === 2);
  assert.ok(indices[0] > 0 && indices.every(index => index === indices[0]));
});

test('Ovar and Douro ceramic profiles use local geography and respect CAOP context', () => {
  for (const [lon, lat, town, variant] of [
    [-8.620, 40.859, 'Ovar', 'lisbon-azulejo'],
    [-7.786, 41.164, 'Peso da Régua', 'porto-townhouse'],
  ]) {
    assert.equal(localCeramicVariant(0, ...project(0, lon, lat)), variant);
    const ctx = { zone: 0, lon, lat, caop: { municipality: town } };
    const tags = { ...house, start_date: '1900' };
    assert.equal(classifyBuilding(feature(tags), ctx).appearanceVariant, variant);
    assert.equal(classifyBuilding(feature(tags), { ...ctx, caop: { municipality: 'Aveiro' } }).appearanceVariant, undefined);
    assert.equal(classifyBuilding(feature({ ...tags, start_date: '2002' }), ctx).appearanceVariant, undefined);
  }
});

test('analytic periodic line filtering converges to the duty cycle over larger footprints', () => {
  const duty = 0.156;
  const variances = [.001, .06, .16, .28, .4, .5, 1, 3].map(footprint => {
    const values = Array.from({ length: 4096 }, (_, i) => periodicLine((i + .5) / 4096 - 1, duty / 2, footprint));
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    assert.ok(Math.abs(mean - duty) < 1e-5);
    return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  });
  assert.ok(variances.every((variance, i) => i === 0 || variance <= variances[i - 1]));
  assert.ok(variances[0] > .12 && variances.at(-1) < 1e-28);
  assert.equal(periodicLine(.27, duty / 2, 3, false), 0);
  assert.equal(periodicLine(.27, duty / 2, 3), duty);
});

test('flat roofs and far facades retain packed normals plus their dedicated appearance attributes', () => {
  const input = { buildings: [building({ roofShape: ROOF.NONE })] };
  const [near] = buildBuildings(input, { detail: 1 });
  const [far] = buildBuildings(input, { detail: 0 });
  assert.equal(far.key, 'bld.facade.far');
  assert.deepEqual(far.positions, near.positions);
  assert.deepEqual(far.indices, near.indices);
  const roof = buildBuildings({ buildings: [building({ roofShape: ROOF.FLAT })] })
    .find(mesh => mesh.key === 'bld.roof.flat');
  for (const mesh of [far, roof]) {
    assert.ok(mesh.normals instanceof Int8Array);
    assert.equal(mesh.uvs, undefined);
    assert.equal((mesh.positions.byteLength + mesh.normals.byteLength + mesh.colors.byteLength) /
      (mesh.positions.length / 3), 18);
  }
  assert.deepEqual(Object.keys(roof.attrs), ['aRoofFinish']);
  assert.ok(roof.attrs.aRoofFinish.array instanceof Uint16Array);
  assert.equal(roof.attrs.aRoofFinish.array.length, roof.positions.length / 3);
  assert.equal(Object.values(far.attrs).reduce((sum, { array }) => sum + array.byteLength, 0) /
    (far.positions.length / 3), 20);
  assert.ok(far.normals.every((normal, index) => Math.abs(normal / 127 - near.normals[index]) <= .5 / 127));
});

test('rural limewash overrides continue to work on frozen render tiles', () => {
  const rural = building({ name: 'Quinta das Vinhas', archetype: ARCH.RURAL_HOUSE });
  const tile = { buildings: [rural] };
  const styled = styleRuralBuildings(tile, BIOME.DOURO);
  assert.equal(styled.buildings[0].material, MAT.PLASTER);
  assert.equal(styled.buildings[0].facadeColor, 0xf0ebdc);
  Object.freeze(styled.buildings[0]);
  Object.freeze(styled.buildings);
  assert.deepEqual(buildBuildings(Object.freeze(styled)), buildBuildings({
    buildings: [building({ ...rural, material: MAT.PLASTER, facadeColor: 0xf0ebdc })],
  }));
  assert.equal(tile.buildings[0].facadeColor, -1);
});
