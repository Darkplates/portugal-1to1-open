import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { project, unproject } from '../../shared/geo.js';
import { extractFeatures } from '../../pipeline/osm/extract.mjs';
import { nodeZone, normalizeRing, signedDoubleArea } from '../../pipeline/osm/geometry.js';
import { assembleRings } from '../../pipeline/osm/multipolygon.js';
import { classifyWay } from '../../pipeline/osm/tags.js';
import { readPbf } from '../../pipeline/osm/pbf.js';
import { collectPacked, packedCount, PackedReader, ProtoReader } from '../../pipeline/osm/protobuf.js';
import { fixture, varint } from './fixture.js';

const run = promisify(execFile);
const CLI = fileURLToPath(new URL('../../pipeline/osm/extract.mjs', import.meta.url));
const REAL_PBF = fileURLToPath(new URL('../../data/raw/portugal-latest.osm.pbf', import.meta.url));
const LISBON = [-9.25, 38.68, -9.08, 38.80];

function parseLines(text) {
  return text.trim() ? text.trim().split('\n').map(line => JSON.parse(line)) : [];
}

async function tempDir(t, prefix = 'w01-extract-') {
  const root = await realpath(tmpdir());
  const dir = await mkdtemp(join(root, prefix));
  t.after(async () => {
    const target = await realpath(dir);
    assert.equal(target, dir);
    assert.equal(dirname(target), root);
    await rm(target, { recursive: true, force: true });
  });
  return dir;
}

async function buckets(dir) {
  const results = new Map();
  for (const zone of await readdir(dir, { withFileTypes: true })) {
    if (!zone.isDirectory()) continue;
    for (const file of await readdir(join(dir, zone.name))) {
      assert.match(file, /^-?\d+_-?\d+\.ndjson\.gz$/);
      const text = gunzipSync(await readFile(join(dir, zone.name, file))).toString('utf8');
      results.set(`${zone.name}/${file}`, parseLines(text));
    }
  }
  return results;
}

function makeNode(id, x, y, tags, zone = 0) {
  const [lon, lat] = unproject(zone, x, y);
  return { id, lon, lat, tags };
}

function testFixture() {
  const nodes = [
    makeNode(1, -89000, -105000, { place: 'city', name: 'Lisboa', population: '10 020', note: 'hidden' }),
    makeNode(2, -88900, -105000, { ele: '34' }), makeNode(3, -88900, -104900, { natural: 'tree', ele: '35' }),
    makeNode(4, -89000, -104900), makeNode(5, -88975, -104975), makeNode(6, -88925, -104975),
    makeNode(7, -88925, -104925), makeNode(8, -88975, -104925),
    makeNode(9, -88800, -104900), makeNode(10, -88800, -104800), makeNode(11, -88700, -104800),
    makeNode(12, -88700, -104900), makeNode(13, -88791, -104887), makeNode(14, -88791, -104875),
    makeNode(15, -88779, -104875), makeNode(16, -8194, -700), makeNode(17, -8190, -700),
    makeNode(18, 60, 200, { tourism: 'museum', wikidata: 'Q42', name: 'Museu' }, 1),
    makeNode(19, 9, 20, { place: 'village', name: 'Ilha' }, 2),
    { id: 20, lon: -12, lat: 36 }, { id: 21, lon: -11.999, lat: 36 },
  ];
  const ways = [
    { id: 101, refs: [2, 1, 4], tags: {} }, { id: 102, refs: [2, 3], tags: {} },
    { id: 103, refs: [4, 3], tags: {} }, { id: 104, refs: [5, 6, 7, 8, 5], tags: {} },
    { id: 105, refs: [9, 10, 11, 12, 9], tags: { building: 'yes' } },
    { id: 110, refs: [1, 2, 3, 4, 1], tags: { highway: 'pedestrian', area: 'yes', name: 'Praça' } },
    { id: 111, refs: [1, 2, 3, 4, 1], tags: { highway: 'pedestrian', area: 'no', name: 'Rua Garrett' } },
    { id: 112, refs: [16, 17], tags: { highway: 'residential' } },
    { id: 113, refs: [1, 2], tags: { building: 'yes' } },
    { id: 114, refs: [1, 2, 1], tags: { building: 'yes' } },
    { id: 115, refs: [1, 99, 2], tags: { highway: 'path' } },
    { id: 116, refs: [1, 2], tags: { historic: 'memorial', wikidata: 'Q123', name: 'Memorial' } },
    { id: 117, refs: [20, 21], tags: { natural: 'tree_row' } },
    { id: 120, refs: [13, 14, 15, 13], tags: { building: 'yes', height: '15' } },
    { id: 121, refs: [13, 14, 15, 13], tags: { 'building:part': 'yes' } },
  ];
  const relations = [
    { id: 41, tags: { type: 'multipolygon', building: 'yes', name: 'Pátios' }, members: [
      { id: 103, role: 'outer' }, { id: 102, role: 'outer' }, { id: 101, role: 'outer' },
      { id: 104, role: 'inner' }, { id: 105, role: 'outer' },
    ] },
    { id: 42, tags: { type: 'building' }, members: [{ id: 120, role: 'outline' }, { id: 121, role: 'part' }] },
  ];
  return fixture([{ relations }, { nodes: nodes.slice(10).reverse() }, { ways }, { nodes: nodes.slice(0, 10) }]);
}

