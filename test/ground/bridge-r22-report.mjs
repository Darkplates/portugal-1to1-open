import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { corridorRepairs } from '../../client/ground/bridge-abutment-r22-data.js';
import routes from '../../client/life/routes.generated.js';
import { decodePath } from '../../client/life/transit.js';
import { gradeStats, isRail, makeCorridorProbe } from './bridge-r22-evidence.mjs';
import { measureBridgeMeshes } from './bridge-contact-mesh.mjs';

const [baseline, candidate, decisions, output] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const key = ({ zone, id }) => `${zone}/${id}`;
const initial = new Map(read(baseline).rows.map(row => [key(row), row]));
const final = read(candidate).rows;
const current = new Map(final.map(row => [key(row), row]));
const { audit, railway } = read(decisions);
const repaired = new Map(corridorRepairs.filter(r => !r.approachProfile).map(r => [key(r), r]));
const results = measureBridgeMeshes({ rows: final.filter(row => repaired.has(key(row))) }, 'data/tiles-v10');
const meshes = new Map(results.rows.map(row => [key(row), row.mesh]));
const probe = makeCorridorProbe();
const round = value => Math.round(value * 1000) / 1000;
const knot = points => points.map(round);

function measure(row) {
  return { stepM: round(row.step.m), burialM: round(row.sink.m), sampledPeakClearanceM: round(row.clearance.m) };
}

const cases = [];
for (const row of audit) {
  const k = key(row), old = initial.get(k), now = current.get(k), record = repaired.get(k);
  const grades = gradeStats(now.tiles, row.id);
  let mounted;
  if (record) {
    const mesh = meshes.get(k);
    mounted = await probe(record, isRail(old.cls), { dense: true });
    assert.ok(now.step.m < 0.02 && now.sink.m < 0.05, k);
    assert.ok(mesh?.tested && !mesh.unsupported && mesh.max.m < 0.3, `${k} has running surface contact`);
    assert.ok(mounted.rays && mounted.missing === 0 && mounted.terrainAboveM <= 0.02 &&
      mounted.waterAboveM <= 0.02 && mounted.peakClearanceM > 4, `${k} has exposed pavement and retains clearance`);
    mounted = { ...mounted, sectionContacts: mesh.tested, maximumContactErrorM: round(Math.max(mesh.max.m, mounted.errorM)) };
  }
  cases.push({ zone: row.zone, id: row.id, name: row.name || undefined,
    category: isRail(old.cls) ? 'rail without matching scheduled service' : old.highway,
    before: { ...measure(old), maximumSpanGradePct: grades.baked },
    after: { ...measure(now), maximumSpanGradePct: grades.mounted },
    ...(record ? { status: 'repaired', approaches: row.profiles.filter(p => p.approachProfile).map(p => p.id),
      outerTies: row.anchors.map(knot), mounted }
      : { status: 'retained', reason: row.reason, blocker: row.conflict, outerTies: row.anchors?.map(knot) }) });
}

const newSteps = final.filter(row => row.step.m > 0.3 && initial.get(key(row)).step.m <= 0.3);
assert.deepEqual(newSteps.map(key), []);

function routeStation(path, e, n) {
  let result, best = Infinity;
  const { points, lengths, hidden } = path;
  for (let i = 3; i < points.length; i += 3) {
    if (hidden[i / 3]) continue;
    const ax = points[i - 3], ay = points[i - 2], dx = points[i] - ax, dy = points[i + 1] - ay;
    const squared = dx * dx + dy * dy;
    if (squared <= 0) continue;
    const t = Math.max(0, Math.min(1, ((e - ax) * dx + (n - ay) * dy) / squared));
    const error = Math.hypot(e - ax - t * dx, n - ay - t * dy);
    if (error >= best) continue;
    const j = i / 3;
    best = error;
    result = { stationM: round(lengths[j - 1] + t * (lengths[j] - lengths[j - 1])), offsetM: round(error) };
  }
  return result;
}

const railCases = railway.map(row => {
  const bridge = initial.get(key(row));
  const terminals = row.joins.filter(j => j.continuation).map(j => ({ east: round(j.e), north: round(j.n),
    currentDeckBaseM: round(j.h), adjacentWay: j.continuation.id, currentAdjacentBaseM: round(j.continuation.h),
    currentAdjacentHeadM: round(j.continuation.h + 0.175), transitionRunForCurrentMismatchAt4_5PctM: round(Math.abs(j.h - j.continuation.h) / 0.045) }));
  const tiePoints = row.profiles ? row.anchors : terminals.map(({ east, north }) => [east, north]);
  const paths = routes.filter(r => row.services.includes(r.id)).flatMap(route =>
    route.paths.map((record, pathIndex) => {
      const path = decodePath(record);
      return { route: route.id, pathIndex, terminalStations: tiePoints.map(([e, n]) => routeStation(path, e, n)) };
    }));
  return { zone: row.zone, id: row.id, name: row.name, services: row.services, terminals,
    unchangedStepM: round(bridge.step.m), paths, gradeLimitPct: 4.5,
    ...(row.profiles ? { status: 'proposed shared profile, not installed', outerTies: row.anchors.map(knot),
      profiles: row.profiles.map(({ id, points, cut }) => ({ id, points: points.map(knot), cutLimitM: cut })) }
      : { status: 'joint survey required before selecting a grade', reason: row.reason, blocker: row.conflict,
        trialOuterTies: row.anchors?.map(knot) }) };
});

const crep = current.get('0/150639236');
const dz = Math.abs(crep.joins[0].h - crep.joins[1].h);
const link = { id: crep.id, lengthM: round(crep.lengthOnDisk), riseM: round(dz), stepM: round(crep.step.m),
  ...gradeStats(crep.tiles, crep.id), minimumMeanGradePct: round(100 * dz / crep.lengthOnDisk),
  additionalRunAt14PctM: round(dz / 0.14 - crep.lengthOnDisk),
  connectedWays: crep.joins.map(j => ({ id: j.continuation.id, elevationM: round(j.h) })) };
const fixed = cases.filter(row => row.status === 'repaired');
const summary = { screened: final.length, fixed: fixed.length, remaining: cases.length - fixed.length,
  newSteps: newSteps.length, scheduledRailCases: railCases.length,
  sectionContacts: fixed.reduce((sum, row) => sum + row.mounted.sectionContacts, 0),
  terrainAndWaterRays: fixed.reduce((sum, row) => sum + row.mounted.rays, 0),
  maximumContactErrorM: Math.max(...fixed.map(row => row.mounted.maximumContactErrorM)),
  minimumMountedPeakClearanceM: Math.min(...fixed.map(row => row.mounted.peakClearanceM)) };
writeFileSync(output, JSON.stringify({ summary, cases, crep: link, railway: {
  knots: '[easting, northing, base elevation], metres in PT-TM06 and the v10 vertical datum',
  interpolation: 'Piecewise linear on the matched OSM way chain. Use only visible segments of the named route and selected path.',
  railheadLiftM: 0.175, currentTrainSubmissionLiftM: 0.067, targetPoseOffsetM: 0.108,
  validation: 'Fit centre and pitch from the same corrected path. All wheels within 0.30 m of mounted steel in both directions. Deploy the new rail mesh and Life grades together.',
  cases: railCases,
} }, null, 2) + '\n');
console.log(summary);
