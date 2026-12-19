import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { THREE } from './three-fixture.mjs';
import { LANDMARKS,createLandmark,disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { layouts as early } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as four } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { layouts as seven } from '../../client/landmarks/ilhas/wave7-survey.js';
import { rampartSurveys } from '../../client/landmarks/ilhas/rampart-surveys.js';
import { tolerance, footprint, circle, corridor } from './w346-footprint.mjs';

const ids=["farol-da-ribeirinha","forte-de-sao-bras-santa-maria","fortaleza-do-monte-brasil","moinho-do-frade","furna-do-enxofre","algar-do-carvao","casas-de-santana","ponta-de-sao-lourenco"];
function checks(index,parts) {
  const result=Object.values(parts).filter(p=>p.rings?.[0].length>=3).map(p=>footprint(p.rings[0]));
  // Only the following non-building features have point/path surveys.
  if(index===0) result.push(circle(parts.tower.center,.39));
  if(index===1) result.push(corridor(parts[1].path,.575),circle([parts[3].x,parts[3].z],.98));
  if(index===2) {
    const within=corridor(parts[1].path,1.65);
    result.push(points=>[...points,...points.flatMap(([x,z],i)=>{
      const [u,v]=points[(i+1)%points.length];
      const n=Math.max(1,Math.ceil(Math.hypot(u-x,v-z)));
      return Array.from({length:n-1},(_,j)=>[x+(u-x)*(j+1)/n,z+(v-z)*(j+1)/n]);
    })].every(p=>within([p])));
  }
  if(index===4) result.push(circle([0,0],4));
  if(index===5) result.push(circle([parts[2].x,parts[2].z],6.61));
  if(index===7) result.push(circle([parts[1].x,parts[1].z],2.45));
  return result;
}

function inspect(group,plans,validate) {
  const hash=createHash('sha256');
  let count=0;
  const points=[];
  group.traverse(mesh=>{
    mesh.updateMatrix();
    hash.update(JSON.stringify(mesh.matrix.elements));
    if(!mesh.isMesh) return;
    assert.ok(!mesh.geometry.index && !mesh.isInstancedMesh);
    hash.update(mesh.material.name);
    for(const a of Object.values(mesh.geometry.attributes)) {
      assert.ok(a.array.every(Number.isFinite));
      hash.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));
    }
    const p=mesh.geometry.attributes.position.array;
    count+=p.length/9;
    if(!validate || mesh.userData.terrainSurface) return;
    for(let i=0;i<p.length;i+=9) {
      const corners=[];
      for(let j=i;j<i+9;j+=3) {
        let x=p[j], y=p[j+1], z=p[j+2];
        if(mesh.parent!==group) {
          const h=mesh.parent, c=Math.cos(h.rotation.y), s=Math.sin(h.rotation.y);
          [x,y,z]=[h.position.x+c*x+s*z,h.position.y+y,h.position.z+c*z-s*x];
        }
        corners.push([x,z]); points.push([x,z,y]);
      }
      const [x,y,z,u,v,w,a,b,c]=p.subarray(i,i+9);
      assert.ok(Math.hypot((v-y)*(c-z)-(w-z)*(b-y),(w-z)*(a-x)-(u-x)*(c-z),
        (u-x)*(b-y)-(v-y)*(a-x))>1e-8,'Degenerate '+p.subarray(i,i+9));
      assert.ok(plans.some(test=>test(corners)),'Outside survey '+JSON.stringify(corners));
    }
  });
  return {count,hash:hash.digest('hex'),points};
}

for(const [index,id] of ids.entries()) test(id+' follows its mapped site at all three distances',t=>{
  const entry=LANDMARKS.find(e=>e.id===id);
  const {parts}=early[id]??four[id]??seven[id], plans=checks(index,parts);
  for(const quality of ['low','high']) {
    const ctx={THREE,settings:{quality}}, root=createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      let budget=6000;
      for(const [tier,{object}] of root.levels.entries()) {
        const {hash,count,points}=inspect(object,plans,true);
        t.diagnostic([quality,tier,count].join(' / '));
        assert.ok(count<budget);
        budget=count;
        for(const part of Object.values(parts)) {
          const ring=part.rings?.[0];
          if(!ring || ring.length<3) continue;
          for(const [x,z] of ring) assert.ok(points.some(([a,b])=>Math.hypot(a-x,b-z)<tolerance),
            'Missing footprint vertex '+[x,z]);
        }
        if(index===2) {
          const {path,width,bases}=rampartSurveys[id][tier?1:0];
          for(let k=0;k<path.length;k++) {
            const [x,z]=path[k], end=k===bases.length;
            for(const side of bases[end?k-1:k]) {
              const y=side.at(end?-1:0)[1];
              assert.ok(points.some(([a,b,c])=>Math.abs(c-y)<tolerance &&
                Math.abs(Math.hypot(a-x,b-z)-width)<tolerance));
            }
          }
        }
        if(index===3) assert.ok(points.some(([x,z,y])=>Math.abs(y-entry.heightM)<tolerance));
        const copy=createLandmark(id,ctx);
        try { assert.equal(inspect(copy.levels[tier].object,plans,false).hash,hash); }
        finally { disposeLandmark(copy); }
      }
    } finally { disposeLandmark(root); }
  }
});
