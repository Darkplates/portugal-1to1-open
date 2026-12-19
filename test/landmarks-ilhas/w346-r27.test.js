import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS,createLandmark,disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { profile27 } from '../../client/landmarks/ilhas/facade-profiles-r27.js';
import { createWorld,tileReader } from '../../tools/qa/pose/world.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { partsFor } from '../landmarks/elevations.mjs';
import { approachEvidence } from './w346-r23-approaches.mjs';
import { collect } from './w346-r23-counts.mjs';
import { auditThree as THREE } from './w346-r24-audit.mjs';
import { footholds } from './w346-r24-footings.mjs';
import { outline } from './w346-r25-ground.mjs';
import { scan } from './w346-r25-scan.mjs';
import { finishes,isFacade } from './w346-r27-approaches.mjs';
import { ids,survey } from './w346-r27-ground.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const baseline=read('./w346-r27-baseline.json');
const skip=!existsSync('data/tiles-v10') && 'No local v10 terrain';

test('The eight revised models retain all tier budgets and deterministic buffers',()=>{
  const first=collect(ids);
  assert.deepEqual(collect(ids),first);
  for(const [id,presets] of Object.entries(first)) for(const [quality,levels] of Object.entries(presets))
    for (const [tier,{triangles,draws}] of levels.entries()) {
      const [oldTriangles,oldDraws]=baseline.budgets[id][quality][tier];
      assert.ok(triangles<=oldTriangles*1.25,id+' '+quality+' '+tier+' triangles');
      assert.ok(draws<=oldDraws,id+' '+quality+' '+tier+' draws');
    }
});

test('The revised models have finite surfaces, registered peaks and fewer headless plain faces',()=>{
  const rows=new Map(scan().map(row=>[row.id,row]));
  for(const {id,plain} of baseline.ranking) {
    assert.ok(rows.get(id).plain<plain,id+' plain faces');
    const height=LANDMARKS.find(e=>e.id===id).heightM;
    for(const tier of [0,1,2]) {
      const model=createLandmark(id,{THREE,settings:{quality:'high'}},tier);
      try {
        let peak=-Infinity;
        for(const {triangles} of partsFor(model,false)) for(const triangle of triangles)
          for(const [x,y,z] of triangle) {
            assert.ok([x,y,z].every(Number.isFinite),id);
            peak=Math.max(peak,y);
          }
        assert.ok(Math.abs(peak-height)<.026,id+' peak '+peak);
      } finally { disposeLandmark(model); }
    }
  }
});

test('The surveyed walls stay in contact and the market retains its existing open throat',{skip},t=>{
  const world=createWorld(tileReader('data/tiles-v10'));
  assert.deepEqual(survey(world),profile27);
  for(const id of ids) for(const tier of [0,1,2]) {
    const {min,max,count,missing}=footholds(world,id,'high',tier,undefined,[outline(id)]);
    assert.ok(count>0 && missing===0,id+' missing a wall base');
    if(id===ids[0]) {
      // Prior market exterior envelope, including the deliberate throat
      // and the foundation below street level along the high side.
      assert.ok(Math.abs(min+6.580196)<.004 && Math.abs(max-5.661492)<.004,id);
    } else assert.ok(min>=-2 && max<0,id+' toe contact '+min+' to '+max);
    if(!tier) t.diagnostic(id+' depth '+min.toFixed(3)+' to '+max.toFixed(3)+' m');
  }
});

test('The eight absolute-height approaches hit only the selected facades at their target',{skip},()=>{
  const cameras=validateCameras(read('../../tools/qa/cameras/polish-w346-r27.json'),{complete:true});
  assert.deepEqual(cameras.map(camera=>camera.name),ids);
  for(const camera of cameras) {
    const {zone}=LANDMARKS.find(e=>e.id===camera.name);
    assert.ok(isFacade(camera.name)(...project(zone,camera.target.lon,camera.target.lat)),camera.name);
    const evidence=approachEvidence(camera,undefined,finishes,THREE);
    assert.ok(evidence.wall && evidence.clean && evidence.targetClear,camera.name);
    assert.ok(evidence.distance>=15 && evidence.distance<=40 && Math.abs(evidence.height-1.65)<.002,camera.name);
  }
});
