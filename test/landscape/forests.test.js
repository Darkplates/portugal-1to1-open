import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { AERIAL_MODELS, build, CROWN_MODELS, MODEL, ROW, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { AERIAL_LOBES, aerialCrown, CROWN, crownColor, fanalParkWeight, visitForestCandidates } from '../../client/landscape/canopy.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { rectangle } from '../../client/landscape/preview-fixture.js';

const sites = [
  ['Sintra', 38.786, -9.388, 480, BIOME.DEFAULT, LC.FOREST_MIXED, COVER.HUMID_FOREST],
  ['Bussaco', 40.377, -8.368, 350, BIOME.BEIRAS, LC.FOREST_MIXED, COVER.HUMID_FOREST],
  ['Geres', 41.73, -8.15, 760, BIOME.MINHO, LC.FOREST_MIXED, COVER.HUMID_FOREST],
  ['Lousa', 40.08, -8.23, 660, BIOME.BEIRAS, LC.FOREST_BROADLEAF, COVER.HUMID_FOREST],
  ['Fanal', 32.815, -17.144, 1060, BIOME.MADEIRA, LC.FOREST_MIXED, COVER.LAUREL],
  ['Ribeiro Frio', 32.737, -16.889, 940, BIOME.MADEIRA, LC.FOREST_BROADLEAF, COVER.LAUREL],
  ['Tronqueira', 37.79657, -25.17038, 640, BIOME.AZORES, LC.FOREST_MIXED, COVER.CRYPTOMERIA],
  ['Serpa montado', 38.31, -7.53, 240, BIOME.ALENTEJO, LC.CORK_OAK, COVER.MONTADO],
  ['Pine', 39.77, -9.04, 100, BIOME.COAST, LC.FOREST_CONIFER, COVER.PINE],
  ['Eucalyptus', 39.77, -9.04, 100, BIOME.COAST, LC.EUCALYPTUS, COVER.EUCALYPTUS],
];

function fixture([, lat, lon, height, , lc], level = 0) {
  const zone = zoneForLonLat(lon, lat);
  const tile = emptyTile(zone, level, ...tileOf(level, ...project(zone, lon, lat)));
  tile.landcover.cls.fill(lc);
  tile.terrain.heights.fill(height);
  return tile;
}

const at = (data, x, n) => data.mask[4 * (Math.floor(n * data.side / data.size) * data.side +
  Math.floor(x * data.side / data.size)) + 1];
const named = (data, model) => data.groups.find(group => group.model === model)?.values ?? [];

function sampleForest(aerial, e, n, size) {
  const points = [];
  visitForestCandidates(0, e, n, size, aerial, (x, y) => points.push([e + x, n + y]));
  return points;
}

function spectralPower(points, kx, ky) {
  let real = 0, imaginary = 0;
  for (const [x, y] of points) {
    const phase = 2 * Math.PI * (x * kx + y * ky);
    real += Math.cos(phase);
    imaginary += Math.sin(phase);
  }
  return (real ** 2 + imaginary ** 2) / points.length;
}

test('forest spacing maintains density without directional Fourier peaks', t => {
  const size = 1920;
  for (const [aerial, nominal, cell] of [[true, 16, 12], [false, 10, 8]]) {
    const points = sampleForest(aerial, -3840, 1920, size);
    const expected = (size / nominal) ** 2;
    assert.ok(Math.abs(points.length / expected - 1) < 0.04);
    // Test both the old lattice and the new proposal grid, including diagonal peaks
    // and the first harmonic. A coherent row produces power proportional to N.
    let peak = 0;
    for (const period of [nominal, cell]) for (const harmonic of [1, 2]) {
      const step = harmonic / period;
      for (const [x, y] of [[step, 0], [0, step], [step, step], [step, -step]]) {
        peak = Math.max(peak, spectralPower(points, x, y));
      }
    }
    assert.ok(peak < 9);
    t.diagnostic(`${nominal} m layer: ${points.length}/${expected} candidates; peak ${peak.toFixed(2)}`);
  }
});

test('forest scatter yields the same world positions across a negative tile seam', () => {
  for (const aerial of [true, false]) {
    const e = -1536, n = -1024, size = 512;
    const keys = points => points.map(([x, y]) => `${x.toFixed(8)}/${y.toFixed(8)}`).sort();
    const split = keys([0, size].flatMap(dy => [0, size].flatMap(dx =>
      sampleForest(aerial, e + dx, n + dy, size))));
    assert.deepEqual(split, keys(sampleForest(aerial, e, n, 2 * size)));
    assert.equal(new Set(split).size, split.length);
  }
});

test('forest selection follows geography and baked cover at every terrain LOD', () => {
  for (const site of sites) {
    const [name, lat, lon, , biome, , expected] = site;
    for (const level of [0, 1, 2, 3]) {
      const tile = fixture(site, level), { data } = build(tile);
      const [e, n] = project(tile.zone, lon, lat);
      if (level === 0) assert.equal(data.biome, biome, name);
      assert.equal(at(data, e - data.originX, n - data.originY), expected, `${name}/L${level}`);
      if (level > 0) assert.equal(data.groups.length, 0);
    }
  }
});

test('optional OSM leaf and species hints preserve plantation rows and baked exclusions', () => {
  const tile = fixture(sites[0]);
  tile.landcover.cls.fill(LC.GRASS);
  const regions = [
    { id: 8, cls: AREA.FOREST, angleByte: 0, rings: [rectangle(115, 245, 180, 400), rectangle(115, 245, 24, 50)] },
    { id: 9, cls: AREA.FOREST, angleByte: 0, rings: [rectangle(370, 245, 185, 400)] },
  ];
  tile.areas = regions;
  tile.landscape = { byId: { 8: { natural: 'wood', leaf_type: 'needleleaved' },
    9: { landuse: 'forest', species: 'Eucalyptus globulus', leaf_type: 'broadleaved' } } };
  tile.landcover.cls[80 * 128 + 36] = LC.ROCK;
  tile.landcover.cls[80 * 128 + 37] = LC.WATER;
  const { data } = build(tile);
  assert.equal(at(data, 50, 180), COVER.PINE);
  assert.equal(at(data, 370, 245), COVER.EUCALYPTUS);
  assert.equal(at(data, 115, 245), COVER.GRASS);
  assert.equal(at(data, 146, 322), COVER.ROCK);
  assert.equal(at(data, 150, 322), COVER.NONE);
  for (const kind of [COVER.PINE, COVER.EUCALYPTUS]) {
    const [model, spacing, length] = ROW[kind];
    const trees = named(data, model);
    assert.ok(trees.length / STRIDE >= 800);
    assert.equal(trees[3], 0);
    for (let i = 0; i < trees.length; i += STRIDE) {
      const x = (tile.originX + trees[i]) / length, n = (trees[2] - trees[i + 2]) / spacing;
      assert.ok(Math.abs(x - Math.round(x)) < 0.00001);
      assert.ok(Math.abs(n - Math.round(n)) < 0.00001);
      assert.equal(trees[i + 7], kind);
    }
  }
});

test('Pena recovers mapped woodland under the park class and keeps clearings and paths', () => {
  const tile = fixture(sites[0]);
  tile.landcover.cls.fill(LC.PARK);
  tile.areas = [
    { id: 8, cls: AREA.PARK, name: 'Parque da Pena', rings: [rectangle(240, 240, 420, 400)] },
    { id: 9, cls: AREA.GRASS, name: 'Glade', rings: [rectangle(120, 110, 30, 40)] },
  ];
  tile.roads = [{ cls: ROAD.FOOTWAY, width: 3, pts: Float32Array.of(48, 200, 450, 200) }];
  const { data } = build(tile);
  assert.equal(at(data, 120, 110), COVER.NONE);
  assert.equal(at(data, 499, 250), COVER.NONE);
  assert.equal(at(data, 200, 110), COVER.HUMID_FOREST);
  for (const model of [MODEL.CANOPY, MODEL.TALL_TREE, MODEL.TREE_FERN]) {
    const values = named(data, model);
    assert.ok(values.length > 300);
    for (let i = 0; i < values.length; i += STRIDE) {
      const x = values[i], n = -values[i + 2];
      assert.ok(x < 450 && n < 440);
      assert.ok(x < 48 || x > 450 || Math.abs(n - 200) > 2);
      assert.equal(at(data, x, n), COVER.HUMID_FOREST);
    }
  }
});

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('forest crown lobes have continuous, outward normals and bounded changes in face slope', t => {
  const catalogue = modelData(), maxAngle = 78;
  for (const model of CROWN_MODELS) {
    const { positions, normals, parts } = catalogue[model];
    const byPosition = new Map(), edges = new Map(), distinct = new Set();
    let sharpest = 0;
    for (let i = 0; i < positions.length; i += 9) {
      if (parts[i / 3] !== 1) continue;
      const vertices = [i, i + 3, i + 6].map(k => positions.subarray(k, k + 3));
      const [x, y, z] = vertices[1].map((value, j) => value - vertices[0][j]);
      const [u, v, w] = vertices[2].map((value, j) => value - vertices[0][j]);
      const cross = [y * w - z * v, z * u - x * w, x * v - y * u];
      const length = Math.hypot(...cross);
      assert.ok(length > 0);
      const face = cross.map(value => value / length);
      for (let j = 0; j < 3; j++) {
        const key = vertices[j].join();
        const normal = normals.subarray(i + j * 3, i + j * 3 + 3);
        assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-6 && dot(normal, face) > 0);
        if (byPosition.has(key)) assert.deepEqual(normal, byPosition.get(key));
        byPosition.set(key, normal);
        distinct.add(normal.join());

        const edge = [key, vertices[(j + 1) % 3].join()].sort().join('|');
        const adjacent = edges.get(edge);
        if (adjacent) {
          const angle = Math.acos(Math.max(-1, Math.min(1, dot(face, adjacent)))) * 180 / Math.PI;
          sharpest = Math.max(sharpest, angle);
          edges.delete(edge);
        } else edges.set(edge, face);
      }
    }
    const label = Object.keys(MODEL)[model];
    assert.ok(distinct.size >= 16, label);
    assert.equal(edges.size, 0, label);
    assert.ok(sharpest < maxAngle, label);
    t.diagnostic(`${label}: ${distinct.size} distinct normals, ${sharpest.toFixed(2)}° maximum face angle`);
  }
  assert.equal(catalogue[MODEL.OAK].normals, undefined);
  assert.ok(catalogue[MODEL.MONTADO_OAK].normals.every(Number.isFinite));
});

