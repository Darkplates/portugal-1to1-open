import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { ARCH, BF, PT, RF, ROAD, STYLE } from '../../shared/enums.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { PRESETS, TRIANGLES } from '../../client/decor/batches.js';
import { build } from '../../client/decor/build.js';
import { shopKind, shopPointAttr } from '../../client/decor/poi.js';
import { makeDemoTile, rectangle } from '../../client/decor/demo.js';
import { makeSites, streetEnds } from '../../client/decor/sites.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { createGameServer } from '../../server/server.mjs';
import './render.js';

function assertPayload(data, quality = 'high') {
  let triangles = data.labels.length * 2;
  for (const batch of data.batches) {
    assert.ok(Object.hasOwn(TRIANGLES, batch.model));
    assert.ok(['', 'june', 'december'].includes(batch.season));
    assert.ok(batch.matrices instanceof Float32Array);
    assert.ok(batch.colors instanceof Uint8Array);
    assert.equal(batch.matrices.length / 16, batch.colors.length / 3);
    assert.ok(batch.matrices.every(Number.isFinite));
    assert.ok(batch.matrices.length > 0);
    triangles += batch.matrices.length / 16 * TRIANGLES[batch.model];
    for (let i = 0; i < batch.matrices.length; i += 16) {
      assert.equal(batch.matrices[i + 15], 1);
      assert.ok(batch.matrices[i + 12] >= -16 && batch.matrices[i + 12] <= 528);
      assert.ok(batch.matrices[i + 14] <= 16 && batch.matrices[i + 14] >= -528);
    }
  }
  assert.equal(triangles, data.triangles);
  assert.equal(data.draws, data.batches.length + Number(data.labels.length > 0));
  assert.ok(data.draws <= 20);
  assert.ok(triangles <= PRESETS[quality].triangles);
  assert.ok(data.labels.length <= PRESETS[quality].labels);
}

test('empty, sea-only, coarse and degenerate tiles are safe', () => {
  assert.deepEqual(build(null), {});
  assert.deepEqual(build({ level: 2, buildings: [{}] }), {});
  assert.deepEqual(build({ level: 0, buildings: [], roads: [], points: [] }), {});
  assert.deepEqual(build({
    size: 512, zone: 0, level: 0,
    buildings: [{ ring: new Float32Array([0, 0, 0, 0, NaN, 0, 10, 10]), baseZ: 0, groundZ: 0, height: 7 }],
    roads: [{ name: 'Degenerate', cls: ROAD.RESIDENTIAL, pts: new Float32Array([0, 0, 0, 0]) }],
    points: [{ x: NaN, y: 1, kind: PT.KIOSK, name: 'Invalid' }],
  }), {});
});

test('Alfama has named shops, terrace, green cross, laundry, railing and June decor', () => {
  const { tile, street } = makeDemoTile('alfama');
  const { data } = build(tile);
  assertPayload(data);
  const required = ['streetPlate', 'cafe', 'terrace', 'pastry', 'pharmacy', 'post', 'atm', 'tasca', 'menu',
    'butcher', 'grocery', 'florist', 'tobacconist', 'kiosk', 'newsstand', 'railing',
    'laundry', 'santos', 'basil', 'shutter', 'flowerPot', 'calcadaKerb', 'pilarete', 'houseNumber', 'manhole'];
  for (const key of required) assert.ok(data.counts[key], key);
  const labels = data.labels.filter(label => label.title === street);
  assert.equal(labels.length, 2);
  assert.ok(labels.every(label => label.subtitle === 'Santa Maria Maior' && label.theme === 'lisbon'));
  assert.ok(data.labels.some(label => label.title === 'Café da Travessa'));
  assert.ok(data.labels.some(label => label.title === 'Lisboa' && label.horizontal));
  const neon = data.batches.find(batch => batch.model === 'lamp' && !batch.season);
  assert.equal(neon.matrices.length, 32);
  assert.ok(neon.colors[1] > neon.colors[0] * 2);
  assert.ok(data.batches.some(batch => batch.season === 'june' && batch.model === 'fish'));
  assert.ok(!data.batches.some(batch => batch.season === 'december'));
});

