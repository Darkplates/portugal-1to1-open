import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { project, tileOf } from '../../shared/geo.js';
import { samplePath } from '../../client/life/graph.js';
import { collectTransit } from '../../client/life/transit.js';
import { MountedRailCorridors, railheadPair } from '../../client/life/rail-corridors.js';
import { railCorridors } from '../../client/life/rail-corridors-data.js';
import { encodePng } from '../../tools/qa/png.mjs';
import handoff from '../ground/rail-bridge-r24-results.json' with { type: 'json' };
import { makeClientProbe } from './civic-client.mjs';
import { LINEAR_THREE } from './civic-matrix.mjs';
import { published } from './bridge-traffic-client.mjs';
import { nearestBridge } from './rail-corridor-cameras.mjs';
import {
  matchingInstance, railProofLayer, stationOnPath, surfaceLookup, treads, unchanged,
} from './rail-corridor-client.mjs';

const root = new URL('../../', import.meta.url);
const manifest = new URL('tools/qa/cameras/polish-w358-r22.json', root);
const obstructions = ['gnd.terrain', 'gnd.water', 'gnd.asphalt', 'gnd.calcada', 'gnd.sett', 'gnd.kerb', 'gnd.dirt'];
const r21Shoulders = new Map([
  [88507572, [150883.08136, 20277.07699]],
  [88540343, [77592.28135, 93567.87699]],
]);
export const cases = handoff.cases.filter(row => row.lifeContract);
export const views = () => JSON.parse(readFileSync(manifest, 'utf8'));
const round = value => +value.toFixed(5);
const directionOf = pose => Number(pose.id.split('/')[1]);

function bridgeRange(record, path, origin) {
  const { points } = record.profiles.find(p => p.id === record.id);
  return [points[0], points.at(-1)].map(([e, n]) => stationOnPath(path, e, n, origin)).sort((a, b) => a - b);
}

function sectionStations(record, path, running) {
  const { heads, ties } = running, start = heads[0][0], end = heads.at(-1)[0], centre = (start + end) / 2;
  const [bridgeStart, bridgeEnd] = bridgeRange(record, path, centre);
  const joints = [...new Set([start, end, bridgeStart, bridgeEnd].map(s => +s.toFixed(3)))];
  if (record.id === 493318801) {
    // Both mouths and the junction where the shared south approach divides.
    const fork = stationOnPath(path, -27346.16, 111371.65, centre);
    if (Number.isFinite(fork)) joints.push(fork);
  }
  const special = joints.flatMap(s => [s - 3, s, s + 3]);
  // The R21 shoulder remedies are local to the bank ties, in addition to the span.
  const shoulder = r21Shoulders.get(record.id)?.[running.direction];
  if (shoulder !== undefined) {
    special.push(shoulder);
    for (const [s] of ties) special.push(s - 10, s - 4, s, s + 4, s + 10);
  }
  const count = Math.ceil((end - start) / 8);
  const stations = Array.from({ length: count + 1 }, (_, i) => start + (end - start) * i / count);
  return { joints, shoulder, stations: [...new Set([...stations, ...special, start - 8, end + 8].map(s => +s.toFixed(3)))].sort((a, b) => a - b) };
}

function scheduledSamples(life, view, record, service, dir, stations, mounted) {
  const player = life.ctx.player, { path } = service.directions[dir];
  const day = Date.parse(view.date + 'T00:00:00Z') / 1000;
  const start = day + Math.round(view.time * 3600) - 3600;
  const centre = (stations[0] + stations.at(-1)) / 2;
  const target = samplePath(path, centre);
  let trip, arrival;
  for (let t = start; t <= start + 28800 && !trip; t += 3) {
    for (const pose of collectTransit([service], t, player, 460, mounted)) {
      if (directionOf(pose) !== dir || Math.hypot(pose.at.e - target.e, pose.at.n - target.n) > 40) continue;
      trip = pose.id;
      arrival = t;
      break;
    }
  }
  assert.ok(trip, record.id + ' missing scheduled trip in direction ' + dir);
  const best = stations.map(() => undefined);
  for (let t = arrival - 170; t < arrival + 170; t += .06) {
    const poses = collectTransit([service], t, player, 460, mounted);
    for (const pose of poses) {
      if (pose.id !== trip) continue;
      const station = stationOnPath(path, pose.at.e, pose.at.n, centre, 285);
      if (!Number.isFinite(station)) continue;
      for (let i = 0; i < stations.length; i++) {
        const distance = Math.abs(station - stations[i]);
        if (distance > 2 || distance >= (best[i]?.distance ?? Infinity)) continue;
        best[i] = { pose, poses, t, station, distance };
      }
    }
  }
  assert.ok(best.every(Boolean), record.id + ' direction ' + dir + ' missed stations ' + stations.filter((_, i) => !best[i]));
  return best;
}