test('forest palettes carry per-class hue, value variation and tall arboretum conifers', () => {
  const target = [0, 0, 0], middle = new Map();
  for (const species of Object.values(CROWN)) {
    const colors = Array.from({ length: 33 }, (_, i) => [...crownColor(species, i / 32, target)]);
    for (const [r, g, b] of colors) {
      assert.ok(r >= 0.02 && r <= 0.13);
      assert.ok(g > r && g > b && g >= 0.064 && g <= 0.20);
      assert.ok(b >= 0.035 && b <= 0.13);
    }
    const values = colors.map(([, g]) => g), hue = colors.map(([r, g]) => r / g);
    assert.ok(Math.max(...values) / Math.min(...values) > 1.3);
    assert.ok(Math.max(...hue) - Math.min(...hue) > 0.04);
    middle.set(species, colors[16]);
  }
  assert.ok(middle.get(CROWN.BROADLEAF)[1] > middle.get(CROWN.LAUREL)[1]);
  assert.ok(middle.get(CROWN.PINE)[1] < middle.get(CROWN.BROADLEAF)[1]);
  assert.ok(middle.get(CROWN.ARBORETUM_CONIFER)[1] <= middle.get(CROWN.PINE)[1]);
  assert.ok(middle.get(CROWN.EUCALYPTUS)[2] > 2 * middle.get(CROWN.BROADLEAF)[2]);
  assert.equal(aerialCrown(COVER.CRYPTOMERIA, 0.5, false), CROWN.CRYPTOMERIA);
  assert.equal(aerialCrown(COVER.EUCALYPTUS, 0.5, false), CROWN.EUCALYPTUS);

  for (const [site, expected] of [[sites[0], [CROWN.BROADLEAF, CROWN.PINE, CROWN.EUCALYPTUS, CROWN.ARBORETUM_CONIFER]],
    [sites[1], [CROWN.BROADLEAF, CROWN.PINE, CROWN.EUCALYPTUS, CROWN.ARBORETUM_CONIFER]],
    [sites[2], [CROWN.BROADLEAF, CROWN.PINE]], [sites[4], [CROWN.LAUREL]], [sites[7], []]]) {
    const { data } = build(fixture(site));
    const values = named(data, MODEL.CANOPY), species = new Set();
    for (let i = 0; i < values.length; i += STRIDE) {
      const id = values[i + 7];
      species.add(id);
      assert.ok(values[i + 9] >= 0 && values[i + 9] <= 1);
    }
    assert.deepEqual(species, new Set(expected), site[0]);
  }
  const { data } = build(fixture(sites[0]));
  const heights = new Map([...Object.values(CROWN)].map(species => [species, []]));
  const values = named(data, MODEL.CANOPY);
  for (let i = 0; i < values.length; i += STRIDE) heights.get(values[i + 7]).push(values[i + 5]);
  assert.ok(quantile(heights.get(CROWN.ARBORETUM_CONIFER), 0.5) > quantile(heights.get(CROWN.BROADLEAF), 0.9));
});

