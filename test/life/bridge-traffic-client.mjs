import assert from 'node:assert/strict';
import { RF, ROAD } from '../../shared/enums.js';
import { bridgeForLine } from '../../client/landmarks/bridge-decks.js';
import { bridgeLineParts, bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import { sampleLane, sampleWalkLane } from '../../client/life/graph.js';
import { lowerLuizRamp } from '../../client/life/bridge-road-contact.js';
import { roadSkin } from '../../client/life/transport-variants.js';
import { addParkedCars } from '../../client/props/parking.js';
import { bakeReader } from '../bake.mjs';
import { bridgeCoordinates, bridgeTiles, trafficBridges } from '../landmarks/traffic-evidence.mjs';
import { makeClientProbe, withBundle } from './civic-client.mjs';
import groundViews from '../../tools/qa/cameras/polish-w354-r15.json' with { type: 'json' };
import landmarkViews from '../../tools/qa/cameras/polish-w341-r8.json' with { type: 'json' };

export const initialRevision = '701b4ee';
const infante = landmarkViews.find(view => view.name === 'ponte-do-infante-50m');
const readTile = bakeReader();
export const bridgeViews = [...groundViews, infante].map(view => ({ ...view, weather: 'clear_nortada' }));
const trainView = bridgeViews.find(view => view.name === 'ponte-25-de-abril-rail-67m');
export const scheduledTrainView = { ...trainView, name: trainView.name + '-scheduled', time: 5.7 };
export const bridgeSpecs = { ...trafficBridges,
  'ponte-do-infante': { road: [49982592, 173072164, 460607444, 460607445], approach: [] } };

function bridgeOf(view) {
  const bridge = Object.keys(bridgeSpecs).find(id => view.name.startsWith(id));
  assert.ok(bridge, view.name);
  return bridge;
}

function reportRows(rows) {
  const result = {};
  for (const { role, residual, h } of rows) {
    result[role] ??= { count: 0, maximum: 0, low: Infinity, high: -Infinity };
    const r = result[role];
    r.count++;
    r.maximum = Math.max(r.maximum, Math.abs(residual));
    r.low = Math.min(r.low, h);
    r.high = Math.max(r.high, h);
  }
  for (const r of Object.values(result)) for (const key of ['maximum', 'low', 'high']) r[key] = Number(r[key].toFixed(3));
  return result;
}

export function published(life) {
  const { origin } = life.ctx, result = [];
  for (const [name, batch] of life.models.batches) {
    const { mesh } = batch;
    if (!mesh.visible || !mesh.parent || name === 'walkerShadow') continue;
    for (let i = 0; i < mesh.count; i++) {
      const m = mesh.instanceMatrix.array.subarray(i * 16, i * 16 + 16);
      const [e, n, h] = origin.absolute(m[12], m[13], m[14]);
      result.push({ e, n, h, m, model: name, parked: i < (batch.parked ?? 0),
        vertices: mesh.geometry.attributes.position.array });
    }
  }
  return result;
}

export function nearbyPublished(instances, at, matches, radius = .045) {
  return instances.find(p => matches(p) && Math.hypot(at.e - p.e, at.n - p.n) < radius);
}

function fittedDeck(bridge, source, at) {
  const frame = bridgeCoordinates(bridge), [x] = frame.local(at.e, at.n);
  const adapter = bridgeTrafficProfile(0, source);
  const line = bridgeForLine(0, source);
  if (line?.bridge.landmark !== bridge || !Number.isFinite(line.height)) return;
  const range = adapter?.range ?? line.range ?? line.boarding;
  if (range && (x < range[0] || x > range[1])) return;
  return line.height;
}

export function minimumContact(instance) {
  const { vertices, m } = instance;
  let low = Infinity;
  for (let i = 0; i < vertices.length; i += 3) low = Math.min(low, m[1] * vertices[i] + m[5] * vertices[i + 1] + m[9] * vertices[i + 2]);
  return instance.h + low;
}

export function wheelContacts(instance) {
  const { vertices, m, model } = instance;
  const feet = new Map();
  const bike = model === 'motorbike', trike = model === 'tukTuk' || model === 'compactTuk';
  for (let i = 0; i < vertices.length; i += 3) {
    const [x, y, z] = vertices.subarray(i, i + 3);
    if (Math.abs(z) < .25 || !bike && !(trike && z < 0) && Math.abs(x) < .1) continue;
    const side = bike || trike && z < 0 ? 0 : Math.sign(x);
    const key = [side, Math.sign(z)].join('/');
    const last = feet.get(key);
    if (!last || y < last[1]) feet.set(key, [x, y, z]);
  }
  return [...feet.values()].map(([x, y, z]) => ({
    e: instance.e + m[0] * x + m[4] * y + m[8] * z,
    n: instance.n - m[2] * x - m[6] * y - m[10] * z,
    h: instance.h + m[1] * x + m[5] * y + m[9] * z,
  }));
}

export function bridgeWay(bridge, source) {
  const record = bridgeForLine(0, source);
  if (record?.bridge.landmark === bridge) return true;
  const adapter = bridgeTrafficProfile(0, source);
  const [e, n] = bridgeCoordinates(bridge).world(0);
  return adapter && Math.hypot(adapter.axis.e - e, adapter.axis.n - n) < .02 ||
    bridge === 'ponte-vasco-da-gama' && source === 344078815;
}

export function wayReference(payloads, bridge) {
  const sources = new Map();
  for (const tile of payloads) {
    const raw = readTile(tile.zone, tile.originX / 512, tile.originY / 512);
    for (const r of raw.roads.filter(r => bridgeWay(bridge, r.id))) {
      const deck = bridgeTrafficProfile(tile.zone, r.id) ?? bridgeForLine(tile.zone, r.id);
      for (const { road, owner } of bridgeLineParts(raw, r, deck)) {
        const segments = sources.get(r.id) ?? [];
        for (let i = 1; i < road.z.length; i++) {
          const x = tile.originX + road.pts[i * 2 - 2], y = tile.originY + road.pts[i * 2 - 1];
          const dx = tile.originX + road.pts[i * 2] - x, dy = tile.originY + road.pts[i * 2 + 1] - y;
          if (dx || dy) segments.push({ x, y, dx, dy, z: road.z[i - 1], dz: road.z[i] - road.z[i - 1], owner });
        }
        sources.set(r.id, segments);
      }
    }
  }
  return (source, e, n) => {
    let best, distance = 22;
    for (const s of sources.get(source) ?? []) {
      const t = Math.max(0, Math.min(1, ((e - s.x) * s.dx + (n - s.y) * s.dy) / (s.dx ** 2 + s.dy ** 2)));
      const d = Math.hypot(e - s.x - s.dx * t, n - s.y - s.dy * t);
      if (d >= distance) continue;
      distance = d;
      best = { h: s.z + s.dz * t, owner: s.owner, distance: d, de: s.dx, dn: s.dy };
    }
    return best;
  };
}

const groundKeys = new Set(['gnd.asphalt', 'gnd.sett', 'gnd.calcada', 'gnd.kerb', 'gnd.pavement', 'gnd.dirt', 'gnd.concrete']);

export function groundSurface(payloads, keys = groundKeys) {
  const tiles = new Map(payloads.map(p => [[p.originX, p.originY].join('/'), p.meshes.filter(m => keys.has(m.key))]));
  function inTile(e, n, ox, oy, reference, tolerance) {
    const x = e - ox, y = n - oy;
    let best, nearest = tolerance;
    for (const { positions: p, indices } of tiles.get([ox, oy].join('/')) ?? []) {
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
        const ax = p[a], ay = -p[a + 2], bx = p[b], by = -p[b + 2], cx = p[c], cy = -p[c + 2];
        if (x < Math.min(ax, bx, cx) || x > Math.max(ax, bx, cx) ||
            y < Math.min(ay, by, cy) || y > Math.max(ay, by, cy)) continue;
        const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(det) < 1e-8) continue;
        const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det;
        const v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / det;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const h = p[a + 1] * (1 - u - v) + p[b + 1] * u + p[c + 1] * v;
        const d = Math.abs(h - reference);
        if (d < nearest) { best = h; nearest = d; }
      }
    }
    return best;
  }
  return (e, n, reference, tolerance = 2, adjacent = false) => {
    const ox = Math.floor(e / 512) * 512, oy = Math.floor(n / 512) * 512;
    const current = inTile(e, n, ox, oy, reference, tolerance);
    if (!adjacent || current === reference) return current;
    // At a tile cut, the deck ribbon can extend over a lower surface in
    // the containing tile. Select the same vertical layer across both.
    let best = current, nearest = current === undefined ? tolerance : Math.abs(current - reference);
    for (const x of [-512, 0, 512]) for (const y of [-512, 0, 512]) {
      if (!x && !y) continue;
      const h = inTile(e, n, ox + x, oy + y, reference, nearest);
      if (h === undefined) continue;
      best = h;
      nearest = Math.abs(h - reference);
    }
    return best;
  };
}