test('joins reversed member ways, preserves a separate cycle and counts dangling chains', () => {
  const results = assembleRings([
    { id: 5, refs: [9, 4] }, { id: 2, refs: [4, 3] }, { id: 1, refs: [2, 1, 4] },
    { id: 4, refs: [2, 3] }, { id: 6, refs: [10, 11, 12, 10] },
  ]);
  assert.equal(results.invalid, 1);
  assert.deepEqual(results.rings, [
    { refs: [4, 3, 2, 1, 4], members: [2, 4, 1] }, { refs: [10, 11, 12, 10], members: [6] },
  ]);
});

test('rejects degenerate and self-intersecting rings and retains the anchor when reversing', () => {
  assert.equal(normalizeRing([[0, 0], [1, 0], [2, 0], [0, 0]]), null);
  assert.equal(normalizeRing([[0, 0], [1, 0], [NaN, 2], [0, 0]]), null);
  assert.equal(normalizeRing([[0, 0], [5, 5], [0, 5], [2, 0], [0, 0]]), null);
  assert.equal(normalizeRing([[0, 0], [0, 4], [2, 4], [1, 4], [3, 0], [0, 0]]), null);
  assert.deepEqual(normalizeRing([[0, 0], [0, 2], [2, 2], [2, 0], [0, 0]]), [[0, 0], [2, 0], [2, 2], [0, 2]]);
});

test('applies area overrides and assigns all inclusive longitude boundaries', () => {
  const nodeBatch = { lats: new Int32Array(8),
    lons: new Int32Array([-120000000, -119999999, -200000000, -199999999, -265000000, -264999999, -300000000, -299999999]) };
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => nodeZone(nodeBatch, i)), [1, 0, 4, 1, 3, 4, 2, 3]);
  assert.equal(classifyWay({ 'building:part': 'yes' }, true), 'b');
  assert.equal(classifyWay({ place: 'square' }, true), 'a');
  assert.equal(classifyWay({ leisure: 'park', area: 'no' }, true), null);
  assert.equal(classifyWay({ man_made: 'pier', area: 'no' }, true), 'l');
  assert.equal(classifyWay({ man_made: 'quay' }, false), 'l');
  assert.equal(classifyWay({ man_made: 'quay' }, true), 'a');
  assert.equal(classifyWay({ leisure: 'slipway' }, false), 'l');
  assert.equal(classifyWay({ leisure: 'slipway' }, true), 'a');
  assert.equal(classifyWay({ railway: 'rail' }, true), 'l');
  assert.equal(classifyWay({ natural: 'coastline' }, false), 'l');
  assert.equal(classifyWay({ natural: 'cliff', area: 'yes' }, true), 'l');
  assert.equal(classifyWay({ natural: 'ridge' }, false), 'l');
  assert.equal(classifyWay({ natural: 'arete', area: 'yes' }, true), 'l');
  assert.equal(classifyWay({ wall: 'castle_wall' }, false), 'l');
  assert.equal(classifyWay({ man_made: 'windmill', building: 'no' }, true), null);
  assert.equal(classifyWay({ man_made: 'windmill', area: 'no' }, true), null);
  assert.equal(classifyWay({ man_made: 'windmill' }, false), null);
});

