import test from 'node:test';
import assert from 'node:assert/strict';
import {project,tileOf} from '../../shared/geo.js';
import {solarPosition,localTimeToUtc} from '../../client/engine/solar.js';
import {bridgeLightPlan,bridgeRadiance} from '../../client/landmarks/bridge-light-plans.js';
import {BRIDGE_PLACEMENTS} from '../../client/landmarks/bridge-decks.js';
import {createBridgeNight} from '../../client/landmarks/bridge-night.js';
import {createLandmark,disposeLandmark} from '../../client/landmarks/norte/index.js';
import {adapter,partsFor} from './elevations.mjs';
import {validateCameras} from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w341-r10.json' with {type:'json'};

const THREE={...adapter,InstancedBufferGeometry:adapter.BufferGeometry,
  InstancedBufferAttribute:adapter.Float32BufferAttribute,
  ShaderMaterial:class {constructor(opts){Object.assign(this,opts)} dispose(){this.disposed=true}},
};
function fixture(e,n) {
  return {THREE,scene:new THREE.Group(),camera:new THREE.Object3D(),origin:{e,n},world:{zone:0},
    settings:{quality:'high'},groundZ:0,uniforms:{uNight:{value:0},uFogDensity:{value:.00005}}};
}

const lamps={
  'ponte-25-de-abril':[120,12],'ponte-vasco-da-gama':[588,4],
  'ponte-da-arrabida':[24,0],'ponte-dom-luis-i':[66,0],'ponte-do-infante':[13,0],
  'ponte-da-leziria':[42,0],'ponte-edgar-cardoso':[20,4],'ponte-salgueiro-maia':[30,2],
  'ponte-de-santa-clara':[14,0],'ponte-rainha-santa-isabel':[20,1],
};
for (const [id,[count,markers]] of Object.entries(lamps)) test(id+' lamp plan and day/night lifecycle',()=>{
  const plan=bridgeLightPlan(id);
  assert.deepEqual(plan,bridgeLightPlan(id));
  assert.equal(plan.filter(l=>l.kind==='deck').length,count);
  assert.equal(plan.filter(l=>l.kind==='aviation').length,markers);
  const keys=new Set();
  for(const {kind,x,y,z} of plan){
    const rgba=bridgeRadiance(id,kind);
    assert.ok([x,y,z,...rgba].every(Number.isFinite));
    assert.ok(rgba.every(v=>v>0));
    if(kind==='aviation')assert.ok(rgba[0]>50*rgba[1] && y>55);
    keys.add([x,y,z].join());
  }
  assert.equal(keys.size,plan.length);
  const view=views.find(c=>c.name===id+'-night-300m');
  const ctx=fixture(...project(0,view.lon,view.lat));
  const service=createBridgeNight(ctx);
  const batches=()=>ctx.scene.children.filter(c=>c.visible && c.geometry?.attributes.aLight);
  try{
    service.update();
    assert.equal(batches().length,0);
    ctx.uniforms.uNight.value=.5;
    service.update();
    assert.equal(batches().length,1);
    const [mesh]=batches(), attrs=mesh.geometry.attributes;
    assert.ok(mesh.geometry.instanceCount>=plan.length && mesh.geometry.instanceCount<=850);
    assert.equal(attrs.aCutoff.count,mesh.geometry.instanceCount);
    assert.ok(attrs.aCutoff.array.every(range=>range>1500 && range<=9000));
    assert.ok(attrs.aLightCentre.array.every(Number.isFinite));
    assert.ok(attrs.aLight.array.every(Number.isFinite));
    assert.match(mesh.material.vertexShader,/smoothstep\(0.65 \* aCutoff/);
    assert.match(mesh.material.fragmentShader,/vRange\) \* vVisibility/);
    assert.equal(mesh.material.uniforms.uNight,ctx.uniforms.uNight);
    assert.equal(mesh.material.depthWrite,false);
    const radiance=Float32Array.from(bridgeRadiance(id,'deck'));
    assert.ok(attrs.aLight.array.some((_,i,a)=>!(i%4) && radiance.every((v,k)=>v===a[i+k])));
    const before=[mesh.position.x,mesh.position.z];
    ctx.origin.e+=256; ctx.origin.n-=128;
    ctx.camera.position.set(-256,0,-128);
    ctx.uniforms.uNight.value=1;
    service.update();
    assert.equal(batches()[0],mesh);
    assert.deepEqual([mesh.position.x,mesh.position.z],[before[0]-256,before[1]-128]);
    ctx.uniforms.uNight.value=0;
    service.update();
    assert.equal(batches().length,0);
  }finally{service.dispose()}
  assert.equal(ctx.scene.children.length,0);
});

