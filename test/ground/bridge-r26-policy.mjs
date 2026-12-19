import { readFileSync, writeFileSync } from 'node:fs';
import { RF } from '../../shared/enums.js';
import { spanAxis, spanStation } from '../../client/ground/bridge-span-grade.js';
import { readBridgeTile, tilesForBridge } from './bridge-contact-screen.mjs';

const [inventoryFile, proofFile, previousFile, output] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const inventory = read(inventoryFile);
const candidate = read(proofFile), previous = read(previousFile);
const key = (zone, id) => `${zone}/${id}`;
const prior = new Map(previous.spans.map(row => [key(row.zone, row.id), row]));
const work = new Set(candidate.spans.map(row => key(row.zone, row.id)));
const offsets = new Map(readFileSync(new URL('./bridge-deck-r23-results.csv', import.meta.url), 'utf8').trim().split(/\r?\n/).slice(1)
  .map(line => {
    const values = line.split(',');
    return [key(values[0], values[1]), Number(values.at(-1))];
  }));
const pedestrian = new Set(['footway', 'pedestrian', 'steps', 'path', 'cycleway']);
const motorways = new Set(['motorway', 'motorway_link']);
// The architect reviewed these specific surfaces. The first three keep
// their independently established abutments and the footway joins two
// different landings at their original heights.
const verifiedCurves = new Set(['0/98309514', '0/299167390', '0/127350640', '0/677662111']);
const rejected = new Set(), restoreNative = new Set();
for (const row of candidate.spans) {
  const { zone, id, highway, railway, max } = row, member = key(zone, id);
  const earlier = prior.get(member)?.max;
  const protectedWay = railway || pedestrian.has(highway);
  // Keep the approved approach/rail repairs when the underlying reference
  // already differed from master and the smoothing added no large change.
  if (!verifiedCurves.has(member) &&
      (motorways.has(highway) || max?.m > 3 && (!protectedWay || earlier?.m <= 3 || offsets.get(member) > 3 ||
        !railway && Math.abs(max.m - (earlier?.m ?? 0)) > 0.05))) {
    rejected.add(member);
  }
}
for (const row of candidate.pairs.filter(row => row.before.m > 1 || row.after.m > 1)) {
  for (const id of row.ids) {
    const member = key(row.zone, id);
    if (work.has(member)) rejected.add(member);
  }
}

// These isolated spans were measured against the matching lanes and the
// unchanged v10 terminal road nodes. Ordinary one-way grades are left baked.
const verified = [
  [77740766, [309607640, 729385352]],
  [77740852, [115303911, 731903210]],
  [513104250, [93358195, 513102007]],
  [513104251, [513102008, 79704365]],
  [64106220, [95384883, 64106241]],
  [64106222, [64106227, 64106236]],
];
const coupled = [];
for (const [id, continuations] of verified) {
  const way = inventory.ways.find(row => row.zone === 0 && row.id === id);
  const tiles = [...tilesForBridge(0, way.pts)].map(key => readBridgeTile('data/tiles-v10', key)).filter(Boolean);
  const axis = spanAxis(way.pts);
  const anchors = [];
  for (const [end, [e, n]] of [way.pts[0], way.pts.at(-1)].entries()) {
    const matches = [];
    for (const tile of tiles) for (const road of tile.roads) {
      if (road.id !== continuations[end] || road.flags & RF.TUNNEL) continue;
      for (let i = 0; i < road.z.length; i++) {
        const x = tile.originX + road.pts[2 * i], y = tile.originY + road.pts[2 * i + 1];
        if (Math.hypot(x - e, y - n) < 0.035) matches.push({ id: road.id, h: road.z[i] });
      }
    }
    if (!matches.length || Math.max(...matches.map(p => p.h)) - Math.min(...matches.map(p => p.h)) > 0.035) {
      throw new Error(`The motorway abutment for ${id} does not have a single unchanged v10 approach level`);
    }
    anchors.push(matches[0]);
  }
  const points = way.pts.map(([e, n], i) => [e, n,
    anchors[0].h + (anchors[1].h - anchors[0].h) * axis.stations[i] / axis.length]);
  const es = points.map(p => p[0]), ns = points.map(p => p[1]);
  coupled.push({ zone: 0, id, bounds: [Math.min(...es), Math.min(...ns), Math.max(...es), Math.max(...ns)],
    points, sampleStep: 4, approaches: [] });
  restoreNative.add(key(0, id));
  console.log(id, anchors);
}
// Amieira has no matching separate way. Its original running grade is
// the measured low slab and supersedes the older standalone fit.
restoreNative.add('0/102251711');
const amieira = inventory.ways.find(way => way.zone === 0 && way.id === 102251711);
const amieiraAxis = spanAxis(amieira.pts);
const nativePoints = new Map();
for (const key of tilesForBridge(0, amieira.pts)) {
  const tile = readBridgeTile('data/tiles-v10', key);
  for (const road of tile?.roads ?? []) {
    if (road.id !== amieira.id || !(road.flags & RF.BRIDGE)) continue;
    for (let i = 0; i < road.z.length; i++) {
      const e = Math.round((tile.originX + road.pts[2 * i]) * 100) / 100;
      const n = Math.round((tile.originY + road.pts[2 * i + 1]) * 100) / 100;
      nativePoints.set(`${e}/${n}`, [e, n, road.z[i]]);
    }
  }
}
const amieiraPoints = [...nativePoints.values()].sort((a, b) =>
  spanStation(amieiraAxis, a[0], a[1]) - spanStation(amieiraAxis, b[0], b[1]));
const eastings = amieiraPoints.map(point => point[0]), northings = amieiraPoints.map(point => point[1]);
const nativeCut = { zone: 0, id: amieira.id, points: amieiraPoints, cut: 3, half: 4.5,
  bounds: [Math.min(...eastings), Math.min(...northings), Math.max(...eastings), Math.max(...northings)] };

const format = values => {
  const ordered = [...values].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const lines = [];
  for (let i = 0; i < ordered.length; i += 9) lines.push('  ' + ordered.slice(i, i + 9).map(v => JSON.stringify(v)).join(', ') + ',');
  return lines.join('\n');
};
writeFileSync(output, `// Generated from the v10 and pinned master grade audit by bridge-r26-policy.mjs.
export const suppressedSpanGrades = new Set([
${format(rejected)}
]);

export const nativeBridgeGrades = new Set([
${format(restoreNative)}
]);

export const pairedAbutmentGrades = [
${coupled.map(row => '  ' + JSON.stringify(row) + ',').join('\n')}
];

export const lowDeckTerrainCuts = [
  ...pairedAbutmentGrades.filter(({ id }) => id !== 513104250 && id !== 513104251)
    .map(({ zone, id, points, bounds }) => ({ zone, id, points, bounds, half: 6, cut: id === 77740766 || id === 77740852 ? 6 : 2 })),
  ${JSON.stringify(nativeCut)},
];
`);
console.log({ rejected: rejected.size, native: restoreNative.size, coupled: coupled.length });
