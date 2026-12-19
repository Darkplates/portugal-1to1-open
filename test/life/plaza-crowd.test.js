import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { AREA, PT, ROAD } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { collector, piece, preset } from '../../client/decor/batches.js';
import { build } from '../../client/life/build.js';
import { LifeGraph, sampleLane, sampleWalkLane } from '../../client/life/graph.js';
import { crowdWeatherInput, replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { inspectPlazaCrowd, plazaCrowdViews, plazaReplayInput, plazaReport } from '../../client/life/measure-plaza-crowds.mjs';
import { perimeterPortals } from '../../client/life/plaza-crowd.js';
import { LifeSimulation, plazaActivity, plazaBudget, plazaCapacity, QUALITY } from '../../client/life/simulation.js';
import { terraceSeats } from '../../client/life/terrace-seats.js';
import { fitDecor } from '../../client/decor/placement.js';
import { placeTerrace } from '../../client/decor/terrace.js';
import { auditPlazaHeights, plazaHeightSites } from '../../client/life/tools/w214-probes/heights.mjs';

const rectangle = (x, y, w, h) => Float32Array.of(x, y, x + w, y, x + w, y + h, x, y + h);

function plazaFixture() {
  const tile = emptyTile(0, 0, -6, -7);
  tile.terrain.heights.fill(12);
  tile.areas.push({ id: 5, cls: AREA.PLAZA, name: 'Test square',
    rings: [rectangle(100, 100, 100, 72), rectangle(127, 124, 6, 12)] },
  { id: 6, cls: AREA.WATER, z: 12.3, rings: [rectangle(148, 105, 1, 41)] });
  tile.roads.push({ id: 10, cls: ROAD.PEDESTRIAN, width: 3, pts: Float32Array.of(60, 137, 101, 137) },
    { id: 11, cls: ROAD.PEDESTRIAN, width: 3, pts: Float32Array.of(199, 144, 230, 144) },
    { id: 12, cls: ROAD.RESIDENTIAL, width: 5, pts: Float32Array.of(80, 110, 210, 110) });
  tile.points.push({ id: 1, kind: PT.SUBWAY_ENTRANCE, x: 103, y: 145, z: 12 },
    { id: 2, kind: PT.POI_SHOP, x: 202, y: 155, z: 12 },
    { id: 3, kind: PT.BENCH, dir: 90, x: 192, y: 160, z: 12 },
    { id: 4, kind: PT.FOUNTAIN, x: 184, y: 157, z: 12 });
  return tile;
}

test('mapped plaza connects access points with reproducible crossings, clear of holes, water and traffic', () => {
  const tile = plazaFixture(), data = build(tile).data, [square] = data.squares;
  assert.deepEqual(build(tile).data.squares, data.squares);
  assert.ok(square.flows.length >= 5);
  assert.ok(square.flows.some(points => Math.hypot(points[3] - points[0], points[4] - points[1]) > 50));
  assert.ok(square.flows.some(points => points[0] < 111 || points[3] < 111), 'west access is represented');
  assert.ok(square.flows.some(points => points[0] > 193 || points[3] > 193), 'east access is represented');

  const graph = new LifeGraph();
  graph.add('test', structuredClone(data), undefined, tile.terrain);
  const lanes = graph.tiles.get('test').squares[0].lanes;
  assert.ok(lanes.some(lane => lane.onward.length > 1), 'crossings share an entrance and can continue through it');
  for (const lane of lanes) for (let d = 0; d < lane.path.length; d += .25) {
    for (const side of [-.65, 0, .65]) {
      const { e, n } = sampleWalkLane(lane, d, {}, side);
      const x = e - tile.originX, y = n - tile.originY;
      assert.ok(x > 100 && x < 200 && y > 100 && y < 172);
      assert.ok(x < 127 || x > 133 || y < 124 || y > 136, 'outside the plaza hole');
      assert.ok(x < 148 || x > 149 || y < 105 || y > 146, 'outside even a 1 m water strip');
      assert.ok(Math.abs(y - 110) >= 2.5, 'outside the carriageway');
    }
  }
  graph.remove('test');
  assert.ok(lanes.every(lane => !lane.live));
});

test('lingering groups use dry ground and safe model-backed seating', () => {
  const tile = plazaFixture(), data = build(tile).data, [square] = data.squares;
  const waiting = square.groups.find(group => group.kind === 'transit');
  assert.equal(waiting.anchor, 1);
  assert.equal(waiting.people.length, 2);
  const bench = square.groups.find(group => group.kind === 'bench');
  const fountain = square.groups.find(group => group.kind === 'fountain');
  assert.equal(bench.anchor, 3);
  assert.equal(bench.people[0].yaw, -Math.PI / 2);
  assert.ok(bench.people[0].seat > .46 && bench.people[0].seat < .52);
  assert.ok(fountain.people[0].seat > .59 && fountain.people[0].seat < .65);
  for (const { people } of square.groups) for (const { x, y, z } of people) {
    assert.ok(x < 148 || x > 149 || y < 105 || y > 146);
    assert.ok(Math.abs(y - 110) > 2.5);
    assert.equal(z, 12);
  }
  const sim = new LifeSimulation(), player = { zone: 0, e: tile.originX + 122, n: tile.originY + 139 };
  sim.graph.add('test', data, undefined, tile.terrain);
  const settings = { quality: 'low', hour: 17, month: 5, weekday: 5, traffic: 0 };
  for (let i = 0; i < 36; i++) sim.update(1 / 12, player, settings);
  assert.ok(sim.walkers.some(w => w.lane.square && w.pair !== undefined));
  assert.ok(sim.squareGuests.some(guest => guest.kind !== 'transit'));
  assert.ok(sim.walkers.length + sim.squareGuests.length <= QUALITY.low.walkers);
  for (let i = 0; i < 12; i++) sim.update(1 / 12, player, { ...settings, outdoor: false, weather: { rain: .63 } });
  assert.ok(sim.squareGuests.every(guest => guest.kind === 'transit'));
  sim.graph.remove('test');
  sim.update(.5, player, settings);
  assert.equal(sim.walkers.length + sim.squareGuests.length, 0);
});

test('square activity follows season, weekday transit, civil hour and rain', () => {
  assert.ok(plazaActivity(3, 5, 5, 4, 0) < .02);
  assert.ok(plazaActivity(9, 5, 5, 4, 0) > plazaActivity(9, 0, 5, 4, 0));
  assert.ok(plazaActivity(17, 5, 5, 4, 0) > plazaActivity(17, 5, 12, 4, 0));
  assert.ok(plazaActivity(17, 5, 5, 4, .63) < .45 * plazaActivity(17, 5, 5, 4, 0));
});

test('Old plaza bus pairs contribute ordinary walkers on existing flows', () => {
  const tile = plazaFixture();
  tile.points[0].kind = PT.BUS_STOP;
  const data = build(tile).data, [square] = data.squares;
  assert.deepEqual(square, build(tile).data.squares[0]);
  assert.ok(square.groups.some(g => g.anchor === 1 && g.kind === 'bus-approach'));
  const sim = new LifeSimulation(), player = { zone: 0, e: tile.originX + 122, n: tile.originY + 139 };
  sim.graph.add('test', data, undefined, tile.terrain);
  const settings = { quality: 'low', hour: 17, month: 5, weekday: 5, traffic: 0 };
  for (let i = 0; i < 36; i++) sim.update(1 / 12, player, settings);
  assert.ok(sim.walkers.some(w => w.transitApproach && w.lane.square));
  assert.ok(!sim.squareGuests.some(g => g.kind === 'bus-approach' || g.kind === 'transit'));
});

test('terrace seating fits an existing Decor table and both chairs at the rendered coordinates', () => {
  const out = collector(preset('high')), anchor = { x: 118.45, y: 151.09, h: 12, yaw: .82 };
  const table = piece(anchor, 'cylinder', 0, .72, 0, .86, .06, .86, 0);
  const left = piece(anchor, 'box', -.59, .43, 0, .34, .06, .36, 0);
  const right = piece(anchor, 'box', .59, .43, 0, .34, .06, .36, 0);
  out.add('terrace', [table, left, right]);
  out.add('other', [piece({ ...anchor, x: 124 }, 'cylinder', 0, .72, 0, .86, .06, .86, 0)]);
  const seats = terraceSeats(out.finish(), 'high');
  assert.equal(seats.length, 1);
  for (const pose of seats[0].people) {
    assert.ok(Math.abs(pose.z - 12) < .00001);
    assert.ok(Math.abs(Math.hypot(pose.x - anchor.x, pose.y - anchor.y) - .59) < .00001);
    assert.ok(-Math.sin(pose.yaw) * (anchor.x - pose.x) + Math.cos(pose.yaw) * (anchor.y - pose.y) > .589);
    assert.equal(pose.seat, .46);
  }
});

test('terrace guests inherit the rendered chair bases and never use a rejected table group', () => {
  const out = collector(preset('high'));
  placeTerrace({ ground: () => 10 }, out, { x: 200, y: 120, h: 10, yaw: .82 }, 0x254942, true);
  const data = out.finish();
  const surface = (x, y) => 11 + (x - 200) * .12 + (y - 120) * .07;
  const fitted = fitDecor(data, surface);
  const [terrace] = terraceSeats(fitted, 'high');
  assert.equal(terrace.reach, 360); // Rebased to quality-budgets policy (W355 tiers1)
  assert.equal(terrace.people.length, 2);
  for (const pose of terrace.people) {
    assert.ok(pose.z > surface(pose.x, pose.y));
    assert.ok(pose.z - surface(pose.x, pose.y) < .04);
    assert.ok(Math.abs(Math.hypot(pose.x - 200, pose.y - 120) - .59) < 1e-8);
    assert.equal(pose.seat, .46);
  }
  assert.deepEqual(terraceSeats(fitDecor(data, surface, () => false), 'high'), []);
});

test('v10 Rossio fills the eye-level crossings at 17:00 and thins moving turnout in rain', {
  skip: !existsSync('data/tiles-v10/0/0/-171/-206.bin.gz') && 'The v10 Rossio tile is unavailable',
}, async () => {
  const may = plazaCrowdViews.find(view => view.name === 'rossio-crowd-close');
  const winter = plazaCrowdViews.find(view => view.name === 'rossio-dec-clear');
  const counts = ({ visible }, keys, band) => keys.reduce((total, key) => total + (visible[key]?.[band] ?? 0), 0);
  const moving = ['crossing', 'local-area', 'sidewalk', 'footway'];
  const within70 = shot => counts(shot, moving, 'near') + counts(shot, moving, 'mid');
  async function shot(view, input) {
    const run = await replayCrowdWeather(view, input, { settleSeconds: 40, inspect: inspectPlazaCrowd });
    try { return run.snapshot; } finally { run.dispose(); }
  }
  const summerInput = await crowdWeatherInput(may, undefined, { radius: 760, includeDecor: true });
  const spring = await shot({ ...may, weather: 'clear_nortada' }, summerInput);
  assert.ok(counts(spring, moving, 'near') >= 8);
  assert.ok(within70(spring) >= 25 && within70(spring) <= 120, `spring count: ${within70(spring)}`); // Rebased to quality-budgets policy (W355 tiers1)
  const night = await shot({ ...may, time: 3, weather: 'clear_nortada' }, summerInput);
  assert.ok(within70(night) <= 5, `night count: ${within70(night)}`);
  const winterInput = await crowdWeatherInput(winter, undefined, { radius: 760, includeDecor: true });
  const dry = await shot(winter, winterInput);
  const rain = await shot({ ...winter, weather: 'atlantic_front' }, winterInput);
  const ratio = within70(rain) / within70(dry);
  assert.ok(ratio >= .18 && ratio <= .47, `retained ${within70(rain)} of ${within70(dry)} moving walkers`);
  assert.ok(rain.umbrellas.near + rain.umbrellas.mid > within70(rain) / 2);
});

test('perimeter portals are spaced by arc length around irregular edges', () => {
  const ring = Float32Array.of(0, 0, 10, 0, 100, 0, 100, 4, 100, 80, 0, 80);
  const portals = perimeterPortals(ring);
  const gaps = portals.map(({ arc }, i) => (portals[(i + 1) % portals.length].arc - arc + 360) % 360);
  assert.ok(Math.max(...gaps) <= 2 * 360 / portals.length);
  assert.ok(portals.some(p => p.x === 0) && portals.some(p => p.x === 100));
  assert.ok(portals.some(p => p.y === 0) && portals.some(p => p.y === 80));
});

function openSquare(tile, id, x, y, w, h) {
  tile.terrain.heights.fill(12);
  tile.areas.push({ id, cls: AREA.PLAZA, name: 'Test square', rings: [rectangle(x, y, w, h)] });
  tile.points.push(
    { id: id * 10 + 1, kind: PT.POI_SHOP, x: x + .2 * w, y: y + .3 * h },
    { id: id * 10 + 2, kind: PT.POI_SHOP, x: x + .7 * w, y: y + .6 * h },
  );
}

test('a plaza mapped as a quay follows its raised platform within the deck footprint', () => {
  const tile = emptyTile(0, 0, 0, 0);
  openSquare(tile, 5, 100, 100, 100, 100);
  Object.assign(tile.areas[0], { z: 12, tags: { man_made: 'quay' } });
  tile.areas.push({ id: 6, cls: AREA.WATER, z: 12.45, rings: [rectangle(95, 150, 20, 70)] });
  const { data } = build(tile), [square] = data.squares;
  const deckHeight = 12.45 + 1; // Ground's mapped masonry quay freeboard.
  assert.ok(square.flows.length > 0);
  for (const flow of square.flows) {
    for (let i = 2; i < flow.length; i += 3) assert.ok(Math.abs(flow[i] - deckHeight) < 1e-5);
  }
  const graph = new LifeGraph();
  graph.add('quay', structuredClone(data), () => 30, tile.terrain);
  const [lane] = graph.tiles.get('quay').squares[0].lanes;
  assert.ok(Math.abs(sampleLane(lane, lane.path.length / 2).h - deckHeight) < 1e-5);
  assert.equal(lane.path.surface(90, 130, deckHeight), 12);
});

test('minor carriageways have transverse gates and primary roads need evidence of a crossing', () => {
  const tile = emptyTile(0, 0, 0, 0);
  openSquare(tile, 5, 100, 100, 115, 115);
  const road = { id: 33, cls: ROAD.SERVICE, width: 5, pts: Float32Array.of(75, 156, 140, 156, 230, 156) };
  tile.roads.push(road);
  const [service] = build(tile).data.squares;
  assert.ok(service.gates.flat().length > 0);
  for (const [i, points] of service.flows.entries()) {
    const [x, y, , ex, ey] = points;
    if ((y - 156) * (ey - 156) >= 0) {
      assert.ok(Math.min(Math.abs(y - 156), Math.abs(ey - 156)) >= 2.8);
      continue;
    }
    assert.ok(Math.abs(ey - y) >= Math.abs(ex - x));
    assert.equal(service.gates[i][0].id, road.id);
  }
  road.cls = ROAD.PRIMARY;
  const [main] = build(tile).data.squares;
  assert.ok(main.flows.every(([, y, , , ey]) => (y - 156) * (ey - 156) > 0));
  tile.roads.push({ id: 38, cls: ROAD.FOOTWAY, width: 1.8, pts: Float32Array.of(157, 151, 157, 161) });
  const [mapped] = build(tile).data.squares;
  assert.ok(mapped.gates.flat().length > 0, 'a mapped kerb-to-kerb footway allows a crossing');
  assert.ok(mapped.gates.flat().every(gate => Math.abs(gate.x - 157) <= 2));
});

test('a plaza walker holds at the kerb for a vehicle on the crossing way', () => {
  const tile = emptyTile(0, 0, 0, 0);
  openSquare(tile, 5, 100, 100, 110, 110);
  const road = { id: 33, cls: ROAD.LIVING_STREET, width: 5, pts: Float32Array.of(75, 156, 230, 156) };
  tile.roads.push(road);
  const sim = new LifeSimulation();
  sim.graph.add('test', structuredClone(build(tile).data), undefined, tile.terrain);
  const mapped = sim.graph.tiles.get('test'), player = { zone: 0, e: 150, n: 150 };
  sim.update(.09, player, { hour: 17, traffic: 0 });
  const lane = mapped.squares[0].lanes.find(lane => lane.gates?.length);
  const [gate] = lane.gates, kerb = gate.at - gate.reach, s = kerb - .01;
  const walker = { seed: 1, lane, s, lateral: 0, rest: 0, speed: 1.2, pace: 1.2, gait: 0, at: sampleWalkLane(lane, s) };
  sim.walkers.splice(0, sim.walkers.length, walker);
  const carLane = mapped.driving.find(lane => lane.dir === 1);
  const carS = gate.e - 75;
  sim.vehicles.push({ lane: carLane, s: carS, at: sampleLane(carLane, carS), size: 4, speed: 0, cruise: 0 });
  sim.squareRefreshAt = sim.refreshAt = Infinity;
  sim.update(1 / 12, player, { hour: 17, traffic: .02 });
  assert.equal(walker.s, kerb);
  assert.equal(walker.holdAt, kerb);
  sim.vehicles.length = 0;
  sim.update(1 / 12, player, { hour: 17, traffic: 0 });
  assert.ok(walker.s > kerb);
});

test('flow clearance fits between tree trunks and leaves room for lateral walking', () => {
  const tile = emptyTile(0, 0, 0, 0);
  openSquare(tile, 5, 100, 100, 100, 100);
  tile.points.push({ kind: PT.TREE, x: 150, y: 148.5 }, { kind: PT.TREE, x: 150, y: 151.5 });
  const [square] = build(tile).data.squares;
  let between = false;
  for (const [x, y, , ex, ey] of square.flows) {
    const dx = ex - x, dy = ey - y;
    for (const yTree of [148.5, 151.5]) {
      const t = Math.max(0, Math.min(1, ((150 - x) * dx + (yTree - y) * dy) / (dx * dx + dy * dy)));
      assert.ok(Math.hypot(x + t * dx - 150, y + t * dy - yTree) >= 1);
    }
    const t = (150 - x) / dx, at = y + t * dy;
    if (t > 0 && t < 1 && at > 148.5 && at < 151.5) between = true;
  }
  assert.ok(between);
});

test('all ten eligible squares are planned and the walking area excludes a garden', () => {
  const tile = emptyTile(0, 0, 0, 0);
  for (let i = 0; i < 10; i++) openSquare(tile, i + 1, 25 + i % 5 * 90, 60 + Math.floor(i / 5) * 90, 42, 42);
  tile.areas.push({ id: 20, cls: AREA.GARDEN, rings: [rectangle(41, 75, 16, 16)] });
  const data = build(tile).data;
  assert.equal(data.squares.length, 10);
  assert.ok(data.squares.find(square => square.id === 1).walkable < 42 ** 2 - 200);
  assert.deepEqual(structuredClone(data.squares), build(tile).data.squares);
});

test('square capacity is linear, split pieces share it, and competing squares thin together', () => {
  assert.equal(plazaCapacity(4000, 1.3, .7), 2 * plazaCapacity(2000, 1.3, .7));
  assert.equal(plazaCapacity(3000, 9, 1), 120);
  assert.equal(plazaBudget(1500, 'high'), 510);
  assert.equal(plazaBudget(750, 'high'), 255);
  assert.equal(plazaBudget(140, 'low'), 64);
  function populate(pieces, limit) {
    const sim = new LifeSimulation();
    for (const [tile, id, x, w] of pieces) {
      openSquare(tile, id, x, 100, w, 52);
      sim.graph.add(String(tile.x), build(tile).data, undefined, tile.terrain);
    }
    sim.populateSquares({ zone: 0, e: 512, n: 127 }, limit, 1, 17, { weekday: 5, month: 5 });
    const byId = new Map();
    for (const { lane } of [...sim.walkers, ...sim.squareGuests]) {
      const { source } = lane.path;
      byId.set(source, (byId.get(source) ?? 0) + 1);
    }
    return byId;
  }
  const west = () => emptyTile(0, 0, 0, 0), east = () => emptyTile(0, 0, 1, 0);
  const merged = populate([[west(), 5, 412, 100]], 150);
  const split = populate([[west(), 5, 462, 50], [east(), 5, 0, 50]], 150);
  assert.ok(Math.abs(split.get(5) - merged.get(5)) <= 1);
  const thinned = populate([[west(), 5, 456, 56], [east(), 6, 0, 56]], 20);
  assert.ok(thinned.get(5) >= 9 && thinned.get(6) >= 9);
  assert.ok(thinned.get(5) + thinned.get(6) <= 20);
});

test('v10 Comercio reaches its density and crossing coverage in the architect replay', {
  skip: !existsSync('data/tiles-v10/0/0/-171/-208.bin.gz') && 'The v10 Comercio tile is unavailable',
}, async () => {
  const view = plazaCrowdViews.find(view => view.name === 'comercio-arch');
  const input = await plazaReplayInput(view, undefined, { radius: 760, includeDecor: true });
  const options = { settleSeconds: 40, inspect(life, ...args) {
    const { visible } = inspectPlazaCrowd(life, ...args);
    const moving = ['crossing', 'local-area', 'sidewalk', 'footway']
      .reduce((sum, kind) => sum + (visible[kind]?.near ?? 0) + (visible[kind]?.mid ?? 0), 0);
    const [square] = plazaReport(life.simulation, input.polygons, input.player, [677181958]);
    return { square, moving };
  } };
  async function shot(day, weather) {
    const run = await replayCrowdWeather({ ...view, date: day, weather }, input, options);
    try { return run.snapshot; } finally { run.dispose(); }
  }
  const spring = await shot('2026-05-15', 'clear_nortada');
  assert.ok(spring.square.density >= 11 && spring.square.density <= 40, `density: ${spring.square.density}`);
  assert.ok(spring.square.cover >= .7, `cover: ${spring.square.cover}`);
  const dry = await shot('2026-12-10', 'clear_nortada');
  const wet = await shot('2026-12-10', 'atlantic_front');
  const ratio = wet.moving / dry.moving;
  assert.ok(ratio >= .18 && ratio <= .47, `rain retained ${wet.moving} of ${dry.moving} moving walkers`);
});

test('v10 Aliados plans both tile pieces and covers the central promenade', {
  skip: !existsSync('data/tiles-v10/0/0/-79/321.bin.gz') && 'The v10 Aliados tiles are unavailable',
}, async () => {
  const view = plazaCrowdViews.find(view => view.name === 'aliados-arch');
  const input = await plazaReplayInput(view, undefined, { radius: 140 });
  const simulation = new LifeSimulation();
  for (const payload of input.tiles) {
    simulation.graph.add(payload.key, payload.plugins.life);
  }
  const rows = plazaReport(simulation, input.polygons, input.player, [-3012011, -14169425]);
  const promenade = rows.find(row => row.id === -3012011);
  assert.ok(promenade.cover >= .8, `promenade cover: ${promenade.cover}`);
  const split = rows.find(row => row.id === -14169425);
  assert.deepEqual(split.pieces.filter(piece => piece.flows > 0).map(piece => piece.key).sort(),
    ['0/0/-79/320', '0/0/-79/321']);
});

for (const site of plazaHeightSites) {
  test(`v10 ${site.camera} crossing vertices and walking poses stay on the plaza surface`, {
    skip: site.tiles.some(key => !existsSync(`data/tiles-v10/0/0/${key}.bin.gz`)) && 'The v10 plaza tiles are unavailable',
  }, async t => {
    const { vertices, samples, vertex, live, pieces } = await auditPlazaHeights(site);
    assert.ok(vertices > 0 && samples > vertices, 'sampled crossing vertices and intermediate poses');
    for (const key of site.tiles) assert.ok(pieces.some(piece => piece.endsWith(`@0/0/${key}`)), `missing flows in ${key}`);
    for (const [kind, worst] of [['vertex', vertex], ['live pose', live]]) {
      assert.ok(Math.abs(worst.dz) <= .3, `${kind} exceeds 0.3 m: ${JSON.stringify(worst)}`);
    }
    t.diagnostic(`${vertices} vertices, ${samples} poses, maximum gap ${Math.max(Math.abs(vertex.dz), Math.abs(live.dz)).toFixed(5)} m`);
  });
}