function representativeRoadPoses(life, view, reference) {
  const bridge = bridgeOf(view), frame = bridgeCoordinates(bridge), player = life.ctx.player;
  const candidates = new Map();
  for (const { driving, walking } of life.simulation.graph.edges.values()) {
    for (const lane of [...driving, ...walking]) {
      if (!bridgeWay(bridge, lane.path.source) || lane.path.length < 6) continue;
      const lowerApproach = lane.vehicle && [31572903, 98835848].includes(lane.path.source);
      if (!lane.vehicle && bridge !== 'ponte-dom-luis-i') continue;
      const samples = Math.ceil(lane.path.length / (lowerApproach ? 2 : 16));
      for (let k = 0; k < samples; k++) {
        const s = lane.path.length * (k + .5) / samples;
        const at = lane.vehicle ? sampleLane(lane, s) : sampleWalkLane(lane, s);
        if (!at) continue;
        const [x, z] = frame.local(at.e, at.n), d = Math.hypot(at.e - player.e, at.n - player.n);
        if (d > 260 || Math.abs(z) > 18 + Math.max(0, x - 680) * .10) continue;
        const floor = reference(lane.path.source, at.e, at.n);
        if (!floor) continue;
        const [step] = frame.local(at.e + at.de, at.n + at.dn);
        const phase = floor.owner ? 'deck' : x < 0 ? 'nearJoin' : 'farJoin';
        const kind = lane.vehicle ? 'road' : bridge === 'ponte-dom-luis-i'
          ? floor.h > 40 ? 'upperWalker' : 'lowerWalker' : 'walker';
        const key = [kind, phase, Math.sign(step - x), lowerApproach && Math.floor(x / 4)].filter(value => value !== false).join('/');
        if (d < (candidates.get(key)?.d ?? Infinity)) candidates.set(key, { lane, s, at, floor, phase, d, key });
      }
    }
  }
  return [...candidates.values()];
}

