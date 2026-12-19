import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, RF, ROAD, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildAreas, buildRoads, buildTerrain, prepareWaterfront } from '../../client/ground/build.js';
import { pavementSupport } from '../../client/ground/pavement-support.js';
import { auditPavement, AUDIT_TOLERANCE, cameraFile, cameraTile, meshRay, pavementRays } from '../../client/ground/audit-pavement.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

const cameras = cameraFile('wave29-W177');

test('the four pavement cameras have explicit eye heights and complete capture settings', () => {
  assert.equal(validateCameras(cameras, { complete: true }).length, 4);
  assert.ok(cameras.every(shot => shot.h > 0));
});

for (const camera of [...cameras, cameraFile('wave29-W175').find(s => s.name === 'piodao-eye')]) {
  const fixture = cameraTile(camera);
  test(`${camera.name} keeps L0 paving clear of the rendered terrain`, {
    skip: !fixture.present && 'The v8 camera tile is unavailable',
  }, async t => {
    const tile = fixture.load(), rays = await pavementRays(tile);
    const x = fixture.e - tile.originX, y = fixture.n - tile.originY;
    const { top, roads, areas } = auditPavement(rays, x - 12, y - 12, x + 12, y + 12, 0.5);
    assert.ok(roads.probed > 300);
    assert.equal(roads.below, 0, JSON.stringify(roads.worst));
    assert.equal(areas.below, 0, JSON.stringify(areas.worst));
    t.diagnostic(`${top.probed} covered, ${top.exempt} shoreline samples, minimum gap ${top.worst.d.toFixed(5)} m`);
    if (camera.name !== 'mertola-eye') return;

    await prepareWaterfront(tile);
    const opts = { detail: 1 };
    buildTerrain(tile, opts);
    const meshes = buildRoads(tile, opts);
    const kerbs = meshes.filter(mesh => mesh.key === 'gnd.kerb');
    let found = false;
    for (const { positions } of kerbs) for (let p = 0; p < positions.length; p += 3) {
      if (Math.hypot(positions[p] - x, positions[p + 2] + y) < 6) found = true;
    }
    assert.ok(found, 'Travessa do Alhinho has an actual kerb face');
    assert.ok(roads.keys['gnd.calcada'].min >= 0.14, 'the calçada retains its raised kerbed grade');
    const transition = rays.roads(191, 455) - rays.terrain(191, 455);
    assert.ok(transition >= -AUDIT_TOLERANCE, 'Cerro do Benfica clears terrain at a drape transition');
  });
}

test('profile catches a terrain grid peak inside a dirt-road ribbon and keeps mapped underpasses at their baked grade', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  const { n, heights } = tile.terrain;
  heights[8 * n + 8] = 0.7;
  const road = { id: 1, cls: ROAD.TRACK, surface: SURF.DIRT, width: 7,
    pts: Float32Array.of(24, 31, 40, 31), z: Float32Array.of(0, 0) };
  tile.roads = [road];
  const opts = { detail: 1 };
  const terrain = meshRay(buildTerrain(tile, opts).meshes.slice(0, 1), tile.size);
  const paving = meshRay(buildRoads(tile, opts), tile.size);
  assert.ok(paving(32, 32) >= terrain(32, 32) - AUDIT_TOLERANCE);
  assert.ok(paving(24.1, 31) > 0);
  const steps = { ...tile, roads: [{ ...road, cls: ROAD.STEPS, z: Float32Array.of(0, 0.3) }] };
  assert.ok(meshRay(buildRoads(steps), tile.size)(32.1, 32) >= terrain(32.1, 32) - AUDIT_TOLERANCE);
  for (const flags of [RF.BRIDGE, RF.TUNNEL, 0]) {
    const separated = { ...tile, roads: [{ ...road, flags, layer: flags ? 1 : -1 }] };
    const value = meshRay(buildRoads(separated), tile.size)(32, 32);
    if (flags === RF.TUNNEL) assert.equal(value, -Infinity);
    else assert.ok(Math.abs(value - 0.05) < 1e-6);
  }
});

test('ordinary flat kerbed streets retain their original carriageway and sidewalk grades', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.roads.push({ id: 1, cls: ROAD.RESIDENTIAL, width: 4, pts: [24, 31, 40, 31], z: [0, 0] });
  const meshes = buildRoads(tile);
  assert.equal(meshRay(meshes, tile.size)(31, 31), Math.fround(0.05));
  assert.equal(meshRay(meshes, tile.size)(31, 33.5), Math.fround(0.2));
  assert.ok(meshes.some(mesh => mesh.key === 'gnd.kerb'));
});

