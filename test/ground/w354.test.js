import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildRoads } from '../../client/ground/roads.js';
import { PT, RF, ROAD, SURF } from '../../shared/enums.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { project, tileOf } from '../../shared/geo.js';
import { CALCADA_GLSL } from '../../client/ground/paving.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';

function street(flags = 0) {
  const tile = emptyTile(0, 0, -1, 0);
  tile.roads.push({ id: 1, cls: ROAD.SECONDARY, surface: SURF.ASPHALT, lanes: 2, width: 7,
    pts: [10, 30, 30, 30, 50, 30], z: [0, 0, 0], flags });
  return tile;
}

function code(tile) {
  const meshes = buildRoads(tile);
  const road = meshes.find(mesh => mesh.key === 'gnd.asphalt');
  return road.attrs.aGroundPacked.array[2] / 8;
}

test('crossing requires a transverse shared footway node at grade', () => {
  const tile = street();
  const path = { id: 2, cls: ROAD.FOOTWAY, surface: SURF.CALCADA, width: 2,
    pts: [30, 22, 30, 30, 30, 38], z: [0, 0, 0] };
  tile.roads.push(path);
  assert.equal(code(tile), 314);
  // The footway ends at both kerbs. No part of it can mask the bars.
  const meshes = buildRoads(tile);
  assert.deepEqual(buildRoads(tile), meshes);
  const walk = meshes.find(mesh => mesh.key === 'gnd.calcada');
  let ends = 0;
  for (let j = 0; j < walk.indices.length; j += 3) {
    const offsets = Array.from(walk.indices.subarray(j, j + 3), i => -walk.positions[3*i+2] - 30);
    assert.ok(Math.max(...offsets) <= -3.5 || Math.min(...offsets) >= 3.5);
    if (offsets.includes(3.5)) ends |= 1;
    if (offsets.includes(-3.5)) ends |= 2;
  }
  assert.equal(ends, 3);
  tile.roads[0].flags = RF.ONEWAY;
  assert.equal(code(tile), 1274);
  path.z[1] = 4;
  assert.equal(code(tile), 34);
  path.z[1] = 0;
  path.pts = [22, 30, 30, 30, 38, 30];
  assert.equal(code(tile), 34);
});

test('boarding side is deterministic, with unchanged geometry, placements and batch count', () => {
  const tile = street();
  const before = buildRoads(tile);
  const stop = { kind: PT.BUS_STOP, x: 30, y: 26, z: 0 };
  tile.points.push(stop);
  const after = buildRoads(tile);
  assert.deepEqual(after, buildRoads(tile));
  assert.equal(after.length, before.length);
  assert.ok(after.length <= 3);
  for (const [i, mesh] of after.entries()) {
    assert.equal(mesh.key, before[i].key);
    assert.deepEqual(mesh.positions, before[i].positions);
    assert.deepEqual(mesh.indices, before[i].indices);
  }
  assert.equal(code(tile), 2234);
  stop.x = 30.27;
  assert.equal(code(tile), 2234.125);
  stop.x = 30;
  stop.y = 34;
  assert.equal(code(tile), 3194);
  tile.roads[0].flags = RF.ONEWAY;
  assert.equal(code(tile), 34);
  tile.roads[0].cls = ROAD.MOTORWAY;
  assert.equal(code(tile), 18);
  assert.equal(tile.points.length, 1);
});

test('eight complete ground polish poses', () => {
  const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w354.json', import.meta.url)));
  assert.equal(validateCameras(cameras, { complete: true }).length, 8);
});

test('Aliados has continuous granite and the mapped tram crosses behind the original observer', t => {
  const c = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w354.json', import.meta.url)))[2];
  const [e,n] = project(0,c.lon,c.lat);
  const [x,y] = tileOf(0,e,n);
  const source = new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`, import.meta.url);
  assert.doesNotMatch(CALCADA_GLSL, /float edging = ribbon/);
  if (!existsSync(source)) return t.skip('National v10 tile unavailable');
  const tile = decodeTile(gunzipSync(readFileSync(source)));
  const track = tile.roads.find(r => r.id === 165660770);
  assert.equal(track.cls, ROAD.TRAM);
  let visible = 0, near = 0;
  for (let i=0; i<track.pts.length; i+=2) {
    const east = tile.originX + track.pts[i] - e;
    const north = tile.originY + track.pts[i+1] - n;
    if (Math.hypot(east,north) > 50) continue;
    near++;
    if (north * Math.cos(c.yaw) - east * Math.sin(c.yaw) > 0) visible++;
  }
  assert.ok(near >= 6);
  assert.equal(visible,0);
});

test('round two covers the eight controls plus six pavement, marking and distance checks', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w354-r2.json', import.meta.url)));
  assert.equal(validateCameras(shots, {complete:true}).length,14);
});
