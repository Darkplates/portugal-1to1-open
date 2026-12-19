import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { LC, PT, ROAD, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { COVER } from '../../client/landscape/biomes.js';
import { build, MODEL, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { isPoio, POIO_RISE, poioLandcover } from '../../client/landscape/madeira-poios.js';
import { modelData } from '../../client/landscape/models.js';
import { forestPropFilter, planScatter, QUALITY } from '../../client/landscape/plugin.js';

const zone = ZONE.MADEIRA;
const urban = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.ROAD_SURFACE]);
const minGrade = Math.tan(Math.PI / 12);

function fixture(lon, lat, grade, elevation = 120) {
  const [x, y] = tileOf(0, ...project(zone, lon, lat));
  const tile = emptyTile(zone, 0, x, y);
  const { n, heights } = tile.terrain;
  for (let j = 0; j < n; j++) heights.fill(elevation + grade * j * 4, j * n, (j + 1) * n);
  tile.landcover.cls.fill(LC.VINEYARD);
  return tile;
}

function rows(data, model) {
  const packed = data.groups.find(g => g.model === model)?.values ?? [];
  return Array.from({ length: packed.length / STRIDE }, (_, i) => packed.subarray(i * STRIDE, (i + 1) * STRIDE));
}

function baked(x, y) {
  const path = new URL(`../../data/tiles-v10/1/0/${x}/${y}.bin.gz`, import.meta.url);
  return existsSync(path) ? decodeTile(gunzipSync(readFileSync(path))) : undefined;
}

test('Câmara de Lobos sends new contour risers over at least 40% of eligible v10 agricultural cells', t => {
  const tile = baked(-32, -42);
  if (!tile) return t.skip('The v10 Câmara de Lobos L0 tile is unavailable');
  const { data } = build(tile, { quality: 'high' });
  const sample = terrainSampler(tile), gradient = [0, 0];
  const cellIndex = (x, y) => Math.floor(y / 4) * 128 + Math.floor(x / 4);
  const eligible = new Set(), riserCells = new Set();
  for (const [k, lc] of tile.landcover.cls.entries()) {
    if (!poioLandcover(lc)) continue;
    const h = sample((k % 128) * 4 + 2, Math.floor(k / 128) * 4 + 2, gradient);
    const slope = Math.hypot(...gradient);
    if (slope >= minGrade && slope <= 1 && gradient[1] >= 0.18 * slope && h > 4 && h <= 700) eligible.add(k);
  }
  for (const [x, h, z, angle, length, height, depth, kind] of rows(data, MODEL.POIO)) {
    const k = cellIndex(x, -z);
    assert.ok(eligible.has(k));
    assert.ok(isPoio(kind));
    assert.equal(h % POIO_RISE, 0);
    assert.ok(height >= 1 && height <= 3 && depth >= 2 && depth <= 6);
    assert.ok(Math.abs(sample(x, -z, gradient) - h) < 0.02);
    assert.ok(Math.hypot(...gradient) <= 1);
    for (const a of [-0.46, 0, 0.46]) for (const d of [0, 0.5, 1]) {
      const e = x + a * length * Math.cos(angle) + d * depth * Math.sin(angle);
      const n = -z + a * length * Math.sin(angle) - d * depth * Math.cos(angle);
      assert.ok(!urban.has(tile.landcover.cls[cellIndex(e, n)]));
    }
    riserCells.add(k);
  }
  assert.ok(eligible.size > 0 && riserCells.size / eligible.size >= 0.40, `${riserCells.size}/${eligible.size}`);
  assert.ok(rows(data, MODEL.BANANA).length > 100);
  assert.ok(data.groups.reduce((n, g) => n + g.values.length / STRIDE, 0) <= TILE_INSTANCE_LIMIT);
  t.diagnostic(`${riserCells.size}/${eligible.size} eligible cells contain actual risers`);

  const observer = { zone, e: tile.originX + 436, n: tile.originY + 446, h: 444 };
  const catalogue = modelData();
  for (const [quality, policy] of Object.entries(QUALITY)) {
    const plan = planScatter([data], observer, quality, catalogue);
    assert.ok(plan.groups[MODEL.POIO].length > 80);
    assert.ok(plan.triangles <= policy.budget);
  }
});