test('emits waterfront ways and flags only paved squares and pedestrian areas touching mapped water', async t => {
  const dir = await tempDir(t);
  const pbf = join(dir, 'fixture.osm.pbf'), out = join(dir, 'features');
  const nodes = [];
  function ring(x, y, w = 20) {
    const refs = [[x, y], [x + w, y], [x + w, y + w], [x, y + w]].map(([e, n]) => {
      const id = nodes.length + 1;
      nodes.push(makeNode(id, e, n));
      return id;
    });
    return [...refs, refs[0]];
  }
  const dry = ring(-60, 200);
  const square = ring(-8192, 200);
  const grass = ring(-8192, 225);
  const water = ring(-8292, 150, 100);
  const pedestrian = ring(-8200, 245);
  const pier = ring(-8290, 150);
  const hole = ring(-8260, 175, 40);
  const islandSquare = ring(-8250, 185);
  const ways = [
    { id: 21, refs: square, tags: { place: 'square' } },
    { id: 22, refs: dry, tags: { place: 'square', surface: 'sett' } },
    { id: 23, refs: grass, tags: { place: 'square', surface: 'grass' } },
    { id: 24, refs: pedestrian, tags: {} },
    { id: 25, refs: square.slice(0, 2), tags: { man_made: 'quay' } },
    { id: 26, refs: square, tags: { man_made: 'quay' } },
    { id: 27, refs: dry, tags: { leisure: 'slipway' } },
    { id: 28, refs: square.slice(0, 2), tags: { leisure: 'slipway' } },
    { id: 29, refs: pier, tags: { man_made: 'pier' } },
    { id: 30, refs: water, tags: {} },
    { id: 31, refs: hole, tags: {} },
    { id: 32, refs: islandSquare, tags: { place: 'square' } },
  ];
  const relations = [
    { id: 88, tags: { type: 'multipolygon', highway: 'pedestrian' },
      members: [{ id: 24, role: 'outer' }] },
    { id: 89, tags: { type: 'multipolygon', natural: 'water', water: 'river' },
      members: [{ id: 30, role: 'outer' }, { id: 31, role: 'inner' }] },
  ];
  await writeFile(pbf, fixture([{ nodes }, { ways }, { relations }]));
  const stats = await extractFeatures({ pbf, out, threads: 2 });
  assert.deepEqual(stats.waterfront, { quay: 2, slipway: 2, pier: 1, square: 2 });
  const byId = new Map([...(await buckets(out)).values()].flat().map(row => [row.id, row]));
  for (const [id, type, kind] of [
    [21, 'a', 'square'], [22, 'a', undefined], [23, 'a', undefined], [-88, 'a', 'square'],
    [25, 'l', 'quay'], [26, 'a', 'quay'], [27, 'a', 'slipway'], [28, 'l', 'slipway'],
    [29, 'a', 'pier'], [32, 'a', undefined], [-89, 'a', undefined],
  ]) {
    assert.equal(byId.get(id).t, type);
    assert.equal(byId.get(id).waterfront, kind, String(id));
  }
});

