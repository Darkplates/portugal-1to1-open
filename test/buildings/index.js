import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ARCH, BF, LC, MAT, ROOF, STYLE, TREE, ZONE } from '../../shared/enums.js';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { hash32 as coreHash } from '../../shared/hash.js';
import { classifyBuilding, estimateLevels, hash32 } from '../../shared/archetypes.js';
import { defaultTreeSpecies, styleAt, styleAtLonLat, STYLE_PALETTES } from '../../shared/regions.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { createCatalogue } from '../../client/buildings/catalogue.js';
import { triangulatePolygon, turn } from '../../client/buildings/polygon.js';
import { PROFILES } from '../../client/buildings/appearance.js';
import { PATTERNS } from '../../client/decor/azulejo.js';
import { building, denseTile, sizes } from './fixture.js';
import './wave3.test.js';
import './wave4.test.js';
import './wave6.test.js';
import './wave8.test.js';
import './wave10.test.js';
import './wave18.test.js';
import './wall-clutter.test.js';

const centre = { zone: ZONE.MAINLAND, lon: -8.861, lat: 40.149, density: 12, sharedWallRatio: 0 };
const baixa = { ...centre, lon: -9.1386, lat: 38.7103, density: 80, sharedWallRatio: .63 };
const avenidas = { ...centre, lon: -9.1501, lat: 38.7394, density: 40 };
const porto = { ...centre, lon: -8.611, lat: 41.1426, density: 75 };
const algarve = { ...centre, lon: -7.839, lat: 37.027, density: 8 };
const ribatejo = { ...centre, lon: -8.687, lat: 39.2365, density: 7 };
const alentejo = { ...centre, lon: -7.38, lat: 38.443, density: 6 };
const costaNova = { ...centre, lon: -8.749, lat: 40.616, density: 22 };
const baseFeature = { id: -8492373921, rings: [[[0,0],[16,0],[16,9],[0,9]]], area: 144, perimeter: 50, centroid: [8, 4.5] };

