import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { WAVE7_SURVEY } from '../../client/landmarks/lisboa/wave7-survey-data.js';
import { WAVE8_SURVEY } from '../../client/landmarks/lisboa/wave8-survey-data.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { measure } from './w342-audit.mjs';

const cases = [
  ['estufa-fria-de-lisboa','wood',9,310],
  ['biblioteca-nacional-de-portugal','lioz',27,350],
  ['forte-de-santo-antonio-da-barra','tile',12,300],
  ['gare-maritima-de-alcantara','glass',16.54,285],
  ['museu-nacional-de-etnologia','silver',13.49,245],
  ['museu-do-neo-realismo','oxidized',3.94,170],
];

function contains(rings,x,z) {
  if (pointInPolygon(rings,x,z)) return true;
  return rings.some(ring=>ring.some(([a,b],i)=>{
    const [u,v]=ring[(i+1)%ring.length], dx=u-a, dz=v-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz || 1)));
    return Math.hypot(x-a-dx*t,z-b-dz*t)<.001;
  }));
}

function digest(root) {
  const hash=createHash('sha256');
  root.traverse(o=>{
    if (!o.isMesh) return;
    hash.update(o.material.name).update(o.geometry.attributes.position.array);
    if (o.instanceMatrix) hash.update(o.instanceMatrix.array);
    if (o.geometry.index?.array) hash.update(o.geometry.index.array);
  });
  return hash.digest('hex');
}

for (const [id,material,datum,distance] of cases) test(id+' respects the survey in preview and on terrain',()=>{
  const record=LANDMARKS.find(l=>l.id===id);
  const survey=[...WAVE7_SURVEY,...WAVE8_SURVEY].find(l=>l.id===id);
  const {parts,heightM}=survey;
  for (const key of ['lat','lon','heightM','rotationDeg']) assert.equal(record[key],survey[key]);
  for (const geographicElevation of [false,true]) {
    const build=()=>createLandmark(id,{THREE,geographicElevation,settings:{quality:'high'}});
    const first=build(), second=build();
    try {
      assert.equal(digest(first),digest(second));
      assert.deepEqual(first.levels.map(l=>l.distance),[0,distance]);
      const [near,far]=first.levels.map(l=>l.object);
      assert.ok(measure(far).triangles<measure(near).triangles);
      assert.ok(measure(first).triangles<=32000);
      for (const root of [near,far]) {
        let top=-Infinity, bottom=Infinity, signature=0;
        const used=new Set();
        for (const mesh of partsFor(root,false)) {
          assert.ok(mesh.triangles?.length);
          for (const tri of mesh.triangles) {
            const high=Math.max(...tri.map(v=>v[1]));
            top=Math.max(top,high);
            bottom=Math.min(bottom,...tri.map(v=>v[1]));
            if (mesh.material==='landmark.'+material && tri.some(v=>Math.abs(v[1]-datum)<.001)) signature++;
            const samples=tri.map(([x,,z],i)=>{
              const [u,,v]=tri[(i+1)%3];
              return [(x+u)/2,(z+v)/2];
            });
            samples.push(...tri.map(([x,,z])=>[x,z]));
            samples.push([0,2].map(k=>tri.reduce((sum,v)=>sum+v[k]/3,0)));
            // Check the surveyed sub-building before the wider parent plan.
            const plan=parts.findLast(p=>{
              if (p.role==='enceinte' && (high>9.02 || mesh.material==='landmark.tile')) return false;
              if (p.role==='annex' && high>8.51) return false;
              return samples.every(([x,z])=>contains(p.points,x,z));
            });
            if (!plan) assert.fail(mesh.material+' outside '+JSON.stringify(tri));
            used.add(plan);
          }
        }
        assert.equal(used.size,parts.length);
        if (!geographicElevation) {
          assert.ok(signature>=2,'missing '+material+' at '+datum);
          assert.ok(Math.abs(top-heightM)<.025,'top '+top);
          assert.ok(bottom>=-.21 && bottom<=.001);
        } else {
          const ground=parts.flatMap(p=>p.vertexGround);
          assert.ok(bottom>=Math.min(...ground)-.5);
          assert.ok(top<=heightM+Math.max(0,...ground)+.35);
        }
      }
    } finally {
      disposeLandmark(first);
      disposeLandmark(second);
    }
  }
});
