// Evidence: the quays.js / street-profile.js / marina-quays.js refactor
// (preallocated point buffers) is behaviour-preserving. Builds the v7 Ribeira
// areas pass with the workspace and with HEAD's three files, then compares the
// emitted gnd.bank (and other) meshes byte for byte.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { serialize } from 'node:v8';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { prepareWaterfront } from '../../client/ground/waterfront-source.js';

const root = new URL('../../', import.meta.url).href;
const ground = new URL('./client/ground/', root).href;
const HEAD_FILES = new Set(['quays.js', 'street-profile.js', 'marina-quays.js']);

const flag = '?head-quay-refactor';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL && new URL(context.parentURL);
    const result = next(specifier, context);
    if (parent?.search === flag && specifier.startsWith('.')) {
      const url = new URL(result.url);
      if (url.href.startsWith(ground) && HEAD_FILES.has(url.pathname.split('/').pop()) && !url.search) {
        return { url: url.href + flag, shortCircuit: true };
      }
    }
    return result;
  },
  load(url, context, next) {
    if (!url.endsWith(flag)) return next(url, context);
    const file = url.slice(0, -flag.length).replace(ground, 'client/ground/');
    const source = execFileSync('git', ['show', `HEAD:${file}`], { encoding: 'utf8', maxBuffer: 8 * 1024 ** 2 });
    return { format: 'module', source, shortCircuit: true };
  },
});

const head = await import('../../client/ground/build.js' + flag);
const workspace = await import('../../client/ground/build.js');
hooks.deregister();

const bytes = gunzipSync(readFileSync(new URL('../../data/tiles-v7/0/0/-79/319.bin.gz', import.meta.url)));
const tile = decodeTile(bytes);
assert.equal(await prepareWaterfront(tile), true);
const opts = { level: 0, detail: 1, quality: 'high', time: 15, waterfrontCollision: true };

const a = head.buildAreas(tile, opts).map(m => serialize(m)).sort();
const b = workspace.buildAreas(tile, opts).map(m => serialize(m)).sort();
console.log('head areas meshes:', head.buildAreas(tile, opts).map(m => `${m.key}:${m.indices.length / 3}t`).join(' '));
console.log('workspace areas meshes:', workspace.buildAreas(tile, opts).map(m => `${m.key}:${m.indices.length / 3}t`).join(' '));
assert.equal(a.length, b.length, 'mesh count differs');
for (let i = 0; i < a.length; i++) {
  if (!a[i].equals(b[i])) {
    // Identify which mesh differs by key.
    const ha = head.buildAreas(tile, opts), wa = workspace.buildAreas(tile, opts);
    for (let k = 0; k < ha.length; k++) {
      const sa = serialize(ha[k]), sb = serialize(wa[k]);
      if (!sa.equals(sb)) console.log('DIFFERS at index', k, ha[k].key, sa.length, sb.length);
    }
    assert.fail(`areas mesh ${i} differs`);
  }
}
console.log('OK: workspace quays/street-profile/marina-quays refactor is byte-identical to HEAD for Ribeira areas');
