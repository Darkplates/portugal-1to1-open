import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildAreas } from '../../client/ground/areas.js';
import { createGroundMaterials } from '../../client/ground/materials.js';
import {
  CALCADA_GLSL, comercioLiozCoverage, patchIslandPaving, pavingCubeDetail, pavingSquareAt, pavingVisibility,
  PAVING_MOTIF, selectPavingPattern,
} from '../../client/ground/paving.js';
import { buildRoads } from '../../client/ground/roads.js';
import { pavingRegion, PAVING } from '../../client/ground/styles.js';
import { patchStreetPools } from '../../client/render/night-lighting.js';
import { AREA, PT, RF, ROAD, SURF, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';

function location(zone, lon, lat) {
  const [e, n] = project(zone, lon, lat);
  const [tx, ty] = tileOf(0, e, n);
  const tile = emptyTile(zone, 0, tx, ty);
  return { tile, e, n, x: e - tile.originX, y: n - tile.originY };
}

test('Rossio aliases and OSM IDs resolve to the same aligned wave field', () => {
  const { tile, e, n } = location(ZONE.MAINLAND, -9.13899, 38.71378);
  const region = pavingRegion(tile);
  for (const name of ['Rossio', 'Praça do Rossio', 'Praça Dom Pedro IV', 'PRAÇA D. PEDRO IV']) {
    assert.equal(selectPavingPattern(tile.zone, { name }, region), PAVING.ROSSIO);
  }
  assert.equal(selectPavingPattern(tile.zone, { id: 697238492 }, region), PAVING.ROSSIO);
  assert.equal(pavingSquareAt(tile.zone, e, n), PAVING.ROSSIO);
  assert.equal(pavingSquareAt(tile.zone, e + 180, n), undefined);
  assert.equal(selectPavingPattern(tile.zone, { name: 'Largo de Camões' }, region), PAVING.CAMOES);
  const porto = location(ZONE.MAINLAND, -8.611, 41.1456);
  assert.equal(selectPavingPattern(porto.tile.zone, { name: 'Praça do Rossio' }, pavingRegion(porto.tile)),
    PAVING.GRANITE);
});

test('the Madeira motifs are scoped to squares and the Ponta Delgada square keeps geometric inlay', () => {
  const { tile, e, n } = location(ZONE.MADEIRA, -16.9084, 32.6478);
  const region = pavingRegion(tile);
  assert.equal(selectPavingPattern(tile.zone, { id: 167241001, name: 'Rua dos Murças' }, region), PAVING.FUNCHAL);
  assert.equal(pavingSquareAt(tile.zone, e, n), undefined);
  for (const [id, east, north, motif] of [
    [137453100, -10386, -22458, PAVING_MOTIF.SCALE],
    [166855688, -10165, -22373, PAVING_MOTIF.CHEQUER],
    [167023099, -10318, -22448, PAVING_MOTIF.ROSETTE],
  ]) {
    assert.equal(selectPavingPattern(tile.zone, { id }, region), motif);
    assert.equal(pavingSquareAt(tile.zone, east, north), motif);
  }
  const azores = location(ZONE.AZORES_E, -25.66824, 37.73926);
  assert.equal(pavingSquareAt(azores.tile.zone, azores.e, azores.n), PAVING_MOTIF.DIAGONAL_BANDS);
  assert.equal(selectPavingPattern(azores.tile.zone, { id: 126832410 }, pavingRegion(azores.tile)),
    PAVING_MOTIF.DIAGONAL_BANDS);
});

test('all mapped paving controls keep their motifs by OSM ID and name', () => {
  const controls = [
    [0, PAVING.ROSSIO, [1317749306, 697238492],
      ['Rossio', 'Praça do Rossio', 'Praça Dom Pedro IV', 'Praça de Dom Pedro IV', 'Praça D. Pedro IV']],
    [0, PAVING.CAMOES, [97306179], ['Praça Luís de Camões', 'Largo de Camões', 'Largo Luís de Camões']],
    [0, PAVING.CHIADO, [], ['Largo do Chiado', 'Rua Garrett']],
    [0, PAVING.LIBERDADE, [], ['Avenida da Liberdade']],
    [0, PAVING.RESTAURADORES, [], ['Praça dos Restauradores', 'Restauradores']],
    [1, PAVING_MOTIF.ROSETTE, [167023099], ['Largo da Restauração']],
    [1, PAVING_MOTIF.SCALE, [137453100, 137503906], ['Placa Central da Avenida Arriaga']],
    [1, PAVING_MOTIF.CHEQUER, [166855688], ['Adro da Sé']],
    [4, PAVING_MOTIF.DIAGONAL_BANDS, [126832410, 88562193, 26711222],
      ['Praça Gonçalo Velho Cabral', 'Portas da Cidade']],
    [3, PAVING.RESTAURADORES, [234771884], ['Praça Velha']],
    [0, PAVING_MOTIF.COMERCIO, [677181958, -9423812, 189781497, 902191547],
      ['PRAÇA DO COMÉRCIO', 'Terreiro do Paço', 'Cais das Colunas']],
  ];
  for (const [zone, motif, ids, names] of controls) {
    const region = { lisbon: zone === 0, calcada: PAVING.DIAGONAL };
    for (const id of ids) assert.equal(selectPavingPattern(zone, { id }, region), motif, String(id));
    for (const name of names) assert.equal(selectPavingPattern(zone, { name }, region), motif, name);
  }
});

test('unmatched Lisbon plazas get a pale bordered field, with no border on a tile seam', () => {
  const { tile } = location(0, -9.1365, 38.7080);
  const area = { cls: AREA.PLAZA, rings: [[452, 60, 512, 60, 512, 110, 452, 110]] };
  assert.equal(selectPavingPattern(0, area, pavingRegion(tile)), PAVING_MOTIF.PLAIN);
  assert.equal(selectPavingPattern(0, area, { lisbon: false, calcada: PAVING.DIAGONAL }), PAVING_MOTIF.GRANITE_ROWS);
  const coimbra = location(0, -8.4294, 40.2092);
  assert.equal(selectPavingPattern(0, { ...area, name: 'Praça do Comércio' }, pavingRegion(coimbra.tile)),
    PAVING_MOTIF.GRANITE_ROWS);
  const [mesh] = buildAreas({ ...tile, areas: [area] });
  const { aPavingEdges, aGroundStyle } = mesh.attrs;
  assert.ok(aGroundStyle.array.every(id => id === PAVING_MOTIF.PLAIN));
  let border = 0, seam = 0;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i], y = -mesh.positions[i + 2], edge = aPavingEdges.array[i / 3 * 2];
    if (y === 60) { assert.equal(edge, -1); border++; }
    if (x === 512 && y > 68 && y < 102) { assert.equal(edge, -9); seam++; }
  }
  assert.ok(border > 0 && seam > 0);
});

