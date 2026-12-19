import test from 'node:test';
import assert from 'node:assert/strict';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, countTriangles, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';
import { layouts as wave7 } from '../../client/landmarks/sul/wave7-survey.js';
import { layouts as forts } from '../../client/landmarks/sul/w234-plans.js';
import { plans as civic } from '../../client/landmarks/sul/w263-plans.js';
import { digest, inside, visibility } from './w345-checks.mjs';
import { views } from './w345-r17-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r17.json' with { type: 'json' };

// Actual crowns recorded on the pre-rebuild meshes, relative to their original anchors.
const tops=[22,8.48,11.85,13.85,4.78,20.6916,10.05,16];
const fortNames=new Map([['Ermida de Santa Catarina','chapel'],['East barrack range','eastRange']]);

function supports(id,parts) {
  const regions=new Map();
  for (const [key,{rings}] of Object.entries(parts)) {
    if (!['main','church','chapel','eastRange'].includes(key)) continue;
    const groups=id==='paco-ducal-vila-vicosa' ? [rings.slice(0,9),...rings.slice(9).map(r=>[r])] : [rings];
    regions.set(key,groups.map(([outer,...holes])=>{
      const xs=outer.map(p=>p[0]),zs=outer.map(p=>p[1]);
      const l=Math.min(...xs)-.001,r=Math.max(...xs)+.001,a=Math.min(...zs)-.001,b=Math.max(...zs)+.001;
      return p=>p[0]>=l&&p[0]<=r&&p[2]>=a&&p[2]<=b&&inside(p,outer,true)&&holes.every(h=>!inside(p,h,false));
    }));
  }
  return regions;
}

for (const [i,[id]] of views.entries()) test(id+' round 17 retains surveyed support and crown',t=>{
  const {parts}=(SURVEY[id]??WAVE4_SURVEY[id]??wave7[id]??forts[id]??civic[id]);
  const regions=supports(id,parts);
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
        const checked=new Set(),seen=new Set(),bad=new Set();
        for (const part of geometry) {
          // The fort's unchanged perimeter and terrace use separate line and area surveys.
          const label=forts[id]?fortNames.get(part.name):civic[id]?'church':'main';
          if (!label) continue;
          checked.add(part);
          seen.add(label);
          const groups=regions.get(label);
          for (const tri of part.triangles) {
            const samples=[tri[0].map((_,k)=>tri.reduce((sum,p)=>sum+p[k],0)/3)];
            tri.forEach((v,j)=>{
              const b=tri[(j+1)%3],n=Math.max(1,Math.ceil(Math.hypot(v[0]-b[0],v[2]-b[2])/.25));
              for (let k=0;k<n;k++) samples.push(v.map((x,m)=>x+(b[m]-x)*k/n));
            });
            if (!groups.some(has=>samples.every(has))) {
              const point=samples.find(p=>!groups.some(has=>has(p)))??tri[0];
              bad.add(part.material+' '+point.map(x=>x.toFixed(3)).join(','));
            }
          }
        }
        assert.equal(seen.size,regions.size);
        assert.equal(bad.size,0,[...bad].slice(0,5).join(' '));
        if (level<2) {
          const [pixels,dark]=visibility(id,geometry,checked,i,views,cameras,forts[id]?'.sandstone':'.dark',level?200:0);
          t.diagnostic([level,pixels,dark].join(' '));
          assert.ok(pixels>45 && dark>0);
        }
      }
    } finally { disposeLandmark(model); disposeLandmark(copy); }
  }
});
