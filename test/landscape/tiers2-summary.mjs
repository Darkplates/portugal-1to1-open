import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('./tiers2/', import.meta.url);
const sets = ['r43', 'r48', 'r49'];
const timingLine = /^([^:]+): GPU ms p50\/p95 before [\d.]+\/([\d.]+), after [\d.]+\/([\d.]+)/;

function group(tier, set) {
  const file = new URL(tier + '/' + set + '.json', root);
  if (!existsSync(file) && set === 'inspection') return [];
  const run = JSON.parse(readFileSync(file));
  const times = new Map(run.report.flatMap(line => {
    const match = line.match(timingLine);
    return match ? [[match[1], match.slice(2).map(Number)]] : [];
  }));
  return run.cameras.map(view => {
    const { name, changed, terrainDraws, staticDraws, scatter, propCounts } = view;
    assert.ok(times.has(name), name + ' returned no GPU timing');
    assert.equal(view.draws, view.before.draws, name + ' greenery draws changed');
    assert.equal(scatter[0].draws, scatter[1].draws, name + ' scatter draws changed');
    const totals = staticDraws.map((draws, i) => draws + terrainDraws + scatter[i].draws);
    if (!name.startsWith('faro-')) assert.equal(totals[0], totals[1], name + ' draw count changed');
    const added = Object.entries(propCounts[1]).flatMap(([model, count]) => {
      const difference = count - (propCounts[0][model] ?? 0);
      return difference > 0 ? [[model, difference]] : [];
    });
    return { name, changed, totals, timing: times.get(name), added };
  });
}

const row = cells => '| ' + cells.join(' | ') + ' |';
const aggregate = [row(['Camera set', 'Street views', 'Max High p95 (ms)', 'Max Ultra p95 (ms)']),
  row(['---', '---:', '---:', '---:'])];
const detail = [row(['Street view', 'High p95 before → after (ms)', 'Ultra p95 before → after (ms)',
  'High draws before → after', 'Ultra draws before → after', 'Changed pixels High / Ultra']),
row(['---', '---:', '---:', '---:', '---:', '---:'])];
let total = 0;
const inspection = [];
for (const set of [...sets, 'inspection']) {
  const high = group('high', set), ultra = group('ultra', set);
  assert.deepEqual(high.map(view => view.name), ultra.map(view => view.name));
  if (!high.length) continue;
  const max = views => Math.max(...views.map(view => view.timing[1])).toFixed(3);
  if (set !== 'inspection') {
    total += high.length;
    aggregate.push(row([set, high.length, max(high), max(ultra)]));
  }
  for (const [i, a] of high.entries()) {
    const b = ultra[i];
    const times = view => view.timing.map(ms => ms.toFixed(3)).join(' → ');
    detail.push(row(['[' + a.name + '](high/' + a.name + '.png) · [Ultra](ultra/' + a.name + '.png)', times(a), times(b),
      a.totals.join(' → '), b.totals.join(' → '), a.changed.toFixed(3) + '% / ' + b.changed.toFixed(3) + '%']));
    if (set === 'inspection' || a.name.startsWith('faro-')) {
      const props = view => view.added.map(([model, count]) => '+' + count + ' ' + model).join(', ') || 'none';
      inspection.push('- ' + a.name + ' adds submitted Props instances (High / Ultra) of ' + props(a) + ' / ' + props(b) + '.');
    }
  }
}
assert.equal(total, 14);
const report = [
  '# W357 tiers2 static street replay',
  'ANGLE D3D11 at 2560 × 1440. Each GPU p95 uses 24 samples after warm-up, each of four frames. PNGs are 1280 × 720 and paired with -before.png controls. Changed pixels exceed 1/255 in one RGB channel.',
  'Both arms use the selected tier and the same scene bounds. The control restores tiers1 greenery geometry and omits the new Faro placements. The candidate uses the production leaf-noise GLSL on the refined greenery batches. This static scene omits dynamic Life, Decor, production shadows, and post-processing. It does not establish full-client frame-time limits.',
  aggregate.join('\n'), detail.join('\n'), inspection.join('\n'),
  'In the Ramalde review view at Lugarinho, the foreground hedge has rounded overlapping clumps, mottled leaves and darker bases, with the approved street trees unchanged. In the Faro review view, two planted palms and their coloured containers are visible at the left of the avenue. The supplemental Faro inspection view shows the litter basket and the pedestrian route separately. It is excluded from the three street-set maxima.',
  'To reproduce each camera set, run `node test/landscape/tiers1-angle.mjs --tiers2 --quality=high --set=43` (sets 43, 48, 49, qualities high and ultra). Add `--focus` without `--set` for the two review views, or use `--inspection` for the Faro inset. Run `node test/landscape/tiers2-summary.mjs` to refresh this table.',
].join('\n\n');
writeFileSync(new URL('report.md', root), report + '\n');
console.log(report);
