import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox', 'libEGL.dll');
const native = process.platform === 'win32' && existsSync(angle);
const history = native && spawnSync('git', ['cat-file', '-e', '6416ea1:client/sky/atmosphere.js'], { cwd: root }).status === 0;

test('the four Wave 13 horizons have continuous air transport and filtered cloud extinction', {
  skip: !native ? 'Native Windows ANGLE DLLs unavailable' : !history && 'W98 baseline revision unavailable',
}, () => {
  const result = spawnSync(process.execPath, ['client/sky/tools/shader-smoke.mjs', '--horizon'], {
    cwd: root, encoding: 'utf8', timeout: 60_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /Horizon continuity and cloud sampling checks passed/);
});

test('the Monsanto cloud band has low checker energy without temporal history', {
  skip: !native && 'Native Windows ANGLE DLLs unavailable',
}, () => {
  const result = spawnSync(process.execPath, ['client/sky/tools/shader-smoke.mjs', '--stipple'], {
    cwd: root, encoding: 'utf8', timeout: 60_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /Single-frame cloud stipple checks passed/);
});
