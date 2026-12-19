import { priorProfile } from './w354-r3-reference.mjs';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

// Replay Round 2 on the same decoded tiles. Keep the crossing ownership
// correction and revert only the new attributes and planted geometry.
export async function roundTwo(beforeCuts = false) {
  const suffix = beforeCuts ? '?r1-reference' : '?r2-reference';
  const hook=registerHooks({
    load(url, ctx, next) {
      if (!url.endsWith(suffix)) return next(url,ctx);
      let source=readFileSync(new URL(url),'utf8');
      if (url.endsWith('/roads.js'+suffix)) {
        source=priorProfile(source).replace("'./street-paint.js'","'./street-paint.js"+suffix+"'")
          .replace('road.cls === ROAD.TRACK && key', 'false && key');
      } else if (url.endsWith('/street-paint.js'+suffix)) {
        source=source.replace('specialLane(entry.road, entry.path)','0')
          .replace('if (cls === ROAD.MOTORWAY || cls === ROAD.TRUNK)', 'if (cls === ROAD.MOTORWAY)');
        if (beforeCuts) source=source.replace('(walk.crossings ??= new Set()).add(entry);','');
      } else if (url.endsWith('/areas.js'+suffix)) {
        source=source.replace('plantIsland(batch, area, tile.roads ?? [], sample, detail);','{}')
          .replace('const grid=paintParking(writer, start, area);','const grid=undefined;')
          .replace('region.sett + (pier ? 20 : 0)','region.sett');
      }
      return {format:'module',shortCircuit:true,source};
    }
  });
  try {
    const {buildRoads}=await import('../../client/ground/roads.js'+suffix);
    const {buildAreas}=await import('../../client/ground/areas.js'+suffix);
    return {buildRoads,buildAreas};
  } finally { hook.deregister(); }
}
