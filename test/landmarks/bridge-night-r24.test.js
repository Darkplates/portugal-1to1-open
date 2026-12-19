import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bakeReader, test } from './bake.mjs';
import { project, tileOf } from '../../shared/geo.js';
import { BRIDGE_PLACEMENTS } from '../../client/landmarks/bridge-decks.js';
import {
  BRIDGE_NIGHT_REVIEW_IDS, bridgeLightPlan, bridgeRadiance,
} from '../../client/landmarks/bridge-light-plans.js';
import { createBridgeNight } from '../../client/landmarks/bridge-night.js';
import { bridgeWashAt } from '../../client/landmarks/bridge-night-wash.js';
import { crossings } from '../../client/landmarks/river-crossings.js';
import * as norte from '../../client/landmarks/norte/index.js';
import * as sul from '../../client/landmarks/sul/index.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { adapter } from './elevations.mjs';

const read = bakeReader();
const THREE = {
  ...adapter, InstancedBufferGeometry:adapter.BufferGeometry, InstancedBufferAttribute:adapter.Float32BufferAttribute,
  ShaderMaterial:class { constructor(options) { Object.assign(this,options); } dispose() {} },
};

const expected = new Map([
  ['ponte-do-infante',{deck:13,footway:34}], ['ponte-sao-joao',{footway:52}], ['ponte-maria-pia',{}],
  ['ponte-do-freixo',{deck:44}], ['ponte-edgar-cardoso',{deck:20,aviation:4}],
  ['ponte-salgueiro-maia',{deck:30,aviation:2}], ['ponte-marechal-carmona',{deck:120}],
  ['ponte-da-leziria',{deck:42}], ['ponte-internacional-do-guadiana',{deck:40,aviation:2}],
]);

function sceneFor(id, night = 1) {
  const placement=BRIDGE_PLACEMENTS[id], crossing=crossings.find(site=>site.id===id);
  const [e,n]=placement ? project(0,placement[1],placement[0]) : [crossing.e,crossing.n];
  const scene = new THREE.Group(), camera = new THREE.Object3D();
  const ctx = { THREE,scene,camera,world:{zone:0},origin:{e,n},uniforms:{uNight:{value:night}},settings:{quality:'high'} };
  camera.position.y=90;
  return { ctx,scene,runtime:createBridgeNight(ctx) };
}

test('round 24 night cameras cover all nine bridges at 22:00 and absolute altitude', () => {
  const cameras=validateCameras(JSON.parse(readFileSync('tools/qa/cameras/polish-w341-r24.json')),{complete:true});
  assert.equal(cameras.length,BRIDGE_NIGHT_REVIEW_IDS.length);
  for (const id of BRIDGE_NIGHT_REVIEW_IDS) {
    const matches=cameras.filter(camera=>camera.name.startsWith(id+'-night-'));
    assert.equal(matches.length,1);
    assert.ok(matches[0].target && matches[0].time===22 && matches[0].h>0 && matches[0].eye===undefined);
  }
});

test('each bridge has its appropriate fixture families and road lamp spacing', () => {
  const allowances = { 'ponte-do-infante':[30,32], 'ponte-do-freixo':[31,33],
    'ponte-edgar-cardoso':[40,41], 'ponte-marechal-carmona':[19.6,20.8], 'ponte-da-leziria':[41,42],
    'ponte-salgueiro-maia':[37.9,38.1], 'ponte-internacional-do-guadiana':[33.2,33.4] };
  for (const [id,counts] of expected) {
    const plan=bridgeLightPlan(id);
    assert.deepEqual(plan.reduce((result,{kind})=>({...result,[kind]:(result[kind]??0)+1}),{}),counts,id);
    assert.deepEqual(bridgeLightPlan(id),plan);
    for (const {kind,x,y,z} of plan) {
      assert.ok([x,y,z,...bridgeRadiance(id,kind)].every(Number.isFinite));
      assert.ok(Math.abs(x)<BRIDGE_PLACEMENTS[id][3]/2);
    }
    const deck=plan.filter(head=>head.kind==='deck');
    if (!deck.length) continue;
    const stride=id==='ponte-do-infante'?1:2;
    const [min,max]=allowances[id];
    for (let i=stride;i<deck.length;i+=stride) {
      const current=deck[i], previous=deck[i-stride];
      const distance=Math.hypot(current.x-previous.x,current.z-previous.z);
      if (id==='ponte-marechal-carmona' && Math.abs(current.z-previous.z)>2)
        assert.ok(distance>=min-1.6 && distance<=max+1.6, id+' bent edge '+distance);
      else assert.ok(distance>=min && distance<=max,id+' '+distance);
    }
  }
  assert.ok(bridgeRadiance('ponte-do-infante','deck')[2]>bridgeRadiance('ponte-do-freixo','deck')[2]);
  assert.ok(bridgeRadiance('ponte-edgar-cardoso','deck')[2]>bridgeRadiance('ponte-da-leziria','deck')[2]);
});

