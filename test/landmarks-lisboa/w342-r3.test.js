import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { SURVEY } from '../../client/landmarks/lisboa/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { measure } from './w342-audit.mjs';

const cases = [
  ['fortaleza-de-sao-filipe','granite',14.85,325],
  ['gare-do-oriente','glass',27.935,420],
  ['forte-de-sao-bruno','tile',8,210],
  ['torres-das-amoreiras','blue',75,430],
  ['pavilhao-de-portugal','white',10.4,315],
  ['tecnico-pavilhao-central','dark',12.92,265],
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

for (const [id,material,datum,distance] of cases) test(id+' fits its own faces at both distances',()=>{
  const record=LANDMARKS.find(l=>l.id===id);
  const [lat,lon,rotation,parts]=(SURVEY[id]??WAVE4_SURVEY[id]);
  assert.deepEqual([record.lat,record.lon,record.rotationDeg],[lat,lon,rotation]);
  const build=()=>createLandmark(id,{THREE,settings:{quality:'high'}});
  const first=build(), second=build();
  try {
    assert.equal(digest(first),digest(second));
    assert.deepEqual(first.levels.map(l=>l.distance),[0,distance]);
    const [near,far]=first.levels.map(l=>l.object);
    assert.ok(measure(far).triangles < measure(near).triangles);
    assert.ok(measure(first).triangles<=60000);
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
          const plan=parts.find(p=>{
            if (id==='fortaleza-de-sao-filipe' && high>3.61 && p.role==='site') return false;
            if (id==='fortaleza-de-sao-filipe' && high>10.92 && p.role!=='house') return false;
            if (id==='torres-das-amoreiras' && high>10.21 && p.role!=='tower') return false;
            return samples.every(([x,z])=>contains(p.points,x,z));
          });
          if (!plan) assert.fail(mesh.material+' outside '+JSON.stringify(tri));
          used.add(plan);
        }
      }
      assert.ok(signature>=2,'missing '+material+' at '+datum);
      assert.ok(Math.abs(top-record.heightM)<.025,'top '+top);
      assert.ok(Math.abs(bottom)<.001);
      assert.equal(used.size,parts.length);
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});