test('a rejected sloping span clears every rendered facet across its width', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  const { n, heights } = tile.terrain;
  const tolerance = 0.158; // 8 mm pavement tolerance plus the 15 cm kerb rise.
  for (const axis of [0, 1]) {
    const xy = (along, across) => axis === 0 ? [along, across] : [across, along];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      heights[j * n + i] = 0.6 * (axis === 0 ? i : j);
    }
    const opts = { detail: 1 };
    const terrain = meshRay(buildTerrain(tile, opts).meshes.slice(0, 1), tile.size);
    const support = pavementSupport(tile, opts);
    const span = Float64Array.from([0.6, 3.4].flatMap(along =>
      [2.4, 3.3].flatMap(across => [...xy(along, across), along * 0.6 + 0.05])));
    assert.equal(support.spanSupport(span, 0, 6, tolerance), 1, 'the constant height bound is too loose');
    assert.equal(support.spanClearsTerrain(span, 0, 6, tolerance), true);
    for (let row = 0; row <= 40; row++) for (let col = 0; col <= 120; col++) {
      const along = 0.6 + col / 120 * 2.8, across = 2.4 + row / 40 * 0.9;
      const height = terrain(...xy(along * support.step, across * support.step));
      assert.ok(along * 0.6 + 0.05 - height >= 0.04999);
    }

    const [i, j] = xy(2, 3);
    heights[j * n + i] += 0.25;
    assert.equal(support.spanSupport(span, 0, 6, tolerance), 1);
    assert.equal(support.spanClearsTerrain(span, 0, 6, tolerance), false, 'an interior peak requires the exact probes');
  }
});

test('pavement profiles follow changes to terrain, shoreline protection and baked road grades', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  const road = { cls: ROAD.TRACK, surface: SURF.DIRT, width: 7,
    pts: Float32Array.of(24, 31, 40, 31), z: Float32Array.of(0, 0) };
  tile.roads.push(road);
  const height = () => meshRay(buildRoads(tile), tile.size)(32, 32);
  assert.equal(height(), Math.fround(0.05));
  assert.equal(height(), Math.fround(0.05));

  const { n, heights } = tile.terrain;
  heights[8 * n + 8] = 0.7;
  assert.ok(height() >= heights[8 * n + 8] - AUDIT_TOLERANCE);
  tile.landcover.cls.fill(LC.SEA);
  assert.equal(height(), Math.fround(0.05));
  tile.landcover.cls.fill(LC.GRASS);
  assert.ok(height() >= heights[8 * n + 8] - AUDIT_TOLERANCE);
  road.z.fill(2);
  assert.equal(height(), Math.fround(2.05));
});

test('areas and streets drape on the low-quality terrain grid, including when there are no shore cuts', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  const { n, heights } = tile.terrain;
  heights[8 * n + 8] = 3;
  const renderN = (n + 1) / 2, renderHeights = new Float32Array(renderN ** 2);
  for (let j = 0; j < renderN; j++) for (let i = 0; i < renderN; i++) renderHeights[j * renderN + i] = heights[j * n * 2 + i * 2];
  const terrainTile = { ...tile, terrain: { n: renderN, heights: renderHeights } };
  tile.areas.push({ id: 2, cls: AREA.PLAZA, rings: [Float32Array.of(25, 27, 38, 27, 38, 39, 25, 39)] });
  tile.roads.push({ id: 3, cls: ROAD.TRACK, surface: SURF.DIRT, width: 2,
    pts: Float32Array.of(25, 30, 40, 30), z: Float32Array.of(0, 0) });
  const opts = { level: 0, quality: 'low' };
  const terrain = meshRay(buildTerrain(terrainTile, opts).meshes.slice(0, 1), tile.size);
  const roads = meshRay(buildRoads(tile, opts), tile.size);
  const areas = meshRay(buildAreas(tile, opts), tile.size);
  assert.ok(terrain(29, 30) > 1);
  assert.ok(roads(29, 30) >= terrain(29, 30) - AUDIT_TOLERANCE);
  assert.ok(Math.abs(areas(29, 30) - terrain(29, 30) - 0.035) < 1e-5);
});
