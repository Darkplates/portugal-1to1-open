import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';
import { AREA, LC, PT, RF, ROAD } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { createMaterialRegistry, loadPlugins } from '../../client/engine/plugins.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { build, WALK } from '../../client/life/build.js';
import { demoServices, demoTile } from '../../client/life/demo.js';
import { LifeGraph, sampleLane, samplePath } from '../../client/life/graph.js';
import { LifeModels } from '../../client/life/models.js';
import { createLifePlugin } from '../../client/life/plugin.js';
import sourceRoutes from '../../client/life/routes.generated.js';
import { idmAcceleration, intensityAt, LifeSimulation, QUALITY, signalAllows, VEHICLES } from '../../client/life/simulation.js';
import { collectTransit, CONSISTS, createPath, createService, decodePath, localServiceSeconds } from '../../client/life/transit.js';
import { Group, THREE } from './three.mjs';
import './wave6.js';

const road = (id, array, flags = 0, cls = ROAD.RESIDENTIAL, layer = 0) => ({
  id, cls, width: 7, lanes: 2, flags, layer, pts: new Float32Array(array),
  z: new Float32Array(array.length / 2),
});

test('worker output is an L0-only transferable payload in the production adapter', async () => {
  const tile = demoTile(-1, -1, false);
  const request = { zone: 0, level: 0, x: -1, y: -1, key: '0/0/-1/-1' };
  const payload = await buildTilePayload(request, tile, { plugins: { life: build } });
  const data = payload.plugins.life;
  assert.equal(data.originX, -512);
  assert.ok(data.edges.length && data.nodes.length);
  assert.equal(data.edges.length / 6, data.ids.length);
  assert.equal(data.ids.length * 4, data.attrs.length);
  for (const array of [data.nodes, data.nodeMeta, data.edges, data.coords, data.attrs, data.plazas, data.ids]) {
    assert.ok(ArrayBuffer.isView(array));
    assert.ok(transferables(payload).includes(array.buffer));
  }
  assert.deepEqual(build(emptyTile(0, 1, -1, 0)), {});
  assert.equal(build(emptyTile(0, 0, -1, 0)).data.edges.length, 0);
});

test('lane centre is on the right, one-way keeps forward lanes, and tile seams stitch by zone and grade', () => {
  const west = emptyTile(0, 0, -1, -1), east = emptyTile(0, 0, 0, -1);
  west.roads.push(road(1, [400, 121, 512, 122]));
  east.roads.push(road(1, [0, 122, 95, 122]), road(2, [0, 122, 143, 125], RF.ONEWAY, ROAD.PRIMARY, 1));
  const graph = new LifeGraph();
  graph.add('west', build(west).data);
  graph.add('east', build(east).data);
  const westLane = graph.tiles.get('west').driving.find(lane => lane.dir === 1 && lane.to.e === 0);
  const eastLane = graph.tiles.get('east').driving.find(lane => lane.path.source === 1 && lane.dir === 1);
  assert.strictEqual(westLane.to, eastLane.from);
  assert.ok(westLane.to.driving.has(eastLane));
  const oneWay = graph.tiles.get('east').driving.filter(lane => lane.path.source === 2);
  assert.deepEqual(oneWay.map(lane => lane.dir), [1, 1]);
  assert.notStrictEqual(oneWay[0].from, westLane.to);
  const direction = sampleLane(eastLane, 40);
  const reverse = sampleLane(graph.tiles.get('east').driving.find(lane => lane.path.source === 1 && lane.dir === -1), 40);
  assert.ok(direction.n < -390 && reverse.n > -390);
  graph.remove('east');
  assert.ok(!eastLane.live && westLane.live && !westLane.to.driving.has(eastLane));
  graph.clear();
  assert.equal(graph.nodes.size + graph.tiles.size + graph.edges.size, 0);
});

