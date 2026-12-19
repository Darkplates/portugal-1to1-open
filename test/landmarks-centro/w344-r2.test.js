import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { LANDMARKS, createLandmark, disposeLandmark, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import cameras from '../../tools/qa/cameras/polish-w344-r2.json' with { type: 'json' };

// Every relief box is built back to the wall's local plane. Test both
// back corners against one continuous survey edge, including collinear splits.
function edgeDistance([x,,z],ring) {
  let nearest=Infinity;
  for (let i=0;i<ring.length;i++) {
    const [a,b]=ring[i], [c,d]=ring.at(i-1);
    const dx=c-a, dz=d-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    nearest=Math.min(nearest,Math.hypot(x-a-t*dx,z-b-t*dz));
  }
  return nearest;
}

function contains([x,y,z],ring) {
  let inside=false;
  for (let i=0;i<ring.length;i++) {
    const [a,b]=ring[i], [c,d]=ring.at(i-1);
    if ((b>z)!==(d>z) && x<a+(c-a)*(z-b)/(d-b)) inside=!inside;
  }
  return inside || edgeDistance([x,y,z],ring)<0.00005;
}

function hash(model) {
  const digest=createHash('sha256');
  model.traverse(m=>{
    if (!m.isMesh) return;
    digest.update(m.material.name);
    for (const attr of Object.values(m.geometry.attributes)) digest.update(attr.array);
    if (m.isInstancedMesh) digest.update(m.instanceMatrix.array);
  });
  return digest.digest('hex');
}

const controls = {
  'catedral-de-idanha-a-velha': [9.5, 6.4, 7.29, 4.54],
  'se-de-leiria': [24, 0, 5.85, 5.49],
  'museu-do-vidro': [12, 0, 4.13, 5.94],
  'igreja-de-marvila-santarem': [20, 0, 0.38, 2.84],
  'museu-jose-malhoa': [11, 0, 4.35, 8.97],
  'termas-de-luso': [12, 0, 4.17, 7.31],
};

for (const [id,[height,offset,base,width]] of Object.entries(controls)) {
  test(id+' has attached details, deterministic tiers and a bounded survey',()=>{
    const record=LANDMARKS.find(r=>r.id===id);
    assert.equal(record.heightM,height);
    assert.equal(cameras.filter(c=>c.name===id).length,1);
    const survey=getLandmarkParts(id);
    const rings=survey.map(p=>(p.rings??p.points)[0]);
    const entry=id==='museu-jose-malhoa' ? 1 : 0;
    const [start,end]={
      'idanha-cathedral':[0,1],cathedral:[33,35],palace:[5,0],church:[2,4],entrance:[4,6],spa:[11,12],
    }[survey[entry].role];
    const [a,b]=rings[entry][start], [c,d]=rings[entry][end];
    const w=Math.hypot(c-a,d-b);
    const reliefPlanes = id === 'igreja-de-marvila-santarem'
      ? [...rings, [[4.47,23.32],[8.26,23.38],[8.26,19.31],[4.47,19.25]]] : rings;
    let last=0;
    for (const [level,quality] of ['low','medium','high','ultra'].entries()) {
      const ctx={THREE,groundZ:record.groundM??0,settings:{quality}};
      const model=createLandmark(id,ctx), copy=createLandmark(id,ctx);
      try {
        assert.equal(hash(model),hash(copy));
        let triangles=0, peak=-Infinity, signature=false;
        for (const part of partsFor(model)) {
          triangles+=part.triangles.length;
          for (const point of part.points) {
            assert.ok(rings.some(r=>contains(point,r)), 'outside survey '+point.join());
            peak=Math.max(peak,point[1]);
          }
          if (part.instance===undefined) {
            for (const [p,q,r] of part.triangles) {
              const centre=p.map((v,k)=>(v+q[k]+r[k])/3);
              assert.ok(rings.some(ring=>contains(centre,ring)), 'triangle crosses outside '+centre.join());
            }
            continue;
          }
          const [left,,,,right]=part.points;
          const depthMatches = p => reliefPlanes.some(r=>Math.abs(edgeDistance(p,r)-0.395)<0.022) ||
            (id==='museu-jose-malhoa' && Math.abs(edgeDistance(p,[[a,b],[c,d]])-1.275)<0.022);
          assert.ok(depthMatches(left)&&depthMatches(right), 'backing plane '+left.join()+' / '+right.join());
          const u=((left[0]+right[0]-a-c)*(c-a)+(left[2]+right[2]-b-d)*(d-b))/(2*w);
          if (Math.abs(u-offset)<0.01 && Math.abs(left[1]-base-survey[entry].y)<0.01 &&
              Math.abs(Math.hypot(left[0]-right[0],left[2]-right[2])-width)<0.02) signature=true;
        }
        assert.ok(signature,'missing entrance or bell-wall feature');
        assert.ok(Math.abs(peak-height-survey[entry].y)<0.001);
        assert.ok(triangles>=last && triangles<=[12000,20000,32000,44000][level]);
        last=triangles;
        if (quality==='high') {
          const camera=new THREE.Group();
          camera.zoom=1;
          let previous=Infinity;
          for (const [tier,distance] of [30,200,500].entries()) {
            camera.position.z=distance;
            camera.updateMatrixWorld(true);
            model.traverse(o=>{ if (o.isLOD) o.update(camera); });
            const fixed=createLandmark(id,ctx,tier);
            try {
              const visible=partsFor(model).reduce((sum,p)=>sum+p.triangles.length,0);
              assert.equal(visible,partsFor(fixed).reduce((sum,p)=>sum+p.triangles.length,0));
              assert.ok(visible<previous);
              previous=visible;
            } finally { disposeLandmark(fixed); }
          }
        }
      } finally {
        disposeLandmark(model);
        disposeLandmark(copy);
      }
    }
  });
}
