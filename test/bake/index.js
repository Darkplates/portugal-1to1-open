import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { AREA, BF, LC, PLACE, PT, RF, ROAD, STYLE, SURF, TREE } from '../../shared/enums.js';
import { tileBounds } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { bakeLine, bridgeElevation, fallbackClassifier, treeRowPoints } from '../../pipeline/bake/features.js';
import { makeLevel3 } from '../../pipeline/bake/finalize.js';
import { bounds, clipAreaFragments, clipLine, clipPolygon, clipSegment, lineDistances, pointInPolygon,
  polygonMetrics, simplifyRing, splitPolygonRings } from '../../pipeline/bake/geometry.js';
import { cellKey, matchLandmark } from '../../pipeline/bake/inputs.js';
import { mapArea, mapLine, mapPoint, metres, ROAD_WIDTH, treeSpecies } from '../../pipeline/bake/mappings.js';
import { readJson, tileIO, tilePath } from '../../pipeline/bake/output.js';
import { paintPolygon, unionCoverage } from '../../pipeline/bake/raster.js';
import { discoverCells, parseArgs, runBake, shardForCell } from '../../pipeline/bake/run.mjs';
import { groundSurface, landcoverGrid, terrainGrid } from '../../pipeline/bake/terrain.js';
import './wave3.js';
import './wave4.js';
import './wave6.js';
import './wave29.js';
import './waterfront-hook.js';

const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const feature = (rings, attrs = {}) => ({ rings, box: bounds(rings[0]), ...attrs });

test('Liang–Barsky retains a border vertex, splits excursions and drops tangencies', () => {
  const box = bounds(rect(0, 0, 10, 10));
  assert.deepEqual(clipSegment([-4, 4], [4, -4], box), null);
  assert.deepEqual(clipSegment([0, 3], [0, 5], box), [0, 1]);
  assert.deepEqual(clipSegment([8, 2], [12, 2], box), [0, 0.5]);
  const pts = [[2, 1], [10, 1], [14, 1], [14, 9], [10, 9], [2, 9]];
  assert.deepEqual(clipLine(pts, box).map(piece => piece.map(p => p.slice(0, 2))),
    [[[2, 1], [10, 1]], [[10, 9], [2, 9]]]);
  assert.deepEqual(clipLine([[10, 1], [10, 9]], box), []);
  assert.equal(clipLine([[-2, 2], [12, 2]], box)[0][0][2], 2);
});

test('Sutherland–Hodgman clips covering polygons and keeps valid holes with their winding', () => {
  const box = bounds(rect(0, 0, 10, 10));
  const parent = rect(-2, -2, 12, 12), hole = rect(2, 2, 8, 8).reverse();
  const clipped = clipPolygon([parent, hole], box);
  assert.deepEqual(bounds(clipped[0]), box);
  assert.equal(clipped.length, 2);
  assert.equal(polygonMetrics(clipped).area, 64);
  assert.equal(pointInPolygon(clipped, 5, 5), false);
  assert.deepEqual(clipPolygon([rect(10, -5, 15, 5)], box), []);
  assert.deepEqual(clipPolygon([parent, rect(-1, -1, 11, 11).reverse()], box), []);
  assert.equal(simplifyRing([[0, 0], [5, 0.3], [10, 0], [10, 10], [0, 10]]).length, 4);
});

test('W01 multipolygon shells and holes become independent polygons with shared OSM identity', () => {
  const outerA = rect(0, 0, 8, 8), outerB = rect(10, 0, 18, 8);
  const hole = rect(12, 2, 16, 6).reverse();
  assert.deepEqual(splitPolygonRings([outerA, outerB, hole]), [[outerA], [outerB, hole]]);
});

