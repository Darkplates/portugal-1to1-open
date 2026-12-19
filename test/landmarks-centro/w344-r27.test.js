import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { CENTRO_DAMS } from '../../client/landmarks/centro/dam-sites.js';
import { classifyFinding, disposition, renderedDamTerrain, supportIndex, tally } from './w344-r27-audit.mjs';
import { reviewFinding } from './w344-r27-classification.mjs';

const material = 'landmark.granite';
function solid(x0, x1, bottom, top) {
  const ring = [[x0, 0], [x1, 0], [x1, 2], [x0, 2]];
  const surface = (y, reverse) => {
    const [a, b, c, d] = (reverse ? [...ring].reverse() : ring).map(([x, z]) => [x, y, z]);
    return [[a, b, c], [a, c, d]];
  };
  return { material, triangles: [...surface(bottom, false), ...surface(top, true)] };
}

function openFace(x, bottom, top) {
  const a = [x, bottom, 0], b = [x, bottom, 2], c = [x, top, 2], d = [x, top, 0];
  return { material, triangles: [[a, b, c], [a, c, d]] };
}

function finding(x, role = 'wall') {
  const at = { local: [x, 5, 1], terrain: 0, delta: 5 };
  return { kind: 'unsupported-span', at, start: at, end: at, role, ref: 47, span: 0.8, sectionHeight: 4 };
}

test('an independent neighbouring wall cannot ground a detached wall', () => {
  const support = supportIndex([
    solid(0, 0.1, -0.5, 6), solid(0.13, 0.4, 5, 9), openFace(0.11, 0, 6),
  ]);
  const ungrounded = classifyFinding('castelo-de-abrantes', finding(0.13), support, 0);
  assert.equal(ungrounded.class, 'real-defect');
  assert.equal(classifyFinding('fixture', finding(0.05), support, 0).class, 'audit-false-positive');
});

test('a coincident open face must reach both terrain and the asserted bottom edge', () => {
  const support = supportIndex([openFace(0.2, -0.5, 2), openFace(0.2, 2, 7), openFace(0.3, 5, 9)]);
  assert.equal(classifyFinding('fixture', finding(0.2), support, 0).class, 'audit-false-positive');
  assert.equal(classifyFinding('castelo-de-abrantes', finding(0.3), support, 0).class, 'real-defect');
});

test('separated slabs at one plan point do not replace continuous support', () => {
  const support = supportIndex([solid(0, 1, -2, 0.1), solid(0, 1, 5, 15)]);
  assert.equal(classifyFinding('castelo-de-abrantes', finding(0.5), support, 0).class, 'real-defect');
});

test('a transverse cut requires continuity between a projecting coping and its wall', () => {
  const foundation = openFace(0.1, -0.5, 5);
  const coping = openFace(0.4, 5, 5.5);
  const caps = [
    { material, triangles: [[[0.1, 5, 0], [0.4, 5, 0], [0.4, 5, 2]],
      [[0.1, 5, 0], [0.4, 5, 2], [0.1, 5, 2]]] },
  ];
  const section = { along: [0, 1], ground: () => 0 };
  const witness = finding(0.4);
  const connected = classifyFinding('castelo-de-abrantes', witness,
    supportIndex([foundation, ...caps, coping]), 0, section);
  assert.equal(connected.class, 'audit-false-positive');
  assert.deepEqual(connected.evidence.modes, ['connected-wall-section']);
  const detached = classifyFinding('castelo-de-abrantes', witness,
    supportIndex([foundation, coping]), 0, section);
  assert.equal(detached.class, 'real-defect');
});

test('a merlon end can use the connected interior of the same stone underside', () => {
  const a = [0.2, 5, 0], b = [0.7, 5, 0], c = [0.7, 5, 0.8], d = [0.2, 5, 0.8];
  const coping = { material, triangles: [[a, b, c], [c, d, a]] };
  const wall = top => {
    const p = [0.45, 0, .2], q = [0.45, 0, .75], r = [0.45, top, .75], s = [0.45, top, .2];
    return { material, triangles: [[p, q, r], [r, s, p]] };
  };
  const at = { local: [0.45, 5, .02], terrain: 0, delta: 5 };
  const witness = { ...finding(0.45), at, start: at, end: at };
  const section = { along: [0, 1], ground: () => 0 };
  const connected = classifyFinding('castelo-de-abrantes', witness,
    supportIndex([coping, wall(5)]), 0, section);
  assert.equal(connected.class, 'audit-false-positive');
  assert.deepEqual(connected.evidence.modes, ['connected-coping-underside']);
  const detached = classifyFinding('castelo-de-abrantes', witness,
    supportIndex([coping, wall(4.8)]), 0, section);
  assert.equal(detached.class, 'real-defect');
});

test('a named aqueduct arch and a visible feature buried in v10 use distinct classifications', () => {
  assert.equal(reviewFinding('aqueduto-dos-pegoes', finding(0.2, 'pegoes-aqueduct')).class, 'legitimate');
  const chapel = { ...finding(0.2, 'chapel'), kind: 'below-grade', ref: 157554823,
    at: { local: [0.2, 0, 1], terrain: 9, delta: -9 }, sectionHeight: 3 };
  assert.equal(reviewFinding('castelo-de-monsanto', chapel).class, 'real-defect');
  assert.equal(reviewFinding('castelo-de-almourol', chapel).class, 'legitimate');
  assert.throws(() => reviewFinding('unreviewed', chapel), /No site-specific Round 27 review/);
});

