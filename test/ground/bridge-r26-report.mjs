import { readFileSync, writeFileSync } from 'node:fs';
import { tileOf, unproject } from '../../shared/geo.js';
import { nativeBridgeGrades, pairedAbutmentGrades, suppressedSpanGrades } from '../../client/ground/bridge-span-grade-r26-data.js';
import { waterfrontDecks } from '../../client/ground/decks.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { ROAD_LIFT } from '../../client/ground/roads.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { readBridgeTile } from './bridge-contact-screen.mjs';
import { bridgeRays } from './bridge-contact-mesh.mjs';
import { clientReader } from './w354-r10-client.mjs';

const [priorFile, afterFile, beforeFile, outputFile, cameraFile, inventoryFile] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const previous = read(priorFile), candidate = read(beforeFile), corrected = read(afterFile);
const sources = new Map(read(inventoryFile).ways.map(way => [way.id, way]));
const coupled = new Set(pairedAbutmentGrades.map(row => `${row.zone}/${row.id}`));
const member = ({ zone, id }) => `${zone}/${id}`;
const pairId = ({ zone, ids }) => `${zone}/${Math.min(...ids)}/${Math.max(...ids)}`;
function deckDecision(key) {
  if (coupled.has(key)) return 'low profile pinned to both v10 abutments';
  if (nativeBridgeGrades.has(key)) return 'restore master grade';
  if (suppressedSpanGrades.has(key)) return 'restore pre-Round-23 grade';
  return 'retain approved short-span or pedestrian correction';
}
const named = new Map([
  [77740766, 'portuzelo'],
  [513104250, 'canas'],
  [102251711, 'amieira'],
  [185887241, 'scut-nordeste'],
  [621978281, 'track-621978281'],
  [24769945, 'en125'],
  [507581980, 'path-507581980'],
  [64106220, 'a28-64106220'],
]);
const p = new Map(previous.spans.map(row => [member(row), row]));
const q = new Map(corrected.spans.map(row => [member(row), row]));
const originalPairs = new Map(previous.pairs.map(row => [pairId(row), row]));
const finalPairs = new Map(corrected.pairs.map(row => [pairId(row), row]));
const decks = candidate.spans.filter(row => row.max?.m > 3).map(row => {
  const key = member(row), prior = p.get(key), after = q.get(key);
  return { ...row, preRound23: prior.max, corrected: after.max, abutmentsM: after.terminalM, decision: deckDecision(key) };
}).sort((a, b) => b.max.m - a.max.m);
const pairs = candidate.pairs.filter(row => row.after.m > 1).map(row => {
  const final = finalPairs.get(pairId(row)), original = originalPairs.get(pairId(row));
  const status = final.after.m <= 1 ? 'within 1 m' : 'remaining separation already exceeds 1 m in master';
  return { ...row, preRound23: original.after, corrected: final.after, status };
}).sort((a, b) => b.after.m - a.after.m);
const inherited = corrected.pairs.filter(row => row.after.m > 1).map(row => ({
  ...row, preRound23: originalPairs.get(pairId(row)).after,
  reviewedRound23: candidate.pairs.find(pair => pairId(pair) === pairId(row)).after,
}));

function nearbyGrade(tile, id, east, north) {
  const x = east - tile.originX, y = north - tile.originY;
  const overlay = waterfrontDecks(tile).roads;
  let best;
  for (const raw of tile.roads) {
    if (raw.id !== id) continue;
    const way = overlay.get(raw) ?? raw;
    for (let i = 1; i < way.z.length; i++) {
      const j = 2 * i - 2, ax = way.pts[j], ay = way.pts[j + 1];
      const dx = way.pts[j + 2] - ax, dy = way.pts[j + 3] - ay, length = Math.hypot(dx, dy);
      if (length < 0.01) continue;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (length * length)));
      const e = ax + dx * u, n = ay + dy * u, distance = Math.hypot(e - x, n - y);
      if (!best || distance < best.distance) {
        best = { x: e, y: n, dx: dx / length, dy: dy / length, distance, rail: false,
          expected: way.z[i - 1] + u * (way.z[i] - way.z[i - 1]) + ROAD_LIFT };
      }
    }
  }
  return best;
}

