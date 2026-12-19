import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { profile26 } from '../../client/landmarks/ilhas/facade-profiles-r26.js';
import { createWorld,tileReader } from '../../tools/qa/pose/world.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { approachEvidence } from './w346-r23-approaches.mjs';
import { collect } from './w346-r23-counts.mjs';
import { footholds } from './w346-r24-footings.mjs';
import { outline } from './w346-r25-ground.mjs';
import { scan } from './w346-r25-scan.mjs';
import { finishes,isFacade } from './w346-r26-approaches.mjs';
import { ids,mudas,survey } from './w346-r26-ground.mjs';
import { terraceContact } from './w346-r26-terraces.mjs';
import { ids as round27 } from './w346-r27-ground.mjs';
import { ids as round28 } from './w346-r28-ground.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const baseline=read('./w346-r26-baseline.json');
const skip=!existsSync('data/tiles-v10') && 'No local v10 terrain';

test('The screening improvements are deterministic and other scores match outside later selections',()=>{
  const first=scan();
  assert.deepEqual(scan(),first);
  const measurements=new Map(first.map(({id,triangles,plain,score})=>[id,[triangles,plain,+score.toFixed(5)]]));
  assert.equal(first.length,baseline.ranking.length);
  for(const [id,t,p,s] of baseline.ranking) {
    const updated=measurements.get(id);
    if(ids.includes(id)) assert.ok(updated[1]<p,id+' plain faces');
    // Later rounds supersede their own entries only.
    else if(!round27.includes(id) && !round28.includes(id)) assert.deepEqual(updated,[t,p,s],id);
  }
});

test('Each quality preset stays within the former draws and 125% of each LOD triangle count',()=>{
  const first=collect(ids);
  assert.deepEqual(collect(ids),first);
  for(const [id,byQuality] of Object.entries(first)) for(const [preset,levels] of Object.entries(byQuality))
    for (const [tier,{triangles,draws}] of levels.entries()) {
      const [oldTriangles,oldDraws]=baseline.budgets[id][preset][tier];
      assert.ok(triangles<=oldTriangles*1.25,id+' '+preset+' tier '+tier);
      assert.ok(draws<=oldDraws,id+' '+preset+' draws '+tier);
    }
});

test('Surveyed exterior wall toes meet the terrain in all three LODs',{skip},t=>{
  const world=createWorld(tileReader('data/tiles-v10'));
  assert.deepEqual(survey(world),profile26);
  for(const id of ids) for(const tier of [0,1,2]) {
    const {min,max,count,missing}=id===mudas ?
      terraceContact(world,tier) : footholds(world,id,'high',tier,undefined,[outline(id)]);
    assert.ok(count>0 && missing===0,id+' missing a wall base');
    assert.ok(min>=-2 && max<0,id+' toe contact '+min+' to '+max);
    if (!tier) t.diagnostic(id+' depth '+min.toFixed(3)+' to '+max.toFixed(3)+' m');
  }
});

test('The eight approaches hit the upgraded facades from between 15 and 40 m',{skip},()=>{
  const cameras=validateCameras(read('../../tools/qa/cameras/polish-w346-r26.json'),{complete:true});
  assert.deepEqual(cameras.map(camera=>camera.name),ids);
  for(const camera of cameras) {
    const entry=LANDMARKS.find(e=>e.id===camera.name);
    const target=project(entry.zone,camera.target.lon,camera.target.lat);
    assert.ok(isFacade(camera.name)(...target),camera.name+' facade');
    const evidence=approachEvidence(camera,undefined,finishes);
    assert.ok(evidence.wall && evidence.clean && evidence.targetClear,camera.name);
    assert.ok(evidence.distance>=15 && evidence.distance<=40 && Math.abs(evidence.height-1.65)<.002,camera.name);
  }
});
