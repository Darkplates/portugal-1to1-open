import test from 'node:test';
import assert from 'node:assert/strict';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, countTriangles, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';
import { plans } from '../../client/landmarks/sul/w263-plans.js';
import { vilaFormosaDeck } from '../../client/landmarks/sul/w287-bridge.js';
import { digest, inside, visibility } from './w345-checks.mjs';
import { views } from './w345-r19-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r19.json' with { type: 'json' };

// Local mesh crowns and registered heights before this pass. The Roman
// bridge's permanent roadway and parapets live outside its three arch LODs.
const tops=[8.96,2.43,100,139.86,16,3.47,4.83,5.2];
const heights=[9,6.3,100,9.2,24,3.8,5,5.2];
const accents=['.granite','.dark','.cable','.granite','.white','.bronze','.granite','.bronze'];

function supports(i,p){
  const area=({rings:[ring]})=>v=>inside(v,ring,true);
  // Point landmarks use the pre-existing plinth or mast foundation.
  const pad=({center:[a,b]},w,d)=> ([x,,z])=>Math.abs(x-a)<=w/2+.00003&&Math.abs(z-b)<=d/2+.00003;
  switch(i){
    case 0:return [area(p.shelter)];
    case 1:return [area(p.pier),area(p.outerPier),area(p.basin),pad(p.bust,1.83,1.83)];
    case 2:return [area(p.deck)];
    case 3:return [([x,,z])=>Math.abs(x)<=vilaFormosaDeck.length/2+.00003&&Math.abs(z)<=vilaFormosaDeck.width/2+.00003];
    case 4:return Object.entries(p).filter(([key])=>key!=='peak').map(([key,{center:[a,b]}])=>{
      const r=key==='marker' ? 1.25 : key==='benchmark' ? .33 : 2;
      return ([x,,z])=>Math.hypot(x-a,z-b)<=r+.00003;
    });
    case 5:return [pad(p.statue,2.45,1.96)];
    case 6:return [area(p.square)];
    case 7:return [area(p.main)];
  }
}

for(const [i,[id]] of views.entries())test(id+' R19 keeps surveyed supports, heights and repeatable LODs',t=>{
  const site=LANDMARKS.find(r=>r.id===id);
  assert.equal(site.heightM,heights[i]);
  const regions=supports(i,(SURVEY[id]??WAVE4_SURVEY[id]??plans[id])?.parts);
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
        const top=Math.max(...geometry.flatMap(p=>p.points.map(v=>v[1])));
        assert.ok(Math.abs(top-tops[i])<.001,String(top));
        // All presets must respect their own survey. Sample the full
        // triangle edges on High to detect crossings of concave outlines.
        if(quality!=='high'){
          for(const part of geometry)for(const tri of part.triangles)
            assert.ok(regions.some(has=>tri.every(has)),part.material+' '+tri[0]);
          continue;
        }
        const bad=new Set();
        for(const part of geometry)for(const tri of part.triangles){
          const samples=[tri[0].map((_,k)=>tri.reduce((sum,p)=>sum+p[k],0)/3)];
          tri.forEach((v,j)=>{
            const b=tri[(j+1)%3],n=Math.max(1,Math.ceil(Math.hypot(v[0]-b[0],v[2]-b[2])/.25));
            for(let k=0;k<n;k++)samples.push(v.map((x,m)=>x+(b[m]-x)*k/n));
          });
          if(!regions.some(has=>samples.every(has))){
            const v=samples.find(p=>!regions.some(has=>has(p)))??tri[0];
            bad.add(part.material+' '+v.map(x=>x.toFixed(3)).join(','));
          }
        }
        assert.equal(bad.size,0,[...bad].slice(0,4).join(' '));
        if(tier<2){
          const [pixels,accent]=visibility(id,geometry,new Set(geometry),i,views,cameras,accents[i],tier?200:0);
          t.diagnostic([tier,pixels,accent].join(' '));
          assert.ok(pixels>=(tier?8:50)&&accent>0);
        }
      }
    }finally{disposeLandmark(model);disposeLandmark(copy);}
  }
});