test('area clipping cancels retraced tile edges and preserves disconnected fragments and boundary holes', () => {
  const box = bounds(rect(0, 0, 10, 10));
  const comb = [[1, 1], [4, 1], [4, 12], [6, 12], [6, 1], [9, 1], [9, 14], [1, 14]];
  const pieces = clipAreaFragments([comb], box);
  assert.equal(pieces.length, 2);
  assert.deepEqual(pieces.map(polygonMetrics).map(({ area }) => area), [27, 27]);
  const notched = clipAreaFragments([rect(-2, -2, 12, 12), rect(3, -1, 7, 5).reverse()], box);
  assert.equal(notched.length, 1);
  assert.equal(notched[0].length, 1);
  assert.equal(polygonMetrics(notched[0]).area, 80);
});

test('scanlines obey even–odd fill and union overlaps without counting them twice', () => {
  const grid = { x: 0, y: 0, n: 6, step: 1 };
  const rings = [rect(0, 0, 4, 4), rect(1, 1, 3, 3).reverse()];
  const cells = new Uint8Array(36);
  paintPolygon(rings, bounds(rings[0]), grid, cells, 1);
  assert.equal(cells.reduce((a, b) => a + b, 0), 12);
  assert.equal(cells[7], 0);
  assert.equal(cells[0], 1);
  const cover = unionCoverage([feature(rings), feature([rect(3.5, 0, 4.5, 1)])], grid);
  assert.equal(cover[3], 1);
  assert.equal(cover[4], 0.5);
  assert.equal(cover[7], 0);
});

test('bridge heights use original arc length across a clipped seam and clear water', () => {
  const pts = [[-20, 10], [20, 10], [20, 30]];
  const line = { id: 20, cls: ROAD.RESIDENTIAL, width: 5, pts, distances: lineDistances(pts), flags: RF.BRIDGE };
  const terrain = { sample: (x, y) => (x + y + 10) / 5 };
  const lc = x => x >= 10 ? LC.WATER : LC.DEFAULT;
  const [west] = bakeLine(line, bounds(rect(-32, 0, 0, 32)), terrain, lc);
  const [east] = bakeLine(line, bounds(rect(0, 0, 32, 32)), terrain, lc);
  assert.equal(west.z.at(-1), east.z[0]);
  assert.ok(Math.abs(east.z[0] - 4) < 1e-6);
  assert.equal(east.z.at(-1), 17);
  for (let i = 2; i < east.pts.length; i += 2) {
    assert.ok(Math.hypot(east.pts[i] - east.pts[i - 2], east.pts[i + 1] - east.pts[i - 1]) <= 8);
  }
  assert.equal(bridgeElevation(1, 7, 5, 10, 2, false), 4);
  const [tunnel] = bakeLine({ ...line, flags: RF.TUNNEL }, bounds(rect(0, 0, 32, 32)), terrain, lc);
  assert.equal(tunnel.z[0], -4);
});

test('tree rows retain seven metre spacing across way vertices and stable synthetic IDs', () => {
  const pts = [[0, 0], [5, 0], [5, 9]];
  const line = { id: 1234, pts, distances: lineDistances(pts), tags: {} };
  const trees = [...treeRowPoints(line)];
  assert.deepEqual(trees.map(({ x, y }) => [x, y]), [[0, 0], [5, 2], [5, 9]]);
  assert.deepEqual(trees, [...treeRowPoints(line)]);
});

test('the fallback handles heights, levels, floor defaults and part / shop flags', () => {
  const attrs = fallbackClassifier({ tags: { height: '15', 'building:levels': '4', 'building:part': 'yes' } },
    { hasShops: true });
  assert.equal(attrs.height, 15);
  assert.equal(attrs.levels, 4);
  assert.equal(attrs.flags, BF.PART | BF.HAS_SHOPS);
  assert.equal(fallbackClassifier({ tags: {} }, {}).height, 6);
});

