import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { buildWater } from '../../client/ground/water.js';
import { adjustLakeTerrain, build, marineLandcover } from '../../client/ocean/build.js';
import { LAKE_MESH_KEY, lowerLakeFloor } from '../../client/ocean/lake-mesh.js';
import { SMALL_RIVER_PIGMENTS } from '../../client/ocean/small-river-material.js';
import { SMALL_RIVER_KEY, smallRiverPlan } from '../../client/ocean/small-rivers.js';
import { WATER_PROFILE, waterPigments, waterProfileForFeature } from '../../client/ocean/water-optics.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';

const DIR = 'data/tiles-v10';
const hasTiles = existsSync(`${DIR}/manifest.json`);
const options = { skip: hasTiles ? false : 'needs the local v10 tile bake' };
const load = (x, y) => decodeTile(gunzipSync(readFileSync(`${DIR}/0/0/${x}/${y}.bin.gz`)));
const waterOnly = tile => buildWater({ ...tile, landcover: undefined });

// Projected triangle coverage, rejecting fragments discarded by the river
// shader. Probe off-grid coordinates so a shared triangle edge counts once.
function surfaces(mesh, step = 2) {
  const { indices, positions, attrs } = mesh;
  const depth = attrs?.aWater?.array;
  const hits = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const [ia, ib, ic] = indices.subarray(i, i + 3);
    const ax = positions[3 * ia], ay = -positions[3 * ia + 2], az = positions[3 * ia + 1];
    const bx = positions[3 * ib], by = -positions[3 * ib + 2], bz = positions[3 * ib + 1];
    const cx = positions[3 * ic], cy = -positions[3 * ic + 2], cz = positions[3 * ic + 1];
    const den = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(den) < 1e-8) continue;
    for (let y = Math.floor(Math.min(ay, by, cy) / step); y * step < Math.max(ay, by, cy); y++) {
      for (let x = Math.floor(Math.min(ax, bx, cx) / step); x * step < Math.max(ax, bx, cx); x++) {
        const px = x * step + 0.618, py = y * step + 0.731;
        const v = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / den;
        const w = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / den;
        const u = 1 - v - w;
        if (u <= 0 || v <= 0 || w <= 0) continue;
        const bank = depth && u * depth[3 * ia] + v * depth[3 * ib] + w * depth[3 * ic];
        if (mesh.key === SMALL_RIVER_KEY && bank <= 0) continue;
        const key = x + 1024 * y;
        if (!hits.has(key)) hits.set(key, []);
        hits.get(key).push({ h: u * az + v * bz + w * cz, bank });
      }
    }
  }
  return hits;
}

test('Vila Formosa v10 submits one wet surface per sample over the connected Seda reach', options, () => {
  for (const [x, y] of [[58, -99], [58, -98], [58, -100], [59, -100]]) {
    const tile = load(x, y), plan = smallRiverPlan(tile);
    assert.ok(plan.areas.size && plan.roads.size);
    assert.ok([...plan.areas].every(area => [880684139, 880684142].includes(area.id)));
    assert.ok([...plan.roads].some(line => line.id === 83698785));
    const areaWater = waterOnly({ ...tile, roads: [] })[0];
    const lineWater = waterOnly({ ...tile, areas: [] })[0];
    const areaHits = surfaces(areaWater, 1), lineHits = surfaces(lineWater, 1);
    const overlap = [...lineHits.keys()].filter(key => areaHits.has(key)).length;
    assert.ok(overlap > 100, 'the v10 input renders overlapping polygon and line water');
    const terrain = buildTerrain(tile).meshes;
    const meshes = [...terrain, ...waterOnly(tile)];
    adjustLakeTerrain(tile, meshes);
    const changed = meshes.filter(mesh => mesh.key === SMALL_RIVER_KEY);
    assert.equal(changed.length, 1);
    const result = surfaces(changed[0], 1);
    assert.ok(result.size >= 0.98 * areaHits.size, 'retain the mapped water footprint');
    const remainder = meshes.filter(mesh => mesh.key === 'gnd.water').flatMap(mesh => [...surfaces(mesh, 1).keys()]);
    assert.ok(!remainder.some(key => result.has(key)), 'no remaining legacy draw over the river');
    const ground = surfaces(meshes.find(mesh => mesh.key === 'gnd.terrain'), 1);
    let visibleCore = 0, core = 0;
    for (const [key, samples] of result) {
      assert.equal(samples.length, 1, 'one water triangle per wet sample');
      if (samples[0].bank < 4) continue;
      core++;
      if (!ground.get(key)?.some(point => point.h > samples[0].h)) visibleCore++;
    }
    assert.ok(core > 1000 && visibleCore / core >= 0.99, 'terrain does not pierce the core');
    console.log(`Seda ${x}/${y}: ${overlap} legacy overlap samples, ${result.size} wet samples, ${visibleCore}/${core} clear core, ${changed[0].indices.length / 3} triangles`);
  }
});

