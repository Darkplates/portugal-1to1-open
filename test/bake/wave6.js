import assert from 'node:assert/strict';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { AREA, LC, RF, ROAD, ZONE } from '../../shared/enums.js';
import { decodeTile, encodeTile, validateTile } from '../../shared/tilecodec.js';
import { bakeCell } from '../../pipeline/bake/cell.js';
import { bakeArea } from '../../pipeline/bake/features.js';
import { loadFerryWays } from '../../pipeline/bake/ferries.js';
import { bounds } from '../../pipeline/bake/geometry.js';
import { indexLandmarkRegistries, loadDependencies } from '../../pipeline/bake/inputs.js';
import { parcelBearing } from '../../pipeline/bake/mappings.js';

const line = (id, tags, pts) => ({ t: 'l', id, tags, pts, box: bounds(pts) });
const ring = [[10, 10], [50, 10], [50, 50], [10, 50]];

test('bakes source way direction, ferry membership, heritage, CAOP, crops and appearance through PTT1', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'bake-wave6-'));
  const sidecar = join(dir, 'routes.ndjson.gz');
  t.after(async () => {
    await rm(sidecar, { force: true });
    await rmdir(dir);
  });
  const ferryRows = [
    { id: -91, tags: { route: 'ferry', name: 'Ferry' }, wayIds: [9, 10, 11, 12, 9],
      wayRoles: ['backward', 'platform', 'forward', '', 'forward'] },
    { id: -92, tags: { route: 'ferry', ref: 'F2' }, wayIds: [11, -9] },
  ];
  assert.equal((await loadFerryWays(dir)).size, 0);
  await writeFile(sidecar, gzipSync(ferryRows.map(row => JSON.stringify(row)).join('\n')));
  const deps = await loadDependencies({ terrain: 'none' });
  deps.ferryWays = await loadFerryWays(dir);
  const bridges = indexLandmarkRegistries([[
    { id: 'test-bridge', mode: 'structure', lat: 41.14, lon: -8.61, lineIds: [2, -15], osmIds: [3] },
  ]]);
  assert.equal(bridges.lines.get('0/-15'), 'test-bridge');
  assert.equal(bridges.lines.get('1/-15'), undefined);
  assert.equal(bridges.lines.get('0/3'), undefined);
  deps.landmarkIndex = bridges;

  const x = -512;
  const vertices = [[x, 65], [-510, 65], [8, 65]];
  const millRing = ring.map(([a, b]) => [a - 100, b]);
  const features = [
    line(1, { highway: 'primary', oneway: '-1', lit: 'yes', sidewalk: 'both', 'sidewalk:right': 'separate' }, vertices),
    line(2, { railway: 'subway', bridge: 'yes', tunnel: 'no' }, [[-40, 100], [-5, 101]]),
    line(3, { railway: 'subway', location: 'underground' }, [[-40, 150], [-5, 151]]),
    line(4, { wall: 'castle_wall' }, [[-40, 200], [-5, 201]]),
    line(5, { barrier: 'city_wall' }, [[-2060, 192], [-2040, 193], [-2040, 207], [-2010, 207]]),
    line(6, { barrier: 'wall' }, [[-40, 205], [-5, 206]]),
    line(9, { waterway: 'stream' }, [[-520, 250], [-45, 250], [8, 250]]),
    line(10, { highway: 'footway' }, [[-40, 255], [-5, 256]]),
    line(11, { route: 'ferry' }, [[-40, 265], [-5, 266]]),
    line(13, { route: 'ferry' }, [[-40, 275], [-5, 276]]),
    { t: 'p', id: 21, tags: { historic: 'pillory' }, x: -18, y: 30, box: bounds([[-18, 30]]) },
    { t: 'p', id: 22, tags: { man_made: 'windmill' }, x: -18, y: 40, box: bounds([[-18, 40]]) },
    { t: 'p', id: 23, tags: { 'addr:housenumber': '16A', 'addr:street': 'Rua Errada' },
      x: -90, y: 30, box: bounds([[-90, 30]]) },
    { t: 'p', id: 24, tags: { 'addr:housenumber': '18A', 'addr:street': 'Rua de São Pedro' },
      x: -90, y: 40, box: bounds([[-90, 40]]) },
    { t: 'b', id: -31, tags: { man_made: 'windmill', building: 'yes', start_date: '1742', 'addr:housenumber': '18A' },
      area: 1600, perimeter: 160, centroid: [-70, 30], box: bounds(millRing), rings: [millRing] },
    { t: 'a', id: -41, tags: { crop: 'rice' }, cls: AREA.FARMLAND, lc: LC.FARMLAND, name: '',
      priority: 10, centroid: [-70, 30], box: bounds(millRing), rings: [millRing],
      angleByte: parcelBearing(AREA.FARMLAND, millRing) },
  ];
  const store = { around: async () => features };
  const caop = { freguesia: 'São Pedro', municipality: 'Test', parishCode: '010101', municipalityCode: '0101' };
  const report = () => ({ classifier: { shared: 0, fallback: 0 }, places: [] });
  const tiles = new Map();
  for (const bx of [-1, 0]) {
    for await (const tile of bakeCell({ zone: 0, bx, by: 0 }, store, deps, report(),
      { buildings: new Map([[-31, { caop }]]), trees: [] })) {
      if (tile.y !== 0 || ![-2, -1, 0].includes(tile.x) || tile.level > 2) continue;
      tiles.set(`${tile.level}/${tile.x}`, decodeTile(encodeTile(tile)));
    }
  }
  assert.deepEqual(vertices, [[-512, 65], [-510, 65], [8, 65]]);
  const local = tiles.get('0/-1'), right = tiles.get('0/0'), west = tiles.get('0/-2');
  const bridge = local.roads.find(road => road.id === 2);
  assert.equal(bridge.cls, ROAD.SUBWAY);
  assert.equal(bridge.flags, RF.BRIDGE);
  assert.equal(bridge.landmarkId, 'test-bridge');
  assert.ok(bridge.z.every(z => z === 0));
  const tunnel = local.roads.find(road => road.id === 3);
  assert.equal(tunnel.flags, RF.TUNNEL);
  assert.ok(tunnel.z.every(z => z === -8));
  const road = local.roads.find(road => road.id === 1);
  assert.equal(road.pts[0], 512);
  assert.equal(road.pts.at(-2), 0);
  assert.equal(road.flags, RF.ONEWAY | RF.LIT | RF.SIDEWALK_RIGHT);
  assert.equal(right.roads.find(road => road.id === 1).pts.at(-2), 0);
  assert.ok(local.roads.some(road => road.id === 10));
  assert.ok(!local.roads.some(road => [9, 11, 13].includes(road.id)));
  assert.ok(!local.landcover.cls.includes(LC.WATER));
  const guides = local.ferryGuides;
  assert.deepEqual(guides.map(({ relationId, wayId, memberIndex, role }) => [relationId, wayId, memberIndex, role]),
    [[-91, 9, 0, 'backward'], [-91, 9, 4, 'forward'], [-91, 11, 2, 'forward'], [-92, 11, 0, ''], [0, 13, 0, '']]);
  const backward = tile => tile.ferryGuides.find(guide => guide.memberIndex === 0 && guide.wayId === 9);
  assert.deepEqual([right, local, west].map(tile => backward(tile).offset), [0, 8, 520]);
  assert.deepEqual([...backward(local).pts], [512, 250, 467, 250, 0, 250]);
  assert.equal(tiles.get('1/-1').ferryGuides, undefined);
  assert.deepEqual(local.points.map(point => point.tags), [{ historic: 'pillory' }, { man_made: 'windmill' }]);
  assert.deepEqual(local.roads.find(road => road.id === 4).tags, { wall: 'castle_wall' });
  const l1 = tiles.get('1/-1'), westL1 = tiles.get('1/-2');
  assert.deepEqual(l1.roads.filter(road => road.cls === ROAD.CITY_WALL).map(road => road.id), [4, 5]);
  assert.deepEqual(l1.roads.find(road => road.id === 4).tags, { wall: 'castle_wall' });
  const points = l1.roads.find(road => road.id === 5).pts;
  assert.equal(points[0], 0);
  assert.equal(westL1.roads.find(road => road.id === 5).pts.at(-2), 2048);
  assert.ok(Array.from({ length: points.length / 2 }, (_, i) =>
    [points[i * 2], points[i * 2 + 1]]).some(([x, y]) => x === 8 && y === 193));
  assert.ok(!l1.roads.some(road => road.id === 6));
  assert.ok(!tiles.get('2/-1').roads.some(road => [4, 5, 6].includes(road.id)));
  assert.deepEqual(validateTile(l1), []);
  assert.deepEqual(local.buildings[0].tags, { man_made: 'windmill' });
  assert.deepEqual(local.decor.buildings[-31], caop);
  assert.deepEqual(local.buildings[0].caop, caop);
  assert.deepEqual(local.buildings[0].address, { houseNumber: '18A', street: 'Rua de São Pedro' });
  assert.deepEqual(local.decor.houseNumbers, { '-31': '18A' });
  assert.deepEqual(local.decor.streetNames, { '-31': 'Rua de São Pedro' });
  assert.equal(l1.buildings[0].address, undefined);
  assert.equal(local.buildings[0].appearanceCode, 1);
  assert.equal(tiles.get('1/-1').buildings[0].appearanceCode, 1);
  assert.deepEqual(local.landscape.byId[-41], { crop: 'rice' });
  assert.equal(local.areas[0].angleByte, 0);
});

test('Sete Cidades water levels agree on both sides of a tile edge and leave other lakes unchanged', () => {
  const ground = { sample: (x, y) => x + y };
  const box = (minX, maxX) => ({ minX, maxX, minY: 0, maxY: 60 });
  for (const id of [-15927833, -15927834]) {
    const area = { id, rings: [ring], cls: AREA.WATER, name: '' };
    for (const tile of [box(0, 25), box(25, 60)]) {
      assert.equal(bakeArea(area, tile, ground, ZONE.AZORES_E)[0].z, 259.5);
      assert.notEqual(bakeArea(area, tile, ground, ZONE.MAINLAND)[0].z, 259.5);
    }
  }
});
