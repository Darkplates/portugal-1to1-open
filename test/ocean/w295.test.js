import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { SHELTERED, TIDAL } from '../../client/ocean/build.js';
import { quayOccupancy } from '../../client/ocean/coast-vector.js';
import { estuaryLightView } from '../../client/ocean/marina-lights.js';
import { oceanModules } from '../../client/ocean/tools/benchmark-fixture.mjs';
import { auditBelemLights } from '../../client/ocean/tools/w295-probe.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const localBake = existsSync(join(root, 'data/tiles-v10/0/0/-185/-211.bin.gz'));
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const hasAngle = process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll'));
const run = (tool, args, timeout, nodeOptions = []) => {
  const result = spawnSync(process.execPath, [...nodeOptions, `client/ocean/tools/${tool}.mjs`, ...args], {
    cwd: root, encoding: 'utf8', timeout,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  return result.stdout.trim();
};

test('a surveyed quay refines only the tidal and dry codes within one L0 cell', () => {
  assert.equal(quayOccupancy(0, 0.4, TIDAL), TIDAL);
  assert.equal(quayOccupancy(TIDAL, -0.4, TIDAL), 0);
  assert.equal(quayOccupancy(TIDAL, 0, TIDAL), 0);
  assert.equal(quayOccupancy(0, 4, TIDAL), 0);
  assert.equal(quayOccupancy(TIDAL, undefined, TIDAL), TIDAL);
  assert.equal(quayOccupancy(SHELTERED, -2, TIDAL), SHELTERED);
  assert.equal(quayOccupancy(255, -2, TIDAL), 255);
});

test('v10 Belém quay rays hit one water surface on the seaward side of the surveyed edge', {
  skip: !localBake && 'The v10 Belém tile is unavailable',
}, t => {
  const args = ['data/tiles-v10', 'lisboa-belem-torre-eye', '--quay-grid'];
  const complete = JSON.parse(run('scene-probe', args, 45_000));
  const control = JSON.parse(run('scene-probe', args, 45_000, ['--import', './test/ground/belem-quay-control.mjs']));
  t.diagnostic(JSON.stringify({ complete, control }));
  for (const audit of [complete, control]) {
    assert.equal(audit.bed, 0);
    assert.equal(audit.drySurface, 0);
    assert.equal(audit.surface, audit.eligible);
    assert.equal(audit.surface + audit.wallOrPaving, 320 * 116);
  }
  assert.ok(control.oldBed >= 8500, 'The same pose without the sub-cell mask must expose the bed');
  assert.ok(control.surface > 25_000 && control.wallOrPaving > 10_000);
  // The narrow coping projects 7.2 cm over the surveyed edge. Its cap
  // occludes foreground rays above the tide; the water behind it is intact.
  assert.ok(complete.surface > 16_000 && complete.wallOrPaving > 20_000);
  assert.ok(complete.oldBed >= 2500, 'The mask must still cover the exposed seaward gap behind the coping');
});

test('Tagus shore lights are limited to low night views of the mapped estuary', () => {
  const [e, n] = project(0, -9.21642, 38.69184);
  assert.equal(estuaryLightView(0, e, -n, 3, 1), true);
  for (const [zone, h, night] of [[0, 3, 0.52], [0, 0.06, 1], [0, 32, 1], [1, 3, 1]]) {
    assert.equal(estuaryLightView(zone, e, -n, h, night), false);
  }
  const [riverE, riverN] = project(0, -8.6125, 41.1405);
  assert.equal(estuaryLightView(0, riverE, -riverN, 3, 1), false);
});

test('v10 Belém selects exposed lamp columns within budget and preserves the aerial selection', {
  skip: !localBake && 'The v10 Belém tile is unavailable',
}, async t => {
  const base = await oceanModules(true, 'a0d5f1a', false, ['marina-lights']);
  const stats = await auditBelemLights(base.createMarinaLights);
  t.diagnostic(JSON.stringify({ attached: stats.attached, ...stats.means, columns: stats.counts }));
  assert.ok(stats.eye.lobes.some((value, i) => i % 4 === 2 && value < 0));
  assert.deepEqual(stats.day.lobes, []);
  assert.deepEqual(stats.aerial[0], stats.aerial[1]);
  assert.ok(stats.means[1].mean < 0.4);
});

test('ANGLE resolves Tagus ripple columns and São Jorge cliff surge with identical aerial controls', {
  skip: (!hasAngle || !localBake) && 'Requires the local v10 bake and Windows ANGLE DLLs',
}, t => {
  const output = run('shader-smoke', [angle, '--wave30-w295'], 480_000);
  const evidence = output.split(/\r?\n/).filter(line => /delta|Linked|byte-identical|reflectionPixels|toePixels/.test(line));
  assert.ok(evidence.some(line => line.includes('reflectionPixels')));
  assert.ok(evidence.some(line => line.includes('toePixels')));
  for (const line of evidence) t.diagnostic(line);
});
