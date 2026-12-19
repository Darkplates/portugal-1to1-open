import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { buildRoads } from '../../client/ground/roads.js';
import { buildTerrain, prepareMadeiraGround } from '../../client/ground/terrain.js';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { runway, runwayCoordinates, runwayPoint } from '../../client/landmarks/ilhas/madeira-survey.js';
import { RUNWAY_LANDMARK, RUNWAY_WAY } from '../../client/landmarks/ilhas/madeira-tiles.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { adapter as THREE, meshStats, partsFor } from '../landmarks/elevations.mjs';

const settings = { quality: 'high' };
const { altitude, length, left, right, station } = runway;
const context = { THREE, settings };
const cameras = validateCameras(JSON.parse(readFileSync(new URL('./w276-cameras.json', import.meta.url), 'utf8')));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const subtract = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function frontHit(triangles, origin, ray) {
  let nearest = Infinity;
  for (const [a, b, c] of triangles) {
    const ab = subtract(b, a), ac = subtract(c, a);
    const p = cross(ray, ac), det = dot(ab, p);
    if (det <= 1e-8) continue;
    const ao = subtract(origin, a), u = dot(ao, p) / det;
    if (u < -1e-8 || u > 1 + 1e-8) continue;
    const q = cross(ao, ab), v = dot(ray, q) / det;
    if (v < -1e-8 || u + v > 1 + 1e-8) continue;
    const distance = dot(ac, q) / det;
    if (distance > 0) nearest = Math.min(nearest, distance);
  }
  return nearest;
}

function assertClosed(triangles) {
  const edges = new Map();
  for (const triangle of triangles) {
    const vertices = triangle.map(point => point.join(','));
    for (let i = 0; i < 3; i++) {
      const a = vertices[i], b = vertices[(i + 1) % 3];
      assert.notEqual(a, b, 'No degenerate edge');
      const edge = a < b ? a + '/' + b : b + '/' + a;
      const [forward, reverse] = edges.get(edge) ?? [0, 0];
      edges.set(edge, a < b ? [forward + 1, reverse] : [forward, reverse + 1]);
    }
  }
  for (const count of edges.values()) assert.deepEqual(count, [1, 1], 'Two opposing faces at each shell edge');
}

test('Madeira deck is closed and its soffit is front-facing at all three LODs', t => {
  const root = createLandmark(RUNWAY_LANDMARK, context);
  try {
    const counts = [];
    for (const { object } of root.levels) {
      const parts = partsFor(object, false);
      const deck = parts.find(part => part.name === 'runway: deck shell');
      assertClosed(deck.triangles);
      let rays = 0;
      for (let along = .1; along < length; along += 16) {
        for (const across of [left + .1, left + 1, -22.5, 0, 22.5, 63, right - 1, right - .1]) {
          const x = along - station;
          const underside = frontHit(deck.triangles, [x, 5, across], [0, 1, 0]) + 5;
          const top = 100 - frontHit(deck.triangles, [x, 100, across], [0, -1, 0]);
          assert.ok(underside >= altitude - 1.7001 && underside <= altitude - .9999);
          const raised = across < left + .42 || across > right - .42;
          assert.ok(Math.abs(top - altitude - (raised ? .32 : 0)) < .0001);
          rays++;
        }
      }
      for (const along of [0.01, runway.wayLength - .01]) {
        const asphalt = parts.filter(part => part.material === 'landmarks-ilhas.asphalt').flatMap(p => p.triangles);
        assert.ok(Math.abs(100 - frontHit(asphalt, [along - station, 100, 0], [0, -1, 0]) - altitude - .045) < .001);
      }
      const columns = parts.filter(part => part.instance !== undefined && part.material === 'landmarks-ilhas.concrete');
      assert.equal(columns.length, 180);
      const { triangles, draws } = meshStats(object);
      assert.ok(triangles < 15_000 && draws <= 6);
      counts.push(triangles);
      t.diagnostic(`${rays} underside and ${rays} topside rays, ${triangles} triangles in ${draws} draws`);
    }
    assert.ok(counts[0] > counts[1] && counts[1] > counts[2]);
  } finally { disposeLandmark(root); }
});

const airportTile = (x, y) => new URL(`../../data/tiles-v10/1/0/${x}/${y}.bin.gz`, import.meta.url);
const load = path => decodeTile(gunzipSync(readFileSync(path)));
const roadTile = airportTile(5, -33);
const ownerTile = airportTile(5, -32);
test('The v10 road and rendered beach clear the underside at the streamed Madeira camera', {
  skip: !existsSync(roadTile) || !existsSync(ownerTile),
}, async t => {
  const [pose, sea, aerial] = cameras;
  const [e, n] = project(1, pose.lon, pose.lat);
  const [along, across] = runwayCoordinates(e, n);
  const tile = load(roadTile);
  const { entries, byTile } = indexLandmarks([{ LANDMARKS, createLandmark }]);
  const entry = entries.get(RUNWAY_LANDMARK);
  assert.ok(byTile.get('1/0/5/-32').includes(entry));
  assert.equal(entry.heightRef, 'sea');
  assert.ok(load(ownerTile).roads.some(row => row.id === RUNWAY_WAY));
  assert.deepEqual(tileOf(0, e, n), [tile.x, tile.y]);
  assert.ok(along > 0 && along < length && across > left && across < right);

  await prepareMadeiraGround(tile);
  const surface = buildTerrain(tile);
  const ground = surface.heightAt(e - tile.originX, n - tile.originY);
  const coastRoad = tile.roads.find(({ id }) => id === 168325930);
  const meshes = buildRoads({ ...tile, roads: [coastRoad] });
  let paved = -Infinity;
  for (const { indices, positions } of meshes) {
    const position = index => [...positions.subarray(index * 3, index * 3 + 3)];
    const triangles = Array.from({ length: indices.length / 3 }, (_, i) =>
      [indices[i * 3], indices[i * 3 + 1], indices[i * 3 + 2]].map(position));
    paved = Math.max(paved, pose.h - frontHit(triangles, [e - tile.originX, pose.h, tile.originY - n], [0, -1, 0]));
  }
  assert.ok(paved > ground && pose.h - paved > 1.5 && pose.h - paved < 1.9);
  const model = createLandmark(RUNWAY_LANDMARK, context, 0);
  try {
    const parts = partsFor(model, false);
    const deck = parts.find(part => part.name === 'runway: deck shell');
    const origin = [along - station, pose.h, across];
    const clearance = frontHit(deck.triangles, origin, [0, 1, 0]);
    const [lookAlong, lookAcross] = runwayCoordinates(e - Math.sin(pose.yaw), n + Math.cos(pose.yaw));
    const direction = [lookAlong - along, Math.tan(pose.pitch), lookAcross - across];
    const columns = parts.filter(part => part.instance !== undefined && part.material === 'landmarks-ilhas.concrete');
    assert.ok(clearance > 49 && clearance < 51);
    assert.ok(frontHit(columns.flatMap(column => column.triangles), origin, direction) < 49);
    const offshore = runwayCoordinates(...project(1, sea.lon, sea.lat));
    assert.ok(Math.abs(offshore[1] - right - 600) < .01);
    assert.ok(aerial.h > altitude + 250 && aerial.pitch < 0);
    t.diagnostic(`Road ${paved.toFixed(2)} m ASL, beach ${ground.toFixed(2)} m, underside ${clearance.toFixed(2)} m above eye`);
  } finally { disposeLandmark(model); }
});
