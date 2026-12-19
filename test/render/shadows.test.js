import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox', 'libEGL.dll');
const native = process.platform === 'win32' && existsSync(angle);
const tiles = existsSync(new URL('data/tiles-v8/0/0/-170/-207.bin.gz', root));

function probe(...args) {
  const result = spawnSync(process.execPath, ['client/render/shadow-profile.mjs', ...args], {
    cwd: root, encoding: 'utf8', timeout: 60_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /Shadow profile checks passed/);
}

test('cascades keep 8-degree walls and roofs lit and preserve geometric shadow lengths', {
  skip: !native && 'Native Windows ANGLE DLLs unavailable',
}, () => probe());

test('the v8 Lisbon shadow replay retains a warm lower-frame p90 with red at least 170', {
  skip: (!native && 'Native Windows ANGLE DLLs unavailable') || (!tiles && 'Lisbon v8 tiles unavailable'),
}, () => probe('--city'));
