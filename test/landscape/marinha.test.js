import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAreas } from '../../client/ground/areas.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { BEACH_HEIGHT, MARINHA_FACE_GRADE, buildBeachPatch, marinhaSurface } from '../../client/landscape/marinha.js';
import { MARINHA_STACKS } from '../../client/landscape/marinha-survey.js';
import { readGroundTile } from '../../client/landscape/tor-audit.mjs';
import { tileOf } from '../../shared/geo.js';
import { layouts } from '../../client/landmarks/sul/wave8-survey.js';

const COAST = [[-50, -560], [-49, -560], [-49, -559], [-48, -559]];

function coast(t, edition) {
  try {
    return COAST.map(([x, y]) => readGroundTile(edition, x, y));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    t.skip(`The Marinha v${edition} control tiles are unavailable`);
    return [];
  }
}

function triangles(positions, indices, visitor) {
  const count = indices?.length ?? positions.length / 3;
  for (let i = 0; i < count; i += 3) {
    const a = 3 * (indices?.[i] ?? i), b = 3 * (indices?.[i + 1] ?? i + 1), c = 3 * (indices?.[i + 2] ?? i + 2);
    visitor(a, b, c);
  }
}

function measureFaces(positions, indices, tile, surface) {
  let count = 0;
  triangles(positions, indices, (a, b, c) => {
    const ax = positions[b] - positions[a], ay = positions[b + 1] - positions[a + 1], az = positions[b + 2] - positions[a + 2];
    const bx = positions[c] - positions[a], by = positions[c + 1] - positions[a + 1], bz = positions[c + 2] - positions[a + 2];
    const run = Math.abs(ax * bz - az * bx);
    if (run <= 0.00001 || Math.hypot(ay * bz - az * by, ax * by - ay * bx) / run <= MARINHA_FACE_GRADE + 0.0001) return;
    const peak = Math.max(positions[a + 1], positions[b + 1], positions[c + 1]);
    const e = tile.originX + (positions[a] + positions[b] + positions[c]) / 3;
    const n = tile.originY - (positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3;
    if (peak > BEACH_HEIGHT && surface.rockAt(e, n)) count++;
  });
  return count;
}

test('Marinha v8 submits all steep surveyed coast faces with calcarenite UVs and vertex colours', t => {
  const tiles = coast(t, 8);
  if (!tiles.length) return;
  let native = 0, textured = 0, total = 0, added = 0, maxAdded = 0, draws = 0;
  for (const tile of tiles) {
    const surface = marinhaSurface(tile);
    const [mesh] = buildTerrain(tile).meshes;
    const { face, ground } = buildCliffPatch(mesh, tile);
    native += measureFaces(mesh.positions, mesh.indices, tile, surface);
    textured += measureFaces(face.positions, null, tile, surface);
    assert.equal(measureFaces(ground.positions, ground.indices, tile, surface), 0);
    assert.ok(face.positions.every(Number.isFinite));
    assert.ok(face.uv.every(Number.isFinite));
    assert.equal(face.uv.length, face.positions.length * 2 / 3);
    assert.equal(face.colors.length, face.positions.length);
    assert.ok(face.colors.every(v => v > 0 && v <= 1.1));
    const count = face.positions.length / 9;
    const delta = count + (ground.indices.length - mesh.indices.length) / 3;
    maxAdded = Math.max(delta, maxAdded);
    total += count;
    added += delta;
    draws += Number(count > 0);
  }
  assert.ok(native > 1000 && textured > 1000);
  assert.ok(maxAdded < 3200);
  t.diagnostic(`${native} steep native terrain triangles; ${textured} textured steep triangles, ${total} cliff-batch triangles, ${draws} draws; +${added} net triangles (max +${maxAdded}/tile)`);
});

test('Marinha v5–v8 level the mapped sand without adding triangles or changing its footprint', t => {
  for (const edition of [5, 6, 7, 8]) {
    const tiles = coast(t, edition);
    if (!tiles.length) return;
    let before = 0, affected = 0, maxGrade = 0;
    for (const tile of tiles) {
      const mesh = buildAreas(tile).find(mesh => mesh.key === 'gnd.sand');
      const surface = marinhaSurface(tile);
      const replacement = buildBeachPatch(mesh, tile, surface);
      assert.equal(replacement.length, mesh.positions.length);
      for (let i = 0; i < replacement.length; i += 3) {
        assert.equal(replacement[i], mesh.positions[i]);
        assert.equal(replacement[i + 2], mesh.positions[i + 2]);
      }
      triangles(replacement, mesh.indices, (a, b, c) => {
        if (![a, b, c].every(i => surface.beachAt(tile.originX + replacement[i], tile.originY - replacement[i + 2], 0.06))) return;
        const [h0, h1, h2] = [a, b, c].map(i => replacement[i + 1]);
        assert.ok(Math.max(h0, h1, h2) < 0.63 && Math.min(h0, h1, h2) > 0.61);
        for (const [i, j] of [[a, b], [a, c], [b, c]]) {
          const run = Math.hypot(replacement[i] - replacement[j], replacement[i + 2] - replacement[j + 2]);
          if (run > 0.05) maxGrade = Math.max(maxGrade, Math.abs(replacement[i + 1] - replacement[j + 1]) / run);
        }
        before = Math.max(before, mesh.positions[a + 1], mesh.positions[b + 1], mesh.positions[c + 1]);
        affected++;
      });
    }
    assert.ok(affected > 2000, String(affected));
    assert.ok(maxGrade < 0.08 && before > 12);
    t.diagnostic(`v${edition}: ${affected} sand triangles, ${before.toFixed(2)} m before, ${BEACH_HEIGHT.toFixed(2)} m after, maximum ${(maxGrade * 100).toFixed(2)}% grade`);
  }
});

test('the Marinha sand cut meets across the tile edge and retains the mapped detached formations', t => {
  const tiles = coast(t, 8);
  if (!tiles.length) return;
  const south = tiles[1], north = tiles[2];
  const patches = [south, north].map(tile => buildCliffPatch(buildTerrain(tile).meshes[0], tile));
  const nearBeach = marinhaSurface(south);
  let matches = 0;
  for (let i = 0; i < 129; i++) {
    if (!nearBeach.beachAt(south.originX + i * 4, north.originY, 1)) continue;
    const low = patches[0].ground.positions[(128 * 129 + i) * 3 + 1], high = patches[1].ground.positions[i * 3 + 1];
    assert.ok(Math.abs(low - high) < 0.02);
    assert.ok(high < BEACH_HEIGHT - 0.05);
    matches++;
  }
  assert.ok(matches >= 5);
  const existing = Object.values(layouts['praia-da-marinha'].parts).map(part => part.osm[1]);
  assert.equal(Object.keys(layouts['praia-da-marinha'].parts).filter(id => id.endsWith('Arch')).length, 3);
  for (const [id, height, ring] of MARINHA_STACKS) {
    assert.ok(!existing.includes(id));
    const tile = readGroundTile(8, ...tileOf(0, ...ring[0]));
    const { face } = buildCliffPatch(buildTerrain(tile).meshes[0], tile);
    const e = ring.map(point => point[0]), n = ring.map(point => point[1]);
    const stack = [];
    for (let i = face.cutTriangles * 9; i < face.positions.length; i += 3) {
      const x = tile.originX + face.positions[i], y = tile.originY - face.positions[i + 2];
      if (x >= Math.min(...e) - 0.1 && x <= Math.max(...e) + 0.7 &&
          y >= Math.min(...n) - 0.1 && y <= Math.max(...n) + 0.1) stack.push(face.positions[i + 1]);
    }
    assert.ok(stack.length / 3 >= ring.length * 2);
    assert.ok(Math.min(...stack) < -1);
    assert.ok(Math.max(...stack) >= height - 0.01);
  }
});
