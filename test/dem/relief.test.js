import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { project } from '../../shared/geo.js';
import { refineTerrain } from '../../pipeline/dem/refine-terrain.mjs';
import { readReliefBuckets } from '../../pipeline/dem/relief-lines.mjs';
import { planRelief, reconstructCell, traceCalderaRim } from '../../pipeline/dem/relief.js';
import { CELL_SIZE, N, STEP, openTerrainStore, writeTerrainCell } from '../../pipeline/dem/terrain-store.js';

const zone = 0;
const cliff = { zone, id: 1, kind: 'cliff', pts: [[-256, 8], [0, 8], [256, 8]] };
const beach = { zone, id: 2, kind: 'beach', rings: [[[64, -8], [112, -8], [112, 24], [64, 24]]] };
const sampleSource = (x, y) => y < -16 ? -2 : Math.max(0, Math.min(100, (y + 16) / 0.64));
const waterSource = (x, y) => y <= -16 ? 1 : (x === 32 && y === 16 ? 2 : 0);
const source = {
  sample: (z, x, y, field = 'dsm') => sampleSource(x, y) - (field === 'open' && y > 0 ? 2 : 0),
  sampleWater: (z, x, y) => waterSource(x, y),
};

function fixtureCell(bx, by) {
  const dsm = new Float32Array(N * N), open = new Float32Array(N * N), water = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = bx * CELL_SIZE + i * STEP, y = by * CELL_SIZE + j * STEP;
      const k = j * N + i;
      dsm[k] = source.sample(zone, x, y);
      open[k] = source.sample(zone, x, y, 'open');
      water[k] = source.sampleWater(zone, x, y);
    }
  }
  return { dsm, open, water };
}

for (const kind of ['cliff', 'coastline']) {
  test(`${kind} sharpens a face and preserves sea, beach, lake and inland elevations`, () => {
    const plan = planRelief(source, [{ ...cliff, kind }, beach]);
    const old = fixtureCell(0, 0), south = fixtureCell(0, -1), west = fixtureCell(-1, 0);
    const after = reconstructCell(plan, zone, 0, 0, old);
    const afterSouth = reconstructCell(plan, zone, 0, -1, south) ?? south;
    const afterWest = reconstructCell(plan, zone, -1, 0, west);
    assert.ok(after.changed > 0);
    assert.equal(old.dsm[N], 50, 'reconstruction must not mutate the source raster');
    assert.ok(after.dsm[N] > 80);
    assert.ok(after.dsm[N] - after.dsm[0] > old.dsm[N] - old.dsm[0]);
    assert.equal(afterSouth.dsm[(N - 2) * N], 0);
    assert.equal(afterSouth.dsm[(N - 3) * N], -2);
    assert.equal(after.dsm[N + 5], old.dsm[N + 5], 'mapped beach sample');
    assert.equal(after.dsm[N + 2], old.dsm[N + 2], 'inland water sample');
    assert.equal(after.dsm[5 * N], 100);
    assert.ok(after.dsm.every(height => height <= 100), 'no new maxima above the source plateau');
    for (const field of ['dsm', 'open', 'water']) {
      for (let i = 0; i < N; i++) {
        assert.equal(after[field][i], afterSouth[field][(N - 1) * N + i], 'south edge');
        assert.equal(after[field][i * N], afterWest[field][i * N + N - 1], 'west edge');
      }
    }
  });
}

test('cliff synthesis skips a reversed profile, degenerate lines and low dunes', () => {
  const bad = { ...cliff, pts: [...cliff.pts].reverse() };
  const repeated = { ...cliff, pts: [[0, 0], [0, 0], [0, 0]] };
  const cell = fixtureCell(0, 0);
  assert.equal(reconstructCell(planRelief(source, [bad, repeated]), zone, 0, 0, cell), null);
  const dunes = { ...source, sample: (z, x, y) => Math.min(6, sampleSource(x, y)) };
  assert.equal(reconstructCell(planRelief(dunes, [{ ...cliff, kind: 'coastline' }]), zone, 0, 0, cell), null);
});

test('a cliff cutting an inland slope does not introduce a trench at its toe', () => {
  const slope = { sample: (z, x, y) => 500 + 2 * y, sampleWater: () => 0 };
  const source = fixtureCell(0, -1);
  for (let j = 0; j < N; j++) {
    const height = slope.sample(zone, 0, j * STEP - CELL_SIZE);
    source.dsm.fill(height, j * N, (j + 1) * N);
    source.open.fill(height, j * N, (j + 1) * N);
  }
  source.water.fill(0);
  const edge = { ...cliff, pts: [[-256, 0], [256, 0]] };
  const after = reconstructCell(planRelief(slope, [edge]), zone, 0, -1, source);
  assert.ok(after.dsm[(N - 2) * N] >= source.dsm[(N - 3) * N]);
  assert.ok(after.dsm[(N - 2) * N] < source.dsm[(N - 2) * N]);
});

