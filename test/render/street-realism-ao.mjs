// Compare the native depth passes with the round 1 snapshot or a Git revision.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const snapshot = ({'--round1': 'street-ao-r1.mjs', '--round2': 'street-ao-r2.mjs'})[process.argv[2]];
const baseline = snapshot ? null : execFileSync('git', ['rev-parse', '--verify',
  (process.argv[2] ?? 'HEAD')+'^{commit}'], { encoding:'utf8' }).trim();
const entry = new URL('../../client/sky/tools/shader-smoke.mjs', import.meta.url);
const hook = registerHooks({
  load(url, context, next) {
    if (url !== entry.href) return next(url, context);
    const anchor = '1df821a:client/render/shaders.js';
    let source = readFileSync(entry,'utf8');
    if (!source.includes(anchor)) throw Error('Native occlusion baseline hook is missing');
    if (snapshot) {
      const fixture = JSON.stringify(new URL('./'+snapshot, import.meta.url).href);
      source = source.replace(/  const source = execFileSync.*1df821a.*\r?\n  const old = .*;/, '  const old = await import('+fixture+');');
    } else source = source.replace(anchor,baseline+':client/render/shaders.js');
    return { format:'module', source, shortCircuit:true };
  },
});
process.argv.splice(2,Infinity,'--occlusion','--occlusion-baseline');
try { await import(entry.href); }
finally { hook.deregister(); }
