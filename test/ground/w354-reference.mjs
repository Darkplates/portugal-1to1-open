// Replay the pre-clip ownership policy with the same renderer and inputs.
// Isolate the import so the application and all other tests keep their policy.
import { priorProfile } from './w354-r3-reference.mjs';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { paintMode, planPaint as plan } from '../../client/ground/street-paint.js';

export { paintMode };
export function planPaint(entries, points) {
  plan(entries, points);
  for (const entry of entries) entry.crossings = undefined;
}

export async function referenceRoads() {
  const url = new URL('../../client/ground/roads.js?before-crossing-cuts', import.meta.url);
  const hook = registerHooks({
    load(id, context, next) {
      if (id !== url.href) return next(id, context);
      const source = priorProfile(readFileSync(url, 'utf8')).replace("'./street-paint.js'", JSON.stringify(import.meta.url));
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    return (await import(url.href)).buildRoads;
  } finally {
    hook.deregister();
  }
}