const quantile = (values, p) => values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * p)];

function treeDiameter(lobes, sx, sz, plantation) {
  if (!plantation) return 2 * Math.sqrt(sx * sz * Math.max(...lobes.map(([, , , rx, , rz]) => rx * rz)));
  // Plantation crowns are closer to a single silhouette. Measure the span of
  // the joined lobes, whose smaller constituent branches overlap at this LOD.
  const span = (axis, radius) => Math.max(...lobes.map(lobe => lobe[axis] + lobe[radius])) -
    Math.min(...lobes.map(lobe => lobe[axis] - lobe[radius]));
  return Math.sqrt(span(0, 3) * sx * span(2, 5) * sz);
}

test('aerial lobes are at species scale with broad size variation and a matched near silhouette', t => {
  const catalogue = modelData(), near = QUALITY.high.forestNear;
  const cases = [
    [CROWN.BROADLEAF, MODEL.TALL_TREE, [0, 1, 2, 3], 9, 13],
    [CROWN.LAUREL, MODEL.TALL_TREE, [5], 9, 14],
    [CROWN.PINE, MODEL.PINE, [8], 7, 10],
    [CROWN.CRYPTOMERIA, MODEL.CRYPTOMERIA, [6], 5, 8],
    [CROWN.EUCALYPTUS, MODEL.EUCALYPTUS, [9], 6, 9],
    [CROWN.ARBORETUM_CONIFER, MODEL.CRYPTOMERIA, [0, 1], 7, 11],
  ];
  for (const [species, model, indices, min, max] of cases) {
    const [radius, aspect] = AERIAL_LOBES[species];
    const widths = [], nearWidths = [], edgeNear = [], edgeAir = [];
    for (const index of indices) {
      const tile = fixture(sites[index]), { data } = build(tile), [, , , h] = sites[index];
      const e = data.originX + 256, n = data.originY + 256;
      const crowns = named(data, MODEL.CANOPY);
      for (let i = 0; i < crowns.length; i += STRIDE) {
        if (crowns[i + 7] !== species) continue;
        widths.push(2 * radius * Math.sqrt(crowns[i + 4] * crowns[i + 6]));
      }
      const trees = named(data, model), planted = Boolean(ROW[sites[index][6]]);
      for (let i = 0; i < trees.length; i += STRIDE) {
        nearWidths.push(treeDiameter(catalogue[model].lobes, trees[i + 4], trees[i + 6], planted));
      }
      for (const height of [0, 50, 85, 100, 110]) {
        const plan = planScatter([data], { zone: tile.zone, e, n, h: h + height }, 'high', catalogue);
        const range = ({ x, n: y }) => Math.hypot(x - e, y - n, height);
        for (const item of plan.groups[model]) {
          if (range(item) < near * 0.85) continue;
          const { values, i } = item;
          edgeNear.push(treeDiameter(catalogue[model].lobes, values[i + 4], values[i + 6], planted));
        }
        for (const group of [plan.groups[MODEL.CANOPY], plan.groups[MODEL.CANOPY_DETAIL]]) {
          for (const item of group) {
            const { values, i } = item;
            if (values[i + 7] !== species || range(item) > near * 1.15) continue;
            edgeAir.push(2 * radius * Math.sqrt(values[i + 4] * values[i + 6]));
          }
        }
      }
    }
    const name = Object.keys(CROWN)[species];
    const percentiles = [0.10, 0.50, 0.90].map(p => quantile(widths, p));
    const [p10, p50, p90] = percentiles;
    const near50 = quantile(edgeNear, 0.5), aerial50 = quantile(edgeAir, 0.5);
    const ratio = near50 / aerial50;
    t.diagnostic(`${name}: ${percentiles.map(x => x.toFixed(2)).join('/')} m p10/50/90; ` +
      `aspect ${aspect}; edge p50 ${near50?.toFixed(2)}/${aerial50?.toFixed(2)} m (${ratio.toFixed(3)}); ` +
      `edge counts ${edgeNear.length}/${edgeAir.length}, near whole-tile p50 ${quantile(nearWidths, 0.5).toFixed(2)} m`);
    assert.ok(p50 >= min && p50 <= max, name);
    assert.ok(p90 / p10 >= 1.80, name);
    assert.ok(aspect <= (species === CROWN.PINE ? 1.9 : 1.6), name);
    assert.ok(edgeNear.length >= 10 && edgeAir.length >= 10 && ratio >= 0.8 && ratio <= 1.25, name);
  }
});