test('maps signals onto shared junctions and splits invalid geometry without bridging gaps', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.roads.push(road(1, [0, 64, 64, 64, 128, 64]),
    road(2, [64, 1, 64, 64, 64, 128], RF.ONEWAY),
    road(3, [0, 32, 4, 33, NaN, 33, 7, 33, 9, 33]),
    road(4, [4, 0, 4, 90], RF.TUNNEL));
  tile.points.push({ kind: PT.TRAFFIC_SIGNALS, x: 65, y: 62 });
  const graph = new LifeGraph();
  graph.add('a', build(tile).data);
  const node = [...graph.nodes.values()].find(n => n.e === 64 && n.n === 64);
  assert.equal(node.signals, 1);
  assert.equal(new Set([...node.driving].map(lane => lane.path.source)).size, 2);
  assert.equal([...graph.edges.values()].filter(edge => edge.path.source === 3).length, 2);
  assert.equal([...graph.edges.values()].filter(edge => edge.path.source === 4).length, 0);
  assert.ok([...graph.edges.values()].every(edge => edge.path.points.every(Number.isFinite)));
  assert.equal(signalAllows(node, 1, 0, 10), !signalAllows(node, 1, 0, 40));
});

test('sidewalk side, mapped footways and plaza paths respect holes and respond to local POIs', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.roads.push(road(1, [64, 32, 188, 32], RF.SIDEWALK_RIGHT),
    road(2, [72, 39, 68, 87], 0, ROAD.FOOTWAY));
  const near = build(tile).data.attrs[3];
  for (let i = 0; i < 9; i++) tile.points.push({ kind: PT.POI_SHOP, x: 127, y: 31 });
  tile.areas.push({ id: 8, cls: AREA.PLAZA, rings: [
    new Float32Array([82,82,210,82,210,210,82,210]),
    new Float32Array([113,113,113,171,174,171,174,113]),
  ] });
  const data = build(tile).data;
  assert.equal(data.attrs[2], WALK.RIGHT);
  assert.equal(data.attrs[6], WALK.CENTRE);
  assert.ok(data.attrs[3] > near && data.plazas.length > 10 * 7);
  for (let i = 0; i < data.plazas.length; i += 7) {
    for (let j = 0; j <= 10; j++) {
      const e = data.plazas[i] + (data.plazas[i + 3] - data.plazas[i]) * j / 10;
      const n = data.plazas[i + 1] + (data.plazas[i + 4] - data.plazas[i + 1]) * j / 10;
      assert.ok(e > 82 && e < 210 && n > 82 && n < 210);
      assert.ok(!(e > 113 && e < 174 && n > 113 && n < 171));
    }
  }
});

test('IDM responds to a slow leader and vehicles stop at red lights and proceed at green', () => {
  assert.ok(idmAcceleration(8, 14) > 0);
  assert.ok(idmAcceleration(12, 14, 16, 3) < idmAcceleration(12, 14, 16, 11));
  assert.ok(idmAcceleration(1, 14, 0.4, 0) < 0);
  const tile = emptyTile(0, 0, 0, 0);
  tile.roads.push(road(100, [0, 100, 100, 100, 200, 100], RF.ONEWAY, ROAD.PRIMARY, 0),
    road(200, [100, 0, 100, 100, 100, 200], RF.ONEWAY, ROAD.PRIMARY, 0));
  tile.points.push({ kind: PT.TRAFFIC_SIGNALS, x: 100, y: 100 });
  const sim = new LifeSimulation(), player = { zone: 0, e: 100, n: 100 };
  sim.graph.add('a', build(tile).data);
  sim.update(0, player);
  sim.refreshAt = Infinity;
  const lane = sim.graph.tiles.get('a').driving.find(lane => lane.path.source === 100 && lane.to.signals);
  sim.populate({ driving: [{ lane, seed: 1, s: 76 }], walking: [] }, 1, 0, 9);
  const car = sim.vehicles[0];
  const red = Array.from({ length: 60 }, (_, i) => i).find(clock => !signalAllows(lane.to, 1, 0, clock));
  const green = Array.from({ length: 60 }, (_, i) => i).find(clock => signalAllows(lane.to, 1, 0, clock));
  for (let i = 0; i < 144; i++) sim.update(1 / 12, player, { hour: 9, clock: red });
  assert.equal(car.lane, lane);
  assert.ok(car.s > 90 && car.s < 98 && car.speed < 0.4);
  for (let i = 0; i < 120; i++) sim.update(1 / 12, player, { hour: 9, clock: green });
  assert.notEqual(car.lane, lane);
});

