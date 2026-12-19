import {registerHooks} from 'node:module';
export const insetTerrain=()=>undefined;
export const laneCode=(_,mode)=>mode;
export const portoBed=()=>false;
export const courseWidth=()=>0.31;
export function previousInsets(specifier,ctx) {
  if(specifier==='./street-insets.js' && ctx.parentURL?.includes('/ground/roads.js?'))
    return {url:import.meta.url,shortCircuit:true};
}
export async function roundNineRoads(){
  const hook=registerHooks({resolve:(s,c,next)=>previousInsets(s,c)??next(s,c)});
  try {return (await import('../../client/ground/roads.js?r9-reference')).buildRoads}
  finally {hook.deregister()}
}
