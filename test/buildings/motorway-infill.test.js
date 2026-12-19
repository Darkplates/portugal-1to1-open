import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { LC, PLACE, PT, RF, ROAD } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { planBuildingInfill, planUrbanBuildingInfill } from '../../client/buildings/infill.js';
import { infillRoadFilter } from '../../client/buildings/infill-clearance.js';
import {
  controls, digestPlans, motorwaySites, plansIn, readWindow, roadSurvey, tileset,
} from './motorway-infill-audit.mjs';

const box = (x, y, w = 4, d = 4) => ({
  ring: Float32Array.of(x, y, x + w, y, x + w, y + d, x, y + d),
});
const line = (id, cls, pts, extra) => ({ id, cls, pts: Float32Array.from(pts), flags: 0, width: 4, ...extra });

test('major-road clearance follows the full footprint and rounds the ends of viaducts', () => {
  const tile = emptyTile(0, 0, -4, -3);
  tile.roads.push(
    line(1, ROAD.MOTORWAY, [100, 100, 240, 100], { flags: RF.BRIDGE }),
    line(2, ROAD.MOTORWAY, [100, 250, 240, 250], { flags: RF.TUNNEL }),
    line(3, ROAD.TRUNK, [100, 350, 240, 350], { width: 60 }),
    line(4, ROAD.TRUNK, [100, 470, 240, 470], { tags: { ref: 'IP 3' } }),
  );
  const bridge = box(220, 140), end = box(266, 142), outsideEnd = box(277, 138);
  const outsideBridge = box(220, 151), underground = box(110, 251);
  const wideTrunk = box(120, 390), outsideTrunk = box(120, 396), principal = box(120, 425);
  // The axis is 1 m from the wall's midpoint and over 50 m from each corner.
  tile.roads.push(line(5, ROAD.MOTORWAY, [420, 200, 420, 202]));
  const longWall = box(350, 203, 140);
  const houses = [bridge, end, outsideEnd, outsideBridge, underground, wideTrunk, outsideTrunk, principal, longWall];
  assert.deepEqual(infillRoadFilter([tile])(tile, houses), [outsideEnd, outsideBridge, underground, outsideTrunk]);
});

test('a motorway ramp chain follows shared vertices across a negative tile seam', () => {
  const tile = emptyTile(0, 0, -4, -3), west = emptyTile(0, 0, -5, -3);
  west.roads.push(
    line(1, ROAD.MOTORWAY, [411, 0, 411, 100, 411, 200]),
    line(2, ROAD.LINK, [411, 100, 512, 160]),
  );
  tile.roads.push(
    line(2, ROAD.LINK, [0, 160, 30, 180]),
    line(3, ROAD.LINK, [30, 180, 90, 180]),
    line(4, ROAD.LINK, [0, 330, 100, 330]),
    line(5, ROAD.PRIMARY, [100, 320, 100, 330, 110, 340]),
    line(6, ROAD.LINK, [0, 470, 100, 470], { tags: { highway: 'trunk_link' } }),
  );
  const connected = box(70, 221), outside = box(70, 231), primary = box(70, 333);
  const trunkRamp = box(70, 436), beyondTrunk = box(70, 430);
  const houses = [connected, outside, primary, trunkRamp, beyondTrunk];
  assert.deepEqual(infillRoadFilter([tile, west])(tile, houses), [outside, primary, beyondTrunk]);
  assert.deepEqual(infillRoadFilter([west, tile])(tile, houses), [outside, primary, beyondTrunk]);
  assert.deepEqual(infillRoadFilter([tile])(tile, houses), [connected, outside, primary, beyondTrunk]);
});

test('both infill paths omit houses reached only by a corridor from an adjacent owner', () => {
  const [x, y] = tileOf(0, ...project(0, -7.115, 40.0385));
  const rural = emptyTile(0, 0, x, y), ruralWest = emptyTile(0, 0, x - 1, y);
  rural.points.push({ kind: PT.PLACE_LABEL, attr: PLACE.VILLAGE });
  for (let j = 10; j < 80; j++) rural.landcover.cls.fill(LC.RESIDENTIAL, j * 128 + 3, j * 128 + 24);
  rural.roads.push(line(1, ROAD.RESIDENTIAL, [29, 55, 29, 300]));
  // The pavement itself ends in the western tile.
  ruralWest.roads.push(line(2, ROAD.MOTORWAY, [505, 0, 505, 512]));
  assert.equal(planUrbanBuildingInfill(rural), undefined);
  const ruralBaseline = planBuildingInfill(rural);
  assert.ok(ruralBaseline.length > 10);
  assert.deepEqual(planBuildingInfill(rural, { neighbours: [ruralWest] }), []);

  const urban = emptyTile(0, 0, -86, -136), urbanWest = emptyTile(0, 0, -87, -136);
  urban.landcover.cls.fill(LC.RESIDENTIAL);
  urban.roads.push(line(1, ROAD.RESIDENTIAL, [31, 231, 270, 231]),
    line(2, ROAD.RESIDENTIAL, [31, 328, 270, 328]), line(3, ROAD.RESIDENTIAL, [31, 231, 31, 328]),
    line(4, ROAD.RESIDENTIAL, [270, 231, 270, 328]));
  urbanWest.roads.push(line(5, ROAD.MOTORWAY, [505, 0, 505, 512], { flags: RF.BRIDGE }));
  const baseline = planBuildingInfill(urban, { neighbours: [{ ...urbanWest, roads: [] }] });
  const expected = baseline.filter(({ ring }) => ring.every((p, i) => i % 2 || p > 43));
  assert.ok(expected.length > 0 && expected.length < baseline.length);
  assert.deepEqual(planBuildingInfill(urban, { neighbours: [urbanWest] }), expected);
});

const missingBake = !existsSync(`${tileset}/manifest.json`) && 'v8 tiles unavailable';

test('five 5×5 v8 windows clear the motorway and trunk axes', { skip: missingBake }, t => {
  for (const site of motorwaySites) {
    const window = readWindow(site, 2);
    assert.ok(window.centre, site.name);
    assert.equal(window.tiles.length, 25, site.name);
    const measures = roadSurvey(window.neighbours)(plansIn(window));
    assert.ok(measures.houses > 0 && measures.closest !== null, site.name);
    assert.equal(measures.inside, 0, site.name);
    assert.equal(measures.within20, 0, site.name);
    t.diagnostic(`${site.name}: ${measures.houses} houses, nearest corner ${measures.closest} m`);
  }
});

const baselineHashes = [
  'f3684309e10c9bc3de1b74e135d6d684c8d4fad88efb182a22349a079f9ceb53',
  '13c254a7c88326cd3ed0d9fbb928b7354e0201573653e9b9d3d5af31eda3dc30',
  '371cfed166e3057fd638deaf586fe0f6d921bf8ef6866da57ec49bcebfe89984',
  '6fbe395d6528a1d806cd1fffe636f03b92dc871ccba22d7742d75f1d46e946ae',
];

test('three village plans and one town plan match their pre-corridor digests', { skip: missingBake }, () => {
  for (const [i, site] of controls.entries()) {
    const window = readWindow(site, 1);
    assert.ok(window.centre, site.name);
    assert.equal(digestPlans(plansIn(window)), baselineHashes[i], site.name);
  }
});
