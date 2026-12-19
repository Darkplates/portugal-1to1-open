import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { SURVEY } from '../../client/landmarks/lisboa/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import { WAVE7_SURVEY } from '../../client/landmarks/lisboa/wave7-survey-data.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { measure } from './w342-audit.mjs';

const cases=[
  ["boca-do-inferno",15,"sandstone",245,655],
  ["elevador-da-gloria",49,"iron",160,425],
  ["elevador-da-bica",49,"iron",160,430],
  ["elevador-da-lavra",46,"iron",155,420],
  ["obelisco-dos-restauradores",30,"granite",220,540],
  ["miradouro-de-sao-pedro-de-alcantara",9,"bronze",275,675],
  ["monumento-marques-de-pombal",36,"bronze",285,740],
  ["fragata-dom-fernando-ii-e-gloria",44,"wood",295,770],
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
  const site=WAVE7_SURVEY.find(s=>s.id===id);
  const survey=original?.[3]??site.parts;
  const parts=survey.filter(p=>p.type==='b');
  const owners=[...parts,...survey.filter(p=>['garden','arch','lip','ledge'].includes(p.role))];
  const lines=survey.filter(p=>p.type==='l');
  // OSM tracks and the lookout are lines. Use the actual car width,
  // sleeper half-width and outer railing width around those alignments.
  function onLine(p,[x,z],car) {
    const radius=p.role==='lookout' ? .07 : car ? (id==='elevador-da-bica' ? 1.24 : 1.275) : .681;
    const ring=p.points[0];
    return ring.slice(1).some(([u,v],i)=>{
      const [a,b]=ring[i],dx=u-a,dz=v-b;
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
      return Math.hypot(x-a-dx*t,z-b-dz*t)<=radius+.001;
    });
  }
  assert.equal(entry.heightM,h);
  assert.deepEqual([entry.lat,entry.lon,entry.rotationDeg],original?.slice(0,3)??[site.lat,site.lon,site.rotationDeg]);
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
      const rail=id.startsWith('elevador-');
      const terrainPeak={'elevador-da-gloria':17.57,'elevador-da-bica':17.93,'elevador-da-lavra':16.72};
      const peak=rail ? (geographicElevation ? terrainPeak[id]+3.76 : h*.52) : id==='miradouro-de-sao-pedro-de-alcantara' ? (geographicElevation ? 6 : 3.5) : h;
      for(const [tier,{object}] of root.levels.entries()) {
        const one=createLandmark(id,ctx,tier);
        try { assert.equal(digest(one),digest(object)); }
        finally { disposeLandmark(one); }
        const used=new Set();
        const bustTops=[];
        let bottom=Infinity,top=-Infinity,signature=false;
        for(const mesh of partsFor(object,false)) for(const tri of mesh.triangles) {
          const high=Math.max(...tri.map(v=>v[1]));
          bottom=Math.min(bottom,...tri.map(v=>v[1]));
          top=Math.max(top,high);
          if(id==='miradouro-de-sao-pedro-de-alcantara' && mesh.material==='landmark.bronze')
            for(const [i,p] of survey.slice(4).entries())
              if(tri.some(([x,,z])=>Math.hypot(x-p.at[0],z-p.at[1])<.4))
                bustTops[i]=Math.max(bustTops[i]??-Infinity,high);
          if(mesh.material==='landmark.'+key && Math.abs(high-peak)<.001) signature=true;
          const samples=tri.map(([x,,z])=>[x,z]);
          for(let j=0;j<3;j++) {
            const [x,,z]=tri[j],[u,,v]=tri[(j+1)%3];
            samples.push([(x+u)/2,(z+v)/2]);
          }
          samples.push([0,2].map(k=>tri.reduce((a,v)=>a+v[k]/3,0)));
          const owner=owners.find(p=>samples.every(pt=>inside(p,pt)));
          const line=owner ? null : lines.find(p=>samples.every(pt=>onLine(p,pt,rail && p.role==='rail')));
          if(!owner && !line) assert.fail(tier+' '+mesh.material+' outside '+JSON.stringify(tri));
          used.add(owner??line);
        }
        for(const p of [...owners,...lines]) assert.ok(used.has(p),'missing '+p.id);
        if(id==='miradouro-de-sao-pedro-de-alcantara') {
          const beds=[-7.46,-2.87,-2.15,-3.15,-6.81,-4.77];
          beds.forEach((y,i)=>assert.ok(bustTops[i]>(geographicElevation ? y : -5.29)+2.1));
        }
        if(!geographicElevation) assert.ok(Math.abs(top-bottom-h)<.001,'span '+(top-bottom));
        assert.ok(signature && Math.abs(top-peak)<.001,'peak '+top);
      }
    } finally { disposeLandmark(again); disposeLandmark(root); }
  }
});