export function bridgeWitnesses(life, view, payloads) {
  const bridge = bridgeOf(view), reference = wayReference(payloads, bridge);
  const support = groundSurface(payloads), witnesses = representativeRoadPoses(life, view, reference);
  const originalVehicles = life.simulation.vehicles, originalWalkers = life.simulation.walkers;
  const originalGuests = life.simulation.squareGuests, frustum = life.useFrustum;
  const tests = [];
  try {
    life.useFrustum = false;
    life.simulation.squareGuests = [];
    for (const bus of [false, true]) {
      life.simulation.vehicles = witnesses.filter(w => w.lane.vehicle).map((w, i) => ({ ...w,
        size: bus ? 10.5 : 4.5, model: bus ? 'bus' : 'saloon', seed: 24 + i * 2,
        advance: 0, speed: 0 }));
      life.simulation.walkers = bus ? [] : witnesses.filter(w => !w.lane.vehicle).map((w, i) => ({
        ...w, lateral: 0, gait: 0, speed: 0, seed: 120 + i,
      }));
      life.updateModels(0);
      const instances = published(life);
      for (const v of [...life.simulation.vehicles, ...life.simulation.walkers]) {
        const role = v.lane.vehicle ? bus ? 'bus' : 'car' : 'walker';
        const model = v.lane.vehicle ? roadSkin(v) : 'walker';
        const matrix = nearbyPublished(instances, v.at, p => p.model.startsWith(model) && !p.parked &&
          Math.abs(p.h - v.at.h) < 1.15, .085);
        if (!matrix) {
          tests.push({ role, missing: 'instance', source: v.lane.path.source, key: v.key, at: v.at });
          continue;
        }
        const contacts = role === 'walker' ? [{ ...matrix, h: minimumContact(matrix) }] : wheelContacts(matrix);
        const source = v.lane.path.source;
        const fitter = life.bridgePavement?.get(v.lane.path.tileKey);
        const results = contacts.map(p => {
          const ground = reference(source, p.e, p.n) ?? v.floor;
          const knownLowerJoin = [31572903, 98835848].includes(source);
          const floor = ground.owner ? ground.h : support(p.e, p.n, ground.h, knownLowerJoin ? 1.15 : 2, knownLowerJoin);
          return { h: p.h, reference: floor, residual: floor === undefined ? undefined : p.h - floor,
            fitFloor: fitter && fitter(source, p.e, p.n, p.h), gradeFloor: ground.h,
            ...(floor === undefined ? { station: bridgeCoordinates(bridge).local(p.e, p.n),
              otherLevel: support(p.e, p.n, ground.h, Infinity, true) } : {}) };
        });
        const measured = results.filter(p => p.residual !== undefined).sort((a, b) => Math.abs(b.residual) - Math.abs(a.residual));
        tests.push({ role, source: v.lane.path.source, key: v.key, graphH: v.at.h, authored: v.floor.h,
          supported: measured.length, wheels: contacts.length, ...measured[0],
          ...(measured.length !== contacts.length || Math.abs(measured[0]?.residual) > .3 ? {
            results, at: v.at, keyOfTile: v.lane.path.tileKey,
            fitted: Boolean(fitter) && lowerLuizRamp(source, v.at, v.size), centre: matrix.h } : {}) });
      }
    }
  } finally {
    life.useFrustum = frustum;
    life.simulation.vehicles = originalVehicles;
    life.simulation.walkers = originalWalkers;
    life.simulation.squareGuests = originalGuests;
  }
  return tests;
}