const tagCases = [
  ['Pombaline block', { building: 'apartments', start_date: '~1755' }, ARCH.POMBALINE_BLOCK, baixa],
  ['Pombaline reconstruction range', { building: 'yes', start_date: '1756-1797' }, ARCH.POMBALINE_BLOCK, baixa],
  ['historic century in upper case', { building: 'apartments', start_date: 'C18' }, ARCH.HISTORIC_TOWNHOUSE, porto],
  ['Portuguese Roman century', { building: 'apartments', start_date: 'séc. XIX' }, ARCH.HISTORIC_TOWNHOUSE, porto],
  ['historic rectangular house', { building: 'house', start_date: '19th century' }, ARCH.HISTORIC_TOWNHOUSE, porto],
  ['modern late date in a range', { building: 'apartments', start_date: '1910–1981' }, ARCH.MODERN_APARTMENT, baixa],
  ['modern post-war Pombaline district', { building: 'apartments', start_date: '1984-05-10' }, ARCH.MODERN_APARTMENT, baixa],
  ['Art Deco apartment', { building: 'apartments', start_date: '1931' }, ARCH.ART_DECO_APARTMENT, avenidas],
  ['ordinary modern apartment', { building: 'apartments', 'building:levels': '6' }, ARCH.MODERN_APARTMENT],
  ['dormitory', { building: 'dormitory' }, ARCH.MODERN_APARTMENT],
  ['religious denomination with Christian chapel tag', { building: 'chapel', denomination: 'roman_catholic' }, ARCH.CHAPEL],
  ['church overriding small chapel heuristic', { building: 'church', amenity: 'place_of_worship' }, ARCH.CHURCH],
  ['worship use', { building: 'yes', amenity: 'place_of_worship', religion: 'christian' }, ARCH.CHURCH],
  ['synagogue', { building: 'synagogue' }, ARCH.CHURCH],
  ['religious institution', { building: 'yes', amenity: 'monastery' }, ARCH.MONASTERY],
  ['historic convent', { building: 'yes', historic: 'convent' }, ARCH.MONASTERY],
  ['historic castle', { building: 'yes', historic: 'castle' }, ARCH.FORTIFICATION],
  ['castle with palace morphology', { building: 'yes', historic: 'castle', castle_type: 'palace' }, ARCH.PALACE],
  ['manor', { building: 'manor' }, ARCH.PALACE],
  ['bunker', { building: 'bunker' }, ARCH.FORTIFICATION],
  ['old tower', { building: 'tower', historic: 'tower', start_date: 'c16' }, ARCH.FORTIFICATION],
  ['dated tower', { building: 'tower', historic: 'tower', start_date: '1997' }, ARCH.TOWER],
  ['windmill', { building: 'yes', man_made: 'windmill' }, ARCH.WINDMILL],
  ['ruined barn', { building: 'barn', ruins: 'yes' }, ARCH.RUIN],
  ['historic ruins', { building: 'yes', historic: 'ruins' }, ARCH.RUIN],
  ['negative ruins tag', { building: 'barn', ruins: 'no' }, ARCH.AGRICULTURAL],
  ['private parking shell', { building: 'garages' }, ARCH.GARAGE_SHED],
  ['open carport', { building: 'carport' }, ARCH.ROOF_ONLY],
  ['petrol canopy', { building: 'roof', amenity: 'fuel' }, ARCH.ROOF_ONLY],
  ['police station', { building: 'yes', amenity: 'police' }, ARCH.CIVIC],
  ['museum', { building: 'yes', tourism: 'museum' }, ARCH.CIVIC],
  ['market hall', { building: 'yes', amenity: 'marketplace' }, ARCH.MARKET_HALL],
  ['warehouse', { building: 'warehouse' }, ARCH.INDUSTRIAL_SHED],
  ['factory', { building: 'industrial' }, ARCH.INDUSTRIAL_SHED],
  ['farmhouse', { building: 'farm' }, ARCH.RURAL_HOUSE],
  ['Algarve low-density house', { building: 'house' }, ARCH.RURAL_HOUSE, algarve],
  ['Ribatejo low-density house', { building: 'house' }, ARCH.RURAL_HOUSE, ribatejo],
  ['Alentejo low-density house', { building: 'house' }, ARCH.RURAL_HOUSE, alentejo],
  ['terrace', { building: 'terrace' }, ARCH.TERRACED_HOUSE],
  ['shared-wall ratio', { building: 'yes' }, ARCH.TERRACED_HOUSE, { ...centre, sharedWallRatio: .60 }],
  ['unknown narrow dense terrace', { building: 'yes' }, ARCH.TERRACED_HOUSE, { ...centre, density: 65 }],
  ['house with Costa Nova material', { building: 'detached' }, ARCH.DETACHED_HOUSE, costaNova],
  ['office', { building: 'office' }, ARCH.CONTEMPORARY],
  ['glass curtain wall', { building: 'yes', 'building:material': 'glass' }, ARCH.CONTEMPORARY],
  ['tall geometry', { building: 'yes', height: '62 m' }, ARCH.TOWER],
  ['tall floor count', { building: 'apartments', 'building:levels': '16' }, ARCH.TOWER],
  ['supermarket POI', { building: 'yes', shop: 'supermarket' }, ARCH.RETAIL_BOX],
  ['small shop', { building: 'house', shop: 'newsagent' }, ARCH.DETACHED_HOUSE],
  ['hotel', { building: 'yes', tourism: 'hotel' }, ARCH.HOTEL],
  ['school', { building: 'yes', amenity: 'school' }, ARCH.SCHOOL],
  ['school typed as public', { building: 'public', amenity: 'school' }, ARCH.SCHOOL],
  ['hospital', { building: 'yes', amenity: 'hospital' }, ARCH.HOSPITAL],
  ['sports hall', { building: 'yes', leisure: 'sports_centre' }, ARCH.SPORTS_HALL],
  ['rail station', { building: 'yes', railway: 'station' }, ARCH.TRANSPORT],
  ['airport terminal', { building: 'yes', aeroway: 'terminal' }, ARCH.TRANSPORT],
  ['greenhouse', { building: 'greenhouse' }, ARCH.GREENHOUSE],
  ['kiosk building part', { 'building:part': 'kiosk' }, ARCH.KIOSK],
  ['generic footprint', { building: 'yes' }, ARCH.GENERIC],
];

