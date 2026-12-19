import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, PT, ROAD } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { insidePolygon } from '../../client/decor/sites.js';
import { roadClearance } from '../../client/life/civic-sites.js';
import { fitGatherings, gatherCandidates } from '../../client/life/gathering-runtime.js';
import { planGatherings } from '../../client/life/gathering-sites.js';
import { connectedWaiters, waitingProp, waitingStyles } from '../../client/life/waiting-style.js';

const rect = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
const clock = { day: 20722, weekday: 2, hour: 8.5, dry: true };

test('Stop clusters remain within four metres of their mapped pole and outside the road and parking area', () => {
  const tile = emptyTile(0, 0, 0, 0), stop = { kind: PT.BUS_STOP, id: 473, x: 82, y: 104.7 };
  const parked = rect(81, 106.4, 8, 8);
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.roads.push({ id: 14, cls: ROAD.RESIDENTIAL, width: 6, flags: 0, pts: [10, 100, 160, 100] });
  tile.points.push(stop);
  tile.areas.push({ id: 23, cls: AREA.PARKING, rings: [parked] });
  const get = () => planGatherings(tile, () => 12)?.find(x => x.kind === 'bus');
  const group = get(), road = roadClearance(tile.roads);
  assert.ok(group?.people.length >= 2);
  assert.deepEqual(group, get());
  for (const p of group.people) {
    assert.ok(Math.hypot(p.x - stop.x, p.y - stop.y) <= 4 && !road(p.x, p.y, .34, true));
    assert.ok(!insidePolygon([parked], p.x, p.y));
  }
  const blocked = rect(75, 102, 14, 8);
  tile.areas.push({ id: 24, cls: AREA.PARKING, rings: [blocked] });
  assert.equal(get(), undefined);
});

test('Passenger outfits, heights and props repeat by date without duplicate combinations or too many briefcases', () => {
  for (let seed = 0; seed < 80; seed++) for (let count = 2; count <= 8; count++) {
    const styles = waitingStyles(seed, count);
    assert.deepEqual(styles, waitingStyles(seed, count));
    assert.equal(new Set(styles.map(p => p.top + '/' + p.prop)).size, count);
    assert.equal(new Set(styles.map(p => p.stature)).size, count);
    assert.ok(styles.filter(p => p.prop === 4).length <= Math.floor(count / 4));
    if (count <= 4) assert.ok(styles.filter(p => p.prop === 2 || p.prop === 4).length <= 1);
  }
  assert.notDeepEqual(waitingStyles(10, 5), waitingStyles(11, 5));
  const poses = [{ x: 0, y: 2 }, { x: 1.4, y: 2.8 }, { x: 2.75, y: 2 }, { x: 9, y: 9 }];
  assert.deepEqual(connectedWaiters(poses), poses.slice(0, 3));
  assert.equal(waitingProp(4, 3, 0, false), 0);
  assert.equal(waitingProp(4, 4, 0, false), 4);
  assert.equal(waitingProp(4, 4, 0, true), 0);
  assert.equal(waitingProp(2, 4, 1, true), 0);
});

test('Rail waiting uses a mounted platform seat and excludes carriageways and missing decking', () => {
  const polygon = rect(1, 1, 11, 8), lift = .43;
  const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5.2, lift, -6.4, 1];
  const payload = {
    originX: 0, originY: 0,
    meshes: [{ key: 'gnd.kerb', positions: [1, lift, -1, 12, lift, -1, 1, lift, -9, 12, lift, -9],
      indices: [0, 1, 2, 1, 2, 3], attrs: { aGroundStyle: { array: [29, 29, 29, 29] } } }],
    instances: [{ model: 'rail-seat', matrices: m }],
  };
  const group = { kind: 'rail', source: 396, id: 52, x: 4, y: 4, h: 0, yaw: .8, polygon,
    people: [{ x: 4, y: 4, h: 0, yaw: .51 }, { x: 5.1, y: 4.3, h: 0, yaw: .99 }] };
  const ground = () => 0, clear = () => true;
  const fit = fitGatherings([group], payload, ground, clear);
  assert.equal(fit.length, 2);
  assert.ok(Math.abs(fit[1].people[0].seat - .4445) < 1e-8);
  const submitted = [];
  for (const g of fit) gatherCandidates(payload, g, clock, (...args) => submitted.push(args));
  assert.ok(submitted.some(([, , role]) => role === 'passenger-seated'));
  const carArea = rect(4.5, 6, 2, 2);
  assert.equal(fitGatherings([{ ...group, carAreas: [[carArea]] }], payload, ground, clear).length, 1);
  assert.deepEqual(fitGatherings([group], { ...payload, meshes: [] }, ground, clear), []);
});
