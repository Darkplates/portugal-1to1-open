import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import test from 'node:test';
import { insideRing } from '../../client/landmarks/ilhas/mesh.js';
import { LANDMARKS,createLandmark,disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { facadeProfiles } from '../../client/landmarks/ilhas/facade-profiles.js';
import { createWorld,tileReader } from '../../tools/qa/pose/world.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { partsFor } from '../landmarks/elevations.mjs';
import { approachEvidence } from './w346-r23-approaches.mjs';
import { collect } from './w346-r23-counts.mjs';
import { auditThree as THREE } from './w346-r24-audit.mjs';
import { footholds } from './w346-r24-footings.mjs';
import { ids,outline,profiles } from './w346-r25-ground.mjs';
import { layouts,scan } from './w346-r25-scan.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const skip=!existsSync('data/tiles-v10') && 'No local v10 terrain';

function boundaryDistance(ring,x,z) {
  let distance=Infinity;
  for(let i=0;i<ring.length;i++) {
    const [a,b]=ring[i], [c,d]=ring[(i+1)%ring.length], u=c-a, v=d-b;
    const t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/(u*u+v*v)));
    distance=Math.min(distance,Math.hypot(x-a-u*t,z-b-v*t));
  }
  return distance;
}

test('Island architecture scan produces the same ranked measurements on replay',()=>{
  const first=scan();
  assert.deepEqual(scan(),first);
  assert.equal(first.length,LANDMARKS.filter(e=>e.mode==='replace').length);
  for(const id of ids) {
    const row=first.find(row=>row.id===id);
    assert.ok(row.plain<row.triangles,id+' has visible finish maps');
  }
});

test('The eight facades are deterministic and stay within their former draw and triangle budgets',()=>{
  const baseline=read('./w346-r25-baseline.json');
  const first=collect(ids);
  assert.deepEqual(first,collect(ids));
  for(const [id,presets] of Object.entries(first)) for(const [quality,levels] of Object.entries(presets))
    for (const [tier,{triangles,draws}] of levels.entries()) {
      const [oldTriangles,oldDraws]=baseline[id][quality][tier];
      assert.ok(triangles<=oldTriangles*1.25,id+' '+quality+' '+tier+' triangles');
      assert.ok(draws<=oldDraws,id+' '+quality+' '+tier+' draws');
    }
});

test('The surveyed plans and top heights contain all three updated geometry levels',()=>{
  for(const id of ids) for(const tier of [0,1,2]) {
    const layout=layouts[id], part=layout.parts.main ?? layout.parts[0];
    const [ring,...holes]=part.rings;
    const {heightM}=LANDMARKS.find(e=>e.id===id);
    const model=createLandmark(id,{THREE,settings:{quality:'high'}},tier);
    try {
      let peak=-Infinity;
      for(const {triangles} of partsFor(model,false)) for(const triangle of triangles) {
        for(const [x,y,z] of triangle) {
          assert.ok([x,y,z].every(Number.isFinite),id);
          peak=Math.max(peak,y);
          const tolerance=.019;
          assert.ok(insideRing(x,z,ring) || boundaryDistance(ring,x,z)<tolerance,id+' plan');
          assert.ok(!holes.some(h=>insideRing(x,z,h) && boundaryDistance(h,x,z)>=tolerance),id+' court');
        }
      }
      assert.ok(Math.abs(peak-heightM)<.025,id+' height '+peak);
    } finally { disposeLandmark(model); }
  }
});

test('All eight measured exterior wall bases meet the same v10 contact band in each LOD',{skip},t=>{
  const world=createWorld(tileReader('data/tiles-v10'));
  assert.deepEqual(profiles(world),facadeProfiles);
  for(const id of ids) for(const tier of [0,1,2]) {
    const {min,max,count,missing}=footholds(world,id,'high',tier,undefined,[outline(id)]);
    assert.ok(count>0 && missing===0,id+' missing edge');
    assert.ok(min>=-2 && max<0,id+' range '+min+' to '+max);
    if(!tier) t.diagnostic(id+' depth '+min.toFixed(3)+' to '+max.toFixed(3)+' m');
  }
});

test('All new approach cameras face their model from 15 to 40 m',{skip},()=>{
  const cameras=validateCameras(read('../../tools/qa/cameras/polish-w346-r25.json'),{complete:true});
  assert.deepEqual(cameras.map(camera=>camera.name),ids);
  for(const camera of cameras) {
    const evidence=approachEvidence(camera,undefined,true);
    assert.ok(evidence.wall && evidence.clean && evidence.targetClear,camera.name);
    assert.ok(evidence.distance>=15 && evidence.distance<=40 && Math.abs(evidence.height-1.65)<.002,camera.name);
  }
});
