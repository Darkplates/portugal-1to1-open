import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { AREA, LC } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { COAST_LAND } from '../../client/ground/coastline.js';
import { coastForTile, prepareCoast } from '../../client/ground/coast-source.js';
import { buildCoastalPlatforms, PLATFORM_KEY } from '../../client/ground/platforms.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { clientReader } from './w354-r10-client.mjs';

const path = 'data/tiles-v10/0/0/-116/-483.bin.gz';
const requireBake = { skip: !existsSync(path) && 'The v10 Odeceixe tile is unavailable' };
const load = () => decodeTile(gunzipSync(readFileSync(path)));

function sandTriangles(mesh) {
  const values = [];
  const { indices, positions, attrs } = mesh;
  for (let i = 0; i < indices.length; i += 3) {
    if (attrs.aGroundStyle.array[indices[i]] !== 1) continue;
    values.push(Array.from(indices.subarray(i, i + 3), vertex => {
      const o = vertex * 3;
      return [positions[o], -positions[o + 2], positions[o + 1]];
    }));
  }
  return values;
}

function sandHeight(triangles, x, y) {
  for (const [a, b, c] of triangles) {
    const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1];
    const det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-10) continue;
    const u = ((x - a[0]) * cy - (y - a[1]) * cx) / det;
    const v = (bx * (y - a[1]) - by * (x - a[0])) / det;
    if (u >= 0 && v >= 0 && u + v <= 1) return a[2] * (1 - u - v) + b[2] * u + c[2] * v;
  }
}

function cover(tile, x, y) {
  const { n, cls } = tile.landcover;
  return cls[Math.floor(y * n / tile.size) * n + Math.floor(x * n / tile.size)];
}

test('Praia das Adegas remains a dry beach without a sand platform over the mapped marine cells',
  requireBake, async () => {
    const tile = load();
    const area = tile.areas.find(area => area.id === 1242990213);
    assert.equal(area.cls, AREA.BEACH);
    assert.equal(area.name, 'Praia das Adegas');
    assert.equal(await prepareCoast(tile), true);
    const raw = coastForTile(tile, { raw: true });
    assert.ok(raw.precise);
    const loadClient = clientReader();
    const transferred = await loadClient(-116, -483);
    for (const meshes of [buildTerrain(tile).meshes, transferred.meshes]) {
      const sand = sandTriangles(meshes.find(mesh => mesh.key === PLATFORM_KEY));
      assert.ok(sand.length > 100);
      for (const [lon, lat] of [[-8.800363, 37.439370], [-8.800376, 37.439236]]) {
        const [e, n] = project(0, lon, lat);
        const x = e - tile.originX, y = n - tile.originY;
        assert.equal(raw.index.side(e, n), COAST_LAND, 'This ray reproduces the conflicting coast sources');
        assert.equal(cover(tile, x, y), LC.SEA);
        assert.equal(sandHeight(sand, x, y), undefined);
      }
      assert.equal(cover(tile, 346, 55), LC.SAND);
      assert.ok(sandHeight(sand, 346, 55) > 1.4);
    }
  });

test('Coarse sand platform triangles are clipped along mixed marine raster cells',
  requireBake, async () => {
    const tile = load();
    await prepareCoast(tile);
    const [mesh] = buildCoastalPlatforms(tile, tile.size, 32, terrainSampler(tile));
    const sand = sandTriangles(mesh);
    assert.ok(sand.length > 0);
    for (const [a, b, c] of sand) {
      // Inspect a grid of interior barycentric points. Edge vertices are
      // shared by adjoining raster cells and do not determine their coverage.
      for (let i = 1; i < 9; i++) for (let j = 1; i + j < 10; j++) {
        const x = ((10 - i - j) * a[0] + i * b[0] + j * c[0]) / 10;
        const y = ((10 - i - j) * a[1] + i * b[1] + j * c[1]) / 10;
        assert.notEqual(cover(tile, x, y), LC.SEA);
      }
    }
  });
