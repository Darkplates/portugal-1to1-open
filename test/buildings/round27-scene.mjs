import { hasReplayControls } from './historical-control.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildBuildings } from '../../client/buildings/build.js';
import { decodeRegionalRow, ROW_KIND } from '../../client/buildings/regional-row-finishes.js';
import { MAT, STYLE } from '../../shared/enums.js';
import { round24Sources } from './round24-scene.mjs';
import { round26Cameras, surfaceScene } from './round26-scene.mjs';

const proofDirectory = new URL('r27/',import.meta.url);
const snapshots = ['W340_ROUND22','W340_ROUND23','W340_ROUND24','W340_ROUND25','W340_ROUND26'];

async function earlierBuild(snapshot, round) {
  const control = round24Sources(snapshot,round);
  try { return (await import(control.previous('build.js'))).buildBuildings; }
  finally { control.deregister(); }
}

function decodedMasterSource(snapshot) {
  const control = round24Sources(snapshot,22);
  return import(control.master('build.js')).then(m=>m.buildBuildings).finally(()=>control.deregister());
}

export function cameraRay(pose, x, y) {
  const sx=Math.sin(pose.yaw), cx=Math.cos(pose.yaw), sp=Math.sin(pose.pitch), cp=Math.cos(pose.pitch);
  const scale=Math.tan(67*Math.PI/360);
  const along=(x-.5)*2*scale*16/9, up=(.5-y)*2*scale;
  return [-cp*sx+cx*along+sp*sx*up,sp+cp*up,-cp*cx-sx*along+sp*cx*up];
}

const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const minus = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];

function rayTriangle(origin, ray, a, b, c) {
  const u=minus(b,a), v=minus(c,a), normal=cross(ray,v), det=dot(u,normal);
  if (det<=1e-8) return;
  const t=minus(origin,a);
  const s=dot(t,normal)/det;
  if (s<0 || s>1) return;
  const h=cross(t,u), q=dot(ray,h)/det;
  if (q<0 || s+q>1) return;
  const distance=dot(v,h)/det;
  if (distance>.08) return distance;
}

const decodedSrgb = value => {
  const linear=value/255;
  return Math.round(255*(linear<=.0031308 ? 12.92*linear : 1.055*linear**(1/2.4)-.055));
};

function finishFor(mesh, i) {
  const rgb = [...mesh.attrs.aColor.array.subarray(i*3,i*3+3)].map(decodedSrgb);
  const word = mesh.attrs.aAppearance.array.subarray(i*4,i*4+4);
  const type = mesh.attrs.aFinish.array[i];
  const explicitRow = decodeRegionalRow(word[3],word[2])?.kind;
  const colour = Math.max(...rgb)-Math.min(...rgb)>=26;
  if (explicitRow!==undefined) return {rgb,finish:Object.keys(ROW_KIND)[explicitRow],word:word[3]};
  return {rgb,finish:type===MAT.AZULEJO || (word[3]&7)===1 ? 'azulejo' :
    type===MAT.GRANITE || type===MAT.STONE || type===MAT.LIMESTONE ? 'stone' : colour ? 'plaster' : 'white',word:word[3]};
}

export function sceneFacades(scene, build, bounds = {detail:1}) {
  return scene.tiles.flatMap(tile=>{
    const records=[];
    const meshes=build(tile,{quality:'high',infillPlan:[],...bounds,
      neighbours:scene.tiles.filter(t=>t!==tile && Math.abs(t.x-tile.x)<=1 && Math.abs(t.y-tile.y)<=1),
      onGeometry(owner,key,first,end) {
        if (key==='bld.facade') records.push({owner,first,end});
      },
    });
    const mesh=meshes.find(mesh=>mesh.key==='bld.facade');
    return mesh ? [{tile,mesh,records}] : [];
  });
}

export function facadeHit(scene, facades, ray, includeMaterialWord=false) {
  let best;
  for (const {tile,mesh,records} of facades) {
    const eye=[scene.e-tile.originX,scene.pose.h,tile.originY-scene.n];
    const points=mesh.positions, indices=mesh.indices;
    for (const {owner,first,end} of records) for (let at=first;at<end;at+=3) {
      const a=indices[at]*3,b=indices[at+1]*3,c=indices[at+2]*3;
      const distance=rayTriangle(eye,ray,points.subarray(a,a+3),points.subarray(b,b+3),points.subarray(c,c+3));
      if (distance && (!best || distance<best.distance)) {
        const i=indices[at], normal=[...mesh.normals.subarray(a,a+3)];
        best={id:owner.id,distance,material:owner.material,style:owner.style,sourceRGB:owner.facadeColor,
          normal,point:[scene.e+ray[0]*distance,scene.pose.h+ray[1]*distance,scene.n-ray[2]*distance],...finishFor(mesh,i)};
        if (includeMaterialWord) best.materialWord=mesh.attrs.aFinish.array[i];
      }
    }
  }
  return best;
}

export function alfamaFronts(scene, facades) {
  const owners=new Map();
  for (const {tile,mesh,records} of facades) for (const {owner,first} of records) {
    if (owner.style!==STYLE.LISBOA_ALFAMA_MOURARIA || owners.has(owner.id)) continue;
    const [x,y]=owner.ring;
    if (Math.hypot(tile.originX+x-scene.e,tile.originY+y-scene.n)>65) continue;
    owners.set(owner.id,finishFor(mesh,mesh.indices[first]));
  }
  return Object.fromEntries(owners);
}

async function alfama() {
  const pose=round26Cameras.find(p=>p.name==='lisboa-alfama-sao-miguel'), scene=surfaceScene(pose);
  const master=await decodedMasterSource(process.env.W340_ROUND22);
  const versions=[['master',master]];
  for (const [i,name] of snapshots.entries()) versions.push([`R${22+i}`,await earlierBuild(process.env[name],22+i)]);
  versions.push(['R27',buildBuildings]);
  const probes=[[.12,.54],[.32,.68],[.57,.70],[.77,.67],[.92,.48]];
  const output={pose:pose.name,versions:{}};
  for (const [name,build] of versions) {
    const facades=sceneFacades(scene,build);
    output.versions[name]={
      owners:alfamaFronts(scene,facades),
      probes:probes.map(([x,y])=>({x,y,hit:facadeHit(scene,facades,cameraRay(scene.pose,x,y))})),
    };
  }
  mkdirSync(proofDirectory,{recursive:true});
  writeFileSync(new URL('alfama.json',proofDirectory),JSON.stringify(output,null,2)+'\n');
  for (const [name,{owners,probes}] of Object.entries(output.versions)) {
    const mix={};
    for (const v of Object.values(owners)) mix[v.finish]=(mix[v.finish]??0)+1;
    console.log(JSON.stringify({name,mix,probes:probes.map(({hit})=>hit&&[hit.id,hit.finish,hit.rgb])}));
  }
}

if (import.meta.main && hasReplayControls(...snapshots)) await alfama();
