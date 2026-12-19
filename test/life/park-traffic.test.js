import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from '../bake.mjs';
import { AREA, LC, RF, ROAD, SURF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { insidePolygon } from '../../client/decor/sites.js';
import { isCarBody } from '../../client/props/vehicle-fleet.js';
import { roadSkin } from '../../client/life/transport-variants.js';
import { build } from '../../client/life/build.js';
import { LifeGraph, sampleLane } from '../../client/life/graph.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import cameras from '../../tools/qa/cameras/buildings-sample-r43.json' with { type: 'json' };
import { makeClientProbe } from './civic-client.mjs';
import { LINEAR_THREE } from './civic-matrix.mjs';
import { nearbyPublished, published, wheelContacts } from './bridge-traffic-client.mjs';

const root = new URL('../../', import.meta.url);
const skip = !existsSync('data/tiles-v10/places.json');
const lugarinho = cameras.find(c => c.name === 'porto-ramalde-facades-street');
const exercito = cameras.find(c => c.name === 'ramalde-exercito-libertador-cafe-street');
const driveway = 1548474822, sidewalk = 1548474821, ruaFernandoCabral = 704228229;

test('a paved through route and a mapped parking entrance retain traffic beside green space', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.BUILTUP);
  const area = (id, cls, ring) => ({ id, cls, rings: [Float32Array.from(ring)] });
  const way = (id, cls, points, surface = SURF.ASPHALT, flags = 0) => ({
    id, cls, surface, flags, layer: 0, width: 4, lanes: 1,
    pts: Float32Array.from(points), z: new Float32Array(points.length / 2),
  });
  tile.areas.push(area(20, AREA.PARK, [100, 100, 300, 100, 300, 300, 100, 300]),
    area(21, AREA.PARKING, [118, 195, 141, 195, 141, 206, 118, 206]));
  tile.roads.push(
    way(1, ROAD.SERVICE, [80, 140, 320, 140]),
    way(2, ROAD.SERVICE, [80, 200, 125, 200]),
    way(3, ROAD.SERVICE, [80, 255, 98.8, 255]),
    way(4, ROAD.FOOTWAY, [98.8, 255, 140, 255]),
    way(5, ROAD.PEDESTRIAN, [105, 235, 160, 235]),
    way(6, ROAD.PATH, [105, 245, 160, 245]),
    way(7, ROAD.CYCLEWAY, [105, 265, 160, 265]),
    way(8, ROAD.RESIDENTIAL, [80, 315, 160, 315], SURF.GRASS, RF.SIDEWALK_LEFT),
    way(9, ROAD.SERVICE, [80, 335, 160, 335]),
  );
  const graph = new LifeGraph();
  graph.add('test', build(tile).data);
  const { driving, walking } = graph.tiles.get('test');
  assert.deepEqual([...new Set(driving.map(l => l.path.source))], [1, 2, 9]);
  assert.deepEqual([...new Set(walking.filter(l => l.path.source).map(l => l.path.source))], [4, 5, 6, 8]);
});

test('Lugarinho keeps the lawn clear while Ramalde retains mapped road traffic', { skip }, async t => {
  const tile = tileReader('data/tiles-v10')(0, -82, 325);
  const park = tile.areas.find(a => a.id === 1548474824);
  assert.equal(park.cls, AREA.PARK);
  assert.equal(tile.roads.find(r => r.id === driveway).cls, ROAD.SERVICE);
  assert.equal(tile.roads.find(r => r.id === sidewalk).cls, ROAD.FOOTWAY);
  const onLawn = ({ e, n }) => insidePolygon(park.rings, e - tile.originX, n - tile.originY);
  const [e, n] = project(0, lugarinho.lon, lugarinho.lat);
  assert.ok(onLawn({ e, n }));
  const probe = await makeClientProbe(root, LINEAR_THREE);
  await probe(lugarinho, false, ({ life }) => {
    const graph = life.simulation.graph.tiles.get('0/0/-82/325');
    assert.ok(graph.walking.some(lane => lane.path.source === sidewalk));
    assert.ok(graph.driving.some(lane => lane.path.source === ruaFernandoCabral));
    const sightings = [], checked = new Set();
    let parkedOnLawn = 0;
    for (let i = 0; i < 80; i++) {
      life.update(.25);
      const scene = published(life);
      for (const car of life.simulation.vehicles) {
        if (!car.lane.live || car.ended || Math.hypot(car.at.e - life.ctx.player.e, car.at.n - life.ctx.player.n) > 85) continue;
        const { lane, s, speed, advance } = car, model = roadSkin(car);
        const at = sampleLane(lane, s + Math.min(advance ?? 0, speed * life.simulation.remainder));
        const instance = nearbyPublished(scene, at, p => !p.parked && p.model.split('@')[0] === model);
        if (!instance) continue;
        checked.add(car.seed);
        const wheels = wheelContacts({ ...instance, model }).filter(onLawn);
        if (wheels.length || onLawn(instance)) sightings.push({
          way: lane.path.source, seed: car.seed, second: life.elapsed, direction: lane.dir, distance: s,
          e: instance.e, n: instance.n, wheels,
        });
      }
      if (i === 0) parkedOnLawn = scene.filter(p => p.parked && isCarBody(p.model.split('@')[0]) &&
        (onLawn(p) || wheelContacts(p).some(onLawn))).length;
    }
    t.diagnostic(JSON.stringify({ checked: checked.size, parkedOnLawn, sightings: sightings.slice(0, 3) }));
    assert.ok(checked.size > 0, 'no moving road vehicles were tested');
    assert.equal(sightings.length, 0, 'a visible moving car entered the mapped park');
    assert.equal(parkedOnLawn, 0, 'a parked car entered the mapped park');
    assert.ok(!graph.driving.some(lane => lane.path.source === driveway || lane.path.source === sidewalk));
  });
  await probe(exercito, false, ({ life }) => {
    const { e, n } = life.ctx.player;
    assert.ok(!onLawn({ e, n }));
    assert.ok(life.simulation.vehicles.some(car => car.lane.path.source === 193149514 &&
      Math.hypot(car.at.e - e, car.at.n - n) < 40));
    assert.ok(published(life).some(p => !p.parked && isCarBody(p.model.split('@')[0]) &&
      Math.hypot(p.e - e, p.n - n) < 65));
  });
});
