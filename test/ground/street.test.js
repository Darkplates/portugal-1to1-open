import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildAreas } from '../../client/ground/areas.js';
import { pavingProjectedCubeDetail, PAVING_MOTIF } from '../../client/ground/paving.js';
import { buildRoads } from '../../client/ground/roads.js';
import { rasterGroundColors, groundPaintLayers } from '../../client/ground/texture.js';
import { urbanPavingCover } from '../../client/ground/urban-cover.js';
import { materialAPIs, programAudit } from '../../client/render/program-audit.mjs';
import { AREA, LC, ROAD, RF, SURF, ZONE } from '../../shared/enums.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';

const rect = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y1];
const tileAt = (zone, x, y) => emptyTile(zone, 0, x, y);
const road = (id, cls, pts, extra = {}) => ({ id, cls, pts, width: 6, surface: SURF.ASPHALT,
  z: new Float32Array(pts.length / 2), ...extra });
const cellAt = (grid, x, y) => grid.cls[Math.floor(y / 4) * grid.n + Math.floor(x / 4)];
const green = (rgba, x, y) => {
  const i = ((511 - y) * 512 + x) * 4;
  return rgba[i + 1] > rgba[i];
};
const fixtures = new URL('../../data/tiles-v8/', import.meta.url);
const control = path => new URL(path + '.bin.gz', fixtures);
const load = path => decodeTile(gunzipSync(readFileSync(control(path))));

function inside(ring, x, y) {
  let contained = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if ((ring[i + 1] > y) !== (ring[j + 1] > y) &&
        x < ring[i] + (ring[j] - ring[i]) * (y - ring[i + 1]) / (ring[j + 1] - ring[i + 1])) contained = !contained;
  }
  return contained;
}

test('paving replaces green under a square and fills built frontage gaps while respecting gardens and water', () => {
  const tile = tileAt(ZONE.MAINLAND, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  tile.landcover.cls[25 * 128 + 36] = LC.WATER;
  tile.areas = [
    { cls: AREA.PLAZA, rings: [rect(100, 84, 164, 132), rect(120, 100, 132, 112)] },
    { cls: AREA.GARDEN, rings: [rect(120, 100, 132, 112)] },
    { cls: AREA.PARK, rings: [rect(164, 108, 180, 124)] },
  ];
  tile.buildings = [{ ring: rect(170, 91, 190, 110) }];
  const corrected = urbanPavingCover(tile, tile.landcover);
  assert.equal(cellAt(corrected, 108, 90), LC.PLAZA);
  assert.equal(cellAt(corrected, 126, 106), LC.GRASS);
  assert.equal(cellAt(corrected, 170, 114), LC.GRASS);
  assert.equal(cellAt(corrected, 170, 94), LC.PLAZA);
  assert.equal(cellAt(corrected, 146, 102), LC.WATER);
  assert.equal(cellAt(corrected, 200, 200), LC.GRASS);
  assert.equal(cellAt(tile.landcover, 108, 90), LC.GRASS);
  assert.equal(urbanPavingCover({ ...tile, level: 1 }, tile.landcover), undefined);
  const pixels = rasterGroundColors(tile, 512);
  assert.equal(green(pixels, 110, 93), false);
  assert.equal(green(pixels, 125, 105), true);
});

for (const [name, path, id, motif] of [
  ['Praça do Bocage', '0/0/-130/-248', -17787144, PAVING_MOTIF.BOCAGE],
  ['Portas da Cidade', '4/0/-47/41', 126832410, PAVING_MOTIF.DIAGONAL_BANDS],
]) {
  test(`${name} has geometric calçada and no green inside the v8 paving footprint`, {
    skip: !existsSync(control(path)) && 'The v8 control tile is unavailable',
  }, t => {
    const tile = load(path);
    const area = tile.areas.find(area => area.id === id);
    assert.ok(area);
    const [mesh] = buildAreas({ ...tile, areas: [area] });
    assert.equal(mesh.key, 'gnd.calcada');
    assert.ok(mesh.attrs.aGroundStyle.array.every(style => style === motif));
    // Measure the square repair separately from the later town-ground inference.
    const bare = { ...tile, areas: [], roads: [], buildings: [] };
    const original = rasterGroundColors(bare, 512);
    const paving = urbanPavingCover(tile, tile.landcover) ?? tile.landcover;
    const pavingOnly = rasterGroundColors({ ...bare, landcover: paving }, 512);
    const pixels = rasterGroundColors(tile, 512);
    const [outer, ...holes] = area.rings;
    let paved = 0, grass = 0, perimeterGreen = 0, perimeterRepaired = 0;
    for (let y = 2; y < 512; y += 4) for (let x = 2; x < 512; x += 4) {
      if (inside(outer, x, y) && !holes.some(ring => inside(ring, x, y))) {
        paved++;
        if (green(pixels, x, y)) grass++;
      } else if (green(original, x, y)) {
        perimeterGreen++;
        if (!green(pavingOnly, x, y)) perimeterRepaired++;
      }
    }
    assert.ok(paved >= 70);
    assert.equal(grass, 0);
    if (tile.zone === ZONE.AZORES_E) assert.ok(perimeterRepaired >= 50);
    t.diagnostic(`${grass}/${paved} green samples inside the mapped pavement; ${perimeterRepaired}/${perimeterGreen} other green samples recoloured on the tile`);
  });
}

test('stone detail cedes to its mean at a 30 m grazing view', t => {
  const focalLength = 360 / Math.tan(67 * Math.PI / 360);
  function rms(distance) {
    const pitch = 0.0625;
    const dx = [distance / focalLength / pitch, 0], dy = [0, distance ** 2 / (focalLength * 1.65) / pitch];
    let sum = 0;
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
      sum += pavingProjectedCubeDetail(i * 0.37, j * 0.37, dx, dy) ** 2;
    }
    return Math.sqrt(sum / 1024);
  }
  const near = rms(2), far = rms(30);
  assert.ok(near > 0.005);
  assert.equal(far, 0);
  t.diagnostic(`1024 samples per view, linear stone-grain RMS ${near.toFixed(5)} → ${far.toFixed(5)}`);
});