test('Baixa street banks Christmas geometry separately and validates quality presets', () => {
  const { tile } = makeDemoTile('baixa');
  let budget = 0;
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const { data } = build(tile, { quality });
    assertPayload(data, quality);
    assert.ok(data.triangles >= budget);
    budget = data.triangles;
  }
  const { data } = build(tile);
  assert.ok(data.counts.christmas > 0);
  assert.ok(data.batches.some(batch => batch.season === 'december' && batch.model === 'lamp'));
});

test('source tags distinguish commercial categories and qualified names are retained', () => {
  for (const [tags, expected] of [
    [{ shop: 'pastry' }, 'pastry'], [{ amenity: 'cafe' }, 'cafe'], [{ shop: 'butcher' }, 'butcher'],
    [{ shop: 'convenience' }, 'grocery'], [{ shop: 'florist' }, 'florist'], [{ shop: 'newsagent' }, 'tobacconist'],
    [{ amenity: 'post_office' }, 'post'], [{ amenity: 'atm' }, 'atm'], [{ amenity: 'restaurant' }, 'restaurant'],
  ]) {
    assert.equal(shopKind({ kind: PT.POI_OTHER, name: 'Santa Rosa', tags }), expected);
  }
  assert.equal(shopKind({ kind: PT.POI_FOOD, name: 'Tasca do Zé' }), 'tasca');
  assert.equal(shopKind({ kind: PT.POI_SHOP, name: 'Talho do Bairro' }), 'butcher');
  assert.equal(shopKind({ kind: PT.POI_OTHER, name: 'CTT — Rossio' }), 'post');
  assert.equal(shopKind({ kind: PT.BENCH, name: 'Tabacaria' }), null);
  const { tile } = makeDemoTile('baixa');
  const post = tile.points.find(point => point.tags?.amenity === 'post_office');
  const butcher = tile.points.find(point => point.tags?.shop === 'butcher');
  post.name = 'CTT — Rossio';
  butcher.name = 'Santa Rosa';
  tile.decor.poiTags = { [butcher.id]: butcher.tags };
  delete butcher.tags;
  const labels = build(tile).data.labels;
  assert.ok(labels.some(label => label.title === 'Rossio' && label.theme === 'painted'));
  assert.ok(labels.some(label => label.title === 'Santa Rosa' && label.subtitle === ''));
  assert.ok(!labels.some(label => label.theme === 'atm'));
});

test('baked commercial subtypes round-trip PTT1, including names with no category hint', () => {
  const { tile } = makeDemoTile('alfama');
  const point = tile.points.find(p => p.tags?.shop === 'butcher');
  point.name = 'Santa Rosa';
  point.attr = shopPointAttr(point.kind, { ...point.tags, name: point.name });
  const decoded = decodeTile(encodeTile(tile));
  assert.equal(shopKind(decoded.points.find(p => p.id === point.id)), 'butcher');
  const { data } = build(decoded);
  assert.ok(data.labels.some(label => label.title === 'Santa Rosa' && label.subtitle === ''));
  assert.ok(data.placements.some(p => p.pointId === point.id && p.shop === 'butcher'));
  assert.equal(shopPointAttr(PT.STREET_LAMP, { name: 'Talho' }), 0);
});

test('shared same-name vertices and clipped ends do not become false street terminals', () => {
  const { tile } = makeDemoTile('alfama');
  tile.roads = [
    { id: 1, cls: ROAD.RESIDENTIAL, name: 'Rua de São José', pts: Float32Array.of(0, 55, 55, 55, 110, 55) },
    { id: 2, cls: ROAD.RESIDENTIAL, name: 'Rua de São José', pts: Float32Array.of(110, 55, 150, 55, 180, 55) },
    { id: 3, cls: ROAD.STEPS, name: 'Escadinhas', pts: Float32Array.of(180, 55, 180, 68) },
    { id: 4, cls: ROAD.RESIDENTIAL, name: 'Tunnel', pts: Float32Array.of(20, 54, 80, 5), flags: RF.TUNNEL },
  ];
  assert.deepEqual(streetEnds(makeSites(tile)).map(end => [end.road.id, end.x, end.y]),
    [[2, 180, 55], [3, 180, 55], [3, 180, 68]]);
  tile.decor.streetEndpoints = { 2: [], 3: [[180, 68.04]] };
  assert.deepEqual(streetEnds(makeSites(tile)).map(end => [end.road.id, end.x, end.y]), [[3, 180, 68]]);
});