function joinStep(joints, path, gauge, steel) {
  return Math.max(...joints.map(s => {
    const samples = [-.40, -.20, .20, .40].map(offset => {
      const p = samplePath(path, s + offset, {}, .6);
      return railheadPair(steel, p.e, p.n, p.de, p.dn, p.h + 8, gauge);
    });
    assert.ok(samples.every(pair => pair.every(Number.isFinite)), 'missing running head at join ' + s);
    return Math.max(...samples[0].map((h, i) => Math.abs(2 * samples[1][i] - h - 2 * samples[2][i] + samples[3][i])));
  }));
}

function shellFloor(instance, surfaces) {
  const { vertices, m } = instance, widths = new Map(), floor = .53;
  for (let i = 0; i < vertices.length; i += 3) {
    if (Math.abs(vertices[i + 1] - floor) > 1e-5) continue;
    const z = vertices[i + 2], x = Math.abs(vertices[i]);
    widths.set(z, Math.max(x, widths.get(z) ?? 0));
  }
  const rings = [...widths].sort((a, b) => a[0] - b[0]);
  // The mapped diesel shell has four cross-sections, including its tapered ends.
  assert.equal(rings.length, 4, instance.model + ' lower shell geometry changed');
  let worst = { margin: Infinity };
  for (let j = 1; j < rings.length; j++) {
    const [a, u] = rings[j - 1], [b, v] = rings[j];
    const sections = Math.ceil((b - a) / .48);
    for (let i = 0; i <= sections; i++) {
      const t = i / sections, z = a + (b - a) * t, half = u + (v - u) * t;
      for (const x of [-half, -.67 * half, -.33 * half, 0, .33 * half, .67 * half, half]) {
        const h = instance.h + m[1] * x + m[5] * floor + m[9] * z;
        const e = instance.e + m[0] * x + m[4] * floor + m[8] * z;
        const n = instance.n - m[2] * x - m[6] * floor - m[10] * z;
        const roof = h + m[5] * (3.65 - floor);
        for (const [mesh, at] of surfaces) {
          const top = at(e, n, -Infinity), margin = h - top;
          if (top > roof && mesh !== 'gnd.terrain' && mesh !== 'gnd.water') continue;
          if (margin < worst.margin) worst = { margin, mesh, point: [e,n,h,top,roof].map(round) };
        }
      }
    }
  }
  return worst;
}

