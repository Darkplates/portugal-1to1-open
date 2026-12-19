import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { LC, PT, TREE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { main } from '../../pipeline/enrich/run.mjs';
import { readLines } from '../../pipeline/enrich/io.js';
import { projectPoint } from '../../pipeline/enrich/spatial.js';
import { estimateCensus, NO_OVERRIDE } from '../../pipeline/enrich/thematic.js';
import { geoJsonCrs, readVectors } from '../../pipeline/enrich/vectors.js';
import { bucket, building, gpkg, polygon, square, tiff, vectors } from './fixtures.js';

const invoke = (...args) => main(args, () => {});
const execute = promisify(execFile);

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'w23-enrich-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function records(...path) {
  return Array.fromAsync(readLines(join(...path)));
}

test('BGRI joins W01 relations, holes and duplicated negative buckets through the native CLI', async t => {
  const dir = await workspace(t), features = join(dir, 'features'), out = join(dir, 'out');
  const stats = { N_EDIFICIOS_ANTES_1919: 5, N_EDIFICIOS_1919_1945: 1,
    N_EDIFICIOS_1OU2_PISOS: 3, N_EDIFICIOS_3OU4_PISOS: 4, N_EDIFICIOS_5OU_MAIS_PISOS: 2 };
  const input = gpkg(join(dir, 'census.gpkg'), {
    BGRI2021: [polygon([square(-100, -100, 200), square(20, 20, 10)], stats)],
  });
  const relation = building(-109, [square(-4, 2, 8), square(40, 4, 1)]);
  await bucket(features, '-1_0', [relation, relation]);
  await bucket(features, '0_0', [building(55, [square(22, 22, 3)]), relation, building(56, [[[12, 12], [13, 13]]])]);
  const { stdout } = await execute(process.execPath, ['pipeline/enrich/run.mjs', 'bgri',
    '--features', features, '--input', input, '--out', out]);
  const summary = JSON.parse(stdout);
  assert.equal(summary.matches, 2);
  assert.equal(summary.invalidFootprints, 1);
  const expected = [{ id: -109, epoch: 'before-1919', floorsEst: 4 }];
  assert.deepEqual(await records(out, '0', '-1_0.ndjson.gz'), expected);
  assert.deepEqual(await records(out, '0', '0_0.ndjson.gz'), expected);
  await assert.rejects(() => invoke('bgri', '--features', features, '--input', input, '--out', out), /already exists/);
});

test('BGRI uses published bins with suppression and preserves an independently available estimate', () => {
  const schema = { epochs: { old: 'before-1919', next: '1919-1945' }, floors: { low: 2, high: 5 } };
  assert.deepEqual(estimateCensus({ old: '2', NEXT: '2', low: 1, high: 7 }, schema),
    { epoch: '1919-1945', floorsEst: 5 });
  assert.deepEqual(estimateCensus({ old: 'x', next: 2, low: '2', high: '1' }, schema),
    { epoch: null, floorsEst: 2 });
  assert.equal(estimateCensus({ old: 0, next: 0, high: 'x', low: 0 }, schema), null);
  assert.equal(estimateCensus({ N_EDIFICIOS: 10 }), null);
  assert.deepEqual(estimateCensus({
    N_EDIFICIOS: 10, N_EDIFICIOS_3OU_MAIS_PISOS: 7, N_EDIFICIOS_5OU_MAIS_PISOS: 3,
  }), { epoch: null, floorsEst: 4 });
  assert.equal(estimateCensus({
    N_EDIFICIOS: 10, N_EDIFICIOS_3OU_MAIS_PISOS: 1, N_EDIFICIOS_5OU_MAIS_PISOS: 3,
  }), null);
});

test('BGRI joins a separate census synthesis CSV by statistical unit', async t => {
  const dir = await workspace(t), features = join(dir, 'features'), out = join(dir, 'out');
  const input = gpkg(join(dir, 'census-areas.gpkg'), {
    BGRI2021: [
      polygon([square(0, 0, 20)], { SubSeccao: '011' }),
      polygon([square(25, 0, 20)], { SubSeccao: '012' }),
    ],
  });
  const table = join(dir, 'synthesis.csv');
  await writeFile(table, '\uFEFFunit;epoch;floorsEst;comment\r\n"11";1919-1945;4;"with; separation"\r\n');
  await bucket(features, '0_0', [building(1, [square(1, 1, 2)]), building(2, [square(27, 1, 2)])]);
  const result = await invoke('bgri', '--input', input, '--stats', table, '--stats-key', 'unit',
    '--geometry-key', 'SubSeccao', '--features', features, '--out', out);
  assert.equal(result.matches, 1);
  assert.deepEqual(await records(out, '0', '0_0.ndjson.gz'), [{ id: 1, epoch: '1919-1945', floorsEst: 4 }]);
});