test('OSM classification for distinct tag and morphology combinations', async t => {
  for (const [label, tags, expected, ctx = centre] of tagCases) {
    await t.test(label, () => {
      const shape = label === 'generic footprint' ? { area: 350 } :
        label === 'unknown narrow dense terrace' ? { rings: [[[0,0],[18,0],[18,8],[0,8]]], perimeter: 52 } : {};
      const result = classifyBuilding({ ...baseFeature, ...shape, tags }, ctx);
      assert.equal(result.archetype, expected);
      assert.ok(Number.isFinite(result.height) && result.height > 0);
      assert.ok(Number.isInteger(result.levels) && result.levels >= 0);
    });
  }
});

test('heights, roofs, explicit finishes, flags and deterministic seed', () => {
  const classify = (tags, ctx = baixa) => classifyBuilding({ ...baseFeature, tags }, ctx);
  const tag = classify({
    building: 'apartments', height: "43' 4\"", 'building:levels': 9, 'building:min_level': '1',
    'roof:shape': 'half-hipped', 'roof:height': '210 cm', 'roof:direction': 'WNW',
    'building:colour': ' DarkSlateGrey ', 'roof:colour': '#a54', 'building:material': 'granite',
    historic: 'yes', 'building:part': 'yes',
  }, { ...baixa, hasShops: true });
  assert.ok(Math.abs(tag.height - 13.208) < 1e-10);
  assert.equal(tag.levels, 9);
  assert.equal(tag.minHeight, 4.5);
  assert.equal(tag.roofShape, ROOF.HALF_HIPPED);
  assert.equal(tag.roofHeight, 2.1);
  assert.equal(tag.roofDirection, 292.5);
  assert.equal(tag.facadeColor, 0x2f4f4f);
  assert.equal(tag.roofColor, 0xaa5544);
  assert.equal(tag.material, MAT.GRANITE);
  assert.equal(tag.flags, BF.HISTORIC | BF.PART | BF.HAS_SHOPS);

  const levels = classify({ building: 'apartments', 'building:levels': '4', 'roof:shape': 'gabled', 'roof:levels': 1 });
  assert.ok(Math.abs(levels.height - (4.5 + 3 * 3.6 + 3.6 * .8)) < 1e-10);
  assert.equal(levels.levels, 4);
  assert.ok(!(levels.flags & BF.HEIGHT_ESTIMATED));
  assert.equal(classify({ height: '12,2m', min_height: '6.3', 'roof:shape': 'flat', 'roof:height': 9 }).minHeight, 6.3);
  assert.equal(classify({ 'roof:shape': 'flat', 'roof:height': 9 }).roofHeight, 0);
  assert.equal(classify({ 'roof:shape': 'gabled', 'roof:orientation': 'across' }).roofDirection, 90);
  assert.equal(classify({ 'roof:direction': '360°' }).roofDirection, 0);
  assert.equal(classify({ 'roof:direction': 'south-west' }).roofDirection, 225);
  assert.equal(classify({ 'roof:direction': 'bad' }).roofDirection, -1);
  assert.equal(classify({ 'building:colour': 'unknown;RebeccaPurple', 'roof:colour': '#00ff0088' }).facadeColor, 0x663399);
  assert.equal(classify({ 'roof:colour': '#00ff0088' }).roofColor, -1);
  assert.equal(classify({ building: 'detached' }, costaNova).material, MAT.WOOD);
  assert.ok(classify({ location: 'underground' }).flags & BF.UNDERGROUND);
  assert.ok(classify({ layer: '-1', tunnel: 'yes' }).flags & BF.UNDERGROUND);
  assert.ok(classify({ shop: 'bakery' }).flags & BF.HAS_SHOPS);
  assert.ok(!(classify({ shop: 'no' }).flags & BF.HAS_SHOPS));
  assert.ok(classify({ heritage: '2' }).flags & BF.HISTORIC);
  assert.ok(classify({}, { ...baixa, landmark: 'test' }).flags & BF.LANDMARK);
  assert.ok(classify({}, { ...baixa, outlineHasParts: true }).flags & BF.OUTLINE_HAS_PARTS);
  assert.ok(classify({ height: 'NaN', 'building:levels': 'Infinity' }).flags & BF.HEIGHT_ESTIMATED);
  assert.ok(classify({ building: 'roof' }).minHeight > 0);
  assert.equal(hash32, coreHash);
  assert.deepEqual(classify({ building: 'yes' }), classify({ building: 'yes' }));
  for (const archetype of Object.values(ARCH)) {
    assert.ok(estimateLevels(archetype, STYLE.BEIRA_SCHIST, 200, coreHash(archetype)) >= 1);
  }
});

