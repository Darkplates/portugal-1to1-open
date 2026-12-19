import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox', 'libEGL.dll');
const native = process.platform === 'win32' && existsSync(angle);

test('SSAO and resolve leave grazing planes clean and retain corner, wall and canopy contact', {
  skip: !native && 'Native Windows ANGLE DLLs unavailable',
}, () => {
  const result = spawnSync(process.execPath, ['client/sky/tools/shader-smoke.mjs', '--occlusion'], {
    cwd: root, encoding: 'utf8', timeout: 60_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /Occlusion checks passed/);
});

test('SSAO keeps AO across shallow facet creases but still suppresses depth jumps and right-angle corners', async () => {
  const { OCCLUSION } = await import('../../client/render/shaders.js');
  // A mesh edge must not zero the AO: the fold branch needs a flat side, a bend limit and a noise-level guard.
  assert.match(OCCLUSION, /float tangentFlatness\(/);
  assert.match(OCCLUSION, /float tangentBend\(/);
  assert.match(OCCLUSION, /if \(error > 3\.0 \* tolerance\)/);
  assert.match(OCCLUSION, /\) < 0\.7\) useBefore = preferBefore;/);
  assert.match(OCCLUSION, /planar = max\(planar, support \* smoothstep\(3\.0 \* tolerance, 6\.0 \* tolerance, error\)\);/);
});
