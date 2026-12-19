// v10 CPU proof of the actual bridge meshes, local emissive washes and
// depth-tested long-distance lamp batches. The surrounding tile pass is static.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { BRIDGE_PLACEMENTS } from '../../client/landmarks/bridge-decks.js';
import { BRIDGE_NIGHT_REVIEW_IDS } from '../../client/landmarks/bridge-light-plans.js';
import { crossings } from '../../client/landmarks/river-crossings.js';
import { bridgeWashAt } from '../../client/landmarks/bridge-night-wash.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import { makeCoastalReader, renderCoastalView } from '../ground/coastal-visibility.mjs';
import { overlayAt } from './bridge-r22-scene.mjs';

const round=process.argv.includes('--r28') ? 28 : process.argv.includes('--r27') ? 27 : 24;
const nightBridges = round === 28 ? [
  ...BRIDGE_NIGHT_REVIEW_IDS, 'ponte-25-de-abril', 'ponte-vasco-da-gama', 'ponte-da-arrabida',
  'ponte-dom-luis-i', 'ponte-de-santa-clara', 'ponte-rainha-santa-isabel',
] : BRIDGE_NIGHT_REVIEW_IDS;
const changed = new Set([
  'ponte-internacional-do-guadiana', 'ponte-dom-luis-i', 'ponte-sao-joao',
  'ponte-de-santa-clara', 'ponte-rainha-santa-isabel',
]);
const poses=validateCameras(JSON.parse(readFileSync('tools/qa/cameras/polish-w341-r'+round+'.json')),{complete:true});
const out='test/landmarks/r'+round;
mkdirSync(out,{recursive:true});

function smooth(lo,hi,value) {
  const x=Math.min(1,Math.max(0,(value-lo)/(hi-lo)));
  return x*x*(3-2*x);
}

function nightRaster(pose,id,overlay,image) {
  const { width,height,rgba,heights,eastAt,northAt,hits,surfaceKeys }=image;
  const [e,n]=project(0,pose.lon,pose.lat);
  const c=Math.cos(pose.yaw),s=Math.sin(pose.yaw),p=Math.cos(pose.pitch),q=Math.sin(pose.pitch);
  const f=height/(2*Math.tan(67*Math.PI/360));
  const crossing = crossings.find(site=>site.id===id);
  const placement = BRIDGE_PLACEMENTS[id];
  const [x0,n0] = placement ? project(0,placement[1],placement[0]) : [crossing.e,crossing.n];
  const a = placement ? placement[2]*Math.PI/180 : -crossing.yaw;
  const ca=Math.cos(a), sa=Math.sin(a), length=placement?.[3] ?? Infinity;
  const finishes=new Map(overlay.meshes.filter(mesh=>mesh.proofOwner===id)
    .map(mesh=>[mesh.proofColour.join('/'),mesh.proofMaterial]));
  const depth=new Float32Array(heights.length).fill(Infinity);
  let flooded=0, halo=0;
  for (let i=0;i<heights.length;i++) {
    const h=heights[i], east=eastAt[i], north=northAt[i], kind=surfaceKeys[hits[i]], k=i*4;
    if (kind!=='sky' && Number.isFinite(h))
      depth[i]=((north-n)*c-(east-e)*s)*p+(h-pose.h)*q;
    const colour=rgba.subarray(k,k+3);
    const station=(east-x0)*ca-(north-n0)*sa, transverse=-(east-x0)*sa-(north-n0)*ca;
    const material=kind==='building' && Math.abs(station)<length/2 && Math.abs(transverse)<24
      ? finishes.get(colour.join('/')) : undefined;
    const wash=material && bridgeWashAt(id,material,[station,h],1);
    if(wash) flooded++;
    const ambient=kind==='sky'?[.080,.117,.185]:[.115,.133,.178];
    for (let channel=0;channel<3;channel++) {
      const radiance=wash?.[channel]??0;
      const base=colour[channel]*ambient[channel];
      const lit=colour[channel]*(1-Math.exp(-radiance*.72));
      colour[channel]=Math.min(255,Math.round(base+lit));
    }
  }
  for (const {point:[x,y,z],radiance,cutoff} of overlay.lights) {
    const fwd=-z*c-x*s, up=y-pose.h, d=fwd*p+up*q;
    if (d<.3 || radiance[0]<=0) continue;
    const cx=width/2+f*(x*c-z*s)/d, cy=height/2-f*(up*p-fwd*q)/d;
    const r=f*Math.max(1.6*radiance[3]/d,.0039+.0019*radiance[3]);
    const range=Math.hypot(x,z,up), visibility=(1-smooth(cutoff*.65,cutoff,range))*Math.exp(-.00005*range);
    for(let iy=Math.max(0,Math.ceil(cy-r));iy<=Math.min(height-1,cy+r);iy++) {
      for(let ix=Math.max(0,Math.ceil(cx-r));ix<=Math.min(width-1,cx+r);ix++) {
        const i=iy*width+ix,t=Math.hypot(cx-ix,cy-iy)/r;
        if(t>=1 || d>depth[i]+.15) continue;
        const alpha=visibility*(.86*(1-smooth(.10,.59,t))+.19*(1-smooth(.23,1,t)));
        if (alpha>.02) halo++;
        for(let k=0;k<3;k++) {
          const output=255*(radiance[k]/(1+radiance[k]))**(1/2.2)*alpha;
          rgba[4*i+k]=Math.min(255,Math.round(rgba[4*i+k]+output));
        }
      }
    }
  }
  return { flooded,halo };
}

for (const pose of poses.filter(pose=>round!==28 || pose.time===22)) {
  const id=nightBridges.find(id=>pose.name.startsWith(id+'-night-'));
  assert.ok(id);
  if (round===28 && !changed.has(id) && !process.argv.includes('--all-night')) continue;
  const overlay=overlayAt(pose,id,{night:1,useOwner:true});
  const image=await renderCoastalView(pose,makeCoastalReader(),{
    width:768,height:432,overlays:[overlay],
    hideMesh:mesh=>[...overlay.masks].some(mask=>mesh.attrs?.[mask]),
  });
  const result=nightRaster(pose,id,overlay,image);
  if (round===27) {
    const deck = overlay.lights.filter(light=>light.radiance[2]>.4 && light.radiance[2]<.6);
    assert.equal(deck.length,30);
    assert.ok(result.halo>100,pose.name+' has visible light heads');
  }
  if (round===28 && changed.has(id))
    assert.ok(result.halo>65,pose.name+' has visible light heads');
  if (['ponte-do-infante','ponte-maria-pia','ponte-internacional-do-guadiana'].includes(id))
    assert.ok(result.flooded>100,pose.name+' has a visible wash');
  writeFileSync(out+'/'+pose.name+'.png',encodePng(image));
  console.log(pose.name,JSON.stringify({...overlay.stats,lightDraws:overlay.lightDraws,
    lightTriangles:overlay.lights.length*2,...result}));
}

