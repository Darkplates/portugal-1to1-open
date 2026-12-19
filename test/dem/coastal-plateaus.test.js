import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { indexCoastline } from '../../client/ground/coastline.js';
import { l2CellOf, project } from '../../shared/geo.js';
import { readCoastlines } from '../../pipeline/bake/coastline.js';
import { groundSurface, landcoverGrid } from '../../pipeline/bake/terrain.js';
import { LC } from '../../shared/enums.js';
import { buildCell } from '../../pipeline/dem/cell-builder.js';
import { COASTAL_PLATEAU_CONTROLS, coastalPlateauFloor, indexCoastalPlateaus,
  planCoastalPlateaus, repairPlateauCell } from '../../pipeline/dem/coastal-plateaus.js';
import { openCopernicus } from '../../pipeline/dem/copernicus.js';
import { refineTerrain } from '../../pipeline/dem/refine-terrain.mjs';
import { openTerrainStore, writeTerrainCell } from '../../pipeline/dem/terrain-store.js';

const coast = indexCoastline([
  [-80, -160, 80, -160, 80, 72, 22, 72, 22, 152, -22, 152, -22, 72, -80, 72, -80, -160],
  [-12, 176, 12, 176, 12, 192, -12, 192, -12, 176],
]);
const plateau = { zone: 0, x: 0, y: 112, height: 58, core: 48, radius: 112 };

function narrowShelf(originX) {
  const n = 17, step = 16, originY = 0;
  const dsm = new Float32Array(n * n).fill(13), open = new Float32Array(n * n).fill(8);
  const water = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) dsm.fill(j < 5 ? 62 : 13, j * n, (j + 1) * n);
  for (let j = 0; j < 5; j++) open.fill(59, j * n, (j + 1) * n);
  // A mapped inland pool and WBM land on both the sea and detached stack.
  if (originX === 0) water[8 * n + 1] = 2;
  return { n, step, originX, originY, dsm, open, water };
}

test('a narrow promontory retains its plateau to the cliff edge on both sides of a cell seam', () => {
  const west = narrowShelf(-256), east = narrowShelf(0);
  const a = repairPlateauCell(west, coast, [plateau]);
  const b = repairPlateauCell(east, coast, [plateau]);
  for (const field of ['dsm', 'open', 'water']) {
    for (let j = 0; j < west.n; j++) assert.equal(a[field][j * west.n + west.n - 1], b[field][j * east.n]);
  }
  const i = (x, y) => y / east.step * east.n + x / east.step;
  assert.equal(b.dsm[i(0, 144)], 58);
  assert.equal(b.open[i(0, 144)], 58);
  assert.equal(b.open[i(0, 160)], 8, 'offshore WBM land does not receive a lift');
  assert.equal(b.open[i(0, 176)], 8, 'the detached stack remains separate');
  assert.equal(b.open[i(16, 128)], 8, 'an inland water sample stays intact');
  assert.equal(b.dsm[i(0, 64)], 62, 'existing high terrain remains intact');
  assert.deepEqual(b.water, east.water);
  assert.equal(east.dsm[i(0, 144)], 13);
  assert.equal(repairPlateauCell({ ...east, ...b }, coast, [plateau]), null);
});

test('sub-grid crest follows the vector shore and preserves earlier cliff and waterfront cuts', () => {
  const seaCut = { water: 1, ceiling: -2 }, quayCut = { water: 3, ceiling: 3 };
  const legacy = () => (x, y) => y > 152 ? seaCut : x < -5 ? quayCut : undefined;
  const overlay = indexCoastalPlateaus({ version: 1, plateaus: [plateau] }, legacy,
    (_zone, x) => x === 10 ? 2 : 0);
  const at = overlay(0, { minX: -32, maxX: 32, minY: 0, maxY: 200 }, coast);
  assert.deepEqual(at(0, 151.99), { water: 0, floor: 58 });
  assert.equal(at(0, 152.01), seaCut);
  assert.equal(at(-10, 112), quayCut);
  assert.equal(at(10, 112), undefined);
  assert.equal(coastalPlateauFloor(plateau, coast, 0, 176), undefined);
  const blend = coastalPlateauFloor(plateau, coast, 0, 32);
  assert.ok(blend > 0 && blend < 58);
  assert.equal(coastalPlateauFloor(plateau, coast, 0, 0), undefined);
});

