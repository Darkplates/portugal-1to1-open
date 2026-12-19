import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { ROAD, RF, TILE_SIZE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { bridgeDeckHeight, bridgeForLandmark, bridgeForLine, bridgeStation } from '../../client/landmarks/bridge-decks.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import { build as buildNorte } from '../../client/landmarks/norte/build.js';
import { build as buildLife } from '../../client/life/build.js';
import { LifeGraph, sampleLane } from '../../client/life/graph.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { waterfrontDecks } from '../../client/ground/decks.js';
import { bridgeRoadParts, ROAD_LIFT } from '../../client/ground/roads.js';
import { roadKind } from '../../client/ground/styles.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { bridgeCoordinates, bridgeTiles, trafficBridges } from '../landmarks/traffic-evidence.mjs';
import { clientReader } from './w354-r10-client.mjs';
import crossingViews from '../../tools/qa/cameras/polish-w341-r22.json' with { type: 'json' };

const file = (level, x, y) => 'data/tiles-v10/0/' + level + '/' + x + '/' + y + '.bin.gz';
const requireBake = { skip: !existsSync('data/tiles-v10/manifest.json') && 'The v10 bake is unavailable' };
const epsilon = 1e-4;
const read = clientReader();
const payloads = new Map();
async function payloadAt(level, x, y) {
  const key = [level, x, y].join('/');
  if (!payloads.has(key)) payloads.set(key, await read(x, y, level));
  return payloads.get(key);
}
function payloadFor(tile) { return payloadAt(tile.level, tile.x, tile.y); }

function stationSample(tile, line, coordinates, target) {
  for (let i = 1; i < line.z.length; i++) {
    const a = tile.originX + line.pts[2 * i - 2], b = tile.originY + line.pts[2 * i - 1];
    const c = tile.originX + line.pts[2 * i], d = tile.originY + line.pts[2 * i + 1];
    const [start] = coordinates.local(a, b), [end] = coordinates.local(c, d);
    if ((target - start) * (target - end) > 0 || start === end) continue;
    const t = (target - start) / (end - start);
    return { e: a + (c - a) * t, n: b + (d - b) * t, h: line.z[i - 1] + (line.z[i] - line.z[i - 1]) * t };
  }
}

function sampledLines(id, station, ids) {
  const frame = bridgeCoordinates(id), samples = [];
  for (const tile of bridgeTiles(id, 440)) for (const road of tile.roads) {
    if (!ids.includes(road.id) || road.flags & RF.TUNNEL) continue;
    const raw = stationSample(tile, road, frame, station);
    const line = profiledBridgeRoad(tile, road);
    if (!raw || !line) continue;
    const sample = stationSample(tile, line.road, frame, station);
    if (sample) samples.push({ tile, road, raw, sample });
  }
  return samples;
}

function coverHeights(payload, keys, e, n) {
  const x = e - payload.originX, z = payload.originY - n;
  const results = [];
  for (const { key, positions: p, indices } of payload.meshes) {
    if (!keys.includes(key)) continue;
    for (let j = 0; j < indices.length; j += 3) {
      const a = 3 * indices[j], b = 3 * indices[j + 1], c = 3 * indices[j + 2];
      if (x + epsilon < Math.min(p[a], p[b], p[c]) || x - epsilon > Math.max(p[a], p[b], p[c]) ||
          z + epsilon < Math.min(p[a + 2], p[b + 2], p[c + 2]) || z - epsilon > Math.max(p[a + 2], p[b + 2], p[c + 2])) continue;
      const bx = p[b] - p[a], bz = p[b + 2] - p[a + 2], cx = p[c] - p[a], cz = p[c + 2] - p[a + 2];
      const det = bx * cz - bz * cx;
      if (Math.abs(det) < epsilon) continue;
      const dx = x - p[a], dz = z - p[a + 2];
      const u = (dx * cz - dz * cx) / det, v = (bx * dz - bz * dx) / det;
      if (u >= -epsilon && v >= -epsilon && u + v <= 1 + epsilon) results.push(p[a + 1] * (1 - u - v) + p[b + 1] * u + p[c + 1] * v);
    }
  }
  return results;
}

function railHeadAt(payload, e, n, h) {
  const x = e - payload.originX, z = payload.originY - n;
  return payload.meshes.some(({ key, positions: p }) => {
    if (key !== 'gnd.rail') return false;
    for (let i = 0; i < p.length; i += 3) {
      if (Math.abs(p[i + 1] - h) <= 0.03 && Math.hypot(p[i] - x, p[i + 2] - z) < 5) return true;
    }
    return false;
  });
}

test('the twelve cameras keep their source poses and the four remaining bridge views remain valid', () => {
  const source = JSON.parse(readFileSync('tools/qa/cameras/polish-w341-r20.json'));
  const poses = JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r15.json'));
  const allBridges = source.filter(pose => pose.name.startsWith('ponte-'));
  validateCameras(allBridges, { complete: true });
  assert.equal(poses.length, 12);
  for (const pose of poses) {
    assert.deepEqual(pose, allBridges.find(reference => reference.name === pose.name));
    assert.ok(Number.isFinite(pose.h) && pose.eye === undefined);
  }
  for (const id of Object.keys(trafficBridges)) assert.equal(poses.filter(pose => pose.name.startsWith(id)).length, 3);
});

test('the worker puts road pavement and rails at the authored bridge elevations', requireBake, async t => {
  const checks = [
    ['ponte-25-de-abril', [10073105, 22286596], 0, 82, false],
    ['ponte-25-de-abril', [22281159, 26739898], 0, 73, true],
    ['ponte-vasco-da-gama', [405372510, 405372511], 0, 50, false],
    ['ponte-da-arrabida', [12300807, 447313532, 460986073, 460986074, 460839288, 460839289], 0, 70, false],
    ['ponte-dom-luis-i', [31572985, 165660757], 0, 62.5, true],
    ['ponte-dom-luis-i', [165660759, 692250278, 692250279], 46, 10.5, false],
  ];
  for (const [id, ids, station, datum, rail] of checks) {
    const samples = sampledLines(id, station, ids);
    assert.ok(samples.length > 0, id + ' native line evidence at ' + datum);
    for (const { tile, road, sample } of samples) {
      const payload = await payloadFor(tile);
      assert.ok(Math.abs(sample.h - datum) < epsilon);
      assert.equal(bridgeForLine(0, road.id).height, datum);
      if (rail) {
        const railhead = road.cls === ROAD.RAIL ? 0.175 : 0.104;
        assert.ok(railHeadAt(payload, sample.e, sample.n, datum + railhead), id + ' uploaded railhead');
      } else {
        const heights = coverHeights(payload, ['gnd.asphalt', 'gnd.sett', 'gnd.calcada', 'gnd.dirt'], sample.e, sample.n);
        assert.ok(heights.some(h => Math.abs(h - (datum + ROAD_LIFT)) < 0.02), id + ' uploaded pavement, ' + heights);
      }
    }
    t.diagnostic(id + ' at ' + datum + ' m, ' + samples.length + ' native lines');
  }
});

test('Vasco east ramps keep the carriageways, continuous grade and supported parent decks', requireBake, async t => {
  const id = 'ponte-vasco-da-gama', frame = bridgeCoordinates(id);
  const easternWays = [29104538, 344085225, 405372510, 405372511];
  for (const station of [414, 450, 640, 820, 980, 1013, 1040]) {
    const samples = sampledLines(id, station, easternWays);
    assert.equal(samples.length, 2, 'Both Vasco carriageways at station ' + station);
    const expected = 5 + 45 * Math.max(0, (1013 - station) / 600);
    for (const { tile, sample } of samples) {
      assert.ok(Math.abs(sample.h - expected) < 1.1, 'Blended height at ' + station);
      const payload = await payloadFor(tile);
      assert.ok(coverHeights(payload, ['gnd.asphalt'], sample.e, sample.n)
        .some(h => Math.abs(h - (sample.h + ROAD_LIFT)) < 0.12), 'Road and marks follow station ' + station);
    }
    t.diagnostic('Vasco east station ' + station + ': ' + samples.map(({ sample }) => sample.h.toFixed(2)).join(' / ') + ' m');
  }

  for (const level of [0, 1, 2]) {
    const [x, y] = tileOf(level, ...frame.world(755));
    const { meshes } = await payloadAt(level, x, y);
    const { positions, attrs } = meshes.find(mesh => mesh.key === 'gnd.kerb' && !Object.keys(mesh.attrs ?? {}).some(a => a.startsWith('aBridgeMask_')));
    assert.ok(Number.isFinite(positions[1]) && attrs?.aGroundStyle, 'Unmasked approach buffers at level ' + level);
    let minimum = Infinity, maximum = -Infinity, rise = 0;
    for (let i = 1; i < positions.length; i += 3) {
      minimum = Math.min(minimum, positions[i]);
      maximum = Math.max(maximum, positions[i]);
    }
    for (let i = 0; i < positions.length; i += 3) {
      const [station] = frame.local(x * TILE_SIZE[level] + positions[i], y * TILE_SIZE[level] - positions[i + 2]);
      if (station > 435 && station < 1013 && positions[i + 1] > 6) rise++;
    }
    assert.ok(rise > 20 && minimum < 2 && maximum > 19, 'Deck and seabed supports at level ' + level);
    t.diagnostic('Vasco L' + level + ' unmasked structure spans ' + minimum.toFixed(2) + ' to ' + maximum.toFixed(2) + ' m');
  }

  const [tile] = sampledLines(id, 640, easternWays).map(sample => sample.tile);
  const lamps = planStreetLamps(tile).lamps.filter(lamp => {
    const [station, across] = frame.local(tile.originX + lamp.x, tile.originY + lamp.y);
    return station > 550 && station < 740 && Math.abs(across) < 25 && lamp.z > 23;
  });
  assert.ok(lamps.length >= 4, 'Procedural lamp bases use the same graded road map');
});

for (const [id, ids, datum] of [
  ['ponte-25-de-abril', [10073105, 22286596], 82],
  ['ponte-vasco-da-gama', [405372510, 405372511], 50],
]) {
  test(id + ' current Life lane build already receives the shared Ground datum once', requireBake, () => {
    const graph = new LifeGraph();
    const frame = bridgeCoordinates(id);
    for (const tile of bridgeTiles(id, 440)) {
      const roads = tile.roads.filter(road => trafficBridges[id].road.includes(road.id) ||
        trafficBridges[id].approach.includes(road.id) || id === 'ponte-vasco-da-gama' && [29104538, 344085225].includes(road.id));
      if (!roads.length) continue;
      const source = { ...tile, roads, areas: [], points: [], buildings: [] };
      const { data } = buildLife(source, { level: 0 });
      graph.add(tile.key, data, undefined, tile.terrain);
    }
    let samples = 0, approaches = 0;
    for (const { path, driving } of graph.edges.values()) {
      if (!driving.length) continue;
      const at = sampleLane(driving[0], path.length * 0.5);
      const [s] = frame.local(at.e, at.n);
      if (ids.includes(path.source) && Math.abs(s) < 130) {
        assert.ok(Math.abs(at.h - datum) < 0.015, 'Life uses the authored deck ' + datum);
        samples++;
      }
      if (id === 'ponte-vasco-da-gama' && [29104538, 344085225].includes(path.source) && s > 500 && s < 960) {
        assert.ok(Math.abs(at.h - (5 + 45 * (1013 - s) / 600)) < 0.9, 'No doubled ramp');
        approaches++;
      }
    }
    assert.ok(samples >= 2, 'Real car/bus lane records on both carriageways');
    if (id === 'ponte-vasco-da-gama') assert.ok(approaches > 5, 'Real lane checkpoints in the blended approach');
  });
}

test('crossing city tram tracks keep their separate level and legacy model-surface policies survive', requireBake, async () => {
  const originalTiles = bridgeTiles('ponte-25-de-abril', 440);
  let controlled = 0;
  for (const tile of originalTiles) for (const road of tile.roads) {
    if (![ROAD.TRAM, ROAD.LIGHT_RAIL].includes(road.cls) || bridgeTrafficProfile(0, road.id)) continue;
    assert.equal(profiledBridgeRoad(tile, road), undefined);
    assert.equal(waterfrontDecks(tile).roads.has(road), false);
    controlled++;
  }
  assert.ok(controlled >= 2, 'Unrelated tram ways cross the same map area');
  const [e, n] = bridgeCoordinates('ponte-de-lima').world(-100);
  const [x, y] = tileOf(0, e, n);
  const raw = decodeTile(gunzipSync(readFileSync(file(0, x, y))));
  const policy = bridgeForLine(0, 200678988);
  assert.ok(policy.modelSurface);
  assert.ok(raw.roads.some(road => road.id === 200678988 && !profiledBridgeRoad(raw, road)));
  const payload = await payloadAt(0, x, y);
  assert.ok(payload.meshes.some(mesh => ['gnd.asphalt', 'gnd.sett', 'gnd.calcada'].includes(mesh.key) && mesh.attrs?.[policy.bridge.attribute]),
    'The old model can still mask its paving mesh');
});


const round22Bridges = [
  'ponte-do-infante', 'ponte-sao-joao', 'ponte-maria-pia', 'ponte-do-freixo',
  'ponte-edgar-cardoso', 'ponte-salgueiro-maia', 'ponte-marechal-carmona',
  'ponte-da-leziria', 'ponte-internacional-do-guadiana',
];
const carriageway = ['gnd.asphalt', 'gnd.sett', 'gnd.calcada', 'gnd.dirt'];

test('Edgar Cardoso has visible pavement under all eight wheels from the far view', requireBake, async t => {
  const id = 'ponte-edgar-cardoso', way = 278457026;
  const mask = bridgeForLandmark(id).attribute;
  const payload = await payloadAt(0, -118, 103);
  const pavement = { ...payload, meshes: payload.meshes.filter(mesh => !mesh.attrs?.[mask]) };
  // Positions from the submitted W358 Round 17 hatchback and estate meshes.
  const wheels = [
    [-60409.972931, 53135.615701, 5.021478, 4.971478],
    [-60409.888503, 53137.942173, 5.021859, 4.971859],
    [-60409.592701, 53111.990609, 5.266177, 5.195114],
    [-60411.121857, 53112.046195, 5.266177, 5.195112],
    [-60409.508148, 53114.316659, 5.222102, 5.159161],
    [-60411.037303, 53114.372245, 5.222102, 5.159159],
    [-60413.257493, 53057.223592, 7.564730, 7.500000],
    [-60413.153450, 53059.985487, 8.202573, 8.166585],
  ];
  let maximum = 0;
  for (const [e, n, wheel, datum] of wheels) {
    const surface = Math.max(...coverHeights(pavement, carriageway, e, n));
    assert.ok(Math.abs(surface - datum - ROAD_LIFT) < 0.02, 'Visible road pavement at ' + [e, n]);
    const ground = Math.max(...coverHeights(payload, ['gnd.terrain'], e, n));
    assert.ok(Number.isFinite(ground) && surface > ground);
    const error = Math.abs(surface - wheel);
    assert.ok(error < 0.3, 'Wheel contact at ' + [e, n]);
    maximum = Math.max(maximum, error);
  }
  const { axis, profile } = bridgeTrafficProfile(0, way);
  const frame = bridgeCoordinates(id);
  const rule = profile.filter(([station]) => station > -140 && station < -40);
  const tile = bridgeTiles(id).find(tile => tile.x === -118 && tile.y === 103);
  const road = tile.roads.find(road => road.id === way);
  const { parts, ownershipParts } = profiledBridgeRoad(tile, road);
  const meshLine = parts.find(({ owner }) => owner).road;
  const surveyLine = ownershipParts.find(({ owner }) => owner).road;
  assert.ok(meshLine.z.length < surveyLine.z.length);
  assert.deepEqual(meshLine.pts.slice(0, 2), surveyLine.pts.slice(0, 2));
  assert.deepEqual(meshLine.pts.slice(-2), surveyLine.pts.slice(-2));
  assert.ok(rule.length >= 4);
  for (const [station, height] of rule) {
    for (const s of [station - 0.5, station, station + 0.5]) {
      const { e, n, h } = stationSample(tile, meshLine, frame, s);
      if (s === station) assert.ok(Math.abs(h - height) < 1e-6, 'Survey knot at ' + s);
      for (const side of [-3.6, 0, 3.6]) {
        const heights = coverHeights(pavement, carriageway, e - axis.dn * side, n + axis.de * side);
        assert.ok(heights.some(z => Math.abs(z - h - ROAD_LIFT) < 0.02), 'Full width near survey knot ' + [s, side]);
      }
    }
  }
  t.diagnostic(`${wheels.length} mounted wheel positions, maximum pavement error ${maximum.toFixed(3)} m`);
});

test('the São João far camera streams both original Alfa-Norte wheel contacts across the tile seam', requireBake, async t => {
  const camera = crossingViews.find(({ name }) => name === 'ponte-sao-joao-far-604m');
  const [e, n] = project(0, camera.lon, camera.lat);
  const [, cy] = tileOf(0, e, n);
  const leaves = tileLeaves(selectTiles(0, e, n, 'high'));
  const { height } = bridgeTrafficProfile(0, 14262188);
  const railhead = height + 0.175;
  const mask = bridgeForLandmark('ponte-sao-joao').attribute;
  assert.ok(leaves.some(node => node.key === '0/0/-76/318'));
  assert.ok(leaves.some(node => node.key === '0/0/-76/319'));
  const wheels = [
    [-38895.259810, 163324.260801, 65.034293],
    [-38896.790816, 163326.064457, 64.915704],
  ];
  const railOffsets = [0, -0.05, 0.05, -0.10, 0.10, -0.18, 0.18, -0.28, 0.28, -0.42, 0.42, -0.58, 0.58, -0.72, 0.72];
  const { wayReference } = await import('../life/bridge-traffic-client.mjs');
  const halves = [await payloadAt(0, -76, 318), await payloadAt(0, -76, 319)];
  const reference = wayReference(halves, 'ponte-sao-joao');
  for (const [e, n, h] of wheels) {
    const [x, y] = tileOf(0, e, n);
    assert.equal(y, cy - 2, 'The fixed 3×3 camera probe omits the track tile');
    const payload = await payloadAt(0, x, y);
    assert.ok(payload.meshes.some(mesh => mesh.key === 'gnd.rail' && !mesh.attrs?.[mask]));
    const { de, dn, h: slab, distance } = reference(14262188, e, n);
    const length = Math.hypot(de, dn);
    assert.ok(distance < 3.4 && slab === height);
    const across = offset => coverHeights(payload, ['gnd.rail'], e - dn * offset / length, n + de * offset / length);
    assert.ok(railOffsets.some(offset => across(offset).some(z => Math.abs(z - h) <= 0.3)),
      'Mounted rail under the wheel search at ' + [e, n]);
    // The thin head can fall between the coarser wheel-search samples.
    assert.ok(Array.from({ length: 145 }, (_, i) => (i - 72) / 100).some(offset =>
      across(offset).some(z => Math.abs(z - railhead) < 0.004)), 'Physical railhead at ' + [e, n]);
  }
  // The clipped centreline meets an oblique boundary. Its offset rails may
  // cross it in the neighbouring payload before reaching the centreline cut.
  for (const n of [163327.98, 163328.02]) {
    const edge = [];
    for (let i = -165; i <= 165; i++) {
      const e = -38892.76 + i / 100;
      if (halves.some(payload => coverHeights(payload, ['gnd.rail'], e, n).some(z => Math.abs(z - railhead) < 0.004))) edge.push(i);
    }
    assert.ok(edge.some(i => i < -110) && edge.some(i => i > 110), 'Both railheads at seam northing ' + n);
  }
  t.diagnostic(`${wheels.length} additional mounted railhead contacts at ${railhead.toFixed(3)} m`);
});

test('the Luiz I fork repairs put pavement over the terrain at the thirteen original wheel gaps', requireBake, async t => {
  const frame = bridgeCoordinates('ponte-dom-luis-i');
  const payload = await payloadAt(0, -79, 319);
  const oldGaps = [
    [-80.05358, -2.35386], [-81.79075, -0.53970], [-81.51579, -2.53123],
    [130.59571, 16.80982], [128.36521, 17.44799], [131.23362, 17.06362],
    [132.84343, 16.60304], [130.62702, 17.23719], [129.01722, 17.69777],
    [133.47947, 18.17973], [131.24897, 18.81790], [131.49280, 18.56256],
    [129.26230, 19.20073],
  ];
  for (const [station, across] of oldGaps) {
    const [e, n] = frame.world(station, across);
    const ground = Math.max(...coverHeights(payload, ['gnd.terrain'], e, n));
    // The upper Metro deck also crosses the Porto fork at some of these points.
    const roads = coverHeights(payload, carriageway, e, n).filter(h => h < 20);
    const surface = Math.max(...roads);
    assert.ok(Number.isFinite(ground) && surface > ground, 'Visible road pavement at ' + [station, across]);
    if (station < 0) {
      assert.ok(Math.abs(surface - ground - ROAD_LIFT) < 0.006);
      assert.ok(surface < 12.69 + 1.15, 'The exposed pavement stays in the lower lane contact band');
      t.diagnostic('Porto ' + station + ' terrain ' + ground.toFixed(3) + ' m, pavement ' + surface.toFixed(3) + ' m');
    } else assert.ok(Math.abs(surface - 7.02869) < 0.025, 'Continuous Gaia road at ' + [station, across]);
  }
  for (const [station, across] of [[126.716, 19.787], [127.158, 21.046], [132.498, 20.095], [131.538, 21.024]]) {
    const [e, n] = frame.world(station, across);
    const surface = Math.max(...coverHeights(payload, carriageway, e, n).filter(h => h < 20));
    const terrain = Math.max(...coverHeights(payload, ['gnd.terrain'], e, n));
    assert.ok(surface - terrain > 2 && Math.abs(surface - 7.02869) < 0.5,
      'Paved Gaia turn at ' + [station, across]);
    const obstructions = coverHeights(payload, ['gnd.kerb'], e, n).filter(h => h > surface + 0.24 && h < 15);
    assert.deepEqual(obstructions, [], 'The Gaia turn is clear above the pavement at ' + [station, across]);
  }
});

test('the Luiz I mounted client replay supports all 398 approach contacts', requireBake, async t => {
  const { bridgeViews, inspectBridges } = await import('../life/bridge-traffic-client.mjs');
  const views = bridgeViews.filter(view => view.name.startsWith('ponte-dom-luis-i-'));
  const audits = await inspectBridges(views, { rail: false });
  let contacts = 0, maximum = 0;
  for (const { view, witnesses } of audits) for (const row of witnesses) {
    if (!row.key.includes('/nearJoin/') && !row.key.includes('/farJoin/')) continue;
    assert.equal(row.supported, row.wheels, JSON.stringify({ view, ...row }));
    assert.ok(Math.abs(row.residual) < 0.3, JSON.stringify({ view, ...row }));
    contacts += row.wheels;
    maximum = Math.max(maximum, Math.abs(row.residual));
  }
  assert.equal(contacts, 398);
  t.diagnostic(contacts + ' approach wheel and foot contacts, maximum residual ' + maximum.toFixed(3) + ' m');
});

test('the nine Round 22 bridge records reach the worker with their own grades and structure masks', requireBake, async t => {
  for (const id of round22Bridges) {
    const owner = bridgeForLandmark(id);
    const profile = bridgeTrafficProfile(0, owner.ids[0]);
    const [lo, hi] = profile.range;
    if (id === 'ponte-maria-pia') {
      assert.ok(bridgeTiles(id, 260).every(tile => !tile.roads.some(road => owner.ids.includes(road.id))));
      continue;
    }
    let count = 0, structures = 0;
    for (const fraction of [0.25, 0.5, 0.75]) {
      const station = lo + fraction * (hi - lo);
      const samples = sampledLines(id, station, owner.ids);
      assert.ok(samples.length > 0, id + ' native ways at ' + station);
      if (id === 'ponte-edgar-cardoso' || id === 'ponte-salgueiro-maia') {
        assert.equal(new Set(samples.map(({ road }) => road.id)).size, 2, id + ' independent lanes');
      }
      for (const { tile, road, sample } of samples) {
        const grade = bridgeTrafficProfile(0, road.id);
        const datum = grade.height ?? bridgeDeckHeight(grade.profile, station);
        const payload = await payloadFor(tile);
        const masks = payload.meshes.filter(mesh => mesh.attrs?.[owner.attribute]);
        assert.ok(masks.every(mesh => mesh.key === 'gnd.kerb'));
        assert.ok(masks.every(mesh => mesh.positions.length > 0 && mesh.positions.every(Number.isFinite)));
        structures += masks.length;
        assert.ok(Math.abs(sample.h - datum) < 0.025, id + ' line datum');
        if (roadKind(road) === 'rail') {
          assert.ok(railHeadAt(payload, sample.e, sample.n, datum + 0.175), id + ' unmasked railhead');
          assert.ok(payload.meshes.some(mesh => mesh.key === 'gnd.rail' && !mesh.attrs?.[owner.attribute]));
        } else {
          const heights = coverHeights(payload, carriageway, sample.e, sample.n);
          assert.ok(heights.some(h => Math.abs(h - datum - ROAD_LIFT) < 0.04), id + ' unmasked roadway at ' + station);
        }
        count++;
      }
    }
    assert.ok(structures > 0, id + ' masked structures remain available for replacement');
    t.diagnostic(id + ': ' + count + ' uploaded contacts');
  }
});

test('Norte uses the variable Carmona grade for its owned collision strips and the road lift on the approach', requireBake, () => {
  const id = 'ponte-marechal-carmona', way = 29103113;
  const deck = bridgeForLine(0, way);
  const { range: [lo, hi], blend } = bridgeTrafficProfile(0, way);
  let owned = 0, approaches = 0;
  for (const tile of bridgeTiles(id, 260)) {
    const source = tile.roads.find(road => road.id === way);
    if (!source) continue;
    const proposals = buildNorte(tile, { level: 0 }).data?.decks ?? [];
    for (const { road, owner } of bridgeRoadParts(tile, source, deck)) {
      const strip = proposals.find(p => p.pts.length === road.pts.length && p.pts.every((v, i) => Math.abs(v - road.pts[i]) < 0.00006));
      assert.ok(strip?.drive, 'Norte emitted each native part in ' + tile.key);
      let onRamp = false;
      for (let i = 0; i < strip.z.length; i++) {
        const station = bridgeStation(deck.axis, tile.originX + road.pts[i * 2], tile.originY + road.pts[i * 2 + 1]);
        const expected = owner ? bridgeDeckHeight(deck.profile, station) : road.z[i] + ROAD_LIFT;
        assert.ok(Math.abs(strip.z[i] - expected) < 0.001);
        onRamp ||= station > lo - blend && station < hi + blend;
      }
      if (owner) owned++;
      else if (onRamp) approaches++;
    }
  }
  assert.ok(owned > 1 && approaches >= 2);
});

test('both parent levels retain unmasked elevated Freixo and Guadiana approaches', requireBake, async t => {
  const approaches = [
    ['ponte-do-freixo', 365315018, 358.29, [[1, -19, 79], [2, -5, 19]]],
    ['ponte-internacional-do-guadiana', 514922414, -336.39, [[1, 30, -132], [2, 7, -33]]],
  ];
  for (const [id, way, station, tiles] of approaches) {
    const frame = bridgeCoordinates(id), mask = bridgeForLandmark(id).attribute;
    for (const [level, x, y] of tiles) {
      const tile = decodeTile(gunzipSync(readFileSync(file(level, x, y))));
      const source = tile.roads.find(road => road.id === way);
      assert.ok(source, id + ' native L' + level + ' approach');
      const parts = profiledBridgeRoad(tile, source).parts.filter(p => p.graded && !p.owner);
      const at = parts.map(({ road }) => stationSample(tile, road, frame, station)).find(Boolean);
      assert.ok(at, id + ' profiled continuation past the mask');
      const terrain = terrainSampler(tile)(at.e - tile.originX, at.n - tile.originY);
      assert.ok(at.h - terrain > 0.65);
      const payload = await payloadFor(tile);
      const heights = coverHeights(payload, ['gnd.kerb'], at.e, at.n);
      assert.ok(heights.some(h => Math.abs(h - at.h - ROAD_LIFT) < 0.12), 'Graded L' + level + ' at ' + station);
      assert.ok(payload.meshes.every(m => m.key !== 'gnd.kerb' || !m.attrs?.[mask]));
      t.diagnostic(id + ' L' + level + ': unmasked pavement ' + (at.h + ROAD_LIFT).toFixed(3) + ' m');
    }
  }
});
