import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildTerrain } from '../../client/ground/terrain.js';
import { buildCliffPatch, cliffProfileAt, hasCliffSurvey } from '../../client/landscape/cliffs.js';
import { CLIFF_ROCK } from '../../client/landscape/cliff-lithology.js';
import { cliffDepth } from '../../client/landscape/cliff-relief.js';
import { MARINHA_STACKS } from '../../client/landscape/marinha-survey.js';
import { loftSeaStack, triangleNormal, unitNormal } from '../../client/landscape/rock-geometry.js';
import { SEA, build as buildOcean, lowerSeaFloor } from '../../client/ocean/build.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const controls = [
  ['Piedade', 37.0808, -8.6687],
  ['Marinha', 37.0893, -8.4135],
  ['Benagil', 37.0872, -8.4237],
  ['Carvoeiro', 37.0955, -8.4714],
  ['Peniche', 39.3610, -9.4050],
  ['Espichel', 38.4170, -9.2150],
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * 180 / Math.PI;
const keyOf = point => point.join('/');

function readControl(lat, lon) {
  const zone = zoneForLonLat(lon, lat);
  const [x0, y0] = tileOf(0, ...project(zone, lon, lat));
  const tiles = [];
  for (let y = y0 - 1; y <= y0 + 1; y++) for (let x = x0 - 1; x <= x0 + 1; x++) {
    try {
      const file = new URL(`../../data/tiles-v8/${zone}/0/${x}/${y}.bin.gz`, import.meta.url);
      const tile = decodeTile(gunzipSync(readFileSync(file)));
      if (hasCliffSurvey(tile)) tiles.push(tile);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return tiles;
}

function interiorBoundaries(patch, source, size) {
  const { ground, faces } = patch;
  const edges = new Map(), groundVertices = new Set(), newVertices = new Set();
  for (let i = 0; i < ground.positions.length; i += 3) {
    const key = keyOf(ground.positions.subarray(i, i + 3));
    groundVertices.add(key);
    if (i >= source.positions.length) newVertices.add(key);
  }
  function addTriangle(positions, a, b, c, strip = false) {
    const points = [a, b, c].map(i => positions.subarray(i, i + 3));
    const keys = points.map(keyOf);
    if (new Set(keys).size !== 3) return;
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3, p = points[i], q = points[j];
      // Skirts and open tile edges meet separately across tile boundaries.
      if (p[0] === q[0] && (p[0] === 0 || p[0] === size) ||
          p[2] === q[2] && (p[2] === 0 || p[2] === -size)) continue;
      const key = [keys[i], keys[j]].sort().join(':');
      const edge = edges.get(key);
      if (edge) edge.count++;
      else edges.set(key, { count: 1, p, q, split: strip || newVertices.has(keys[i]) || newVertices.has(keys[j]) });
    }
  }
  for (let i = 0; i < ground.indices.length; i += 3) {
    addTriangle(ground.positions, 3 * ground.indices[i], 3 * ground.indices[i + 1], 3 * ground.indices[i + 2]);
  }
  for (const { positions, cutTriangles } of faces) for (let i = 0; i < positions.length; i += 9) {
    // Include the strips and triangles moved to the rock material. The
    // separate stacks and landmark openings do not bound the ground cut.
    const strip = i < cutTriangles * 9;
    if (strip || [i, i + 3, i + 6].every(j => groundVertices.has(keyOf(positions.subarray(j, j + 3))))) {
      addTriangle(positions, i, i + 3, i + 6, strip);
    }
  }
  return [...edges.values()].filter(edge => edge.count === 1 && edge.split);
}

test('coastal cliff strips weld to the cut ground across the four controls', async t => {
  for (const [name, lat, lon] of controls.slice(1, 5)) await t.test(name, site => {
    const tiles = readControl(lat, lon);
    if (!tiles.length) return site.skip('The v8 survey control tiles are unavailable');
    const boundaries = new Map();
    let segments = 0, unmatched = 0, matched = 0;
    for (const tile of tiles) {
      const [source] = buildTerrain(tile).meshes;
      const { data } = buildOcean(tile);
      if (data?.marine || data?.kind === SEA || data?.shore) source.positions = lowerSeaFloor(source.positions, data, tile.size);
      const patch = buildCliffPatch(source, tile);
      segments += patch.faces.reduce((sum, face) => sum + face.cutTriangles, 0);
      boundaries.set(`${tile.x}/${tile.y}`, interiorBoundaries(patch, source, tile.size));
    }
    // Displaced relief can cross a tile perimeter before turning back.
    const margin = 3;
    for (const { x, y, size } of tiles) {
      const ends = [
        [x - 1, y, 0, 0, size], [x + 1, y, 0, size, -size],
        [x, y - 1, 2, 0, -size], [x, y + 1, 2, -size, size],
      ];
      for (const { p, q } of boundaries.get(`${x}/${y}`)) {
        let closed = false, windowEdge = false;
        for (const [nx, ny, axis, limit, offset] of ends) {
          if (Math.max(Math.abs(p[axis] - limit), Math.abs(q[axis] - limit)) > margin) continue;
          const neighbours = boundaries.get(`${nx}/${ny}`);
          if (!neighbours) {
            windowEdge = true;
            continue;
          }
          const same = (a, b) => Math.hypot(...a.map((value, j) => value - b[j] + (j === axis ? offset : 0))) < 0.02;
          if (neighbours.some(({ p: a, q: b }) => same(p, b) && same(q, a))) {
            closed = true;
            break;
          }
        }
        if (closed) matched++;
        else if (!windowEdge) unmatched++;
      }
    }
    site.diagnostic(`${segments} cut triangles; ${matched / 2} shared relief edges; ${unmatched} unmatched interior edges`);
    assert.ok(segments > 100);
    assert.ok(matched > 0);
    assert.equal(unmatched, 0);
  });
});

function profileEdges(face, tile) {
  const vertices = new Map(), edges = new Map();
  let maxAngle = 0;
  for (let i = 0; i < face.cutTriangles * 9; i += 9) {
    const points = [i, i + 3, i + 6].map(j => Array.from(face.positions.subarray(j, j + 3)));
    const normals = [i, i + 3, i + 6].map(j => Array.from(face.normals.subarray(j, j + 3)));
    const keys = points.map(keyOf);
    for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3, normal = normals[j];
      assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-6);
      if (vertices.has(keys[j])) assert.deepEqual(normal, vertices.get(keys[j]));
      vertices.set(keys[j], normal);
      maxAngle = Math.max(maxAngle, angle(normal, normals[k]));
      const edgeKey = [keys[j], keys[k]].sort().join(':');
      if (edges.has(edgeKey)) edges.get(edgeKey).count++;
      else edges.set(edgeKey, { count: 1, a: points[j], b: points[k] });
    }
  }
  const crest = point => {
    if (point[1] < 6) return false;
    const profile = cliffProfileAt(tile.originX + point[0], tile.originY - point[2], tile.zone);
    return profile && Math.abs(profile.distance) < 2 && Math.abs(profile.crest - point[1]) < 0.65;
  };
  const crestEdges = [...edges.values()].filter(({ count, a, b }) => {
    const horizontal = Math.hypot(a[0] - b[0], a[2] - b[2]);
    // Exclude the open sides of a cliff strip, including tiers joined to
    // a steep step in the survey where one side points to another crest.
    return count === 1 && horizontal > 0.10 && Math.abs(a[1] - b[1]) <= horizontal && crest(a) && crest(b);
  });
  return { maxAngle, crestEdges };
}

