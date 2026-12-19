import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { removeStaleRuns, STALE_RUN_MS } from '../../client/render/stale-runs.mjs';

const PREFIX = '.shadow-profile-';
const sandbox = build => {
  const base = mkdtempSync(join(tmpdir(), 'stale-runs-'));
  try {
    build(base);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
};
const runFolder = (base, name, ageMs, files = ['block-0.txt', 'golden-6-casters.bin']) => {
  const path = join(base, name);
  mkdirSync(path);
  for (const file of files) writeFileSync(join(path, file), 'x');
  const when = new Date(Date.now() - ageMs);
  utimesSync(path, when, when);
  return path;
};

test('a killed run is cleared once it is older than the limit', () => sandbox(base => {
  const old = runFolder(base, `${PREFIX}old`, 2 * STALE_RUN_MS);
  const live = runFolder(base, `${PREFIX}live`, 60 * 1000);
  const other = runFolder(base, 'profiles', 2 * STALE_RUN_MS);
  writeFileSync(join(base, `${PREFIX}note.txt`), 'x');

  assert.deepEqual(removeStaleRuns(base, PREFIX), [`${PREFIX}old`]);
  assert.equal(existsSync(old), false);
  assert.equal(existsSync(join(live, 'block-0.txt')), true, 'a run that may still be working is left alone');
  assert.equal(existsSync(join(other, 'block-0.txt')), true, 'a folder without the prefix is left alone');
  assert.equal(existsSync(join(base, `${PREFIX}note.txt`)), true, 'a file is never removed');
}));

test('a folder that holds more than files is not a run and stays', () => sandbox(base => {
  const nested = runFolder(base, `${PREFIX}nested`, 2 * STALE_RUN_MS);
  mkdirSync(join(nested, 'kept'));
  const when = new Date(Date.now() - 2 * STALE_RUN_MS);
  utimesSync(nested, when, when);

  assert.deepEqual(removeStaleRuns(base, PREFIX), []);
  assert.equal(existsSync(join(nested, 'block-0.txt')), true);
  assert.equal(existsSync(join(nested, 'kept')), true);
}));

test('the age limit and the clock can be set by the caller', () => sandbox(base => {
  runFolder(base, `${PREFIX}a`, 10 * 60 * 1000);
  assert.deepEqual(removeStaleRuns(base, PREFIX, { maxAgeMs: 30 * 60 * 1000 }), []);
  assert.deepEqual(removeStaleRuns(base, PREFIX, { maxAgeMs: 5 * 60 * 1000 }), [`${PREFIX}a`]);
  runFolder(base, `${PREFIX}b`, 0);
  assert.deepEqual(removeStaleRuns(base, PREFIX, { now: Date.now() + 2 * STALE_RUN_MS }), [`${PREFIX}b`]);
}));

test('a missing or short prefix is refused, so no other folder can match', () => sandbox(base => {
  runFolder(base, 'anything', 2 * STALE_RUN_MS);
  for (const prefix of [undefined, '', '.', '.sh']) assert.throws(() => removeStaleRuns(base, prefix), TypeError);
  assert.equal(existsSync(join(base, 'anything')), true);
}));

test('the shadow replay clears stale runs before it makes its own folder', () => {
  const source = readFileSync(new URL('../../client/render/shadow-profile.mjs', import.meta.url), 'utf8');
  const clear = source.indexOf(`removeStaleRuns(here, '${PREFIX}')`);
  const make = source.indexOf(`mkdtempSync(join(here, '${PREFIX}'))`);
  assert.ok(clear > 0 && make > clear);
});