test('Fanal park til have tree-sized crowns and share both LOD stems', t => {
  const tile = fixture(sites[4]), { data } = build(tile), catalogue = modelData();
  const crowns = named(data, MODEL.CANOPY), til = named(data, MODEL.TIL), widths = [];
  assert.ok(crowns.length / STRIDE < 0.55 * (512 / 16) ** 2);
  assert.equal(til.length, crowns.length);
  for (let i = 0; i < til.length; i += STRIDE) {
    assert.deepEqual(til.slice(i, i + 7), crowns.slice(i, i + 7));
    if (fanalParkWeight(tile.zone, tile.originX + crowns[i], tile.originY - crowns[i + 2]) <= 0.05) continue;
    widths.push(treeDiameter(catalogue[MODEL.LAUREL_DOME].lobes, crowns[i + 4], crowns[i + 6], true));
  }
  const percentiles = [0.10, 0.50, 0.90].map(p => quantile(widths, p));
  t.diagnostic(`Fanal park: ${percentiles.map(x => x.toFixed(2)).join('/')} m p10/50/90, ${widths.length} shared stems`);
  assert.ok(percentiles[1] > 10 && percentiles[1] < 18 && percentiles[2] < 25);
  assert.equal(named(data, MODEL.TALL_TREE).length, 0);
});

