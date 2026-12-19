import assert from 'node:assert/strict';
import { bridgeSpanGrade } from '../../client/ground/bridge-span-grade.js';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { ROAD } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { surveyedBridgeRepairs } from '../../client/ground/bridge-grade-repair-data.js';
import { ROAD_LIFT } from '../../client/ground/roads.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { waterfrontDecks } from '../../client/ground/decks.js';
import { roadWidth } from '../../client/ground/styles.js';
import { build as buildLife } from '../../client/life/build.js';
import { LifeGraph, sampleLane } from '../../client/life/graph.js';
import { bridgeHit, demonstratedWays } from './bridge-contact-cameras.mjs';
import { pathLength } from './bridge-contact-inventory.mjs';
import { bridgeRays } from './bridge-contact-mesh.mjs';
import { readBridgeTile, screenBridges } from './bridge-contact-screen.mjs';
import { clientReader } from './w354-r10-client.mjs';
import cameras from '../../tools/qa/cameras/polish-w354-r19.json' with { type: 'json' };

const bake = 'data/tiles-v10';
const requireBake = { skip: !existsSync(`${bake}/manifest.json`) && 'The v10 bake is unavailable' };

test('the twelve national bridge cameras use absolute altitudes in their original zones', () => {
  validateCameras(cameras);
  assert.deepEqual(cameras.map(view => Number(view.name.split('-').at(-1))), demonstratedWays);
  assert.ok(cameras.some(view => zoneForLonLat(view.lon, view.lat) === 4));
  for (const { h, target, eye } of cameras) assert.ok(eye === undefined && h > target.h);
});

test('the repaired v10 bridge profiles retain clearance and join their real approaches', requireBake, t => {
  const ways = surveyedBridgeRepairs.map(({ zone, id, points }) => ({ zone, id, pts: points, length: pathLength(points) }));
  const input = { zones: [], ways };
  const before = new Map(screenBridges(input, bake).rows.map(row => [row.id, row]));
  const after = screenBridges(input, bake, undefined, true).rows;
  assert.ok(after.length >= 25);
  let worstSink = 0, worstStep = 0, minimumClearance = Infinity;
  for (const row of after) {
    const raw = before.get(row.id);
    const key = `${row.zone}/${row.id}`;
    assert.ok(raw.clearance.m > 4 && row.clearance.m > 4, 'Retained structural clearance ' + key);
    assert.ok(row.step.m < 0.035 && row.sink.m < 0.15, 'Continuous, exposed pavement ' + key);
    const foot = row.cls >= ROAD.PEDESTRIAN && row.cls <= ROAD.PATH && row.cls !== ROAD.CYCLEWAY;
    assert.ok(row.spike.m <= raw.spike.m + 0.10 || foot && row.spike.vertical / row.spike.span < 0.56,
      'No new local grade spike beyond the path or carriageway bound ' + key);
    worstSink = Math.max(worstSink, row.sink.m);
    worstStep = Math.max(worstStep, row.step.m);
    minimumClearance = Math.min(minimumClearance, row.clearance.m);
  }
  t.diagnostic(`${after.length} ways, maximum burial ${worstSink.toFixed(3)} m, maximum step ${worstStep.toFixed(3)} m, ` +
    `minimum peak clearance ${minimumClearance.toFixed(3)} m`);
});

test('the real tile worker submits pavement at all twelve repaired bridge camera targets', requireBake, async t => {
  const read = clientReader();
  let maximum = 0;
  for (const camera of cameras) {
    const id = Number(camera.name.split('-').at(-1));
    const zone = zoneForLonLat(camera.lon, camera.lat);
    const [e, n] = project(zone, camera.target.lon, camera.target.lat);
    const [x, y] = tileOf(0, e, n);
    const tile = readBridgeTile(bake, `${zone}/${x}/${y}`);
    const hit = bridgeHit(tile, id, e, n);
    assert.ok(hit && (bridgeSpanGrade(zone, id) || Math.abs(hit.h + 0.18 - camera.target.h) < 0.02), camera.name);
    const payload = await read(x, y, 0, zone);
    const point = { x: e - payload.originX, y: n - payload.originY, expected: hit.h + ROAD_LIFT, rail: false };
    bridgeRays(payload.meshes, [point]);
    assert.ok(Number.isFinite(point.h) && point.error < 0.3, camera.name + ' ' + JSON.stringify(point));
    maximum = Math.max(maximum, point.error);
  }
  t.diagnostic(`${cameras.length} real worker targets, maximum contact residual ${maximum.toFixed(3)} m`);
});

test('the procedural national grades reach Life lanes and leave unrelated roads and the bake intact', requireBake, () => {
  for (const id of [185887241, 251050479, 24812258, 972962275]) {
    const camera = cameras.find(view => view.name.endsWith('-' + id));
    const zone = zoneForLonLat(camera.lon, camera.lat), [e, n] = project(zone, camera.target.lon, camera.target.lat);
    const [x, y] = tileOf(0, e, n);
    const tile = readBridgeTile(bake, `${zone}/${x}/${y}`);
    const roads = tile.roads.filter(road => road.id === id);
    assert.ok(roads.length > 0);
    const source = { ...tile, roads, areas: [], points: [], buildings: [] };
    const before = roads.map(road => Array.from(road.z));
    const graph = new LifeGraph();
    graph.add(`${zone}/0/${x}/${y}`, buildLife(source, { level: 0 }).data, undefined, tile.terrain);
    const lanes = [...graph.edges.values()].flatMap(edge => edge.driving);
    assert.ok(lanes.length > 0);
    for (const lane of lanes) {
      const sample = sampleLane(lane, lane.path.length * 0.5);
      const expected = bridgeHit(tile, id, sample.e, sample.n);
      assert.ok(Math.abs(sample.h - expected.h) < 0.3, `${id} vehicle datum`);
    }
    for (const road of roads) {
      const corrected = waterfrontDecks(tile).roads.get(road);
      assert.ok(corrected && corrected !== road && corrected.id === id);
      assert.equal(profiledBridgeRoad(tile, { ...road, id: -2 }), undefined);
    }
    assert.deepEqual(roads.map(road => Array.from(road.z)), before);
  }
});

test('a sandy deck and a mis-scaled footbridge have physical running surfaces at their native widths', requireBake, async () => {
  const read = clientReader();
  for (const [id, x, y, e, n, material, width] of [
    [423826166, -181, -61, -92210.51499, -30926.13085, 'gnd.sand', 3],
    [1474882155, -45, 366, -22867.41844, 187487.02260, 'gnd.calcada', 2.2],
  ]) {
    const tile = readBridgeTile(bake, `0/${x}/${y}`);
    const hit = bridgeHit(tile, id, e, n);
    assert.equal(roadWidth(hit.road, 'road'), width);
    const payload = await read(x, y);
    const length = Math.hypot(hit.de, hit.dn);
    const probes = [-width * 0.29, 0, width * 0.29].map(offset => ({
      x: hit.e - payload.originX - hit.dn / length * offset,
      y: hit.n - payload.originY + hit.de / length * offset,
      expected: hit.h + ROAD_LIFT, rail: false,
    }));
    bridgeRays(payload.meshes.filter(mesh => mesh.key === material), probes);
    assert.ok(probes.every(point => point.error < 0.3), `${id} has a usable ${width} m deck`);
  }
});