test('a same-height bridge approach changes layer and a coincident lower road stays disconnected', () => {
  const tile = emptyTile(0, 0, 0, 0);
  const bridge = road(2, [100, 100, 200, 100], RF.BRIDGE | RF.ONEWAY, ROAD.PRIMARY, 1);
  bridge.z.fill(0.35);
  const lower = road(3, [100, 100, 180, 100], RF.BRIDGE | RF.ONEWAY, ROAD.PRIMARY, -1);
  lower.z.fill(-4);
  tile.roads.push(road(1, [0, 100, 100, 100], RF.ONEWAY, ROAD.PRIMARY), bridge, lower);
  for (const r of tile.roads) r.lanes = 1;
  const sim = new LifeSimulation(), player = { zone: 0, e: 100, n: 100 };
  sim.graph.add('a', build(tile).data);
  sim.update(0, player);
  sim.refreshAt = Infinity;
  const lane = sim.graph.tiles.get('a').driving.find(lane => lane.path.source === 1);
  sim.populate({ driving: [{ lane, seed: 1, s: 83 }], walking: [] }, 1, 0, 9);
  for (let i = 0; i < 50; i++) sim.update(1 / 12, player, { hour: 9, clock: 10 });
  assert.equal(sim.vehicles[0]?.lane.path.source, 2);
});

test('crowd and traffic are fixed-step reproducible, obey quality caps and clear on region change', () => {
  const player = { zone: 0, e: 256, n: 256 }, options = { quality: 'high', traffic: 2, crowd: 2, clock: 54000, hour: 15 };
  const data = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) data.push([x + '/' + y, build(demoTile(x, y, false)).data]);
  const a = new LifeSimulation(), b = new LifeSimulation();
  for (const [key, tile] of data) a.graph.add(key, tile);
  for (const [key, tile] of [...data].reverse()) b.graph.add(key, tile);
  for (let i = 0; i < 48; i++) a.update(1 / 12, player, options);
  for (let i = 0; i < 96; i++) b.update(1 / 24, player, options);
  assert.ok(a.vehicles.length >= 100 && a.vehicles.length <= QUALITY.high.vehicles);
  assert.ok(a.walkers.length >= 600 && a.walkers.length <= QUALITY.high.walkers);
  assert.ok(a.walkers.some(walker => walker.lane.plaza));
  const snapshot = sim => [sim.vehicles, sim.walkers].map(list => list.map(agent => [agent.seed, agent.s, agent.lane.id]));
  assert.deepEqual(snapshot(a), snapshot(b));
  assert.ok(intensityAt(2, true) < intensityAt(16, true) / 3);
  assert.ok(intensityAt(3) < intensityAt(8) / 3);
  a.update(1 / 12, player, { ...options, quality: 'low' });
  assert.ok(a.vehicles.length <= 45 && a.walkers.length <= 140);
  a.update(1 / 12, { ...player, zone: 1 }, options);
  assert.deepEqual([a.vehicles.length, a.walkers.length], [0, 0]);
});

test('departure positions match at the same clock, stops dwell, and hidden tunnels cull their units', () => {
  const base = 20500 * 86400;
  const spec = { id: 'TEST', zone: 0, model: 'tram', hours: [8, 26], every: 2, speed: 8, dwell: 24 };
  const path = createPath(new Float64Array([0,0,2,100,0,2,200,0,3,300,0,3]), [[100, 'Test Stop']],
    new Uint8Array([0, 0, 1, 1]));
  const service = createService(spec, [path]), player = { zone: 0, e: 10, n: 0 };
  let dwelled, moved;
  for (let t = base + 9 * 3600; t < base + 9 * 3600 + 300; t++) {
    const poses = collectTransit([service], t, player, 350);
    for (const pose of poses) {
      assert.ok(pose.at.e < 200);
      if (pose.stop) { assert.equal(pose.at.e, 100); assert.equal(pose.speed, 0); dwelled = { pose, t }; }
      if (pose.speed > 0) moved = true;
    }
  }
  assert.ok(dwelled.pose.bellAt <= dwelled.t && moved);
  const another = collectTransit([service], dwelled.t, { ...player, e: 155 }, 350);
  assert.deepEqual(another.find(p => p.id === dwelled.pose.id), dwelled.pose);
  assert.ok(collectTransit([service], base + 3600 + 20, player, 350).length > 0);
  assert.equal(collectTransit([service], base + 3600 * 4, player, 350).length, 0);
  assert.equal(localServiceSeconds(Date.UTC(2026, 5, 21, 12) / 1000), Date.UTC(2026, 5, 21, 13) / 1000);
  assert.equal(localServiceSeconds(Date.UTC(2026, 0, 1, 12) / 1000, 'Atlantic/Azores'), Date.UTC(2026, 0, 1, 11) / 1000);
});

