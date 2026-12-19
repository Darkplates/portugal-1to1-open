// Native ANGLE depth and inland-water shader readback for the two Carmona poses.
// Geometry and aWater/uv inputs come from the same revision-pinned workers as
// the CPU replay. This does not start a browser or run a benchmark.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { project, tileOf } from '../../shared/geo.js';
import { localTimeToUtc, solarPosition } from '../../client/engine/solar.js';
import { WATER_FRAGMENT } from '../../client/ground/water-material.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { overlayAt } from './bridge-r22-scene.mjs';
import { behindBridgeWater, MASTER, bridgeCameras, makeRevisionReader, replayBridge } from './bridge-r25-evidence.mjs';

const width=960,height=540;
const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec4 clip;
layout(location=1) in vec3 point;
layout(location=3) in vec2 uv;
layout(location=4) in vec4 inputData;
out vec2 vWaterMetres;
out vec3 vWaterWorld,vWaterData;
void main(){
  gl_Position=clip;
  vWaterMetres=uv;
  vWaterWorld=point;
  vWaterData=inputData.xyz;
}`;
const prefix=`#version 300 es
precision highp float;
precision highp int;
#define varying in
#define texture2D texture
out vec4 smokeOutput;
#define gl_FragColor smokeOutput
uniform mat4 viewMatrix;
const vec3 cameraPosition=vec3(0.0);
`;
const flatFragment=`${prefix}
in vec3 vWaterData;
void main(){ gl_FragColor=vec4(vWaterData,1.0); }`;

function waterFragment(pose) {
  const { direction }=solarPosition(pose.lat,pose.lon,localTimeToUtc(pose.date,pose.time,'Europe/Lisbon'));
  const solar=direction.map(value=>value.toFixed(7)).join(',');
  return prefix+WATER_FRAGMENT
    .replace(/#include <(\w+)>/g,'')
    .replace('uniform float uTime, uNight, uSunIntensity, uFogDensity, uWindSpeed;',
      'const float uTime=5.0, uNight=0.0, uSunIntensity=1.8, uFogDensity=0.00022, uWindSpeed=4.0;')
    .replace('uniform vec2 uWindDir;','const vec2 uWindDir=vec2(0.7,0.71);')
    .replace('uniform vec3 uSunDir, uSunColor, uSkyAmbient, uFogColor;',
      `const vec3 uSunDir=vec3(${solar}),uSunColor=vec3(1.0,0.90,0.76),
        uSkyAmbient=vec3(0.32,0.46,0.61),uFogColor=vec3(0.49,0.60,0.66);`)
    // Both Carmona views use standalone inland water. No river reach or
    // coastal mask supplies a camera-dependent reflection to this material.
    .replace('uniform float uGroundAerial, uGroundFogHeight, uGroundZone, uGroundOceanMask;',
      'const float uGroundAerial=0.0,uGroundFogHeight=420.0,uGroundZone=0.0,uGroundOceanMask=0.0;');
}

function meshStream(pose, meshes) {
  const buffers=[[],[]], c=Math.cos(pose.yaw),s=Math.sin(pose.yaw);
  const p=Math.cos(pose.pitch),q=Math.sin(pose.pitch),f=1/Math.tan(67*Math.PI/360);
  for (const mesh of meshes) {
    const { positions, indices, uvs, attrs, dx, dn }=mesh;
    const water=mesh.key==='gnd.water' && attrs?.aWater && uvs;
    const data=attrs?.aWater?.array, rgb=mesh.proofColour ?? (
      mesh.key.startsWith('bld.')?[209,195,176]:mesh.key.includes('roof')?[161,91,62]:
        mesh.key==='gnd.terrain'?[100,102,76]:[136,129,115]);
    const colour=rgb.map(channel=>(channel/255)**2.2);
    const target=buffers[water?1:0];
    const vertices=new Float32Array(positions.length/3*17);
    for(let i=0;i<positions.length/3;i++) {
      const east=positions[3*i]+dx,north=dn-positions[3*i+2],h=positions[3*i+1]-pose.h;
      const forward=north*c-east*s,depth=forward*p+h*q;
      vertices.set([
        (east*c+north*s)*f*height/width,(h*p-forward*q)*f,depth*1.0000016-.20000016,depth,
        east,h,-north,0,1,0,uvs?.[2*i]??0,uvs?.[2*i+1]??0,
        water?data[3*i]:colour[0],water?data[3*i+1]:colour[1],water?data[3*i+2]:colour[2],1,0,
      ],17*i);
    }
    const count=indices?.length??positions.length/3;
    const expanded=new Float32Array(count*17);
    if (!indices) expanded.set(vertices);
    else for(let i=0;i<count;i++) expanded.set(vertices.subarray(17*indices[i],17*indices[i]+17),17*i);
    target.push(Buffer.from(expanded.buffer));
  }
  const header=Buffer.alloc(16);
  for(const [i, chunks] of buffers.entries())
    header.writeInt32LE(chunks.reduce((count,b)=>count+b.length/68,0),i*4);
  return Buffer.concat([header,...buffers.flat()]);
}

async function sceneMeshes(pose, read) {
  const [e,n]=project(0,pose.lon,pose.lat), meshes=[];
  const [x0,y0]=tileOf(0,e-1410,n-1410), [x1,y1]=tileOf(0,e+1410,n+1410);
  for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++) {
    const east=(x+.5)*512-e,north=(y+.5)*512-n,forward=north*Math.cos(pose.yaw)-east*Math.sin(pose.yaw);
    if(forward< -360 || Math.hypot(east,north)>1650)continue;
    const entry=await read(x,y,0);
    for(const mesh of entry.meshes)
      meshes.push({...mesh,dx:entry.payload.originX-e,dn:entry.payload.originY-n});
  }
  return meshes;
}

function readBack(path) {
  const bytes=readFileSync(path),rgba=new Uint8Array(width*height*4);
  const pixels=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
    const i=4*(y*width+x), j=4*((height-y-1)*width+x);
    for(let k=0;k<3;k++)rgba[i+k]=255*Math.min(1,Math.max(0,pixels[j+k]))**(1/2.2);
    rgba[i+3]=255;
  }
  return { width,height,rgba };
}

const old=await makeRevisionReader(MASTER), current=await makeRevisionReader();
const angleDir=process.env.ANGLE_DIR??join(process.env.ProgramFiles,'Mozilla Firefox');
const quote=value=>"'"+value.replaceAll("'","''")+"'";
const sources=['client/sky/tools/AngleSmoke.cs','client/sky/tools/AngleDaylight.cs','client/render/AngleOcclusion.cs',
  'test/landscape/AngleTerrainDetail.cs','test/landmarks/AngleCarmona.cs'];
const out='test/landmarks/r25';
mkdirSync(out,{recursive:true});
for(const pose of bridgeCameras.filter(p=>p.name.includes('carmona'))) {
  const dir=mkdtempSync(join(tmpdir(),'w341-r25-angle-'));
  const save=(file,data)=>writeFileSync(join(dir,file),data);
  try {
    const master=await sceneMeshes(pose,old), native=await sceneMeshes(pose,current);
    const bridge=overlayAt(pose,'ponte-marechal-carmona');
    const graded=native.filter(mesh=>![...bridge.masks].some(mask=>mesh.attrs?.[mask]));
    const pieces=bridge.meshes.map(mesh=>({...mesh,dx:0,dn:0}));
    save('master.mesh',meshStream(pose,master));
    save('current.mesh',meshStream(pose,[...graded,...pieces]));
    save('no-truss.mesh',meshStream(pose,[...graded,...pieces.filter(mesh=>mesh.proofMaterial!=='landmark.iron')]));
    save('context.vert.glsl',vertex); save('context.frag.glsl',flatFragment);
    save('kerb.vert.glsl',vertex); save('kerb.frag.glsl',waterFragment(pose));
    const ps="$ErrorActionPreference='Stop'\nAdd-Type -Path @("+sources.map(f=>quote(resolve(f))).join(',')+
      ")\n[SkyAngleSmoke]::CarmonaViews("+quote(angleDir)+","+quote(dir)+")";
    execFileSync('powershell.exe',['-NoProfile','-Command',ps],{stdio:'inherit'});
    const images=new Map();
    for(const name of ['master','current','no-truss']) {
      const image=readBack(join(dir,name+'.mesh.bin'));
      writeFileSync(out+'/'+pose.name+'-angle-'+name+'.png',encodePng(image));
      images.set(name,image.rgba);
    }
    const raster=await replayBridge(pose,old);
    const samples=behindBridgeWater(pose,raster,pose.h<50?437:238);
    assert.ok(samples.length>400);
    const masterPixels=images.get('master');
    for(const name of ['current','no-truss']) {
      const pixels=images.get(name);
      let max=0;
      for(const i of samples) {
        const x=Math.floor((i%raster.width+.5)*width/raster.width);
        const y=Math.floor((Math.floor(i/raster.width)+.5)*height/raster.height);
        const offset=4*(y*width+x);
        for(let channel=0;channel<3;channel++)
          max=Math.max(max,Math.abs(masterPixels[offset+channel]-pixels[offset+channel]));
      }
      assert.ok(max<=2,pose.name+' '+name+' water RGB difference '+max+'/255');
      console.log(pose.name,name,samples.length+' water pixels, maximum difference '+max+'/255');
    }
  } finally {
    for(const file of readdirSync(dir))unlinkSync(join(dir,file));
    rmdirSync(dir);
  }
}
