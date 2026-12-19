import { hasReplayControls } from './historical-control.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { buildBuildings } from '../../client/buildings/build.js';
import { facadeMapLayers } from '../../client/buildings/facade-maps.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { surfaceScene } from './round26-scene.mjs';
import { cameraRay, facadeHit, sceneFacades } from './round27-scene.mjs';
import { nativePanels, weatherPanels } from './round27-weather.mjs';
import { round24Sources } from './round24-scene.mjs';

const directory=new URL('./r29/',import.meta.url);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const linearByte = value => {
  const c=value/255;
  return c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4;
};
const decode=Array.from({length:256},(_,i)=>linearByte(i));
const rounded = value => Number(value.toFixed(5));

export function limeMacroRange(albedo, size) {
  // Integrate the sampled albedo across half-metre windows. The moving
  // average selects fluctuations that can read as blotches in the render.
  const span=Math.round(.5*size/facadeMapLayers[0].metres[0]);
  const layer=albedo.subarray(0,size*size*4);
  let low=1,high=0;
  for (let y=0;y<size;y+=8) for (let x=0;x<size;x+=8) {
    let sum=0;
    for (let v=0;v<span;v++) for (let u=0;u<span;u++)
      sum+=decode[layer[4*(((y+v)%size)*size+(x+u)%size)]];
    low=Math.min(low,sum/(span*span));
    high=Math.max(high,sum/(span*span));
  }
  return [rounded(low),rounded(high)];
}

function appearanceShift({name,rect}) {
  const file=readFileSync(new URL(name+'-weather-panels.png',directory));
  const {image,stride,width}=nativePanels(file);
  const [left,top,w,h]=rect, errors=[];
  const rgb=i=>[decode[image[i]],decode[image[i+1]],decode[image[i+2]]];
  for (let y=top;y<top+h;y++) for (let x=left;x<left+w;x++) {
    const i=y*stride+1+3*x;
    const a=rgb(i), b=rgb(i+width*3/2);
    const totalA=a[0]+a[1]+a[2], totalB=b[0]+b[1]+b[2];
    if (totalA>.02 && totalB>.02) errors.push(Math.max(...a.map((value,k)=>Math.abs(value/totalA-b[k]/totalB))));
  }
  errors.sort((a,b)=>a-b);
  return {p95MaxChannelShift:rounded(errors[Math.ceil(.95*errors.length)-1]),samples:errors.length};
}

export async function measureRound29(snapshot=process.env.W340_ROUND29) {
  const views=weatherPanels(directory,'R28','R29').map(view=>({...view,chromaticity:appearanceShift(view)}));
  if (!snapshot) return {...JSON.parse(readFileSync(new URL('materials.json',directory))),views};
  const control=round24Sources(snapshot,29);
  let version;
  try { version=await import(control.previous('facade-maps.js')); }
  finally { control.deregister(); }
  const maps=version.generateFacadeMaps();
  const {data,size,layers}=version.packFacadeMaps(maps);
  const shaderFiles=['materials.js','facade-maps.js','facade-surfaces.js','regional-row-finishes.js','period-fronts.js'];
  return {
    shaderSHA256:Object.fromEntries(shaderFiles.map(file=>[file,sha256(
      readFileSync(snapshot+'/'+file,'utf8').replace(/\r\n/g,'\n'))])),
    textures:{size,layers,bytesWithMips:version.facadeMapBytes(size,layers),packedSHA256:sha256(data)},
    lime:{...version.limePatch,macroHalfMetreAlbedo:limeMacroRange(maps.albedo,size)},
    views,
  };
}

export function verifyModernPoses() {
  const poses=JSON.parse(readFileSync(new URL('modern-poses.json',directory)));
  const draw=(tile,options)=>buildBuildings(styleRuralBuildings(tile),options);
  return poses.map(p=>{
    const scene=surfaceScene(p), ray=cameraRay(scene.pose,.5,.5);
    const hit=facadeHit(scene,sceneFacades(scene,draw),ray,true);
    assert.ok(hit && hit.id===p.owner,p.name);
    assert.ok(Math.abs(hit.distance-p.distance)<.1,p.name);
    return {name:p.name,owner:hit.id,distance:rounded(hit.distance),materialWord:hit.materialWord};
  });
}

if (import.meta.main && hasReplayControls('W340_ROUND29')) {
  const report=await measureRound29();
  writeFileSync(new URL('materials.json',directory),JSON.stringify(report,null,2)+'\n');
  writeFileSync(new URL('modern-rays.json',directory),JSON.stringify(verifyModernPoses(),null,2)+'\n');
  console.log(report.views.map(({name,R28,R29,chromaticity})=>({name,R28:R28.sigma,R29:R29.sigma,...chromaticity})));
}
