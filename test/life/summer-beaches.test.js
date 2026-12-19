import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, PT } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { LifeModels } from '../../client/life/models.js';
import { BEACH, OUTDOOR_STRIDE } from '../../client/life/outdoor-layout.js';
import { planOutdoorLife } from '../../client/life/outdoor-placement.js';
import { beachTurnout, OutdoorLife } from '../../client/life/outdoor-runtime.js';
import { activityCells } from '../../client/life/trail-demand.js';
import { THREE } from './three.mjs';

const player = { zone: 0, e: 150, n: 70, h: 12 };
const fair = { preset: 'clear_nortada', rain: 0, wind: 5 };
const ocean = { sampleSurface: (e, n) => n < 100 ? .27 : null };
const rectangle = (x, y, w, h) => Float32Array.of(x, y, x + w, y, x + w, y + h, x, y + h);

function fixture(urban, length = 100, width = 64) {
  const tile = emptyTile(0, 0, 0, 0);
  tile.coastlines = [Float64Array.of(-5, 100, 520, 100)];
  tile.landcover.cls.fill(LC.SAND);
  tile.landcover.cls.fill(LC.SEA, 0, 128 * 25);
  tile.areas.push({ id: 20, cls: AREA.BEACH, name: 'Bay', rings: [rectangle(100, 100, length, width)] });
  if (urban) {
    tile.points.push({ kind: PT.POI_FOOD, x: 150, y: 170 });
    for (let i = 0; i < 180; i++) {
      tile.buildings.push({ ring: rectangle(i % 30 * 14, 380 + Math.floor(i / 30) * 15, 8, 8) });
    }
  }
  const sites = planOutdoorLife(tile, 0, (x, y) => y < 100 ? 0 : 2);
  return { ...sites, activity: activityCells(tile), zone: 0, originX: 0, originY: 0, size: 512 };
}

function occupants(data, month = 8, hour = 15, weather = fair) {
  const runtime = new OutdoorLife(), people = [];
  runtime.add('shore', data);
  runtime.submit({ putOutdoor(animal, kind, far, pose) {
    if (kind !== BEACH.FLAG && kind !== BEACH.TENT) people.push([kind, pose.e, pose.n, pose.h]);
  } }, player, 'high', () => true, beachTurnout(month, hour, {}, weather), ocean);
  return people;
}

test('100 m of resort shoreline supports 100 people at peak, leaves wet sand clear and scales with area', t => {
  const data = fixture(true), people = occupants(data);
  const remote = occupants(fixture(false)), shoulder = occupants(data, 6), early = occupants(data, 8, 9);
  t.diagnostic(JSON.stringify({ august: people.length, remote: remote.length, june: shoulder.length, early: early.length }));
  assert.ok(people.length >= 100);
  assert.ok(remote.length <= 10);
  assert.ok(shoulder.length > 20 && shoulder.length < people.length * .75);
  assert.equal(early.length, 0);
  assert.ok(occupants(fixture(true, 50)).length < people.length * .7);
  assert.deepEqual(people, occupants(fixture(true)));
  assert.deepEqual(people, occupants(data, 7, 11));
  assert.deepEqual(people, occupants(data, 8, 17));
  for (const kind of [BEACH.PARASOL, BEACH.TOWEL, BEACH.SUNBED]) {
    assert.ok(people.some(p => p[0] === kind), String(kind));
  }
  for (const [kind, , y, h] of people) {
    assert.ok(kind !== BEACH.SWIM && y >= 108 && h > 1);
    if (kind === BEACH.SUNBED) assert.ok(y >= 131);
  }
  for (let i = 0; i < data.beach.length; i += OUTDOOR_STRIDE) {
    if (data.beach[i + 5] === BEACH.SUNBED) assert.equal(data.beach[i + 3], 0);
  }
});

test('winter, darkness, rain and the live crowd weather hook clear the beach', () => {
  const data = fixture(true);
  assert.equal(occupants(data, 1).length, 0);
  assert.equal(occupants(data, 8, 23).length, 0);
  assert.equal(occupants(data, 8, 15, { ...fair, rain: .2 }).length, 0);
  assert.equal(beachTurnout(8, 15, {}, fair, { rain: .4 }), 0);
});

test('dense sites use bounded instanced LODs, rebase and retire on every preset', () => {
  const runtime = new OutdoorLife(), data = fixture(true, 400, 270);
  const origin = { e: 0, local(e, n, h) { return [e - this.e, h, -n]; } };
  const models = new LifeModels({ THREE, scene: new THREE.Group(), uniforms: {}, services: {}, player, origin });
  runtime.add('shore', data);
  const render = quality => {
    models.begin();
    runtime.submit(models, player, quality, () => true, 1, ocean);
    models.end();
    return models.stats();
  };
  try {
    for (const quality of ['low', 'medium', 'high', 'ultra']) {
      const { triangles, instances } = render(quality);
      assert.ok(triangles <= 25100 && instances > 300);
      const batch = models.batches.get('canopy@far');
      assert.ok(batch.used > 0 && batch.triangles === 8);
      const x = batch.mesh.instanceMatrix.array[12];
      origin.e += 10;
      render(quality);
      assert.ok(Math.abs(batch.mesh.instanceMatrix.array[12] - x + 10) < .001);
    }
    runtime.remove('shore');
    assert.equal(render('high').instances, 0);
  } finally { models.dispose(); }
});