test('extracts courtyard, island, split ways, building outline, cross-zone ways and negative buckets', async t => {
  const dir = await tempDir(t);
  const pbf = join(dir, 'fixture.osm.pbf');
  const out = join(dir, 'features');
  await writeFile(pbf, testFixture());
  const stats = await extractFeatures({ pbf, out, threads: 2 });
  assert.deepEqual(stats.counts, { b: 3, a: 1, l: 3, p: 4 });
  assert.deepEqual(stats.zones[1], { b: 0, a: 0, l: 1, p: 1 });
  assert.equal(stats.source.retainedWays, 7);
  assert.equal(stats.discarded.invalidRings, 1);
  assert.equal(stats.discarded.missingWayNodes, 1);
  assert.equal(stats.places, 4);
  assert.equal(stats.routes, 0);
  assert.equal(gunzipSync(await readFile(join(out, 'routes.ndjson.gz'))).length, 0);
  assert.deepEqual(JSON.parse(await readFile(join(out, 'stats.json'), 'utf8')), stats);

  const cells = await buckets(out);
  const sizes = await Promise.all([...cells.keys()].map(async file => (await stat(join(out, file))).size));
  assert.equal(stats.compressedBytes, sizes.reduce((sum, size) => sum + size, 0));
  const byKey = new Map([...cells.values()].flat().map(record => [`${record.t}:${record.id}`, record]));
  const { tags, rings } = byKey.get('b:-41');
  assert.deepEqual(tags, { building: 'yes', name: 'Pátios' });
  assert.deepEqual(rings.map(ring => Math.sign(signedDoubleArea(ring))), [1, -1, 1]);
  assert.deepEqual(rings.map(ring => ring.length), [4, 4, 4]);
  assert.equal(byKey.get('b:-42').tags.height, '15');
  assert.equal(byKey.has('b:105'), false);
  assert.equal(byKey.has('b:120'), false);
  assert.equal(byKey.has('b:121'), true);
  assert.equal(byKey.has('p:2'), false);
  assert.equal(cells.get('0/-2_-1.ndjson.gz').some(record => record.id === 112), true);
  assert.equal(cells.get('0/-1_-1.ndjson.gz').some(record => record.id === 112), true);
  const zoneLine = byKey.get('l:117');
  const second = project(1, -11.999, 36).map(value => Math.round(value * 100) / 100);
  assert.deepEqual(zoneLine.pts[1], second);
  const places = parseLines(await readFile(join(out, 'places.ndjson'), 'utf8'));
  assert.equal(places.find(place => place.id === 1).population, 10020);
  assert.equal(places.find(place => place.id === 116).kind, 'landmark');
  assert.equal(places.find(place => place.id === 18).zone, 1);

  await assert.rejects(extractFeatures({ pbf, out }), /Output already exists/);
  const cliOut = join(dir, 'slice');
  await run(process.execPath, [CLI, '--pbf', pbf, '--bbox', LISBON.join(','), '--out', cliOut, '--threads', '1']);
  const slice = JSON.parse(await readFile(join(cliOut, 'stats.json'), 'utf8'));
  assert.deepEqual(slice.bbox, LISBON);
  assert.deepEqual(slice.counts, { b: 3, a: 1, l: 1, p: 2 });
  assert.deepEqual(slice.zones[1], { b: 0, a: 0, l: 0, p: 0 });
});

