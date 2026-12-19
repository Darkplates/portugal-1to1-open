import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { project } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as THREE } from '../landmarks/elevations.mjs';
import { cast, meshes, scan } from './w342-r26-scan.mjs';
import { aboveGrade, projectedBox, treeScreen, framing, silhouetteClearance } from './w342-r29-approaches.mjs';
import { beforePolish, polishLimit } from './w342-r29-budget.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';

function digest(root) {
  const hash=createHash('sha256');
  root.traverse(o=>{
    if(!o.isMesh) return;
    hash.update(o.material.name).update(o.geometry.attributes.position.array);
    if(o.instanceMatrix) hash.update(o.instanceMatrix.array);
    if(o.geometry.index?.array) hash.update(o.geometry.index.array);
  });
  return hash.digest('hex');
}

test('Round 29 builds deterministic meshes within the previous draw calls and 125% triangle counts',()=>{
  const rows=new Map(scan().map(row=>[row.id,row]));
  for(const [id,before] of beforePolish) {
    const row=rows.get(id);
    assert.equal(row.levels.length,before.length);
    for(const [tier,level] of row.levels.entries()) {
      const [triangles,draws]=polishLimit(id,tier);
      assert.ok(level.triangles<=triangles,id+' triangle count at level '+tier);
      assert.ok(level.draws<=draws,id+' draw count at level '+tier);
    }
    const options={THREE,geographicElevation:true,settings:{quality:'high'}};
    const first=createLandmark(id,options), second=createLandmark(id,options);
    try { assert.equal(digest(first),digest(second),id); }
    finally { disposeLandmark(first); disposeLandmark(second); }
    const record=LANDMARKS.find(l=>l.id===id);
    for(const osmId of record.osmIds) assert.ok(SURVEYS.get(id).some(p=>p.id===osmId),id);
  }
});

test('Round 29 absolute approaches reach the worked faces before any other surface',{
  skip:!existsSync('data/tiles-v10/0'),
},()=>{
  const read=tileReader('data/tiles-v10');
  const world=createWorld(read), treeBlocked=treeScreen(read);
  const views=JSON.parse(readFileSync('tools/qa/cameras/polish-w342-r29.json','utf8'));
  assert.deepEqual(views.map(view=>view.name),[...beforePolish.keys()]);
  for(const camera of views) {
    const id=camera.name;
    assert.ok(Number.isFinite(camera.h),id);
    assert.equal(checkPose(world,camera).before.bad,false,id);
    const scene=meshes(world,id);
    try {
      const {front,back}=cast(scene,camera);
      assert.ok(front?.t>=30 && front.t<=80,id);
      assert.ok(!back || back.t>=front.t-.02,id);
      const [x,y]=project(0,camera.lon,camera.lat);
      const [u,v]=project(0,camera.target.lon,camera.target.lat);
      const distance=Math.hypot(u-x,v-y,camera.target.h-camera.h);
      assert.ok(Math.abs(distance-front.t)<.18,id);
      const box=projectedBox(aboveGrade(scene,world),[x,camera.h,y],camera.yaw,camera.pitch);
      assert.ok(box.every(value=>Math.abs(value)<=1.005),id+' clipped');
      const record=LANDMARKS.find(row=>row.id===id);
      const {visible,neighbours,trees}=framing(world,treeBlocked,scene,record,camera);
      assert.ok(visible>=7 && neighbours===0 && trees===0,id+' framing');
      const wide=silhouetteClearance(world,treeBlocked,scene,record,camera,box);
      assert.ok(wide.hits>=15 && wide.trees===0 && wide.neighbours===0,id+' silhouette clearance');
    } finally { disposeLandmark(scene.model); }
  }
});
