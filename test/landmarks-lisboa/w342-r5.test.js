import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { WAVE4_SURVEY } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import { WAVE8_SURVEY } from '../../client/landmarks/lisboa/wave8-survey-data.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { measure } from './w342-audit.mjs';

const cases = [
  ['lx-factory','brick',28,340],
  ['altice-arena','silver',38.4,455],
  ['praca-do-bocage','lioz',25,210],
  ['cordoaria-nacional','tile',16,390],
  ['estacao-fluvial-sul-e-sueste','lioz',12,220],
  ['museu-da-carris-nucleo-ii','brick',7.95,240],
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
  const source=WAVE4_SURVEY[id];
  const survey=source ? {lat:source[0],lon:source[1],rotationDeg:source[2],parts:source[3]} :
    WAVE8_SURVEY.find(l=>l.id===id);
  for (const key of ['lat','lon','rotationDeg']) assert.equal(record[key],survey[key]);
  const {heightM}=record;
  // The mapped void in the paving is the statue's own surveyed plan.
  const parts=survey.parts.filter(p=>!p.type || p.type==='b' || p.role==='square')
    .map(p=>p.role==='square' ? {role:'monument',points:[p.points[1]]} : p);
  for (const geographicElevation of [false,true]) {
    const footings=[];
    const build=()=>createLandmark(id,{THREE,geographicElevation,settings:{quality:'high'},
      wallAudit:span=>footings.push(span)});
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
              if (p.role==='arena' && high>8.801) return false;
              if (p.role==='factory' && high>14.801) return false;
              if (p.role==='annex' && high>19.801) return false;
              return samples.every(([x,z])=>contains(p.points,x,z));
            });
            if (!plan) assert.fail(mesh.material+' outside '+JSON.stringify(tri));
            used.add(plan);
          }
        }
        assert.equal(used.size,parts.length);
        if (!geographicElevation || source) {
          assert.ok(signature>=2,'missing '+material+' at '+datum);
          assert.ok(Math.abs(top-heightM)<.025,'top '+top);
          const lowestFooting=Math.min(-.21,...footings.flatMap(({a,b})=>[a[1],b[1]]));
          assert.ok(bottom>=lowestFooting-.001 && bottom<=.001);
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
