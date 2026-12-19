import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildAreas } from '../../client/ground/areas.js';
import { buildRoads } from '../../client/ground/roads.js';
import { AREA, LC, PT, RF, ROAD, SURF, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';

const rect = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y1];
const square = (ring, holes = []) => ({ cls: AREA.PLAZA, rings: [ring, ...holes] });
const road = (cls, pts, extra = {}) => ({ cls, pts, width: 4, surface: SURF.CALCADA, ...extra });

function pavedTile(areas, roads) {
  const tile = emptyTile(ZONE.MAINLAND, 0, -171, -206);
  return { ...tile, areas, roads };
}

function planarArea(meshes) {
  let area = 0;
  for (const { indices, positions: p } of meshes) {
    for (let i = 0; i < indices.length; i += 3) {
      const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
      area += 0.5 * Math.abs((p[b] - p[a]) * (p[c + 2] - p[a + 2]) -
        (p[c] - p[a]) * (p[b + 2] - p[a + 2]));
    }
  }
  return area;
}

test('named plaza paving has priority over generic overlapping ground areas', () => {
  const outline = rect(31, 41, 106, 77);
  const areas = [{ cls: AREA.FOOTWAY_AREA, rings: [outline] }, square(outline),
    { ...square(outline), name: 'A named square' }];
  const meshes = areas.map(area => buildAreas(pavedTile([area], [])));
  assert.deepEqual(meshes.map(planarArea), [2700, 2700, 2700]);
  const height = meshes.map(([mesh]) => mesh.positions[1]);
  assert.ok(height[0] > 0 && height[1] - height[0] > 0.01 && height[2] - height[1] > 0.01 && height[2] < 0.05);
});

function surfaceHeight(mesh, x, y) {
  const { indices, positions: p } = mesh;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    const dx = x - p[a], dy = y + p[a + 2];
    const bx = p[b] - p[a], by = p[a + 2] - p[b + 2], cx = p[c] - p[a], cy = p[a + 2] - p[c + 2];
    const cross = bx * cy - by * cx;
    if (Math.abs(cross) < 1e-8) continue;
    const u = (dx * cy - dy * cx) / cross, v = (bx * dy - by * dx) / cross;
    if (u >= 0 && v >= 0 && u + v <= 1) return p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]);
  }
}

test('Rossio v8 plaza and overlapping relation have stable depth near both cameras', t => {
  let tile;
  try {
    tile = decodeTile(gunzipSync(readFileSync('data/tiles-v8/0/0/-171/-206.bin.gz')));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return t.skip('v8 Rossio tile is unavailable');
  }
  const [plaza, relation] = [1317749306, -9218818].map(id => tile.areas.find(area => area.id === id));
  assert.ok(plaza && relation);
  const [a, b] = [plaza, relation].map(area => buildAreas({ ...tile, areas: [area] })[0]);
  const [e, n] = project(0, -9.1394, 38.7139);
  let count = 0, min = Infinity, max = 0;
  for (let j = 0.5; j < 20; j++) for (let i = -10.5; i < 10; i++) {
    const x = e - tile.originX + i, y = n - tile.originY + j;
    const one = surfaceHeight(a, x, y), two = surfaceHeight(b, x, y);
    if (!Number.isFinite(one + two)) continue;
    count++;
    min = Math.min(min, one - two);
    max = Math.max(max, one - two);
  }
  assert.ok(count > 200 && min > 0.011 && max < 0.013);
  t.diagnostic(`${count} shared positions; named surface is ${(min * 1000).toFixed(2)}–${(max * 1000).toFixed(2)} mm higher`);
});

test('paved squares remove the ground-level footway, path and pedestrian meshes', () => {
  const plaza = square(rect(30, 40, 110, 80));
  const loop = [45, 50, 95, 50, 95, 70, 45, 70, 45, 50];
  for (const cls of [ROAD.FOOTWAY, ROAD.PATH, ROAD.PEDESTRIAN]) {
    const tile = pavedTile([plaza], [road(cls, loop, { surface: SURF.SETT, flags: RF.SIDEWALK_RIGHT })]);
    assert.ok(buildRoads({ ...tile, areas: [] }).length > 0);
    assert.deepEqual(buildRoads(tile), []);
    assert.ok(planarArea(buildAreas(tile)) > 0);
  }
});