test('Arrabida hands the mapped broadleaf and scrub cover to the terrain without aerial envelopes', () => {
  const tile = fixture(['Arrabida', 38.475, -8.981, 120, BIOME.COAST, LC.FOREST_BROADLEAF]);
  tile.landcover.cls[0] = LC.SEA;
  tile.landcover.cls[1] = LC.SCRUB;
  tile.landcover.cls[2] = LC.ROAD_SURFACE;
  const { data } = build(tile), catalogue = modelData();
  assert.equal(named(data, MODEL.CANOPY).length, 0);
  assert.equal(named(data, MODEL.TALL_TREE).length, 0);
  assert.deepEqual([data.mask[1], data.mask[5], data.mask[9], data.mask[13]],
    [COVER.NONE, COVER.SCRUB, COVER.NONE, COVER.FOREST]);
  const observer = { zone: tile.zone, e: tile.originX + 256, n: tile.originY + 256, h: 235 };
  const { groups } = planScatter([data], observer, 'high', catalogue);
  assert.equal(groups[MODEL.MAQUIS_CANOPY].length + groups[MODEL.MAQUIS_CANOPY_DETAIL].length, 0);
});

test('aerial silhouette uses sixteen segments per ring in the foreground and staggered rings at distance', () => {
  const catalogue = modelData();
  for (const [model, ringCount, ringSegments] of [[MODEL.CANOPY, 2, 7], [MODEL.CANOPY_DETAIL, 4, 16]]) {
    const { positions, tris } = catalogue[model], rings = new Map();
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = positions.subarray(i, i + 3);
      if (x === 0 && z === 0) continue;
      if (!rings.has(y)) rings.set(y, new Set());
      rings.get(y).add(Math.atan2(z / 0.57, x / 0.59));
    }
    const levels = [...rings].sort(([a], [b]) => a - b).map(([, ring]) => ring);
    assert.equal(levels.length, ringCount);
    assert.ok(levels.every(ring => ring.size === ringSegments));
    for (let j = 1; j < levels.length; j++) {
      for (const angle of levels[j]) assert.ok([...levels[j - 1]].every(other => Math.abs(angle - other) > 0.1));
    }
    assert.equal(tris, 2 * ringCount * ringSegments);
  }
});