test('caldera tracing follows a supported crest and leaves a real saddle open', () => {
  const center = { zone: 4, lon: -25.5, lat: 37.75, inner: 800, outer: 1200 };
  const [x0, y0] = project(center.zone, center.lon, center.lat);
  const ring = {
    sample(z, x, y) {
      const radius = Math.hypot(x - x0, y - y0);
      const angle = Math.atan2(y - y0, x - x0);
      if (Math.abs(angle) < 0.26) return 300;
      const crest = 1000 + 65 * Math.cos(2 * angle);
      return 500 - Math.min(200, Math.abs(crest - radius));
    },
  };
  const pieces = traceCalderaRim(ring, center);
  assert.equal(pieces.length, 1);
  assert.ok(pieces[0].length > 100);
  for (const [x, y] of pieces[0]) {
    const angle = Math.atan2(y - y0, x - x0);
    assert.ok(Math.abs(angle) > 0.2);
    assert.ok(Math.abs(Math.hypot(x - x0, y - y0) - (1000 + 65 * Math.cos(2 * angle))) < 20);
  }
});

test('feature buckets deduplicate signed zone features and preserve direction and beach holes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'terrain-buckets-'));
  t.after(() => requireCleanup(dir));
  await mkdir(join(dir, '0'));
  const rings = [...beach.rings, [[[80, 2], [80, 8], [92, 8], [92, 2]]]];
  const rows = [
    { t: 'l', id: 1, tags: { natural: 'cliff', name: 'Cliff\u2028line' }, pts: cliff.pts },
    { t: 'p', id: 2, tags: { natural: 'cliff' }, x: 0, y: 0 },
    { t: 'a', id: -2, tags: { natural: 'beach' }, rings },
  ].map(row => JSON.stringify(row)).join('\n');
  for (const name of ['-1_0', '0_0']) await writeFile(join(dir, '0', name + '.ndjson.gz'), gzipSync(rows));
  const features = [...(await readReliefBuckets(dir)).values()];
  assert.equal(features.length, 2);
  assert.deepEqual(features[0].pts, cliff.pts);
  assert.deepEqual(features[1].rings, rings);
});

test('refinement CLI core publishes readable PTR1 cells and protects the original and existing output', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'terrain-refine-'));
  t.after(() => requireCleanup(dir));
  const base = join(dir, 'base'), out = join(dir, 'out'), lines = join(dir, 'lines.json');
  const src = fixtureCell(0, 0);
  const bytes = writeTerrainCell(base, zone, 0, 0, src);
  const untouched = fixtureCell(1, 0);
  writeTerrainCell(base, zone, 1, 0, untouched);
  await writeFile(lines, JSON.stringify({ features: [cliff], bucketRecords: 1, pbfRecords: 0, unresolvedWays: 0 }));
  const options = { base, out, lines, log() {} };
  const before = await readFile(join(base, '0', '0_0.bin'));
  const stats = await refineTerrain(options);
  await assert.rejects(refineTerrain(options), /already exists/);
  await assert.rejects(refineTerrain({ ...options, out: join(base, '0', 'nested') }), /separate/);
  assert.deepEqual(await readFile(join(base, '0', '0_0.bin')), before);
  assert.deepEqual(await readFile(join(base, '0', '1_0.bin')), await readFile(join(out, '0', '1_0.bin')));
  const refined = openTerrainStore(out).getCell(zone, 0, 0);
  const expected = reconstructCell(planRelief(openTerrainStore(base), [cliff]), zone, 0, 0, src);
  assert.ok(expected.changed > 0);
  assert.deepEqual(refined.dsm, expected.dsm);
  assert.deepEqual(refined.open, expected.open);
  assert.deepEqual(refined.water, src.water);
  assert.equal(stats.bytes, bytes * 2);
  assert.equal(stats.changedCells, 1);
});

async function requireCleanup(dir) {
  const { realpath, rm } = await import('node:fs/promises');
  const root = await realpath(tmpdir());
  const actual = await realpath(dir);
  assert.ok(actual.startsWith(join(root, 'terrain-')));
  await rm(actual, { recursive: true, force: true });
}