test('Funchal urban fabric and slopes above 45 degrees get no new masks or terrace overlays', () => {
  let city = baked(-20, -44);
  if (!city) {
    city = fixture(-16.9084, 32.6478, 0.6);
    city.landcover.cls.fill(LC.RESIDENTIAL);
  }
  for (const tile of [city, fixture(-16.97, 32.66, 1.12), fixture(-16.97, 32.66, -0.5),
    fixture(-16.97, 32.66, 0.20), fixture(-16.97, 32.66, 0.42, 705)]) {
    const { data } = build(tile);
    assert.equal(rows(data, MODEL.POIO).length, 0);
    assert.equal(rows(data, MODEL.TERRACE).length, 0);
    assert.ok(!data.mask.some((value, i) => i % 4 === 1 && isPoio(value)));
  }
});

test('north-coast vineyards get latadas, woven screens and no inferred bananas', t => {
  const tile = baked(-66, 0) ?? fixture(-17.158, 32.853, -0.42, 263);
  const { data } = build(tile);
  const walls = rows(data, MODEL.POIO);
  const vines = rows(data, MODEL.TRELLIS);
  assert.ok(walls.length && vines.length > 10);
  assert.ok(walls.every(entry => entry[7] === COVER.MADEIRA_VINE_POIO));
  assert.ok(vines.every(entry => Math.abs(entry[5] - 1.8) < 0.001));
  assert.ok(rows(data, MODEL.POIO_WINDBREAK).length > 0);
  assert.equal(rows(data, MODEL.BANANA).length, 0);
  const orchard = fixture(-17.04, 32.813, -0.40, 260);
  orchard.landcover.cls.fill(LC.FARMLAND);
  assert.equal(rows(build(orchard).data, MODEL.POIO).length, 0);
  t.diagnostic(`${walls.length} risers and ${vines.length} latadas at Porto Moniz`);
  const seixal = baked(-55, -8);
  if (seixal) {
    const data = build(seixal).data;
    assert.ok(rows(data, MODEL.POIO).length > 0);
    assert.ok(rows(data, MODEL.POIO_WINDBREAK).length > 0);
    assert.ok(rows(data, MODEL.TRELLIS).length > 0);
  }
});

test('new treads are level and nearby road cells interrupt risers and planting', () => {
  const tile = fixture(-16.97, 32.66, 0.50);
  tile.landcover.cls.fill(LC.ORCHARD);
  tile.roads.push({ cls: ROAD.RESIDENTIAL, pts: Float32Array.of(256, 0, 256, 512), width: 7 });
  const { data } = build(tile);
  assert.ok(rows(data, MODEL.POIO).length > 100);
  for (const model of [MODEL.POIO, MODEL.BANANA, MODEL.TRELLIS]) {
    for (const [x] of rows(data, model)) assert.ok(Math.abs(x - 256) > 3.5);
  }
  const { positions, parts } = modelData()[MODEL.POIO];
  assert.ok(parts.some(part => part === 0) && parts.some(part => part === 1));
  for (let i = 0; i < parts.length; i++) if (parts[i] === 1) assert.equal(positions[i * 3 + 1], 1);
  for (const [x, z] of [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]]) {
    assert.ok(parts.some((part, i) => part === 0 && positions[i * 3] === x &&
      positions[i * 3 + 2] === z && positions[i * 3 + 1] < 0));
  }
});

test('banana plots yield procedural orchard trees while keeping individually mapped specimens', () => {
  const tile = fixture(-16.97, 32.66, 0.44);
  tile.landcover.cls.fill(LC.ORCHARD);
  tile.points.push({ kind: PT.TREE, x: 100, y: 120 });
  const filter = forestPropFilter(build(tile).data);
  const matrices = new Float32Array(48);
  const positions = [[100, -120], [110, -120], [110, -480]];
  positions.forEach(([x, z], i) => matrices.set([x, 0, z, 1], i * 16 + 12));
  assert.deepEqual(filter(matrices), Float32Array.from([...matrices.subarray(0, 16), ...matrices.subarray(32)]));
});
