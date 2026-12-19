import assert from 'node:assert/strict';
import { bridgeForLandmark, bridgeStation } from '../../client/landmarks/bridge-decks.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import { sampleLane } from '../../client/life/graph.js';
import { roadSkin } from '../../client/life/transport-variants.js';
import { bridgeCoordinates, bridgeTiles } from '../landmarks/traffic-evidence.mjs';
import { clientReader } from '../ground/w354-r10-client.mjs';
import { RF, ROAD } from '../../shared/enums.js';
import { bridgeWay, groundSurface, nearbyPublished, published, wayReference, wheelContacts } from './bridge-traffic-client.mjs';
import { makeClientProbe, withBundle } from './civic-client.mjs';
import manifest from '../../tools/qa/cameras/polish-w341-r22.json' with { type: 'json' };

export const crossingViews = manifest.map(view => ({ ...view, weather: 'clear_nortada' }));
export const crossingRevision = '701b4ee';
const saoJoao = 'ponte-sao-joao', mariaPia = 'ponte-maria-pia';
const services = ['Alfa-Norte', 'CP-Porto-Aveiro'];
const roadRole = car => /bus/i.test(roadSkin(car)) ? 'bus' : 'car';
const railCamera = crossingViews.find(view => view.name.startsWith(saoJoao + '-near'));
export const scheduledRailViews = [
  { ...railCamera, service: 'Alfa-Norte', name: railCamera.name + '-alfa-service', time: 29724 / 3600 },
  { ...railCamera, service: 'CP-Porto-Aveiro', name: railCamera.name + '-regional-service', time: 25125 / 3600 },
];

function bridgeOf(view) {
  return view.name.replace(/-(?:near|far)-\d+m(?:-(?:alfa|regional)-service)?$/, '');
}

function roadReference(life, view, tiles) {
  const bridge = bridgeOf(view), reference = wayReference(tiles, bridge), ground = groundSurface(tiles);
  const profileOf = source => bridgeWay(bridge, source) && bridgeTrafficProfile(0, source);
  const poses = new Map(), player = life.ctx.player;
  for (const { driving } of life.simulation.graph.edges.values()) for (const lane of driving) {
    const { source, length } = lane.path, profile = profileOf(source);
    if (!profile || length < 7) continue;
    const steps = Math.ceil(length / 16);
    for (let i = 0; i < steps; i++) {
      const s = length * (i + .5) / steps, at = sampleLane(lane, s);
      const { axis, range: [lo, hi], blend } = profile;
      const station = bridgeStation(axis, at.e, at.n);
      if (station < lo - blend || station > hi + blend) continue;
      const direction = Math.sign(at.de * axis.de + at.dn * axis.dn);
      const part = station < lo ? 'nearJoin' : station > hi ? 'farJoin' : 'deck';
      const key = [part, direction, part === 'deck' ? source : Math.floor(station / 45),
        source === 278457026 ? lane.index : ''].join('/');
      const d = Math.hypot(at.e - player.e, at.n - player.n);
      if (d < (poses.get(key)?.d ?? 900)) poses.set(key, { lane, s, at, source, station, direction, part, d });
    }
  }
  function read(car, instances, role) {
    const at = sampleLane(car.lane, car.s + Math.min(car.advance ?? 0, car.speed * life.simulation.remainder));
    const { axis, range: [lo, hi], blend } = profileOf(car.lane.path.source);
    const station = bridgeStation(axis, at.e, at.n);
    if (station < lo - blend || station > hi + blend) return;
    const instance = nearbyPublished(instances, at, p => !p.parked && p.model.startsWith(roadSkin(car)), .08);
    if (!instance) return;
    const wheels = wheelContacts(instance).map(p => {
      const grade = reference(car.lane.path.source, p.e, p.n);
      const authored = grade?.h;
      if (authored === undefined) return { h: p.h };
      const floor = ground(p.e, p.n, authored, Infinity, true);
      return { h: p.h, authored, floor,
        ...(floor === undefined || Math.abs(p.h - floor) > .3 ? { e: p.e, n: p.n, lateral: grade.distance } : {}) };
    });
    return { role, source: car.lane.path.source, part: station < lo ? 'nearJoin' : station > hi ? 'farJoin' : 'deck',
      station, direction: Math.sign(at.de * axis.de + at.dn * axis.dn),
      centre: at.h, wheels,
      ...(wheels.some(p => p.floor === undefined || Math.abs(p.h - p.floor) > .3)
        ? { vehicle: instance.model, offset: car.lane.offset, e: at.e, n: at.n } : {}) };
  }
  const real = published(life);
  const natural = life.simulation.vehicles.filter(car => profileOf(car.lane.path.source))
    .map(car => read(car, real, roadRole(car))).filter(Boolean);
  const parked = real.filter(p => p.parked && [...poses.values()].some(({ at }) =>
    Math.hypot(at.e - p.e, at.n - p.n) < 8 && Math.abs(at.h - p.h) < .3)).length;
  const { simulation } = life, initial = [simulation.vehicles, simulation.walkers, life.useFrustum], staged = [];
  try {
    life.useFrustum = false;
    simulation.walkers = [];
    for (const [role, size, model] of [['car', 4.5, 'saloon'], ['bus', 10.5, 'bus']]) {
      simulation.vehicles = [...poses.values()].map((p, i) => ({ ...p, size, model, speed: 0, seed: 24 + i * 2 }));
      life.updateModels(0);
      const instances = published(life);
      for (const car of simulation.vehicles) staged.push(read(car, instances, role) ??
        { role, source: car.source, part: car.part, station: car.station, direction: car.direction, missing: 'instance' });
    }
  } finally {
    [simulation.vehicles, simulation.walkers, life.useFrustum] = initial;
  }
  return { natural, staged, parked };
}