test('landmark matching respects mode, accents, radius, and tighter unnamed radius', () => {
  const landmarks = [{ id: 'one', zone: 0, mode: 'replace', x: 0, y: 0, radius: 90, names: ['camara'] }];
  assert.equal(matchLandmark(landmarks, 0, { centroid: [65, 0], tags: { name: 'Câmara Municipal' } }), 'one');
  assert.equal(matchLandmark(landmarks, 0, { centroid: [35, 0], tags: {} }), '');
  assert.equal(matchLandmark(landmarks, 0, { centroid: [25, 0], tags: {} }), 'one');
  assert.equal(matchLandmark([{ ...landmarks[0], mode: 'structure' }], 0, { centroid: [0, 0], tags: {} }), '');
});

test('terrain uses open ground in dense and wooded areas, blends, and aligns neighbouring edges', () => {
  const pond = (x, y) => x < 8020 && y > 8060;
  const store = {
    sampleGrid: (_, x, y, step, n, field) => new Float32Array(n * n).fill(field === 'dsm' ? 20 : 4),
    sample: () => 20,
    sampleWater: (_, x, y) => pond(x, y) ? 1 : 0,
  };
  const urban = feature([rect(8100, 100, 8290, 250)]);
  const woods = feature([rect(8100, 360, 8290, 480)], { lc: LC.FOREST_MIXED, priority: 25, id: 1 });
  const west = tileBounds(2, 0, 0), east = tileBounds(2, 1, 0);
  const a = groundSurface(store, 0, west, [urban], [woods]);
  const b = groundSurface(store, 0, east, [urban], [woods]);
  assert.equal(a.sample(8000, 128), 20);
  assert.equal(a.sample(8176, 160), 4);
  assert.equal(a.sample(8176, 400), 4);
  assert.equal(a.sample(8064, 160), 12);
  assert.equal(a.sample(8000, 8100), 0);
  for (let y = 0; y <= 8192; y += 4) assert.equal(a.sample(8192, y), b.sample(8192, y));
  assert.equal(terrainGrid(a, tileBounds(0, 15, 0)).heights.length, 129 ** 2);
});

test('landcover paints roads at width and keeps sea and water above area and road surface', () => {
  const box = tileBounds(0, 0, 0);
  const farmland = feature([rect(0, 0, 512, 512)], { id: 1, lc: LC.FARMLAND, priority: 10 });
  const plaza = feature([rect(8, 8, 40, 48)], { id: 2, lc: LC.PLAZA, priority: 50 });
  const water = feature([rect(8, 8, 20, 40)], { id: 3, lc: LC.WATER, priority: 60 });
  const road = { cls: ROAD.RESIDENTIAL, pts: [[0, 22], [512, 22]], width: 6, flags: 0 };
  const store = { sampleWater: (_, x) => x < 8 ? 1 : 0 };
  const { cls } = landcoverGrid(store, 0, box, [plaza, water, farmland], [road]);
  assert.equal(cls[5 * 128], LC.SEA);
  assert.equal(cls[5 * 128 + 3], LC.WATER);
  assert.equal(cls[5 * 128 + 6], LC.ROAD_SURFACE);
  assert.equal(cls[7 * 128 + 6], LC.PLAZA);
  assert.equal(cls[7 * 128 + 15], LC.FARMLAND);
});

test('roads, railway, waterway, aeroway and wall map to shared enums and resolved defaults', () => {
  assert.equal(mapLine({ highway: 'primary_link' }).cls, ROAD.LINK);
  assert.equal(mapLine({ railway: 'narrow_gauge' }).width, 1);
  assert.equal(mapLine({ waterway: 'river' }).cls, ROAD.RIVER);
  assert.equal(mapLine({ aeroway: 'taxiway' }).cls, ROAD.TAXIWAY);
  assert.equal(mapLine({ barrier: 'city_wall' }).cls, ROAD.CITY_WALL);
  assert.equal(mapLine({ highway: 'construction' }), null);
  assert.ok(Object.values(ROAD).every(value => ROAD_WIDTH[value] > 0));
});

