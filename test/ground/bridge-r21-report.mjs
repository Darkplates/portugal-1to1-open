import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { measureBridgeMeshes } from './bridge-contact-mesh.mjs';
import { remainingAbutmentRepairs } from '../../client/ground/bridge-abutment-r21-data.js';

const [baseline, candidate, decisions, output, root = 'data/tiles-v10'] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const key = ({ zone, id }) => `${zone}/${id}`;
const { cases } = read(decisions);
const before = new Map(read(baseline).rows.map(row => [key(row), row]));
const final = read(candidate).rows;
const after = new Map(final.map(row => [key(row), row]));
const repaired = new Set(remainingAbutmentRepairs.map(key));
const meshes = measureBridgeMeshes({ rows: final.filter(row => repaired.has(key(row))) }, root);
const measured = new Map(meshes.rows.map(row => [key(row), row.mesh]));
const round = value => Math.round(value * 1000) / 1000;
const casesMeasured = cases.map(({ zone, id, name, cause, decision, services }) => {
  const k = key({ zone, id }), old = before.get(k), current = after.get(k);
  const mesh = measured.get(k);
  if (repaired.has(k)) {
    assert.ok(current.step.m <= 0.3 && current.sink.m <= Math.max(0.3, old.sink.m), k);
    assert.ok(old.clearance.m <= 4 || current.clearance.m > 4, k);
    assert.ok(mesh?.tested && mesh.unsupported === 0 && mesh.max.m < 0.3, k);
  }
  return { zone, id, name, cause, decision, services, beforeStepM: round(old.step.m), afterStepM: round(current.step.m),
    beforeClearanceM: round(old.clearance.m), afterClearanceM: round(current.clearance.m),
    beforeGradeExcessM: round(old.spike.m), afterGradeExcessM: round(current.spike.m),
    ...(mesh && { contacts: mesh.tested, unsupported: mesh.unsupported, maxContactM: round(mesh.max.m) }) };
});
const regressions = final.filter(row => row.step.m > 0.3 && before.get(key(row)).step.m <= 0.3).map(key);
assert.deepEqual(regressions, [], 'No new abutment steps in the national screen');
const summary = {
  screened: final.length,
  before: casesMeasured.filter(row => row.beforeStepM > 0.3).length,
  after: casesMeasured.filter(row => row.afterStepM > 0.3).length,
  repaired: repaired.size,
  meshContacts: meshes.rows.reduce((sum, row) => sum + row.mesh.tested, 0),
  maximumContactM: round(Math.max(...meshes.rows.map(row => row.mesh.max.m))),
  minimumPeakClearanceM: round(Math.min(...casesMeasured.filter(row => row.contacts).map(row => row.afterClearanceM))),
};
writeFileSync(output, JSON.stringify({ summary, cases: casesMeasured }, null, 2) + '\n');
console.log(summary);