export function bridgeParking(life, view, payloads) {
  const bridge = bridgeOf(view), frame = bridgeCoordinates(bridge), surface = groundSurface(payloads);
  const permitted = [];
  for (const tile of payloads) {
    const raw = readTile(tile.zone, tile.originX / 512, tile.originY / 512);
    addParkedCars(raw, 512, (model, x, y, h) => {
      permitted.push({ e: tile.originX + x, n: tile.originY + y, h });
      return true;
    });
  }
  const results = [];
  for (const parked of published(life).filter(p => p.parked)) {
    const [x, z] = frame.local(parked.e, parked.n);
    if (Math.abs(x) > frame.length / 2 || Math.abs(z) > 15) continue;
    const placement = nearbyPublished(permitted, parked, p => Math.abs(p.h - parked.h) < .02);
    const wheelHeights = wheelContacts(parked).map(p => {
      const floor = surface(p.e, p.n, parked.h - .055);
      return floor === undefined ? undefined : p.h - floor;
    });
    const errors = wheelHeights.filter(Number.isFinite).map(Math.abs);
    results.push({ x, z, h: parked.h, permitted: Boolean(placement), supported: errors.length,
      residual: errors.length ? Math.max(...errors) : null });
  }
  return results;
}

export function bridgeConnections(life, view, payloads) {
  const bridge = bridgeOf(view), reference = wayReference(payloads, bridge), pairs = new Map();
  for (const { driving } of life.simulation.graph.edges.values()) for (const lane of driving) {
    if (!bridgeWay(bridge, lane.path.source)) continue;
    const end = sampleLane(lane, lane.path.length);
    const floor = reference(lane.path.source, end.e, end.n);
    if (!floor) continue;
    for (const node of lane.to.location) for (const next of node.driving) {
      if (next.path === lane.path) continue;
      const start = sampleLane(next, 0), alignment = end.de * start.de + end.dn * start.dn;
      if (alignment < .67 || Math.abs(next.path.cls - lane.path.cls) > 1) continue;
      if (lane.to !== node && !((lane.path.flags ^ next.path.flags) & RF.BRIDGE)) continue;
      const key = [lane.path.source, next.path.source, lane.to.id.split('/').at(-1), node.id.split('/').at(-1)].join('/');
      const delta = Math.abs(node.h - lane.to.h);
      const r = pairs.get(key) ?? { nodes: 0, connected: 0, maxNodeGap: 0, maxRoadGap: 0 };
      r.nodes++;
      r.connected += Number(lane.to === node || delta <= .65);
      r.maxNodeGap = Math.max(r.maxNodeGap, delta);
      r.maxRoadGap = Math.max(r.maxRoadGap, Math.abs(end.h - start.h));
      pairs.set(key, r);
    }
  }
  return Object.fromEntries(pairs);
}