test('preserves Wave 3 tags and emits ordered direct way membership for supported routes', async t => {
  const dir = await tempDir(t);
  const pbf = join(dir, 'routes.pbf');
  const address = { 'addr:housenumber': '12B', 'addr:street': 'Rua Garrett' };
  const building = { building: 'yes', ...address, heritage: '2', 'heritage:operator': 'dgpc',
    start_date: '1892', 'building:architecture': 'art_nouveau' };
  const modes = ['tram', 'bus', 'funicular', 'ferry', 'train', 'subway', 'light_rail'];
  const routes = [...modes, 'bicycle'].map((route, i) => ({
    id: 100 + i, tags: { type: 'route', route, ref: '28E', name: 'Carreira 28E', colour: '#ffff00', network: 'Rede' },
    members: [{ id: 6, kind: 0 }, { id: 41 }, { id: 200, kind: 2 }, { id: 45 }, { id: 41 }],
  }));
  routes.push({ id: 110, tags: { type: 'route', route: 'train' }, members: [{ id: 45 }] });
  await writeFile(pbf, fixture([{ relations: routes }, {
    nodes: [makeNode(1, -89000, -105000), makeNode(2, -88900, -105000), makeNode(3, -88900, -104900),
      makeNode(4, 8000, 1000), makeNode(5, 8000, 1100), makeNode(6, -88980, -104980, address)],
    ways: [{ id: 40, tags: building, refs: [1, 2, 3, 1] }, { id: 41, refs: [1, 2] },
      { id: 42, tags: { aerialway: 'cable_car' }, refs: [1, 3] },
      { id: 43, tags: { railway: 'tram' }, refs: [1, 3] },
      { id: 44, tags: { railway: 'funicular' }, refs: [2, 3] }, { id: 45, refs: [4, 5] }],
  }]));
  const out = join(dir, 'national');
  const stats = await extractFeatures({ pbf, out, threads: 2 });
  const routesPath = join(out, 'routes.ndjson.gz');
  const listed = parseLines(gunzipSync(await readFile(routesPath)).toString());
  assert.equal(stats.routes, 8);
  assert.equal(stats.routeBytes, (await stat(routesPath)).size);
  assert.deepEqual(listed, [
    ...routes.slice(0, 7).map(({ id, tags: { type, ...tags } }) => ({ id: -id, tags, wayIds: [41, 45, 41] })),
    { id: -110, tags: { route: 'train' }, wayIds: [45] },
  ]);
  const records = new Map([...(await buckets(out)).values()].flat().map(row => [row.id, row]));
  assert.deepEqual(records.get(6).tags, address);
  assert.deepEqual(records.get(40).tags, building);
  assert.deepEqual(records.get(41).tags, { route: 'ferry' });
  assert.deepEqual([42, 43, 44].map(id => [records.get(id).t, records.get(id).tags]), [
    ['l', { aerialway: 'cable_car' }], ['l', { railway: 'tram' }], ['l', { railway: 'funicular' }],
  ]);
  const slice = join(dir, 'lisbon');
  const sliceStats = await extractFeatures({ pbf, out: slice, bbox: LISBON, threads: 1 });
  assert.equal(sliceStats.routes, 7);
  assert.deepEqual(parseLines(gunzipSync(await readFile(join(slice, 'routes.ndjson.gz'))).toString()), listed.slice(0, 7));
});

