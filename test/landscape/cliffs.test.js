import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { BENAGIL_EYE } from '../../client/landmarks/sul/benagil-site.js';
import { CLIFF_SITES } from '../../client/landscape/cliff-survey.js';
import { buildCliffPatch, cliffProfileAt } from '../../client/landscape/cliffs.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const local = new URL('../../data/', import.meta.url);
const coastTiles = [
  [-94, -562], [-94, -561], [-93, -561], [-93, -560], [-93, -559], [-51, -560],
  [-50, -560], [-49, -560], [-49, -559], [-47, -559],
];
const surveyed = [
  ['piedade', -47859.24, -287091.27],
  ['piedade', -47816.97, -287137.99],
  ['camilo', -47512.97, -286435.79],
  ['camilo', -47533.42, -286401.52],
  ['benagil', -25936.08, -286485.50],
  ['benagil', -25781.10, -286484.44],
  ['marinha', -25134.48, -286340.40],
  ['marinha', -25123.99, -286311.15],
  ['albandeira', -23877.71, -286107.94],
  ['albandeira', -23860.58, -286088.99],
];

function readTile(edition, x, y) {
  const file = new URL(`tiles-v${edition}/0/0/${x}/${y}.bin.gz`, local);
  return decodeTile(gunzipSync(readFileSync(file)));
}

function readCoast(t, edition) {
  try {
    return new Map(coastTiles.map(([x, y]) => {
      const tile = readTile(edition, x, y);
      const [mesh] = buildTerrain(tile).meshes;
      return [x + '/' + y, { tile, mesh, patch: buildCliffPatch(mesh, tile), sample: terrainSampler(tile) }];
    }));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    t.skip(`Algarve control tiles from edition ${edition} are unavailable`);
    return undefined;
  }
}