function railwayReference(bridge, id) {
  const { railway } = bridgeSpecs[bridge], main = bridgeTrafficProfile(0, railway[0]);
  const frame = bridgeCoordinates(bridge), [lo, hi] = main.range;
  const parts = [];
  for (const tile of bridgeTiles(bridge, 510)) for (const r of tile.roads) {
    if (![ROAD.RAIL, ROAD.LIGHT_RAIL].includes(r.cls) || r.flags & RF.TUNNEL) continue;
    const profile = bridgeTrafficProfile(0, r.id);
    if (profile?.height !== main.height || profile.axis.e !== main.axis.e) continue;
    for (const { road, owner } of bridgeLineParts(tile, r, profile)) for (let i = 1; i < road.z.length; i++) {
      const { pts, z } = road, a = i * 2 - 2, b = i * 2;
      const dx = pts[b] - pts[a], dy = pts[b + 1] - pts[a + 1];
      if (dx || dy) parts.push({
        e: tile.originX + pts[a], n: tile.originY + pts[a + 1], dx, dy,
        h: z[i - 1], dh: z[i] - z[i - 1], owner,
      });
    }
  }
  return {
    floor(e, n) {
      const [x, z] = frame.local(e, n);
      if (x >= lo && x <= hi && Math.abs(z) <= 5.2) return main.height + (id === 'Alfa-Sul' ? .16 : 0);
      let level, distance = 2.4;
      for (const p of parts) {
        const t = Math.max(0, Math.min(1, ((e - p.e) * p.dx + (n - p.n) * p.dy) / (p.dx ** 2 + p.dy ** 2)));
        const d = Math.hypot(e - p.e - t * p.dx, n - p.n - t * p.dy);
        if (d >= distance) continue;
        distance = d;
        level = p.h + t * p.dh + (p.owner ? id === 'Alfa-Sul' ? .16 : 0 : id === 'Alfa-Sul' ? .175 : .05);
      }
      return level;
    },
    region(e, n) {
      const [x, z] = frame.local(e, n);
      if (Math.abs(z) > (id === 'Alfa-Sul' ? 64 : 12) || x < lo - main.blend || x > hi + main.blend) return;
      return x < lo ? 'nearJoin' : x > hi ? 'farJoin' : 'deck';
    },
  };
}

