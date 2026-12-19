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
import { choices, framing } from './w342-r28-approaches.mjs';
import { beforePolish, polishLimit } from './w342-r28-budget.mjs';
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

test('Round 28 builds deterministic meshes within the previous draw calls and 125% triangle counts',()=>{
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

test('Round 28 absolute approaches reach the worked faces before any other surface',{
  skip:!existsSync('data/tiles-v10/0'),
},()=>{
  const world=createWorld(tileReader('data/tiles-v10'));
  const views=JSON.parse(readFileSync('tools/qa/cameras/polish-w342-r28.json','utf8'));
  assert.deepEqual(views.map(view=>view.name),[...beforePolish.keys()]);
  for(const camera of views) {
    const id=camera.name;
    assert.ok(Number.isFinite(camera.h),id);
    assert.equal(checkPose(world,camera).before.bad,false,id);
    const scene=meshes(world,id);
    try {
      const {front,back}=cast(scene,camera);
      assert.ok(front?.t>=15 && front.t<=40,id);
      assert.ok(!back || back.t>=front.t-.02,id);
      const [x,y]=project(0,camera.lon,camera.lat);
      const [u,v]=project(0,camera.target.lon,camera.target.lat);
      const distance=Math.hypot(u-x,v-y,camera.target.h-camera.h);
      assert.ok(Math.abs(distance-front.t)<.75,id);
      assert.equal(front.material,'landmark.'+choices[id][3],id);
      const record=LANDMARKS.find(row=>row.id===id);
      const {visible,neighbours}=framing(world,scene,record,camera);
      assert.ok(visible>=7 && neighbours===0,id+' framing');
    } finally { disposeLandmark(scene.model); }
  }
});
