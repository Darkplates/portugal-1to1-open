import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { LC, PT, RF, ROAD, TERRAIN_N, TREE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { buildProps } from '../../client/props/build.js';
import { CAR_MODELS, POINT_MODELS, TREE_MODELS } from '../../client/props/catalog.js';

import { LISBON_TREE_MIX } from '../../client/props/lisbon-trees.js';

const TREE_NAMES = new Set([...Object.values(TREE_MODELS), ...LISBON_TREE_MIX]);
const CAR_NAMES = new Set(CAR_MODELS);

function fixture(overrides = {}) {
  const size = overrides.size ?? 512;
  const [east, north] = project(0, -9.141, 38.711);
  return {
    zone: 0, level: 0, x: -220, y: -205, originX: east - 256, originY: north - 256, size,
    points: [], roads: [],
    landcover: { n: 128, cls: new Uint8Array(128 ** 2) },
    terrain: { n: TERRAIN_N, heights: new Float32Array(TERRAIN_N ** 2).fill(17) },
    ...overrides,
  };
}

function point(id, kind, x, y, z = 17, attr = 0, dir = -1) {
  return { id, kind, x, y, z, attr, dir };
}

function road(id, coordinates, options = {}) {
  return { id, cls: ROAD.RESIDENTIAL, width: 7.4, layer: 0, flags: 0,
    pts: Float32Array.from(coordinates), z: new Float32Array(coordinates.length / 2).fill(17),
    ...options };
}

function forModels(result, models) {
  return result.instances.filter(group => models.has(group.model.replace(/@far$/, '')));
}

function instances(groups) {
  return groups.reduce((sum, group) => sum + group.matrices.length / 16, 0);
}

function locations(groups) {
  const locations = [];
  for (const { matrices } of groups) {
    for (let i = 0; i < matrices.length; i += 16) {
      locations.push([matrices[i + 12], -matrices[i + 14], matrices[i + 13]]);
    }
  }
  return locations;
}

test('routes all supported points and uses finite tile-local column-major transforms', () => {
  const points = Object.values(TREE).map(attr => {
    const tree = point(1 + attr, PT.TREE, 240 + attr, 256, 21, attr);
    if (attr === TREE.JACARANDA) tree.tags = { genus: 'Jacaranda' };
    return tree;
  });
  for (const kind of Object.keys(POINT_MODELS).map(Number)) points.push(point(50 + kind, kind, 256, 251));
  points.push(point(100, PT.STREET_LAMP, 256, 256, 21, 0, 90),
    point(101, PT.STREET_LAMP, 256, 256, 21, 1),
    point(103, PT.PLACE_LABEL, 8, 8),
    point(104, PT.TREE, NaN, 4),
    point(105, PT.TREE, 4, Infinity),
    point(106, PT.TREE, 4, 4, 1e99),
    point(107, PT.TREE, 512, 16));

  const result = buildProps(fixture({ points }));
  assert.equal(instances(result.instances), Object.values(TREE).length + Object.keys(POINT_MODELS).length + 2);
  assert.equal(instances(forModels(result, TREE_NAMES)), Object.values(TREE).length);
  for (const name of new Set(Object.values(POINT_MODELS))) {
    const model = name === 'cross' ? 'cross-limestone' : name === 'kiosk' ? 'lisbon-kiosk' : name;
    assert.ok(result.instances.some(group => group.model === model), model);
  }
  const lamp = result.instances.find(group => group.model === 'lamp-ornate');
  assert.ok(lamp);
  assert.equal(lamp.matrices.length,32); // No facade to support a wall bracket.
  const modern = buildProps(fixture({ zone: 1, originX: 0, originY: 0,
    points: [point(102, PT.STREET_LAMP, 20, 20, 21, 0)] }));
  assert.equal(modern.instances[0].model, 'lamp-modern');
  assert.deepEqual(Array.from(lamp.matrices.slice(12, 16)), [256, 21, -256, 1]);
  assert.ok(lamp.matrices[8] < -0.95); // -Z model front faces east at 90 degrees.
  assert.ok(Math.abs(lamp.matrices[10]) < 1e-6);
  for (const { matrices } of result.instances) {
    assert.ok(matrices instanceof Float32Array);
    assert.ok(matrices.every(Number.isFinite));
  }
  assert.deepEqual(buildProps(fixture()), { instances: [] });
});

test('scatters only into vegetated cells and samples the inclusive terrain grid', () => {
  const size = 512;
  const n = 129;
  const heights = Float32Array.from({ length: n * n }, (_, index) =>
    12 + index % n * 0.5 + Math.floor(index / n) * 0.25);
  const tile = fixture({ size, terrain: { n, heights },
    points: [point(1, PT.TREE, 10, 10, 22, TREE.OLIVE)] });
  const classes = [LC.PARK, LC.FOREST_CONIFER, LC.FOREST_MIXED, LC.FOREST_BROADLEAF,
    LC.ORCHARD, LC.OLIVE_GROVE, LC.CORK_OAK, LC.EUCALYPTUS];
  for (let j = 0; j < 65; j++) {
    for (let i = 0; i < 128; i++) tile.landcover.cls[j * 128 + i] = classes[Math.floor(i / 16)];
  }
  tile.landcover.cls.fill(LC.SEA, 65 * 128);
  const groups = buildProps(tile).instances;
  const points = locations(groups);
  const classesSeen = new Set();
  for (const [x, y, z] of points) {
    if (x === 10 && y === 10) continue;
    assert.ok(x >= 0 && x < size && y >= 0 && y < 260);
    assert.ok(Math.abs(z - (12 + x / 8 + y / 16)) < 1e-5);
    assert.ok(!(x >= 8 && x < 12 && y >= 8 && y < 12));
    classesSeen.add(classes[Math.floor(x / 64)]);
  }
  assert.equal(classesSeen.size, classes.length);
  assert.ok(points.length > 1000);

  const corrupt = fixture({ terrain: { n: 2, heights: new Float32Array([0, NaN, 0, 1]) } });
  corrupt.landcover.cls.fill(LC.PARK);
  assert.deepEqual(buildProps(corrupt), { instances: [] });
});

test('parks on both sides, away from crossings, T-junctions and grade-separated segments', () => {
  const main = road(98, [18, 194, 198, 194, 297, 194, 494, 194], {
    z: Float32Array.from([17.9, 26.9, 31.85, 41.7]),
  });
  const cross = road(99, [140, 50, 140, 350], { cls: ROAD.PRIMARY, z: Float32Array.from([24, 24]) });
  const turn = road(100, [332, 194, 332, 350], { cls: ROAD.SECONDARY, z: Float32Array.from([34, 34]) });
  const overpass = road(101, [255, 120, 255, 400], {
    cls: ROAD.PRIMARY, flags: RF.BRIDGE, layer: 1, z: Float32Array.from([82, 82]),
  });
  const tile = fixture({ roads: [main, cross, turn, overpass] });
  const groups = forModels(buildProps(tile), CAR_NAMES);
  const points = locations(groups);
  assert.ok(points.length > 45);
  assert.ok(new Set(points.map(([, y]) => Math.sign(y - 194))).size === 2);
  assert.ok(points.some(([x]) => Math.abs(x - 255) < 10));
  for (const [x, y, z] of points) {
    assert.ok(Math.abs(Math.abs(y - 194) - 2.67) < 1e-4);
    assert.ok(Math.abs(z - (17 + x * 0.05 + 0.055)) < 1e-5);
    assert.ok(Math.abs(x - 140) >= 10.99);
    assert.ok(Math.abs(x - 332) >= 10.99);
  }
  for (const { matrices, colors } of groups) {
    assert.ok(colors instanceof Float32Array);
    assert.equal(colors.length, matrices.length / 16 * 3);
    assert.ok(colors.every(color => color > 0 && color <= 1));
  }

  for (const flags of [RF.BRIDGE, RF.TUNNEL, RF.TRAM_TRACKS, RF.AREA_EDGE]) {
    assert.equal(forModels(buildProps(fixture({ roads: [{ ...main, flags }] })), CAR_NAMES).length, 0);
  }
  const shallow = road(102, [269, 194, 481, 240.6], {
    cls: ROAD.SECONDARY, z: Float32Array.from([31.05, 41.05]),
  });
  const merge = locations(forModels(buildProps(fixture({ roads: [main, shallow] })), CAR_NAMES));
  assert.ok(merge.some(([x]) => x > 300 && x < 340));
  assert.ok(merge.every(([x]) => Math.abs(x - 269) >= 10.99));
  const tooNarrow = { ...main, width: 2.5 };
  assert.deepEqual(forModels(buildProps(fixture({ roads: [tooNarrow] })), CAR_NAMES), []);
  const broken = { ...main, pts: new Float32Array([3, 14, NaN, 14, 53, Infinity]) };
  assert.deepEqual(buildProps(fixture({ roads: [broken] })), { instances: [] });
});

function denseTile() {
  const tile = fixture();
  for (let i = 0; i < 1850; i++) {
    tile.points.push(point(i + 1, PT.TREE, (i * 13) % 512, (i * 67 + Math.floor(i / 512) * 17) % 512, 17, i % 17));
  }
  for (let i = 0; i < 250; i++) {
    tile.points.push(point(2000 + i, PT.BENCH, i * 2, 255));
  }
  tile.landcover.cls.fill(LC.FOREST_MIXED);
  for (let i = 0; i < 60; i++) {
    const y = 16 + i * 8;
    const coordinates = [];
    for (let x = 8; x <= 504; x += 8) coordinates.push(x, y);
    tile.roads.push(road(3000 + i, coordinates));
  }
  for (const x of [112, 256, 400]) {
    tile.roads.push(road(5000 + x, [x, 0, x, 512], { cls: ROAD.PRIMARY }));
  }
  return tile;
}

test('caps trees and cars, preferring valid mapped trees to generated ones', () => {
  const tile = denseTile();
  const result = buildProps(tile);
  assert.equal(instances(forModels(result, TREE_NAMES)), 6000);
  assert.equal(instances(forModels(result, CAR_NAMES)), 800);
  const surveyed = fixture({ points: Array.from({ length: 6020 }, (_, i) =>
    point(i, PT.TREE, i % 512, Math.floor(i / 512), 17, TREE.OLIVE)) });
  surveyed.landcover.cls.fill(LC.FOREST_MIXED);
  const capped = buildProps(surveyed).instances;
  assert.equal(capped.length, 1);
  assert.equal(capped[0].model, 'olive');
  assert.equal(instances(capped), 6000);
});

test('High and Ultra raise the mapped tree cap within the same instance batch', () => {
  const tile = fixture({ points: Array.from({ length: 24_001 }, (_, i) =>
    point(i, PT.TREE, i % 512, Math.floor(i / 512), 17, TREE.OLIVE)) });
  for (const [quality, cap] of [['low', 6000], ['medium', 6000], ['high', 12_000], ['ultra', 24_000]]) {
    const batches = buildProps(tile, { quality }).instances;
    assert.deepEqual(batches.map(batch => batch.model), ['olive']);
    assert.equal(instances(batches), cap);
  }
});

test('rebuilds deterministically and keeps placements between near and far detail', () => {
  const tile = denseTile();
  const near = buildProps(tile, { detail: 1 });
  const far = buildProps(tile, { detail: 0 });
  assert.deepEqual(buildProps(tile, { detail: 1 }), near);
  assert.deepEqual(far.instances.map(group => ({ ...group, model: group.model.slice(0, -4) })),
    near.instances);
  tile.level = 1;
  tile.points = [];
  const coarse = buildProps(tile);
  assert.ok(coarse.instances.length > 0);
  assert.ok(coarse.instances.every(group => group.model.endsWith('@far')));
  assert.equal(instances(forModels(coarse, CAR_NAMES)), 0);
  tile.level = 3;
  assert.deepEqual(buildProps(tile), { instances: [] });
});

test('dense synthetic L0 props build within 10 ms median', context => {
  const tile = denseTile();
  for (let run = 0; run < 16; run++) buildProps(tile, { detail: 1 });
  const samples = [];
  let result;
  for (let run = 0; run < 31; run++) {
    const start = performance.now();
    result = buildProps(tile, { detail: 1 });
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const median = samples[15];
  const p90 = samples[27];
  const bytes = result.instances.reduce((sum, group) =>
    sum + group.matrices.byteLength + (group.colors?.byteLength ?? 0), 0);
  context.diagnostic(`31 builds: median ${median.toFixed(2)} ms, p90 ${p90.toFixed(2)} ms; `
    + `${instances(result.instances)} props, ${result.instances.length} batches, ${bytes} bytes`);
  assert.ok(median <= 10, `dense tile median was ${median.toFixed(2)} ms`);
});
