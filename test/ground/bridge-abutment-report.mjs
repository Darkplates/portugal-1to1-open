import { readFileSync, writeFileSync } from 'node:fs';
import { tileOf } from '../../shared/geo.js';
import { abutmentRepairs } from '../../client/ground/bridge-abutment-repair-data.js';
import { SAO_PEDRO_ACCESS, SAO_PEDRO_CREST, SAO_PEDRO_RESERVOIR } from '../../client/ground/sao-pedro-dam.js';
import { sourceLines } from './bridge-abutment-plan.mjs';
import { bridgeHit } from './bridge-contact-cameras.mjs';
import { measureBridgeMeshes } from './bridge-contact-mesh.mjs';
import { readBridgeTile } from './bridge-contact-screen.mjs';

const [beforeFile, afterFile, planFile, output, root = 'data/tiles-v10', features = 'data/features-v4'] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const key = ({ zone, id }) => `${zone}/${id}`;
const round = value => Math.round(value * 1000) / 1000;
const before = new Map(read(beforeFile).rows.map(row => [key(row), row]));
const after = read(afterFile), current = new Map(after.rows.map(row => [key(row), row]));
const { cases, plans } = read(planFile);
const repaired = new Set(abutmentRepairs.map(key));
const cohort = new Set(read('test/ground/bridge-contact-results.json').records.map(key));
const actual = measureBridgeMeshes({ rows: after.rows.filter(row => repaired.has(key(row)) || row.id === SAO_PEDRO_ACCESS) }, root);
const contacts = new Map(actual.rows.map(row => [key(row), row.mesh]));
const baselineContacts = new Map(read('test/ground/bridge-contact-results.json').records.map(row => [key(row), row.after]));

const audits = cases.map(candidate => {
  const k = key(candidate), pre = before.get(k), post = current.get(k), observed = contacts.get(k);
  const { defect, reason, services, cause, id, zone, name } = candidate;
  return { zone, id, name, cause, repaired: repaired.has(k),
    ...(reason && { reason }), ...(services && { services }),
    location: [round(defect.e), round(defect.n)],
    before: { stepM: round(pre.step.m), dryEndM: round(pre.float.m), clearanceM: round(pre.clearance.m),
      gradeExcessM: round(pre.spike.m), buriedM: round(pre.sink.m) },
    after: { stepM: round(post.step.m), dryEndM: round(post.float.m), clearanceM: round(post.clearance.m),
      gradeExcessM: round(post.spike.m), buriedM: round(post.sink.m),
      ...(observed && { probes: observed.tested, unsupported: observed.unsupported, contactMaxM: round(observed.max.m) }) } };
});

const across = sourceLines(features);
const checked = new Set(), oppositeEnds = [];
const rampNodes = new Map(templates());

function* templates() {
  for (const repair of abutmentRepairs) for (const approach of repair.approaches) {
    yield [[repair.zone, approach.id, approach.x.toFixed(2), approach.y.toFixed(2)].join('/'), repair.id];
  }
}

for (const repair of abutmentRepairs) for (const approach of repair.approaches) {
  const { zone } = repair, { id, x, y } = approach;
  const points = across(zone, id, x, y);
  for (const [e, n] of [points?.[0], points?.at(-1)].filter(Boolean)) {
    if (Math.hypot(e - x, n - y) < 0.05) continue;
    const keyOfEnd = [zone, id, e, n].join('/');
    if (checked.has(keyOfEnd)) continue;
    checked.add(keyOfEnd);
    const [tx, ty] = tileOf(0, e, n);
    let match;
    for (let dy = -1; dy <= 1 && !match; dy++) for (let dx = -1; dx <= 1 && !match; dx++) {
      const tile = readBridgeTile(root, `${zone}/${tx + dx}/${ty + dy}`);
      if (!tile) continue;
      const raw = bridgeHit(tile, id, e, n, false);
      if (!raw || Math.hypot(raw.e - e, raw.n - n) > 0.035) continue;
      match = { raw, rendered: bridgeHit(tile, id, e, n) };
    }
    const tiedBy = rampNodes.get([zone, id, e.toFixed(2), n.toFixed(2)].join('/'));
    oppositeEnds.push({ zone, id, e, n, ...(match && { deltaM: round(match.rendered.h - match.raw.h) }),
      ...(tiedBy && { tiedBy, stepM: round(current.get(`${zone}/${tiedBy}`).step.m) }) });
  }
}

const groups = Object.fromEntries(Object.entries(Object.groupBy(audits, row => row.cause)).map(([cause, rows]) =>
  [cause, { reported: rows.length, baseline: rows.filter(row => row.before.stepM > 0.3).length,
    remaining: rows.filter(row => row.after.stepM > 0.3).length, repaired: rows.filter(row => row.repaired).length }]));
const oldSteps = [...before.values()].filter(row => cohort.has(key(row)) && row.step.m > 0.3);
const newSteps = after.rows.filter(row => cohort.has(key(row)) && row.step.m > 0.3);
const newIssues = after.rows.filter(row => row.step.m > 0.3 && before.get(key(row)).step.m <= 0.3).map(key);
const lostClearances = audits.filter(row => row.repaired && row.before.clearanceM > 4 && row.after.clearanceM <= 4).map(key);
const newBurials = audits.filter(row => row.repaired && row.after.buriedM > Math.max(0.3, row.before.buriedM + 0.05)).map(key);
const newSlopeExcesses = audits.filter(row => row.repaired && row.after.gradeExcessM > Math.max(0.3, row.before.gradeExcessM + 0.05)).map(key);
const worseContacts = actual.rows.filter(row => {
  const previous = baselineContacts.get(key(row));
  return repaired.has(key(row)) && previous && (row.mesh.unsupported > previous.missing ||
      row.mesh.max.m > Math.max(0.3, previous.contactMaxM + 0.05));
}).map(row => ({ id: row.id, zone: row.zone, before: baselineContacts.get(key(row)), after: row.mesh }));
const summary = { screened: after.rows.length, reported: 233, baseline: oldSteps.length, remaining: newSteps.length, groups,
  peerChanges: audits.filter(row => row.cause === 'landmark' && row.before.stepM <= 0.3).map(key),
  newIssues, lostClearances, newBurials, newSlopeExcesses, worseContacts,
  storedKnots: abutmentRepairs.reduce((n, r) => n + r.points.length, 0), fullPoints: plans.reduce((n, r) => n + r.points.length, 0),
  oppositeEnds: oppositeEnds.length, measuredOppositeEnds: oppositeEnds.filter(x => x.deltaM !== undefined).length,
  tiedOppositeEnds: oppositeEnds.filter(x => x.tiedBy).length,
  unexpectedOppositeMoves: oppositeEnds.filter(x => Math.abs(x.deltaM) > 0.01 && (!x.tiedBy || x.stepM > 0.3)).length };
const deck = current.get(`0/${SAO_PEDRO_ACCESS}`);
const reservoir = readBridgeTile(root, deck.clearance.key).areas.find(area => area.id === SAO_PEDRO_RESERVOIR);
writeFileSync(output, JSON.stringify({ summary, audits, oppositeEnds, saoPedro: { way: SAO_PEDRO_ACCESS,
  datum: SAO_PEDRO_CREST, water: round(reservoir.z), clearanceAboveWaterM: round(SAO_PEDRO_CREST - reservoir.z),
  contact: contacts.get(`0/${SAO_PEDRO_ACCESS}`) } }, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
