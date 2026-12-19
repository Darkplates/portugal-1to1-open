import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { pointPropModel } from '../../client/heritage/point-claims.js';
import { buildProps } from '../../client/props/build.js';
import { HERITAGE_MODELS, storkMaterial } from '../../client/props/heritage-models.js';
import { STORK_SUPPORT, WAYSIDE_SHRINE } from '../../client/props/heritage-placement.js';
import { Mesh } from '../../client/props/mesh.js';
import { ARCH, AREA, BF, LC, PT, RF, ROAD, ROOF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { decodeTile } from '../../shared/tilecodec.js';

function box(x, y, w, d) {
  return Float32Array.of(x, y, x + w, y, x + w, y + d, x, y + d);
}

function fixture(lon, lat, changes = {}) {
  const [e, n] = project(0, lon, lat);
  return { zone: 0, level: 0, size: 512, originX: e - 256, originY: n - 256, x: -65, y: -281,
    terrain: { n: 2, heights: Float32Array.of(17, 17, 17, 17) },
    points: [], roads: [], areas: [], buildings: [], ...changes };
}

const point = (id, kind, x, y, extra = {}) => ({ id, kind, x, y, z: 17, dir: 0, ...extra });
const road = (y, extra = {}) => ({ id: 1, cls: ROAD.RESIDENTIAL, width: 4, flags: 0,
  pts: Float32Array.of(0, y, 512, y), z: Float32Array.of(17, 17), ...extra });
const models = tile => buildProps(tile, { yards: false }).instances;
const find = (tile, model) => models(tile).find(group => group.model === model);
const nests = tile => find(tile, 'stork-nest');

test('heritage geometry retains real dimensions and fits the near/far triangle caps', t => {
  const results = {};
  for (const [name, build] of Object.entries(HERITAGE_MODELS)) {
    results[name] = [false, true].map(far => {
      const mesh = new Mesh();
      build(mesh, far);
      const h = Math.max(...mesh.positions.filter((_, i) => i % 3 === 1));
      const w = Math.max(...mesh.positions.filter((_, i) => i % 3 === 0)) * 2;
      if (name.startsWith('cross')) assert.ok(h >= 4 && h <= 6);
      if (name.startsWith('alminha')) {
        assert.ok(h >= 1.2 && h <= 2);
        assert.ok(new Set(mesh.colors).size >= 15, 'painted panel and frame tones');
      }
      if (name.startsWith('fountain')) assert.ok(w >= 3 && h > 2);
      if (name === 'stork-nest') assert.ok(w >= 1.35 && w <= 1.60);
      assert.ok(mesh.positions.length / 9 <= (far ? 168 : 500), name);
      return mesh.positions.length / 9;
    });
    assert.ok(results[name][0] > results[name][1]);
  }
  t.diagnostic(JSON.stringify(results));
});

test('mapped heritage points use local stone, baked ground and clear footprints', () => {
  const cross = point(7, PT.CROSS, 256, 256, { z: 42 });
  const shrine = point(8, WAYSIDE_SHRINE, 268, 256);
  const north = fixture(-8.263, 41.873, { points: [cross, shrine] });
  const south = fixture(-8.513, 38.373, { points: [cross, shrine] });
  assert.equal(find(north, 'cross').matrices[13], 17);
  assert.ok(find(north, 'alminha'));
  assert.ok(find(south, 'alminha-whitewash'));
  assert.match(models(south)[0].model, /^cross-(?:limestone|whitewash)$/);
  assert.ok(!find({ ...north, roads: [road(253.3)] }, 'cross'), 'the plinth reaches into the carriageway');
  assert.ok(find({ ...north, roads: [road(253.3, { flags: RF.TUNNEL })] }, 'cross'));
  assert.ok(!find({ ...north, buildings: [{ ring: box(256.7, 255, 6, 8) }] }, 'cross'));
  assert.deepEqual(models({ ...north, points: [] }), []);
  assert.deepEqual(models(north), models(north));
});

test('chafariz meets a close facade and projects its trough toward the open side', () => {
  const fountain = point(12, PT.FOUNTAIN, 256, 255);
  const wall = { ring: box(250, 256, 15, 13) };
  const urban = fixture(-9.141, 38.711, { points: [fountain], buildings: [wall] });
  const attached = find(urban, 'fountain-wall-limestone').matrices;
  assert.equal(attached[12], 256);
  assert.ok(Math.abs(attached[14] + 255.91) < .001);
  assert.ok(attached[10] < -.999, 'model -Z faces south');
  assert.ok(!find({ ...urban, roads: [road(254)] }, 'fountain-wall-limestone'));
  assert.ok(find({ ...urban, buildings: [],
    areas: [{ cls: AREA.PLAZA, rings: [box(244, 240, 26, 30)] }] }, 'fountain'));
  const rural = fixture(-7.4555, 39.4155, { points: [fountain] });
  assert.ok(find(rural, 'fountain-wall-limestone'));
  assert.ok(find({ ...rural, landcover: { n: 1, cls: Uint8Array.of(LC.PLAZA) } }, 'fountain'));
});

test('only fountains within the surveyed Viana radius get a landmark fallback batch', () => {
  const owner = 'chafariz-praca-da-rainha';
  const fountain = point(1354205976, PT.FOUNTAIN, 256, 256);
  const outside = point(12, PT.FOUNTAIN, 264, 256);
  const bench = point(13, PT.BENCH, 256, 265);
  const tile = fixture(-8.82824866, 41.69359869, {
    points: [fountain, outside, bench], landcover: { n: 1, cls: Uint8Array.of(LC.PLAZA) },
  });
  const model = pointPropModel(owner, 'fountain');
  const batches = models(tile);
  assert.equal(batches.find(batch => batch.model === model).matrices[12], fountain.x);
  assert.equal(batches.find(batch => batch.model === 'fountain').matrices[12], outside.x);
  assert.equal(batches.find(batch => batch.model === 'bench').matrices[12], bench.x);
  assert.deepEqual(tile.points, [fountain, outside, bench]);
  assert.ok(buildProps(tile, { detail: 0 }).instances.some(batch => batch.model === model + '@far'));
  assert.ok(!find({ ...tile, mock: true }, model));
  assert.ok(!find({ ...tile, zone: 1 }, model));
});

test('nests use a supported church perch, tall chimney or a mapped support with height', () => {
  const ids = Array.from({ length: 30 }, (_, i) => i + 1)
    .filter(id => hash32(id, 0x53544f52) < 0x80000000);
  const church = { id: 501, archetype: ARCH.CHURCH, name: 'Igreja', ring: box(230, 250, 20, 32),
    height: 12, groundZ: 17, roofShape: ROOF.GABLED, roofHeight: 2 };
  const tower = { ...church, id: ids[0], name: '', ring: box(250, 251, 5, 5), height: 16 };
  const chimney = { ...tower, id: ids[1], archetype: ARCH.GENERIC, name: 'Chaminé da fábrica',
    ring: box(290, 260, 2, 2), height: 22, roofShape: ROOF.FLAT };
  const pole = point(ids[2], STORK_SUPPORT, 270, 240, { attr: 1050 });
  const tile = fixture(-8.513, 38.373, { buildings: [church, chimney, tower], points: [pole] });
  const expected = [[252.5, 253.5, 33], [291, Math.fround(260.1), 39], [270, 240, 27.5]];
  const matrices = nests(tile).matrices;
  assert.equal(matrices.length, 48);
  for (const [x, y, z] of expected) {
    assert.ok([0, 16, 32].some(i => matrices[i + 12] === x && matrices[i + 13] === z && matrices[i + 14] === -y));
  }
  assert.deepEqual(find(tile, 'stork').matrices, matrices);
  assert.deepEqual(nests({ ...tile, buildings: [...tile.buildings].reverse() }).matrices, matrices);
  assert.equal(nests({ ...tile, roads: [road(240)] }).matrices.length, 32);
  assert.equal(nests({ ...tile, buildings: [church, { ...tower, flags: BF.LANDMARK }], points: [] }), undefined);
  assert.equal(nests({ ...tile, buildings: [church, { ...chimney, height: 9 }], points: [] }), undefined);
  assert.equal(nests({ ...tile, buildings: [{ ...chimney, roofShape: ROOF.NONE }], points: [] }), undefined);
  assert.equal(nests({ ...tile, buildings: [], points: [{ ...pole, attr: 0 }] }), undefined);
});

test('nest density is seeded and limited to the intended mainland regions', () => {
  const points = Array.from({ length: 100 }, (_, i) =>
    point(i + 100, STORK_SUPPORT, 40 + i % 10 * 40, 40 + Math.floor(i / 10) * 40, { attr: 1100 }));
  for (const [lon, lat, allowed] of [[-8.513, 38.373, true], [-8.7, 38.38, true],
    [-8.75, 38.51, true], [-8.68, 39.15, true], [-8.66, 37.14, true], [-7.84, 37.08, false],
    [-8.263, 41.873, false], [-16.91, 32.65, false]]) {
    const tile = fixture(lon, lat, { points, zone: lon < -12 ? 1 : 0 });
    const group = nests(tile);
    if (allowed) assert.ok(group.matrices.length / 16 >= 34 && group.matrices.length / 16 <= 67);
    else assert.equal(group, undefined);
  }
});

test('the stork material follows civil months without changing nest placement', () => {
  const settings = { date: new Date('2028-01-31T23:59:59Z') };
  const bird = storkMaterial({ visible: true }, settings);
  assert.equal(bird.visible, false);
  settings.date = new Date('2028-02-01T00:00:00Z');
  assert.equal(bird.visible, true);
  settings.date = new Date('2028-08-31T22:59:59Z');
  assert.equal(bird.visible, true);
  settings.date = new Date('2028-08-31T23:00:00Z');
  assert.equal(bird.visible, false, 'September begins at mainland local midnight');
});

const v10 = new URL('../../data/tiles-v10/', import.meta.url);
test('v10 Alcácer, Ponte de Lima and Castelo de Vide retain their mapped anchors', {
  skip: !existsSync(new URL('manifest.json', v10)) && 'Requires the national v10 bake',
}, () => {
  const load = path => decodeTile(gunzipSync(readFileSync(new URL(path, v10))));
  const alcacer = load('0/0/-65/-281.bin.gz');
  const nest = nests(alcacer).matrices;
  assert.equal(nest.length, 16);
  assert.ok(Math.abs(nest[13] - 63.71) < 0.01);
  const ponte = load('0/0/-74/455.bin.gz');
  const basin = find(ponte, 'fountain').matrices;
  assert.ok(Math.abs(basin[13] - 10.82) < 0.02);
  const vide = load('0/0/114/-55.bin.gz');
  const fountain = find(vide, 'fountain-wall-limestone').matrices;
  const source = vide.points.find(point => point.id === 3790482272);
  assert.ok(source);
  assert.ok(Math.hypot(fountain[12] - source.x, fountain[14] + source.y) <= 2);
});
