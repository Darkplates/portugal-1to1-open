import { previousInsets } from './w354-r10-reference.mjs';
// The pre-W355 byte fixtures include lamp head offsets. Keep that policy
// for archived comparisons only. The live payload has its own exact hashes.
import { previousTrack } from './w354-r9-reference.mjs';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

function previousLights(source) {
  return source
    .replace('exits=motorwayJunctions(roads,links)','exits=[]')
    .replace("front ? 'lamp-wall' : exit", "attr === 1 ? 'lamp-wall' : exit")
    .replace(/if \(road\.cls===ROAD\.MOTORWAY && \(!\(road\.flags & RF\.LIT\).*?continue;/,'')
    .replace("historicAt(tile,x,y,sites.localStyle(x,y))?'lamp-ornate':'lamp-modern'", "'lamp-ornate'")
    .replace('road.cls>=ROAD.TERTIARY && width <= 10','width <= 8');
}

export async function archivedRoads(builders) {
  const lamps=new URL('../../client/props/street-lamps.js?archived-lights',import.meta.url).href;
  const hook=registerHooks({
    resolve(specifier,ctx,next) {
      const prior=previousInsets(specifier,ctx);
      if(prior) return prior;
      if(previousTrack(specifier,ctx)) return {url:new URL('./w354-r9-reference.mjs',import.meta.url).href,shortCircuit:true};
      if(specifier==='../props/street-lamps.js' && ctx.parentURL?.includes('/ground/roads.js?'))
        return {url:lamps,shortCircuit:true};
      return next(specifier,ctx);
    },
    load(id,ctx,next) {
      if(id!==lamps) return next(id,ctx);
      return {format:'module',source:previousLights(readFileSync(new URL(id),'utf8')),shortCircuit:true};
    }
  });
  try {
    const results=[];
    for(const builder of builders) results.push(await builder());
    results.push((await import('../../client/ground/roads.js?archived-lights')).buildRoads);
    return results;
  } finally { hook.deregister(); }
}