test('night and civil dusk cameras preserve the two slant ranges',()=>{
  const cameras=validateCameras(views,{complete:true});
  assert.equal(cameras.length,48);
  for(const id of [...Object.keys(lamps),'ponte-maria-pia','ponte-sao-joao'])
    for(const d of [300,1500])for(const stage of ['night','dusk']){
      const c=cameras.find(p=>p.name===id+'-'+stage+'-'+d+'m');
      const [x,y]=project(0,c.lon,c.lat),[a,b]=project(0,c.target.lon,c.target.lat);
      assert.ok(Math.abs(Math.hypot(a-x,b-y,c.target.h-c.h)-d)<.01 && c.eye==null);
      const sun=solarPosition(c.lat,c.lon,localTimeToUtc(c.date,c.time,'Europe/Lisbon'));
      assert.ok(stage==='night'?sun.elevation<-8:Math.abs(sun.elevation+2.5)<.01);
    }
});

// Compare broadside silhouettes on a 25 cm grid. Both the unmodified
// regional model and the national proxy are measured in local metres.
function silhouette(root) {
  const mask=new Set();
  for(const part of partsFor(root,false))for(const [[a,b],[c,d],[e,f]] of part.triangles){
    const det=(d-f)*(a-e)+(e-c)*(b-f);
    if(Math.abs(det)<1e-8)continue;
    // Sample centres, not the exact top edge of the parapet at y=75.
    for(let i=Math.ceil(4*Math.min(a,c,e)-.5);i<=4*Math.max(a,c,e);i++)
      for(let j=Math.ceil(4*Math.min(b,d,f)-.5);j<=4*Math.max(b,d,f);j++){
        const x=(i+.5)/4-e,y=(j+.5)/4-f;
        const u=((d-f)*x+(e-c)*y)/det;
        const v=((f-b)*x+(a-e)*y)/det;
        if(u>=0 && v>=0 && u+v<=1)mask.add(i*1024+j);
      }
  }
  return mask;
}

for(const id of ['ponte-do-infante','ponte-maria-pia','ponte-sao-joao'])test(id+' keeps a single matching silhouette across tile handoff',t=>{
  const [lat,lon,angle]=BRIDGE_PLACEMENTS[id],[e,n]=project(0,lon,lat);
  const ctx=fixture(e,n),service=createBridgeNight(ctx),tile=new THREE.Group();
  const key='0/0/'+tileOf(0,e,n).join('/');
  const near=createLandmark(id,ctx);
  tile.add(near);
  try {
    ctx.camera.position.x=1500;
    service.update();
    const far=ctx.scene.children.find(c=>c.userData.landmark===id);
    assert.equal(far.rotation.y,-angle*Math.PI/180);
    far.rotation.y=0;
    const a=silhouette(near),b=silhouette(far);
    const common=[...a].filter(v=>b.has(v)).length;
    const overlap=common/(a.size+b.size-common);
    t.diagnostic(id+' overlap '+overlap);
    assert.ok(overlap>.98);
    far.rotation.y=-angle*Math.PI/180;
    for (let cycle=0;cycle<3;cycle++){
      service.add(key,tile);
      for(const visible of [true,false,true]){
        tile.visible=visible;
        service.update();
        assert.equal(Number(far.visible)+Number(near.visible&&tile.visible),1);
      }
      service.remove(key);
      service.update();
      assert.equal(far.visible,true);
      assert.equal(ctx.scene.children.filter(c=>c.userData.landmark===id).length,1);
    }
  } finally {disposeLandmark(near);service.dispose()}
});
