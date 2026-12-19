import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { LC, TILE_SIZE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { marineBuildingSupports } from '../../client/buildings/marine-support.js';
import { coastForTile } from '../../client/ground/coast-source.js';
import { COAST_LAND } from '../../client/ground/coastline.js';
import { MARINA_QUAY_MIN_Z } from '../../client/ground/marina-quays.js';
import { renderLandcover } from '../../client/ground/offshore.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { build as buildLife } from '../../client/life/build.js';
import { MARINA_BOAT_STRIDE } from '../../client/life/marina-geometry.js';
import { build as buildOcean, prepare } from '../../client/ocean/build.js';
import { visualTide } from '../../client/ocean/waves.js';

const root = new URL('../../data/tiles-v10/', import.meta.url);
const children = ['0/0/-219/-211', '0/0/-218/-210', '0/0/-219/-210', '0/0/-218/-211'];
const parent = '0/1/-55/-53';
const file = key => new URL(key + '.bin.gz', root);
const skip = ![...children, parent].every(key => existsSync(file(key))) && 'v10 Cascais fixtures are absent';
const readTile = key => decodeTile(gunzipSync(readFileSync(file(key))));
const tide = visualTide(new Date('2026-06-21T14:00:00Z'));
const footprints = new Set([155209378, 556173648, 556173671, 556173672, 556173675]);

function inside(ring, x, y) {
  let land = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if ((ring[i + 1] > y) !== (ring[j + 1] > y) &&
        x < ring[i] + (ring[j] - ring[i]) * (y - ring[i + 1]) / (ring[j + 1] - ring[i + 1])) land = !land;
  }
  return land;
}

function containsTop({ positions, indices }, x, y) {
  function side(a, b) {
    return (positions[b] - positions[a]) * (y + positions[a + 2]) -
      (-positions[b + 2] + positions[a + 2]) * (x - positions[a]);
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    if (side(a, b) >= -1e-5 && side(b, c) >= -1e-5 && side(c, a) >= -1e-5) return true;
  }
  return false;
}

function sampleWet(field, size, x, y) {
  const { n, cells } = field;
  return cells[4 * (Math.floor(y * n / size) * n + Math.floor(x * n / size))] > 127;
}

