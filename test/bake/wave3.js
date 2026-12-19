import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { SHOP_POINT_ATTRS } from '../../client/decor/poi.js';
import { LANDMARKS as ILHAS, replacementId } from '../../client/landmarks/ilhas/registry.js';
import { BF, PT, TREE } from '../../shared/enums.js';
import { l2CellOf, project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile, encodeTile } from '../../shared/tilecodec.js';
import { createEnrichmentFingerprint, loadCellEnrichment } from '../../pipeline/bake/enrichment.js';
import { classify, fallbackClassifier } from '../../pipeline/bake/features.js';
import { bounds, SpatialIndex } from '../../pipeline/bake/geometry.js';
import { indexLandmarkRegistries, loadDependencies, matchLandmark } from '../../pipeline/bake/inputs.js';
import { mapPoint } from '../../pipeline/bake/mappings.js';
import { listReceipts, readJson, receiptPath, tileIO, tilePath, verifiedReceipt } from '../../pipeline/bake/output.js';
import { parseArgs, runBake } from '../../pipeline/bake/run.mjs';

const rectangle = (x, y) => [[x - 5, y - 5], [x + 5, y - 5], [x + 5, y + 5], [x - 5, y + 5]];
const quiet = () => {};

async function fixture(t) {
  const root = await realpath(tmpdir());
  const path = await mkdtemp(join(root, 'bake-wave3-'));
  t.after(async () => {
    const target = await realpath(path);
    assert.equal(target, path);
    assert.equal(dirname(target), root);
    await rm(target, { recursive: true, force: true });
  });
  return path;
}

async function writeRows(path, rows) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, gzipSync(rows.map(row => JSON.stringify(row) + '\n').join('')));
}

test('registry precedence, signed exact matches, zone isolation and name fallback', () => {
  const base = { lat: 38.71, lon: -9.14, radius: 150, mode: 'replace', match: { names: ['Museu'] } };
  const index = indexLandmarkRegistries([
    [{ ...base, id: 'museu', osmIds: [9] }, { ...base, id: 'fallback' }],
    [{ ...base, id: 'museu', lat: 38.711, osmIds: [-9, 10] },
      { ...base, id: 'structure', mode: 'structure', osmIds: [11] }],
  ]);
  const [x, y] = project(0, base.lon, base.lat);
  const building = (id, name, centroid = [x, y]) => ({ id, tags: { name }, centroid });
  assert.equal(index.entries.length, 3);
  assert.equal(index.entries.find(entry => entry.id === 'museu').lat, 38.711);
  assert.equal(matchLandmark(index, 0, building(-9, '', [0, 0])), 'museu');
  assert.equal(matchLandmark(index, 0, building(10, 'Other', [0, 0])), 'museu');
  assert.equal(matchLandmark(index, 0, building(9, 'Museu')), 'fallback');
  assert.equal(matchLandmark(index, 0, building(9, 'Other')), '');
  assert.equal(matchLandmark(index, 0, building(11, 'Other')), '');
  assert.equal(matchLandmark(index, 1, building(-9, 'Museu')), '');
  const regional = indexLandmarkRegistries([[{ ...base, id: 'museu', osmIds: [10] }]]);
  assert.equal(matchLandmark(regional, 0, building(99, 'Museu')), '');
  assert.equal(matchLandmark(regional, 0, building(99, '')), '');
  const withControls = indexLandmarkRegistries([[{ ...base, id: 'museu', osmIds: [10, 12], buildingIds: [10] }]]);
  assert.deepEqual(withControls.entries[0].osmIds, [10, 12]);
  assert.equal(matchLandmark(withControls, 0, building(10, '')), 'museu');
  assert.equal(matchLandmark(withControls, 0, building(12, 'Museu')), '');
});