function triangles(mesh) {
  const result = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    result.push([mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]].map(index => [
      mesh.positions[index * 3], -mesh.positions[index * 3 + 2], mesh.positions[index * 3 + 1],
    ]));
  }
  return result;
}

function winding(p, a, b) {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}

function containsPoint(triangle, x, y) {
  return triangle.every((a, i) => winding([x, y], a, triangle[(i + 1) % 3]) > 1e-6);
}

function segmentCrosses(a, b, [minX, minY, maxX, maxY]) {
  let enter = 0, exit = 1;
  for (const [i, min, max] of [[0, minX, maxX], [1, minY, maxY]]) {
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-6) {
      if (a[i] <= min || a[i] >= max) return false;
      continue;
    }
    const s = (min - a[i]) / d, t = (max - a[i]) / d;
    enter = Math.max(enter, Math.min(s, t));
    exit = Math.min(exit, Math.max(s, t));
  }
  return exit - enter > 1e-6;
}

test('crossroad and T-junction leave zero crossing kerb segments and zero doubled sidewalk samples', t => {
  const tile = tileAt(ZONE.MAINLAND, 0, 0);
  const roads = [
    road(11, ROAD.SECONDARY, [30, 80, 80, 80, 130, 80]),
    road(12, ROAD.RESIDENTIAL, [80, 30, 80, 80, 80, 130], { width: 8 }),
    road(13, ROAD.TERTIARY, [104, 120, 104, 80], { width: 4 }),
  ];
  const widths = [[30, 77, 130, 83], [76, 30, 84, 130], [102, 80, 106, 120]];
  const north = 0.20001;
  function counts(output) {
    const walls = triangles(output.find(mesh => mesh.key === 'gnd.kerb'));
    let crosses = 0;
    for (const tri of walls) for (let i = 0; i < 3; i++) {
      const a = tri[i], b = tri[(i + 1) % 3];
      if (a[2] < north - 0.001 || b[2] < north - 0.001 || Math.abs(a[2] - b[2]) > 1e-6) continue;
      const inset = widths.map(([x, y, X, Y]) => [x + 1e-4, y + 1e-4, X - 1e-4, Y - 1e-4]);
      if (inset.some(bbox => segmentCrosses(a, b, bbox))) crosses++;
    }
    const tops = triangles(output.find(mesh => mesh.key === 'gnd.calcada'));
    let overlaps = 0;
    for (let y = 74.131; y < 87; y += 0.26) for (let x = 74.245; x < 110; x += 0.24) {
      if (tops.filter(tri => containsPoint(tri, x, y)).length > 1) overlaps++;
    }
    return { crosses, overlaps };
  }
  const untrimmed = roads.map(road => buildRoads({ ...tile, roads: [road] }));
  const baseline = counts(['gnd.calcada', 'gnd.kerb'].map(key => {
    const positions = [], indices = [];
    for (const batch of untrimmed) {
      const mesh = batch.find(mesh => mesh.key === key);
      indices.push(...mesh.indices.map(index => index + positions.length / 3));
      positions.push(...mesh.positions);
    }
    return { key, positions, indices };
  }));
  assert.ok(baseline.crosses > 0 && baseline.overlaps > 0);
  const actual = counts(buildRoads({ ...tile, roads }));
  assert.deepEqual(actual, { crosses: 0, overlaps: 0 });
  assert.deepEqual(counts(buildRoads({ ...tile, roads: roads.toReversed() })), actual);
  t.diagnostic(`crossing kerb edges ${baseline.crosses} → 0, doubled sidewalk samples ${baseline.overlaps} → 0`);
  const flyover = { ...roads[1], layer: 1, flags: RF.BRIDGE, z: Float32Array.of(7, 7, 7) };
  const low = buildRoads({ ...tile, roads: [roads[0]] }).find(mesh => mesh.key === 'gnd.kerb');
  const over = buildRoads({ ...tile, roads: [roads[0], flyover] }).find(mesh => mesh.key === 'gnd.kerb');
  assert.deepEqual(over.positions.slice(0, low.positions.length), low.positions);
});

