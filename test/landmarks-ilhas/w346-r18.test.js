import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor, meshStats } from '../landmarks/elevations.mjs';
import { LANDMARKS,createLandmark,disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { layouts as early } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as four } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { layouts as later } from '../../client/landmarks/ilhas/w248-layouts.js';
import { layouts as eight } from '../../client/landmarks/ilhas/wave8-survey.js';
import { tolerance, footprint, corridor } from './w346-footprint.mjs';

const ids=["teleferico-funchal-monte","vila-baleira-igreja-e-largo","farol-dos-capelinhos","portas-da-cidade","capela-dos-milagres-machico","forte-de-nossa-senhora-do-amparo","igreja-de-sao-jose-ponta-delgada","fortaleza-do-pico"];

for(const [index,id] of ids.entries()) test(id+' retains the surveyed outlines across three distances',t=>{
  const {parts}=(early[id]??four[id]??eight[id]??later[id]);
  const surveys=Object.values(parts).filter(p=>p.rings);
  const rings=surveys.map(p=>p.rings[0]);
  const checks=rings.map((ring,i)=>footprint(ring,index===0 && i===1 ? .00014:tolerance));
  if(index===1) checks.push(corridor(parts[4].path,.64));
  // Float32 error at the upper terminal, 3.15 km from the local origin.
  const eps=index===0 ? .00014:tolerance;
  for(const quality of ['low','high']) {
    const ctx={THREE,settings:{quality}},root=createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      if(index===0) {
        const lines=root.children.filter(c=>c.name==='Funchal to Monte route');
        assert.equal(lines.length,1);
        const cable=early[id].cable;
        const path=cable.filter((p,i)=>p[4] || !i || i===cable.length-1);
        const within=corridor(path,3.98);
        const pieces=partsFor(lines[0]);
        assert.ok(pieces.length>50);
        for(const p of pieces) for(const [x,y,z] of p.points) {
          assert.ok(Number.isFinite(y) && within([[x,z]]),'Outside cable corridor '+[x,z]);
        }
        const tops=[path[0],path.at(-1)].map(([x,z])=>{
          const ends=pieces.flatMap(p=>p.points).filter(([a,,b])=>Math.abs(Math.abs(a-x)-2.75)<.07 && Math.abs(b-z)<.07);
          assert.ok(ends.length>=8);
          return ends.reduce((s,p)=>s+p[1],0)/ends.length;
        });
        assert.ok(Math.abs(tops[1]-tops[0]-560)<.02);
      }
      let budget=6000;
      for(const [tier,{object}] of root.levels.entries()) {
        const {triangles}=meshStats(object);
        assert.ok(triangles<budget,[quality,tier,triangles,budget].join('/'));
        budget=triangles;
        t.diagnostic([quality,tier,triangles].join(' / '));
        const vertices=[];
        const digest=group=>{
          const hash=createHash('sha256');
          for(const p of partsFor(group,false)) {
            hash.update(p.material);
            hash.update(JSON.stringify(p.points));
            if(group!==object) continue;
            for(const [x,y,z] of p.points) {
              assert.ok(Number.isFinite(x+y+z));
              vertices.push([x,z,y]);
            }
            for(const tri of p.triangles??[]) {
              const pts=tri.map(([x,y,z])=>[x,z]);
              assert.ok(checks.some(test=>test(pts)),'Crossing '+JSON.stringify(pts));
              if(p.instance!==undefined) continue;
              const [[x,y,z],[u,v,w],[a,b,c]]=tri;
              assert.ok(Math.hypot((v-y)*(c-z)-(w-z)*(b-y),(w-z)*(a-x)-(u-x)*(c-z),
                (u-x)*(b-y)-(v-y)*(a-x))>1e-8,'degenerate '+JSON.stringify(tri));
            }
          }
          return hash.digest('hex');
        };
        const copy=createLandmark(id,ctx,tier);
        try { assert.equal(digest(object),digest(copy.children[0])); }
        finally { disposeLandmark(copy); }
        for(const ring of rings.filter((_,k)=>surveys[k].role!=='garden')) for(const [x,z] of ring)
          assert.ok(vertices.some(([a,b])=>Math.hypot(a-x,b-z)<eps),'Missing '+[x,z]);
        const height=LANDMARKS.find(e=>e.id===id).heightM;
        if(index===0) {
          const route=early[id].cable;
          for(const p of parts) {
            const lower=p.role==='lower';
            const [x,z]=lower?route[0]:route.at(-1);
            const saddle=route[0][2]+8+(lower?0:height);
            for(const sign of [-1,1]) {
              const u=x+sign*2.75,v=z+(lower ? .81:-.81);
              assert.ok(vertices.some(([a,b,y])=>Math.abs(a-u)<.43 && Math.abs(b-v)<.4 &&
                Math.abs(y-saddle-.15)<eps));
            }
            const inside=footprint(p.rings[0],eps);
            const top=p.y+(p.role==='lower'?10:8);
            assert.ok(vertices.some(([x,z,y])=>Math.abs(y-top)<eps && inside([[x,z],[x,z],[x,z]])));
          }
        } else assert.ok(Math.abs(Math.max(...vertices.map(p=>p[2]))-height)<eps,'Missing height '+height);
      }
    } finally { disposeLandmark(root); }
  }
});