test('Cascais L0 and L1 use the same source coast and recover physically dry mole and apron grades', { skip }, async t => {
  const coarse = readTile(parent);
  await prepare(coarse);
  const coarseTop = buildTerrain(coarse, { quality: 'high' }).meshes.find(mesh => mesh.key === 'gnd.sett');
  const coarseCover = renderLandcover(coarse);
  assert.ok(coarseTop && coarseCover !== coarse.landcover);
  const fine = new Map();
  for (const key of children) {
    const tile = readTile(key);
    await prepare(tile);
    const sourceCover = new Uint8Array(tile.landcover.cls);
    const { meshes, heightAt } = buildTerrain(tile, { quality: 'high' });
    const top = meshes.find(mesh => mesh.key === 'gnd.sett');
    fine.set(key, { tile, sourceCover, meshes, heightAt, top, field: buildOcean(tile).data });
  }
  const recovered = [];
  for (const [key, { tile, sourceCover, meshes, heightAt, top, field }] of fine) {
    assert.ok(top && meshes.some(mesh => mesh.key === 'gnd.bank'));
    if (key !== '0/0/-219/-210') assert.ok(meshes.filter(mesh => mesh.key === 'gnd.platform').length >= 2);
    const coast = coastForTile(tile, { raw: true }).index;
    const cover = renderLandcover(tile);
    const sample = terrainSampler(tile);
    const step = tile.size / cover.n;
    let restored = 0;
    for (let i = 0; i < cover.cls.length; i++) {
      if (cover.cls[i] !== LC.PLAZA || cover.cls[i] === sourceCover[i]) continue;
      const x = (i % cover.n + .5) * step, y = (Math.floor(i / cover.n) + .5) * step;
      assert.equal(coast.side(tile.originX + x, tile.originY + y), COAST_LAND);
      assert.equal(sampleWet(field, tile.size, x, y), false);
      assert.ok(heightAt(x, y) - tide >= 1.5);
      restored++;
    }
    recovered.push(restored);
    const w304 = marineBuildingSupports(tile);
    for (const b of tile.buildings.filter(b => footprints.has(b.id))) {
      const ex = tile.originX - coarse.originX, no = tile.originY - coarse.originY;
      const bounds = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < b.ring.length; i += 2) {
        bounds[0] = Math.min(bounds[0], b.ring[i]); bounds[1] = Math.min(bounds[1], b.ring[i + 1]);
        bounds[2] = Math.max(bounds[2], b.ring[i]); bounds[3] = Math.max(bounds[3], b.ring[i + 1]);
      }
      let total = 0, wet = 0, raised = 0;
      for (let y = Math.floor(bounds[1]) + .5; y < bounds[3]; y++) {
        for (let x = Math.floor(bounds[0]) + .5; x < bounds[2]; x++) {
          if (!inside(b.ring, x, y) || b.holes?.some(ring => inside(ring, x, y))) continue;
          const tx = tile.x + Math.floor(x / tile.size), ty = tile.y + Math.floor(y / tile.size);
          const surface = fine.get(`0/0/${tx}/${ty}`);
          const sx = x + (tile.x - tx) * tile.size, sy = y + (tile.y - ty) * tile.size;
          assert.ok(containsTop(surface.top, sx, sy) && containsTop(coarseTop, x + ex, y + no),
            `${b.id} at ${tx}/${ty} ${sx},${sy}`);
          const h = surface.heightAt(sx, sy);
          assert.ok(h - tide >= 1.5);
          const grade = surface.tile === tile ? sample : terrainSampler(surface.tile);
          if (grade(sx, sy) < MARINA_QUAY_MIN_Z) raised++;
          if (sampleWet(surface.field, tile.size, sx, sy)) wet++;
          total++;
        }
      }
      assert.ok(total > 100 && wet <= 2);
      // W304's foundation and roof geometry still use their original seats.
      if (b.id === 155209378 || b.id === 556173648) {
        assert.equal(w304?.get(b)?.kind, 'mole');
        assert.ok(w304.get(b).z <= MARINA_QUAY_MIN_Z && MARINA_QUAY_MIN_Z < b.groundZ + b.height);
      }
      t.diagnostic(`Way ${b.id}: ${total} paved probes, ${raised} raised, ${wet} mixed-cell mask probes`);
    }
    assert.deepEqual(new Uint8Array(tile.landcover.cls), sourceCover);
  }
  assert.ok(recovered.reduce((sum, count) => sum + count, 0) > 2500);
  const coarseDry = coarseCover.cls.reduce((sum, cls, i) => sum +
    Number(cls === LC.PLAZA && coarse.landcover.cls[i] !== cls), 0);
  t.diagnostic(`New whole dry cells: Cascais L0 ${recovered.join(', ')}; L1 ${coarseDry}`);
});

test('every W303 Cascais hull stays over water in the recovered atlas and above no paving', { skip }, async t => {
  let hulls = 0, probes = 0;
  for (const key of children) {
    const tile = readTile(key);
    await prepare(tile);
    const field = buildOcean(tile).data;
    const deck = buildTerrain(tile).meshes.find(mesh => mesh.key === 'gnd.sett');
    const boats = buildLife(tile).data?.marinaBoats ?? [];
    for (let i = 0; i < boats.length; i += MARINA_BOAT_STRIDE) {
      const [x, y, , yaw, length, beam] = boats.subarray(i, i + MARINA_BOAT_STRIDE);
      const east = -Math.sin(yaw), north = Math.cos(yaw);
      for (const along of [-.5, 0, .5]) for (const across of [-.5, 0, .5]) {
        const e = x + east * along * length - north * across * beam;
        const n = y + north * along * length + east * across * beam;
        assert.ok(sampleWet(field, TILE_SIZE[0], e, n));
        assert.equal(containsTop(deck, e, n), false);
        probes++;
      }
      hulls++;
    }
  }
  assert.ok(hulls >= 369);
  t.diagnostic(`${hulls} moored hulls, ${probes} centre, corner and edge probes`);
});