test('architectural washes only strike the documented arches, towers and stays', () => {
  const infante='ponte-do-infante', maria='ponte-maria-pia', guadiana='ponte-internacional-do-guadiana';
  const band = [[infante,'concrete',[60,65]], [maria,'iron',[30,48]], [guadiana,'concrete',[162,70]],
    [guadiana,'cable',[67,51]]];
  for (const [id,key,position] of band) {
    const material='landmark.'+key, colours=bridgeWashAt(id,material,position,1);
    assert.ok(colours?.every(channel=>channel>0));
    assert.deepEqual(bridgeWashAt(id,material,position,0),null);
    assert.equal(bridgeWashAt(id,material,[270,130],1),null);
  }
  assert.equal(bridgeWashAt(infante,'landmark.concrete',[0,73.8],1),null);
  assert.equal(bridgeWashAt(maria,'landmark.granite',[22,50],1),null);
  assert.equal(bridgeWashAt(guadiana,'landmark.concrete',[0,24.7],1),null);
  assert.equal(bridgeWashAt('ponte-sao-joao','landmark.concrete',[0,62],1),null);
});

for (const [id, finishes] of [['ponte-do-infante',['concrete']],['ponte-maria-pia',['iron']],
  ['ponte-internacional-do-guadiana',['concrete','cable']]])
  test(id+' chains the regional and fallback wash to the same daytime and night uniforms', () => {
  const {ctx,scene,runtime}=sceneFor(id,0);
  const api=id==='ponte-internacional-do-guadiana'?sul:norte;
  const regional=api.createLandmark(id,{...ctx,groundZ:0}), key='0/0/'+tileOf(0,ctx.origin.e,ctx.origin.n).join('/');
  function check(root) {
    const materials=new Set();
    root.traverse(mesh=>{
      if (finishes.some(finish=>mesh.material?.name==='landmark.'+finish)) materials.add(mesh.material);
    });
    assert.equal(materials.size,finishes.length);
    for (const material of materials) {
      const shader={ uniforms:{}, vertexShader:'#include <project_vertex>',
        fragmentShader:'#include <emissivemap_fragment>\n#include <lights_fragment_begin>' };
      material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.uBridgeWashNight,ctx.uniforms.uNight);
      assert.equal(shader.uniforms.uLandmarkFlood.value,0);
      assert.match(shader.fragmentShader,/totalEmissiveRadiance \+= diffuseColor.rgb \* uBridgeWashRadiance/);
      assert.match(shader.fragmentShader,/if \(uBridgeWashNight > 0.0\)/);
      assert.match(shader.vertexShader,/instanceMatrix \* bridgeWashPoint/);
    }
  }
  try {
    scene.add(regional);
    runtime.add(key,{children:[regional]});
    runtime.update();
    check(regional);
    assert.ok(!scene.children.some(mesh=>mesh.visible && mesh.geometry?.attributes.aLightCentre));
    assert.equal(scene.children.filter(root=>root.visible && root.userData.landmark===id).length,1);
    ctx.uniforms.uNight.value=1;
    runtime.remove(key);
    scene.remove(regional);
    for (const distance of [120,550,1500]) {
      ctx.camera.position.z=distance;
      runtime.update();
      check(scene.children.find(root=>root.visible && root.userData.landmark===id));
    }
    ctx.uniforms.uNight.value=0;
    runtime.update();
    assert.ok(!scene.children.some(mesh=>mesh.visible && mesh.geometry?.attributes.aLightCentre));
  } finally { runtime.dispose(); api.disposeLandmark(regional); }
});

