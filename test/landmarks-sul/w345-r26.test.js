import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { project } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { approachDistance, placement } from './approach-distance.mjs';
import { digest, visibility } from './w345-checks.mjs';
import { views } from './w345-r26-cameras.mjs';
import { scan } from './w345-r25-scan.mjs';
import before from './w345-r26-before.json' with { type: 'json' };
import cameras from '../../tools/qa/cameras/polish-w345-r26.json' with { type: 'json' };

for (const baseline of before) {
  const {id} = baseline;
  test(id+' preserves placement and stays within the R26 geometry and draw budgets', () => {
    const row=scan(id);
    assert.ok(Math.abs(row.area-baseline.area)<Math.max(1.2,baseline.area*.003),id+' plan coverage');
    assert.equal(row.budget.length,3);
    for(const [tier,after] of row.budget.entries()){
      const cap=baseline.budget[tier];
      assert.ok(after.triangles<=Math.floor(cap.triangles*1.25),id+' triangles '+tier);
      assert.ok(after.draws<=cap.draws,id+' draws '+tier);
      if(tier) assert.ok(after.triangles<row.budget[tier-1].triangles,id+' tier ordering');
    }
    const ctx={THREE:adapter,settings:{quality:'high'}};
    const a=createLandmark(id,ctx), b=createLandmark(id,ctx);
    try {
      assert.deepEqual(a.levels.map(({object})=>digest(object)),b.levels.map(({object})=>digest(object)));
    } finally { disposeLandmark(a); disposeLandmark(b); }
  });
}

test('All eight R26 cameras have absolute heights, visible surfaces and 15 to 40 m clearance', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const world=createWorld(tileReader('data/tiles-v10'));
  assert.deepEqual(cameras.map(c=>c.name),views.map(([id])=>id+'-r26'));
  for(const [i,camera] of cameras.entries()){
    const [id]=views[i], site=LANDMARKS.find(row=>row.id===id);
    const frame=placement(site,world);
    const [e,n]=project(0,camera.lon,camera.lat);
    const eye=camera.h-world.ground(0,e,n).h;
    assert.ok(eye>=1.649 && eye<=9.001,id+' camera height above ground');
    assert.equal(checkPose(world,camera).before.bad,false,id);
    const model=createLandmark(id,{THREE:adapter,settings:{quality:'high'}},0);
    try {
      const parts=partsFor(model,false);
      const distance=approachDistance(parts,...frame.local(e,n));
      assert.ok(distance>=15 && distance<=40,id+' camera clearance '+distance);
      const view=[[id,0,0,camera.target.h-frame.base,0,0,0,'-r26']];
      const finish = new Set(parts.filter(part => /\.(lioz|dark)$/.test(part.material)));
      const [pixels]=visibility(id,parts,finish,0,view,[camera],'');
      assert.ok(pixels>=80,id+' visible facade pixels '+pixels);
    } finally { disposeLandmark(model); }
  }
});