test('Comércio lioz is resolved near the ground and loses contrast at two pixels per period', () => {
  const footprint = cycles => [cycles * 18 / (2 * 0.7071068), 0];
  for (const cycles of [0.002, 0.2, 0.35, 0.5, 0.75]) {
    const span = footprint(cycles), other = [0, span[0]];
    const crossing = comercioLiozCoverage(0, 0, span, other);
    const field = comercioLiozCoverage(0, 6, span, other);
    assert.ok(crossing >= field && crossing <= 1);
    assert.equal(crossing > field, pavingVisibility(cycles) > 0);
    if (cycles === 0.002) assert.ok(crossing > 0.999 && field < 1e-10);
    if (cycles >= 0.5) assert.ok(Math.abs(crossing - (1 - (1 - 0.42 / 18) ** 2)) < 1e-10);
  }
});

test('the v10 Comércio plate, border, arcade apron and quay emit the same world-aligned material style', t => {
  let tile;
  try {
    tile = decodeTile(gunzipSync(readFileSync('data/tiles-v10/0/0/-171/-208.bin.gz')));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return t.skip('v10 Comércio tile is unavailable');
  }
  for (const id of [677181958, -9423812, 189781497, 902191547]) {
    const area = tile.areas.find(area => area.id === id);
    assert.ok(area, String(id));
    const [mesh] = buildAreas({ ...tile, areas: [area] });
    assert.equal(mesh.key, 'gnd.calcada');
    assert.ok(mesh.attrs.aGroundStyle.array.every(style => style === PAVING_MOTIF.COMERCIO));
  }
  assert.equal(pavingSquareAt(0, -87274.3, -106182.3), PAVING_MOTIF.COMERCIO);
});

test('footway ribbons interpolating border distances keep their W83 light-pool attributes', () => {
  const { tile, x, y } = location(ZONE.MADEIRA, -16.9084, 32.6478);
  tile.terrain.heights.fill(4);
  tile.roads = [{
    id: 167241001, name: 'Rua dos Murças', cls: ROAD.PEDESTRIAN, flags: RF.LIT, surface: SURF.SETT,
    width: 4, pts: [x - 8, y, x + 8, y], z: [4, 4],
  }];
  tile.points = [{ kind: PT.STREET_LAMP, x, y: y + 3, z: 4, dir: 0, attr: 0, id: 2 }];
  const [ribbon] = buildRoads(tile);
  assert.equal(ribbon.key, 'gnd.calcada');
  const { aPavingEdges, aStreetPools } = ribbon.attrs;
  assert.equal(aPavingEdges.itemSize, 2);
  assert.equal(aPavingEdges.array.length, ribbon.positions.length / 3 * 2);
  assert.deepEqual([...aPavingEdges.array.slice(0, 4)], [0, 4, 4, 0]);
  assert.ok(aStreetPools.array.some(coordinate => coordinate > -32768));
});

