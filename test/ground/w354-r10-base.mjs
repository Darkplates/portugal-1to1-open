export * from '../../client/ground/build.js';
import {roundNineRoads} from './w354-r10-reference.mjs';
const roads=await roundNineRoads();
export function buildRoads(tile,opts){
  return (opts.level??tile.level??0)===0?roads(tile,opts):[];
}
