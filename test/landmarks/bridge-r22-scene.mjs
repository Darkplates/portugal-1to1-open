// Static v10 scenes for the nine bridge controls and a mesh budget report.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { project, tileOf } from '../../shared/geo.js';
import { BRIDGE_PLACEMENTS, bridgeForLandmark } from '../../client/landmarks/bridge-decks.js';
import { createBridgeNight } from '../../client/landmarks/bridge-night.js';
import * as norte from '../../client/landmarks/norte/index.js';
import * as sul from '../../client/landmarks/sul/index.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import { makeCoastalReader, renderCoastalView } from '../ground/coastal-visibility.mjs';
import { adapter, meshStats, partsFor } from './elevations.mjs';

const THREE = {
  ...adapter, InstancedBufferGeometry:adapter.BufferGeometry, InstancedBufferAttribute:adapter.Float32BufferAttribute,
  ShaderMaterial:class { constructor(options) { Object.assign(this,options); } dispose() {} },
};
const douro = ['ponte-do-infante','ponte-sao-joao','ponte-maria-pia','ponte-do-freixo'];
const regional = new Map(douro.map(id => [id,norte]).concat([['ponte-internacional-do-guadiana',sul]]));
const national = ['ponte-edgar-cardoso','ponte-salgueiro-maia','ponte-marechal-carmona','ponte-da-leziria'];
const bridges = [...douro,...national,'ponte-internacional-do-guadiana'];

function frame(e,n,h,night=0) {
  const scene = new THREE.Group(), camera = new THREE.Object3D();
  const ctx = { THREE,scene,camera,world:{zone:0},origin:{e,n},uniforms:{uNight:{value:night}},settings:{quality:'high'} };
  camera.position.y = h;
  return { ctx,scene,camera,runtime:createBridgeNight(ctx) };
}

function regionalBridge(id,ctx,tier=0) {
  const [lat,lon,angle] = BRIDGE_PLACEMENTS[id], [x,y] = project(0,lon,lat);
  const api = regional.get(id);
  const root = api.createLandmark(id,{...ctx,groundZ:0},api===norte?undefined:tier);
  root.rotation.y = -angle*Math.PI/180;
  root.position.set(x-ctx.origin.e,0,ctx.origin.n-y);
  return { root,key:'0/0/'+tileOf(0,x,y).join('/'),dispose:()=>api.disposeLandmark(root) };
}

function reportBudgets() {
  for (const id of bridges) {
    const [lat,lon] = BRIDGE_PLACEMENTS[id], [e,n] = project(0,lon,lat);
    const {ctx,scene,camera,runtime} = frame(e,n,10);
    const stats = [];
    const names = [id,...(id==='ponte-sao-joao'?['sao-joao-soffit','sao-joao-foundations']:
      id==='ponte-do-freixo'?['freixo-foundations']:[])];
    const visibleStats = () => scene.children.filter(root=>root.visible && names.includes(root.userData.landmark))
      .map(meshStats).reduce((a,b)=>({triangles:a.triangles+b.triangles,draws:a.draws+b.draws}),{triangles:0,draws:0});
    for (const [tier, distance] of [85,400,1200].entries()) {
      camera.position.z = distance;
      if (regional.has(id)) {
        const model = regionalBridge(id,ctx,tier);
        scene.add(model.root);
        runtime.add(model.key,{children:[model.root]});
        runtime.update();
        stats.push(visibleStats());
        runtime.remove(model.key);
        scene.remove(model.root);
        model.dispose();
      } else {
        runtime.update();
        stats.push(visibleStats());
      }
    }
    const fallback=[];
    if (regional.has(id)) for (const distance of [85,400,1200]) {
      camera.position.z=distance;
      runtime.update();
      fallback.push(visibleStats());
    }
    runtime.dispose();
    console.log(id,JSON.stringify({stats,...(fallback.length && {fallback})}));
  }
}