test('national route paths contain mapped guides, visible Porto bridge track and Lisbon surface masks', () => {
  assert.equal(sourceRoutes.length, 34);
  for (const route of sourceRoutes) {
    for (const encoded of route.paths) {
      const path = decodePath(encoded);
      assert.ok(path.points.every(Number.isFinite));
      assert.ok(Math.abs(path.length - encoded.metres) <= 1);
      assert.ok(path.stops.every(([d]) => d > 0 && d < path.length));
      if (!route.water) assert.ok(encoded.guides.length);
    }
  }
  const routeById = id => sourceRoutes.find(route => route.id === id);
  for (const id of ['12E', '15E', '18E', '24E', '25E', '28E']) assert.ok(routeById(id).paths[0].stops.length > 5);
  assert.ok(routeById('Trafaria').paths[0].stops.some(([, name]) => name === 'Porto Brandão'));
  const bridge = routeById('Porto-D').paths;
  assert.ok(bridge[0].guides.includes(165660757) && bridge[1].guides.includes(31572985));
  const [e, n] = project(0, -8.60951, 41.14019);
  const metro = createService(routeById('Porto-D'), bridge.map(decodePath));
  let atDeck = false;
  for (let t = 54000; t < 55200; t++) {
    const poses = collectTransit([metro], t, { zone: 0, e, n }, 50);
    if (poses.some(pose => pose.at.h > 55 && pose.at.h < 68)) { atDeck = true; break; }
  }
  assert.ok(atDeck);
  assert.ok(decodePath(routeById('Lisbon-Amarela').paths[0]).hidden.some(flag => flag === 1));
  assert.ok(decodePath(routeById('Lisbon-Amarela').paths[0]).hidden.some(flag => flag === 0));
  assert.ok(decodePath(routeById('Aveiro-Moliceiro').paths[0]).length > 900);
  const gloria = routeById('Gloria');
  const cable = createService(gloria, gloria.paths.map(decodePath));
  const [gE, gN] = project(0, -9.14332, 38.71518);
  let paired = false;
  for (let t = 54000; t < 54800; t++) {
    const poses = collectTransit([cable], t, { zone: 0, e: gE, n: gN }, 200);
    if (poses.length !== 2) continue;
    assert.ok(Math.hypot(poses[0].at.e - poses[1].at.e, poses[0].at.n - poses[1].at.n) > 2);
    paired = true;
    break;
  }
  assert.ok(paired);
});

const sampleTile = 'data/tiles-lisbon/0/0/-172/-207.bin.gz';
test('real Lisbon tile builds a navigable graph and stops align to a scheduled 28E track', {
  skip: !existsSync(sampleTile) && 'Lisbon terrain-backed bake is absent',
}, () => {
  const tile = decodeTile(gunzipSync(readFileSync(sampleTile)));
  const { data } = build(tile);
  const graph = new LifeGraph();
  graph.add('lisbon', data);
  assert.ok(graph.edges.size > 200 && graph.tiles.get('lisbon').walking.length > 100);
  const route = sourceRoutes.find(({ id }) => id === '28E');
  const path = decodePath(route.paths[0]);
  let matched = 0;
  for (const [d] of path.stops) {
    const at = samplePath(path, d);
    if (tile.points.some(p => p.kind === PT.TRAM_STOP &&
      Math.hypot(tile.originX + p.x - at.e, tile.originY + p.y - at.n) < 11)) matched++;
  }
  assert.ok(matched >= 2, matched + ' stops found');
});