test('width, narrow streets, calçada, surface overrides and road flags', () => {
  assert.equal(mapLine({ highway: 'residential' }, { style: STYLE.PORTO_HISTORIC }).surface, SURF.SETT);
  assert.equal(mapLine({ highway: 'footway' }, { urban: true }).surface, SURF.CALCADA);
  const line = mapLine({ highway: 'residential', railway: 'tram', surface: 'asphalt', width: '4,2 m',
    lanes: '2', bridge: 'yes', layer: '1', oneway: '-1', lit: 'yes', sidewalk: 'left' });
  assert.equal(line.width, 4.2);
  assert.equal(line.surface, SURF.ASPHALT);
  assert.equal(line.flags, RF.BRIDGE | RF.TRAM_TRACKS | RF.ONEWAY | RF.LIT | RF.SIDEWALK_LEFT);
  assert.equal(line.lanes, 2);
  assert.equal(line.layer, 1);
  assert.equal(metres('10 ft'), 3.048);
});

test('areas map simultaneously to vector and priority-ordered raster classes', () => {
  assert.equal(mapArea({ place: 'square', highway: 'pedestrian' }).cls, AREA.PLAZA);
  assert.equal(mapArea({ 'area:highway': 'footway' }).cls, AREA.FOOTWAY_AREA);
  assert.equal(mapArea({ 'area:highway': 'residential' }).lc, LC.ROAD_SURFACE);
  assert.equal(mapArea({ landuse: 'orchard', trees: 'Olea europaea' }).lc, LC.OLIVE_GROVE);
  assert.equal(mapArea({ natural: 'wood', genus: 'Eucalyptus' }).lc, LC.EUCALYPTUS);
  assert.equal(mapArea({ leisure: 'swimming_pool' }).cls, AREA.SWIMMING_POOL);
  assert.equal(mapArea({ landuse: 'residential' }).cls, 0);
  assert.equal(mapArea({ natural: 'water', area: 'no' }), null);
});

test('point kinds, directions, local tree defaults, species, and attributes', () => {
  assert.deepEqual(mapPoint({ natural: 'peak', ele: '1,5 m', name: 'Pico' }),
    { kind: PT.PEAK, attr: 2, dir: -1, name: 'Pico' });
  assert.equal(mapPoint({ place: 'village', name: 'Aldeia' }).attr, PLACE.VILLAGE);
  assert.equal(mapPoint({ highway: 'street_lamp', support: 'wall', direction: 'SW' }).dir, 225);
  assert.equal(mapPoint({ highway: 'street_lamp', support: 'wall' }).attr, 1);
  assert.equal(mapPoint({ natural: 'tree', species: 'Quercus suber' }, TREE.BROADLEAF).attr, TREE.CORK_OAK);
  assert.equal(mapPoint({ natural: 'tree' }, TREE.MARITIME_PINE).attr, TREE.MARITIME_PINE);
  assert.equal(treeSpecies({ species: 'Platanus × hispanica' }), TREE.PLANE);
  assert.equal(mapPoint({ railway: 'tram_stop' }).kind, PT.TRAM_STOP);
  assert.equal(mapPoint({ amenity: 'restaurant' }).kind, PT.POI_FOOD);
  assert.equal(mapPoint({ amenity: 'pharmacy' }).kind, PT.PHARMACY);
  assert.equal(mapPoint({ ele: '12' }), null);
});

const quiet = () => {};
const mkdirp = path => mkdir(path, { recursive: true });

