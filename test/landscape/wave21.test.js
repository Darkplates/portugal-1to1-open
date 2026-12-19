import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LC, ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { smoothstep } from '../../client/ground/noise.js';
import { isForestLandcover } from '../../client/landscape/biomes.js';
import { readCliffTiles } from '../../client/landscape/lithology-audit.mjs';
import { triangleNormal, unitNormal } from '../../client/landscape/rock-geometry.js';
import { volcanicCoverMask } from '../../client/landscape/volcanic-cover.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { coverAt, marineScars, upAtGrade, volcanicWeights } from './volcanic-reference.js';

const cameras = JSON.parse(readFileSync(new URL('./wave21-W145.json', import.meta.url), 'utf8'));

function sampleTile(tile, x, y) {
  const { n, cls } = tile.landcover;
  return cls[Math.floor(y * n / tile.size) * n + Math.floor(x * n / tile.size)];
}

test('Fanal forest remains vegetated at High L0 and L1', async t => {
  for (const level of [0, 1]) {
    const tiles = readCliffTiles(8, 32.815, -17.144, level);
    if (!tiles.length) return t.skip(`The v8 Fanal L${level} fixture is unavailable`);
    let forest = 0, before = 0, after = 0, steep = 0, green = 0, weightedRock = 0;
    for (const tile of tiles) {
      const payload = await buildTilePayload({ ...tile, quality: 'high' }, tile, { ground: { buildTerrain } });
      const { positions, normals } = payload.meshes.find(mesh => mesh.key === 'gnd.terrain');
      const mask = volcanicCoverMask(tile.landcover, tile);
      const n = Math.round(tile.size / positions[3]) + 1;
      const step = tile.size / (n - 1), cell = tile.size / tile.landcover.n;
      // Sample baked forest cell centres using the piecewise-linear live
      // ground normal field. Each regular cell has a NW-SE diagonal.
      for (let j = 0; j < tile.landcover.n; j++) for (let i = 0; i < tile.landcover.n; i++) {
        const x = (i + 0.5) * cell, y = (j + 0.5) * cell;
        if (!isForestLandcover(sampleTile(tile, x, y))) continue;
        const col = Math.floor(x / step), row = Math.floor(y / step);
        const u = x / step - col, v = y / step - row;
        const sw = (row * n + col) * 3, ne = sw + (n + 1) * 3;
        const se = sw + 3, nw = sw + n * 3;
        const across = u + v <= 1 ? [sw, se, nw] : [ne, nw, se];
        const barycentric = u + v <= 1 ? [1 - u - v, u, v] : [u + v - 1, 1 - u, 1 - v];
        const [a, b, c] = across;
        const [, up] = unitNormal(...[0, 1, 2].map(axis =>
          across.reduce((sum, p, k) => sum + barycentric[k] * normals[p + axis], 0)));
        const [, ny] = unitNormal(...triangleNormal(positions, a, positions, b, positions, c));
        const faceUp = Math.abs(ny);
        const h = positions[a + 1] * barycentric[0] + positions[b + 1] * barycentric[1] + positions[c + 1] * barycentric[2];
        const weights = volcanicWeights(up, h, faceUp, coverAt(mask, tile, x, y),
          { marine: true, scars: marineScars(tile, x, y, h) });
        forest++;
        if (1 - smoothstep(upAtGrade(0.7), upAtGrade(0.38), Math.min(up, faceUp)) >= 0.5) before++;
        if (weights.basalt >= 0.5) after++;
        if (faceUp <= upAtGrade(0.7)) {
          steep++;
          if (weights.soil >= 0.5 && weights.basalt < 0.5) green++;
        }
        weightedRock += weights.basalt;
      }
    }
    t.diagnostic(`L${level}: ${forest} forest cells, mostly basalt ${before} → ${after}, summed basalt-equivalent cells ${weightedRock.toFixed(1)}, steep vegetated ${green}/${steep}`);
    assert.ok(forest > 10_000 && before > 0.10 * forest);
    assert.ok(after / forest <= 0.05);
    assert.ok(weightedRock / forest <= 0.05);
    assert.ok(green / steep > 0.9);
  }
});

test('filtered volcanic boundaries remain gradual across a diagonal and during minification', t => {
  const tile = emptyTile(ZONE.MADEIRA, 0, -2, 3);
  const { n, cls } = tile.landcover;
  for (let i = 0; i < cls.length; i++) {
    const x = i % n, y = Math.floor(i / n);
    cls[i] = y > 0.57 * x + 24 ? LC.GRASS : LC.ROCK;
  }
  const mask = volcanicCoverMask(tile.landcover);
  const up = upAtGrade(1.05);
  const basalt = (x, y) => volcanicWeights(up, 90, up, coverAt(mask, tile, x, y)).basalt;
  const boundaries = [];
  let maxQuarterMetreJump = 0;
  for (let x = 56; x <= 440; x += 2) {
    const centre = 0.57 * x + 96;
    let low = centre - 18, high = centre + 18;
    assert.ok(basalt(x, low) >= 0.98 && basalt(x, high) <= 0.02);
    while (high - low > 0.01) {
      const mid = (low + high) / 2;
      if (basalt(x, mid) > 0.5) low = mid;
      else high = mid;
    }
    boundaries.push((low + high) * 0.5);
    for (let y = centre - 10; y < centre + 10; y += 0.25) {
      maxQuarterMetreJump = Math.max(maxQuarterMetreJump, Math.abs(basalt(x, y) - basalt(x, y + 0.25)),
        Math.abs(basalt(x, y) - basalt(x + 0.25, y)));
    }
  }
  let flat = 0, longestFlat = 0;
  for (let i = 1; i < boundaries.length; i++) {
    flat = Math.abs(boundaries[i] - boundaries[i - 1]) < 0.04 ? flat + 1 : 0;
    longestFlat = Math.max(flat, longestFlat);
  }
  assert.ok(maxQuarterMetreJump < 0.12);
  assert.ok(longestFlat < 3, `longest horizontal terrace spans ${longestFlat * 2} m`);
  assert.ok(Math.abs((boundaries.at(-1) - boundaries[0]) / 384 - 0.57) < 0.02);
  // A 2×2 mip texel averages the three exposure channels independently.
  const mip = volcanicCoverMask({ n: 2, cls: Uint8Array.of(LC.ROCK, LC.GRASS, LC.SEA, LC.WATER) });
  assert.deepEqual([...mip.pixels], [64, 64, 128, 255]);
  t.diagnostic(`maximum change across 0.25 m: ${maxQuarterMetreJump.toFixed(3)}, longest horizontal terrace: ${longestFlat * 2} m`);
});

test('W145 replay covers Fanal, both Calheta altitudes, Cabo Girão and Sete Cidades', t => {
  validateCameras(cameras, { complete: true });
  const close = cameras.find(pose => pose.name === 'fanal-60m');
  const zone = zoneForLonLat(close.lon, close.lat), [e, n] = project(zone, close.lon, close.lat);
  const [x, y] = tileOf(0, e, n);
  const tile = readCliffTiles(8, close.lat, close.lon, 0).find(tile => tile.x === x && tile.y === y);
  if (!tile) return t.skip('The v8 Fanal camera tile is unavailable');
  const clearance = close.h - terrainSampler(tile)(e - tile.originX, n - tile.originY);
  assert.ok(Math.abs(clearance - 60) < 1);
  t.diagnostic(`Fanal close-up clearance: ${clearance.toFixed(2)} m`);
});
