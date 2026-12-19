import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { project } from '../../shared/geo.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { terrainFrame, footingRange, SURVEYS } from './w342-r25-audit.mjs';
import { beforePolish, polishLimit } from './w342-r26-budget.mjs';
import { cast, forts, meshes, scan } from './w342-r26-scan.mjs';

const hasTiles=existsSync('data/tiles-v10/0');
const world=()=>createWorld(tileReader('data/tiles-v10'));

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

test('the eight landmark treatments are deterministic and meet every detail budget',()=>{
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
  }
});

test('the original fort cameras hit outward facing masonry with clear collision poses',{skip:!hasTiles},()=>{
  const expected=[28.875,18.620];
  for(const [i,result] of forts(world()).entries()) {
    assert.equal(result.pose.bad,false);
    const front=result.rays[0].front;
    assert.equal(front.material,'landmark.sandstone');
    assert.ok(Math.abs(front.t-expected[i])<.002);
    assert.ok(result.rays[0].back.t>front.t);
    assert.equal(result.rays.filter(r=>r.front).length,6);
  }
});

test('the exposed pavilion columns meet the grade without moving their bearings',{skip:!hasTiles},()=>{
  const scene=meshes(world(),'pavilhao-de-portugal');
  try {
    let columns=0,extended=0;
    for(const p of partsFor(scene.model.levels[0].object,false)) {
      if(p.instance===undefined || !['landmark.concrete','landmark.azulejo'].includes(p.material)) continue;
      const low=Math.min(...p.points.map(v=>v[1])),high=Math.max(...p.points.map(v=>v[1]));
      if(low>0 || ![7.9,10.2].some(h=>Math.abs(high-h)<.001)) continue;
      const base=p.points.filter(v=>Math.abs(v[1]-low)<.001);
      assert.ok(base.every(([x,y,z])=>Math.abs(y-scene.frame.ground(x,z))<2));
      columns++;
      if(low< -2)extended++;
    }
    assert.equal(columns,35);
    assert.ok(extended>=12);
  } finally { disposeLandmark(scene.model); }
});

for(const [id,part,lower] of [
  ['torres-das-amoreiras',96502765,-6],
  ['estadio-da-luz',-9143921,-2],
]) test(id+' closes the surveyed ground gap without distorting its upper wall',{skip:!hasTiles},()=>{
  const frame=terrainFrame(world(),LANDMARKS.find(row=>row.id===id)),footings=[];
  const model=createLandmark(id,{THREE,groundZ:frame.base,settings:{quality:'high'},wallAudit:span=>footings.push(span)});
  try {
    const fitted=footings.filter(s=>s.source===part);
    assert.ok(fitted.length);
    assert.ok(fitted.some(s=>Math.min(s.a[1],s.b[1])<lower));
    for(const span of fitted) {
      const {low,high}=footingRange(frame,span);
      assert.ok(high<=2 && low>=-2 || span.burial && high<=2);
    }
  } finally { disposeLandmark(model); }
});

test('the absolute approaches reach front faces and the fort diagnostic avoids its barrack',{skip:!hasTiles},()=>{
  const v10=world();
  const views=JSON.parse(readFileSync('tools/qa/cameras/polish-w342-r26.json','utf8'));
  const fort='forte-de-santo-antonio-da-barra';
  assert.deepEqual(views.map(v=>v.name),[...beforePolish.keys(),fort]);
  for(const camera of views) {
    assert.ok(Number.isFinite(camera.h));
    assert.equal(checkPose(v10,camera).before.bad,false,camera.name);
    const scene=meshes(v10,camera.name);
    try {
      const {front,back}=cast(scene,camera);
      assert.ok(front?.t>=15 && front.t<=40,camera.name);
      assert.ok(!back || back.t>=front.t-.02,camera.name);
      if(camera.name===fort) {
        const {e,n,base}=scene.frame;
        const barrack=SURVEYS.get(fort).find(p=>p.id===475078315);
        const eye=pose=>{
          const [x,z]=project(0,pose.lon,pose.lat);
          return scene.local(x-e,pose.h-base,z-n);
        };
        const previous=JSON.parse(readFileSync('tools/qa/cameras/polish-w342-r25.json','utf8'))
          .find(pose=>pose.name===fort);
        const [x,y,z]=eye(previous), [safeX,,safeZ]=eye(camera);
        assert.ok(pointInPolygon(barrack.points,x,z) && y<5.35);
        assert.ok(!pointInPolygon(barrack.points,safeX,safeZ));
        const blocked=cast(scene,previous);
        assert.ok(blocked.back.t<blocked.front.t);
      }
    } finally { disposeLandmark(scene.model); }
  }
});
