import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { LC, PT, ROAD, SURF, TREE } from '../../shared/enums.js';
import { tileBounds } from '../../shared/geo.js';
import { cosCoverage } from '../../pipeline/bake/cos.js';
import { createEnrichmentFingerprint, loadCellEnrichment } from '../../pipeline/bake/enrichment.js';
import { bounds } from '../../pipeline/bake/geometry.js';
import { mapPoint, treeSpecies } from '../../pipeline/bake/mappings.js';
import { readJson, receiptPath, tileIO } from '../../pipeline/bake/output.js';
import { discoverCells, parseArgs, runBake } from '../../pipeline/bake/run.mjs';
import { groundSurface, landcoverGrid } from '../../pipeline/bake/terrain.js';
import { N, writeTerrainCell } from '../../pipeline/dem/terrain-store.js';

const quiet = () => {};
const grid = value => new Uint8Array(128 ** 2).fill(value);
const surveyId = i => -(2 ** 48) - i;
const survey = (i, x, y, species) => ({ id: surveyId(i), kind: PT.TREE, attr: TREE.BROADLEAF, x, y, species });
const node = (id, x, y, tags = {}) => ({ t: 'p', id, x, y, tags: { natural: 'tree', ...tags } });

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'bake-wave4-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  return root;
}

async function write(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
}

const writeRows = (path, rows) => write(path, gzipSync(rows.map(row => JSON.stringify(row)).join('\n')));

function rectangle(id, lc, priority, west, south, east, north) {
  const ring = [[west, south], [east, south], [east, north], [west, north]];
  return { id, lc, priority, box: bounds(ring), rings: [ring] };
}

test('COS samples containing 64 m cells across signed buckets and yields to OSM and water masks', () => {
  const west = grid(255), east = grid(LC.EUCALYPTUS);
  west[126] = LC.SEA;
  west[127] = LC.VINEYARD;
  west[255] = LC.OLIVE_GROVE;
  const cos = cosCoverage(0, new Map([['0/-1_0', west], ['0/0_0', east]]));
  assert.deepEqual([cos.sample(-128, 0), cos.sample(-64, 0), cos.sample(-0.01, 64),
    cos.sample(0, 0), cos.sample(-1, -0.01)],
  [LC.DEFAULT, LC.VINEYARD, LC.OLIVE_GROVE, LC.EUCALYPTUS, LC.DEFAULT]);

  const box = tileBounds(0, -1, 0);
  const areas = [
    rectangle(1, LC.PLAZA, 50, -64, 0, -32, 64),
    rectangle(2, LC.FARMLAND, 10, -64, 0, -32, 64),
    rectangle(3, LC.WATER, 60, -32, 0, -24, 64),
  ];
  const lines = [
    { cls: ROAD.RESIDENTIAL, width: 4, pts: [[-64, 10], [0, 10]], flags: 0 },
    { cls: ROAD.DRAIN, width: 4, pts: [[-64, 18], [0, 18]], flags: 0 },
    { cls: ROAD.RESIDENTIAL, width: 4, pts: [[-64, 18], [0, 18]], flags: 0 },
  ];
  const store = { sampleWater: (_, x) => x >= -24 && x < -16 ? 2 : x >= -16 && x < -8 ? 1 : 0 };
  const { n, cls, cosUsed } = landcoverGrid(store, 0, box, areas, lines, cos);
  const at = (x, y) => cls[Math.floor(y / 4) * n + Math.floor((x - box.minX) / 4)];
  assert.deepEqual([at(-100, 34), at(-60, 34), at(-60, 10), at(-60, 18),
    at(-30, 10), at(-22, 10), at(-14, 10), at(-2, 34), at(-2, 70)],
  // The 30 m inland-water mask is a base layer: the road at y = 10 stays a road over it; only the sea is final.
  [LC.DEFAULT, LC.PLAZA, LC.ROAD_SURFACE, LC.WATER, LC.WATER, LC.ROAD_SURFACE, LC.SEA, LC.VINEYARD, LC.OLIVE_GROVE]);
  assert.equal(cosUsed, true);
  assert.equal(landcoverGrid({ sampleWater: () => 1 }, 0, box, areas, lines, cos).cosUsed, false);
  const full = rectangle(4, LC.OLIVE_GROVE, 10, 0, 0, 512, 512);
  assert.equal(landcoverGrid(null, 0, tileBounds(0, 0, 0), [full], [], cos).cosUsed, false);
  east[0] = LC.WATER;
  assert.equal(landcoverGrid(null, 0, tileBounds(0, 0, 0), [], [], cos).cls[0], LC.WATER);
  assert.equal(landcoverGrid(null, 0, tileBounds(0, 0, 0), [full], [], cos).cls[0], LC.OLIVE_GROVE);
});

