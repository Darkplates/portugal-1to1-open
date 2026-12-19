import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { createLandmarkBridgeService } from '../../client/engine/landmarks.js';
import { capRunwayShore } from '../../client/ground/madeira-landmarks.js';
import { buildRoads } from '../../client/ground/roads.js';
import { buildTerrain, prepareMadeiraGround, terrainSampler } from '../../client/ground/terrain.js';
import { sampleWaterfront } from '../../client/ground/waterfront-collision.js';
import { bridgeForLine } from '../../client/landmarks/bridge-decks.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { MONTE_STEPS_WAY, montePoint, monteStair, runway, RUNWAY_WAY, runwayCoordinates, runwayPoint } from
  '../../client/landmarks/ilhas/madeira-survey.js';
import { MONTE_STAIR_DEPTH, monteStairRows } from '../../client/landmarks/ilhas/monte-stair.js';
import { RF } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const fixtures = new URL('../../data/tiles-v10/1/0/', import.meta.url);
const pathFor = (x, y) => new URL(x + '/' + y + '.bin.gz', fixtures);
const load = path => decodeTile(gunzipSync(readFileSync(path)));

function meshDigest(meshes) {
  const hash = createHash('sha256');
  for (const mesh of meshes) {
    hash.update(mesh.key);
    for (const data of [mesh.positions, mesh.normals, mesh.uvs, mesh.indices,
      ...Object.values(mesh.attrs ?? {}).map(attr => attr.array)]) {
      if (data) hash.update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    }
  }
  return hash.digest('hex');
}

const runwayTiles = [[5, -33], [5, -32], [6, -32]].map(([x, y]) => pathFor(x, y));
test('Madeira hides only the runway bridge fallback and restores it when the owner leaves', {
  skip: !runwayTiles.every(existsSync) && 'Madeira airport v10 tiles are absent',
}, t => {
  const deck = bridgeForLine(1, RUNWAY_WAY);
  assert.equal(bridgeForLine(0, RUNWAY_WAY), undefined);
  assert.deepEqual(deck.bridge.ids, [RUNWAY_WAY]);
  const service = createLandmarkBridgeService();
  const fallbacks = [], otherBridges = new Set(), digests = [];
  for (const path of runwayTiles) {
    const tile = load(path);
    for (const line of tile.roads) if (line.id !== RUNWAY_WAY && line.flags & RF.BRIDGE) otherBridges.add(line.id);
    const meshes = buildRoads(tile);
    const ordinary = meshes.filter(mesh => !mesh.attrs?.[deck.bridge.attribute]);
    const masked = buildRoads(tile, { maskedLineIds: new Set([RUNWAY_WAY]) });
    const hash = meshDigest(ordinary);
    assert.equal(hash, meshDigest(masked));
    digests.push(hash.slice(0, 12));
    const children = meshes.map(mesh => {
      const child = { visible: true, geometry: { attributes: mesh.attrs ?? {} } };
      if (mesh.attrs?.[deck.bridge.attribute]) fallbacks.push(child);
      return child;
    });
    service.onTileAdded(tile.x + '/' + tile.y, { children }, tile);
    assert.ok(children.every(mesh => mesh.visible));
  }
  assert.ok(fallbacks.length > 0 && otherBridges.size > 0);
  service.onTileAdded('landmark', { children: [{ visible: true, userData: { landmark: deck.bridge.landmark } }] },
    { zone: 1, level: 0 });
  assert.deepEqual([...service.maskedLineIds(1)], [RUNWAY_WAY]);
  assert.ok(fallbacks.every(mesh => !mesh.visible));
  service.onTileRemoved('landmark');
  assert.ok(fallbacks.every(mesh => mesh.visible));
  t.diagnostic(`${fallbacks.length} fallback meshes, ${otherBridges.size} other bridge ways, per-tile ordinary hashes ${digests.join(', ')}`);
});

test('The runway column grid is exposed above the reconstructed beach and subgrade', {
  skip: !runwayTiles.every(existsSync) && 'Madeira airport v10 tiles are absent',
}, async t => {
  const tiles = runwayTiles.map(load);
  await Promise.all(tiles.map(prepareMadeiraGround));
  const renders = tiles.map(tile => buildTerrain(tile));
  let minimum = Infinity, removed = 0, count = 0;
  for (const station of [125, 220, 315, 410, 505, 600, 695, 790, 885]) {
    for (const across of [-36, 0, 32, 64, 96, 114]) {
      const [e, n] = runwayPoint(station, across);
      const [x, y] = tileOf(0, e, n);
      const i = tiles.findIndex(tile => tile.x === x && tile.y === y);
      if (i < 0) continue;
      const tile = tiles[i], sample = [e - tile.originX, n - tile.originY];
      const original = terrainSampler(tile)(...sample), height = renders[i].heightAt(...sample);
      minimum = Math.min(minimum, runway.altitude - 1.65 - height);
      if (original - height > 15) removed++;
      count++;
    }
  }
  assert.ok(count > 40);
  assert.ok(minimum > 15);
  assert.ok(removed > 35);
  t.diagnostic(`${removed}/${count} probes removed over 15 m of deck-shaped DEM; minimum headroom ${minimum.toFixed(2)} m`);
});