test('named locations agree with their projected positions and regional palette', async t => {
  const points = [
    ['Rua Augusta', -9.1386, 38.7103, STYLE.LISBOA_BAIXA_CHIADO],
    ['Praça Luís de Camões', -9.1432, 38.7107, STYLE.LISBOA_BAIXA_CHIADO],
    ['Largo do Chafariz de Dentro', -9.1288, 38.7113, STYLE.LISBOA_ALFAMA_MOURARIA],
    ['Martim Moniz, east side', -9.1359, 38.7150, STYLE.LISBOA_ALFAMA_MOURARIA],
    ['Rua da Atalaia', -9.1458, 38.7120, STYLE.LISBOA_BAIRRO_ALTO],
    ['Saldanha', -9.1455, 38.7358, STYLE.LISBOA_AVENIDAS],
    ['Vasco da Gama Centre', -9.0985, 38.7673, STYLE.LISBOA_MODERN],
    ['Jerónimos', -9.2065, 38.6978, STYLE.BELEM],
    ['Belém Tower', -9.2159, 38.6916, STYLE.BELEM],
    ['Amadora', -9.2307, 38.7578, STYLE.SUBURBAN_GENERIC],
    ['Sé do Porto', -8.6111, 41.1428, STYLE.PORTO_HISTORIC],
    ['Casa da Música', -8.6307, 41.1589, STYLE.PORTO_MODERN],
    ['Coimbra University', -8.4255, 40.2074, STYLE.COIMBRA],
    ['Monsaraz', -7.3800, 38.4430, STYLE.ALENTEJO_WHITE],
    ['Évora cathedral', -7.9076, 38.5715, STYLE.EVORA_HISTORIC],
    ['Olhão', -7.8403, 37.0253, STYLE.ALGARVE],
    ['Funchal', -16.9087, 32.6498, STYLE.MADEIRA],
    ['Vila Baleira', -16.3337, 33.0604, STYLE.MADEIRA],
    ['Ponta Delgada', -25.6695, 37.7400, STYLE.AZORES],
    ['Angra do Heroísmo', -27.2206, 38.6555, STYLE.AZORES],
    ['Santa Cruz das Flores', -31.1310, 39.4542, STYLE.AZORES],
    ['Piódão', -7.8247, 40.2290, STYLE.BEIRA_SCHIST],
    ['Guarda', -7.2656, 40.5373, STYLE.BEIRA_GRANITE],
    ['Guimarães', -8.2945, 41.4426, STYLE.MINHO_GRANITE],
    ['Bragança', -6.7567, 41.8061, STYLE.TRAS_OS_MONTES],
    ['Figueira da Foz', -8.8600, 40.1500, STYLE.CENTRO_LITORAL],
    ['Santarém', -8.687, 39.2365, STYLE.OESTE_RIBATEJO],
    ['Aveiro', -8.6553, 40.6420, STYLE.AVEIRO_NOUVEAU],
    ['Costa Nova', -8.749, 40.616, STYLE.AVEIRO_NOUVEAU],
    ['Sintra', -9.3907, 38.7974, STYLE.SINTRA_ROMANTIC],
  ];
  for (const [name, lon, lat, style] of points) {
    await t.test(name, () => {
      const zone = zoneForLonLat(lon, lat);
      assert.equal(styleAtLonLat(lon, lat), style);
      assert.equal(styleAt(zone, ...project(zone, lon, lat)), style);
    });
  }
  assert.equal(styleAtLonLat(0, 0), STYLE.DEFAULT);
  assert.equal(styleAt(0, NaN, 0), STYLE.DEFAULT);
  assert.equal(styleAt(255, 0, 0), STYLE.DEFAULT);
  for (const style of Object.values(STYLE)) {
    assert.ok(STYLE_PALETTES[style].facadeColors.every(([color, weight]) => color >= 0 && color <= 0xffffff && weight > 0));
    assert.ok(STYLE_PALETTES[style].bayWidth > 0);
  }
  assert.equal(defaultTreeSpecies(STYLE.ALENTEJO_WHITE, LC.CORK_OAK), TREE.CORK_OAK);
  assert.equal(defaultTreeSpecies(STYLE.ALGARVE, LC.ORCHARD), TREE.ORANGE);
  assert.equal(defaultTreeSpecies(STYLE.MADEIRA, LC.FOREST_MIXED), TREE.LAUREL);
  assert.equal(defaultTreeSpecies(STYLE.CENTRO_LITORAL, LC.FOREST_CONIFER), TREE.MARITIME_PINE);
  assert.equal(defaultTreeSpecies(STYLE.LISBOA_AVENIDAS, LC.PARK), TREE.BROADLEAF);
});