test('real Ilhas IDs become baked replacements and every registry entry is searchable', async t => {
  const deps = await loadDependencies({ terrain: 'none' });
  const replacements = ILHAS.flatMap(entry => entry.osmIds.map(id => [entry, id]));
  assert.ok(replacements.length > 0);
  for (const [entry, id] of replacements) {
    assert.equal(matchLandmark(deps.landmarkIndex, entry.zone, { id, centroid: [0, 0], tags: {} }), replacementId(id));
  }
  const [entry, id] = replacements.find(([, osmId]) => osmId < 0) ?? replacements[0];
  const { zone, lat, lon } = entry;
  const [x, y] = project(zone, lon, lat);
  const [bx, by] = l2CellOf(x, y);
  const [tx, ty] = tileOf(0, x, y);
  const root = await fixture(t);
  const features = join(root, 'features'), out = join(root, 'tiles');
  await writeRows(join(features, String(zone), `${bx}_${by}.ndjson.gz`), [
    { t: 'b', id, tags: { building: 'yes' }, rings: [rectangle(x, y)] },
  ]);
  await runBake(parseArgs(['--features', features, '--terrain', 'none', '--out', out]), quiet);
  const tile = await (await tileIO('bin')).read(out, { zone, level: 0, x: tx, y: ty });
  assert.equal(tile.buildings[0].landmark, entry.id);
  assert.ok(tile.buildings[0].flags & BF.LANDMARK);
  const places = await readJson(join(out, 'places.json'));
  for (const { name, lat, lon, zone } of deps.landmarks) {
    assert.ok(places.some(place => place.k === 'landmark' && place.n === name && place.z === zone &&
      place.lat === lat && place.lon === lon), name);
  }
});

test('commercial attrs survive PTT1 alongside existing kinds with their own attrs', () => {
  const tile = emptyTile(0, 0, -1, -1);
  const samples = [
    [{ amenity: 'cafe', name: 'O Encontro' }, PT.POI_FOOD, SHOP_POINT_ATTRS.cafe],
    [{ amenity: 'restaurant' }, PT.POI_FOOD, SHOP_POINT_ATTRS.restaurant],
    [{ shop: 'bakery' }, PT.POI_SHOP, SHOP_POINT_ATTRS.pastry],
    [{ amenity: 'post_office' }, PT.POI_OTHER, SHOP_POINT_ATTRS.post],
    [{ shop: 'kiosk' }, PT.KIOSK, SHOP_POINT_ATTRS.kiosk],
    [{ shop: 'books' }, PT.POI_SHOP, 0],
    [{ highway: 'street_lamp', support: 'wall', shop: 'bakery' }, PT.STREET_LAMP, 1],
    [{ natural: 'tree', genus: 'Quercus suber' }, PT.TREE, TREE.CORK_OAK],
    [{ natural: 'peak', ele: '123' }, PT.PEAK, 123],
  ];
  tile.points = samples.map(([tags], id) => ({ id, x: 1, y: 1, z: 0, ...mapPoint(tags) }));
  assert.deepEqual(decodeTile(encodeTile(tile)).points.map(({ kind, attr }) => [kind, attr]),
    samples.map(([, kind, attr]) => [kind, attr]));
});

test('sidecars use signed IDs, prefer primary rows, fill from the halo and reach the classifier', async t => {
  const root = await fixture(t);
  const job = { zone: 0, bx: -1, by: 0 };
  const bgri = { epoch: '1919-1945', floorsEst: 4 };
  const cao = { freguesia: 'Misericórdia', municipality: 'Lisboa', parishCode: '110673', municipalityCode: '1106' };
  const lidar = { height: 14.27, samples: 19, coverage: 0.95 };
  await Promise.all([
    writeRows(join(root, 'buildings-epoch/0/-1_0.ndjson.gz'), [{ id: -20, ...bgri }]),
    writeRows(join(root, 'buildings-epoch/0/0_0.ndjson.gz'), [{ id: -20, epoch: 'after-2010' }]),
    writeRows(join(root, 'buildings-admin/0/-2_1.ndjson.gz'), [{ id: -20, ...cao }]),
    writeRows(join(root, 'buildings-height/0/-1_0.ndjson.gz'), [{ id: -20, ...lidar }, { id: 20, height: 0 }]),
    writeRows(join(root, 'buildings-height/1/-1_0.ndjson.gz'), [{ id: 20, ...lidar }]),
  ]);
  job.enrichmentHash = await createEnrichmentFingerprint(root)(job);
  assert.match(job.enrichmentHash, /^[a-f0-9]{64}$/);
  const { buildings: priors } = await loadCellEnrichment(root, job);
  assert.deepEqual(priors, new Map([[-20, { bgri, caop: cao, lidar }]]));

  const ring = rectangle(-20, 20);
  const feature = { id: -20, centroid: [-20, 20], box: bounds(ring), rings: [ring], tags: { building: 'house' } };
  const stats = { shared: 0, fallback: 0 };
  let context;
  const archetypes = { classifyBuilding(building, ctx) { context = ctx; return fallbackClassifier(building, ctx); } };
  const index = new SpatialIndex([]);
  classify(feature, 0, index, index, { archetypes, landmarks: [] }, stats, priors.get(feature.id));
  assert.equal(context.zone, 0);
  assert.deepEqual({ bgri: context.bgri, caop: context.caop, lidar: context.lidar }, priors.get(feature.id));
  assert.deepEqual(stats.enrichment, { bgri: true, caop: true, lidar: true });
  assert.equal(stats.shared, 1);
  await writeRows(join(root, 'buildings-height/0/-1_0.ndjson.gz'), [{ id: -20, ...lidar, height: 14.28 }]);
  await assert.rejects(loadCellEnrichment(root, job), /sidecars changed during the bake/);
});