test('Airport subgrade survives coastal cliff composition with the sea-facing columns exposed', {
  skip: !runwayTiles.every(existsSync) && 'Madeira airport v10 tiles are absent',
}, async t => {
  let samples = 0, loweredFaces = 0, original = -Infinity, corrected = -Infinity;
  for (const tile of runwayTiles.map(load)) {
    await prepareMadeiraGround(tile);
    const surface = buildTerrain(tile), cliff = buildCliffPatch(surface.meshes[0], tile, 'high');
    for (const face of cliff?.faces ?? []) {
      const { positions } = face;
      const adjusted = capRunwayShore(tile, positions, surface.heightAt);
      for (let i = 0; i < positions.length; i += 3) {
        const [along, across] = runwayCoordinates(tile.originX + positions[i], tile.originY - positions[i + 2]);
        if (along < 30 || across < 54 || across > 160) assert.equal(adjusted[i + 1], positions[i + 1]);
        if (along < 100 || along > 920 || across < 90 || across > 140) continue;
        const before = positions[i + 1], after = adjusted[i + 1];
        original = Math.max(original, before);
        corrected = Math.max(corrected, after);
        if (before - after > 1) loweredFaces++;
        samples++;
      }
    }
  }
  if (!samples) return t.skip('No regional cliff profiles remain in the runway corridor');
  assert.ok(corrected < 10, `Highest coastal profile after composition: ${corrected} m`);
  t.diagnostic(`${samples} cliff vertices, ${loweredFaces} corrected by more than 1 m, maximum height ${original.toFixed(2)} → ${corrected.toFixed(2)} m`);
});

function surfaceHeight(mesh, x, z) {
  const { indices, positions: p } = mesh;
  let h = -Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const dx = x - p[a], dz = z - p[a + 2];
    const ux = p[b] - p[a], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vz = p[c + 2] - p[a + 2];
    const det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-10) continue;
    const u = (dx * vz - dz * vx) / det, v = (ux * dz - uz * dx) / det;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) {
      h = Math.max(h, p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]));
    }
  }
  return h;
}

const monteTile = pathFor(...tileOf(0, ...montePoint(-4, 43)));
test('Monte ground clears every tread underside across the surveyed width', {
  skip: !existsSync(monteTile) && 'Monte v10 tile is absent',
}, async t => {
  const tile = load(monteTile);
  await prepareMadeiraGround(tile);
  const { meshes: [mesh], waterfrontCollision } = buildTerrain(tile, { waterfrontCollision: true });
  const source = terrainSampler(tile), rows = monteStairRows(0).reverse();
  let count = 0, margin = Infinity, before = -Infinity;
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = rows[i - 1], [c, d] = rows[i];
    if (a[2] === c[2]) continue;
    for (const length of [.11, .5, .89]) for (const width of [.012, .12, .28, .5, .72, .88, .988]) {
      const x = a[0] * (1 - width) + b[0] * width;
      const end = c[0] * (1 - width) + d[0] * width;
      const [e, n] = montePoint(x * (1 - length) + end * length, a[2] * (1 - length) + c[2] * length);
      const tx = e - tile.originX, ty = n - tile.originY;
      const underside = monteStair.anchorM + a[1] - MONTE_STAIR_DEPTH;
      const rendered = surfaceHeight(mesh, tx, -ty);
      assert.ok(Number.isFinite(rendered), `Missing cut facet at tread ${i} / ${width}`);
      margin = Math.min(margin, underside - rendered);
      before = Math.max(before, source(tx, ty) - underside - MONTE_STAIR_DEPTH);
      count++;
    }
  }
  assert.ok(margin > .01, `Clearance: ${margin} m`);
  assert.ok(before > .20);
  const [e, n] = montePoint(-4, 43);
  assert.equal(sampleWaterfront(waterfrontCollision, e - tile.originX, n - tile.originY), undefined);
  assert.ok(tile.roads.some(line => line.id === MONTE_STEPS_WAY));
  assert.equal(meshDigest(buildRoads(tile)), meshDigest(buildRoads(tile, { maskedLineIds: new Set([MONTE_STEPS_WAY]) })));
  const local = montePoint(5, 47);
  const x = local[0] - tile.originX, y = local[1] - tile.originY;
  assert.ok(Math.abs(surfaceHeight(mesh, x, -y) - source(x, y)) < .001);
  t.diagnostic(`${count} probes, original peak obstruction ${before.toFixed(3)} m, underside clearance ≥ ${margin.toFixed(3)} m`);
});
