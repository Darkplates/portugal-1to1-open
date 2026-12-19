// Compare two frequency tables produced by the unchanged Round 28 scan.
import { readFileSync } from 'node:fs';
import baseline from './w344-r29-baseline.json' with { type: 'json' };

function readScan(path) {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

function summarizeTail(rows, selected) {
  const ranked = rows.filter(row => row.score !== null);
  const percentile = p => {
    const position = (ranked.length - 1) * p;
    const left = Math.floor(position), right = Math.ceil(position);
    return Number((ranked[left].score + (ranked[right].score - ranked[left].score) * (position - left)).toFixed(3));
  };
  const bottom20 = ranked.slice(0, 20).map(row => row.id);
  return {
    ranked: ranked.length, p10: percentile(.1), p25: percentile(.25),
    bottom20, bottom20Selected: bottom20.filter(id => selected.has(id)),
  };
}

export function compare(before, after) {
  const selected = new Set(baseline.map(row => row.id));
  const changes = baseline.map(({ id }) => {
    const first = before.findIndex(row => row.id === id);
    const last = after.findIndex(row => row.id === id);
    const stats = ({ density, score, tier }) => ({ density, score, tier: tier.map(
      ({ triangles, draws, untextured, materials }) => ({ triangles, draws, untextured, materials }),
    ) });
    return { id, before: { rank: first + 1, ...stats(before[first]) }, after: { rank: last + 1, ...stats(after[last]) } };
  });
  const touched = after.filter(row => {
    const prior = before.find(x => x.id === row.id);
    return !prior || row.tier.some((tier, i) => tier.digest !== prior.tier[i].digest);
  }).map(row => row.id);
  return { before: summarizeTail(before, selected), after: summarizeTail(after, selected), changes, touched };
}

if (import.meta.main) {
  const [before, after] = process.argv.slice(2);
  if (!before || !after) throw new Error('Provide baseline and current Round 28 scan JSON files');
  console.log(JSON.stringify(compare(readScan(before), readScan(after)), null, 2));
}