test('night submission stays in a single existing batch per visible bridge region', () => {
  for (const [id, heads] of [['ponte-do-infante',233],['ponte-do-freixo',233],
    ['ponte-edgar-cardoso',24],['ponte-salgueiro-maia',32],['ponte-marechal-carmona',120],
    ['ponte-da-leziria',42],['ponte-internacional-do-guadiana',42]]) {
    const { scene,runtime }=sceneFor(id);
    try {
      runtime.update();
      const batches=scene.children.filter(mesh=>mesh.visible && mesh.geometry?.attributes.aLightCentre);
      assert.equal(batches.length,Number(heads>0),id);
      assert.equal(batches.reduce((total,mesh)=>total+mesh.geometry.instanceCount,0),heads,id);
    } finally { runtime.dispose(); }
  }
});

function propsGroup(tile, lower = 0) {
  const group=new THREE.Group(), byModel=new Map();
  for (const { x,y,z,yaw,model,scale } of planStreetLamps(tile).lamps) {
    const c=Math.cos(yaw)*scale, s=Math.sin(yaw)*scale;
    if (!byModel.has(model)) byModel.set(model,[]);
    byModel.get(model).push(c,0,-s,0,0,scale,0,0,s,0,c,0,x,z-lower,-y,1);
  }
  for (const [model,matrices] of byModel) {
    const material=new THREE.MeshStandardMaterial({color:0xffffff});
    const mesh=new THREE.InstancedMesh(new THREE.BufferGeometry(),material,matrices.length/16);
    mesh.userData.meshKey='prop.'+model;
    mesh.instanceMatrix.array.set(matrices);
    group.add(mesh);
  }
  return group;
}

for (const id of ['ponte-da-arrabida','ponte-do-infante','ponte-do-freixo','ponte-rainha-santa-isabel'])
test(id+' only submits fallback heads outside mounted Props coverage', t => {
  const { ctx,scene,runtime }=sceneFor(id), [tx,ty]=tileOf(0,ctx.origin.e,ctx.origin.n);
  const mounted=[];
  const lightBatch=()=>scene.children.find(mesh=>mesh.visible &&
    mesh.userData.nativeSensitive?.some(head=>head.id===id));
  try {
    runtime.update();
    const batch=lightBatch(), array=batch.geometry.attributes.aLight.array;
    const original=Float32Array.from(array), slots=batch.userData.nativeSensitive.filter(head=>head.id===id);
    for(let x=tx-1;x<=tx+1;x++)for(let y=ty-1;y<=ty+1;y++) {
      const tile=read(0,x,y);
      if(tile) mounted.push(['0/0/'+x+'/'+y,tile]);
    }
    for (const [key,tile] of mounted) runtime.add(key.replace('0/0/','0/1/'),propsGroup(tile));
    runtime.update();
    assert.deepEqual(array,original,'a coarse tile cannot claim the level-zero fixture rows');
    for (const [key,tile] of mounted) runtime.add(key,propsGroup(tile,20));
    runtime.update();
    assert.deepEqual(array,original,'lamps under the bridge never suppress its heads');
    for (const [key,tile] of mounted) runtime.add(key,propsGroup(tile));
    runtime.update();
    const suppressed=slots.filter(({index})=>array[index]===0);
    if (id==='ponte-da-arrabida') assert.equal(suppressed.length,24);
    else assert.ok(suppressed.length>0 && suppressed.length<slots.length);
    assert.equal(lightBatch(),batch,'no second lamp batch is mounted');
    for (const [key] of mounted) runtime.remove(key);
    runtime.update();
    assert.deepEqual(array,original);
    t.diagnostic(suppressed.length+'/'+slots.length+' fallback heads defer to mounted v10 fixtures');
  } finally { runtime.dispose(); }
});

