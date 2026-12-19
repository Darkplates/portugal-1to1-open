import { hasReplayControls } from './historical-control.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { buildBuildings } from '../../client/buildings/build.js';
import { MAX_RELIEF_TRIANGLES, MAX_RELIEF_VERTICES, RELIEF_BACK } from '../../client/buildings/facade-relief.js';
import * as ground from '../../client/ground/build.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import * as props from '../../client/props/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { sizes } from './fixture.js';
import { round26Cameras, surfaceScene, reliefStats } from './round26-scene.mjs';
import { round24Sources } from './round24-scene.mjs';

const worker = new URL('../../client/workers/tile-worker.js',import.meta.url);
const samples = 9;
const warmups = 2;
const views = ['lisboa-rua-augusta','porto-santa-catarina','lisboa-alfama-sao-miguel'];

async function earlierPayload(snapshot) {
  const saved = new URL(worker);
  saved.search = '?w340-r26-worker';
  const hooks = registerHooks({load(url,ctx,next) {
    return url===saved.href ? {format:'module',source:readFileSync(join(snapshot,'tile-worker.js'),'utf8'),
      shortCircuit:true} : next(url,ctx);
  }});
  const control = round24Sources(snapshot,26);
  try { return {
    run:(await import(saved.href)).buildTilePayload,
    build:(await import(control.previous('build.js'))).buildBuildings,
  }; } finally { control.deregister(); hooks.deregister(); }
}

const summary = values => {
  const ranked=[...values].sort((a,b)=>a-b);
  const report=p=>Number(ranked[Math.ceil(ranked.length*p)-1].toFixed(2));
  return {median:report(.5),p95:report(.95)};
};
const bldMeshes = payload => payload.meshes.filter(mesh=>mesh.key.startsWith('bld.'));

function visibleBackings(meshes, scene, world) {
  const {owner,pose,e,n} = scene;
  const mesh=meshes.find(m=>m.key==='bld.facade');
  const {positions,normals,indices} = mesh;
  const appearance=mesh.attrs.aAppearance.array;
  const sin=Math.sin(pose.yaw), cos=Math.cos(pose.yaw), sp=Math.sin(pose.pitch), cp=Math.cos(pose.pitch);
  const fov=Math.tan(67*Math.PI/360);
  const accepted=[];
  let inView=0;
  for (let i=0; i<indices.length; i+=3) {
    const [a,b,c]=indices.subarray(i,i+3);
    if (!(appearance[a*4] & RELIEF_BACK)) continue;
    const centre=k=>(positions[a*3+k]+positions[b*3+k]+positions[c*3+k])/3;
    const x=centre(0)+owner.originX-e, y=centre(1)-pose.h, z=centre(2)+n-owner.originY;
    if (x*normals[a*3]+z*normals[a*3+2]>=0) continue;
    const forward=-sin*x-cos*z, dz=cp*forward+sp*y;
    const sy=cp*y-sp*forward, sx=cos*x-sin*z;
    const metres=Math.hypot(x,y,z);
    if (dz<=0 || Math.abs(sx)>dz*fov*16/9 || Math.abs(sy)>dz*fov || metres>150) continue;
    inView++;
    // Stop short of the footprint at an inset aperture. The coarse world
    // records its entire wall, including the opening we are trying to see.
    const visible=(metres-.8)/metres;
    if (!world.blocked(owner.zone,e,n,pose.h,x*visible,-z*visible,y*visible)) accepted.push(metres);
  }
  const nearest=accepted.length ? Number(Math.min(...accepted).toFixed(2)) : null;
  return {inView,clearToAperture:accepted.length,nearestClear:nearest};
}

async function measure(config, tile, request) {
  const timing={}, start=performance.now();
  const payload=await config.run(request,tile,{ground,buildings:{buildBuildings:config.build},props,styleRuralBuildings},
    undefined,timing);
  return {payload,workerMS:performance.now()-start,buildMS:timing['build.buildings']};
}

if (import.meta.main && hasReplayControls('W340_ROUND26')) {
  const snapshot=process.env.W340_ROUND26;
  const versions={R26:await earlierPayload(snapshot),R27:{run:buildTilePayload,build:buildBuildings}};
  const world=createWorld(tileReader('data/tiles-v10'));
  const report=[];
  for (const name of views) {
    const scene=surfaceScene(round26Cameras.find(p=>p.name===name));
    const {owner,tiles,pose,e,n}=scene;
    const distance=Math.hypot(Math.max(owner.originX-e,0,e-owner.originX-owner.size),
      Math.max(owner.originY-n,0,n-owner.originY-owner.size));
    const key=`${owner.zone}/0/${owner.x}/${owner.y}`;
    const request={quality:'high',level:0,time:11,zone:owner.zone,x:owner.x,y:owner.y,key,distance,
      neighbours:tiles.filter(t=>t!==owner),pluginIds:[]};
    const measurements={R26:[],R27:[]}, counts={};
    let active;
    for (let i=0;i<samples+warmups;i++) {
      const tags=i%2 ? ['R27','R26'] : ['R26','R27'];
      for (const tag of tags) {
        const {payload,workerMS,buildMS}=await measure(versions[tag],owner,request);
        if (i>=warmups) measurements[tag].push({workerMS,buildMS});
        if (i!==0) continue;
        const meshes=bldMeshes(payload);
        counts[tag]={...sizes(meshes),vertices:meshes.reduce((sum,m)=>sum+m.positions.length/3,0)};
        if (tag==='R27') active=payload;
      }
    }
    const inactive=(await measure(versions.R27,owner,{...request,distance:owner.size})).payload;
    assert.ok(isDeepStrictEqual(active.meshes.filter(m=>m.key!=='bld.facade'),
      inactive.meshes.filter(m=>m.key!=='bld.facade')), `${name} shared non-facade batches`);
    assert.ok(isDeepStrictEqual(active.instances,inactive.instances), `${name} instances`);
    assert.ok(isDeepStrictEqual(active.colliders,inactive.colliders), `${name} colliders`);
    assert.ok(counts.R27.triangles-counts.R26.triangles<=MAX_RELIEF_TRIANGLES,name);
    assert.ok(counts.R27.vertices-counts.R26.vertices<=MAX_RELIEF_VERTICES,name);
    assert.equal(counts.R27.groups,counts.R26.groups,name);
    const meshDelta={...reliefStats(bldMeshes(active),pose,owner,e,n),...visibleBackings(bldMeshes(active),scene,world)};
    const summaryPerVersion=Object.fromEntries(Object.entries(measurements).map(([tag,rows])=>[tag,{
      ...counts[tag],buildMS:summary(rows.map(row=>row.buildMS)),workerMS:summary(rows.map(row=>row.workerMS)),
    }]));
    const row={name,key,distance,measurements,summary:summaryPerVersion,relief:meshDelta};
    report.push(row);
    console.log(JSON.stringify({name,key,summary:summaryPerVersion,relief:meshDelta}));
  }
  writeFileSync(new URL('./r27/worker.json',import.meta.url),JSON.stringify({samples,warmups,report},null,2)+'\n');
}
