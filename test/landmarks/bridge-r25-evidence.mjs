// Replays actual baked tile inputs and worker buffers without a browser.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { makeCoastalReader, renderCoastalView } from '../ground/coastal-visibility.mjs';
import { overlayAt } from './bridge-r22-scene.mjs';

export const MASTER = '291e79b';
export const bridgeCameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w341-r22.json'));
const root = new URL('../../', import.meta.url);

async function clientModules(revision) {
  const marker = '?w341r25=' + revision;
  const hook = revision && registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (context.parentURL?.endsWith(marker) && !result.url.includes('?') &&
          result.url.startsWith(root.href) && /\.(m?js)$/.test(result.url))
        return { ...result, url:result.url + marker };
      return result;
    },
    load(url, context, next) {
      if (!url.startsWith(root.href) || !url.endsWith(marker)) return next(url,context);
      const path=decodeURIComponent(url.slice(root.href.length,-marker.length));
      const source=execFileSync('git',['show',revision+':'+path],{maxBuffer:24*1024*1024});
      return { format:'module',source,shortCircuit:true };
    },
  });
  const load = path=>import(new URL(path,root).href+(revision?marker:''));
  try {
    const [worker,ground,buildings,props,ocean]=await Promise.all([
      load('client/workers/tile-worker.js'),load('client/ground/build.js'),load('client/buildings/build.js'),
      load('client/props/build.js'),load('client/ocean/build.js'),
    ]);
    return { worker,ground,buildings,props,ocean };
  } finally { hook?.deregister(); }
}

function rawTile(key) {
  try {
    return decodeTile(gunzipSync(readFileSync('data/tiles-v10/'+key+'.bin.gz')));
  } catch (error) {
    if (error.code!=='ENOENT') throw error;
  }
}

export async function makeRevisionReader(revision) {
  const { worker,ground,buildings,props,ocean }=await clientModules(revision);
  return makeCoastalReader(async (x,y,level)=>{
    const key='0/'+level+'/'+x+'/'+y, tile=rawTile(key);
    if (tile) await ocean.prepare(tile);
    return worker.buildTilePayload({key,zone:0,x,y,level,quality:'high',time:15},tile,{
      ground,buildings,props,plugins:{ocean:ocean.build},adjustLakeTerrain:ocean.adjustLakeTerrain,
    });
  });
}

export function bridgeId(pose) {
  return pose.name.replace(/-(near|far)-\d+m$/,'');
}

export async function replayBridge(pose, reader, { candidate=false, omit, omitGround, level=0, masks=true }={}) {
  const overlay = candidate ? overlayAt(pose,bridgeId(pose)) : null;
  const hideMesh=mesh=>mesh.key===omitGround || (masks && overlay && [...overlay.masks].some(mask=>mesh.attrs?.[mask])) ||
    (omit && mesh.proofOwner===bridgeId(pose) && mesh.proofMaterial===omit);
  return renderCoastalView(pose,reader,{width:768,height:432,level,
    ...(overlay && { overlays:[overlay] }),hideMesh});
}

function xy(pose) {
  const [e,n]=project(0,pose.lon,pose.lat);
  const c=Math.cos(pose.yaw), s=Math.sin(pose.yaw);
  return (east,north)=>[(east-e)*c+(north-n)*s,(north-n)*c-(east-e)*s];
}

/** Verified surface pixels behind the bridge, farther than its deck or piers. */
export function behindBridgeWater(pose, master, minRange) {
  const basis=xy(pose);
  const [east,north]=project(0,pose.target.lon,pose.target.lat);
  const targetRange=basis(east,north)[1], samples=[];
  for (let i=0;i<master.hits.length;i++) {
    const kind=master.surfaceKeys[master.hits[i]];
    if (kind!=='water' && kind!=='sea') continue;
    const [right,forward]=basis(master.eastAt[i],master.northAt[i]);
    if (forward>=targetRange+(minRange??150) && forward<targetRange+680 && Math.abs(right)<300)
      samples.push(i);
  }
  return samples;
}

export function comparePixels(reference,candidate,samples) {
  let sum=0, max=0, changed=0, covered=0;
  const bins={};
  for (const i of samples) {
    const d=Math.max(...[0,1,2].map(k=>Math.abs(reference.rgba[4*i+k]-candidate.rgba[4*i+k])));
    sum+=d; max=Math.max(max,d); if(d>2) changed++;
    const kind=candidate.surfaceKeys[candidate.hits[i]];
    if(kind!=='water' && kind!=='sea'){covered++; bins[kind]=(bins[kind]??0)+1;}
  }
  return {total:samples.length,changed,covered,bins,max,mean:sum/samples.length};
}