test('procedural vehicle and crowd geometry, instance buffers, shader injection and disposal', () => {
  const scene = new Group(), origin = new FloatingOrigin(-10, -20);
  const wetness = { value: 0.3 }, night = { value: 1 };
  const models = new LifeModels({ THREE, scene, origin, uniforms: { uWetness: wetness, uNight: night } });
  models.begin();
  const names = [...Object.keys(VEHICLES), ...Object.values(CONSISTS).flatMap(({ front, middle }) => [front, middle]),
    'tram', 'funicular', 'ferry', 'catamaran', 'rabelo', 'moliceiro', 'walkerNear', 'walkerFar'];
  for (const model of names) models.put(model, { e: -2, n: -3, h: 2 }, 0, 0, 1, 0.4, 1.1);
  models.end();
  assert.equal(scene.children[0].children.length, names.length);
  const batches = [...models.batches.values()];
  for (const { mesh } of batches) {
    assert.equal(mesh.count, 1);
    assert.equal(mesh.instanceMatrix.ranges[0][1], 16);
    assert.deepEqual(mesh.positions[0], [8, mesh.name.includes('walker') ? 2.022 : 2.067, -17]);
  }
  const near = models.batches.get('walkerNear'), far = models.batches.get('walkerFar');
  assert.ok(near.mesh.geometry.attributes.position.count > far.mesh.geometry.attributes.position.count);
  for (const material of [models.roadMaterial, models.walkMaterial]) {
    const shader = { uniforms: {},
      vertexShader: '#include <common>\n#include <color_vertex>\n#include <beginnormal_vertex>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>' };
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.lifeWetness, wetness);
    assert.equal(shader.uniforms.lifeNight, night);
    assert.match(shader.vertexShader, /vColor\.xyz \*= .*instanceColor/);
    if (material === models.walkMaterial) {
      assert.match(shader.vertexShader, /lifeRotate\(transformed - lifePivot/);
      assert.match(shader.fragmentShader, /smoothstep\(-0.005, 0.005, vLifeSkinCut\)/);
    } else {
      assert.match(shader.fragmentShader, /totalEmissiveRadiance \+=/);
    }
  }
  models.dispose();
  assert.equal(scene.children.length, 0);
  assert.ok(batches.every(({ mesh }) => mesh.disposed && mesh.geometry.disposed));
  assert.ok(models.roadMaterial.disposed && models.walkMaterial.disposed);
});

test('W26 loader starts the life plugin, dispatches tile changes and exposes scheduled trams for audio', async () => {
  const ctx = { THREE, scene: new Group(), origin: new FloatingOrigin(256, 256),
    player: { zone: 0, e: 256, n: 256 },
    settings: { date: new Date('2026-06-21T14:00:00Z'), timeScale: 1, quality: 'medium' },
    uniforms: {}, events: new EventTarget(), services: { materials: createMaterialRegistry() } };
  const plugin = createLifePlugin({ routes: demoServices() });
  const manager = await loadPlugins(ctx, { ids: ['life'], importer: async () => ({ default: plugin }),
    warn: (_, __, error) => assert.fail(error) });
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) {
    const data = build(demoTile(x, y, false)).data;
    manager.onTileAdded(x + '/' + y, new Group(), { plugins: { life: data } });
  }
  assert.ok(manager.has('life'));
  for (let i = 0; i < 36; i++) {
    ctx.settings.date.setTime(ctx.settings.date.getTime() + 100);
    manager.update(0.1);
  }
  const runtime = ctx.services.life, { vehicles, walkers, transit, draws } = runtime.stats();
  assert.ok(vehicles && walkers && transit && draws);
  const nearby = runtime.getNearbyTrams(0, 256, 256, 600);
  assert.ok(nearby.length > 0 && nearby.every(tram => Number.isFinite(tram.e + tram.n + tram.h)));
  assert.ok((await manager.selftest()).ok);
  manager.onTileRemoved('0/0');
  manager.update(0.1);
  assert.equal(runtime.stats().tiles, 8);
  manager.dispose();
  assert.equal(ctx.scene.children.length, 0);
  assert.equal(ctx.services.life, undefined);
});