function railProbe(life, view, tiles, collectTransit, wheelTiles = tiles) {
  const bridge = bridgeOf(view), frame = bridgeCoordinates(bridge), player = life.ctx.player;
  const day = Date.parse(view.date + 'T00:00:00Z') / 1000, found = new Map();
  const railways = life.landTransit.filter(s => services.includes(s.id));
  assert.equal(railways.length, 2);
  const profile = bridgeTrafficProfile(0, 14262188), [lo, hi] = profile.range;
  const railFloor = groundSurface(wheelTiles, new Set(['gnd.rail']));
  const track = bridge === saoJoao && wayReference(tiles, bridge);
  const contactTrack = wheelTiles === tiles ? track : wayReference(wheelTiles, bridge);
  const ways = [14262188, 142939380, 95120116, 210073268, 142939391, 142939382];
  const findTrack = (e, n, limit, source = track) => {
    let best, nearest = limit;
    for (const id of ways) {
      const ref = source(id, e, n);
      if (!ref || ref.distance >= nearest) continue;
      nearest = ref.distance;
      best = { h: ref.h + .175, id, d: nearest, de: ref.de, dn: ref.dn };
    }
    return best;
  };
  function contact(p) {
    const ref = findTrack(p.e, p.n, 3.4, contactTrack);
    const { h, de, dn } = ref ?? { h: 64.975, ...profile.axis };
    const len = Math.hypot(de, dn);
    // The wheel mesh uses a decorative flange. Seek a narrow railhead below
    // its footprint and immediately beside it along the track's cross-axis.
    let floor, railOffset;
    for (const offset of [0, -.05, .05, -.10, .10, -.18, .18, -.28, .28, -.42, .42, -.58, .58, -.72, .72]) {
      const observed = railFloor(p.e - offset * dn / len, p.n + offset * de / len, h, Infinity, true);
      if (observed === undefined || floor !== undefined && Math.abs(floor - h) <= Math.abs(observed - h)) continue;
      floor = observed;
      railOffset = offset;
      if (Math.abs(floor - h) < .004) break;
    }
    return { h: p.h, expected: ref?.h, floor, railOffset };
  }
  const real = published(life);
  const natural = bridge === saoJoao ? life.transit.flatMap(pose => {
    if (!services.includes(pose.id.split('/')[0])) return [];
    const [s, across] = frame.local(pose.at.e, pose.at.n);
    if (s < lo || s > hi || Math.abs(across) > 42 || !findTrack(pose.at.e, pose.at.n, 2.8)) return [];
    const instance = nearbyPublished(real, pose.at, p => p.model.startsWith(pose.model) || pose.model.startsWith('alfa') && p.model.startsWith('intercity'));
    return instance ? [{ id: pose.id, index: pose.index, station: s }] : [];
  }) : [];
  if (view.service) return { rail: [], natural };
  for (let second = 0; second < 86400; second += 3) {
    const poses = collectTransit(railways, day + second, player, 850);
    for (const pose of poses) {
      const [s, across] = frame.local(pose.at.e, pose.at.n);
      if (bridge === mariaPia) {
        assert.ok(Math.abs(s) > frame.length / 2 || Math.abs(across) > 3, 'Active scheduled train on Maria Pia');
        continue;
      }
      if (s < lo - profile.blend || s > hi + profile.blend || Math.abs(across) > 42) continue;
      const floor = findTrack(pose.at.e, pose.at.n, 2.8);
      if (!floor) continue;
      const [id, direction] = pose.id.split('/');
      const part = s < lo ? 'nearJoin' : s > hi ? 'farJoin' : 'deck';
      const key = [id, direction, part, part === 'deck' && Math.floor(s / 150)].join('/');
      const d = Math.hypot(pose.at.e - player.e, pose.at.n - player.n);
      const sample = found.get(key) ?? { id, direction: Number(direction), part, maxCentre: 0, samples: 0,
        first: Infinity, last: -Infinity, maxAcross: 0, d: Infinity };
      sample.samples++;
      sample.first = Math.min(sample.first, s);
      sample.last = Math.max(sample.last, s);
      sample.maxAcross = Math.max(sample.maxAcross, Math.abs(across));
      sample.maxCentre = Math.max(sample.maxCentre, Math.abs(pose.at.h + .067 - floor.h));
      if (d < sample.d) Object.assign(sample, { d, pose, second, poses, station: s, railWay: floor.id });
      found.set(key, sample);
    }
  }
  const initial = [life.transit, life.useFrustum], samples = [];
  try {
    life.useFrustum = false;
    for (const { d, poses, pose, ...sample } of found.values()) {
      life.transit = poses;
      life.updateModels(0);
      const instance = nearbyPublished(published(life), pose.at,
        p => p.model.startsWith(pose.model) || pose.model.startsWith('alfa') && p.model.startsWith('intercity'));
      const wheels = instance ? wheelContacts(instance) : [];
      samples.push({ ...sample, low: pose.at.h + .067, wheels: wheels.map(contact) });
    }
  } finally {
    [life.transit, life.useFrustum] = initial;
  }
  return { rail: samples, natural };
}