function geometrySlopes(positions, indices, visitor) {
  const limit = indices?.length ?? positions.length / 3;
  for (let i = 0; i < limit; i += 3) {
    const a = 3 * (indices?.[i] ?? i), b = 3 * (indices?.[i + 1] ?? i + 1),
      c = 3 * (indices?.[i + 2] ?? i + 2);
    const ax = positions[b] - positions[a], ay = positions[b + 1] - positions[a + 1],
      az = positions[b + 2] - positions[a + 2];
    const bx = positions[c] - positions[a], by = positions[c + 1] - positions[a + 1],
      bz = positions[c + 2] - positions[a + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const area = 0.5 * Math.hypot(nx, ny, nz);
    if (area < 0.00001) continue;
    const slope = Math.atan2(Math.hypot(nx, nz), Math.abs(ny)) * 180 / Math.PI;
    visitor((positions[a] + positions[b] + positions[c]) / 3,
      (positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3, slope, area);
  }
}

test('surveyed v7 faces are steep and remain in the L0 terrain triangle budget', t => {
  const coast = readCoast(t, 7);
  if (!coast) return;
  const stats = () => new Map(CLIFF_SITES.map(row => [row.id, { total: 0, steep: 0, triangles: 0 }]));
  const before = stats(), after = stats();
  let maxAdded = 0;
  for (const { tile, mesh, patch } of coast.values()) {
    assert.ok(patch);
    const { face, ground } = patch;
    assert.ok(ground.positions.every(Number.isFinite));
    assert.ok(face.positions.every(Number.isFinite));
    assert.ok(ground.indices.every(index => index < ground.positions.length / 3));
    assert.equal(face.colors.length, face.positions.length);
    assert.equal(face.uv.length, face.positions.length / 3 * 2);
    const extra = (ground.indices.length - mesh.indices.length) / 3 + face.positions.length / 9;
    maxAdded = Math.max(maxAdded, extra);
    const n = tile.terrain.n;
    const surface = mesh.indices.subarray(0, 6 * (n - 1) ** 2);
    const verticalCuts = face.positions.subarray(0, face.cutTriangles * 9);
    for (const [source, positions, indices] of [[before, mesh.positions, surface], [after, verticalCuts, null]]) {
      geometrySlopes(positions, indices, (x, z, slope, area) => {
        const profile = cliffProfileAt(tile.originX + x, tile.originY - z);
        if (!profile || !source.has(profile.id) ||
            source === before && (Math.abs(profile.distance) > 8 || profile.weight < 0.6)) return;
        const row = source.get(profile.id);
        row.total += area;
        row.steep += slope > 70 ? area : 0;
        row.triangles++;
      });
    }
  }
  assert.ok(maxAdded < 3200, `${maxAdded} additional triangles in one tile`);
  for (const [site, { total, steep, triangles }] of after) {
    const baseline = before.get(site);
    assert.ok(triangles > 80, site + ' has too little cliff coverage');
    assert.ok(steep / total >= 0.8, site + ' steep face area');
    const old = 100 * baseline.steep / baseline.total, next = 100 * steep / total;
    t.diagnostic(`${site}: ${old.toFixed(1)}% → ${next.toFixed(1)}% steep area; ${triangles} face triangles`);
  }
  t.diagnostic(`At most ${maxAdded} additional terrain and cliff triangles in any L0 tile`);
});

test('v7 crests match nearby plateau controls and meet submerged toes', t => {
  const coast = readCoast(t, 7);
  if (!coast) return;
  let maximum = 0;
  for (const [id, e, n] of surveyed) {
    const profile = cliffProfileAt(e, n);
    assert.equal(profile.id, id);
    const support = [5, 7, 9, 11].map(distance => {
      const x = e + profile.nx * distance, y = n - profile.nz * distance;
      const entry = coast.get(tileOf(0, x, y).join('/'));
      return entry.sample(x - entry.tile.originX, y - entry.tile.originY);
    });
    const plateau = support.reduce((sum, h) => sum + h, 0) / support.length;
    assert.ok(Math.max(...support) - Math.min(...support) <= 2, id + ' is a stable plateau control');
    const { tile, patch } = coast.get(tileOf(0, e, n).join('/'));
    const p = patch.face.positions;
    const columns = new Map();
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      const distance = Math.hypot(tile.originX + x - e, tile.originY - z - n);
      if (distance > 4) continue;
      const key = x + '/' + z;
      const column = columns.get(key) ?? { top: -Infinity, foot: Infinity, distance };
      column.top = Math.max(column.top, y);
      column.foot = Math.min(column.foot, y);
      columns.set(key, column);
    }
    const column = [...columns.values()].filter(point => point.foot < -0.5 &&
      point.top - point.foot > 8).sort((a, b) => a.distance - b.distance)[0];
    assert.ok(column, id + ' has a continuous visible face to the sea');
    const error = Math.abs(column.top - plateau);
    assert.ok(error < 2, `${id} crest ${column.top.toFixed(2)} versus plateau ${plateau.toFixed(2)}`);
    maximum = Math.max(maximum, error);
  }
  t.diagnostic(`Maximum crest deviation at ${surveyed.length} v7 controls: ${maximum.toFixed(2)} m`);
});

test('v7 render geometry crosses the negative grid seam and leaves the Benagil skylight clear', t => {
  const coast = readCoast(t, 7);
  if (!coast) return;
  const a = coast.get('-94/-561'), b = coast.get('-93/-561');
  const edge = (entry, x) => {
    const { indices, positions } = entry.patch.ground;
    // At a split, the upper and lower break vertices are both on the tile
    // edge. Skirt triangles have their own duplicate vertices and diagonals.
    const heights = new Map();
    for (let i = 0; i < indices.length; i += 3) {
      const triangle = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
      if (triangle.every(index => positions[index] === x)) continue;
      for (const index of triangle) {
        if (positions[index] !== x) continue;
        const z = positions[index + 2], y = positions[index + 1];
        if (!heights.has(z)) heights.set(z, new Set());
        heights.get(z).add(y);
      }
    }
    // Steep ground triangles enter the rock batch and still meet this seam.
    for (const face of entry.patch.faces) {
      for (let i = face.cutTriangles * 9; i < face.positions.length; i += 9) {
        const triangle = [i, i + 3, i + 6];
        if (triangle.every(index => face.positions[index] === x)) continue;
        for (const index of triangle) {
          if (face.positions[index] !== x) continue;
          const z = face.positions[index + 2], y = face.positions[index + 1];
          if (!heights.has(z)) heights.set(z, new Set());
          heights.get(z).add(y);
        }
      }
    }
    return heights;
  };
  const left = edge(a, 512), right = edge(b, 0);
  assert.ok(left.size > 129, 'The coast cuts cross this seam');
  assert.equal(left.size, right.size);
  for (const [z, heights] of left) {
    const partner = right.get(z);
    assert.ok(partner && heights.size === partner.size, String(z));
    assert.ok([...heights].every(h => [...partner].some(y => Math.abs(h - y) < 0.02)), String(z));
  }
  const cave = coast.get(tileOf(0, ...BENAGIL_EYE).join('/'));
  const { tile, sample, patch } = cave;
  const [x, y] = BENAGIL_EYE.map((value, i) => value - [tile.originX, tile.originY][i]);
  const step = tile.size / (tile.terrain.n - 1);
  assert.ok(sample(x, y) > 10);
  const j = Math.floor(y / step), i = Math.floor(x / step), n = tile.terrain.n;
  for (const offset of [0, 1, n, n + 1]) {
    assert.ok(patch.ground.positions[(j * n + i + offset) * 3 + 1] < -1);
  }
  // The cut leaves the v7 plateau far inland at its original elevation.
  const k = (j + 25) * n + i;
  assert.equal(patch.ground.positions[k * 3 + 1], tile.terrain.heights[k]);
});

test('the mainland cliff patch accepts both old tile editions and skips remote tiles', t => {
  for (const edition of [5, 6]) {
    let tile;
    try { tile = readTile(edition, -94, -561); } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return t.skip(`Piedade tile from edition ${edition} is unavailable`);
    }
    const [mesh] = buildTerrain(tile).meshes;
    const patch = buildCliffPatch(mesh, tile);
    assert.ok(patch.face.positions.length > 2000, String(edition));
    const low = buildCliffPatch(mesh, tile, 'low');
    assert.ok(low.face.positions.length <= patch.face.positions.length);
    assert.deepEqual(low.ground, patch.ground);
    assert.deepEqual(buildCliffPatch(mesh, tile), patch);
    assert.equal(buildCliffPatch(mesh, { ...tile, zone: 1 }), undefined);
    assert.equal(buildCliffPatch(mesh, { ...tile, level: 1 }), undefined);
    assert.equal(cliffProfileAt(...project(0, -9.1432, 38.7107)), undefined);
  }
  const tile = readTile(7, -49, -560);
  const [tileMesh] = buildTerrain(tile).meshes;
  assert.ok(buildCliffPatch(tileMesh, tile, 'low').face.cutTriangles <
    buildCliffPatch(tileMesh, tile, 'high').face.cutTriangles);
});
