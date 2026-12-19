import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readReliefBuckets } from '../../pipeline/dem/relief-lines.mjs';
import { repairInlandCell } from '../../pipeline/dem/inland-relief-repair.js';
import { refineTerrain } from '../../pipeline/dem/refine-terrain.mjs';
import { inlandTrend, planRelief, reconstructCell, reliefAt } from '../../pipeline/dem/relief.js';
import { CELL_SIZE, N, STEP, openTerrainStore, writeTerrainCell } from '../../pipeline/dem/terrain-store.js';

const cliff = (id, y) => ({ zone: 0, id, kind: 'cliff', pts: [[-128, y], [128, y]] });
const slope = { sample: (zone, x, y, field) => 50 + y / 4 - (field === 'open' ? 2 : 0), sampleWater: () => 0 };

function slopeCell(by = 0) {
  const dsm = new Float32Array(N ** 2), open = new Float32Array(N ** 2);
  for (let j = 0; j < N; j++) {
    const y = by * CELL_SIZE + j * STEP;
    dsm.fill(slope.sample(0, 0, y), j * N, (j + 1) * N);
    open.fill(slope.sample(0, 0, y, 'open'), j * N, (j + 1) * N);
  }
  return { dsm, open, water: new Uint8Array(N ** 2) };
}

function profile(plan, y) {
  const dsm = slope.sample(0, 0, y), open = slope.sample(0, 0, y, 'open');
  const [delta, , face] = reliefAt(plan, plan.index.near(0, 0, y), 0, y, dsm, open);
  return { height: dsm + delta, face };
}

test('a rising inland shoulder follows the local trend while the face steepens', () => {
  const feature = cliff(1, 8);
  const source = slopeCell();
  const published = reconstructCell(planRelief(slope, [feature], { mode: 'published' }), 0, 0, 0, source);
  const plan = planRelief(slope, [feature]);
  const fixed = reconstructCell(plan, 0, 0, 0, source);
  assert.ok(published.dsm[N] > 60, 'the distant old crest makes a hump');
  assert.ok(fixed.dsm[N] - fixed.dsm[0] > source.dsm[N] - source.dsm[0] + 2);
  for (let y = 8; y <= 56; y++) {
    const { height, face } = profile(plan, y);
    if (!face) continue;
    assert.ok(height <= inlandTrend(slope, face.piece, 0, y, face.cross) + 1 + 1e-8, `shoulder at ${y} m`);
    assert.ok(height <= slope.sample(0, 0, y + STEP) + 1);
  }
  const mapped = planRelief(slope, [{ ...feature, elevation: 68 }]);
  assert.ok(profile(mapped, 16).height > profile(plan, 16).height + 5);
});

test('parallel cliffs 15 metres apart share one monotone reconstruction', () => {
  const lower = cliff(1, 8), upper = cliff(2, 23);
  const both = planRelief(slope, [lower, upper]);
  const one = planRelief(slope, [upper]);
  let previous = -Infinity;
  for (let y = -40; y <= 90; y++) {
    const { height } = profile(both, y);
    assert.equal(height, profile(one, y).height, `one profile across both cliffs at ${y} m`);
    assert.ok(height >= previous, `monotone uphill at ${y} m`);
    previous = height;
  }
});

test('a mapped high coastal crest can retain its marine profile far behind the sea mask', () => {
  const features = [cliff(1, 8), { ...cliff(2, -280), kind: 'coastline' }];
  const source = slopeCell();
  const legacy = reconstructCell(planRelief(slope, features, { mode: 'published' }), 0, 0, 0, source);
  const fixed = reconstructCell(planRelief(slope, features), 0, 0, 0, source);
  assert.deepEqual(fixed, legacy);
});

