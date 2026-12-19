import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { auditCentro, auditWalls, landmarkFrame, terrainCrossings } from './w344-r26-audit.mjs';

const wall = { id: 101, role: 'wall', path: [[0, 0, 0], [8, 0, 0]] };
const frame = ([x, y, z]) => [x + 0.37, -z, y];
const site = { id: 'fixture', zone: 0 };

function strip(z, y, top = 8) {
  const a = [0, y, z], b = [8, y, z], c = [8, top, z], d = [0, top, z];
  return { material: 'landmark.granite', triangles: [[a, b, c], [a, c, d]] };
}

test('model coordinates use the client yaw and south-positive Three axis', () => {
  const toWorld = landmarkFrame({ e: 200, n: 300, rotationDeg: 90 }, 80);
  const e = toWorld([10, 4, 0]), n = toWorld([0, -3, 10]);
  assert.deepEqual(e, [200, 290, 84]);
  assert.deepEqual(n, [190, 300, 77]);
});

test('terrain stations include east, north and diagonal lattice crossings', () => {
  const cuts = terrainCrossings({ e: 1, n: 2 }, { e: 9, n: 7 });
  for (const crossing of [3 / 8, 7 / 8, 2 / 5, 1 / 13, 5 / 13, 9 / 13]) {
    assert.ok(cuts.some(t => Math.abs(t - crossing) < 1e-8), `Missing ${crossing}`);
  }
});

test('wall bases come from the separate faces and retain below-grade foundations', () => {
  const result = auditWalls(site, [strip(-0.55, -3), strip(0.55, 2.8)], [wall], frame, () => 0);
  const bases = result.findings.filter(r => r.kind !== 'unsupported-span');
  assert.equal(bases.length, 2);
  assert.ok(bases.some(r => r.kind === 'below-grade' && r.face === 'right' && r.at.delta === -3));
  assert.ok(bases.some(r => r.kind === 'above-grade' && r.face === 'left' && r.at.delta === 2.8));
  assert.equal(result.coverage.noFace, 0);
});

test('a detached thin coping hit is not substituted for the wall body', () => {
  const mesh = [strip(-0.55, 0), strip(0.55, 7, 7.18)];
  const result = auditWalls(site, mesh, [wall], frame, () => 0);
  assert.equal(result.findings.length, 0);
  assert.equal(result.coverage.noFace, result.coverage.stations);
});

test('a narrow drop between whole-metre samples is detected and requires mapped passage evidence', () => {
  const mesh = [strip(-0.55, 0), strip(0.55, 0)];
  const ground = (_zone, e) => -Math.max(0, 5.2 - 30 * Math.abs(e - 4));
  const untagged = auditWalls(site, mesh, [wall], frame, ground);
  const spans = untagged.findings.filter(r => r.kind === 'unsupported-span');
  assert.equal(spans.length, 2);
  assert.ok(spans.every(r => r.samples === 1 && r.at.e === 4 && r.at.delta === 5.2 && r.span > 0));
  assert.equal(untagged.taggedPassages.length, 0);

  const gate = { id: 102, role: 'town-gate', x: 3.63, z: 0, w: 2 };
  const tagged = auditWalls(site, mesh, [wall, gate], frame, ground);
  assert.equal(tagged.findings.filter(r => r.kind === 'unsupported-span').length, 0);
  assert.equal(tagged.taggedPassages.length, 2);
  assert.ok(tagged.taggedPassages.every(p => p.gate.ref === gate.id));
});

const repaired = ['castelo-de-torres-vedras', 'fortaleza-de-almeida', 'castelo-do-sabugal', 'castelo-de-penela'];
const curtain = new Map([
  ['castelo-de-torres-vedras', 150090314],
  ['fortaleza-de-almeida', 491966855],
  ['castelo-do-sabugal', -10395591],
  ['castelo-de-penela', 911547651],
]);
test('v10 cuts and vertex extrema are deterministic at the four repaired landmarks and all three tiers', {
  skip: !existsSync('data/tiles-v10/manifest.json'),
}, () => {
  const options = { ids: repaired };
  const report = auditCentro(options);
  assert.deepEqual(auditCentro(options), report);
  assert.equal(report.sites, 4);
  for (const site of report.results) {
    assert.deepEqual(site.tiers.map(row => row.tier), [0, 1, 2]);
    for (const tier of site.tiers) {
      assert.ok(tier.vertices > 0 && tier.triangles > 0);
      assert.ok(tier.coverage.faces > 0 && tier.coverage.missingTerrain === 0);
      assert.ok(tier.lowestVertex.height < tier.top.height);
      assert.ok(!tier.findings.some(r => r.kind === 'above-declared-top'));
      const faults = tier.findings.filter(r => r.ref === curtain.get(site.id) &&
        r.kind !== 'below-grade' && (site.id !== 'fortaleza-de-almeida' || r.span > 1));
      assert.deepEqual(faults, [], `${site.id} retains its approach curtain above grade`);
    }
  }
});