test('a same-height bridge approach shares its sidewalk cut with the adjoining street', () => {
  const tile = tileAt(ZONE.MAINLAND, 0, 0);
  const street = road(11, ROAD.SECONDARY, [30, 80, 80, 80, 130, 80]);
  const bridge = road(12, ROAD.RESIDENTIAL, [80, 80, 80, 120],
    { layer: 1, flags: RF.BRIDGE, z: Float32Array.of(0.1, 0.1) });
  const paving = roads => triangles(buildRoads({ ...tile, roads }).find(mesh => mesh.key === 'gnd.calcada'));
  assert.ok(paving([bridge]).some(tri => containsPoint(tri, 76.3, 81.6)));
  assert.ok(!paving([street, bridge]).some(tri => containsPoint(tri, 76.3, 81.6)));
  assert.ok(paving([street, bridge]).some(tri => containsPoint(tri, 76.3, 93.1)));
  const approach = { ...street, pts: [30, 80, 80, 80] };
  const surveyedEnd = { ...bridge, pts: [80, 80.7, 80, 120] };
  assert.ok(!paving([approach, surveyedEnd]).some(tri => containsPoint(tri, 76.3, 81.6)));
});

for (const [bank, path, ids, bounds] of [
  ['west', '0/0/-87/211', [31865796, 135440079, 541716001], [481.9, 125.8, 504.2, 137.9]],
  ['east', '0/0/-86/211', [541716004, 541716005], [1.9, 157.3, 11.5, 162.6]],
]) {
  test(`Aveiro Rotunda das Pontes has one carriageway surface across the ${bank} junction`, {
    skip: !existsSync(control(path)) && 'The v8 Aveiro control tile is unavailable',
  }, t => {
    const tile = load(path);
    const roads = ids.map(id => tile.roads.find(road => road.id === id));
    assert.ok(roads.every(Boolean));
    const elevation = roads[0].z[0] + 0.05;
    const [minX, minY, maxX, maxY] = bounds;
    function carriageways(lines) {
      // Identify the original plateau by its baked grade. Use that mask to
      // count faces in the actual mesh, where some plateau vertices now lift.
      const source = { ...tile, roads: lines };
      const lowTerrain = { ...tile.terrain, heights: new Float32Array(tile.terrain.heights.length).fill(-10) };
      const baked = buildRoads({ ...source, terrain: lowTerrain });
      return buildRoads(source).filter(mesh => mesh.key === 'gnd.asphalt' || mesh.key === 'gnd.calcada')
        .flatMap(mesh => {
          const actual = triangles(mesh), flat = triangles(baked.find(other => other.key === mesh.key));
          assert.equal(actual.length, flat.length);
          return actual.filter((triangle, i) => flat[i].every(vertex => Math.abs(vertex[2] - elevation) < 1e-5) &&
            triangle.some(v => v[0] >= minX - 10 && v[0] <= maxX + 10 && v[1] >= minY - 10 && v[1] <= maxY + 10));
        });
    }
    const untrimmed = roads.flatMap(road => carriageways([road]));
    const stitched = carriageways(tile.roads);
    const reversed = carriageways(tile.roads.toReversed());
    let tested = 0, overlap = 0;
    for (let y = minY + 0.033; y < maxY; y += 0.12) for (let x = minX + 0.057; x < maxX; x += 0.12) {
      const before = untrimmed.filter(triangle => containsPoint(triangle, x, y)).length;
      if (before === 0) continue;
      tested++;
      const after = stitched.filter(triangle => containsPoint(triangle, x, y)).length;
      assert.equal(after, 1, `street surface count at ${x.toFixed(3)}, ${y.toFixed(3)}`);
      assert.equal(reversed.filter(triangle => containsPoint(triangle, x, y)).length, after);
      if (before > 1) overlap++;
    }
    t.diagnostic(`${overlap} duplicated probes before, 0 after; ${tested} covered probes`);
    assert.ok(overlap > 100);
  });
}