test('shard membership is a stable, disjoint cover across zones and negative indices', () => {
  const counts = Array(7).fill(0);
  for (let zone = 0; zone < 5; zone++) {
    for (let x = -18; x < 18; x++) {
      for (let y = -16; y < 16; y++) {
        const index = shardForCell(zone, x, y, 7);
        assert.equal(index, hash32(zone, x, y) % 7);
        counts[index]++;
      }
    }
  }
  assert.equal(counts.reduce((sum, n) => sum + n, 0), 5760);
  assert.ok(counts.every(n => n > 700));
  assert.equal(parseArgs(['--help']).help, true);
  const args = ['--features', 'fixture', '--terrain', 'none', '--out', 'tiles'];
  assert.throws(() => parseArgs([...args, '--shard', '2/2']), /i\/N/);
  assert.throws(() => parseArgs([...args, '--bbox', '1,0,0,2']), /bbox/);
  assert.throws(() => parseArgs([...args, '--threads', '0']), /threads/);
});

test('L3 samples L2 terrain and uses the same canonical L2 edge for adjacent parents', () => {
  const children = new Map([
    [cellKey(0, -1, 0), { terrain: { heights: new Float32Array(129 ** 2).fill(11) },
      landcover: { cls: new Uint8Array(128 ** 2).fill(LC.FOREST_MIXED) } }],
    [cellKey(0, 0, 0), { terrain: { heights: new Float32Array(129 ** 2).fill(20) },
      landcover: { cls: new Uint8Array(128 ** 2).fill(LC.GRASS) } }],
  ]);
  const west = makeLevel3(0, -1, 0, children), east = makeLevel3(0, 0, 0, children);
  assert.equal(west.originX, -32768);
  assert.equal(west.terrain.heights[128], 20);
  assert.equal(east.terrain.heights[0], 20);
  assert.equal(west.landcover.cls[100], LC.FOREST_MIXED);
  assert.equal(east.landcover.cls[0], LC.GRASS);
  assert.equal(east.landcover.cls[33], LC.SEA);
  assert.equal(west.buildings.length + west.roads.length + west.blocks.length, 0);
});

