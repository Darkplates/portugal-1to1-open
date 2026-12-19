import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { fortificationFinish } from '../../client/landmarks/centro/w344-round25-masonry.js';
import { PENELA_CASTELEJO_WAY, penelaCastelejo } from '../../client/landmarks/centro/w344-round28-repairs.js';
import { auditCentro } from './w344-r26-audit.mjs';
import { classifyAudit } from './w344-r27-audit.mjs';

const penela = 'castelo-de-penela';
const peniche = 'fortaleza-de-peniche';
const seica = 'mosteiro-de-santa-maria-de-seica';
const pousada = 'pousada-serra-da-estrela';

test('Penela castelejo has continuous coursed stone backing and spaced merlons', () => {
  const parts = getLandmarkParts(penela);
  const wall = parts.find(p => p.id === PENELA_CASTELEJO_WAY);
  assert.ok(wall.path.length > 4);
  assert.equal(parts.find(p => p.id === 197534040).role, 'chapel');
  const calls = [];
  penelaCastelejo({ facets(points, faces) { calls.push({points,faces}); } }, wall);
  const bodyCount = wall.path.length - 1;
  assert.equal(calls.slice(0,bodyCount).length, bodyCount);
  const parapet = calls.slice(bodyCount);
  assert.ok(parapet.length >= bodyCount * 2);
  assert.ok(parapet.every(({faces}) => faces.every(([material]) => material === 'stone')));
  const { points: backing } = parapet[0];
  const { points: merlon } = parapet[1];
  const [a, b] = [backing[4],backing[7]];
  const error = ([x,y,z]) => {
    const dx = b[0] - a[0], dz = b[2] - a[2];
    const t = ((x-a[0]) * dx + (z-a[2]) * dz) / (dx * dx + dz * dz);
    assert.ok(t > 0 && t < 1, 'a visible gap remains between merlons and the edge');
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * (b[1] - a[1]), z - a[2] - t * dz);
  };
  assert.ok(error(merlon[0]) < 1e-8 && error(merlon[3]) < 1e-8, 'merlon sits on its wall course');
  assert.equal(fortificationFinish(penela, 'landmark.sandstone'), 'limestone');
});

const json = name => JSON.parse(readFileSync(new URL(name,import.meta.url), 'utf8'));

test('the Round 28 terrain review records every outstanding Round 27 site', () => {
  const { sites } = json('w344-r28-repair-review.json');
  const baseline = json('w344-r27-results.json');
  assert.deepEqual(sites.map(s => s.id).sort(), baseline.results
    .filter(r => r.afterReview?.class === 'real-defect').map(r => r.id).sort());
  for (const site of sites) assert.ok(site.result && site.detail, site.id);
});

test('the four repaired models retain their budgets and grounded profiles at all High tiers', {
  skip: !existsSync('data/tiles-v10/manifest.json'),
}, () => {
  const ids = [penela, peniche, seica, pousada];
  const baseline = json('w344-r27-results.json').results;
  const seicaBudget = json('w344-r30-baseline.json').find(row => row.id === seica).tier;
  const result = auditCentro({ ids });
  const classified = classifyAudit(result);
  for (const record of classified) for (const tier of record.tiers) {
    const old = baseline.find(r => r.id === record.id).after[tier.tier];
    assert.ok(tier.draws <= old.draws, record.id);
    const limit = record.id === seica ? Math.floor(seicaBudget[tier.tier].triangles * 1.25) : old.triangles;
    assert.ok(tier.triangles <= limit, record.id);
    const spans = tier.groups['unsupported-span']?.['real-defect']?.count ?? 0;
    if (record.id === peniche) {
      assert.ok(spans < old.groups['unsupported-span']['real-defect'].count);
      assert.ok(tier.groups['above-grade']['real-defect'].count <
        old.groups['above-grade']['real-defect'].count);
      assert.ok(!result.results.find(r => r.id === peniche).tiers[tier.tier].findings.some(f =>
        f.ref === 411115852 && f.kind === 'unsupported-span'));
      continue;
    }
    assert.ok(Object.values(tier.groups).every(group => !group['real-defect']), record.id);
  }
});
