import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { SURVEY } from '../../client/landmarks/lisboa/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { measure } from './w342-audit.mjs';

const cases=[
  ["castelo-de-sesimbra",14,"sandstone",355,855],
  ["ericeira-igreja-e-arriba",22,"lioz",315,760],
  ["miradouro-de-santa-luzia",15,"white",215,555],
  ["cemiterio-dos-prazeres",17,"lioz",245,620],
  ["castelo-de-palmela",22,"granite",365,950],
  ["castelo-de-sao-jorge",24,"sandstone",410,990],
  ["igreja-e-miradouro-da-graca",34,"lioz",330,810],
  ["elevador-da-boca-do-vento",50,"iron",265,695],
];

function inside(p,[x,z]) {
  if(p.id===-18483203 ? p.points.some(r=>pointInPolygon([r],x,z)) : pointInPolygon(p.points,x,z)) return true;
  return p.points.some(ring=>ring.some(([a,b],i)=>{
    const [u,v]=ring[(i+1)%ring.length],dx=u-a,dz=v-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
    return Math.hypot(x-a-dx*t,z-b-dz*t)<.001;
  }));
}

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

for(const [id,h,key,middle,far] of cases) test(id+' retains its survey across three independent levels',()=>{
  const entry=LANDMARKS.find(l=>l.id===id);
  const original=SURVEY[id]??WAVE4_SURVEY[id];
  const survey=original[3],parts=survey.filter(p=>p.type==='b');
  const areas=survey.filter(p=>p.type==='a');
  const paths=survey.filter(p=>p.type==='l');
  // Model widths follow the legacy measured widths along OSM line features.
  function pathContains(p,[x,z]) {
    const ring=p.points[0],wrap=p.id===139772291;
    const r=p.role==='bridge' ? 1.43 : id==='castelo-de-sao-jorge' ? .85 :
      id==='castelo-de-palmela' ? .71 : id==='castelo-de-sesimbra' ? .625 : .08;
    return ring.some(([a,b],i)=>{
      if(!wrap && i===ring.length-1) return false;
      const [u,v]=ring[(i+1)%ring.length],dx=u-a,dz=v-b;
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
      return Math.hypot(x-a-dx*t,z-b-dz*t)<r+.001;
    });
  }
  function pointFeature([x,z]) {
    // Preserve the established gate and viewpoint spans at the OSM nodes.
    if(id==='cemiterio-dos-prazeres') return Math.abs(x-survey[1].at[0])<=7.47 && Math.abs(z-survey[1].at[1])<=.85;
    if(id==='igreja-e-miradouro-da-graca') {
      const [a,b]=survey[2].at;
      return pathContains({points:[[[a-3.8,b-13],[a-4.8,b],[a-2,b+13]]]},[x,z]);
    }
    return false;
  }
  assert.equal(entry.heightM,h);
  assert.deepEqual([entry.lat,entry.lon,entry.rotationDeg],original.slice(0,3));
  assert.deepEqual(entry.osmIds,parts.map(p=>p.id));
  // Inside nested plans, assign to the most specific containing part.
  const area=p=>Math.abs(p.points[0].reduce((a,[x,z],i,r)=>{
    const [u,v]=r[(i+1)%r.length];
    return a+x*v-z*u;
  },0));
  const owners=parts.toSorted((a,b)=>area(a)-area(b));
  for(const geographicElevation of [false,true]) {
    const ctx={THREE,geographicElevation,settings:{quality:'high'}};
    const root=createLandmark(id,ctx),again=createLandmark(id,ctx);
    try {
      assert.equal(digest(root),digest(again));
      assert.deepEqual(root.levels.map(l=>l.distance),[0,middle,far]);
      const counts=root.levels.map(l=>measure(l.object).triangles);
      assert.ok(counts[0]>counts[1] && counts[1]>counts[2],counts.join('/'));
      assert.ok(measure(root).triangles<=12000,counts.join('/'));
      const peak=h+(geographicElevation ? ({'miradouro-de-santa-luzia':1.85,'elevador-da-boca-do-vento':1.6}[id]??0) : 0);
      for(const [tier,{object}] of root.levels.entries()) {
        const one=createLandmark(id,ctx,tier);
        try { assert.equal(digest(one),digest(object)); }
        finally { disposeLandmark(one); }
        const used=new Set();
        let top=-Infinity,signature=false;
        for(const mesh of partsFor(object,false)) for(const tri of mesh.triangles) {
          const high=Math.max(...tri.map(v=>v[1]));
          top=Math.max(top,high);
          if(mesh.material==='landmark.'+key && Math.abs(high-peak)<.001) signature=true;
          const samples=tri.map(([x,,z])=>[x,z]);
          for(let j=0;j<3;j++) {
            const [x,,z]=tri[j],[u,,v]=tri[(j+1)%3];
            samples.push([(x+u)/2,(z+v)/2]);
          }
          samples.push([0,2].map(k=>tri.reduce((a,v)=>a+v[k]/3,0)));
          const owner=owners.find(p=>samples.every(pt=>inside(p,pt)));
          if(owner) used.add(owner);
          else if(!areas.some(p=>samples.every(pt=>inside(p,pt))) &&
              !paths.some(p=>samples.every(pt=>pathContains(p,pt))) && !samples.every(pointFeature)) assert.fail(tier+' '+mesh.material+' outside '+JSON.stringify(tri));

        }
        assert.equal(used.size,parts.length);
        assert.ok(signature && Math.abs(top-peak)<.001,'peak '+top);
      }
    } finally { disposeLandmark(again); disposeLandmark(root); }
  }
});
