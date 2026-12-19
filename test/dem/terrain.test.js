import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { project, unproject } from '../../shared/geo.js';
import { buildCell } from '../../pipeline/dem/cell-builder.js';
import { openCopernicus, planCells } from '../../pipeline/dem/copernicus.js';
import { openHeights } from '../../pipeline/dem/opening.js';
import { CELL_SIZE, N, openTerrainStore, STEP, writeTerrainCell } from '../../pipeline/dem/terrain-store.js';
import { writeFixture } from './tiff-fixture.js';

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pt-dem-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function pair(dir, name, config, dsm, water = () => 0) {
  writeFixture(join(dir, name + '_DEM.tif'), { ...config, predictor: 3, compression: 8, value: dsm });
  writeFixture(join(dir, name + '_WBM.tif'), {
    ...config, bits: 8, format: 1, predictor: 2, compression: 8, value: water,
  });
}

test('Bilinear height and nearest mask cross both GeoTIFF seams', t => {
  const dir = scratch(t);
  const tie = (x, y) => [0, 0, 0, -9 + x / 3600, 39 - y / 3600, 0];
  for (const [x0, y0] of [[0, 0], [4, 0], [0, 4], [4, 4]]) {
    pair(dir, x0 + '-' + y0, { width: 4, height: 4, tie: tie(x0, y0) },
      (x, y) => x + x0 + 2 * (y + y0), () => x0 === y0 ? 2 : 3);
  }
  const mosaic = openCopernicus(dir);
  const sample = {};
  try {
    for (const [x, y, water] of [[3.25, 2.5, 2], [3.75, 2.5, 3], [3.75, 3.75, 2], [2.5, 3.75, 3]]) {
      mosaic.sample(-9 + x / 3600, 39 - y / 3600, sample);
      assert.ok(Math.abs(sample.dsm - (x + 2 * y)) < 1e-8);
      assert.equal(sample.water, water);
    }
    mosaic.sample(-7, 37, sample);
    assert.deepEqual(sample, { dsm: 0, water: 1 });
  } finally {
    mosaic.close();
  }
});

test('Voids use finite bilinear neighbours and widen the search when the stencil is empty', t => {
  const dir = scratch(t);
  pair(dir, 'void', { width: 7, height: 7 }, (x, y) => {
    if (x >= 2 && x <= 4 && y >= 2 && y <= 4) return x === 3 ? NaN : -32767;
    return 125;
  });
  const mosaic = openCopernicus(dir);
  const sample = {};
  try {
    mosaic.sample(-9 + 1.5 / 3600, 39 - 2.5 / 3600, sample);
    assert.ok(Math.abs(sample.dsm - 125) < 1e-10);
    mosaic.sample(-9 + 3.25 / 3600, 39 - 3.25 / 3600, sample);
    assert.ok(Math.abs(sample.dsm - 125) < 1e-10);
  } finally {
    mosaic.close();
  }
});

test('The 48 m opening removes a 20 m building and retains a broad 300 m hill', () => {
  const n = 51;
  const dsm = new Float32Array(n * n).fill(10);
  // A 15 m radius box resolves as a one-sample bump on the 16 m lattice.
  dsm[11 * n + 11] += 20;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - 35, y - 35) * STEP;
      dsm[y * n + x] += 300 * Math.max(0, 1 - (r / 190) ** 2);
    }
  }
  const opened = openHeights(dsm, n, n);
  assert.equal(opened[11 * n + 11], 10);
  assert.ok(opened[35 * n + 35] >= 290 && opened[35 * n + 35] <= 310);
  assert.ok(opened.every((height, i) => height <= dsm[i]));
});

test('The opening matches a direct radius-three disc on an irregular grid', () => {
  const width = 17;
  const height = 11;
  const data = Float32Array.from({ length: width * height }, (_, i) => (i * 193) % 317 - 17.5);
  const stencil = [];
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) if (dx * dx + dy * dy <= 9) stencil.push([dx, dy]);
  }
  function sweep(input, compare) {
    return input.map((_, i) => compare(...stencil.map(([dx, dy]) => {
      const x = Math.max(0, Math.min(width - 1, i % width + dx));
      const y = Math.max(0, Math.min(height - 1, Math.floor(i / width) + dy));
      return input[y * width + x];
    })));
  }
  assert.deepEqual(openHeights(data, width, height), sweep(sweep(data, Math.min), Math.max));
});

