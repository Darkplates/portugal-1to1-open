import { readFileSync, writeFileSync } from 'node:fs';
import { bridgeForLine } from '../../client/landmarks/bridge-decks.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import { abutmentRepairs } from '../../client/ground/bridge-abutment-repair-data.js';
import { surveyedBridgeRepairs } from '../../client/ground/bridge-grade-repair-data.js';
import { boundRamps, planCode, sourceLines } from './bridge-abutment-plan.mjs';
import { planBridgeGrade } from './bridge-contact-plan.mjs';

const key = ({ zone, id }) => `${zone}/${id}`;
export const cohort = JSON.parse(readFileSync(new URL('./bridge-abutment-results.json', import.meta.url))).audits
  .filter(row => row.after.stepM > 0.3 && ['water-floor', 'paired-span'].includes(row.cause));

export function planRound21(inventory, baseline, root = 'data/tiles-v10', features = 'data/features-v4') {
  const ways = new Map(inventory.ways.map(row => [key(row), row]));
  const rows = new Map(baseline.rows.map(row => [key(row), row]));
  const line = sourceLines(features);
  const legacy = [...surveyedBridgeRepairs, ...abutmentRepairs];
  const used = new Set(legacy.flatMap(row => [key(row), ...row.approaches.map(a => key({ ...a, zone: row.zone }))]));
  const repairs = [], cases = [];
  for (const candidate of cohort) {
    const row = rows.get(key(candidate));
    const feature = ways.get(key(candidate));
    const entry = { ...candidate };
    cases.push(entry);
    if (row.step.m <= 0.3) { entry.decision = 'Already joined in the baseline'; continue; }
    if (candidate.services?.length) { entry.decision = 'Scheduled rail needs the same grade in Life'; continue; }
    if (used.has(key(row)) || bridgeForLine(row.zone, row.id) || bridgeTrafficProfile(row.zone, row.id)) {
      entry.decision = 'An existing crossing profile owns the way'; continue;
    }
    // The existing CREP link connects two fixed spans 17.25 m apart
    // vertically. Permit a lower maximum grade than its native profile
    // while keeping the terminal heights of the two receiving ways.
    const maxRoadGrade = candidate.cause === 'paired-span' ? 0.18 : 0.15;
    let plan;
    for (const waterBankReach of [14, Math.min(37, feature.length * 0.33)]) {
      // Extend the shoreline transition when the artificial water floor
      // starts at the bank. Retain the pin in the clear span and every
      // independently mapped underpass in either pass.
      const trial = planBridgeGrade(row, feature, root, {
        strictGrade: true, maxPathGrade: 0.20, maxRoadGrade, seekClearance: true, waterBankReach,
      });
      if (!trial.points) { entry.decision ??= trial.reason; continue; }
      if (row.clearance.m > 4 && trial.peakClearance <= 4.12) {
        entry.decision ??= 'The grade cannot retain a 4 m span clearance'; continue;
      }
      if (trial.approaches.some(a => used.has(key({ ...a, zone: row.zone })) ||
          bridgeForLine(row.zone, a.id) || bridgeTrafficProfile(row.zone, a.id))) {
        entry.decision ??= 'The receiving way shares another crossing profile'; continue;
      }
      if (!boundRamps(row.zone, trial, line)) {
        entry.decision ??= 'The approach is too short to tie in before the next junction'; continue;
      }
      plan = trial;
      break;
    }
    if (!plan) continue;
    repairs.push({ id: row.id, zone: row.zone, ...plan });
    used.add(key(row));
    for (const a of plan.approaches) used.add(key({ ...a, zone: row.zone }));
    entry.decision = 'Grade and abutment repaired';
  }
  return { cases, repairs };
}

if (import.meta.main) {
  const [inventory, baseline, output] = process.argv.slice(2);
  const read = path => JSON.parse(readFileSync(path));
  const plan = planRound21(read(inventory), read(baseline));
  writeFileSync(output, output.endsWith('.js') ? planCode(plan.repairs, 'remainingAbutmentRepairs') : JSON.stringify(plan, null, 2));
  console.log(Object.fromEntries(Object.entries(Object.groupBy(plan.cases, row => row.decision)).map(([reason, rows]) => [reason, rows.length])));
}