export async function inspectCrossings(views, report) {
  return withBundle(true, async base => {
    const probe = await makeClientProbe(base);
    const { collectTransit } = await import(new URL('client/life/transit.js', base));
    const { listenForTiles } = await import(new URL('client/workers/tile-worker.js', base));
    const result = [];
    for (const view of views) {
      const bridge = bridgeOf(view), ids = bridgeForLandmark(bridge).ids;
      // The streamed L0 set extends one row farther than this camera fixture.
      // Keep carriage selection and timetable playback on the original tiles.
      const contactTile = view.name.startsWith(saoJoao + '-far-') ? await clientReader(listenForTiles)(-76, 318) : undefined;
      let output;
      await probe(view, false, ({ life, tiles }) => {
        if (bridge === mariaPia) {
          assert.ok(!bridgeTiles(bridge).some(tile => tile.roads.some(r =>
            ids.includes(r.id) && r.cls === ROAD.RAIL && !(r.flags & RF.TUNNEL))), 'Active mapped railway on Maria Pia');
        }
        output = bridge === saoJoao || bridge === mariaPia
          ? railProbe(life, view, tiles, collectTransit, contactTile ? [...tiles, contactTile] : tiles)
          : roadReference(life, view, tiles);
      });
      const record = { view: view.name, bridge, ...output };
      result.push(record);
      report?.(record);
    }
    return result;
  }, { baseRevision: crossingRevision, transitSurfaces: true });
}

if (import.meta.main) {
  const names = process.argv.slice(2);
  await inspectCrossings([...crossingViews, ...scheduledRailViews].filter(v => !names.length || names.some(name => v.name.includes(name))),
    result => console.log(result.view, JSON.stringify(result)));
}
