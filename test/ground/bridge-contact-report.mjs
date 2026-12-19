import { readFileSync, writeFileSync } from 'node:fs';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import { surveyedBridgeRepairs } from '../../client/ground/bridge-grade-repair-data.js';
import { municipalLookup, bridgeSeverity } from './bridge-contact-rank.mjs';

const [before, after, input, output] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const key = ({ zone, id }) => `${zone}/${id}`;
const map = rows => new Map(rows.map(row => [key(row), row]));
const old = read(`${before}-screen.json`), now = read(`${after}-screen.json`);
const oldMesh = map(read(`${before}-mesh.json`).rows);
const nowMesh = map(read(`${after}-mesh.json`).rows);
const oldModels = map(read(`${before}-models.json`));
const nowModels = map(read(`${after}-models.json`));
const sources = map(read(input).ways);
const corrected = new Set(surveyedBridgeRepairs.map(key).concat('0/1474882155'));
const lookup = await municipalLookup();
const round = value => Math.round(value * 1000) / 1000;
const rounded = row => row.map(round);

function measures(row, mesh, model) {
  return {
    peakClearanceM: round(row.clearance.m), belowSurfaceM: round(row.sink.m), abutmentStepM: round(row.step.m),
    unconnectedDryEndM: round(row.float.m), localGradeExcessM: round(row.spike.m),
    contactMaxM: round(mesh?.max.m ?? 0), probes: mesh?.tested ?? 0, missing: mesh?.unsupported ?? 0,
    ...(model && { model: { ...model, max: model.max, datum: model.datum } }),
  };
}

function issues(row, mesh) {
  return {
    buriedE_N_H_Surface: (row.buriedSamples ?? []).map(rounded),
    steepStart_End_Excess: (row.steepSegments ?? []).map(rounded),
    unconnectedE_N_H_Surface: (row.detachedEnds ?? []).map(rounded),
    steppedE_N_H_NextH_NextWay: (row.steppedEnds ?? []).map(rounded),
    missingContactE_N_H: (mesh?.holes ?? []).map(({ e, n, expected }) => [e, n, expected].map(round)),
    offsetContactE_N_H_Observed: (mesh?.offsets ?? []).map(({ e, n, expected, h }) => [e, n, expected, h].map(round)),
  };
}

const records = [], observations = [];
const nowSource = map(now.rows);
for (const row of old.rows) {
  const id = key(row), model = oldModels.get(id), modelAfter = nowModels.get(id);
  const useModel = model?.modelSurface && model.max.m > model.datum.m ? model.max : model?.datum;
  if (row.lengthOnDisk <= 60 || !(row.clearance.m > 4 || model?.samples)) continue;
  const current = nowSource.get(id), source = sources.get(id);
  const oldContact = oldMesh.get(id)?.mesh, newContact = nowMesh.get(id)?.mesh;
  const confirmedFloat = oldMesh.get(id)?.confirmedFloat;
  const [defect, point] = bridgeSeverity({ ...row, mesh: oldContact, confirmedFloat, model: { contact: useModel ?? { m: 0 } } });
  const site = point.e === undefined ? row.clearance : point;
  const municipality = lookup(row.zone, site.e, site.n) || source.pts.map(([e, n]) => lookup(row.zone, e, n)).find(Boolean);
  const landmark = model?.landmark ?? row.landmark;
  const beforeValues = measures(row, oldContact, model), afterValues = measures(current, newContact, modelAfter);
  const region = row.cls >= 20 ? 'rail' : row.cls >= 10 && row.cls <= 14 ? row.cls === 12 ? 'cycle' : 'pedestrian' : 'road';
  const record = { zone: row.zone, id: row.id, name: row.name || undefined, municipality,
    category: region, lengthM: round(row.lengthOnDisk), landmark, defect, location: [site.e, site.n].map(round),
    severityM: round(point.m), previouslyProfiled: Boolean(bridgeTrafficProfile(row.zone, row.id)),
    repaired: corrected.has(id), before: beforeValues, after: afterValues,
    ...(confirmedFloat && { confirmedFloatM: round(confirmedFloat.m) }) };
  records.push(record);
  const was = issues(row, oldContact), is = issues(current, newContact);
  if (Object.values(was).some(list => list.length) || Object.values(is).some(list => list.length)) {
    observations.push({ zone: row.zone, id: row.id, before: was, after: is });
    record.status = 'observations recorded';
  } else {
    record.status = beforeValues.probes || model?.samples ? 'no observations above thresholds' : 'no physical reference';
  }
}
records.sort((a, b) => b.severityM - a.severityM || a.zone - b.zone || a.id - b.id);
const top = records.filter(r => !r.previouslyProfiled && (r.municipality || r.landmark)).slice(0, 25);
const summary = Object.fromEntries(['before', 'after'].map(phase => {
  const result = records.reduce((a, r) => {
    const m = r[phase];
    a.probes += m.probes;
    a.missing += m.missing;
    if (m.belowSurfaceM > 0.3) a.buriedWays++;
    if (m.abutmentStepM > 0.3) a.steppedWays++;
    if (m.contactMaxM > 0.3) a.offsetWays++;
    if (m.unconnectedDryEndM > 0.3) a.unconnectedWays++;
    return a;
  }, { probes: 0, missing: 0, buriedWays: 0, steppedWays: 0, offsetWays: 0, unconnectedWays: 0 });
  return [phase, result];
}));
const report = { zones: old.zones, v10Tiles: old.disk, auditedWays: records.length,
  insideMunicipalBoundary: records.filter(r => r.municipality).length, summary, top: top.map(r => [r.zone, r.id]), records, observations };
writeFileSync(output, JSON.stringify(report) + '\n');
console.log(JSON.stringify({ records: records.length, national: report.insideMunicipalBoundary, ...summary }));
for (const [i, row] of top.entries()) {
  console.log(`| ${i + 1} | ${row.name ?? 'OSM way'} (${row.id}) | ${row.municipality ?? 'Unassigned'} | ` +
    `${row.category} | ${row.severityM.toFixed(2)} | ${row.defect} | ` +
    `${row.repaired ? 'Ground repaired' : row.landmark ? 'W341' : 'Source review'} |`);
}