function longestStraightRun(edges) {
  const neighbours = new Map();
  for (const { a, b } of edges) for (const [from, to] of [[a, b], [b, a]]) {
    const key = keyOf(from);
    if (!neighbours.has(key)) neighbours.set(key, []);
    neighbours.get(key).push(to);
  }
  const direction = (from, to) => unitNormal(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  let maximum = 0;
  for (const { a, b } of edges) for (const [start, next] of [[a, b], [b, a]]) {
    const axis = direction(start, next);
    let previous = start, end = next;
    const seen = new Set([keyOf(start)]);
    while (!seen.has(keyOf(end))) {
      seen.add(keyOf(end));
      const candidates = neighbours.get(keyOf(end));
      if (candidates.length !== 2) break;
      const candidate = candidates.find(point => keyOf(point) !== keyOf(previous));
      if (!candidate || angle(axis, direction(end, candidate)) > 2.5) break;
      previous = end;
      end = candidate;
    }
    maximum = Math.max(maximum, Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]));
  }
  return maximum;
}

test('surveyed cliffs use shared unit normals and short, irregular crest segments', async t => {
  for (const [name, lat, lon] of controls) await t.test(name, site => {
    const tiles = readControl(lat, lon);
    if (!tiles.length) return site.skip('The v8 survey control tiles are unavailable');
    let maxNormalAngle = 0, maxRun = 0, segments = 0;
    for (const tile of tiles) {
      const [source] = buildTerrain(tile).meshes;
      const patch = buildCliffPatch(source, tile);
      for (const face of patch.faces) {
        assert.equal(face.normals.length, face.positions.length);
        const { maxAngle, crestEdges } = profileEdges(face, tile);
        maxNormalAngle = Math.max(maxNormalAngle, maxAngle);
        maxRun = Math.max(maxRun, longestStraightRun(crestEdges));
        segments += crestEdges.length;
      }
    }
    site.diagnostic(`${maxNormalAngle.toFixed(2)}° maximum normal angle; ${maxRun.toFixed(2)} m longest straight crest run over ${segments} edges`);
    assert.ok(segments > 25);
    assert.ok(maxNormalAngle < 105);
    assert.ok(maxRun < 15);
  });
});