test('Fanal aerial laurels use grouped domes, contact shade and the original til stem positions', () => {
  const tile = fixture(sites[4]);
  const { data } = build(tile), catalogue = modelData();
  const observer = { zone: tile.zone, e: tile.originX + 256, n: tile.originY + 256, h: 1250 };
  const plan = planScatter([data], observer, 'high', catalogue);
  const domes = plan.groups[MODEL.LAUREL_DOME];
  assert.ok(domes.length > 30);
  assert.ok(plan.triangles < 300_000); // Rebased to quality-budgets policy (W355 tiers1)
  assert.ok(catalogue[MODEL.LAUREL_DOME].tris <= 84);
  const { positions, normals, colors } = catalogue[MODEL.LAUREL_DOME];
  const top = [], bright = [];
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i + 1] > 0.6 && normals[i + 1] > 0.2) bright.push(colors[i]);
    if (normals[i + 1] > 0.999 && positions[i + 1] > 0.75) top.push(positions[i + 1]);
  }
  assert.equal(new Set(top).size, 2, 'two distinct crown summits');
  assert.ok(Math.max(...bright) - Math.min(...bright) > 0.25, 'contact shade is visible from overhead');
  const til = named(data, MODEL.TIL);
  for (const { i, values } of domes) assert.deepEqual(values.slice(i, i + 7), til.slice(i, i + 7));
});

test('Serpa montado retains its Wave 12 oak density and emits no closed crowns', () => {
  const { data } = build(fixture(sites[7]));
  const oaks = named(data, MODEL.OAK);
  // One small tile can straddle a glade. The real multi-tile mean is
  // checked separately against the old placements.
  assert.ok(oaks.length / STRIDE > 320 && oaks.length / STRIDE < 500);
  assert.equal(named(data, MODEL.CANOPY).length, 0);
  assert.equal(named(data, MODEL.TIL).length, 0);
});

// Rasterise submitted top-view foliage triangles, including gaps and overlaps.
// The terrain's distant colour treatment is deliberately excluded from the count.
function coverage(plan, catalogue, originX, originY, models) {
  const side = 256, step = 2, pixels = new Uint8Array(side ** 2);
  for (const model of models) for (const { values, i, x, n } of plan.groups[model]) {
    const { positions, parts } = catalogue[model];
    const c = Math.cos(values[i + 3]), s = Math.sin(values[i + 3]);
    const sx = values[i + 4], sz = values[i + 6];
    for (let j = 0; j < positions.length; j += 9) {
      if (parts[j / 3] !== 1) continue;
      const tri = [j, j + 3, j + 6].map(k => {
        const u = positions[k] * sx, v = positions[k + 2] * sz;
        return [(x - originX + c * u + s * v) / step, (n - originY + s * u - c * v) / step];
      });
      const [[a, b], [c0, d], [e, f]] = tri;
      const determinant = (c0 - a) * (f - b) - (d - b) * (e - a);
      if (Math.abs(determinant) < 1e-8) continue;
      for (let row = Math.max(0, Math.floor(Math.min(b, d, f))); row < Math.min(side, Math.ceil(Math.max(b, d, f))); row++) {
        for (let col = Math.max(0, Math.floor(Math.min(a, c0, e))); col < Math.min(side, Math.ceil(Math.max(a, c0, e))); col++) {
          const dx = col + 0.5 - a, dy = row + 0.5 - b;
          const u = (dx * (f - b) - dy * (e - a)) / determinant;
          const v = ((c0 - a) * dy - (d - b) * dx) / determinant;
          if (u >= 0 && v >= 0 && u + v <= 1) pixels[row * side + col] = 1;
        }
      }
    }
  }
  return pixels.reduce((sum, pixel) => sum + pixel, 0) / pixels.length;
}

