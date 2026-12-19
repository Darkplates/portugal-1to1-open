import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { buildTerrain } from '../../client/ground/terrain.js';
import { renderedTerrainInput } from '../../client/ground/terrain-breaks.js';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { coastalShards, prepareCoastalSurvey } from '../../client/landscape/coastal-survey.js';
import { readCliffTiles } from '../../client/landscape/lithology-audit.mjs';
import { createRegionalData } from '../../shared/regional-data.js';
import { withArchivedRevision } from '../shared/paired-timing.mjs';

const sites = [
  ['Marinha', 37.0893, -8.4135], ['Benagil', 37.0872, -8.4237],
  ['Peniche', 39.361, -9.405], ['Piedade', 37.0808, -8.6687],
];
const epsilon = 0.00005; // Local Float32 coordinates can move by half a ULP.
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const boundsOverlap = (a, b) => a.west <= b.east + epsilon && a.east >= b.west - epsilon &&
  a.south <= b.north + epsilon && a.north >= b.south - epsilon;

function onEdge(a, b, p) {
  return Math.abs(cross(a, b, p)) <= epsilon * Math.hypot(b[0] - a[0], b[1] - a[1]) &&
    p[0] >= Math.min(a[0], b[0]) - epsilon && p[0] <= Math.max(a[0], b[0]) + epsilon &&
    p[1] >= Math.min(a[1], b[1]) - epsilon && p[1] <= Math.max(a[1], b[1]) + epsilon;
}

function* edges(points) {
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    if (points[j][0] !== points[i][0] || points[j][1] !== points[i][1]) yield [points[j], points[i]];
  }
}

function footprints(pools) {
  return pools.map(area => ({ ...ringBounds(area.rings), rings: area.rings,
    edges: area.rings.flatMap(ring => [...edges(Array.from({ length: ring.length / 2 }, (_, i) =>
      [ring[2 * i], ring[2 * i + 1]]))]),
  }));
}

function inPool(shape, p) {
  return contains(shape, ...p) || shape.edges.some(([a, b]) => onEdge(a, b, p));
}

function touchesPool(triangle, shapes) {
  const xs = triangle.map(p => p[0]), ys = triangle.map(p => p[1]);
  const box = { west: Math.min(...xs), east: Math.max(...xs), south: Math.min(...ys), north: Math.max(...ys) };
  const sides = [...edges(triangle)];
  const includes = a => Math.abs(cross(...triangle)) > epsilon &&
    sides.every(([p, q]) => cross(p, q, a) >= -epsilon);
  return shapes.some(shape => boundsOverlap(box, shape) && (triangle.some(p => inPool(shape, p)) ||
    shape.edges.some(([a, b]) => includes(a) || sides.some(([p, q]) => onEdge(p, q, a) || onEdge(p, q, b) ||
      cross(p, q, a) * cross(p, q, b) < 0 && cross(a, b, p) * cross(a, b, q) < 0))));
}

const bytes = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength);

function meshRecords(mesh) {
  const { positions, indices, normals } = mesh;
  const uv = mesh.uv ?? mesh.attrs.aGroundUv.array;
  const fields = [[positions, 3], [uv, 2]];
  if (normals) fields.push([normals, 3]);
  const vertices = Array.from({ length: positions.length / 3 }, (_, i) => fields.map(([array, stride]) => {
    const offset = stride * i * array.BYTES_PER_ELEMENT;
    return bytes(array).toString('hex', offset, offset + stride * array.BYTES_PER_ELEMENT);
  }).join(''));
  const point = i => [positions[3 * i], -positions[3 * i + 2]];
  const faces = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const records = [vertices[a], vertices[b], vertices[c]];
    const first = records.indexOf([...records].sort()[0]);
    const key = records.slice(first).concat(records.slice(0, first)).join('');
    const face = faces.get(key);
    if (face) face.count++;
    else faces.set(key, { count: 1, points: [point(a), point(b), point(c)] });
  }
  return { faces, vertices, point };
}