test('CLI bake workers produce LODs, resume, repair partial outputs, and merge shards deterministically', async t => {
  const fixture = await mkdtemp(join(tmpdir(), 'portugal-bake-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const features = join(fixture, 'features'), out = join(fixture, 'tiles');
  await mkdirp(join(features, '0'));
  const records = [
    { t: 'a', id: 1, tags: { place: 'square', name: 'Praça Sintética' }, rings: [rect(-120, 10, -90, 40)] },
    { t: 'b', id: 2, tags: { building: 'yes', height: '12' },
      rings: [rect(-25, 30, 5, 65), rect(-20, 40, -15, 50).reverse()] },
    { t: 'b', id: 3, tags: { building: 'yes' }, rings: [rect(-12, 72, -10, 74)] },
    { t: 'p', id: 4, tags: { shop: 'books' }, x: -18, y: 45 },
    { t: 'p', id: 5, tags: { shop: 'books' }, x: -23, y: 45 },
    { t: 'l', id: 6, tags: { highway: 'primary', name: 'Rua de Teste' }, pts: [[-25, 20], [25, 20]] },
    { t: 'l', id: 7, tags: { natural: 'tree_row', genus: 'Platanus' }, pts: [[-9, 12], [12, 12]] },
  ];
  const putBucket = (x, list) => writeFile(join(features, '0', `${x}_0.ndjson.gz`),
    gzipSync(list.map(feature => JSON.stringify(feature)).join('\n')));
  await putBucket(-1, records);
  await putBucket(0, records.filter(record => record.id === 2 || record.id >= 6));
  await writeFile(join(features, 'places.ndjson'), '');
  const args = ['--features', features, '--terrain', 'none', '--out', out, '--threads', '2'];
  const options = parseArgs(args);
  const jobs = await discoverCells(options);
  assert.deepEqual(jobs, [{ zone: 0, bx: -1, by: 0 }, { zone: 0, bx: 0, by: 0 }]);
  const selection = await discoverCells(parseArgs([...args, '--bbox', '-8.135,39.6683,-8.134,39.669']));
  assert.deepEqual(selection, [jobs[0]]);
  const a = await runBake(options, quiet);
  assert.equal(a.cellsProcessed, 2);
  assert.equal(a.tilesWritten, 548);
  assert.equal(a.buildingsPerL0.max, 2);
  const io = await tileIO('bin');
  const west = { zone: 0, level: 0, x: -1, y: 0 };
  const east = { ...west, x: 0 };
  const tile = await io.read(out, west);
  const across = await io.read(out, east);
  assert.deepEqual(tile.areas.map(area => area.cls), [AREA.PLAZA]);
  assert.equal(tile.roads[0].cls, ROAD.PRIMARY);
  assert.ok(tile.buildings.find(building => building.id === 2).flags & BF.HAS_SHOPS);
  assert.equal(tile.buildings.find(building => building.id === 2).holes.length, 1);
  assert.equal(across.buildings.length, 0);
  assert.equal(tile.roads[0].z.at(-1), across.roads[0].z[0]);
  const l1 = await io.read(out, { ...west, level: 1 });
  assert.deepEqual(l1.buildings.map(building => [building.id, building.holes.length]), [[2, 0]]);
  const l2 = await io.read(out, { ...west, level: 2 });
  assert.ok(l2.blocks.length > 0);
  assert.ok(l2.blocks.some(block => Math.abs(block.h - 12) < 0.02));
  const places = await readJson(join(out, 'places.json'));
  assert.ok(places.some(place => place.n === 'Praça Sintética' && place.k === 'square'));
  const file = tilePath(out, 'bin', west);
  const bytes = await readFile(file);
  const mtime = (await stat(file)).mtimeMs;
  const resumed = await runBake(options, quiet);
  assert.equal(resumed.cellsSkipped, 2);
  assert.equal((await stat(file)).mtimeMs, mtime);
  const parentPath = tilePath(out, 'bin', { ...west, level: 3 });
  await rm(parentPath);
  const repairParent = await runBake(options, quiet);
  assert.equal(repairParent.cellsSkipped, 2);
  assert.ok((await stat(parentPath)).size > 0);
  await rm(file);
  const repaired = await runBake(options, quiet);
  assert.equal(repaired.cellsProcessed, 1);
  assert.deepEqual(await readFile(file), bytes);
  const forced = await runBake(parseArgs([...args, '--force']), quiet);
  assert.equal(forced.cellsProcessed, 2);
  assert.deepEqual(await readFile(file), bytes);
  const sharded = join(fixture, 'sharded');
  const shardArgs = ['--features', features, '--terrain', 'none', '--out', sharded];
  await Promise.all([1, 0].map(index => runBake(parseArgs([...shardArgs, '--shard', `${index}/2`]), quiet)));
  const full = await readJson(join(out, 'manifest.json'));
  const merged = await readJson(join(sharded, 'manifest.json'));
  assert.deepEqual(merged.zones, full.zones);
  assert.deepEqual(await readFile(tilePath(sharded, 'bin', west)), bytes);
  const box = tileBounds(0, west.x, west.y);
  assert.equal(tile.originX, box.minX);
  assert.equal(tile.originY, box.minY);
});

test('NDJSON reader keeps U+2028/U+2029 inside JSON strings (seen in real OSM names)', async () => {
  const { mkdtemp, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { gzipSync } = await import('node:zlib');
  const { readRecords } = await import('../../pipeline/bake/inputs.js');
  const dir = await mkdtemp(join(tmpdir(), 'bake-u2028-'));
  const path = join(dir, 'bucket.ndjson.gz');
  const names = ['a b', 'c d', 'plain', 'ação'];
  await writeFile(path, gzipSync(names.map((name, id) => JSON.stringify({ t: 'p', id, tags: { name }, x: 0, y: 0 })).join('\n') + '\n'));
  const out = [];
  for await (const record of readRecords(path, true)) out.push(record.tags.name);
  assert.deepEqual(out, names);
});