test('COS forest opens ground on both sides of a signed L2 seam', () => {
  const west = grid(LC.CORK_OAK), east = grid(LC.EUCALYPTUS);
  const cos = cosCoverage(0, new Map([['0/-1_0', west], ['0/0_0', east]]));
  const store = {
    sampleGrid: (_, _x, _y, _step, n, field) => new Float32Array(n ** 2).fill(field === 'dsm' ? 20 : 10),
    sample: () => 20, sampleWater: () => 0,
  };
  const westBox = tileBounds(0, -1, 0), eastBox = tileBounds(0, 0, 0);
  const clearing = rectangle(1, LC.GRASS, 13, 64, 16, 200, 220);
  const a = groundSurface(store, 0, westBox, [], [clearing], cos);
  const b = groundSurface(store, 0, eastBox, [], [clearing], cos);
  assert.equal(a.sample(0, 128), 10);
  assert.equal(b.sample(0, 128), 10);
  assert.equal(b.sample(112, 128), 20);
});

test('species and genus choose existing models with case and accent folding', () => {
  const samples = new Map([
    [TREE.CYPRESS, ['Chamaecyparis lawsoniana', 'Thuja plicata', 'CUPRESSUS', 'Juniperus', 'TAXUS']],
    [TREE.CONIFER, ['Cedrus', 'Abies', 'Picea', 'Araucaria', 'Sequoia', 'Cryptomeria',
      'Casuarina equisetifolia', 'Pinus sylvestris', 'Taxodium distichum', 'Metasequoia', 'Libocedrus']],
    [TREE.STONE_PINE, ['Pinus pinea', 'Pinheiro-manso']],
    [TREE.MARITIME_PINE, ['Pinus pinaster', 'Pinheiro bravo']],
    [TREE.PALM, ['Washingtonia', 'PHOENIX', 'Trachycarpus', 'Syagrus', 'Chamaerops', 'Livistona']],
    [TREE.CORK_OAK, ['QUERCUS SÚBER']],
    [TREE.HOLM_OAK, ['Quercus ilex', 'Quercus rotundifolia']],
    [TREE.OAK, ['Quercus robur', 'Quercus']],
    [TREE.PLANE, ['Platanus × hispanica']],
    [TREE.JACARANDA, ['Jacarandá']],
    [TREE.POPLAR, ['Populus nigra']],
    [TREE.LAUREL, ['Laurus', 'Persea', 'Apollonias']],
    [TREE.CHESTNUT, ['Castanea']],
    [TREE.ORANGE, ['Citrus limon']],
    [TREE.BROADLEAF, ['Tília sp.', 'Tilia x europeae', 'Aesculus hippocastanum', 'Ginkgo biloba']],
  ]);
  for (const [expected, names] of samples) {
    for (const species of names) assert.equal(treeSpecies({ species }), expected, species);
  }
  assert.equal(treeSpecies({ species: 'unknown', genus: 'Juniperus' }), TREE.CYPRESS);
  assert.equal(mapPoint({ natural: 'tree', species: 'Magnolia' }, TREE.CORK_OAK).attr, TREE.BROADLEAF);
  assert.equal(mapPoint({ natural: 'tree' }, TREE.CORK_OAK).attr, TREE.CORK_OAK);
});