function areaOf(triangulation) {
  assert.ok(triangulation);
  const { indices, points } = triangulation;
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const surface = turn(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]) / 2;
    assert.ok(surface > 0);
    area += surface;
  }
  return area;
}

test('ear clipping handles concavity, rotated rings and multiple holes', () => {
  const outer = [[-3,-3],[17,-3],[17,17],[9,17],[9,7],[6,7],[6,17],[-3,17],[-3,-3]];
  const first = [[-1,-1],[3,-1],[3,4],[-1,4]];
  const second = [[11,2],[15,2],[15,7],[11,7]];
  const third = [[0,9],[0,11],[3,11],[3,9]];
  const expected = 400 - 30 - 20 - 20 - 6;
  assert.equal(areaOf(triangulatePolygon(outer, [first, second, third])), expected);
  assert.equal(areaOf(triangulatePolygon(outer.slice().reverse(), [first.slice().reverse(), second, third])), expected);
  const rotate = ring => ring.map(([x, y]) => [-33 + (x * .8 - y * .6), 17 + (x * .6 + y * .8)]);
  assert.ok(Math.abs(areaOf(triangulatePolygon(rotate(outer), [first, second, third].map(rotate))) - expected) < 1e-7);
  assert.equal(triangulatePolygon([0,0,1,1,2,2]), null);
  assert.equal(triangulatePolygon([0,0,1,1,1,0,0,1]), null);
  assert.equal(triangulatePolygon([0,0,5,0,0,5], [[[1,1],[9,0],[1,2]]]), null);
  assert.equal(areaOf(triangulatePolygon([0,0,0,0,5,0,10,0,10,10,0,10,0,0])), 100);
});

