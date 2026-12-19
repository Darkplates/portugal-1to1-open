import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const [auditFile, priorFile, currentFile, output] = process.argv.slice(2);
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const { spans, visited } = read(auditFile);
const key = ({ zone, id }) => `${zone}/${id}`;
const prior = new Map(read(priorFile).rows.map(row => [key(row), row]));
const current = read(currentFile).rows;
const regressions = current.filter(row => row.step.m > 0.30 && prior.get(key(row))?.step.m <= 0.30);
assert.deepEqual(regressions.map(key), [], 'No new abutment step above 0.30 m');
const lost = current.filter(row => row.lengthOnDisk > 60 && row.clearance.m <= 4 && prior.get(key(row)).clearance.m > 4);
assert.deepEqual(lost.map(key), [], 'The previously measured openings above 4 m stay open');
const buried = current.filter(row => row.sink.m > Math.max(0.15, prior.get(key(row)).sink.m + 0.12));
assert.deepEqual(buried.map(key), [], 'No increased deck burial above screening tolerance');
const status = Object.fromEntries(Object.entries(Object.groupBy(spans, r => r.status)).map(([k, v]) => [k, v.length]));
const alreadyRepaired = Object.fromEntries(Object.entries(Object.groupBy(spans.filter(r => r.edited), r => r.status))
  .map(([k, v]) => [k, v.length]));
const named = new Map([[98309514, 'Passadeiras'], [299167390, 'Vista Alegre'], [127350640, 'EN 222 near Marmelal'],
  [677662111, 'Fábrica das Palavras'], [142011029, 'EN 369 at Vila Formosa']]);
const round = value => Number.isFinite(value) ? Number(value.toFixed(5)) : value;
const csv = value => typeof value === 'string' ? `"${value.replaceAll('"', '""')}"` : value ?? '';
const head = ['zone', 'way', 'name', 'previouslyRepaired', 'spanM', 'status', 'interiorTies',
  'beforeMaxGradePct', 'afterMaxGradePct', 'beforeMaxGradeChangePctPt', 'afterMaxGradeChangePctPt',
  'beforeMaxCurvaturePctPtPerM', 'afterMaxCurvaturePctPtPerM', 'peakClearanceBeforeM', 'peakClearanceAfterM', 'maximumVerticalChangeM'];
const lines = spans.map(r => [r.zone, r.id, named.get(r.id) ?? r.name, r.edited, round(r.spanM), r.status, r.interiorTies,
  round(r.before?.maxGradePct), round(r.after?.maxGradePct), round(r.before?.maxGradeChangePctPt),
  round(r.after?.maxGradeChangePctPt), round(r.before?.maxCurvaturePctPtPerM), round(r.after?.maxCurvaturePctPtPerM),
  round(r.peakBeforeM), round(r.peakAfterM), round(r.offsetM)].map(csv).join(','));
writeFileSync(output + '.csv', [head.join(','), ...lines].join('\n') + '\n');
const summary = { nativeSpans: spans.length, sampledTiles: visited, status, alreadyRepaired, junctionsScreened: current.length,
  newStepsAbove30cm: regressions.length, openingsLost: lost.length, burialRegressions: buried.length,
  named: spans.filter(r => named.has(r.id)).map(r => ({ ...r, name: named.get(r.id) })) };
writeFileSync(output + '.json', JSON.stringify(summary, null, 2) + '\n');
console.log({ ...summary, named: summary.named.map(r => [r.id, r.status]) });