test('facade placement excludes party walls, holes, underground and replaced footprints', () => {
  const { tile } = makeDemoTile('baixa');
  const b = tile.buildings[0];
  tile.buildings = [
    { ...b, id: 1, ring: rectangle(60, 60, 15, 15), holes: [rectangle(64, 64, 6, 6)] },
    { ...b, id: 2, ring: rectangle(75, 60, 15, 15) },
    { ...b, id: 3, ring: rectangle(100, 60, 15, 15), flags: BF.UNDERGROUND },
    { ...b, id: 4, ring: rectangle(120, 60, 15, 15), flags: BF.LANDMARK },
  ];
  const sites = makeSites(tile);
  assert.equal(sites.buildingAt(65, 65), null);
  assert.equal(sites.buildingAt(105, 65), null);
  assert.equal(sites.buildingAt(125, 65).building.id, 4);
  assert.equal(sites.wallNear(126, 57, { radius: 5 }), null);
  assert.equal(sites.wallNear(75, 68, { radius: 4, facing: false }), null);
  assert.equal(sites.wallNear(67, 57, { radius: 6 }).wall.model.building.id, 1);
});

test('modern fittings and folding racks are deterministic and compatible with negative tile indices', () => {
  const { tile } = makeDemoTile('alfama');
  for (const b of tile.buildings.slice(0, 5)) {
    b.archetype = ARCH.MODERN_APARTMENT;
    b.style = STYLE.LISBOA_MODERN;
  }
  const { data } = build(tile, { quality: 'ultra' });
  assert.ok(data.counts.satelliteDish);
  assert.ok(data.counts.airConditioner);
  const allAlfama = makeDemoTile('alfama').tile;
  assert.ok(build(allAlfama, { quality: 'ultra' }).data.counts.estendal);
  const shuffled = { ...tile, points: [...tile.points].reverse(), roads: [...tile.roads].reverse(),
    buildings: [...tile.buildings].reverse() };
  assert.deepEqual(build(shuffled, { quality: 'ultra', time: 23 }).data, data);
  assert.ok(tile.x < 0 && tile.y < 0);
});

test('engine worker places typed arrays and label metadata in payload.plugins.decor', async () => {
  const { tile } = makeDemoTile('alfama');
  const { x, y, zone, level } = tile;
  const payload = await buildTilePayload({ x, y, zone, level, key: 'demo' }, tile, { plugins: { decor: build } });
  assertPayload(payload.plugins.decor);
  assert.equal(payload.instances.length, 0);
  const original = payload.plugins.decor.batches[0].matrices;
  assert.ok(transferables(payload).includes(original.buffer));
  const clone = structuredClone(payload, { transfer: transferables(payload) });
  assert.ok(clone.plugins.decor.batches[0].matrices.length > 0);
  assert.equal(original.byteLength, 0);
});

test('CAOP building metadata and actual house numbers take precedence over fallbacks', () => {
  const { tile, street } = makeDemoTile('alfama');
  tile.decor.buildings = Object.fromEntries(tile.buildings.map(b => [b.id, { freguesia: 'São Vicente', municipality: 'Lisboa' }]));
  const addressed = tile.buildings.find(b => b.id === 212);
  tile.decor.houseNumbers = { [addressed.id]: '18A' };
  const plates = build(tile).data.labels;
  assert.ok(plates.filter(plate => plate.title === street).every(plate => plate.subtitle === 'São Vicente'));
  assert.ok(plates.some(plate => plate.title === '18A' && plate.theme === 'number'));
});