export function railwayWitnesses(life, view, collectTransit) {
  const bridge = bridgeOf(view), id = bridgeSpecs[bridge].train;
  if (!id) return [];
  const service = life.landTransit.find(s => s.id === id);
  assert.ok(service, id);
  const player = life.ctx.player, date = Date.parse(view.date + 'T00:00:00Z') / 1000;
  const support = railwayReference(bridge, id), choices = new Map(), centres = new Map();
  for (let second = 0; second < 86400; second += 3) {
    const time = date + second;
    const poses = collectTransit([service], time, player, 440);
    for (const pose of poses) {
      const { e, n } = pose.at, part = support.region(e, n);
      const floor = part && support.floor(e, n);
      if (!Number.isFinite(floor)) continue;
      const direction = Number(pose.id.split('/')[1]), key = [direction, part].join('/');
      const centre = centres.get(key) ?? { samples: 0, maximum: 0 };
      centre.samples++;
      centre.maximum = Math.max(centre.maximum, Math.abs(pose.at.h + .067 - floor));
      centres.set(key, centre);
      const distance = Math.hypot(e - player.e, n - player.n);
      if (distance < (choices.get(key)?.distance ?? Infinity))
        choices.set(key, { poses, pose, distance, direction, part, second });
    }
  }
  const frustum = life.useFrustum, original = life.transit, results = [];
  try {
    life.useFrustum = false;
    for (const { poses, pose, direction, part, second } of choices.values()) {
      const originalService = { ...service, id: 'control-' + id, routeName: service.routeName ?? id };
      const originalPoses = collectTransit([originalService], date + second, player, 440);
      const timetable = ({ id, index, model, route, at, yaw, speed, stop, bellAt }) =>
        [id.replace(/^control-/, ''), index, model, route, at.e, at.n, yaw, speed, stop, bellAt];
      assert.deepEqual(poses.map(timetable), originalPoses.map(timetable));
      life.transit = poses;
      life.updateModels(0);
      const rendered = nearbyPublished(published(life), pose.at, p => p.model.startsWith(pose.model));
      const contacts = rendered ? wheelContacts(rendered) : [];
      const errors = contacts.map(p => ({ h: p.h, floor: support.floor(p.e, p.n) }))
        .filter(p => Number.isFinite(p.floor)).map(p => Math.abs(p.h - p.floor));
      results.push({ route: id, direction, part, second, wheels: contacts.length, supported: errors.length,
        residual: errors.length ? Math.max(...errors) : null, centre: centres.get([direction, part].join('/')) });
    }
  } finally {
    life.useFrustum = frustum;
    life.transit = original;
  }
  return results;
}

function belowDeckTrams(life, view, collectTransit) {
  const bridge = bridgeOf(view);
  if (!['ponte-dom-luis-i-porto-74m', 'ponte-25-de-abril-alcantara-79m'].includes(view.name)) return [];
  const services = life.landTransit.filter(s => ['15E', '18E', 'Porto-Tram-1', 'Porto-Tram-18'].includes(s.id));
  const atDate = Date.parse(view.date + 'T08:00:00Z') / 1000, player = life.ctx.player;
  const frame = bridgeCoordinates(bridge), found = new Map();
  for (let second = 0; second < 3 * 3600; second += 30) {
    for (const pose of collectTransit(services, atDate + second, player, 690)) {
      const [x, z] = frame.local(pose.at.e, pose.at.n);
      if (Math.abs(x) > frame.length / 2 + 420 || Math.abs(z) > 18 || pose.at.h >= 45) continue;
      const id = pose.id.split('/')[0];
      if (!found.has(id)) found.set(id, pose);
    }
  }
  const original = life.transit, frustum = life.useFrustum;
  try {
    life.useFrustum = false;
    life.transit = [...found.values()];
    life.updateModels(0);
    const instances = published(life);
    return [...found].map(([id, pose]) => {
      const mesh = nearbyPublished(instances, pose.at, p => p.model.startsWith(pose.model));
      return { id, routeDatum: pose.at.h, contact: mesh && minimumContact(mesh) };
    });
  } finally {
    life.transit = original;
    life.useFrustum = frustum;
  }
}