test('submitted crowns cover closed stands and leave space between trees at Fanal and Serpa', t => {
  const catalogue = modelData();
  for (const site of sites) {
    const tile = fixture(site), { data } = build(tile), montado = site[6] === COVER.MONTADO;
    const observer = { zone: tile.zone, e: tile.originX + 256, n: tile.originY + 256, h: site[3] + 240 };
    const plan = planScatter([data], observer, 'high', catalogue);
    const fraction = coverage(plan, catalogue, tile.originX, tile.originY, montado ? [MODEL.MONTADO_OAK] : AERIAL_MODELS);
    t.diagnostic(`${site[0]}: ${(fraction * 100).toFixed(2)}% 3D crown footprint`);
    if (montado) assert.ok(fraction > 0 && fraction < 0.35, site[0]);
    else if (site[0] === 'Fanal') assert.ok(fraction > 0.04 && fraction < 0.30, site[0]);
    else assert.ok(fraction > 0.80, site[0]);
  }
});

test('continuous forest uses both distance LODs and stays within the scene and tile budgets', t => {
  const tile = fixture(sites[0]), catalogue = modelData(), e = tile.originX + 256, n = tile.originY + 256;
  const ring = Array.from({ length: 25 }, (_, i) => build({ ...tile,
    originX: tile.originX + (i % 5 - 2) * 512, originY: tile.originY + (Math.floor(i / 5) - 2) * 512,
  }).data);
  for (const data of ring) {
    assert.ok(data.groups.reduce((sum, { values }) => sum + values.length / STRIDE, 0) <= TILE_INSTANCE_LIMIT);
  }
  for (const [quality, { budget }] of Object.entries(QUALITY)) {
    const near = planScatter(ring, { zone: 0, e, n, h: 482 }, quality, catalogue);
    const air = planScatter(ring, { zone: 0, e, n, h: 720 }, quality, catalogue);
    for (const plan of [near, air]) {
      assert.ok(plan.draws <= 25 && plan.triangles <= budget);
      assert.equal(plan.triangles, plan.groups.reduce((sum, group, i) => sum + group.length * catalogue[i].tris, 0));
      assert.ok([...AERIAL_MODELS].reduce((sum, model) => sum + plan.groups[model].length, 0) > 100);
      assert.ok(plan.groups[MODEL.CANOPY_DETAIL].length *
        (catalogue[MODEL.CANOPY_DETAIL].tris - catalogue[MODEL.CANOPY].tris) <= budget * 0.12);
    }
    assert.ok(near.groups[MODEL.TALL_TREE].length > 10);
    assert.ok(air.draws <= AERIAL_MODELS.size);
    t.diagnostic(`${quality}: ${near.draws} draws / ${near.triangles} tris near, ${air.draws} / ${air.triangles} aerial`);
  }
});

const v7 = 'data/tiles-v7';
test('Sintra v7 flyovers keep distant coverage and fit the High triangle and draw caps', {
  skip: !existsSync(v7 + '/manifest.json') && 'Optional national v7 bake is unavailable',
}, t => {
  for (const [height, minCrowns] of [[540, 3100], [600, 4300]]) {
    const { scatter, props, species } = JSON.parse(execFileSync(process.execPath,
      ['client/landscape/forest-audit.mjs', v7, 'high', 'sintra', String(height)], { encoding: 'utf8' }));
    assert.ok(scatter.triangles <= QUALITY.high.budget);
    assert.ok(scatter.draws + props.draws <= Math.floor(23 * 1.30));
    const rounded = (scatter.batches.CANOPY_DETAIL ?? 0) + (scatter.batches.SINTRA_CANOPY ?? 0);
    assert.ok(scatter.batches.CANOPY + rounded >= minCrowns);
    assert.ok(rounded >= 125);
    assert.ok(species.ARBORETUM_CONIFER > 0);
    t.diagnostic(`${height} m: ${scatter.draws + props.draws} combined draws; ${scatter.triangles} landscape triangles`);
  }
});

test('decoded v7 forests use the aerial classes at the documented controls', {
  skip: !existsSync(v7 + '/manifest.json') && 'Optional national v7 bake is unavailable',
}, () => {
  for (const [name, lat, lon, , biome, , expected] of sites.slice(0, 8)) {
    const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat), [x, y] = tileOf(0, e, n);
    const tile = decodeTile(gunzipSync(readFileSync(`${v7}/${zone}/0/${x}/${y}.bin.gz`)));
    const { data } = build(tile);
    assert.equal(data.biome, biome, name);
    assert.equal(at(data, e - tile.originX, n - tile.originY), expected, name);
  }
});