test('pedestrian asphalt and paved areas encode zero lane markings even with baked lane counts', () => {
  const tile = tileAt(ZONE.MAINLAND, -171, -207);
  for (const cls of [ROAD.PEDESTRIAN, ROAD.LIVING_STREET, ROAD.FOOTWAY]) {
    const meshes = buildRoads({ ...tile, roads: [road(1, cls, [20, 20, 40, 20], { lanes: 5 })] });
    const { array, itemSize } = meshes.find(mesh => mesh.key === 'gnd.asphalt').attrs.aGroundPacked;
    assert.ok(array.every((value, i) => i % itemSize !== 2 || value === 0));
  }
  const areas = buildAreas({ ...tile, areas: [{ cls: AREA.PLAZA, rings: [rect(16, 16, 48, 48)] }] });
  assert.deepEqual(areas.map(mesh => mesh.key), ['gnd.calcada']);
  const roadTile = { ...tile, roads: [road(1, ROAD.TAXIWAY, [20, 20, 40, 20])] };
  assert.equal(buildRoads(roadTile)[0].attrs.aGroundPacked.array[2], -8);
});

test('Rua de Santa Catarina uses calçada with the plaza underpaint above its pedestrian stroke', {
  skip: !existsSync(control('0/0/-78/321')) && 'The v8 Porto tile is unavailable',
}, () => {
  const tile = load('0/0/-78/321');
  const street = tile.roads.find(road => road.id === 385795773);
  const plaza = tile.areas.find(area => area.id === 228884647);
  assert.equal(street.cls, ROAD.PEDESTRIAN);
  const scene = { ...tile, roads: [street], areas: [plaza] };
  assert.deepEqual(buildRoads(scene).map(mesh => mesh.key), ['gnd.calcada']);
  const layers = groundPaintLayers(scene);
  assert.ok(layers[0].quads.length > 0);
  assert.equal(layers[0].color, '#c5c2b5');
  assert.equal(layers[1].rings[0], plaza.rings[0]);
});