test('extracts ferry links, roles, directed cliff and coastal lines, and windmill footprints', async t => {
  const dir = await tempDir(t);
  const pbf = join(dir, 'wave5.osm.pbf');
  const out = join(dir, 'features');
  const windmill = { man_made: 'windmill', historic: 'building' };
  const pillory = { historic: 'pillory', name: 'Pelourinho', start_date: '1510' };
  const cliff = { natural: 'cliff', height: '48 m', ele: '65', min_height: '17', surface: 'rock' };
  const road = { highway: 'residential', oneway: '-1', sidewalk: 'left', 'sidewalk:left': 'yes',
    'sidewalk:right': 'no', 'sidewalk:both': 'separate' };
  const underground = { railway: 'subway', tunnel: 'yes', location: 'underground', layer: '-2' };
  const surface = { railway: 'subway', tunnel: 'no', bridge: 'yes', layer: '1' };
  const tagsOfFerry = { route: 'ferry', ref: 'F1', name: 'Crossing' };
  const commercial = { shop: 'bakery', amenity: 'cafe', cuisine: 'pastry', 'addr:housenumber': '5' };
  const nodes = [makeNode(1, -89000, -105000), makeNode(2, -88900, -105000),
    makeNode(3, -88900, -104900), makeNode(4, -89000, -104900, windmill),
    makeNode(5, -88700, -104850, commercial)];
  const ways = [
    { id: 20, refs: [2, 1], tags: tagsOfFerry },
    { id: 21, refs: [2, 3] },
    { id: 22, refs: [1, 4], tags: { man_made: 'pier' } },
    { id: 23, refs: [1, 3] },
    { id: 24, refs: [1, 2, 3, 1], tags: { building: 'yes' } },
    { id: 25, refs: [1, 1] },
    { id: 26, refs: [2, 4], tags: { route: 'bus' } },
    { id: 30, refs: [1, 3, 2, 1], tags: cliff },
    { id: 31, refs: [3, 2, 1], tags: { natural: 'coastline' } },
    { id: 32, refs: [1, 3, 5], tags: road },
    { id: 33, refs: [1, 3], tags: underground },
    { id: 34, refs: [3, 5], tags: surface },
    { id: 35, refs: [4, 3, 5, 4], tags: windmill },
  ];
  const members = [
    { id: 5, kind: 0, role: 'stop' }, { id: 23, role: 'platform' }, { id: 21, role: 'backward' },
    { id: 22, role: 'platform' }, { id: 20 }, { id: 24 }, { id: 25 }, { id: 26 }, { id: 21, role: 'forward' },
  ];
  await writeFile(pbf, fixture([{
    relations: [
      { id: 41, tags: { type: 'route', ...tagsOfFerry }, members },
      { id: 42, tags: { type: 'route', route: 'ferry' }, members: [{ id: 21 }] },
      { id: 43, tags: { type: 'multipolygon', ...windmill }, members: [{ id: 24, role: 'outer' }] },
    ],
  }, { nodes, plain: [makeNode(6, -88950, -104950, pillory)], ways }]));

  const stats = await extractFeatures({ pbf, out, bbox: LISBON, threads: 2 });
  const records = [...(await buckets(out)).values()].flat();
  const byId = new Map(records.map(row => [row.id, row]));
  const positions = nodes.map(({ lon, lat }) => project(0, lon, lat).map(value => Math.round(value * 100) / 100));
  assert.deepEqual(byId.get(20), { t: 'l', id: 20, tags: tagsOfFerry, pts: [positions[1], positions[0]] });
  assert.deepEqual(byId.get(21), { t: 'l', id: 21, tags: { route: 'ferry' }, pts: [positions[1], positions[2]] });
  assert.equal(records.filter(row => row.id === 21).length, 1);
  assert.deepEqual(byId.get(22).tags, { man_made: 'pier' });
  for (const id of [23, 24, 25, 26]) assert.equal(byId.has(id), false, `Unexpected feature ${id}`);
  assert.equal(stats.discarded.invalidLines, 1);
  const routes = parseLines(gunzipSync(await readFile(join(out, 'routes.ndjson.gz'))).toString('utf8'));
  assert.deepEqual(routes, [
    { id: -41, tags: tagsOfFerry, wayIds: [23, 21, 22, 20, 24, 25, 26, 21],
      wayRoles: ['platform', 'backward', 'platform', '', '', '', '', 'forward'] },
    { id: -42, tags: { route: 'ferry' }, wayIds: [21] },
  ]);
  assert.deepEqual(byId.get(30), { t: 'l', id: 30, tags: cliff,
    pts: [positions[0], positions[2], positions[1], positions[0]] });
  assert.deepEqual(byId.get(31), { t: 'l', id: 31, tags: { natural: 'coastline' },
    pts: [positions[2], positions[1], positions[0]] });
  assert.deepEqual(byId.get(32), { t: 'l', id: 32, tags: road, pts: [positions[0], positions[2], positions[4]] });
  assert.deepEqual(byId.get(33).tags, underground);
  assert.deepEqual(byId.get(34).tags, surface);
  assert.deepEqual(byId.get(35).tags, windmill);
  assert.equal(byId.get(35).t, 'b');
  assert.deepEqual(byId.get(-43).tags, { building: 'yes', ...windmill });
  assert.equal(byId.get(-43).t, 'b');
  assert.deepEqual(byId.get(4).tags, windmill);
  assert.deepEqual(byId.get(5).tags, commercial);
  assert.deepEqual(byId.get(6).tags, pillory);
  assert.ok([4, 5, 6].every(id => byId.get(id).t === 'p'));
});

