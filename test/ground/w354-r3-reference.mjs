import { priorApproaches } from './w354-r4-reference.mjs';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

// Previous rail cross-section and full-height sidewalks, for byte and GPU comparisons.
export const embeddedRail = Object.freeze({
  rise: 0.008, groove: 0.053, halfSlot: 0.013, guard: 0.077, halfLip: 0.010, slotRise: 0.002,
});
export function crossingWalk() {}
export const fitTrams = null;

export function priorProfile(source) {
  const name = "'./street-profile.js'";
  if (!source.includes(name)) throw new Error('Missing street profile import');
  return priorApproaches(source).replace(name, JSON.stringify(import.meta.url));
}

export async function roundThreeRoads() {
  const url = new URL('../../client/ground/roads.js?r3-reference', import.meta.url);
  const hook = registerHooks({
    load(id, context, next) {
      if (id !== url.href) return next(id, context);
      return {format:'module', source:priorProfile(readFileSync(url,'utf8')), shortCircuit:true};
    }
  });
  try {
    return (await import(url.href)).buildRoads;
  } finally { hook.deregister(); }
}
