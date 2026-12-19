import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { AREA, LC } from '../../shared/enums.js';
import { buildAreas } from '../../client/ground/areas.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { renderedTerrainInput } from '../../client/ground/terrain-breaks.js';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';
import { meshHeight } from './lane-fixtures.mjs';
import { cases, poolOpenEdge, poolProbes, readTile, tiles } from './pool-audit.mjs';
import { cyan, poolBitmap } from './pool-bitmap.mjs';

const rect = (w, s, e, n) => [w, s, e, s, e, n, w, n];

function fixture(grade, rings = [rect(2, 1, 21, 21)], z = 10) {
  const area = { cls: AREA.SWIMMING_POOL, id: 1, z, rings };
  const tile = {
    zone: 0, level: 0, originX: 0, originY: 0, size: 32, areas: [area],
    terrain: { n: 9, heights: Float32Array.from({ length: 81 }, (_, i) => grade(i % 9 * 4, Math.floor(i / 9) * 4)) },
    landcover: { n: 8, cls: new Uint8Array(64).fill(LC.RESIDENTIAL) },
  };
  return { tile, area };
}

function render(tile, area) {
  const opts = { detail: 1, level: 0, waterfrontCollision: true };
  const terrain = buildTerrain(tile, opts);
  const meshes = buildAreas(tile, opts);
  const pool = renderedTerrainInput(tile, opts).pools.get(area);
  return { terrain, pool, water: meshes.find(mesh => mesh.key === 'gnd.water'), wall: meshes.find(mesh => mesh.key === 'gnd.kerb') };
}

test('sloped water uses the exact high point, with a cut only inside the outline', () => {
  const { tile, area } = fixture((x, y) => 10 + x * 0.15 + y * 0.05, [rect(2, 1, 21, 21), rect(9, 6, 14, 14)]);
  const { pool, terrain, water } = render(tile, area);
  assert.ok(Math.abs(pool.max - 14.2) < 1e-6);
  assert.ok(Math.abs(pool.level - 14.05) < 1e-6);
  assert.equal(new Set(water.positions.filter((_, i) => i % 3 === 1)).size, 1);
  assert.ok(meshHeight(terrain.meshes, 20.9, 20.9) < pool.level - 0.019);
  assert.ok(Math.abs(meshHeight(terrain.meshes, 21.1, 20.9) - 14.21) < 1e-5);
  assert.ok(Math.abs(meshHeight(terrain.meshes, 11, 10) - 12.15) < 1e-5);
  assert.equal(meshHeight([water], 11, 10), -Infinity);
});

test('flat-ground water changes by at most 4 cm, including when a shallow cut is needed', () => {
  const { tile, area } = fixture(x => 10 + x * 0.012, undefined, 10.1);
  const { pool, terrain, water } = render(tile, area);
  assert.ok(pool.max - pool.min < 0.30);
  assert.ok(Math.abs(pool.level - area.z) <= 0.05);
  assert.ok(meshHeight(terrain.meshes, 20.9, 2) < water.positions[1] - 0.019);
  const elevated = fixture(() => 10, undefined, 10.08);
  assert.equal(render(elevated.tile, elevated.area).pool.level, elevated.area.z);
});

test('relief of at most 5 cm leaves the terrain mesh byte-identical', () => {
  for (const [height, ring] of [
    [x => 10 + x * 0.001, rect(2, 1, 21, 21)],
    [x => 10 + x * 0.2, rect(7.5, 1, 7.7, 21)],
  ]) {
    const { tile, area } = fixture(height, [ring], 10);
    const baseline = buildTerrain({ ...tile, areas: [] });
    const { pool, terrain } = render(tile, area);
    assert.ok(pool.max - pool.min <= 0.05);
    assert.deepEqual(terrain.meshes, baseline.meshes);
  }
});

