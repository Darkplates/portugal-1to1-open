import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor, meshStats } from '../landmarks/elevations.mjs';
import { LANDMARKS,createLandmark,disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { layouts as early } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as four } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { tolerance, footprint, circle, corridor } from './w346-footprint.mjs';

const ids=["pico-do-arieiro","camara-de-angra","ermida-da-senhora-da-paz","faja-da-caldeira-de-santo-cristo","faja-dos-cubres","fortaleza-de-sao-tiago","misericordia-de-angra","se-do-funchal"];

for(const [index,id] of ids.entries()) test(id+' retains the surveyed outlines across three distances',t=>{
  const {parts}=(early[id]??four[id]);
  const rings=parts.filter(p=>p.rings && !['lagoon','outline'].includes(p.role) &&
    !(index===7 && p.role==='main')).map(p=>p.rings[0]);
  const checks=rings.map(r=>footprint(r));
  if(index===0) checks.push(circle([parts[1].x,parts[1].z],3.2));
  if(index===2) checks.push(corridor(parts[1].path,5.05));
  for(const quality of ['low','high']) {
    const ctx={THREE,settings:{quality}},root=createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      let budget=6000;
      for(const [tier,{object}] of root.levels.entries()) {
        const {triangles}=meshStats(object);
        assert.ok(triangles<budget,[quality,tier,triangles,budget].join('/'));
        budget=triangles;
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
              assert.ok(checks.some(test=>test([[x,z],[x,z],[x,z]])),'Outside '+[x,z]);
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
        for(const ring of rings) for(const [x,z] of ring)
          assert.ok(vertices.some(([a,b])=>Math.hypot(a-x,b-z)<tolerance),'Missing '+[x,z]);
        if(index===2 && !tier) {
          const [x,z,y]=parts[1].path[0];
          const rise=quality==='high' ? 1.08 : .52;
          assert.ok(vertices.some(([a,b,h])=>Math.abs(h-y-rise)<tolerance &&
            Math.hypot(a-x,b-z)<5.05),'Missing stair edge or handrail');
        }
        const height=LANDMARKS.find(e=>e.id===id).heightM;
        assert.ok(vertices.some(([x,z,y])=>Math.abs(y-height)<tolerance),'Missing height '+height);
      }
    } finally { disposeLandmark(root); }
  }
});