function verifyBuffers(groups) {
  for (const { positions, normals, indices, uvs, attrs, colors } of groups) {
    assert.ok(positions instanceof Float32Array && indices instanceof Uint32Array);
    assert.equal(normals.length, positions.length);
    const vertexCount = positions.length / 3;
    if (normals instanceof Int8Array) assert.equal(uvs, undefined);
    else assert.equal(uvs.length, vertexCount * 2);
    if (colors) assert.equal(colors.length, vertexCount * 3);
    for (const { array, itemSize } of Object.values(attrs ?? {})) {
      assert.equal(array.length, vertexCount * itemSize);
      assert.ok(array.every(Number.isFinite));
    }
    assert.ok(positions.every(Number.isFinite) && normals.every(Number.isFinite) && (uvs?.every(Number.isFinite) ?? true));
    assert.ok(indices.every(index => index < vertexCount));
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
      const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
      const orientation = (uy * vz - uz * vy) * normals[a] + (uz * vx - ux * vz) * normals[a + 1] +
        (ux * vy - uy * vx) * normals[a + 2];
      assert.ok(orientation >= -1e-7, 'Triangle winding agrees with its normal');
    }
  }
}

function yValues(groups) {
  return groups.flatMap(mesh => Array.from(mesh.positions.filter((_, i) => i % 3 === 1)));
}

test('every roof shape has finite buffers and preserves measured elevation', async t => {
  for (const [name, roofShape] of Object.entries(ROOF)) {
    await t.test(name, () => {
      const ring = Float32Array.of(-12,-7,4,0,0,9,-16,2);
      const groups = buildBuildings({ buildings: [building({ ring, roofShape })] }, { detail: 1 });
      verifyBuffers(groups);
      const elevations = yValues(groups);
      assert.equal(Math.max(...elevations), 33);
      assert.equal(Math.min(...elevations), 17.5);
      if (roofShape === ROOF.NONE) assert.deepEqual(groups.map(mesh => mesh.key), ['bld.facade']);
      else if (roofShape === ROOF.FLAT) assert.ok(groups.find(mesh => mesh.key === 'bld.roof.flat'));
      else assert.ok(groups.find(mesh => mesh.key === 'bld.roof.tile'));
    });
  }
});

test('courtyards stay open, elevation and UVs use the tile contract', () => {
  const holes = [Float32Array.of(3,3,3,7,9,7,9,3)];
  const groups = buildBuildings({ level: 0, x: -18, y: -7, buildings: [building({ holes, minHeight: 4 })] });
  verifyBuffers(groups);
  const roof = groups.find(mesh => mesh.key === 'bld.roof.flat');
  const wall = groups.find(mesh => mesh.key === 'bld.facade');
  assert.ok(roof && wall);
  assert.equal(wall.indices.length / 3, 16);
  assert.equal(Math.min(...yValues(groups)), 24);
  assert.equal(Math.min(...wall.uvs.filter((_, i) => i % 2 === 1)), 4);
  assert.equal(Math.min(...wall.positions.filter((_, i) => i % 3 === 2)), -10);
  let deckArea = 0;
  for (let i = 0; i < roof.indices.length; i += 3) {
    const [a, b, c] = Array.from(roof.indices.slice(i, i + 3), index => index * 3);
    if (roof.normals[a + 1] !== 127) continue;
    const p = index => [roof.positions[index], -roof.positions[index + 2]];
    deckArea += turn(p(a), p(b), p(c)) * .5;
    const midpoint = [0, 1].map(axis => (p(a)[axis] + p(b)[axis] + p(c)[axis]) / 3);
    assert.ok(!(midpoint[0] > 3 && midpoint[0] < 9 && midpoint[1] > 3 && midpoint[1] < 7));
  }
  assert.equal(deckArea, 136);
});

test('invalid courtyards leave valid inner and outer walls intact', () => {
  const valid = [3,3,3,7,9,7,9,3];
  const invalid = [14,3,14,7,19,7,19,3];
  const withInvalid = buildBuildings({ buildings: [building({ holes: [invalid, valid] })] });
  const validOnly = buildBuildings({ buildings: [building({ holes: [valid] })] });
  assert.deepEqual(withInvalid, validOnly);
  assert.ok(yValues(validOnly).some(h => h > 32 && h < 33), 'The courtyard includes an inset deck');
});

