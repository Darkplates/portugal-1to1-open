import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS,createLandmark,disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { profile28 } from '../../client/landmarks/ilhas/facade-profiles-r28.js';
import { layouts as civicLayouts } from '../../client/landmarks/ilhas/w289-layouts.js';
import { createWorld,tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { partsFor } from '../landmarks/elevations.mjs';
import { collect } from './w346-r23-counts.mjs';
import { auditThree as THREE } from './w346-r24-audit.mjs';
import { footholds } from './w346-r24-footings.mjs';
import { outline } from './w346-r25-ground.mjs';
import { scan } from './w346-r25-scan.mjs';
import { ids,survey } from './w346-r28-ground.mjs';
import { evidence,makeView } from './w346-r28-views.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const baseline=read('./w346-r28-baseline.json');
const skip=!existsSync('data/tiles-v10/manifest.json') && 'No local v10 terrain';
const hall=ids.at(-1);

test('Round 28 material changes keep each LOD within the triangle and draw budgets',()=>{
  const first=collect(ids);
  assert.deepEqual(collect(ids),first);
  for(const [id,presets] of Object.entries(first)) for(const [preset,levels] of Object.entries(presets))
    for(const [tier,{triangles,draws}] of levels.entries()) {
      const [oldTriangles,oldDraws]=baseline.budgets[id][preset][tier];
      assert.ok(triangles<=oldTriangles*1.25,id+' '+preset+' '+tier+' triangles');
      assert.ok(draws<=oldDraws,id+' '+preset+' '+tier+' draws');
    }
});

test('Round 28 replaces plain faces and preserves registered peaks with repeatable positions',()=>{
  const rows=new Map(scan().map(row=>[row.id,row]));
  for(const {id,plain} of baseline.ranking) {
    assert.ok(rows.get(id).plain<plain,id+' plain faces');
    const height=LANDMARKS.find(e=>e.id===id).heightM;
    for(const tier of [0,1,2]) {
      const sample=()=>{
        const model=createLandmark(id,{THREE,settings:{quality:'high'}},tier);
        try { return partsFor(model,false).flatMap(part=>part.triangles??[]); }
        finally { disposeLandmark(model); }
      };
      const first=sample();
      assert.deepEqual(sample(),first,id+' position repeatability');
      let peak=-Infinity;
      for(const triangle of first) for(const [x,y,z] of triangle) {
        assert.ok([x,y,z].every(Number.isFinite),id);
        peak=Math.max(peak,y);
      }
      assert.ok(Math.abs(peak-height)<.026,id+' peak '+peak);
    }
  }
});

test('Round 28 surveyed walls stay in contact and the Ribeira passage is retained',{skip},()=>{
  const world=createWorld(tileReader('data/tiles-v10'));
  assert.deepEqual(survey(world),profile28);
  for(const id of ids) for(const tier of [0,1,2]) {
    const rings=id===hall ? civicLayouts[id].rings : [outline(id)];
    const {min,max,count,missing}=footholds(world,id,'high',tier,undefined,rings);
    assert.ok(count>0 && missing===0,id+' missing a wall base');
    if(id===hall) {
      // Previous envelope includes the scissor stair and public street arch.
      assert.ok(Math.abs(min+6.993394)<.004 && Math.abs(max-8.137817)<.004,id);
    } else assert.ok(min>=-2 && max<0,id+' toe contact '+min+' to '+max);
  }
});

test('Round 28 absolute-altitude cameras frame clear V10 approaches at 30 to 80 metres',{skip},()=>{
  const cameras=validateCameras(read('../../tools/qa/cameras/polish-w346-r28.json'),{complete:true});
  assert.deepEqual(cameras.map(camera=>camera.name),ids);
  const tiles=tileReader('data/tiles-v10'), world=createWorld(tiles);
  for(const camera of cameras) {
    const view=makeView(camera.name,tiles,world);
    assert.equal(checkPose(world,camera).before.bad,false,camera.name);
    const report=evidence(view,camera);
    assert.ok(report,camera.name+' framing or distance');
    assert.equal(report.treeHits,0,camera.name+' vegetation');
    assert.equal(report.buildingHits,0,camera.name+' occlusion');
    assert.ok(report.rays>=40,camera.name+' ray coverage');
    assert.ok(Math.max(report.height,report.width)>.20,camera.name+' screen coverage');
    const target=[...project(view.entry.zone,camera.target.lon,camera.target.lat),camera.target.h];
    assert.ok(Math.hypot(...target.map((v,i)=>v-report.centre[i]))<.001,camera.name+' aim');
  }
});