const world = createWorld(tileReader('data/tiles-v10'));
const mounted = clientReader();
const cameraRows = [];
for (const [id, label] of named) {
  const row = decks.find(p => p.id === id);
  const { zone, max } = row;
  const points = [[max.e, max.n]], source = sources.get(id).pts;
  for (let i = 1; i < source.length; i++) {
    const [ex, ny] = source[i - 1], dx = source[i][0] - ex, dn = source[i][1] - ny;
    const divisions = Math.ceil(Math.hypot(dx, dn) / 8);
    for (let j = 0; j < divisions; j++) {
      const t = (j + 0.5) / divisions;
      points.push([ex + dx * t, ny + dn * t]);
    }
  }
  const tilePoints = new Map();
  for (const [e, n] of points) {
    const [tx, ty] = tileOf(0, e, n), key = `${zone}/${tx}/${ty}`;
    if (!tilePoints.has(key)) tilePoints.set(key, { tx, ty, points: [] });
    tilePoints.get(key).points.push([e, n]);
  }
  const hits = [];
  for (const [key, { tx, ty, points }] of tilePoints) {
    const tile = readBridgeTile('data/tiles-v10', key);
    if (!tile) continue;
    await prepareCoast(tile);
    const probes = points.map(([e, n]) => nearbyGrade(tile, id, e, n)).filter(probe => probe?.distance < 3);
    if (!probes.length) continue;
    bridgeRays((await mounted(tx, ty, 0, zone)).meshes, probes, 0.3);
    for (const probe of probes) {
      if (!Number.isFinite(probe.h)) continue;
      const e = tile.originX + probe.x, n = tile.originY + probe.y;
      if (probe.h < world.ground(zone, e, n).h - 0.04) continue;
      hits.push({ ...probe, e, n, key, fromMaximum: Math.hypot(e - max.e, n - max.n) });
    }
  }
  const useful = hits.sort((a, b) => a.fromMaximum - b.fromMaximum)[0];
  if (!useful) throw new Error(`The worker did not mount a visible deck at ${id}`);
  const { e, n, h } = useful;
  const [lon, lat] = unproject(zone, e, n);
  const target = { lon, lat, h: h + 0.12 };
  let view;
  for (const distance of [96, 130, 170]) {
    for (const side of [-1, 1, -2, 2]) {
      if (view) break;
      const angle = side * Math.PI / 3, ex = e + distance * (Math.cos(angle) * useful.dx - Math.sin(angle) * useful.dy);
      const ny = n + distance * (Math.sin(angle) * useful.dx + Math.cos(angle) * useful.dy);
      const altitude = Math.max(h + 24, world.ground(zone, ex, ny).h + 12);
      const [eyeLon, eyeLat] = unproject(zone, ex, ny);
      const pose = { name: `w354-r26-${label}`, lon: eyeLon, lat: eyeLat, h: altitude, yaw: Math.atan2(ex - e, n - ny),
        pitch: Math.atan2(target.h - altitude, distance), date: '2026-06-21', time: 15, wait: 50, mode: 'fly', target,
        bridge: { id, zone, tile: useful.key, position: [e, n], pavementHeightM: h,
          distanceFromMaximumM: useful.fromMaximum } };
      if (!checkPose(world, pose).after.bad) view = pose;
    }
  }
  if (!view) throw new Error(`No clear absolute-altitude pose for ${id}`);
  cameraRows.push(view);
}

writeFileSync(outputFile, JSON.stringify({
  datum: 'Absolute metres. Easting and northing are native zone coordinates. Deck grade excludes the common pavement lift.',
  master: candidate.master, checkedDecks: candidate.spans.length, checkedTiles: candidate.checked,
  measuredPairs: candidate.pairs.length, suppressedCurves: suppressedSpanGrades.size,
  counts: {
    decksOverThreeMetresBeforeRound23: previous.spans.filter(row => row.max?.m > 3).length,
    decksOverThreeMetresReviewed: decks.length,
    decksOverThreeMetresCorrected: corrected.spans.filter(row => row.max?.m > 3).length,
    pairsOverOneMetreMaster: candidate.pairs.filter(row => row.before.m > 1).length,
    pairsOverOneMetreBeforeRound23: previous.pairs.filter(row => row.after.m > 1).length,
    pairsOverOneMetreReviewed: pairs.length,
    pairsOverOneMetreCorrected: inherited.length,
    newPairsOverOneMetreReviewed: pairs.filter(row => row.before.m <= 1).length,
    newPairsOverOneMetreCorrected: inherited.filter(row => row.before.m <= 1).length,
  },
  decksOverThreeMetres: decks,
  pairedCarriagewaysOverOneMetre: pairs,
  remainingDecksOverThreeMetres: corrected.spans.filter(row => row.max?.m > 3).map(row => ({
    ...row, preRound23: p.get(member(row)).max, decision: deckDecision(member(row)),
  })).sort((a, b) => b.max.m - a.max.m),
  remainingTwinSeparationsOverOneMetre: inherited,
  cameraWays: cameraRows.map(row => row.bridge.id),
}, null, 2) + '\n');
writeFileSync(cameraFile, JSON.stringify(cameraRows, null, 2) + '\n');