function checkRunning(life, tiles, view, record, service, mounted) {
  const { gauge, running } = record.lifeContract;
  const steel = surfaceLookup(tiles, 'gnd.rail');
  const surfaces = new Map(obstructions.map(key => [key, surfaceLookup(tiles, key, true)]));
  const original = life.transit, frustum = life.useFrustum;
  const rows = [];
  try {
    life.useFrustum = false;
    for (const run of running) {
      const { direction } = run, { path } = service.directions[direction];
      const { joints, shoulder, stations } = sectionStations(record, path, run);
      const scheduled = scheduledSamples(life, view, record, service, direction, stations, mounted);
      const poses = [];
      for (const sample of scheduled) {
        assert.equal(sample.pose.at.railCorridor, record.id, record.id + ' missing fit at ' + sample.station);
        assert.deepEqual(unchanged(sample.poses), unchanged(collectTransit([service], sample.t, life.ctx.player, 460)),
          record.id + ' scheduled train or station changed');
        life.transit = sample.poses;
        life.updateModels(0);
        const instance = matchingInstance(published(life), sample.pose);
        assert.ok(instance, record.id + ' carriage at ' + sample.station + ' was not submitted');
        const clearance = shellFloor(instance, surfaces);
        poses.push({
          station: round(sample.station), e: round(instance.e), n: round(instance.n), model: instance.model,
          body: clearance.margin, clearance,
          wheels: treads(instance, path, sample.station, steel, gauge),
        });
      }
      const contacts = poses.flatMap(p => p.wheels.map(w => ({ ...p, wheels: undefined, ...w })));
      const vertical = contacts.reduce((a, b) => Math.abs(a.delta) > Math.abs(b.delta) ? a : b);
      const lower = poses.reduce((a, b) => a.body < b.body ? a : b);
      const prior = shoulder === undefined ? undefined : poses[stations.indexOf(+shoulder.toFixed(3))];
      rows.push({
        direction, poses: poses.length, wheels: contacts.length,
        maxWheel: round(Math.abs(vertical.delta)), minTread: round(Math.min(...contacts.map(w => w.margin))),
        minBody: round(lower.body), joinStep: round(joinStep(joints, path, gauge, steel)),
        worstWheel: [vertical.station, vertical.e, vertical.n, vertical.model, vertical.head, vertical.h],
        worstBody: [lower.station, lower.e, lower.n, lower.model, lower.clearance.mesh, ...lower.clearance.point],
        r21Shoulder: prior && [round(shoulder),prior.station,round(prior.body),prior.clearance.mesh],
        violations: poses.filter(p => p.body < 0 || p.wheels.some(w => Math.abs(w.delta) > .3 || w.margin <= 0))
          .map(({ station, e, n, body, wheels }) => [station,e,n,round(body),
            round(Math.max(...wheels.map(w => Math.abs(w.delta)))),round(Math.min(...wheels.map(w => w.margin)))]),
      });
    }
    return rows;
  } finally {
    life.transit = original;
    life.useFrustum = frustum;
    life.updateModels(0);
  }
}

function sharedPavement(tiles, view, record) {
  const [e, n] = project(0, view.target.lon, view.target.lat), at = nearestBridge(record, e, n);
  const steel = surfaceLookup(tiles, 'gnd.rail'), asphalt = surfaceLookup(tiles, 'gnd.asphalt', true);
  const pair = railheadPair(steel, e, n, at.de, at.dn, at.h + .175, record.gaugeM);
  assert.ok(pair.every(h => Math.abs(h - at.h - .175) <= .028));
  const head = (pair[0] + pair[1]) / 2, road = asphalt(e, n, -Infinity);
  assert.ok(Math.abs(head - road - .025) < .035, 'Vouga steel and road no longer share one deck');
  return { head: round(head), road: round(road), gap: round(head - road) };
}

function diagnosticMount(record, tiles) {
  const { id, gauge, witnesses, running } = record.lifeContract;
  const keys = new Set(tiles.map(p => p.key));
  const steel = surfaceLookup(tiles, 'gnd.rail');
  for (const [e, n, de, dn, h] of witnesses) {
    assert.ok(keys.has('0/0/' + tileOf(0, e, n).join('/')), id + ' is missing a witness tile');
    const pair = railheadPair(steel, e, n, de, dn, h, gauge);
    assert.ok(pair.length === 2 && pair.every(y => Math.abs(y - h) <= .028),
      id + ' diagnostic must match the published steel');
  }
  // Only this audit-owned evaluator fits a held candidate. The worker,
  // tile meshes and the production Life registry keep their normal state.
  const mounted = new MountedRailCorridors();
  for (const pose of running) mounted.active.set(pose.route + '/' + pose.direction, [{ id, ...pose }]);
  return mounted;
}

