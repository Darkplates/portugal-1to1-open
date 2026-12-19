import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { project } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { adapter, bounds3, partsFor } from '../landmarks/elevations.mjs';
import { approachDistance, placement } from './approach-distance.mjs';
import { digest } from './w345-checks.mjs';
import { clearStreet, views } from './w345-r28-cameras.mjs';
import { framing, treeWorld } from './w345-r28-framing.mjs';
import { scan } from './w345-r25-scan.mjs';
import before from './w345-r28-before.json' with { type: 'json' };
import cameras from '../../tools/qa/cameras/polish-w345-r28.json' with { type: 'json' };

for (const baseline of before) {
  const {id} = baseline;
  test(id+' preserves placement and stays within the R28 geometry and draw budgets', () => {
    const row=scan(id);
    assert.ok(Math.abs(row.area-baseline.area)<Math.max(1.2,baseline.area*.003),id+' plan coverage');
    assert.equal(row.budget.length,3);
    for(const [tier,after] of row.budget.entries()){
      const cap=baseline.budget[tier];
      assert.ok(after.triangles<=Math.floor(cap.triangles*1.25),id+' triangles '+tier);
      assert.ok(after.draws<=cap.draws,id+' draws '+tier);
      if(tier) assert.ok(after.triangles<row.budget[tier-1].triangles,id+' tier ordering');
    }
    const landmark=LANDMARKS.find(row=>row.id===id);
    const ctx={THREE:adapter,settings:{quality:'high'}};
    const a=createLandmark(id,ctx), b=createLandmark(id,ctx);
    try {
      for (const {object} of a.levels) assert.ok(Math.abs(bounds3(partsFor(object,false)).top-landmark.heightM)<.001);
      assert.deepEqual(a.levels.map(({object})=>digest(object)),b.levels.map(({object})=>digest(object)));
    } finally { disposeLandmark(a); disposeLandmark(b); }
  });
}

test('All eight R28 cameras have absolute heights and clear views of the revised facades', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader=tileReader('data/tiles-v10'), world=createWorld(reader), trees=treeWorld(reader);
  assert.deepEqual(cameras.map(c=>c.name),views.map(([id])=>id+'-r28'));
  for(const [i,camera] of cameras.entries()){
    const [id]=views[i], site=LANDMARKS.find(row=>row.id===id);
    const frame=placement(site,world);
    const [e,n]=project(0,camera.lon,camera.lat);
    const eye=camera.h-world.ground(0,e,n).h;
    assert.ok(eye>=1.649 && eye<=28.001,id+' camera height above ground');
    assert.equal(checkPose(world,camera).before.bad,false,id);
    const model=createLandmark(id,{THREE:adapter,settings:{quality:'high'}},0);
    try {
      const parts=partsFor(model,false);
      const distance=approachDistance(parts,...frame.local(e,n));
      assert.ok(distance>=30 && distance<=80,id+' clearance '+distance);
      assert.ok(clearStreet(world,camera,frame,views[i]),id+' side rays');
      const shot=framing(camera,parts,frame,trees);
      assert.ok(shot.fits && !shot.treeOccluded,id+' framing '+JSON.stringify(shot));
      console.log(id+' '+distance.toFixed(2)+' m, absolute altitude '+camera.h.toFixed(2)+' m, '+Math.round(shot.width*100)+'% x '+Math.round(shot.height*100)+'% of frame');
    } finally { disposeLandmark(model); }
  }
});
