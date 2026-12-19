import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { plans } from '../../client/landmarks/sul/w345-plans.js';
import { LANDMARKS, createLandmark, countTriangles, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { digest, inside, visibility } from './w345-checks.mjs';
import { views as views12 } from './w345-r12-cameras.mjs';
import { views as views13 } from './w345-r13-cameras.mjs';
import { views as views14 } from './w345-r14-cameras.mjs';
import { views as views15 } from './w345-r15-cameras.mjs';
import { views as views16 } from './w345-r16-cameras.mjs';
import { views as views22 } from './w345-r22-cameras.mjs';
import cameras12 from '../../tools/qa/cameras/polish-w345-r12.json' with { type: 'json' };
import cameras13 from '../../tools/qa/cameras/polish-w345-r13.json' with { type: 'json' };
import cameras14 from '../../tools/qa/cameras/polish-w345-r14.json' with { type: 'json' };
import cameras15 from '../../tools/qa/cameras/polish-w345-r15.json' with { type: 'json' };
import cameras16 from '../../tools/qa/cameras/polish-w345-r16.json' with { type: 'json' };
import cameras22 from '../../tools/qa/cameras/polish-w345-r22.json' with { type: 'json' };
import { survey } from './w345-r12-survey.mjs';
import { collectW345Controls } from '../../client/landmarks/sul/w345-survey.mjs';
import { project } from '../../shared/geo.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';

const views=[...views12,...views13,...views14,...views15,...views16,...views22], cameras=[...cameras12,...cameras13,...cameras14,...cameras15,...cameras16,...cameras22];
test('Dedicated surveys match OSM names, Wikidata IDs, features and v10 relief', async t=>{
  if (!existsSync('data/features-v4') || !existsSync('data/tiles-v10')) return t.skip('Local survey data absent');
  assert.deepEqual(plans,survey());
  const controls=await collectW345Controls('data/features-v4');
  assert.deepEqual(controls.map(c=>c[0]),Object.keys(plans));
  for (const [id,zone,x,y,dx,dy] of controls) {
    const {lat,lon}=plans[id].entry;
    const [e,n]=project(zone,lon,lat);
    assert.ok(Math.hypot(e-x-dx,n-y-dy)<.08,id);
  }
});

const registry=indexLandmarkRegistries([LANDMARKS]);
for (const [id,{entry,parts,lod}] of Object.entries(plans)) test(id+' dedicated survey, silhouette and detail',t=>{
  assert.ok(views.some(([site])=>site===id));
  for (const ref of entry.osmIds) assert.equal(matchLandmark(registry,0,{id:ref}),id);
  const contains = p => Object.values(parts).some(({rings:[outer,...holes]})=>
    inside(p,outer,true) && holes.every(h=>!inside(p,h,false)));
  for (const quality of ['high','medium','low','ultra']) {
    const ctx={THREE:adapter,settings:{quality}};
    const root=createLandmark(id,ctx),copy=createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      if (quality==='high') assert.deepEqual(root.levels.map(l=>l.distance),[0,...lod]);
      const counts=root.levels.map(l=>countTriangles(l.object));
      assert.ok(counts[0]>counts[1] && counts[1]>counts[2] && countTriangles(root)<=60000,counts.join('/'));
      if (quality==='high') t.diagnostic(counts.join('/'));
      for (const [level,{object}] of root.levels.entries()) {
        assert.equal(digest(object),digest(copy.levels[level].object));
        const geometry=partsFor(object,false);
        const points=geometry.flatMap(part=>part.points);
        assert.ok(Math.abs(Math.max(...points.map(p=>p[1]))-entry.heightM)<.001);
        assert.equal(geometry.some(p=>p.material.endsWith('.dark')),level<2);
        if (quality!=='high') continue;
        const outside=new Set();
        for (const part of geometry) for (const tri of part.triangles) {
          const samples=[...tri,tri[0].map((_,k)=>tri.reduce((sum,p)=>sum+p[k],0)/3)];
          tri.forEach((v,i)=>{
            const b=tri[(i+1)%3];
            const steps=Math.ceil(Math.hypot(v[0]-b[0],v[2]-b[2])/.25);
            for (let j=1;j<steps;j++) samples.push(v.map((x,k)=>x+(b[k]-x)*j/steps));
          });
          if (id==='sao-sebastiao-de-lagos') {
            // Adjoining walls could hide an overhang in the union of the three plans.
            const supported=Object.values(parts).some(({rings:[ring]})=>
              samples.every(p=>inside(p,ring,true)));
            assert.ok(supported,JSON.stringify(tri));
          } else for (const p of samples) if (!contains(p)) outside.add(p.map(n=>n.toFixed(2)).join(','));
        }
        assert.equal(outside.size,0,[...outside].slice(0,12).join(' '));
        if (level<2) views.forEach(([name],i)=>{
          if (id!==name) return;
          const [pixels,dark]=visibility(id,geometry,new Set(geometry),i,views,cameras,'.dark',level?200:0);
          t.diagnostic([cameras[i].name,level,pixels,dark].join(' '));
          assert.ok(pixels>65 && dark>0);
        });
      }
    } finally { disposeLandmark(root); disposeLandmark(copy); }
  }
});