test('varints and zigzag preserve safe integers and reject overflow or truncation', () => {
  for (const n of [0, 127, 128, 16384, 2 ** 32, Number.MAX_SAFE_INTEGER]) {
    assert.equal(new ProtoReader(varint(n)).varint(), n);
  }
  for (const n of [-1, -75, 0, 64, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER]) {
    const signed = BigInt(n);
    const encoded = signed < 0 ? -2n * signed - 1n : 2n * signed;
    assert.equal(new ProtoReader(varint(encoded)).varint('sint'), n);
  }
  assert.equal(new ProtoReader(varint(-8100000000)).varint('int'), -8100000000);
  assert.throws(() => new ProtoReader(varint(2n ** 53n)).varint(), /safe integer/);
  assert.throws(() => new ProtoReader(Buffer.from([128])).varint(), /Truncated/);
  assert.throws(() => new ProtoReader(Buffer.from([...Array(9).fill(128), 2])).varint(), /64 bits/);
});

test('split packed and unpacked fields share one delta stream', () => {
  const input = new ProtoReader(Buffer.from([8, 3, 10, 3, 0, 172, 2, 8, 2]));
  const chunks = [];
  while (!input.done) collectPacked(input, input.key(), chunks);
  assert.equal(packedCount(chunks), 4);
  const packed = new PackedReader(chunks);
  assert.deepEqual(Array.from({ length: 4 }, () => packed.next('sint')), [-2, 0, 150, 1]);
  assert.equal(packed.done, true);
});

async function testFile(t, data) {
  const dir = await tempDir(t, 'w01-pbf-');
  const path = join(dir, 'fixture.osm.pbf');
  await writeFile(path, data);
  return path;
}

async function readAll(path, options) {
  const blocks = [];
  for await (const block of readPbf(path, options)) blocks.push(block);
  return blocks;
}

test('workers decode raw and zlib blocks in file order with signed offsets and whitelisted tags', async t => {
  const first = 9100000001;
  const second = first - 200;
  const third = first + 200;
  const path = await testFile(t, fixture([
    { granularity: 200, latOffset: 500, lonOffset: -8100000000,
      nodes: [{ id: first, lat: 38.7000001, lon: -9.1400002,
        tags: { name: 'Lisboa', place: 'city', note: 'excluded', material: 'stone' } },
        { id: second, lat: 38.6999999, lon: -9.14, tags: { ele: '25' } }],
      plain: [{ id: third, lat: 38.7000003, lon: -9.1400004, tags: { natural: 'tree', ele: '64' } }] },
    { ways: [{ id: 21, refs: [first, second, third], tags: { water: 'basin', basin: 'retention', type: 'discarded' } }],
      relations: [{ id: 34, tags: { type: 'multipolygon', name: 'Pátio', 'wall:material': 'masonry' },
        members: [{ id: 21, role: 'outer' }, { id: 19, role: 'inner' }, { id: second, kind: 0 }] }] },
  ]));
  const blocks = await readAll(path, { threads: 2 });
  const [header, nodes, features] = blocks;
  assert.equal(blocks.length, 3);
  assert.deepEqual(header.header.bbox, { left: -32, right: -6, top: 43, bottom: 31 });
  assert.deepEqual(header.header.requiredFeatures, ['OsmSchema-V0.6', 'DenseNodes']);
  assert.deepEqual(nodes.nodes[0].ids, new Float64Array([first, second]));
  assert.deepEqual(nodes.nodes[0].lats, new Int32Array([387000001, 386999999]));
  assert.deepEqual(nodes.nodes[0].lons, new Int32Array([-91400002, -91400000]));
  assert.deepEqual(nodes.nodes[0].tagged, [{ index: 0, tags: { name: 'Lisboa', place: 'city' } }]);
  assert.deepEqual(nodes.nodes[1].ids, new Float64Array([third]));
  assert.deepEqual(nodes.nodes[1].tagged, [{ index: 0, tags: { natural: 'tree', ele: '64' } }]);
  assert.deepEqual(features.ways, [{ id: 21, refs: new Float64Array([first, second, third]),
    tags: { water: 'basin', basin: 'retention' } }]);
  assert.deepEqual(features.relations, [{ id: 34, type: 'multipolygon', tags: { name: 'Pátio', 'wall:material': 'masonry' },
    members: [{ id: 21, kind: 1, role: 'outer' }, { id: 19, kind: 1, role: 'inner' }, { id: second, kind: 0, role: '' }] }]);
  assert.deepEqual(await readAll(path, { threads: 1, pass: 'ways' }), [header,
    { nodes: [], ways: [], relations: [] }, { nodes: [], ways: features.ways, relations: [] }]);
  assert.deepEqual(await readAll(path, { threads: 1, pass: 'shapes' }), [header,
    { nodes: [], ways: [], relations: [] }, features]);
});