const [control] = COASTAL_PLATEAU_CONTROLS;
const { zone, x, y } = control;
const [bx, by] = l2CellOf(x, y);
const rawDir = 'data/raw/dem', base = 'data/terrain-v5', features = 'data/features-v4';
const hasRaw = existsSync(rawDir) && readdirSync(rawDir).some(name => /N37_00_W009_00_DEM\.tif$/i.test(name));
const hasFeatures = existsSync(join(features, String(zone)));
const hasStore = existsSync(join(base, String(zone), `${bx}_${by}.bin`)) && hasFeatures;
const localBox = { minX: Math.floor(x / 512) * 512, minY: Math.floor(y / 512) * 512, size: 512 };
localBox.maxX = localBox.minX + localBox.size;
localBox.maxY = localBox.minY + localBox.size;

async function capeCoast() {
  return indexCoastline((await readCoastlines(features, new Set([zone])))[zone]);
}

test('a fresh build from the raw Cape St Vincent TIFF recovers at least 50 m at the lighthouse', {
  skip: !hasRaw ? 'raw Cape St Vincent Copernicus TIFF is unavailable' : !hasFeatures ? 'OSM coastline inputs unavailable' : false,
}, async t => {
  const root = mkdtempSync(join(tmpdir(), 'pt-dem-coastal-raw-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const mosaic = openCopernicus(rawDir);
  let cell;
  try {
    const raw = {};
    mosaic.sample(-8.99653455, 37.02297332, raw);
    t.diagnostic('Raw lighthouse DSM and WBM: ' + JSON.stringify(raw));
    cell = buildCell(mosaic, zone, bx, by);
    assert.ok(cell);
  } finally {
    mosaic.close();
  }
  const input = join(root, 'input');
  writeTerrainCell(input, zone, bx, by, cell);
  const coast = await capeCoast();
  const source = openTerrainStore(input);
  const plateaus = planCoastalPlateaus(source, { [zone]: coast }, [control]);
  const original = source.getCell(zone, bx, by);
  const out = join(root, 'out');
  writeTerrainCell(out, zone, bx, by, repairPlateauCell(original, coast, plateaus) ?? original);
  assert.ok(openTerrainStore(out).sample(zone, x, y) >= 50);
});

test('regional v5 refinement restores the real lighthouse and leaves the existing coastal sidecars intact', {
  skip: hasStore ? false : 'the v5 terrain cell or OSM coastline inputs are unavailable',
}, async t => {
  const root = mkdtempSync(join(tmpdir(), 'pt-dem-coastal-regional-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const out = join(root, 'terrain-v6');
  const stats = await refineTerrain({ base, out, features, cell: [`${zone}/${bx}/${by}`], log: () => {} });
  assert.equal(stats.version, 6);
  assert.equal(stats.cells, 1);
  assert.equal(stats.changedCells, 1);
  const before = openTerrainStore(base), after = openTerrainStore(out);
  assert.deepEqual(after.getCell(zone, bx, by).water, before.getCell(zone, bx, by).water);
  for (const name of ['shore-cuts.json', 'waterfront.json']) {
    assert.ok(readFileSync(join(base, name)).equals(readFileSync(join(out, name))), name);
  }
  for (const field of ['dsm', 'open']) assert.ok(after.sample(zone, x, y, field) >= 50);
  const coast = await capeCoast();
  const ground = groundSurface(after, zone, localBox, [], [], null, coast);
  const [seaX, seaY] = project(zone, -8.9972, 37.02287);
  assert.ok(ground.sample(x, y) >= 50);
  assert.equal(ground.sample(seaX, seaY), -2);
  const land = landcoverGrid(after, zone, localBox, [], [], null, coast);
  const landcoverAt = (e, n) => land.cls[Math.floor((n - localBox.minY) / 4) * land.n +
    Math.floor((e - localBox.minX) / 4)];
  assert.notEqual(landcoverAt(x, y), LC.SEA);
  assert.equal(landcoverAt(seaX, seaY), LC.SEA);
});