async function scratch(t) {
  const root = await realpath(tmpdir());
  const dir = await mkdtemp(join(root, 'terrain-inland-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('edition 7 replaces only inland relief and preserves waterfront weights, later edits and sidecars', async t => {
  const dir = await scratch(t);
  const [first, reliefBase, previous, base, out, lines] = ['first', 'v2', 'v5', 'v6', 'v7', 'lines.json'].map(name => join(dir, name));
  const feature = cliff(1, 8);
  const source = slopeCell();
  source.water[N + 3] = 2;
  writeTerrainCell(first, 0, 0, 0, source);
  writeTerrainCell(first, 0, 0, -1, slopeCell(-1));
  const store = openTerrainStore(first);
  const legacy = reconstructCell(planRelief(store, [feature], { mode: 'published' }), 0, 0, 0, source);
  const fixed = reconstructCell(planRelief(store, [feature]), 0, 0, 0, source);
  writeTerrainCell(reliefBase, 0, 0, 0, legacy);
  writeTerrainCell(previous, 0, 0, 0, legacy);
  await writeFile(join(previous, 'waterfront.json'), JSON.stringify({ version: 1, profiles: [
    { zone: 0, x: -8, y: 0, ux: 1, uy: 0, span: 16, width: 8, level: 49, height: 55 },
  ] }));
  const blend = openTerrainStore(previous).sampleWaterfront;
  const older = { ...legacy, dsm: legacy.dsm.slice(), open: legacy.open.slice() };
  for (const [i, x, y] of [[N, 0, STEP], [0, 0, 0]]) {
    for (const field of ['dsm', 'open']) older[field][i] = blend(0, x, y, legacy[field][i]);
  }
  writeTerrainCell(previous, 0, 0, 0, older);
  const newer = { ...older, dsm: older.dsm.slice(), open: older.open.slice() };
  newer.dsm[N + 1] = newer.open[N + 1] = 75;
  writeTerrainCell(base, 0, 0, 0, newer);
  writeTerrainCell(base, 0, 1, 0, source);
  await copyFile(join(previous, 'waterfront.json'), join(base, 'waterfront.json'));
  await writeFile(join(base, 'shore-cuts.json'), JSON.stringify({ version: 1, feet: [], beaches: [], beachEdges: [] }));
  await writeFile(join(base, 'coastal-plateaus.json'), JSON.stringify({ version: 1, plateaus: [] }));
  await writeFile(join(base, 'refinement.json'), '{"version":6}');
  await writeFile(lines, JSON.stringify({ features: [feature] }));
  const stats = await refineTerrain({ base, out, first, reliefBase, previous, lines, log() {} });
  assert.equal(stats.version, 7);
  assert.equal(stats.cells, 2);
  assert.equal(stats.changedCells, 1);
  const repaired = openTerrainStore(out).getCell(0, 0, 0);
  for (const field of ['dsm', 'open']) {
    assert.equal(repaired[field][0], 55, 'fully weighted quays still own their elevations');
    assert.equal(repaired[field][N], Math.fround(blend(0, 0, STEP, fixed[field][N])));
    assert.equal(repaired[field][N + 1], 75, 'explicit v6 floor takes precedence');
    assert.equal(repaired[field][N + 2], fixed[field][N + 2]);
    assert.equal(repaired[field][N + 3], source[field][N + 3], 'wet height is untouched');
  }
  assert.deepEqual(repaired.water, source.water);
  for (const path of ['waterfront.json', 'shore-cuts.json', 'coastal-plateaus.json', '0/1_0.bin']) {
    assert.deepEqual(await readFile(join(out, path)), await readFile(join(base, path)));
  }
});

const terrainData = ['terrain', 'terrain-v2', 'terrain-v5', 'terrain-v6'].every(dir =>
  existsSync(`data/${dir}/0/-4_7.bin`)) && existsSync('data/features-v4/0/-4_7.ndjson.gz');

test('real Coimbra repair removes the v6 hump and keeps a steep face', { skip: !terrainData }, async t => {
  const source = openTerrainStore('data/terrain');
  const edition2 = openTerrainStore('data/terrain-v2');
  const edition5 = openTerrainStore('data/terrain-v5');
  const baseline = openTerrainStore('data/terrain-v6');
  const features = [...(await readReliefBuckets('data/features-v4', (zone, bx, by) => zone === 0 && bx === -4 && by === 7)).values()];
  features.sort((a, b) => a.id - b.id);
  const published = planRelief(source, features, { mode: 'published' });
  const repaired = planRelief(source, features, { mode: 'repair' });
  const v6 = baseline.getCell(0, -4, 7);
  const cell = repairInlandCell({ source, edition2, edition5, published, repaired }, baseline, 0, -4, 7, v6);
  assert.ok(cell.changed > 0);
  const dir = await scratch(t);
  writeTerrainCell(dir, 0, -4, 7, cell);
  const fixed = openTerrainStore(dir);
  const heights = store => [-26160, -26144, -26128, -26112].map(x => store.sample(0, x, 60112));
  t.diagnostic(`Coimbra DSM at n 60112, e -26160 to -26112: ${[source, baseline, fixed]
    .map(store => heights(store).map(h => h.toFixed(2)).join(', ')).join(' / ')}`);
  const [raw, before, after] = [source, baseline, fixed].map(heights);
  assert.ok(before[1] > raw[1] + 10);
  assert.ok(after[1] < before[1] - 10);
  assert.ok(after[1] < after[0]);
  assert.ok(after[1] - after[2] > raw[1] - raw[2] + 5);
  assert.equal(cell.water, v6.water);
  const x = -26130, y = 60111;
  assert.ok(fixed.sample(0, x - 16, y) < fixed.sample(0, x - 32, y));
  assert.equal(Math.floor(x / CELL_SIZE), -4);
});