test('CAOP uses an interior representative in a courtyard footprint and joins municipality by code', async t => {
  const dir = await workspace(t), features = join(dir, 'features'), out = join(dir, 'out');
  const input = gpkg(join(dir, 'caop.gpkg'), {
    Freguesias: [polygon([square(0, 0, 100), square(40, 40, 20).reverse()],
      { Freguesia: 'Santa Maria', DTMNFR: 10506 })],
    Municipios: [polygon([square(-400, -400, 800)], { Nome: 'Aveiro', DTMN: '0105' })],
    Trocos: [polygon([square(0, 0, 1)], { Nome: 'Ignore' })],
  });
  await bucket(features, '0_0', [
    building(456, [square(30, 30, 40), square(40, 40, 20).reverse()]),
    building(457, [square(46, 46, 4)]),
  ]);
  const result = await invoke('caop', '--features', features, '--input', input, '--out', out);
  assert.equal(result.matches, 1);
  assert.deepEqual(await records(out, '0', '0_0.ndjson.gz'), [
    { id: 456, freguesia: 'Santa Maria', municipality: 'Aveiro', parishCode: '010506', municipalityCode: '0105' },
  ]);
});

test('CAOP projects an island input into the matching game zone', async t => {
  const dir = await workspace(t), features = join(dir, 'features'), out = join(dir, 'out');
  // EPSG:5016 central meridian, at the equator, keeps the inverse UTM offsets observable.
  const meridian = projectPoint(5016, [500000, 0]);
  assert.equal(meridian.zone, 1);
  const expected = project(1, -15, 0);
  assert.ok(Math.hypot(meridian.xy[0] - expected[0], meridian.xy[1] - expected[1]) < 1e-8);
  const [x, y] = project(1, -16.9, 32.65);
  const input = await vectors(dir, 'madeira', [
    polygon([square(-16.91, 32.64, 0.02)], { freguesia: 'Sé', municipio: 'Funchal', dtmnfr: '310308' }),
  ], 4326);
  const bx = Math.floor(x / 8192), by = Math.floor(y / 8192), cell = `${bx}_${by}`;
  await bucket(features, cell, [building(1, [square(x, y, 4)])], 1);
  await invoke('caop', '--features', features, '--input', input, '--zone', '1', '--out', out);
  assert.equal((await records(out, '1', cell + '.ndjson.gz'))[0].municipality, 'Funchal');
});

test('COS rasterizes native labels, holes and adjacent signed cells in south-to-north order', async t => {
  const dir = await workspace(t), out = join(dir, 'out');
  const input = gpkg(join(dir, 'cos.gpkg'), {
    COS2025: [
      polygon([square(-128, 0, 256, 192), square(0, 64, 64)], { cos25v1_n4_l: 'Florestas de sobreiro' }),
      polygon([square(0, 64, 64)], { cos25v1_n4_l: 'Olivais' }),
      polygon([square(64, 192, 64)], { cos25v1_n4_l: 'unknown' }),
    ],
  });
  const summary = await invoke('cos', '--input', input, '--out', out);
  assert.equal(summary.files, 2);
  assert.equal(summary.unclassified, 1);
  assert.equal(summary.bytes, 2 * 128 ** 2);
  const west = await readFile(join(out, '0', '-1_0.bin'));
  const east = await readFile(join(out, '0', '0_0.bin'));
  assert.equal(west[127], LC.CORK_OAK);
  assert.equal(east[0], LC.CORK_OAK);
  assert.equal(east[128], LC.OLIVE_GROVE);
  assert.equal(east[129], LC.CORK_OAK);
  assert.equal(east[3 * 128 + 1], NO_OVERRIDE);
});

