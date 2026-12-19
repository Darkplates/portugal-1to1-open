import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { sampleTerrain } from '../../client/engine/collision.js';
import { bomJesusFlights } from '../../client/landmarks/country.js';
import { createLandmark, disposeLandmark, prepareLandmarkLevels } from '../../client/landmarks/models.js';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { adapter as THREE, partsFor } from './elevations.mjs';

const STAIR = 'bom-jesus-do-monte';
const BASILICA = 'basilica-do-bom-jesus';
const CAMERA = project(0, -8.3776707, 41.5546687);
const STAIR_RECORD = LANDMARKS.find(({ id }) => id === STAIR);
const BASILICA_RECORD = LANDMARKS.find(({ id }) => id === BASILICA);
const STAIR_ORIGIN = project(0, STAIR_RECORD.lon, STAIR_RECORD.lat);
const BASILICA_ORIGIN = project(0, BASILICA_RECORD.lon, BASILICA_RECORD.lat);
const stairYaw = -STAIR_RECORD.rotationDeg * Math.PI / 180;
const c = Math.cos(stairYaw), s = Math.sin(stairYaw);
const EPS = .001;

function local([e, n]) {
  const x = e - STAIR_ORIGIN[0], z = STAIR_ORIGIN[1] - n;
  return [c * x - s * z, s * x + c * z];
}

const tilePath = ([e, n]) => `data/tiles-v10/0/0/${tileOf(0, e, n).join('/')}.bin.gz`;
async function ground([e, n]) {
  const tile = decodeTile(gunzipSync(await readFile(tilePath([e, n]))));
  return sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
}

function rayHeight([[ax, ay, az], [bx, by, bz], [cx, cy, cz]], x, z) {
  const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
  if (Math.abs(det) < 1e-8) return undefined;
  const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / det;
  const v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / det;
  if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) return undefined;
  return ay + u * (by - ay) + v * (cy - ay);
}

function collisionParts(model) {
  return partsFor(model).map(part => ({
    minX: Math.min(...part.points.map(p => p[0])), maxX: Math.max(...part.points.map(p => p[0])),
    minZ: Math.min(...part.points.map(p => p[2])), maxZ: Math.max(...part.points.map(p => p[2])),
    triangles: part.triangles,
    key: part.name || `${part.material}/${part.primitive || 'mesh'}#${part.instance ?? '-'}`,
  }));
}

function verticalHits(parts, x, z) {
  return parts.flatMap(part => {
    if (x < part.minX - EPS || x > part.maxX + EPS || z < part.minZ - EPS || z > part.maxZ + EPS) return [];
    return part.triangles.map(triangle => rayHeight(triangle, x, z))
      .filter(y => y !== undefined).map(y => ({ key: part.key, y }));
  });
}

function* flightSamples(flight, path) {
  const { z, end, tread, top, landing } = flight;
  const first = path[0], final = path.at(-1);
  const line = [[first[0], 0, z], ...path, [final[0], 0, end]];
  let distance = 0, station = .1;
  for (const [i, a] of line.slice(0, -1).entries()) {
    const b = line[i + 1];
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    while (station < distance + length) {
      const f = (station - distance) / length;
      const pz = a[2] + f * (b[2] - a[2]);
      const step = path[Math.floor((pz - z) / tread)];
      yield [a[0] + f * (b[0] - a[0]), step[1], pz];
      station += 2;
    }
    distance += length;
  }
  for (let dz = .5; dz < landing; dz += 2) yield [final[0], top, end + dz];
}

test('both Bom Jesus routes and their landings have 3 m overhead clearance at 2 m intervals', async t => {
  const stair = createLandmark(STAIR, { THREE });
  const basilica = prepareLandmarkLevels(createLandmark(BASILICA, { THREE }));
  t.after(() => { disposeLandmark(stair); disposeLandmark(basilica); });
  // Use the baked anchor separation when available and its measured value in
  // data-free checkouts. All probe coordinates are in the stair's local frame.
  const origins = [STAIR_ORIGIN, BASILICA_ORIGIN];
  const datums = origins.every(origin => existsSync(tilePath(origin)))
    ? await Promise.all(origins.map(ground)) : [356.07836, 411.24206];
  const [x, z] = local(BASILICA_ORIGIN);
  basilica.position.set(x, datums[1] - datums[0], z);
  basilica.rotation.y = -BASILICA_RECORD.rotationDeg * Math.PI / 180 - stairYaw;
  const stairParts = collisionParts(stair);
  const partsByLevel = basilica.levels.map(({ object }) => {
    basilica.levels.forEach(level => { level.object.visible = level.object === object; });
    return [...stairParts, ...collisionParts(basilica)];
  });
  const flights = [...bomJesusFlights()];
  const samples = flights.flatMap(flight => {
    const points = flight.paths.flatMap(path => [...flightSamples(flight, path)]);
    // Cross the shared landing downhill of the fountain, joining both branches.
    if (flight.paths.length > 1) {
      for (let x = -flight.landingWidth / 2 + 1; x < flight.landingWidth / 2; x += 2) {
        points.push([x, flight.top, flight.end + .5]);
      }
    }
    return points;
  });
  // The actual portico arch has more than 3 m clearance at its centre.
  for (const dz of [-2, -1, -.5]) samples.push([0, flights[0].y, flights[0].z + dz]);
  const [cameraX, cameraZ] = local(CAMERA);
  for (const parts of partsByLevel) {
    for (const [px, py, pz] of samples) {
      const hits = verticalHits(parts, px, pz);
      assert.ok(hits.some(({ y }) => Math.abs(py - y) < EPS), `Missing tread at ${px}, ${py}, ${pz}`);
      const blocker = hits.find(({ y }) => y > py + EPS && y - py < 3 - EPS);
      assert.equal(blocker, undefined, `Low ${blocker?.key} at ${px}, ${py}, ${pz}`);
    }
    for (const eye of [398, 404.3]) {
      const camY = eye - datums[0];
      assert.deepEqual(verticalHits(parts, cameraX, cameraZ).filter(({ y }) => y >= camY), []);
      for (const da of [-.46, 0, .46]) for (const dp of [.36, .53]) {
        // The observed slab was slightly forward of the vertical ray. Check
        // the upper view cone as well, including both camera eye heights.
        const yaw = -1.4312 - stairYaw + da;
        const pitch = .368 + dp;
        const dy = Math.sin(pitch), slope = Math.cos(pitch) / dy;
        const dx = -Math.sin(yaw) * slope, dz = -Math.cos(yaw) * slope;
        for (const { triangles, key, minZ, maxZ } of parts) {
          if (minZ > cameraZ + 12 || maxZ < cameraZ - 12) continue;
          const blocked = triangles.some(triangle => {
            const projected = triangle.map(([tx, ty, tz]) =>
              [tx - dx * (ty - camY), ty, tz - dz * (ty - camY)]);
            const y = rayHeight(projected, cameraX, cameraZ);
            return y > camY && (y - camY) / dy < 12;
          });
          assert.ok(!blocked, `Upper stair camera blocked by ${key} at ${eye} m ASL`);
        }
      }
    }
  }
  t.diagnostic(`${samples.length} points per basilica LOD, including both sides of split flights`);
});
