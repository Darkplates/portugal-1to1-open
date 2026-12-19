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
const flag = '?head-quay-refactor-roads';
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

const sites = [['-79/319','Ribeira'],['-171/-208','Ribeira das Naus'],['-172/-208','Cais do Sodre'],['-79/318','Gaia'],['-87/211','Aveiro'],['-171/-207','Baixa(v8 tram)']];
const opts = { level: 0, detail: 1, quality: 'high', time: 15, waterfrontCollision: true };
for (const [path, name] of sites) {
  const dir = name.includes('v8') ? 'tiles-v8' : 'tiles-v7';
  const tile = decodeTile(gunzipSync(readFileSync(new URL(`../../data/${dir}/0/0/${path}.bin.gz`, import.meta.url))));
  assert.equal(await prepareWaterfront(tile), true);
  const a = head.buildRoads(tile, opts).map(m => serialize(m));
  const b = workspace.buildRoads(tile, opts).map(m => serialize(m));
  assert.equal(a.length, b.length, `${name}: mesh count`);
  for (let i = 0; i < a.length; i++) assert.ok(a[i].equals(b[i]), `${name}: mesh ${i} differs`);
  console.log(`${name}: roads byte-identical (${a.length} meshes)`);
}
console.log('ALL OK');