export async function inspectR22(selected, {
  raster = false, running = true, diagnostics = false, report = () => {},
} = {}) {
  const probe = await makeClientProbe(root, LINEAR_THREE, { frameLayer: railProofLayer });
  for (const view of selected) {
    const record = cases.find(c => c.id === view.rail.id);
    let result;
    const frame = await probe(view, raster, ({ life, tiles }) => {
      const service = life.landTransit.find(s => s.id === view.rail.service);
      const held = railCorridors.find(c => c.id === record.id).heldByClearance === true;
      const active = () => [...life.mountedRail.active.values()].flat().some(p => p.id === record.id);
      assert.equal(active(), !held, view.name + ' production profile state');
      assert.ok(![...life.mountedRail.active.values()].flat().some(p => p.id === 88507576));
      const time = Date.parse(view.date + 'T00:00:00Z') / 1000 + view.time * 3600;
      const full = collectTransit([service], time, life.ctx.player, 460, life.mountedRail);
      const witnesses = tiles.filter(t => [...(life.mountedRail.tiles.get(t.key) ?? [])].some(c => c.id === record.id));
      assert.equal(Boolean(witnesses.length), !held);
      for (const tile of witnesses) {
        life.mountedRail.remove(tile.key);
        assert.equal(active(), false, tile.key);
        const partial = collectTransit([service], time, life.ctx.player, 460, life.mountedRail);
        assert.deepEqual(unchanged(partial), unchanged(full));
        assert.ok(!partial.some(p => p.at.railCorridor === record.id));
        life.mountedRail.add(tile.key, tile);
        assert.ok(active(), tile.key);
      }
      const section = p => {
        const track = nearestBridge(record, p.at.e, p.at.n);
        return p.id.startsWith(service.id + '/') && directionOf(p) === view.rail.direction &&
          track.gap < .2 && track.progress > .025 && track.progress < .975;
      };
      const stock = life.transit.filter(section);
      assert.ok(stock.length && stock.every(p => (p.at.railCorridor === record.id) === !held), view.name + ' scheduled train');
      if (held) assert.deepEqual(full, collectTransit([service], time, life.ctx.player, 460));
      const diagnostic = held && diagnostics;
      const mounted = diagnostic ? diagnosticMount(record, tiles) : life.mountedRail;
      if (diagnostic) {
        life.transit = collectTransit([service], time, life.ctx.player, 460, mounted);
        life.updateModels(0);
      }
      const scene = published(life);
      const onBridge = life.transit.filter(section).map(p => matchingInstance(scene, p)).filter(Boolean);
      assert.ok(onBridge.length, view.name + ' did not submit the scheduled train on the bridge');
      result = { name: view.name, enabled: !held, diagnostic, tiles: witnesses.length,
        onBridge: onBridge.map(p => ({ e: p.e, n: p.n, model: p.model })) };
      if (running && (diagnostic || !held)) result.running = checkRunning(life, tiles, view, record, service, mounted);
      if (record.id === 493318801) result.sharedPavement = sharedPavement(tiles, view, record);
    });
    if (raster) {
      assert.equal(result.diagnostic, Boolean(view.rail.clearanceDiagnostic), view.name + ' proof mode');
      result.pixels = result.onBridge.map(p => frame.subjects.find(s => s.name === p.model && Math.hypot(s.e - p.e, s.n - p.n) < .09)?.pixels ?? 0);
      assert.ok(result.pixels.some(n => n >= 450), view.name + ' train occluded by mounted geometry');
      const folder = new URL('r22/', import.meta.url);
      mkdirSync(folder, { recursive: true });
      writeFileSync(new URL(view.name + '.png', folder), encodePng({ width: 1280, height: 720, rgba: frame.rgba }));
    }
    report(result);
    globalThis.gc?.();
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const ids = args.filter(a => /^\d+$/.test(a));
  await inspectR22(views().filter(v => !ids.length || ids.includes(String(v.rail.id))), {
    raster: args.includes('--png'), diagnostics: args.includes('--clearance-diagnostics'),
    running: !args.includes('--frame-only'), report: row => console.log(JSON.stringify(row)),
  });
}
