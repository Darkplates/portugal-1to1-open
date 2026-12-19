import test from 'node:test';
import assert from 'node:assert/strict';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, countTriangles, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { layouts } from '../../client/landmarks/sul/wave7-survey.js';
import { Masonry } from '../../client/landmarks/sul/w240-masonry.js';
import { aqueductPath, nave, plantWalls } from '../../client/landmarks/sul/w345-r20.js';
import { digest, inside, visibility } from './w345-checks.mjs';
import { views } from './w345-r20-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r20.json' with {type:'json'};

const tops=[11.9,2.63738,3.2,43.9,13.3,4.25,3.52,155.05];
const heights=[13.5,2.3,13,44,31,7.2,4.5,96];
const accents=['.strata','.rust','.granite','.dark','.granite','.granite','.timber','.spillwaySteel'];

// Project along local Z through the full rock thickness. A dark patch
// or a second closed shell behind the rim must fail this check.
function rockAt(parts,x,y){
  return parts.some(part=>part.triangles.some(([[a,b],[c,d],[e,f]])=>{
    const det=(c-a)*(f-b)-(d-b)*(e-a);
    if(Math.abs(det)<1e-8)return false;
    const u=((x-a)*(f-b)-(y-b)*(e-a))/det;
    const v=((c-a)*(y-b)-(d-b)*(x-a))/det;
    return u>=0&&v>=0&&u+v<=1;
  }));
}

function strip(path,d){
  return path.slice(1).map(([x,z],i)=>{
    const [a,b]=path[i],w=Math.hypot(x-a,z-b),c=(x-a)/w,s=(z-b)/w;
    return ([u,,v])=>{
      const along=(u-a)*c+(v-b)*s;
      return along>=-.00006&&along<=w+.00006&&Math.abs((u-a)*s-(v-b)*c)<=d+.00006;
    };
  });
}
function supports(i,p){
  const area=({rings:[ring,...holes]})=>v=>inside(v,ring,true)&&holes.every(h=>!inside(v,h,false));
  switch(i){
    // Boneca is a point. Preserve the previous local rock envelope
    // and the independent OSM lookout polygon.
    case 0:return [([x,,z])=>x>=-6.35&&x<=4.75&&z>=-1.1&&z<=5.1,area(p.lookout)];
    case 1:return [area(p.main)];
    case 2:case 4:return strip(aqueductPath(p,i===4),i===4?2.06:1.36);
    case 3:case 5:return [area(p.main)];
    case 6:return Object.entries(p).flatMap(([k,r])=>k.startsWith('hut')?[area(r)]:r.osm[0]==='l'?strip(r.rings[0],k==='boardwalkN'?1:.675):[]);
    case 7:return [area(p.powerhouse)];
  }
}
const key=tri=>tri.flat().map(Math.fround).join();
// Only the clerestory and powerhouse change in these two complexes.
function isolate(i,p,tier){
  if(i!==3&&i!==7)return;
  const m=new Masonry(),ids=new Set();
  if(i===3)nave(m,tier);
  else plantWalls(m,p.powerhouse,tier);
  for(const {positions} of m.batches.values())for(let j=0;j<positions.length;j+=9)
    ids.add(key(positions.slice(j,j+9)));
  return ids;
}

for(const [i,[id]] of views.entries())test(id+' R20 survey support and three deterministic tiers',t=>{
  const site=LANDMARKS.find(r=>r.id===id);
  assert.equal(site.heightM,heights[i]);
  const {parts:p}=SURVEY[id]??layouts[id],regions=supports(i,p);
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
        if(i===0){
          assert.ok(!rockAt(geometry,-2.23,.86)&&!rockAt(geometry,1.16,1.21));
          assert.ok(rockAt(geometry,-.43,1)&&rockAt(geometry,1.16,3));
        }
        const top=geometry.reduce((y,part)=>part.points.reduce((h,v)=>Math.max(h,v[1]),y),-Infinity);
        assert.ok(Math.abs(top-tops[i])<.001,String(top));
        const pending=isolate(i,p,tier),scene=[],added=new Set(),bad=new Set();
        for(const part of geometry){
          const changed={...part,triangles:[]},old={...part,triangles:[]};
          scene.push(changed,old);
          for(const tri of part.triangles){
            if(pending&&!pending.delete(key(tri))){old.triangles.push(tri);continue;}
            changed.triangles.push(tri);
            added.add(changed);
            // Convex segment strips need only the three corners.
            const samples=[...tri];
            if(quality==='high'&&i!==2&&i!==4){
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
        assert.ok(added.size>0);
        if(pending)assert.equal(pending.size,0);
        assert.equal(bad.size,0,[...bad].slice(0,4).join(' '));
        if(tier<2&&quality==='high'){
          const [pixels,accent]=visibility(id,scene,added,i,views,cameras,accents[i],tier?200:0);
          t.diagnostic([tier,pixels,accent].join(' '));
          assert.ok(pixels>=40&&accent>0);
        }
      }
    }finally{disposeLandmark(model);disposeLandmark(copy);}
  }
});