export function bridgeSnapshot(life, view) {
  const bridge = bridgeOf(view), spec = bridgeSpecs[bridge];
  const frame = bridgeCoordinates(bridge), rows = [];
  const { vehicles, walkers, remainder, graph } = life.simulation;
  const player = life.ctx.player, inRange = (p, r = 270) => Math.hypot(p.e - player.e, p.n - player.n) < r;
  const instances = published(life);
  const scenario = { roadWays: new Set(), road: [], walkway: [], services: [], parked: [] };
  for (const car of vehicles) {
    const source = car.lane.path.source;
    if (!spec.road.includes(source) || !inRange(car.at)) continue;
    scenario.roadWays.add(source);
    scenario.road.push(car.at.h);
    const at = sampleLane(car.lane, car.s + Math.min(car.advance ?? 0, car.speed * remainder));
    const mesh = nearbyPublished(instances, at, p => !p.parked && !p.model.startsWith('walker'));
    const floor = fittedDeck(bridge, source, at);
    if (!mesh || floor === undefined) continue;
    const h = minimumContact(mesh);
    rows.push({ role: /bus/i.test(mesh.model) ? 'bus' : 'car', source, h, reference: floor, residual: h - floor });
  }
  if (bridge === 'ponte-dom-luis-i') for (const walker of walkers) {
    const source = walker.lane.path.source;
    const at = sampleWalkLane(walker.lane, walker.s + walker.speed * remainder, {}, walker.lateral);
    if (!at || !inRange(at)) continue;
    const floor = fittedDeck(bridge, source, at);
    if (floor === undefined) continue;
    scenario.walkway.push([source, at.h]);
    const mesh = nearbyPublished(instances, at, p => p.model.startsWith('walker') && Math.abs(p.h - floor) < 1, .8);
    if (!mesh) continue;
    const h = minimumContact(mesh);
    rows.push({ role: floor > 50 ? 'upperWalker' : 'lowerWalker', source, h, reference: floor, residual: h - floor });
  }
  for (const pose of life.transit) {
    if (!inRange(pose.at) || !spec.train || !pose.id.startsWith(spec.train + '/')) continue;
    scenario.services.push([pose.id, pose.index, pose.at.h]);
    const [x, z] = frame.local(pose.at.e, pose.at.n);
    const profile = bridgeTrafficProfile(0, spec.railway[0]);
    if (x < profile.range[0] || x > profile.range[1] || Math.abs(z) > 5.2) continue;
    const mesh = nearbyPublished(instances, pose.at, p => p.model.startsWith(pose.model));
    if (!mesh) continue;
    const floor = spec.train === 'Alfa-Sul' ? 73.16 : 62.5;
    const h = minimumContact(mesh);
    rows.push({ role: spec.train, source: pose.id, h, reference: floor, residual: h - floor });
  }
  for (const p of instances.filter(p => p.parked && inRange(p))) {
    const [x, z] = frame.local(p.e, p.n);
    if (Math.abs(x) > frame.length / 2 || Math.abs(z) > 15) continue;
    scenario.parked.push([x, z, p.h]);
  }
  const roads = [...graph.edges.values()].filter(edge => spec.road.includes(edge.path.source))
    .map(edge => {
      const lane = edge.driving[0];
      if (!lane) return;
      const at = sampleLane(lane, edge.path.length / 2), expected = fittedDeck(bridge, edge.path.source, at);
      if (expected !== undefined && inRange(at)) return [edge.path.source, Number(at.h.toFixed(3)), expected];
    }).filter(Boolean);
  return { contacts: reportRows(rows), rows, paths: roads, scenario: { ...scenario, roadWays: [...scenario.roadWays] } };
}

export async function inspectBridges(views, { candidate = true, witnesses = true, rail = true, report } = {}) {
  return withBundle(candidate, async base => {
    const probe = await makeClientProbe(base);
    const { collectTransit } = await import(new URL('client/life/transit.js', base));
    const audits = [];
    for (const view of views) {
      let output;
      await probe(view, false, ({ life, tiles }) => {
        output = bridgeSnapshot(life, view);
        if (witnesses) {
          output.parked = bridgeParking(life, view, tiles);
          output.connections = bridgeConnections(life, view, tiles);
          output.witnesses = bridgeWitnesses(life, view, tiles);
        }
        if (rail) {
          output.railway = railwayWitnesses(life, view, collectTransit);
          output.tramsUnder = belowDeckTrams(life, view, collectTransit);
        }
      });
      const result = { view: view.name, bridge: bridgeOf(view), ...output };
      audits.push(result);
      report?.(result);
    }
    return audits;
  }, { baseRevision: initialRevision, transitSurfaces: true });
}

if (import.meta.main) {
  const names = process.argv.slice(2).filter(s => !s.startsWith('--'));
  const views = bridgeViews.filter(v => !names.length || names.some(name => v.name.includes(name)));
  if (!names.length || names.includes('alfa')) views.push(scheduledTrainView);
  await inspectBridges(views, {
    candidate: !process.argv.includes('--control'),
    witnesses: process.argv.includes('--witnesses'),
    rail: process.argv.includes('--rail'),
    report: ({ view, rows, ...output }) => console.log(view, JSON.stringify(output)),
  });
}