test('All three inclusive edges are bit-identical across adjacent negative and zero cells', () => {
  const mosaic = {
    sample(lon, lat, sample) {
      const [x, y] = project(0, lon, lat);
      sample.dsm = 36 + x * 0.003 + y * 0.001 + 33 * Math.sin(x / 113) * Math.cos(y / 89);
      sample.water = x + y < -4000 ? 2 : 0;
    },
  };
  const southwest = buildCell(mosaic, 0, -1, -1);
  const southeast = buildCell(mosaic, 0, 0, -1);
  const northwest = buildCell(mosaic, 0, -1, 0);
  for (const field of ['dsm', 'open', 'water']) {
    for (let i = 0; i < N; i++) {
      assert.equal(southwest[field][i * N + N - 1], southeast[field][i * N]);
      assert.equal(southwest[field][(N - 1) * N + i], northwest[field][i]);
    }
  }
  assert.equal(buildCell({ sample(_lon, _lat, out) { out.dsm = 0; out.water = 1; } }, 0, 0, 0), null);
});

test('Terrain store covers bicubic seams, row order, missing cells and cache eviction', t => {
  const dir = scratch(t);
  const fn = (x, y) => 2 * x + 3 * y + x * x / 4 - y * y / 2;
  for (const bx of [-1, 0]) {
    const dsm = Float32Array.from({ length: N * N }, (_, i) =>
      fn(bx * (N - 1) + i % N, Math.floor(i / N)));
    const water = new Uint8Array(N * N).fill(3);
    const open = dsm.map(h => h - 10);
    assert.equal(writeTerrainCell(dir, 0, bx, 0, { dsm, open, water }), 24 + 9 * N * N);
  }
  const store = openTerrainStore(dir);
  const cell = store.getCell(0, -1, 0);
  assert.equal(cell.originX, -CELL_SIZE);
  assert.equal(cell.originY, 0);
  assert.equal(cell.n, N);
  assert.equal(cell.step, STEP);
  assert.equal(store.getCell(0, -1, 0), cell);
  assert.equal(store.sample(0, -4, 41), fn(-4 / STEP, 41 / STEP));
  assert.equal(store.sample(0, 4, 41, 'open'), fn(4 / STEP, 41 / STEP) - 10);
  assert.deepEqual([...store.sampleGrid(0, -16, 16, 16, 2)], [fn(-1, 1), fn(0, 1), fn(-1, 2), fn(0, 2)]);
  assert.equal(store.sampleWater(0, CELL_SIZE, 46), 3);
  assert.equal(store.sampleWater(0, CELL_SIZE + 9, 46), 1);
  assert.equal(store.sampleWater(0, NaN, 46), 1);
  assert.equal(store.sample(0, Infinity, 46), 0);
  assert.equal(store.sample(0, 2 * CELL_SIZE, 46), 0);
  for (let i = 1; i < 40; i++) assert.equal(store.getCell(0, i, 1), null);
  assert.notEqual(store.getCell(0, -1, 0), cell);
});

test('Planning excludes ocean and cells outside the requested zone', t => {
  const dir = scratch(t);
  const [lon, lat] = unproject(0, -4096, 4096);
  pair(dir, 'land', { width: 18, height: 18, tiled: true, tie: [0, 0, 0, lon, lat, 0] }, () => 10);
  pair(dir, 'sea', { width: 18, height: 18, tiled: true, tie: [0, 0, 0, lon - 0.3, lat, 0] },
    () => 0, () => 1);
  const mosaic = openCopernicus(dir);
  try {
    assert.deepEqual(planCells(mosaic, [0, 1, 2, 3, 4]), [{ zone: 0, bx: -1, by: 0 }]);
    assert.deepEqual(planCells(mosaic, [1, 2, 3, 4]), []);
  } finally {
    mosaic.close();
  }
});

test('The CLI writes worker-produced terrain and supports zone filtering', t => {
  const dem = scratch(t);
  const out = scratch(t);
  const [lon, lat] = unproject(0, 4096, 4096);
  pair(dem, 'cli', {
    width: 18, height: 18, tiled: true, tie: [0, 0, 0, lon - 0.002, lat + 0.002, 0],
  }, () => 123, () => 2);
  const cli = fileURLToPath(new URL('../../pipeline/dem/build.mjs', import.meta.url));
  const args = [cli, '--dem', dem, '--out', out, '--threads', '2'];
  assert.equal(JSON.parse(execFileSync(process.execPath, [...args, '--zone', '1'])).cells, 0);
  const build = JSON.parse(execFileSync(process.execPath, [...args, '--zone', '0']));
  assert.equal(build.cells, 1);
  assert.equal(build.bytes, 24 + 9 * N * N);
  const store = openTerrainStore(out);
  assert.equal(store.sample(0, 4096, 4096), 123);
  assert.equal(store.sampleWater(0, 4096, 4096), 2);
  const selected = JSON.parse(execFileSync(process.execPath, [...args, '--cell', '0/0/0', '--cell', '0/-1/0']));
  assert.equal(selected.candidates, 2);
  assert.equal(selected.cells, 1);
  assert.equal(selected.zones[0].skippedOcean, 1);
});
