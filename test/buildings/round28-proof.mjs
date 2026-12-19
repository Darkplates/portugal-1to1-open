import { hasReplayControls } from './historical-control.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { round24Sources } from './round24-scene.mjs';
import { MUTED, RENDER } from '../../client/buildings/suburban-belts.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { MAT } from '../../shared/enums.js';
import { round26Cameras, surfaceScene } from './round26-scene.mjs';
import { cameraRay, facadeHit, sceneFacades } from './round27-scene.mjs';
import { weatherPanels } from './round27-weather.mjs';

const directory=new URL('./r28/',import.meta.url);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function auditFields(views) {
  const poses=JSON.parse(readFileSync(new URL('./r27/weather-poses.json',import.meta.url)));
  const measure=(pose,x,y)=>{
    const scene=surfaceScene(pose);
    const ray=cameraRay(scene.pose,x,y);
    const render = (tile, options) => buildBuildings(styleRuralBuildings(tile),options);
    const {id,distance,materialWord}=facadeHit(scene,sceneFacades(scene,render),ray,true);
    const metres=Number((distance*Math.hypot(...ray)).toFixed(2));
    const modern=materialWord>=RENDER && materialWord<=MUTED+1;
    const layers={[MAT.PLASTER]:'lime-plaster',[MAT.GRANITE]:'granite-ashlar',[MAT.CONCRETE]:'concrete'};
    const layer=modern ? 'modern-render' : layers[materialWord];
    assert.ok(layer,pose.name);
    return {owner:id,materialWord,layer,metres};
  };
  const fields={};
  for (const {name,owner,rect:[left,top,width,height]} of views) {
    const pose=poses.find(p=>p.name===name+'-weather');
    const field=measure(pose,(790+left+width/2)/2560,(350+top+height/2)/1440);
    assert.equal(field.owner,owner);
    fields[name]=field;
  }
  const ribeira=round26Cameras.find(p=>p.name==='porto-cais-ribeira');
  fields[ribeira.name]=measure(ribeira,.10,.40);
  assert.equal(fields[ribeira.name].owner,239020089);
  return fields;
}

async function loadRound28Maps(snapshot) {
  const control=round24Sources(snapshot,28);
  try { return await import(control.previous('facade-maps.js')); }
  finally { control.deregister(); }
}

export async function measureRound28(snapshot=process.env.W340_ROUND28) {
  const views=weatherPanels(directory,'R27','R28');
  if (!snapshot) {
    const saved=JSON.parse(readFileSync(new URL('materials.json',directory)));
    return {...saved,views};
  }
  const version=await loadRound28Maps(snapshot);
  const maps=version.generateFacadeMaps();
  const sourceSHA = file => sha256(readFileSync(resolve(snapshot,file),'utf8').replace(/\r\n/g,'\n'));
  const shaderFiles=['materials.js','facade-maps.js','facade-surfaces.js','regional-row-finishes.js'];
  return {
    capture:{date:'2026-06-14T11:00:00+01:00',native:[2560,1440],crop:[790,350,980,740],centreRayMetres:10},
    shaderSHA256:Object.fromEntries(shaderFiles.map(file=>[file,sourceSHA(file)])),
    textures:{seed:version.FACADE_MAP_SEED,side:maps.size,layers:version.facadeMapLayers,
      bytesIncludingMips:version.facadeMapBytes(maps.size,maps.layers),albedoSHA256:sha256(maps.albedo),
      normalRoughnessSHA256:sha256(maps.normalRoughness)},
    views,
  };
}

function atlasProof({size,layers,albedo,normalRoughness}) {
  const width=layers*size, height=3*size, stride=1+3*width;
  const pixels=Buffer.alloc(height*stride);
  for (let i=0; i<layers; i++) for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const pixel=(i*size*size+(size-y-1)*size+x)*4, output=y*stride+1+3*(i*size+x);
    for (let c=0; c<3; c++) {
      pixels[output+c]=albedo[pixel+c];
      pixels[output+c+size*stride]=normalRoughness[pixel+c];
      pixels[output+c+2*size*stride]=normalRoughness[pixel+3];
    }
  }
  function chunk(name,data) {
    const bytes=Buffer.alloc(data.length+12);
    bytes.writeUInt32BE(data.length);
    bytes.write(name,4);
    data.copy(bytes,8);
    bytes.writeUInt32BE(crc32(bytes.subarray(4,-4)),bytes.length-4);
    return bytes;
  }
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height,4);
  header[8]=8;
  header[9]=2;
  writeFileSync(new URL('material-atlases.png',directory),Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),
    chunk('IEND',Buffer.alloc(0)),
  ]));
}

if (import.meta.main && hasReplayControls('W340_ROUND28')) {
  const snapshot=process.env.W340_ROUND28;
  const version=await loadRound28Maps(snapshot);
  const maps=version.generateFacadeMaps();
  atlasProof(maps);
  const report=await measureRound28(snapshot);
  writeFileSync(new URL('materials.json',directory),JSON.stringify(report,null,2)+'\n');
  writeFileSync(new URL('fields.json',directory),JSON.stringify(auditFields(report.views),null,2)+'\n');
  console.log(report.views.map(({name,R27,R28})=>({name,R27:R27.sigma,R28:R28.sigma})));
}
