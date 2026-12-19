import {listenForTiles} from '../../client/workers/tile-worker.js';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';

import {registerHooks} from 'node:module';

export function clientReader(listen=listenForTiles){
  let dispatch,reply;
  listen({
    addEventListener(_,fn){dispatch=fn},
    postMessage(message,transfer){reply=structuredClone(message,{transfer})}
  },async({zone,level,x,y})=>{
    try {
      return decodeTile(gunzipSync(readFileSync('data/tiles-v10/'+zone+'/'+level+'/'+x+'/'+y+'.bin.gz')));
    } catch(e) { if(e.code!=='ENOENT')throw e; return null }
  });
  return async(x,y,level=0,zone=0)=>{
    reply=null;
    const request={zone,x,y,level,key:zone+'/'+level+'/'+x+'/'+y,quality:'high',baseOnly:true};
    await dispatch({data:{id:request.key,type:'load',request}});
    if(reply?.type!=='tile')throw Error(reply?.message??'Missing worker reply');
    return reply.payload;
  };
}

// A second worker module owns an independent builder cache. Redirect its
// Ground import only, so both versions use the same merge and transfer path.
export async function previousReader(){
  const worker=await import('../../client/workers/tile-worker.js?r9');
  const read=clientReader(worker.listenForTiles);
  const prior=new URL('./w354-r10-base.mjs',import.meta.url).href;
  return async(...args)=>{
    const hook=registerHooks({resolve(s,c,next){
      if(s==='../ground/build.js' && c.parentURL?.endsWith('/workers/tile-worker.js?r9'))
        return {url:prior,shortCircuit:true};
      return next(s,c);
    }});
    try {return await read(...args)}
    finally {hook.deregister()}
  };
}