test('a sunken rampart plinth is legitimate only with exposed masonry on its inside', () => {
  const at = { local: [0.2, -3, 1], terrain: 0, delta: -3 };
  const plinth = { ...finding(0.2), kind: 'below-grade', ref: 475653576, sectionHeight: .92, face: 'right',
    at, start: at, end: at };
  const section = { along: [0, 1], ground: () => 0 };
  const grounded = classifyFinding('castelo-e-muralhas-de-obidos', plinth,
    supportIndex([solid(-.4, .1, -3, 4)]), 0, section);
  assert.equal(grounded.class, 'legitimate');
  assert.equal(grounded.evidence.mode, 'rampart-plinth');
  const fullyBuried = classifyFinding('castelo-e-muralhas-de-obidos', plinth,
    supportIndex([solid(-.4, .1, -3, -1)]), 0, section);
  assert.equal(fullyBuried.class, 'real-defect');
});

test('raw accounting preserves false positives and filtered accounting retains legitimate geometry', () => {
  const row = { id: 'fixture', tiers: [{ tier: 0, raw: { 'unsupported-span': 4 },
    filtered: { 'unsupported-span': 3 }, groups: { 'unsupported-span': {
      'audit-false-positive': { count: 1 }, legitimate: { count: 2 }, 'real-defect': { count: 1 },
    } } }] };
  const { sites, runs } = tally([row])[0].criteria['unsupported-span'];
  assert.deepEqual(sites, { raw: 1, filtered: 1, 'real-defect': 1, legitimate: 1, 'audit-false-positive': 1 });
  assert.deepEqual(runs, { raw: 4, filtered: 3, 'real-defect': 1, legitimate: 2, 'audit-false-positive': 1 });
});

test('site disposition keeps a real defect visible alongside legitimate and spurious witnesses', () => {
  const reason = 'A curtain has no support at its measured base.';
  const fixture = { id: 'fixture', tiers: [{ groups: {
    'above-grade': {
      'audit-false-positive': { count: 15 },
      'real-defect': { count: 1, extreme: { at: { delta: 3 } }, reasons: { [reason]: 1 } },
    },
    'below-grade': { legitimate: { count: 20 } },
  } }] };
  const report = disposition([fixture, { id: 'clear', tiers: [] }]);
  assert.deepEqual(report.counts, { 'real-defect': 1, legitimate: 0, 'audit-false-positive': 0, clear: 1 });
  assert.deepEqual(report.sites.get('fixture'), { class: 'real-defect', reason });
});

test('all three powerhouse foundations meet the terrain drawn by the Centro plugin', {
  skip: !existsSync('data/tiles-v10/manifest.json'),
}, () => {
  const baseline = renderedDamTerrain('data/tiles-v10', false);
  const fitted = renderedDamTerrain('data/tiles-v10');
  for (const dam of CENTRO_DAMS) {
    let beforeError = 0;
    for (const ring of dam.powerhouse) for (const [i, [x, z]] of ring.entries()) {
      const [u, v] = ring[(i + 1) % ring.length];
      const steps = Math.max(1, Math.ceil(Math.hypot(u - x, v - z)));
      for (let j = 0; j <= steps; j++) {
        const e = dam.origin[0] + x + (u - x) * j / steps;
        const n = dam.origin[1] - z - (v - z) * j / steps;
        const old = baseline({ zone: 0 }, e, n), grade = fitted({ zone: 0 }, e, n);
        assert.ok(Number.isFinite(old) && Number.isFinite(grade), dam.id);
        beforeError = Math.max(beforeError, Math.abs(dam.plantBase - old));
        assert.ok(Math.abs(dam.plantBase - grade) < 0.25, `${dam.id} foundation at ${e}, ${n}`);
      }
    }
    assert.ok(beforeError > 2, `${dam.id} had a measurable baseline defect`);
  }
});

test('the regional inventory accounts for every Round 26 flag and satisfies the geometry budgets', () => {
  const load = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
  const previous = load('w344-r26-results.json').results;
  const current = load('w344-r27-results.json');
  const originalFlags = previous.filter(site => site.tiers.some(tier => Object.values(tier.counts).some(Boolean)));
  assert.equal(originalFlags.length, 98);
  assert.equal(current.sites, previous.length);
  assert.deepEqual(current.results.map(site => site.id).sort(), previous.map(site => site.id).sort());
  for (const original of previous) {
    const site = current.results.find(row => row.id === original.id);
    if (originalFlags.includes(original)) assert.ok(site.beforeReview?.reason, site.id);
    assert.equal(site.before.length, 3, site.id);
    assert.equal(site.after.length, 3, site.id);
    for (const [i, after] of site.after.entries()) {
      const before = site.before[i];
      assert.equal(after.tier, i);
      assert.deepEqual(before.raw, original.tiers[i].counts, site.id);
      assert.ok(after.triangles <= before.triangles, `${site.id} LOD ${i} triangles`);
      assert.ok(after.draws <= before.draws, `${site.id} LOD ${i} calls`);
      for (const lod of [before, after]) for (const [criterion, raw] of Object.entries(lod.raw)) {
        const groups = lod.groups[criterion];
        const classified = Object.values(groups).reduce((sum, group) => sum + group.count, 0);
        assert.equal(classified, raw, `${site.id} LOD ${i} ${criterion}`);
        assert.equal(lod.filtered[criterion] ?? 0, raw - (groups['audit-false-positive']?.count ?? 0));
      }
    }
  }
});
