import { readFileSync, writeFileSync } from 'node:fs';
import { unproject } from '../../shared/geo.js';
import { railBridgeProfiles } from '../../client/ground/rail-bridge-grades-data.js';
import { railCorridors } from '../../client/life/rail-corridors-data.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { railwayCases, surveyCorridor } from './rail-bridge-r24-survey.mjs';
import previous from './bridge-deck-r23-results.json' with { type: 'json' };

const [planFile, testFile, resultFile, cameraFile] = process.argv.slice(2);
const plans = JSON.parse(readFileSync(planFile, 'utf8'));
const diagnostics = readFileSync(testFile, 'utf8').split(/\r?\n/).flatMap(line => {
  const found = line.match(/(\{"id":.+\})/);
  return found ? [JSON.parse(found[1])] : [];
});
const priorRailCameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w358-r21.json', import.meta.url), 'utf8'));
const byId = new Map([
  [88507534, { previousClearanceM: 3.082, requiredClearanceM: 4.12 }],
  [88507576, { previousClearanceM: 4.387, requiredClearanceM: 4.50 }],
  [98935720, { previousClearanceM: 3.487, requiredClearanceM: 4.12 }],
]);
const round = value => Math.round(value * 100000) / 100000;
const world = createWorld(tileReader('data/tiles-v10'));
const cameras = [];
function view(name, e, n, h, near = false) {
  const [lon, lat] = unproject(0, e, n);
  const target = { lon, lat, h: Math.max(h, world.ground(0, e, n).h + 0.3) };
  for (const distance of near ? [19, 32, 54, 80] : [70, 95, 140, 180]) {
    for (let i = 0; i < 16; i++) {
      const angle = 2 * Math.PI * i / 16;
      const x = e + distance * Math.cos(angle), y = n + distance * Math.sin(angle);
      const altitude = Math.max(target.h + (near ? 7 : 24), world.ground(0, x, y).h + 6);
      const [eyeLon, eyeLat] = unproject(0, x, y);
      const camera = { name, lon: eyeLon, lat: eyeLat, h: altitude, yaw: Math.atan2(x - e, n - y),
        pitch: Math.atan2(target.h - altitude, distance), date: '2026-09-22', time: 12, wait: 50, mode: 'fly', target };
      if (!checkPose(world, camera).after.bad) return camera;
    }
  }
  throw new Error(`No clear absolute pose for ${name}`);
}

function project(path, lo, hi, e, n) {
  let best;
  for (let i = 1; i < path.lengths.length; i++) {
    if (path.lengths[i] < lo || path.lengths[i - 1] > hi) continue;
    const j = i * 3 - 3;
    const x = path.points[j], y = path.points[j + 1], dx = path.points[j + 3] - x, dy = path.points[j + 4] - y;
    const lengthSq = dx * dx + dy * dy;
    if (!lengthSq) continue;
    const t = Math.max(0, Math.min(1, ((e - x) * dx + (n - y) * dy) / lengthSq));
    const gap = Math.hypot(e - x - dx * t, n - y - dy * t);
    if (!best || gap < best.gap) {
      best = { gap, s: path.lengths[i - 1] + t * (path.lengths[i] - path.lengths[i - 1]) };
    }
  }
  return best;
}