test('the baker loads COS and survey buckets, matches across cell edges, and encodes source IDs', async t => {
  const root = await fixture(t);
  const features = join(root, 'features'), enrich = join(root, 'enrich'), out = join(root, 'tiles');
  const terrain = join(root, 'terrain');
  const source = join(enrich, 'landcover-cos/0/-1_0.bin');
  const treesPath = join(enrich, 'trees/lisbon/0/0_0.ndjson.gz');
  const trees = [
    survey(1, 0.6, 100, 'Chamaecyparis lawsoniana'),
    survey(2, 40, 100, 'Tilia'),
    survey(3, 29, 100, 'Casuarina equisetifolia'),
    survey(4, 31, 100, 'Pinus pinea'),
  ];
  const cork = grid(LC.CORK_OAK);
  cork[1] = LC.RESIDENTIAL;
  // A mapped tree and a survey tree straddle both an L0 and an L2 edge. The two
  // municipal trees 1 m from a second OSM tree are deliberately equidistant.
  await Promise.all([
    writeRows(join(features, '0/-1_0.ndjson.gz'), [
      node(1, -0.6, 100, { name: 'Named OSM tree', direction: 'E' }),
      node(2, -300, 100),
    ]),
    writeRows(join(features, '0/0_0.ndjson.gz'), [
      node(3, 30, 100),
      { t: 'l', id: 20, tags: { highway: 'footway' }, pts: [[70, 20], [95, 20]] },
    ]),
    writeRows(join(enrich, 'trees/porto/0/1_0.ndjson.gz'), [survey(5, 8200, 100, 'Laurus')]),
    writeRows(treesPath, trees),
    write(source, cork),
    write(join(enrich, 'landcover-cos/0/0_0.bin'), cork),
    write(join(enrich, 'landcover-cos/0/2_0.bin'), grid(LC.CORK_OAK)),
  ]);
  // The missing terrain cell behind COS-only 2_0 is ocean. Some explicit
  // survey points can still publish from the equally absent 1_0 terrain cell.
  const dsm = new Float32Array(N ** 2).fill(20), open = new Float32Array(N ** 2).fill(10);
  writeTerrainCell(terrain, 0, -1, 0, { dsm, open, water: new Uint8Array(N ** 2) });
  writeTerrainCell(terrain, 0, 0, 0, { dsm, open, water: new Uint8Array(N ** 2) });

  const options = parseArgs(['--features', features, '--terrain', terrain, '--out', out,
    '--enrich', enrich, '--threads', '1']);
  const jobs = await discoverCells(options);
  assert.deepEqual(jobs.map(({ bx, sidecarOnly }) => [bx, Boolean(sidecarOnly)]),
    [[-1, false], [0, false], [1, true], [2, true]]);
  const stats = await runBake(options, quiet);
  assert.equal(stats.cellsProcessed, 4);
  const bin = await tileIO('bin');
  const west = await bin.read(out, { zone: 0, level: 0, x: -1, y: 0 });
  const east = await bin.read(out, { zone: 0, level: 0, x: 0, y: 0 });
  const extra = await bin.read(out, { zone: 0, level: 0, x: 16, y: 0 });
  assert.equal(west.points.some(point => point.id === 1), false);
  assert.equal(west.points.find(point => point.id === 2).attr, TREE.CORK_OAK);
  const matched = east.points.find(point => point.id === 1);
  assert.equal(matched.kind, PT.TREE);
  assert.ok(Math.abs(matched.x - 0.6) < 0.001);
  assert.equal(matched.y, 100);
  assert.ok(Math.abs(matched.z - 10) < 0.01);
  assert.equal(matched.attr, TREE.CYPRESS);
  assert.equal(matched.name, 'Named OSM tree');
  assert.equal(matched.dir, 90);
  assert.deepEqual(east.points.map(({ id, attr }) => [id, attr]),
    [[surveyId(4), TREE.STONE_PINE], [surveyId(3), TREE.CONIFER], [surveyId(2), TREE.BROADLEAF],
      [1, TREE.CYPRESS], [3, TREE.CORK_OAK]]);
  assert.equal(extra.points.find(point => point.id === surveyId(5)).attr, TREE.LAUREL);
  assert.equal(east.roads.find(road => road.id === 20).surface, SURF.CALCADA);
  assert.equal((await bin.read(out, { zone: 0, level: 1, x: 0, y: 0 })).points.length, 0);
  const empty = await readJson(receiptPath(out, 'bin', { zone: 0, bx: 2, by: 0 }));
  assert.deepEqual(empty.tiles, []);
  const { credits } = await readJson(join(out, 'manifest.json'));
  assert.ok(credits.some(credit => /COS 2025.*CC BY 4\.0/.test(credit)));
  assert.ok(credits.some(credit => /Lisboa \(CML\).*CC0/.test(credit)));
  assert.ok(credits.some(credit => /Porto \(CMP\).*CC0/.test(credit)));
  const changed = await createEnrichmentFingerprint(enrich)(jobs[0]);
  await writeRows(treesPath, [{ ...trees[0], species: 'Taxus' }, ...trees.slice(1)]);
  assert.notEqual(await createEnrichmentFingerprint(enrich)(jobs[0]), changed);
});

