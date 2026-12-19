import test from 'node:test';
import assert from 'node:assert/strict';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, countTriangles, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';
import { plans } from '../../client/landmarks/sul/w263-plans.js';
import { layouts as forts } from '../../client/landmarks/sul/w234-plans.js';
import { Masonry } from '../../client/landmarks/sul/w240-masonry.js';
import { coveHouse, siteDetail } from '../../client/landmarks/sul/w345-r21.js';
import { digest, inside, visibility } from './w345-checks.mjs';
import { views } from './w345-r21-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r21.json' with {type:'json'};

const tops=[15.9,34.156,14,13.05,4.83,11.12,4.78];
const heights=[28,36,14,13.2,5,11.6,12];
const accents=['.glass','.dark','.granite','.dark','.dark','.lioz','.lioz'];

function supports(i,p){
  const area=({rings:[ring]})=>v=>inside(v,ring,true);
  if(i===0)return [area(p.lift)];
  if(i===1)return Object.entries(p).filter(([k])=>k!=='beach').map(([,part])=>area(part));
  if(i===2){
    const [[x,z]]=p.rose.rings[0];
    return [v=>Math.hypot(v[0]-x,v[2]-z)<=21.5];
  }
  return [area(p.square??p.court)];
}

for(const [i,[id]] of views.entries())test(id+' R21 survey support and three deterministic tiers',t=>{
  const site=LANDMARKS.find(r=>r.id===id);
  assert.equal(site.heightM,heights[i]);
  const {parts:p}=SURVEY[id]??WAVE4_SURVEY[id]??plans[id]??forts[id],regions=supports(i,p);
  for(const quality of ['high','medium','low','ultra']){
    const ctx={THREE:adapter,settings:{quality}};
    const model=createLandmark(id,ctx),copy=createLandmark(id,ctx);
    try{
      const counts=model.levels.map(l=>countTriangles(l.object));
      assert.equal(counts.length,3);
      assert.ok(counts[0]>counts[1]&&counts[1]>counts[2]&&countTriangles(model)<=60000,counts.join('/'));
      if(quality==='high')t.diagnostic(counts.join('/'));
      for(const [tier,{object}] of model.levels.entries()){
        assert.equal(digest(object),digest(copy.levels[tier].object));
        const geometry=partsFor(object,false);
        const top=geometry.reduce((y,part)=>part.points.reduce((h,v)=>Math.max(h,v[1]),y),-Infinity);
        assert.ok(Math.abs(top-tops[i])<.001,String(top));
        const added=new Set(geometry.filter(p=>p.name===siteDetail)),bad=new Set();
        for(const part of added){
          for(const tri of part.triangles){
            const samples=[...tri];
            if(quality==='high'){
              samples.push(tri[0].map((_,k)=>tri.reduce((sum,p)=>sum+p[k],0)/3));
              tri.forEach((v,j)=>{
                const b=tri[(j+1)%3],n=Math.ceil(Math.hypot(v[0]-b[0],v[2]-b[2])/.25);
                for(let k=1;k<n;k++)samples.push(v.map((x,m)=>x+(b[m]-x)*k/n));
              });
            }
            if(!regions.some(has=>samples.every(has))){
              const v=samples.find(p=>!regions.some(has=>has(p)))??tri[0];
              bad.add(part.material+' '+v.map(x=>x.toFixed(3)).join(','));
            }
          }
        }
        assert.equal(added.size>0,i<3||tier<2);
        assert.equal(bad.size,0,[...bad].slice(0,4).join(' '));
        if(tier<2&&quality==='high'){
          const [pixels,accent]=visibility(id,geometry,added,i,views,cameras,accents[i],tier?200:0);
          t.diagnostic([tier,pixels,accent].join(' '));
          assert.ok(pixels>=18&&accent>0);
        }
      }
    }finally{disposeLandmark(model);disposeLandmark(copy);}
  }
});

// Adjacent houses share edges. Check each contributor before material
// batching so even a part entirely inside the next house is rejected.
test('Carvoeiro keeps each roof, chimney, reveal and balcony on its own host',()=>{
  const parts=WAVE4_SURVEY[views[1][0]].parts;
  const houses=Object.entries(parts).filter(([k])=>k!=='beach');
  assert.equal(houses.length,17);
  for(const [index,[name,part]] of houses.entries())for(const tier of [0,1,2]){
    const mesh=new Masonry();
    coveHouse(mesh,index,name,part,parts.beach.center,tier);
    if(tier<2)assert.ok(mesh.batches.has('dark'),name);
    for(const {positions:p} of mesh.batches.values()){
      for(let j=0;j<p.length;j+=3){
        const v=p.slice(j,j+3);
        assert.ok(inside(v,part.rings[0],true),name+' '+v);
      }
    }
  }
});
