import { previousInsets } from './w354-r10-reference.mjs';
import { registerHooks } from 'node:module';

// Replay the old dirt bed, plain concrete sleeper box and track profiles.
export const railwayDetail=null;
export function previousTrack(specifier,ctx) {
  return specifier==='./railway.js' && ctx.parentURL?.includes('/ground/roads.js?');
}
export async function roundEightRoads() {
  const hook=registerHooks({
    resolve(specifier,ctx,next) {
      const prior=previousInsets(specifier,ctx);
      if(prior) return prior;
      if(previousTrack(specifier,ctx)) return {url:import.meta.url,shortCircuit:true};
      return next(specifier,ctx);
    }
  });
  try { return (await import('../../client/ground/roads.js?r8-reference')).buildRoads; }
  finally { hook.deregister(); }
}