function compareExterior(label, source, candidate, shapes) {
  const before = meshRecords(source), after = meshRecords(candidate);
  const originalVertices = new Set(before.vertices), currentVertices = new Set(after.vertices);
  const inFootprint = p => shapes.some(shape => p[0] >= shape.west - epsilon && p[0] <= shape.east + epsilon &&
    p[1] >= shape.south - epsilon && p[1] <= shape.north + epsilon && inPool(shape, p));

  // Keep the exact vertex bytes, including UVs and any normals. Duplicate
  // indexed vertices can be packed differently after the topology changes.
  for (const [i, record] of before.vertices.entries()) {
    assert.ok(currentVertices.has(record) || inFootprint(before.point(i)), `${label}: changed exterior vertex ${before.point(i)}`);
  }
  for (const [i, record] of after.vertices.entries()) {
    assert.ok(originalVertices.has(record) || inFootprint(after.point(i)), `${label}: new exterior vertex ${after.point(i)}`);
  }
  let intact = 0;
  for (const [key, { count, points }] of before.faces) {
    const shared = Math.min(count, after.faces.get(key)?.count ?? 0);
    intact += shared;
    assert.ok(shared === count || touchesPool(points, shapes), `${label}: changed exterior triangle ${JSON.stringify(points)}`);
  }
  for (const [key, { count, points }] of after.faces) {
    assert.ok((before.faces.get(key)?.count ?? 0) >= count || touchesPool(points, shapes),
      `${label}: added exterior triangle ${JSON.stringify(points)}`);
  }
  return intact;
}

if (import.meta.main) await withArchivedRevision(process.argv[2] ?? 'HEAD', 'portugal-pool-cliffs-', async root => {
  const { buildTerrain: originalTerrain } = await import(new URL('client/ground/terrain.js', root));
  const loader = createRegionalData({ read: url => readFile(url, 'utf8') });
  for (const [site, lat, lon] of sites) {
    const tiles = readCliffTiles(8, lat, lon, 0), hash = createHash('sha256');
    assert.ok(tiles.length, `Missing ${site} v8 tiles`);
    const ids = new Set();
    let intact = 0, groundIntact = 0, cliffTriangles = 0;
    for (const tile of tiles) {
      assert.equal(await prepareCoastalSurvey(tile, undefined, loader), true);
      const { meshes: [source] } = originalTerrain(tile), opts = {};
      const { meshes: [candidate] } = buildTerrain(tile, opts);
      const cuts = [...(renderedTerrainInput(tile, opts).pools ?? [])].filter(([, pool]) => pool.cut).map(([area]) => area);
      const shapes = footprints(cuts), label = `${site} ${tile.x}/${tile.y}`;
      if (shapes.length) intact += compareExterior(label, source, candidate, shapes);
      else assert.deepEqual(candidate, source, label);
      const shards = coastalShards(tile, loader);
      const before = buildCliffPatch(source, tile, 'high', undefined, shards);
      const after = buildCliffPatch(candidate, tile, 'high', undefined, shards);
      hash.update(JSON.stringify([tile.x, tile.y, after?.faces.map(face => [face.rock, face.cutTriangles])]));
      assert.deepEqual(after?.faces, before?.faces, `${label} cliff faces`);
      if (!after) continue;
      for (const area of cuts) ids.add(area.id);
      groundIntact += compareExterior(`${label} retained ground`, before.ground, after.ground, shapes);
      cliffTriangles += after.faces.reduce((sum, face) => sum + face.positions.length / 9, 0);
      for (const batch of [after.ground, ...after.faces]) for (const key of ['positions', 'normals', 'indices', 'uv', 'colors']) {
        if (batch[key]) hash.update(bytes(batch[key]));
      }
    }
    console.log(JSON.stringify({ site, tiles: tiles.length, intact, groundIntact, cliffTriangles,
      digest: hash.digest('hex'), ids: [...ids].sort((a, b) => a - b) }));
  }
});