test('the retaining wall closes the full downhill edge and its faces point out of the basin', () => {
  const { tile, area } = fixture((x, y) => 10 + x * 0.15 + y * 0.05);
  const { wall, pool } = render(tile, area);
  const segments = pool.rim.filter(({ a, b }) => a[0] === 2 && b[0] === 2);
  assert.ok(Math.abs(segments.reduce((sum, { a, b }) => sum + Math.abs(a[1] - b[1]), 0) - 20) < 1e-6);
  let length = 0;
  for (let i = 0; i < wall.indices.length; i += 3) {
    const [a, b, c] = wall.indices.slice(i, i + 3).map(index => 3 * index);
    const p = wall.positions, n = wall.normals;
    const crossX = (p[b + 1] - p[a + 1]) * (p[c + 2] - p[a + 2]) -
      (p[b + 2] - p[a + 2]) * (p[c + 1] - p[a + 1]);
    if (p[a] !== 2 || p[b] !== 2 || p[c] !== 2) continue;
    assert.ok(crossX < 0 && n[a] < 0);
    const ys = [p[a + 1], p[b + 1], p[c + 1]];
    if (ys.filter(h => Math.abs(h - pool.level) < 1e-5).length !== 2) continue;
    length += Math.max(p[a + 2], p[b + 2], p[c + 2]) - Math.min(p[a + 2], p[b + 2], p[c + 2]);
  }
  assert.ok(Math.abs(length - 20) < 1e-6);
});

test('a tile-clipped pool uses a common datum on its shared border and has no retaining wall there', () => {
  const west = fixture(x => 10 + x * 0.08, [rect(22, 9, 32, 18)], 12.2);
  const east = fixture(x => 12.56 + x * 0.22, [rect(0, 9, 12, 18)], 13.9);
  const a = render(west.tile, west.area), b = render(east.tile, east.area);
  assert.equal(a.pool.level, b.pool.level);
  assert.ok(a.pool.rim.some(edge => edge.border) && b.pool.rim.some(edge => edge.border));
  assert.equal(a.terrain.heightAt(32, 14), b.terrain.heightAt(0, 14));
  assert.ok(meshHeight(b.terrain.meshes, 11, 15) < b.pool.level - 0.019);
  const corner = fixture((x, y) => 12 + y * 0.10 - x * 0.05, [rect(0, 0, 8, 8)]);
  assert.equal(render(corner.tile, corner.area).pool.level, 12);
  const flatFragment = fixture(x => 12 + x * 0.02, [rect(0, 9, 10, 18)], 12.12);
  const clipped = render(flatFragment.tile, flatFragment.area);
  assert.ok(Math.abs(clipped.pool.level - flatFragment.area.z) <= 0.05);
  assert.equal(clipped.pool.clippedLevel, true);
});

test('pools contained by a building keep the old water plane and a building courtyard is excluded', () => {
  const { tile, area } = fixture(x => 10 + x * 0.2);
  tile.buildings = [{ ring: rect(1, 0, 25, 30) }];
  const roof = render(tile, area);
  assert.equal(roof.pool.roof, true);
  assert.equal(roof.water.positions[1], area.z);
  assert.equal(roof.wall, undefined);
  tile.buildings[0].holes = [rect(10, 10, 14, 14)];
  assert.equal(render(tile, area).pool.roof, undefined);
});

for (const shot of cases) test(`v10 pool ${shot.id} clears the terrain and has no cyan underpaint`, {
  skip: !existsSync(`${tiles}/${shot.tile}.bin.gz`) && 'v10 tiles are unavailable',
}, () => {
  const tile = readTile(shot.tile);
  const area = tile.areas.find(area => area.id === shot.id);
  const { terrain, pool } = render(tile, area);
  const base = terrainSampler(tile);
  assert.equal(poolOpenEdge(area, pool, base, tile.size), 0);
  const bounds = { ...ringBounds(area.rings), rings: area.rings };
  let count = 0;
  for (const [x, y] of poolProbes(area, 0.5)) {
    assert.ok(terrain.heightAt(x, y) <= pool.level + 0.001, `buried at ${x},${y}`);
    if (base(x, y) > pool.level && contains(bounds, x - 0.001, y - 0.001) &&
        contains(bounds, x + 0.001, y + 0.001)) {
      assert.ok(meshHeight(terrain.meshes, x, y) <= pool.level + 0.001);
      count++;
    }
  }
  if (shot.id === 170192994) assert.ok(count > 0, 'test must exercise actual cut triangles');
  const rgba = poolBitmap(tile);
  for (let y = Math.floor(bounds.south); y < bounds.north; y++) for (let x = Math.floor(bounds.west); x < bounds.east; x++) {
    if (!contains(bounds, x + 0.5, y + 0.5)) continue;
    const p = 4 * (x + (511 - y) * 512);
    assert.ok(!cyan(rgba[p], rgba[p + 1], rgba[p + 2]), `cyan in the ground bitmap at ${x},${y}`);
  }
});