export function overlayAt(pose,id,{night=0,useOwner=pose.name.includes('-near-')}={}) {
  const [e,n] = project(0,pose.lon,pose.lat);
  const {ctx,scene,runtime} = frame(e,n,pose.h,night);
  const owners = [], masks = new Set(), meshes = [], groups = new Map(), lights=[];
  let lightDraws=0;
  if (useOwner && regional.has(id)) for (const candidate of douro.includes(id)?douro:[id]) {
    const model = regionalBridge(candidate,ctx,candidate===id?0:1);
    owners.push(model);
    scene.add(model.root);
    runtime.add(model.key,{children:scene.children});
  }
  runtime.update();
  scene.updateMatrixWorld(true);
  const selected = scene.children.find(root => root.visible && root.userData.landmark === id);
  assert.ok(selected,id+' has visible structural geometry for '+pose.name);
  const supplements = id==='ponte-sao-joao' ? ['sao-joao-soffit','sao-joao-foundations'] :
    id==='ponte-do-freixo' ? ['freixo-foundations'] : [];
  const stats = [selected,...scene.children.filter(root=>root.visible && supplements.includes(root.userData.landmark))]
    .map(meshStats).reduce((a,b)=>({triangles:a.triangles+b.triangles,draws:a.draws+b.draws}),{triangles:0,draws:0});
  const others = douro.includes(id) ? [...douro,'ponte-dom-luis-i','sao-joao-soffit',
    'sao-joao-foundations','freixo-foundations'] : [id];
  for (const root of scene.children) {
    const owner = root.userData.landmark;
    const geometry=root.geometry;
    if (root.visible && geometry?.attributes.aLightCentre) {
      lightDraws++;
      const { aLightCentre, aLight, aCutoff }=geometry.attributes;
      for (let i=0;i<geometry.instanceCount;i++) {
        const [x,y,z]=aLightCentre.array.subarray(i*3,i*3+3);
        lights.push({ point:[root.position.x+x,y,root.position.z+z],
          radiance:Array.from(aLight.array.subarray(i*4,i*4+4)),cutoff:aCutoff.array[i] });
      }
    }
    if (!root.visible || !others.includes(owner)) continue;
    const mask = bridgeForLandmark(owner)?.attribute;
    if (mask) masks.add(mask);
    root.traverseVisible(mesh => {
      if (!mesh.isMesh || mesh.geometry.attributes.aLightCentre) return;
      for (const part of partsFor(mesh,false)) {
        if (!part.triangles?.length) continue;
        const tint=mesh.instanceColor?.array.subarray(part.instance*3,part.instance*3+3);
        const colour=tint?part.color.map((v,k)=>Math.round(v*tint[k]**(1/2.2))):part.color;
        const key=owner+'/'+colour.join('/')+'/'+part.material;
        if (!groups.has(key)) groups.set(key,{owner,colour,material:part.material,positions:[]});
        for (const triangle of part.triangles) for (const point of triangle) groups.get(key).positions.push(...point);
      }
    });
  }
  for (const {owner,colour,material,positions} of groups.values()) {
    meshes.push({key:'bld.bridge',proofOwner:owner,proofColour:colour,proofMaterial:material,
      positions:Float32Array.from(positions)});
  }
  runtime.dispose();
  for (const model of owners) model.dispose();
  assert.ok(meshes.length);
  return { masks, payload:{originX:e,originY:n,size:512,plugins:{}},meshes,lights,lightDraws,stats };
}

const round23 = process.argv.includes('--round=23');
if (import.meta.main && process.argv.includes('--budgets')) reportBudgets();
else if (import.meta.main) {
  const path='tools/qa/cameras/polish-w341-r22.json', out=`test/landmarks/${round23?'r23':'r22'}/`;
  const poses=validateCameras(JSON.parse(readFileSync(path)),{complete:true});
  mkdirSync(out,{recursive:true});
  const subset=process.argv.find(arg=>arg.startsWith('--only='));
  const occluded=[];
  let prev, reader;
  for (const pose of poses) {
    if(subset && !pose.name.includes(subset.slice(7)))continue;
    const id=bridges.find(key=>pose.name.startsWith(key+'-'));
    if (round23 && !['ponte-marechal-carmona','ponte-salgueiro-maia'].includes(id)) continue;
    if (id!==prev) reader=makeCoastalReader();
    prev=id;
    const overlay=overlayAt(pose,id);
    const hideMesh=mesh=>[...overlay.masks].some(mask=>mesh.attrs?.[mask]);
    const opts={width:768,height:432,overlays:[overlay],hideMesh};
    const image=await renderCoastalView(pose,reader,opts);
    const hidden=await renderCoastalView(pose,reader,{...opts,hideMesh:mesh=>hideMesh(mesh)||mesh.proofOwner===id});
    let visible=0;
    for(let i=0;i<image.rgba.length;i+=4)for(let k=0;k<3;k++){
      if(Math.abs(image.rgba[i+k]-hidden.rgba[i+k])>=5){visible++;break;}
    }
    if(visible<120)occluded.push([pose.name,visible]);
    writeFileSync(out+pose.name+'.png',encodePng(image));
    console.log(pose.name,visible,'visible model pixels');
  }
  assert.deepEqual(occluded,[],'Every target contributes at least 120 visible pixels');
}