test('LOD turns off openings, gates extras, separates glass and honors exclusion flags', () => {
  assert.deepEqual(buildBuildings({ buildings: [] }), []);
  const b = building({ style: STYLE.ALGARVE, roofShape: ROOF.FLAT, archetype: ARCH.MODERN_APARTMENT });
  const glass = building({ id: 2, archetype: ARCH.CONTEMPORARY, material: MAT.GLASS });
  for (const flags of [BF.LANDMARK, BF.OUTLINE_HAS_PARTS, BF.UNDERGROUND]) {
    assert.deepEqual(buildBuildings({ buildings: [building({ flags })] }), []);
  }
  assert.deepEqual(buildBuildings({ buildings: [
    building({ ring: [0,0,NaN,0,1,1] }), building({ height: Infinity }), building({ groundZ: 1e100 }),
  ] }), []);
  const plain = buildBuildings({ buildings: [b, glass] }, { detail: 0 });
  assert.ok(plain.every(mesh => mesh.key !== 'bld.detail' && mesh.key !== 'bld.glass'));
  assert.equal(plain[0].key, 'bld.facade.far');
  assert.ok(plain[0].attrs.aBldLightGrid.array instanceof Uint16Array);
  const detail = buildBuildings({ buildings: [b, glass] }, { detail: 2 });
  verifyBuffers(detail);
  assert.ok(detail.some(mesh => mesh.key === 'bld.glass'));
  assert.ok(detail.some(mesh => mesh.key === 'bld.detail'));
  assert.ok(detail.find(mesh => mesh.key === 'bld.roof.tile').attrs.aRoofDetail.array.every(Boolean));
  const far = buildBuildings({ buildings: [b, glass] }, { detail: 2, detailCenter: [2000, 0] });
  assert.ok(!far.some(mesh => mesh.key === 'bld.detail'));
  assert.ok(far.find(mesh => mesh.key === 'bld.roof.tile').attrs.aRoofDetail.array.every(value => value === 0));
  assert.deepEqual(plain, buildBuildings({ buildings: [b, glass] }, { detail: 0 }));
});

test('dense routed meshes fit the triangle, material and worker-transfer budgets', () => {
  const groups = buildBuildings(denseTile(), { detail: 1 });
  verifyBuffers(groups);
  const count = sizes(groups);
  assert.ok(count.triangles > 15_000 && count.triangles <= 120_000);
  assert.equal(count.groups, 4);
  const transfers = groups.flatMap(({ positions, normals, uvs, indices, colors, attrs }) =>
    [positions, normals, uvs, indices, colors, ...Object.values(attrs ?? {}).map(attr => attr.array)].filter(Boolean).map(array => array.buffer));
  const copy = structuredClone(groups, { transfer: transfers });
  assert.deepEqual(sizes(copy), count);
  assert.ok(transfers.every(buffer => buffer.byteLength === 0));
});

test('the preview catalogue builds every archetype and style at all three detail levels', t => {
  const buildings = createCatalogue(42);
  const combinations = new Set(buildings.map(b => b.style + '/' + b.archetype));
  assert.equal(combinations.size, Object.keys(ARCH).length * Object.keys(STYLE).length);
  const counts = [];
  for (const detail of [0, 1, 2]) {
    const groups = buildBuildings({ buildings }, { detail });
    verifyBuffers(groups);
    const result = sizes(groups);
    counts.push(result.triangles);
    t.diagnostic('Detail ' + detail + ': ' + JSON.stringify(result));
  }
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2]);
});

