import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { WAVE4_SURVEY } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import { WAVE7_SURVEY } from '../../client/landmarks/lisboa/wave7-survey-data.js';
import { SURVEY } from '../../client/landmarks/lisboa/survey-data.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { measure } from './w342-audit.mjs';

const cases = [
  ['convento-do-carmo','sandstone',18,305],
  ['palacio-fronteira','tile',15,295],
  ['estacao-do-cais-do-sodre','silver',18,325],
  ['museu-nacional-de-arte-antiga','tile',22,335],
  ['aquario-vasco-da-gama','lioz',16,260],
  ['palacio-pimenta','tile',14,255],
];

test('São Domingos uses light plaster and dressed stone at both levels',()=>{
  const root=createLandmark('igreja-de-sao-domingos',{THREE,settings:{quality:'high'}});
  try {
    for (const {object} of root.levels) {
      const keys=new Set(partsFor(object,false).map(p=>p.material));
      assert.ok(keys.has('landmark.white') && keys.has('landmark.lioz'));
      assert.ok(!keys.has('landmark.pink'));
    }
  } finally { disposeLandmark(root); }
});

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
  const source=WAVE7_SURVEY.find(p=>p.id===id);
  const [lat,lon,rotationDeg,plans]=source ?
    [source.lat,source.lon,source.rotationDeg,source.parts] : SURVEY[id] ?? WAVE4_SURVEY[id];
  assert.deepEqual([record.lat,record.lon,record.rotationDeg],[lat,lon,rotationDeg]);
  const {heightM}=record;
  // The museum relation is the union of the four individual buildings.
  const parts=plans.filter(p=>p.role!=='museum' && p.role!=='garden');
  for (const [quality,scale,geographicElevation] of [
    ['medium',.8,true],['high',1,false],['high',1,true],['ultra',1.1,true],
  ]) {
    const footings=[];
    const build=()=>createLandmark(id,{THREE,geographicElevation,settings:{quality},wallAudit:span=>footings.push(span)});
    const first=build(), second=build();
    try {
      assert.equal(digest(first),digest(second));
      assert.deepEqual(first.levels.map(l=>l.distance),[0,distance*scale]);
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
              if (p.role==='station' && high>.321) return false;
              if (p.role==='shed' && high>7.621) return false;
              if (p.role==='gallery' && high>6.901) return false;
              if (p.role==='extension' && high>18.001) return false;
              if (p.role==='chapel' && high>15.951) return false;
              if (p.role==='stair' && high>14.801) return false;
              return samples.every(([x,z])=>contains(p.points,x,z));
            });
            if (!plan) assert.fail(quality+' '+mesh.material+' outside '+JSON.stringify(tri));
            used.add(plan);
          }
        }
        assert.equal(used.size,parts.length);
        assert.ok(signature>=2,'missing '+material+' at '+datum);
        assert.ok(Math.abs(top-heightM)<.025,'top '+top);
        const base=geographicElevation && source ?
          Math.min(...parts[0].vertexGround)-.35 : 0;
        const footing=Math.min(base,...footings.flatMap(({a,b})=>[a[1],b[1]]));
        assert.ok(Math.abs(bottom-footing)<.001,'bottom '+bottom+' against footing '+footing);
      }
    } finally {
      disposeLandmark(first);
      disposeLandmark(second);
    }
  }
});
