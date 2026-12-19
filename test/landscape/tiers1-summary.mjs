import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('./tiers1/', import.meta.url);
const load = name => JSON.parse(readFileSync(new URL(name, root)));
const beforeAfterGpu = /^([^:]+): GPU ms p50\/p95 before [\d.]+\/([\d.]+), after [\d.]+\/([\d.]+)/;
const high = load('high/all.json');
const ultra = ['r43', 'r48', 'r49'].map(name => load('ultra/' + name + '.json'));
function record(runs) {
  const timing = new Map(), witnesses = runs.flatMap(run => run.cameras);
  for (const run of runs) for (const line of run.report) {
    const match = line.match(beforeAfterGpu);
    if (match) timing.set(match[1], { control: Number(match[2]), candidate: Number(match[3]) });
  }
  assert.equal(witnesses.length, timing.size);
  return new Map(witnesses.map(view => {
    const totals = view.staticDraws.map((draws, i) => draws + view.terrainDraws + view.scatter[i].draws);
    assert.ok(timing.has(view.name), view.name + ' returned no timing');
    assert.equal(view.draws, view.before.draws, view.name + ' greenery draws changed');
    assert.equal(view.staticDraws[0], view.staticDraws[1], view.name + ' static Props and architecture draws changed');
    assert.equal(view.scatter[0].draws, view.scatter[1].draws, view.name + ' Landscape scatter draws changed');
    assert.equal(totals[0], totals[1], view.name + ' draw count changed');
    return [view.name, { ...timing.get(view.name), draws: totals[1], changed: view.changed }];
  }));
}
const highViews = record([high]), ultraViews = record(ultra);
assert.equal(highViews.size, 14);
assert.equal(ultraViews.size, highViews.size);

const row = (cells) => '| ' + cells.join(' | ') + ' |';
const bySet = [row(['Camera set', 'Street views', 'Max High p95 (ms)', 'Max Ultra p95 (ms)']),
  row(['---', '---:', '---:', '---:'])];
for (const [i, run] of ultra.entries()) {
  const names = run.cameras.map(view => view.name);
  const max = views => Math.max(...names.map(name => views.get(name).candidate)).toFixed(3);
  bySet.push(row([[43, 48, 49][i], names.length, max(highViews), max(ultraViews)]));
}
const table = [
  row(['Street view', 'High p95 control → candidate (ms)', 'Ultra p95 control → candidate (ms)', 'High / Ultra draws', 'High / Ultra changed pixels']),
  row(['---', '---:', '---:', '---:', '---:']),
];
const formatTime = view => view.control.toFixed(3) + ' → ' + view.candidate.toFixed(3);
for (const [name, a] of highViews) {
  const b = ultraViews.get(name);
  assert.ok(b, name + ' missing from Ultra replay');
  table.push(row([`[\`${name}\`](high/${name}.png)`, formatTime(a), formatTime(b), a.draws + ' / ' + b.draws,
    a.changed.toFixed(3) + '% / ' + b.changed.toFixed(3) + '%']));
}
const document = [
  '# W357 tiers1 static street replay',
  'ANGLE D3D11 timed at 2560 × 1440 on an NVIDIA GeForce RTX 5080. The paired timer uses 24 samples after warm-up, each of four frames. PNGs are 1280 × 720, with a matching `-before.png` control under each tier. A changed pixel differs by at least 1/255 in one RGB channel.',
  high.method + ' These results do not establish the full-client frame-time limits. For each tier the reported total draw count is identical in both arms.',
  bySet.join('\n'),
  table.join('\n'),
  'Ramalde and Graça show tapered trunks and articulated crowns. Ramalde also shows the broken hedge and shrub outlines. Aveiro shows the open bench slats and historic lamp housing. Faro frames a modern lamp head, and Tavira shows the shelter frame and coloured glazing. Guimarães and Setúbal show little to no visible difference at the supplied orientation.',
  'To reproduce, run `node test/landscape/tiers1-angle.mjs --quality=high`. Then run `node test/landscape/tiers1-angle.mjs --quality=ultra --set=43` and repeat for sets 48 and 49. Run `node test/landscape/tiers1-summary.mjs` to refresh this table.',
].join('\n\n');
writeFileSync(new URL('report.md', root), document + '\n');
console.log(document);
