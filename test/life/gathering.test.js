import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, AREA, LC, PLACE, PT, ROAD } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { insidePolygon } from '../../client/decor/sites.js';
import { roadClearance } from '../../client/life/civic-sites.js';
import { fitGatherings, gatherCandidates, gatheringOpen } from '../../client/life/gathering-runtime.js';
import { planGatherings, waitingCapacity } from '../../client/life/gathering-sites.js';
import { LifeModels } from '../../client/life/models.js';
import { THREE } from './three.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w358-r14.json' with { type: 'json' };

const rect = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
const config = { day: 20718, weekday: 0, hour: 10, time: 0, dry: true };

test('Round 14 has street-level manifests for the six harbours, Sunday adros and two modes of public transport', () => {
  validateCameras(views, { complete: true });
  assert.ok(views.length >= 12 && views.length <= 16);
  assert.equal(views.filter(v => v.name.startsWith('quay-')).length, 6);
  assert.ok(views.some(v => v.name.startsWith('watch-')));
  for (const kind of ['church', 'bus', 'rail']) assert.ok(views.filter(v => v.name.startsWith(kind + '-')).length >= 2);
  assert.ok(views.every(v => Number.isFinite(v.h) && v.eye == null));
  assert.ok(views.filter(v => v.name.startsWith('church-')).every(v =>
    gatheringOpen('church', new Date(v.date).getUTCDay(), v.time, true)));
});

test('Gathering hours use the local date and waiting capacity follows settlement size', () => {
  assert.equal(gatheringOpen('church', 0, 9.499, true), false);
  assert.equal(gatheringOpen('church', 0, 9.5, true), true);
  assert.equal(gatheringOpen('church', 0, 12.5, true), false);
  for (const weekday of [1, 2, 3, 4, 5, 6]) assert.equal(gatheringOpen('church', weekday, 10.75, true), false);
  assert.equal(gatheringOpen('church', 0, 10.75, false), false);
  assert.equal(gatheringOpen('quay', 2, 8, true), true);
  assert.equal(gatheringOpen('quay', 2, 15, true), false);
  assert.equal(gatheringOpen('watch', 2, 17, true), true);
  assert.equal(gatheringOpen('bus', 2, 23, true), false);
  for (const kind of ['bus', 'rail']) {
    assert.ok(waitingCapacity(kind, 1, PLACE.CITY) > waitingCapacity(kind, 160, PLACE.TOWN));
    assert.ok(waitingCapacity(kind, 1, PLACE.TOWN) > waitingCapacity(kind, 160, PLACE.VILLAGE));
    assert.ok(waitingCapacity(kind, 80) > waitingCapacity(kind, 16));
  }
});

test('Church conversation and waiting passengers stay on mapped pedestrian ground outside carriageways and car parks', () => {
  const tile = emptyTile(0, 0, 0, 0), plaza = rect(40, 35, 18, 30);
  tile.landcover.cls.fill(LC.PLAZA);
  tile.terrain.heights.fill(12);
  tile.areas.push({ id: 11, cls: AREA.PLAZA, rings: [plaza], name: 'Adro da Igreja' });
  const church = rect(20, 43, 16, 11);
  tile.buildings.push({ id: 12, archetype: ARCH.CHURCH, ring: church, holes: [] });
  const parking = rect(38, 35, 23, 10);
  tile.areas.push({ id: 13, cls: AREA.PARKING, rings: [parking] });
  tile.roads.push({ id: 18, cls: ROAD.RESIDENTIAL, width: 6, flags: 0, pts: [10, 100, 160, 100] });
  tile.points.push({ kind: PT.BUS_STOP, id: 16, x: 82, y: 104.5, z: 12 });
  const water = { level: (x, y) => y < 39 ? 12 : undefined };
  const result = planGatherings(tile, () => 12, water);
  assert.deepEqual(result, planGatherings(tile, () => 12, water));
  assert.ok(result.some(x => x.kind === 'church') && result.some(x => x.kind === 'bus'));
  const road = roadClearance(tile.roads);
  for (const group of result) for (const p of group.people) {
    assert.ok(!road(p.x, p.y, .34, true));
    assert.equal(water.level(p.x, p.y), undefined);
    assert.ok(!insidePolygon([church], p.x, p.y));
    assert.ok(!insidePolygon([parking], p.x, p.y));
    if (group.kind === 'church') assert.ok(insidePolygon([plaza], p.x, p.y));
    if (group.kind === 'bus') assert.equal(group.source, 16);
  }
});

test('Gathering placement accepts transferred kerbs and rejects roofs and floodwater', () => {
  const p = { x: 1.1, y: 1.1, h: 1, yaw: .2 };
  const q = { x: 2, y: 2, h: 1, yaw: .3 };
  const group = { ...p, kind: 'rail', polygon: rect(0, 0, 5, 5), people: [p, q], id: 22 };
  const payload = (height, key = 'gnd.kerb', style = 29) => ({
    originX: 0, originY: 0,
    meshes: [{ key, positions: [0, height, 0, 5, height, 0, 0, height, -5], indices: [0, 1, 2],
      attrs: { aGroundStyle: { array: [style, style, style] } } }],
  });
  const ground = () => 1, open = () => true;
  const fitted = fitGatherings([group], payload(1.35), ground, open);
  assert.equal(fitted.length, 1);
  assert.ok(fitted[0].people.every(person => Math.abs(person.h - 1.362) < 1e-8));
  assert.deepEqual(fitGatherings([group], payload(3), ground, open), []);
  assert.deepEqual(fitGatherings([group], payload(6, 'bld.roof'), ground, open), []);
  assert.deepEqual(fitGatherings([group], payload(1.35, 'gnd.kerb', 1), ground, open), []);
  const calls = [];
  gatherCandidates({ originX: 0, originY: 0 }, fitted[0], config, (...args) => calls.push(args));
  assert.ok(calls.length >= 2);
  gatherCandidates({ originX: 0, originY: 0 }, fitted[0], { ...config, ocean: { sampleSurface: () => 1.23 } },
    () => assert.fail('A wet group submitted'));
});

test('Quay equipment and standing gathering impostors have bounded reusable geometry', () => {
  const models = new LifeModels({ THREE, scene: new THREE.Group(), uniforms: {}, services: {} });
  try {
    for (const role of ['dockhand', 'quay-kit', 'quay-rail', 'gather0', 'gather1', 'wait']) {
      const batch = models.batch('civic-' + role), far = models.batch('civic-' + role + '@far');
      assert.equal(models.batch('civic-' + role), batch);
      assert.ok(batch.triangles < 680 && far.triangles <= 90, role);
      assert.ok(far.triangles < batch.triangles || role === 'quay-rail');
    }
    assert.equal(models.batches.size, 12);
  } finally { models.dispose(); }
});