test('square clipping follows holes, overlaps and the physical ribbon width', () => {
  const plaza = square(rect(30, 40, 110, 80), [rect(60, 50, 70, 70)]);
  const overlap = square(rect(100, 40, 116, 80));
  const tile = pavedTile([plaza, overlap], [road(ROAD.FOOTWAY, [20, 60, 120, 60], { flags: RF.LIT })]);
  // The clipped square fixture represents dry pavement.
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.points = [{ kind: PT.STREET_LAMP, x: 25, y: 58, z: 0, dir: 0, attr: 0, id: 1 }];
  const meshes = buildRoads(tile);
  assert.ok(Math.abs(planarArea(meshes) - 96) < 1e-4);
  const [mesh] = meshes;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i];
    assert.ok(x <= 30 + 1e-5 || (x >= 60 - 1e-5 && x <= 70 + 1e-5) || x >= 116 - 1e-5, x);
    const [left, right] = mesh.attrs.aPavingEdges.array.subarray(i / 3 * 2, i / 3 * 2 + 2);
    assert.ok(left >= 0 && right >= 0 && Math.abs(left + right - 4) < 1e-5);
  }
  assert.ok(mesh.attrs.aStreetPools.array.some(value => value > -32768));
  const alongEdge = pavedTile([plaza], [road(ROAD.FOOTWAY, [35, 39, 95, 39])]);
  assert.equal(planarArea(buildRoads(alongEdge)), 180);
});

test('a square can be concave and keep a path in its cut-out', () => {
  const plaza = square([30, 40, 110, 40, 110, 80, 80, 80, 80, 55, 60, 55, 60, 80, 30, 80]);
  const tile = pavedTile([plaza], [road(ROAD.PATH, [20, 65, 120, 65])]);
  assert.equal(planarArea(buildRoads(tile)), 160);
});

test('mapped overrides cover footway areas and leave streets and separated levels intact', () => {
  const plaza = { id: 697238492, cls: AREA.FOOTWAY_AREA, rings: [rect(30, 40, 110, 80)] };
  const inside = [50, 60, 90, 60];
  const tile = pavedTile([plaza], [road(ROAD.PEDESTRIAN, inside)]);
  assert.deepEqual(buildRoads(tile), []);
  const ordinaryFootway = { ...tile, areas: [{ ...plaza, id: 10 }] };
  assert.equal(planarArea(buildRoads(ordinaryFootway)), 160);
  for (const preserved of [
    road(ROAD.RESIDENTIAL, inside), road(ROAD.FOOTWAY, inside, { flags: RF.BRIDGE }),
    road(ROAD.FOOTWAY, inside, { layer: -1 }), road(ROAD.PEDESTRIAN, inside, { flags: RF.TRAM_TRACKS }),
  ]) {
    const scene = { ...tile, roads: [preserved] };
    assert.deepEqual(buildRoads(scene), buildRoads({ ...scene, areas: [] }));
  }
});

for (const { name, path, areaId, roadId, expected } of [
  { name: 'Rossio fountain loop', path: '0/0/-171/-206', areaId: 1317749306, roadId: 1149287565, expected: 'covered' },
  { name: 'Praça do Comércio', path: '0/0/-171/-208', areaId: 677181958, roadId: 697240679, expected: 'covered' },
  { name: 'Largo de Camões', path: '0/0/-172/-207', areaId: 97306179, roadId: 1148867961, expected: 'covered' },
  { name: 'Rua dos Murças', path: '1/0/-20/-44', roadId: 167241001, expected: 'unchanged' },
  { name: 'Praça Gonçalo Velho Cabral', path: '4/0/-47/41', areaId: 126832410, roadId: 184648942, expected: 'crossing' },
  { name: 'walkway beside Portas da Cidade', path: '4/0/-47/41', areaId: 126832410, roadId: 26711222, expected: 'unchanged' },
]) {
  test(`v7 paving control at ${name}`, t => {
    let tile;
    try {
      tile = decodeTile(gunzipSync(readFileSync(`data/tiles-v7/${path}.bin.gz`)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return t.skip('v7 control tile is unavailable');
    }
    const source = tile.roads.find(line => line.id === roadId);
    assert.ok(source);
    if (areaId) {
      const area = tile.areas.find(area => area.id === areaId);
      assert.ok(area);
      assert.ok(buildAreas({ ...tile, areas: [area] }).some(mesh => mesh.key === 'gnd.calcada'));
    }
    const scene = { ...tile, roads: [source] };
    const before = buildRoads({ ...scene, areas: [] });
    const after = buildRoads(scene);
    const beforeArea = planarArea(before), afterArea = planarArea(after);
    t.diagnostic(`ribbon footprint ${beforeArea.toFixed(2)} → ${afterArea.toFixed(2)} m²`);
    assert.ok(beforeArea > 0);
    if (expected === 'covered') assert.deepEqual(after, []);
    else if (expected === 'crossing') assert.ok(afterArea > 0 && afterArea < beforeArea);
    else {
      assert.equal(afterArea, beforeArea);
      assert.deepEqual(after.map(mesh => mesh.key), before.map(mesh => mesh.key));
      assert.equal(after[0].key, 'gnd.calcada');
    }
  });
}