test('Seda tile cuts agree on the channel grade and do not become banks', options, () => {
  const south = smallRiverPlan(load(58, -100));
  const bridge = smallRiverPlan(load(58, -99));
  const north = smallRiverPlan(load(58, -98));
  for (const [a, b, x0, x1] of [[south, bridge, 464, 494], [bridge, north, 365, 394]]) {
    for (let x = x0; x <= x1; x++) {
      const lower = a.bankAt(x, 512), upper = b.bankAt(x, 0);
      assert.ok(lower.bank > 0 && upper.bank > 0);
      assert.ok(Math.abs(lower.bank - upper.bank) < 0.02);
      assert.ok(Math.abs(lower.height - upper.height) < 0.015);
    }
  }
});

test('Seda raster colour is ceded to the river without modifying decoded landcover', options, () => {
  const tile = load(58, -99);
  const original = new Uint8Array(tile.landcover.cls);
  const render = marineLandcover(tile).cls;
  assert.ok(original.includes(LC.WATER));
  assert.ok(!render.includes(LC.WATER));
  assert.deepEqual(new Uint8Array(tile.landcover.cls), original);
});

test('the base tile payload transfers the replacement water in the normal worker path', options, async () => {
  const tile = load(58, -99);
  const request = { zone: 0, level: 0, x: tile.x, y: tile.y, key: '0/0/58/-99', quality: 'high' };
  const modules = { ground: { buildTerrain, buildWater }, plugins: { ocean: build }, adjustLakeTerrain };
  const full = await buildTilePayload(request, tile, modules);
  const base = await buildTilePayload({ ...request, baseOnly: true }, tile, modules);
  const river = base.meshes.find(mesh => mesh.key === SMALL_RIVER_KEY);
  assert.ok(river);
  assert.deepEqual(river, full.meshes.find(mesh => mesh.key === SMALL_RIVER_KEY));
  assert.ok(!base.meshes.some(mesh => mesh.key === 'gnd.water'));
  assert.ok(transferables(base).includes(river.attrs.aWater.array.buffer));
  assert.deepEqual(base.terrain.heights, tile.terrain.heights);
});

test('Alentejo stream body and shelf have a dark olive-brown linear palette', () => {
  const { deep, shoal } = SMALL_RIVER_PIGMENTS;
  const coastal = waterPigments(WATER_PROFILE.SEA)[0];
  assert.ok(deep[1] >= deep[0] && deep[0] > deep[2] * 1.4);
  assert.ok(shoal[0] >= shoal[1] && shoal[1] > shoal[2] * 1.4);
  const saturation = rgb => (Math.max(...rgb) - Math.min(...rgb)) / Math.max(...rgb);
  assert.ok(saturation(deep) < saturation(coastal));
  assert.ok(deep.every((value, i) => value < shoal[i]));
});

test('Alqueva, Belém, Ribeira, Mondego and Culatra keep their legacy surface inputs', options, () => {
  for (const [site, lat, lon] of [
    ['Alqueva', 38.25, -7.45], ['Belém', 38.69184, -9.21642], ['Ribeira', 41.1398, -8.6130],
    ['Mondego', 40.203, -8.433], ['Culatra', 36.994, -7.843],
  ]) {
    const [x, y] = tileOf(0, ...project(0, lon, lat));
    let checked = 0;
    for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) {
      if (!existsSync(`${DIR}/0/0/${i}/${j}.bin.gz`)) continue;
      const tile = load(i, j);
      assert.equal(smallRiverPlan(tile), undefined, site);
      const legacyWater = waterOnly(tile);
      const terrain = buildTerrain(tile).meshes[0];
      const before = legacyWater.some(mesh => mesh.key === LAKE_MESH_KEY) ? lowerLakeFloor(terrain.positions, tile) : terrain.positions;
      const data = build(tile).data;
      const meshes = [terrain, ...legacyWater];
      adjustLakeTerrain(tile, meshes);
      assert.deepEqual(meshes.slice(1), legacyWater, site);
      assert.deepEqual(meshes[0].positions, before, site);
      assert.deepEqual(build(tile).data, data, site);
      checked++;
    }
    assert.ok(checked > 0, site);
  }
});

test('Seda v10 polygons are generic fresh water and the centre line is a stream', options, () => {
  const tile = load(58, -99);
  const area = tile.areas.find(area => area.cls === AREA.WATER && area.id === 880684139);
  const line = tile.roads.find(line => line.cls === ROAD.STREAM && line.id === 83698785);
  assert.equal(waterProfileForFeature(area), WATER_PROFILE.FRESH);
  assert.equal(waterProfileForFeature(line), WATER_PROFILE.FRESH);
  assert.equal(build(tile).data.marine, false);
  assert.equal(build(tile).data.lakePlanes, undefined);
});