test('tracks inherit asphalt and sett, while a segregated track keeps its own bedding', () => {
  const tile = tileAt(ZONE.MAINLAND, 0, 0);
  const track = road(2, ROAD.TRAM, [20, 40, 50, 40, 80, 40], { surface: SURF.GRAVEL, width: 0.9 });
  for (const [surface, key] of [[SURF.ASPHALT, 'gnd.asphalt'], [SURF.SETT, 'gnd.sett']]) {
    const street = road(1, ROAD.RESIDENTIAL, [10, 40, 100, 40], { surface });
    const [ground] = buildRoads({ ...tile, roads: [street] });
    const meshes = buildRoads({ ...tile, roads: [track, street] });
    assert.deepEqual(meshes.find(mesh => mesh.key === key), ground);
    assert.ok(meshes.some(mesh => mesh.key === 'gnd.rail'));
    assert.ok(!meshes.some(mesh => mesh.key === 'gnd.dirt'));
    assert.equal(groundPaintLayers({ ...tile, roads: [street, track] }).at(-1).color,
      surface === SURF.ASPHALT ? '#555456' : '#817977');
    const beside = { ...street, pts: [10, 37, 100, 37] };
    const shared = buildRoads({ ...tile, roads: [track, beside] });
    assert.ok(!shared.some(mesh => mesh.key === 'gnd.dirt'));
    assert.ok(shared.find(mesh => mesh.key === key).indices.length > 6);
  }
  const independent = buildRoads({ ...tile, roads: [track] });
  assert.ok(independent.some(mesh => mesh.key === 'gnd.dirt'));
});

test('the v8 Rua da Conceição asphalt hosts the two embedded tram alignments', {
  skip: !existsSync(control('0/0/-171/-207')) && 'The v8 Lisbon tile is unavailable',
}, t => {
  const tile = load('0/0/-171/-207');
  const pointsIn = [245, 40, 260, 50];
  const inView = ([x, y]) => x >= pointsIn[0] && x <= pointsIn[2] && y >= pointsIn[1] && y <= pointsIn[3];
  const keyCounts = meshes => Object.fromEntries(meshes.map(mesh => [
    mesh.key, triangles(mesh).filter(tri => tri.some(inView)).length,
  ]));
  const trackOnly = { ...tile, roads: tile.roads.filter(road => road.cls === ROAD.TRAM) };
  const before = keyCounts(buildRoads(trackOnly)), after = keyCounts(buildRoads(tile));
  assert.ok(before['gnd.dirt'] > 0);
  assert.equal(after['gnd.dirt'] ?? 0, 0);
  assert.ok(after['gnd.asphalt'] > 0 && after['gnd.rail'] > 0);
  t.diagnostic(`local ballast triangles ${before['gnd.dirt']} → 0, asphalt ${after['gnd.asphalt']}, rail ${after['gnd.rail']}`);
});

test('painted and neutral terrain keep one program per bitmap mode and all calçada shares one program', async () => {
  const audit = programAudit(await materialAPIs());
  for (const zone of [ZONE.MAINLAND, ZONE.MADEIRA, ZONE.AZORES_E]) {
    for (const bitmap of [undefined, {}]) {
      const tile = { zone, level: 0, originX: 0, originY: 0, size: 512, biome: 0, side: 1,
        mask: Uint8Array.of(0, 1, 0, 0), groups: [] };
      for (const ocean of [{}, { beach: true, marine: true }]) {
        const payload = { ...tile, bitmap, plugins: { ocean },
          meshes: ['gnd.terrain', 'gnd.calcada', 'gnd.sett'].map(key => ({ key })) };
        audit.tile(payload, 'base');
        audit.tile(payload, 'full', tile, { texture: {}, side: 1 });
      }
    }
  }
  const programs = audit.summary();
  assert.equal(programs['gnd.terrain'].count, 2);
  assert.equal(programs['gnd.calcada'].count, 1);
  assert.equal(programs['gnd.sett'].count, 1);
});

test('Wave 25 street cameras validate for the isolated QA runner', () => {
  const url = new URL('../../tools/qa/cameras/wave25-W154.json', import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(url, 'utf8')), { complete: true });
  assert.equal(shots.length, 10);
});

test('Wave 26 ships the Aveiro replay and the three original control poses', () => {
  const folder = new URL('../../tools/qa/cameras/', import.meta.url);
  const loadCameras = name => validateCameras(JSON.parse(readFileSync(new URL(name, folder), 'utf8')), { complete: true });
  const wave25 = loadCameras('wave25-W154.json');
  const wave26 = loadCameras('wave26-W156.json');
  const names = ['aveiro-junction-aerial', 'rossio-eye', 'setubal-bocage', 'faro-cidade-velha'];
  assert.deepEqual(wave26, names.map(name => wave25.find(shot => shot.name === name)));
});
