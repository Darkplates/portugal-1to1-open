import test from 'node:test';
import assert from 'node:assert/strict';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, countTriangles, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { plans as forts } from '../../client/landmarks/sul/w240-plans.js';
import { plans as sites } from '../../client/landmarks/sul/w287-plans.js';
import { layouts as wave7 } from '../../client/landmarks/sul/wave7-survey.js';
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';
import { closestSegment, pointFrame, position } from '../../client/landmarks/sul/wave4-geometry.js';
import { Masonry } from '../../client/landmarks/sul/w240-masonry.js';
import { battery, casemates, silvesTower, cathedralRanges, cadaval, flor } from '../../client/landmarks/sul/w345-r18.js';
import { digest, inside, visibility } from './w345-checks.mjs';
import { views } from './w345-r18-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r18.json' with { type: 'json' };

const tops=[7.96,13.615,3.646,24.97,24.665,17.375,5.884,7.68];
const towers=['women','albarranSouth','middle','albarranNorth','keep','secret'];
const keys=[['fort'],towers,['fort'],['main'],['church','monastery'],['convent','palace','tower']];
const keyOf=tri=>tri.flat().map(Math.fround).join();

// Isolate rebuilt ranges from retained works in the same material batches
// (ditch, shore, curtains, west portal, clock tower and Loios church).
function changed(i,parts,tier) {
  if(i>=6)return;
  const m=new Masonry();
  if(i===0)battery(m,tier);
  if(i===1)for(const role of towers)silvesTower(m,parts[role].rings[0],
    role==='keep'?12.35:role.startsWith('albarran')?8.4:9.15,role,tier);
  if(i===2)casemates(m,tier);
  if(i===3)cathedralRanges(m,parts.main.rings[0],tier);
  if(i===4)flor(m,parts,tier);
  if(i===5)cadaval(m,parts,tier);
  const out=new Set();
  for(const {positions:p} of m.batches.values())for(let j=0;j<p.length;j+=9)out.add(keyOf(p.slice(j,j+9)));
  return out;
}

function supports(i,parts) {
  // Springs have OSM point controls. Use the original wall/cap and basin rectangles.
  if(i===7)return [['small',5.3],['large',8.1]].flatMap(([k,w])=>{
    const water=parts[k+'Water'],p=parts[k].center;
    const f=pointFrame(p,closestSegment(water.rings[0],p,true).yaw);
    const [x,,z]=position(f,0,1),[a,b]=water.center;
    if(Math.hypot(x-a,z-b)>Math.hypot(f.x-a,f.z-b))f.yaw+=Math.PI;
    return [[w/2+.17,-1.02,.02],[w*.43,-.22,1.52]].map(([r,v,d])=>{
      const ring=[[-r,v],[r,v],[r,d],[-r,d]].map(([u,t])=>position(f,u,t).filter((_,j)=>j!==1));
      return q=>inside(q,ring,true);
    });
  });
  return (keys[i]??Object.keys(parts)).map(k=>{
    const [outer,...holes]=parts[k].rings;
    return p=>inside(p,outer,true)&&holes.every(h=>!inside(p,h,false));
  });
}

for (const [i,[id]] of views.entries()) test(id+' round 18 retains surveyed support and crown',t=>{
  const {parts}=(sites[id]??WAVE4_SURVEY[id]??wave7[id]??forts[id]);
  const regions=supports(i,parts);
  for (const quality of ['high','medium','low','ultra']) {
    const ctx={THREE:adapter,settings:{quality}};
    const model=createLandmark(id,ctx),copy=createLandmark(id,ctx);
    try {
      const counts=model.levels.map(l=>countTriangles(l.object));
      assert.equal(counts.length,3);
      assert.ok(counts[0]>counts[1] && counts[1]>counts[2] && countTriangles(model)<=60000,counts.join('/'));
      if (quality==='high') t.diagnostic(counts.join('/'));
      for (const [level,{object}] of model.levels.entries()) {
        assert.equal(digest(object),digest(copy.levels[level].object));
        const geometry=partsFor(object,false);
        const top=Math.max(...geometry.flatMap(p=>p.points.map(v=>v[1])));
        assert.ok(Math.abs(top-tops[i])<.001, String(top));
        if (quality!=='high') continue;
        const pending=changed(i,parts,level), checked=new Set(), bad=new Set(), scene=[];
        for(const part of geometry) {
          const rebuilt={...part,triangles:[]}, retained={...part,triangles:[]};
          scene.push(rebuilt,retained);
          for(const tri of part.triangles) {
            if(pending&&!pending.delete(keyOf(tri))){
              retained.triangles.push(tri);
              continue;
            }
            rebuilt.triangles.push(tri);
            checked.add(rebuilt);
            const samples=[tri[0].map((_,k)=>tri.reduce((sum,p)=>sum+p[k],0)/3)];
            tri.forEach((v,j)=>{
              const b=tri[(j+1)%3],n=Math.max(1,Math.ceil(Math.hypot(v[0]-b[0],v[2]-b[2])/.25));
              for (let k=0;k<n;k++) samples.push(v.map((x,m)=>x+(b[m]-x)*k/n));
            });
            if (!samples.every(p=>regions.some(has=>has(p)))) {
              const point=samples.find(p=>!regions.some(has=>has(p)))??tri[0];
              bad.add(part.material+' '+point.map(x=>x.toFixed(3)).join(','));
            }
          }
        }
        assert.ok(checked.size>0);
        if(pending)assert.equal(pending.size,0);
        assert.equal(bad.size,0,[...bad].slice(0,5).join(' '));
        if (level<2) {
          const [pixels,dark]=visibility(id,scene,checked,i,views,cameras,i===6?'.brick':'.dark',level?200:0);
          t.diagnostic([level,pixels,dark].join(' '));
          assert.ok(pixels>45 && dark>0);
        }
      }
    } finally { disposeLandmark(model); disposeLandmark(copy); }
  }
});
