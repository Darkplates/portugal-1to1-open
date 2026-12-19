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
  ['telecabine-lisboa',30,'blueSteel',245,700],
  ['rossio-coluna-e-fontes',27.5,'bronze',245,620],
  ['estatua-de-dom-jose-i',14,'bronze',220,580],
];

function inside(p,[x,z]) {
  if(pointInPolygon(p.points,x,z)) return true;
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
  const survey=original[3];
  const parts=survey.filter(p=>p.type==='b');
  const owners=survey.filter(p=>p.type==='b'||p.type==='a');
  const lines=survey.filter(p=>p.type==='l');
  // The mapped loop has no area. Bound cabin corners by the half-width
  // plus the transverse component of a cabin on a sloping span.
  function onLine(p,[x,z]) {
    const radius=.78;
    const ring=p.points[0];
    return ring.slice(1).some(([u,v],i)=>{
      const [a,b]=ring[i],dx=u-a,dz=v-b;
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
      return Math.hypot(x-a-dx*t,z-b-dz*t)<=radius+.001;
    });
  }
  assert.equal(entry.heightM,h);
  assert.deepEqual([entry.lat,entry.lon,entry.rotationDeg],original.slice(0,3));
  assert.deepEqual(entry.osmIds,parts.map(p=>p.id));
  for(const geographicElevation of [false,true]) {
    const ctx={THREE,geographicElevation,settings:{quality:'high'}};
    const root=createLandmark(id,ctx),again=createLandmark(id,ctx);
    try {
      assert.equal(digest(root),digest(again));
      assert.deepEqual(root.levels.map(l=>l.distance),[0,middle,far]);
      const counts=root.levels.map(l=>measure(l.object).triangles);
      assert.ok(counts[0]>counts[1] && counts[1]>counts[2],counts.join('/'));
      assert.ok(measure(root).triangles<=12000,counts.join('/'));
      const peak=h;
      for(const [tier,{object}] of root.levels.entries()) {
        const one=createLandmark(id,ctx,tier);
        try { assert.equal(digest(one),digest(object)); }
        finally { disposeLandmark(one); }
        const used=new Set();
        let bottom=Infinity,top=-Infinity,signature=false;
        for(const mesh of partsFor(object,false)) for(const tri of mesh.triangles) {
          const high=Math.max(...tri.map(v=>v[1]));
          bottom=Math.min(bottom,...tri.map(v=>v[1]));
          top=Math.max(top,high);
          if(mesh.material==='landmark.'+key && Math.abs(high-peak)<.001) signature=true;
          const samples=tri.map(([x,,z])=>[x,z]);
          for(let j=0;j<3;j++) {
            const [x,,z]=tri[j],[u,,v]=tri[(j+1)%3];
            samples.push([(x+u)/2,(z+v)/2]);
          }
          samples.push([0,2].map(k=>tri.reduce((a,v)=>a+v[k]/3,0)));
          const owner=owners.find(p=>samples.every(pt=>inside(p,pt)));
          const line=owner ? null : lines.find(p=>samples.every(pt=>onLine(p,pt)));
          const support=survey.some(p=>p.role==='pylon' && samples.every(([x,z])=>
            Math.abs(x-p.at[0])<1.51 && Math.abs(z-p.at[1])<3.33));
          if(!owner && !line && !support) assert.fail(tier+' '+mesh.material+' outside '+JSON.stringify(tri));
          used.add(owner??line);
        }
        for(const p of [...owners,...lines]) assert.ok(used.has(p),'missing '+p.id);
        assert.ok(Math.abs(top-bottom-h)<.001,'span '+(top-bottom));
        assert.ok(signature && Math.abs(top-peak)<.001,'peak '+top);
      }
    } finally { disposeLandmark(again); disposeLandmark(root); }
  }
});

// In addition to the R18/R19 containment checks, require usable horizontal
// surfaces at every tread height and both bands at the station threshold.
for(const [id,rise,count,minArea] of [
  ['panteao-nacional',1.65,8,1.8],
  ['basilica-da-estrela',.91,5,2.4],
  ['pacos-do-concelho-lisboa',.74,4,7],
  ['teatro-d-maria-ii',.76,4,5],
  ['estacao-do-rossio',.35,1,3],
]) test(id+' keeps paved approaches inside the surveyed entrance',()=>{
  const root=createLandmark(id,{THREE,settings:{quality:'high'}},0);
  try {
    const area=Array(count).fill(0);
    const key=id==='estacao-do-rossio' ? 'dark' : 'marble';
    for(const mesh of partsFor(root,false)) {
      if(mesh.material!=='landmark.'+key) continue;
      for(const tri of mesh.triangles) {
        const k=Math.round(tri[0][1]*count/rise);
        if(k<1 || k>count || tri.some(v=>Math.abs(v[1]-k*rise/count)>.001)) continue;
        const [[x,,z],[u,,v],[a,,b]]=tri;
        area[k-1]+=Math.abs((u-x)*(b-z)-(a-x)*(v-z))/2;
      }
    }
    assert.ok(area.every(a=>a>minArea),area.join('/'));
  } finally { disposeLandmark(root); }
});