test('stone and motif contrast fades monotonically to zero at the two-pixel limit', () => {
  let previous = 1;
  for (let i = 0; i <= 800; i++) {
    const cycles = i / 1000;
    const contrast = pavingVisibility(cycles);
    assert.ok(contrast >= 0 && contrast <= previous);
    if (cycles >= 0.5) assert.equal(contrast, 0);
    previous = contrast;
  }
  assert.equal(pavingVisibility(0.20), 1);
  assert.ok(pavingVisibility(0.35) > 0 && pavingVisibility(0.35) < 1);
});

function variance(values) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
}

test('Rossio basalt and limestone both show joints, with greater linear-light contrast on pale stone', t => {
  const gains = CALCADA_GLSL.match(/float gain = pebble \? 1\.0 : mix\(([\d.]+), ([\d.]+), ink\)/);
  assert.ok(gains);
  const [, paleGain, darkGain] = gains.map(Number);
  let resolvedVariance;
  for (const [px, py] of [[0.04, 0.04], [0.12, 0.27], [0.36, 0.18], [0.50, 0.31]]) {
    const basalt = [], limestone = [];
    for (let j = 0; j < 80; j++) for (let i = 0; i < 40; i++) {
      const tone = pavingCubeDetail((i + 0.5) / 40 - 4, (j + 0.5) / 40 - 2, px, py);
      basalt.push(0.086 * 0.945 + tone * darkGain);
      limestone.push(0.58 * 0.945 + tone * paleGain);
    }
    const dark = variance(basalt), cream = variance(limestone);
    resolvedVariance ??= dark;
    if (px < 0.50) {
      assert.ok(dark > 1e-8 && cream > 1e-8);
      assert.ok(cream > dark * 2);
      if (px === 0.36) assert.ok(dark < resolvedVariance * 0.45);
    } else {
      assert.ok(dark < 1e-8 && cream < 1e-8);
    }
    t.diagnostic(`${px} × ${py} cycles/pixel: dark ${dark.toExponential(3)}, cream ${cream.toExponential(3)}`);
  }
});

test('cube detail is continuous across tile boundaries and varies between tile interiors', () => {
  for (const [px, py] of [[0.05, 0.08], [0.15, 0.25]]) {
    let changed = 0;
    for (const x of [-500.02, -10.52, -0.07, 0.06, 0.49]) {
      for (const y of [-8192, 0, 8192, 16384]) {
        const before = pavingCubeDetail(x, y - 1e-6, px, py);
        const after = pavingCubeDetail(x, y + 1e-6, px, py);
        assert.ok(Math.abs(before - after) < 1e-5);
        if (Math.abs(after - pavingCubeDetail(x, y + 8192, px, py)) > 0.002) changed++;
      }
    }
    assert.ok(changed >= 8);
  }
});

test('the geographic paving and W83 hooks compile into the same material stage', () => {
  class Material { constructor(options) { Object.assign(this, options); } }
  class Value {}
  const THREE = {
    MeshStandardMaterial: Material, ShaderMaterial: Material,
    Color: Value, Vector2: Value, Vector3: Value, Vector4: Value, Matrix4: Value,
  };
  const player = { zone: ZONE.MADEIRA };
  const material = patchIslandPaving(createGroundMaterials({ THREE, player })['gnd.calcada'], player);
  const night = { value: 1 };
  patchStreetPools(material, night);
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>\n#include <project_vertex>',
    fragmentShader: '#include <color_fragment>\n#include <emissivemap_fragment>' };
  material.onBeforeCompile(shader);
  assert.deepEqual(material.defaultAttributeValues.aPavingEdges, [0, 0]);
  assert.match(shader.vertexShader, /vPavingEdges = aPavingEdges/);
  assert.match(shader.fragmentShader, /float pavingSquare\(/);
  assert.match(shader.fragmentShader, /pattern = floor\(pattern \+ 0\.5\)/);
  assert.match(shader.fragmentShader, /groundInterval\(edges\.x/);
  assert.match(shader.fragmentShader, /vStreetPools\.x > -3000\.0/);
  assert.equal(shader.uniforms.uStreetPoolNight, night);
  assert.equal(shader.uniforms.uIslandPavingZone.value, ZONE.MADEIRA);
  player.zone = ZONE.AZORES_E;
  assert.equal(shader.uniforms.uIslandPavingZone.value, ZONE.AZORES_E);
});

test('named v7 Rossio polygons keep their paving style on both sides of the tile boundaries', t => {
  const files = [[-172, -207], [-172, -206], [-171, -207], [-171, -206]];
  let tiles;
  try {
    tiles = files.map(([x, y]) => decodeTile(gunzipSync(readFileSync(`data/tiles-v7/0/0/${x}/${y}.bin.gz`))));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return t.skip('v7 Rossio tiles are unavailable');
  }
  for (const tile of tiles) {
    const area = tile.areas.find(area => area.id === 1317749306);
    assert.ok(area);
    const [mesh] = buildAreas({ ...tile, areas: [area] });
    assert.equal(mesh.key, 'gnd.calcada');
    assert.ok(mesh.attrs.aGroundStyle.array.every(id => id === PAVING.ROSSIO));
  }
});