test('project server serves the standalone preview and its baked tile URLs', async t => {
  const baked = existsSync(new URL('../../data/tiles-lisbon-flat/manifest.json', import.meta.url));
  const game = await createGameServer({ tiles: ['data/tiles-lisbon-flat'], logger: { warn() {}, error() {} } });
  t.after(game.close);
  await new Promise((resolve, reject) => {
    game.server.once('error', reject);
    game.server.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${game.server.address().port}`;
  const page = await fetch(`${base}/decor/preview.html?selftest=1`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /three@0\.170\.0\/build\/three.module.js/);
  assert.match(html, /id="date"/);
  assert.match(html, /id="season"/);
  for (const url of ['preview.js', 'plugin.js', 'build.js', 'azulejo.js', 'text.js', 'models.js']) {
    const response = await fetch(`${base}/decor/${url}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /javascript/);
    await response.arrayBuffer();
  }
  if (!baked) return t.diagnostic('Skipped preview tile URLs because the local flat bake is unavailable');
  for (const key of ['alfama', 'baixa']) {
    const { tile } = makeDemoTile(key);
    const response = await fetch(`${base}/tiles/0/0/${tile.x}/${tile.y}.bin`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-encoding'), 'gzip');
    const data = decodeTile(await response.arrayBuffer());
    assert.ok(build(data).data?.draws > 0);
  }
});

function measure(tile, repeat) {
  for (let i = 0; i < 5; i++) build(tile);
  const times = [];
  let data;
  for (let i = 0; i < repeat; i++) {
    const start = performance.now();
    ({ data } = build(tile));
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  assertPayload(data);
  const instanceBytes = data.batches.reduce((n, batch) => n + batch.colors.byteLength + batch.matrices.byteLength, 0);
  return { data, summary: {
    buildings: tile.buildings.length, roads: tile.roads.length, points: tile.points.length,
    drawCalls: data.draws, triangles: data.triangles, labels: data.labels.length, instanceBytes,
    p50: +times[Math.floor(repeat * .5)].toFixed(2), p95: +times[Math.floor(repeat * .95)].toFixed(2),
  } };
}

test('1,500-building synthetic stress tile obeys the high placement budget', t => {
  const { tile } = makeDemoTile('alfama');
  const seed = tile.buildings[0];
  for (let i = 0; tile.buildings.length < 1500; i++) {
    const x = 10 + (i % 40) * 12.35, y = 10 + Math.floor(i / 40) * 12.35;
    if (x > 210 && x < 280 && y > 220 && y < 300) continue;
    tile.buildings.push({ ...seed, id: 20_000 + i, ring: rectangle(x, y, 5, 6) });
  }
  for (let i = 0; i < 180; i++) {
    const x = 7 + (i % 18) * 27.5, y = 7 + Math.floor(i / 18) * 49;
    tile.roads.push({ ...tile.roads[1], id: 30_000 + i, name: `Rua ${i}`, pts: Float32Array.of(x, y, x + 12, y, x + 23, y) });
  }
  const { summary } = measure(tile, 25);
  t.diagnostic(JSON.stringify(summary));
});

test('dense flat Lisbon tiles meet the measured rendering budgets with real names', t => {
  const fixtures = [
    ['Camões', '-172/-207.bin.gz'], ['Alfama', '-170/-207.bin.gz'], ['Baixa', '-171/-207.bin.gz'],
  ];
  const directory = new URL('../../data/tiles-lisbon-flat/0/0/', import.meta.url);
  if (!fixtures.every(([, name]) => existsSync(new URL(name, directory)))) return t.skip('Local Lisbon bake unavailable');
  for (const [district, name] of fixtures) {
    const tile = decodeTile(gunzipSync(readFileSync(new URL(name, directory))));
    const { data, summary } = measure(tile, 25);
    const names = new Set(tile.roads.map(road => road.name));
    const plates = data.labels.filter(label => label.theme === 'lisbon');
    assert.ok(plates.length > 0, district);
    assert.ok(plates.every(plate => names.has(plate.title)), district);
    assert.ok(data.labels.some(label => label.title === 'Lisboa'), district);
    t.diagnostic(`${district} ${JSON.stringify(summary)}`);
  }
});