const cases = railwayCases.map(row => {
  const { id } = row, measurement = diagnostics.find(p => p.id === id && p.count);
  const profiles = railBridgeProfiles.filter(p => p.corridor === id);
  const { lo, hi, sample, path } = surveyCorridor(row);
  const plan = plans.find(p => p.id === id), deck = profiles.find(p => p.id === id);
  const middle = sample((lo + hi) / 2);
  if (!deck) {
    cameras.push(view(`w354-r24-${id}-survey-control`, middle.e, middle.n, middle.track.h + 0.175));
    const west = sample(lo - 80);
    const approachCutM = 4.5, maxGrade = 0.045;
    const westMinimum = west.ground - approachCutM - 80 * maxGrade;
    const eastMinimum = westMinimum - (hi - lo) * maxGrade;
    return { id, status: 'needs verified adjacent-span and abutment survey', ...byId.get(id),
      deficitM: 0.113, existingTerminals: row.terminals,
      adjoiningBridgeWay: 1179853075, maxAnchorSearchM: 500, upperApproachGradePct: maxGrade * 100,
      constraintWitness: { westStationM: round(west.station), westGroundM: round(west.ground),
        approachCutM, minimumWestBaseM: round(westMinimum), minimumEastBaseM: round(eastMinimum),
        requiredRiseAtAdjoiningBridgeM: round(eastMinimum - row.terminals[1].currentAdjacentBaseM) },
      reason: 'No fit preserves the adjacent aperture and existing formation within the allowed earthworks.' };
  }
  if (!measurement) throw new Error(`Missing production mesh observations for ${id}`);
  const midpoint = deck.points[Math.floor(deck.points.length / 2)];
  cameras.push(view(`w354-r24-${id}-deck`, midpoint[0], midpoint[1], midpoint[2] + 0.8));
  const scheduled = priorRailCameras.find(camera => camera.rail.id === id);
  if (scheduled) {
    const ground = { ...scheduled, name: `w354-r24-${id}-scheduled` };
    if (id === 493318801) ground.target = { ...ground.target, h: 19.8 };
    if (!checkPose(world, ground).after.bad) cameras.push(ground);
  }
  if (plan) {
    for (const [direction, end] of (id === 493318801 ? [plan.first] : [plan.first, plan.last]).entries()) {
      const i = Math.floor(end.data.length * (direction ? 0.36 : 0.64)), q = end.data[i];
      cameras.push(view(`w354-r24-${id}-approach-${direction + 1}`, q.e, q.n, end.values[i] + 1, true));
    }
  }
  const shoulder = diagnostics.find(p => p.id === id && 'rectangleAfterM' in p);
  const rail = profiles.filter(p => !p.sharedRoad && ![123020859, 559724243, 99511377, 1490384254].includes(p.id));
  const projected = rail.flatMap(p => p.points.map(([e, n, h]) => {
    const { gap, s } = project(path, lo - 350, hi + 350, e, n);
    if (gap > 0.05) throw new Error(`Path projection outside the corridor for ${id}: ${gap}`);
    return [round(s), round(h + 0.175), e, n];
  })).sort((a, b) => a[0] - b[0]);
  const unique = projected.filter((p, i) => !i || p[0] - projected[i - 1][0] > 0.001);
  const routes = row.paths.map(spec => {
    const base = row.paths.find(p => p.pathIndex === 0).terminalStations;
    const stations = spec.terminalStations;
    const direct = (stations[1].stationM - stations[0].stationM) * (base[1].stationM - base[0].stationM) > 0;
    const shift = stations[0].stationM - (direct ? base[0].stationM : -base[0].stationM);
    const toStation = s => round((direct ? s : -s) + shift);
    const heads = unique.map(([s, h]) => [toStation(s), h]);
    const ties = [unique[0], unique.at(-1)].map(([s, h, e, n]) => [toStation(s), e, n, h]);
    return { route: spec.route, direction: spec.pathIndex, heads: direct ? heads : heads.reverse(), ties };
  });
  const witnesses = rail.flatMap(p => p.points.slice(1).flatMap(([e, n, h], i) => {
    if (i % 7) return [];
    const [x, y, z] = p.points[i], centre = [(e + x) / 2, (n + y) / 2], margin = 1.4;
    if (centre.some(c => c - 512 * Math.floor(c / 512) < margin ||
        512 * Math.ceil(c / 512) - c < margin)) return [];
    return [[...centre, e - x, n - y, (z + h) / 2 + 0.175].map(round)];
  }));
  const prior = id === 88507572 || id === 88540343 ? railCorridors.find(p => p.id === id) : undefined;
  const gauge = id === 493318801 ? 1 : 1.668;
  return { id, status: 'ground corrected; replay with updated Life profiles', gaugeM: id === 493318801 ? 1 : 1.668,
    ...byId.get(id), measurements: measurement, shoulder,
    ...(plan && { replacementApproaches: (id === 493318801 ? [plan.first] : [plan.first, plan.last])
      .map(({ data, distance, slope, cut, fill, outerHeight }) => ({ reachM: distance, gradePct: round(slope * 100),
        anchorBaseM: round(outerHeight), groundCutM: round(cut), fillOrSupportM: round(fill),
        outerWay: (data[0].station < lo ? data[0] : data.at(-1)).track.id })) }),
    ...(id === 493318801 && { stagedRoadAboveRailM: 3.365, commonDeckRoadAboveTrackBaseM: 0.15,
      commonDeckRailAboveRoadM: 0.025 }),
    profiles: profiles.map(({ id, points, sharedRail, sharedRoad }) => ({ id, points, sharedRail, sharedRoad })),
    lifeContract: prior ?? { id, gauge, witnesses, running: routes },
  };
});

writeFileSync(resultFile, JSON.stringify({
  datum: 'Absolute elevation in metres. Coordinates are PT-TM06. Track base + 0.175 m is rail head.',
  cases, pedestrianControls: previous.named,
}, null, 2) + '\n');
const priorCameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w354-r23.json', import.meta.url), 'utf8'));
cameras.push(...priorCameras.slice(0, 5).map(c => ({ ...c, name: c.name.replace('w354-r23-', 'w354-r24-control-') })));
writeFileSync(cameraFile, JSON.stringify(cameras, null, 2) + '\n');