test('LiDAR takes a paired median at native pixel centres and rejects insufficient coverage', async t => {
  const dir = await workspace(t), features = join(dir, 'features'), out = join(dir, 'out');
  const dsm = join(dir, 'dsm'), dtm = join(dir, 'terrain.tif');
  await mkdir(dsm);
  await Promise.all([
    tiff(join(dsm, 'west.tif'), { x: 0, y: 3, rows: [[18, 19], [17, 1000], [16, -9999]] }),
    tiff(join(dsm, 'east.tif'), { x: 2, y: 3, rows: [[20, 21], [20, 20], [20, 30]] }),
    tiff(dtm, { x: 0, y: 3, rows: [[10, 10, 10, 10], [10, 10, 10, 10], [10, 10, 10, 10]] }),
  ]);
  await bucket(features, '0_0', [
    building(70, [square(0, 0, 4, 3), square(1, 1, 1).reverse()]),
    building(71, [square(3, 0, 4, 3)]),
    building(72, [square(0, 0, 1, 2)]),
  ]);
  const result = await invoke('lidar', '--dsm', dsm, '--dtm', dtm, '--features', features, '--out', out);
  assert.equal(result.matches, 1);
  assert.deepEqual(await records(out, '0', '0_0.ndjson.gz'),
    [{ id: 70, height: 10, samples: 10, coverage: 0.9091 }]);
  const shifted = await tiff(join(dir, 'shifted.tif'), { x: 0.25, y: 3, rows: [[10, 10]] });
  await assert.rejects(() => invoke('lidar', '--dsm', dsm, '--dtm', shifted, '--features', features,
    '--out', join(dir, 'shifted')), /co-registered/);
});

test('Lisbon and Porto inventories map taxon names to TREE with stable safe IDs', async t => {
  const dir = await workspace(t);
  const point = (coordinates, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });
  const lisbon = await vectors(dir, 'lisbon', [
    point([-10.125, -17.25], { COD_SIG_NEW: 123, ESPECIE_VA: 'Jacarandá' }),
    point([-10.125, -17.25], { COD_SIG_NEW: 123, ESPECIE_VA: 'Jacaranda mimosifolia' }),
    point([0, -17], { COD_SIG_NEW: 456, ESPECIE_VA: null }),
  ]);
  const porto = await vectors(dir, 'porto', [
    point([-10.125, -17.25], { ID_ARVORE: 123, NOME_CIENTIFICO: 'Platanus × hispanica' }),
  ]);
  await invoke('trees', '--city', 'lisbon', '--input', lisbon, '--out', join(dir, 'l'));
  await invoke('trees', '--city', 'lisbon', '--input', lisbon, '--out', join(dir, 'll'));
  await invoke('trees', '--city', 'porto', '--input', porto, '--out', join(dir, 'p'));
  const [l] = await records(dir, 'l', '0', '-1_-1.ndjson.gz');
  const [p] = await records(dir, 'p', '0', '-1_-1.ndjson.gz');
  assert.equal(l.kind, PT.TREE);
  assert.equal(l.attr, TREE.JACARANDA);
  assert.equal(l.z, null);
  assert.equal(p.attr, TREE.PLANE);
  assert.ok(Number.isSafeInteger(l.id) && l.id < -(2 ** 48));
  assert.notEqual(l.id, p.id);
  assert.deepEqual(await readFile(join(dir, 'l', '0', '-1_-1.ndjson.gz')),
    await readFile(join(dir, 'll', '0', '-1_-1.ndjson.gz')));
  const [unknown] = await records(dir, 'l', '0', '0_-1.ndjson.gz');
  assert.equal(unknown.attr, TREE.BROADLEAF);
});

test('malformed provider and source files fail explicitly without publishing partial output', async t => {
  const dir = await workspace(t), features = join(dir, 'features'), out = join(dir, 'out');
  const inputs = await vectors(dir, 'bgri', [polygon([square(0, 0, 10)], { epoch: '1946-1960', floorsEst: 2 })]);
  await bucket(features, '0_0', [building(1, [square(1, 1, 2)])]);
  const corrupt = await bucket(features, '1_0', []);
  await writeFile(corrupt, Buffer.from('not gzip'));
  await assert.rejects(() => invoke('bgri', '--features', features, '--input', inputs, '--out', out), /header/);
  assert.ok(!(await readdir(dir)).some(name => name === 'out' || name.startsWith('.out-')));
  const multiLayer = gpkg(join(dir, 'layers.gpkg'), {
    First: [polygon([square(0, 0, 10)], { label: 'Forest' })],
    Second: [polygon([square(0, 0, 10)], { label: 'Forest' })],
  });
  await assert.rejects(() => Array.fromAsync(readVectors(multiLayer)), /Available: First, Second/);
  assert.equal((await Array.fromAsync(readVectors(multiLayer, { layer: 'Second' })))[0].crs, 3763);
  assert.equal(geoJsonCrs({ crs: { properties: { name: 'urn:ogc:def:crs:EPSG::3763' } } }), 3763);
});