test('the sculpted Piedade cut matches across a negative tile seam at different quality settings', t => {
  const tiles = readControl(37.0808, -8.6687);
  const seamTiles = [-94, -93].map(x => tiles.find(tile => tile.x === x && tile.y === -561));
  if (seamTiles.some(tile => !tile)) return t.skip('The v8 Piedade seam tiles are unavailable');
  const seam = -93 * 512;
  const samples = seamTiles.map((tile, i) => {
    const [source] = buildTerrain(tile).meshes;
    const patch = buildCliffPatch(source, tile, i === 0 ? 'low' : 'ultra');
    const unique = new Map();
    for (const { positions, normals, cutTriangles } of patch.faces) for (let j = 0; j < cutTriangles * 9; j += 3) {
      const e = tile.originX + positions[j], y = positions[j + 1], n = tile.originY - positions[j + 2];
      if (Math.abs(e - seam) < 3) unique.set(keyOf([e, y, n]), { e, y, n, normal: normals.subarray(j, j + 3) });
    }
    return [...unique.values()];
  });
  const shared = samples[0].filter(a => samples[1].some(b =>
    Math.hypot(a.e - b.e, a.y - b.y, a.n - b.n) < 0.02 && angle(a.normal, b.normal) < 1));
  assert.ok(shared.length >= 5);
  assert.ok(shared.some(point => Math.abs(point.e - seam) > 0.025), 'a displaced intermediate row joins its neighbor');
  t.diagnostic(`${shared.length} shared vertices with matching normals`);
});

test('the two Marinha stacks rise above their surveyed skirts as narrow, notched columns', t => {
  const diameter = points => Math.max(...points.flatMap(([x, y], i) =>
    points.slice(i + 1).map(([a, b]) => Math.hypot(x - a, y - b))));
  for (const [id, height, points] of MARINHA_STACKS) {
    const e = (Math.min(...points.map(p => p[0])) + Math.max(...points.map(p => p[0]))) / 2;
    const n = (Math.min(...points.map(p => p[1])) + Math.max(...points.map(p => p[1]))) / 2;
    const [x, y] = tileOf(0, e, n);
    for (const quality of ['low', 'high']) {
      const mesh = loftSeaStack({ e, n, height, points }, { originX: x * 512, originY: y * 512 }, quality);
      const section = (low, high) => {
        const all = [];
        for (let i = 0; i < mesh.positions.length; i += 3) {
          if (mesh.positions[i + 1] >= low && mesh.positions[i + 1] <= high) all.push([mesh.positions[i], mesh.positions[i + 2]]);
        }
        for (let i = 0; i < mesh.indices.length; i += 3) for (let j = 0; j < 3; j++) {
          const a = mesh.indices[i + j] * 3, b = mesh.indices[i + (j + 1) % 3] * 3;
          const y = mesh.positions[a + 1], z = mesh.positions[b + 1];
          if ((y < low) === (z < low)) continue;
          const t = (low - y) / (z - y);
          all.push([mesh.positions[a] + t * (mesh.positions[b] - mesh.positions[a]),
            mesh.positions[a + 2] + t * (mesh.positions[b + 2] - mesh.positions[a + 2])]);
        }
        return diameter(all);
      };
      assert.equal(Math.max(...mesh.positions.filter((_, i) => i % 3 === 1)), height);
      assert.ok(Math.abs(section(-1.6, -1.6) - diameter(points)) < 1e-6);
      const width = section(0, height), notch = section(height * 0.113, height * 0.15);
      assert.ok(height / width > 1.0 && height / width < 2);
      assert.ok(notch < width * 0.86);
      const cap = mesh.indices.slice(-3);
      const crown = Math.max(...mesh.normals.filter((_, i) => i % 3 === 1));
      assert.ok(crown > 0.95);
      const [a, b, c] = cap.map(index => index * 3);
      assert.ok(triangleNormal(mesh.positions, a, mesh.positions, b, mesh.positions, c)[1] > 0);
      t.diagnostic(`${id} ${quality}: ${height} m high, ${width.toFixed(2)} m emersed diameter, H/W ${(height / width).toFixed(2)} (mapped skirt ${diameter(points).toFixed(2)} m)`);
    }
  }
});

test('lithology changes the relief along and across the bedding without separating the toe or crest', () => {
  const { CALCARENITE, LIMESTONE, BASALT } = CLIFF_ROCK;
  let calcareniteCut = 0, basaltHorizontal = 0, limestoneHorizontal = 0;
  for (let i = 0; i < 80; i++) {
    const e = -25000 + i * 0.5;
    const values = (rock, fraction) => cliffDepth(rock, e, -286000, -1.4, 25, fraction, false);
    for (const rock of [CALCARENITE, LIMESTONE, BASALT]) {
      assert.equal(values(rock, 0), 0);
      assert.equal(values(rock, 1), 0);
    }
    calcareniteCut = Math.max(calcareniteCut, values(CALCARENITE, 0.12));
    const ledges = rock => Math.abs(values(rock, 0.59) - values(rock, 0.66));
    limestoneHorizontal += ledges(LIMESTONE);
    basaltHorizontal += ledges(BASALT);
  }
  assert.ok(calcareniteCut > 2.2);
  assert.ok(limestoneHorizontal > basaltHorizontal * 1.7);
});
