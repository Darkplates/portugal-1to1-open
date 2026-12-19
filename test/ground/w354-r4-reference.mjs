import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

export const forecourts=null;
export const quayDetail=null;
export const corridor=null;
export const approaches=null;
export const carrisBed=()=>false;
export const resortWalk=()=>false;
export const approachMode=(_plan,_entry,mode)=>mode;

export function priorApproaches(source) {
  return priorCorridor(source).replace("'./approach.js'", JSON.stringify(import.meta.url));
}
function priorCorridor(source) {
  return priorForecourts(source).replace("'./quays.js'", JSON.stringify(import.meta.url)).replace("'./corridor.js'", JSON.stringify(import.meta.url));
}
function priorForecourts(source) {
  return source.replace("'./forecourts.js'",JSON.stringify(import.meta.url));
}
export const roundSevenAreas=()=>previous('areas','buildAreas',true,true);
export const roundSixAreas=()=>previous('areas','buildAreas',true);
export const roundFiveRoads=()=>previous('roads','buildRoads',true);
export const roundFourRoads=()=>previous('roads','buildRoads');
export const roundFourAreas=()=>previous('areas','buildAreas');

async function previous(moduleName,key,fifth=false,seventh=false) {
  const url = new URL('../../client/ground/'+moduleName+(seventh?'.js?r7-reference':fifth?'.js?r5-reference':'.js?r4-reference'), import.meta.url);
  const hook=registerHooks({
    load(id,context,next) {
      if (id!==url.href) return next(id,context);
      return {format:'module',source:(seventh?priorForecourts:fifth?priorCorridor:priorApproaches)(readFileSync(url,'utf8')),shortCircuit:true};
    }
  });
  try { return (await import(url.href))[key]; }
  finally { hook.deregister(); }
}