test('empty enrichment leaves tile bytes intact and resume refreshes credits after sidecar edits', async t => {
  const root = await fixture(t);
  const features = join(root, 'features'), out = join(root, 'tiles'), enrich = join(root, 'enrich');
  const job = { zone: 0, bx: -1, by: 0 };
  const snapshot = { zone: 0, level: 0, x: -1, y: 0 };
  const receipt = receiptPath(out, 'bin', job);
  await mkdir(enrich);
  await writeRows(join(features, '0/-1_0.ndjson.gz'), [
    { id: -71, t: 'b', tags: { building: 'house' }, rings: [rectangle(-20, 20)] },
  ]);
  const args = ['--features', features, '--terrain', 'none', '--out', out, '--threads', '1'];
  const plain = parseArgs(args), enriched = parseArgs([...args, '--enrich', enrich]);
  const credits = async () => (await readJson(join(out, 'manifest.json'))).credits;
  const provenance = async () => (await readJson(join(out, 'manifest.json'))).enrichment;
  const readSnapshot = () => readFile(tilePath(out, 'bin', snapshot));
  await runBake(plain, quiet);
  const base = await readSnapshot();
  const baseCredits = await credits();
  assert.equal(baseCredits.length, 2);
  assert.match(baseCredits[0], /OpenStreetMap.*ODbL/);
  assert.match(baseCredits[1], /Copernicus WorldDEM-30/);
  const [{ tiles }] = await listReceipts(plain);
  const level3 = { ...snapshot, level: 3 };
  const paths = [...tiles, level3].map(tile => tilePath(out, 'bin', tile));
  const bytes = () => Promise.all(paths.map(file => readFile(file)));
  const originalTiles = await bytes();
  assert.equal((await runBake(enriched, quiet)).cellsSkipped, 1);
  await runBake({ ...enriched, force: true }, quiet);
  assert.deepEqual(await bytes(), originalTiles);
  assert.deepEqual(await credits(), baseCredits);

  const sidecar = join(enrich, 'buildings-epoch/0/-1_0.ndjson.gz');
  await writeRows(sidecar, [{ id: -71, epoch: '1919-1945', floorsEst: 4 }]);
  await writeRows(join(enrich, 'buildings-admin/0/-1_0.ndjson.gz'), [{ id: -70, municipality: 'Lisboa' }]);
  assert.equal((await runBake(enriched, quiet)).cellsProcessed, 1);
  const initial = await readJson(receipt);
  const active = await provenance();
  assert.deepEqual(Object.keys(initial.enrichmentSources), ['bgri', 'caop']);
  assert.deepEqual(Object.keys(active), ['bgri']);
  assert.match(active.bgri.contentHash, /^[a-f0-9]{64}$/);
  assert.deepEqual((await credits()).slice(0, 2), baseCredits);
  assert.equal((await credits()).length, 3);
  assert.match((await credits())[2], /Censos 2021, BGRI/);
  assert.equal((await runBake(enriched, quiet)).cellsSkipped, 1);
  await writeRows(sidecar, [{ id: -71, epoch: '1946-1960', floorsEst: 3 }]);
  assert.equal((await runBake(enriched, quiet)).cellsProcessed, 1);
  const updated = await readJson(receipt);
  assert.notEqual(updated.enrichmentHash, initial.enrichmentHash);
  assert.notEqual(updated.enrichmentSources.bgri, initial.enrichmentSources.bgri);
  assert.equal(updated.enrichmentSources.caop, initial.enrichmentSources.caop);
  assert.notEqual((await provenance()).bgri.contentHash, active.bgri.contentHash);
  assert.equal((await runBake(plain, quiet)).cellsProcessed, 1);
  assert.deepEqual(await readSnapshot(), base);
  assert.deepEqual(await credits(), baseCredits);
  assert.deepEqual(await provenance(), {});
  await writeFile(receipt, JSON.stringify({ ...await readJson(receipt), v: 1 }));
  assert.equal(await verifiedReceipt(out, 'bin', job, plain.source), null);
});