test('material entry point binds matching attributes, shared night uniform and standard shader hooks', async () => {
  const mockThree = `
    export class MeshStandardMaterial { constructor(props) { Object.assign(this, props); } }
    export class Color {
      constructor(value) { this.r = (value >> 16) / 255; this.g = ((value >> 8) & 255) / 255; this.b = (value & 255) / 255; }
      multiplyScalar(value) { this.r *= value; this.g *= value; this.b *= value; return this; }
    }
    export class DataTexture { constructor(data, width, height) { this.image = { data, width, height }; } }
  `;
  const mockURL = new URL('data:text/javascript,' + encodeURIComponent(mockThree)).href;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      return next(specifier === 'three' ? mockURL : specifier, context);
    },
  });
  let createBuildingMaterials;
  try {
    ({ createBuildingMaterials } = await import('../../client/buildings/materials.js'));
  } finally {
    hooks.deregister();
  }
  const uNight = { value: 0 };
  const ctx = { uniforms: { uNight } };
  const materials = createBuildingMaterials(ctx);
  const buffers = buildBuildings({ buildings: [building(), building({ id: 2, roofShape: ROOF.FLAT })] }, { detail: 2 });
  buffers.push(...buildBuildings({ buildings: [building()] }, { detail: 0 }));
  assert.equal(Object.keys(materials).length, 7);
  for (const [key, material] of Object.entries(materials)) {
    assert.equal(material.customProgramCacheKey(), key);
    if (!material.onBeforeCompile) continue;
    const shader = {
      vertexShader: 'void main() { #include <beginnormal_vertex>\n#include <begin_vertex> }',
      fragmentShader: `void main() {
        #include <color_fragment>
        #include <roughnessmap_fragment>
        #include <normal_fragment_maps>
        #include <emissivemap_fragment>
        #include <fog_fragment>
      }`,
      uniforms: {},
    };
    material.onBeforeCompile(shader);
    const attrs = buffers.find(mesh => mesh.key === (key === 'bld.glass' ? 'bld.facade' : key))?.attrs;
    for (const [, attribute] of shader.vertexShader.matchAll(/attribute\s+\w+\s+(\w+);/g)) assert.ok(attrs[attribute]);
    assert.match(shader.fragmentShader, /#include <fog_fragment>/);
    if (key === 'bld.roof.tile') assert.match(shader.fragmentShader, /bldGradient/);
    else if (key === 'bld.facade' || key === 'bld.glass') {
      assert.equal(shader.uniforms.uNight, uNight);
      assert.equal(shader.uniforms.uBldProfiles.value.image.height, PROFILES.length);
      assert.match(shader.vertexShader, /flat varying vec4 vBldIdentity;/);
      assert.match(shader.fragmentShader, /\(flags & 2\) != 0/);
      assert.match(shader.fragmentShader, /totalEmissiveRadiance \+= bld\.emission/);
      assert.equal(shader.uniforms.uBldAA.value, 1);
      assert.equal(shader.uniforms.uBldHasAtlas.value, 0);
      assert.equal(shader.uniforms.uBldAtlas.value, null);
      assert.match(shader.fragmentShader, /bldAzulejo\(vBldLegacyPaint/);
      const motif = { ...PATTERNS[0], uv: [0.125, 0.125, 0.25, 0.25] };
      const texture = {};
      ctx.services = { azulejo: { texture, patterns: [motif] } };
      assert.equal(shader.uniforms.uBldAtlas.value, texture);
      assert.equal(shader.uniforms.uBldHasAtlas.value, 1);
      assert.deepEqual([...shader.uniforms.uBldAtlasRects.value.slice(0, 4)], motif.uv);
      delete ctx.services;
      assert.equal(shader.uniforms.uBldHasAtlas.value, 0);
    } else if (key === 'bld.detail') {
      assert.match(shader.fragmentShader, /bldTrimTone\(diffuseColor\.rgb, vViewPosition\)/);
    } else {
      assert.match(shader.vertexShader, /objectNormal = normalize\(objectNormal\)/);
    }
  }
  const html = await readFile(new URL('../../client/buildings/preview.html', import.meta.url), 'utf8');
  assert.match(html, /three@0\.170\.0\/build\/three\.module\.js/);
  assert.match(html, /id="night"/);
  assert.match(html, /id="stats"/);
});