test('COS-only flat cells publish covered land, refresh changed rasters and prune removed coverage', async t => {
  const root = await fixture(t);
  const features = join(root, 'features'), enrich = join(root, 'enrich'), out = join(root, 'tiles');
  await mkdir(features);
  const sidecar = join(enrich, 'landcover-cos/0/-1_0.bin');
  const cos = grid(255);
  cos[0] = LC.VINEYARD;
  await write(sidecar, cos);
  const options = parseArgs(['--features', features, '--terrain', 'none', '--out', out,
    '--enrich', enrich, '--threads', '1']);
  const job = { zone: 0, bx: -1, by: 0 };
  const path = receiptPath(out, 'bin', job);
  const first = await runBake(options, quiet);
  assert.equal(first.tilesWritten, 4);
  const before = await readJson(path);
  assert.equal(before.sidecarOnly, true);
  assert.equal((await runBake(options, quiet)).cellsSkipped, 1);

  cos[0] = LC.OLIVE_GROVE;
  await write(sidecar, cos);
  assert.equal((await runBake(options, quiet)).cellsProcessed, 1);
  assert.notEqual((await readJson(path)).enrichmentHash, before.enrichmentHash);
  const io = await tileIO('bin');
  const tile = await io.read(out, { zone: 0, level: 0, x: -16, y: 0 });
  assert.equal(tile.landcover.cls[0], LC.OLIVE_GROVE);

  await rm(sidecar);
  const pruned = await runBake(options, quiet);
  assert.equal(pruned.cellsProcessed, 1);
  assert.equal(pruned.tilesWritten, 0);
  assert.equal((await readJson(join(out, 'manifest.json'))).credits.length, 2);
  const cached = await runBake(options, quiet);
  assert.equal(cached.cellsProcessed, 0);
});

test('remote COS grids are tracked and their presence and content invalidate reuse', async t => {
  const root = await fixture(t);
  const job = { zone: 0, bx: 0, by: 0, enrichmentHash: null };
  const input = join(root, 'landcover-cos/0/2_0.bin');
  const enrichment = await loadCellEnrichment(root, job);
  const remote = { zone: 0, bx: 2, by: 0 };
  assert.equal(await enrichment.cosAround(remote), undefined);
  assert.equal(enrichment.remoteCos['0/2_0'], null);
  await write(input, grid(LC.EUCALYPTUS));
  assert.equal(await createEnrichmentFingerprint(root).matchesRemoteCos(enrichment.remoteCos), false);
  const next = await loadCellEnrichment(root, job);
  assert.equal((await next.cosAround(remote)).sample(16385, 1), LC.EUCALYPTUS);
  assert.equal(await createEnrichmentFingerprint(root).matchesRemoteCos(next.remoteCos), true);
  await write(input, Buffer.alloc(20));
  await assert.rejects(loadCellEnrichment(root, {
    ...remote, enrichmentHash: await createEnrichmentFingerprint(root)(remote),
  }), /Invalid enrichment sidecar.*128 × 128/);
});