test('PBF rejects unsupported required features and reports truncated frames', async t => {
  const unsupported = await testFile(t, fixture([], 'HistoricalInformation'));
  await assert.rejects(readAll(unsupported, { threads: 1 }), /Unsupported required PBF feature: HistoricalInformation/);
  const truncated = await testFile(t, fixture([{}]).subarray(0, -1));
  await assert.rejects(readAll(truncated, { threads: 1 }), /Truncated PBF at byte/);
});

test('real Lisbon slice contains over 20,000 distinct buildings and Rua Garrett', { timeout: 15 * 60 * 1000 }, async t => {
  try {
    await stat(REAL_PBF);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return t.skip('data/raw/portugal-latest.osm.pbf is absent');
  }
  const dir = await tempDir(t);
  const out = join(dir, 'lisbon');
  const stats = await extractFeatures({ pbf: REAL_PBF, out, bbox: LISBON });
  const ids = new Set();
  const wave5 = { ferries: new Set(), cliffs: new Set(), coastlines: new Set(), windmills: new Set(), pillories: new Set() };
  let ruaGarrett = false;
  for (const records of (await buckets(out)).values()) {
    for (const record of records) {
      if (record.t === 'b') ids.add(record.id);
      if (record.t === 'l' && record.tags.highway && record.tags.name === 'Rua Garrett') ruaGarrett = true;
      if (record.t === 'l' && record.tags.route === 'ferry') wave5.ferries.add(record.id);
      if (record.t === 'l' && record.tags.natural === 'cliff') wave5.cliffs.add(record.id);
      if (record.t === 'l' && record.tags.natural === 'coastline') wave5.coastlines.add(record.id);
      if (record.t === 'b' && record.tags.man_made === 'windmill') wave5.windmills.add(record.id);
      if (record.t === 'p' && record.tags.historic === 'pillory') wave5.pillories.add(record.id);
    }
  }
  t.diagnostic(`${ids.size} distinct Lisbon buildings, Rua Garrett=${ruaGarrett}, ${stats.timingsMs.total} ms, peak RSS ${stats.peakRssBytes} bytes`);
  t.diagnostic(JSON.stringify({ bbox: LISBON, threads: stats.threads, timingsMs: stats.timingsMs,
    counts: stats.counts, buckets: stats.buckets, bucketRecords: stats.bucketRecords, compressedBytes: stats.compressedBytes,
    routes: stats.routes, routeBytes: stats.routeBytes,
    wave5: Object.fromEntries(Object.entries(wave5).map(([key, entries]) => [key, entries.size])) }));
  assert.equal(ids.size, stats.counts.b);
  assert.ok(ids.size > 20000, `Found only ${ids.size} distinct buildings`);
  assert.ok(ruaGarrett);
  assert.ok(wave5.ferries.size > 0);
  assert.ok(wave5.coastlines.size > 0);
});
