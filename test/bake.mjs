// Prerequisites that a source-only copy of the repository does not have: the baked v10 map tiles
// (data/tiles-v10) and the Git history. Tests that need them skip instead of failing.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import nodeTest from 'node:test';
import { tileReader } from '../tools/qa/pose/world.mjs';

export const BAKE = 'data/tiles-v10';
export const hasBake = existsSync(BAKE);
// Some tests replay older revisions of the client with git show. A copy with a fresh history does not have
// them, so one old revision stands in for the whole private history.
export const hasHistory = (() => {
  try { execFileSync('git', ['cat-file', '-e', '291e79b^{commit}'], { stdio: 'ignore' }); return true; } catch { return false; }
})();
const NO_BAKE = 'The v10 bake is unavailable';
const NO_HISTORY = 'The Git history is unavailable';

const guarded = (skip) => (name, options, fn) => {
  if (typeof options === 'function') { fn = options; options = {}; }
  return nodeTest(name, skip ? { ...options, skip } : options, fn);
};

// Drop-in replacements for `test`: every test declared with one is skipped when its input is missing.
export const test = guarded(hasBake ? '' : NO_BAKE);
export const onlyWithBake = test;
export const onlyWithHistory = guarded(hasHistory ? '' : NO_HISTORY);
export const onlyWithBakeAndHistory = guarded(hasBake ? (hasHistory ? '' : NO_HISTORY) : NO_BAKE);

// Options for a single test that reads the bake.
export const needsBake = hasBake ? {} : { skip: NO_BAKE };

// Without the bake the reader only reports open sea, and every test that uses it is skipped.
export const bakeReader = () => (hasBake ? tileReader(BAKE) : () => null);

// Review captures (screenshots) are internal evidence and are not part of a public copy. A test is skipped
// when a capture it names is absent. In a copy without the private history it is also skipped when it fails
// to open any other image, because such a copy keeps only the captures some code names. With the history
// present a missing capture still fails the test.
const NO_CAPTURES = 'The review captures are not part of this copy';
export const onlyWithFiles = (...urls) => (name, options, fn) => {
  if (typeof options === 'function') { fn = options; options = {}; }
  if (!urls.every(url => existsSync(url))) return nodeTest(name, { ...options, skip: NO_CAPTURES }, fn);
  return nodeTest(name, options, async (t) => {
    try { await fn(t); } catch (error) {
      const image = /\.(?:png|jpe?g|webp)$/i.test(String(error?.path ?? ''));
      if (!hasHistory && error?.code === 'ENOENT' && image) return t.skip(NO_CAPTURES);
      throw error;
    }
  });
};
