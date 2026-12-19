import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r19.json' with { type: 'json' };

// Pre-rebuild heights, absolute ground, local extremes and signed OSM IDs.
const sites={
  'fortaleza-de-almeida':[33,750.6270871353677,-17.62,14.8751,414028326,414028325,414028323,491943195],
  'castelo-de-longroiva':[20,434.87,-5.33,20,867968807],
  'castelo-de-belmonte':[17,610.6567413269956,-2.49,14.38],
  'castelo-de-ourem':[13,330.0079461582337,-0.27,12.29,-9348685,-9348679,-9348680,-9348681,-9348682,-9348683,-9348684],
  'sinagoga-bet-eliahu':[10.5,585.54,-3.25,10.5,807104515],
  'catedral-de-idanha-a-velha':[9.5,277.9864125264899,0,9.5,219921497],
  'mercado-municipal-de-santarem':[11,106.03,-2,11,258790390],
  'porta-romana-de-idanha-a-velha':[7.7,283.5110449419316,-0.48,7.21]
};
function contains(p) {
  // Only the Roman gate has a point-only survey. Its envelope is
  // the original pair of drums and the gateway between them.
  if(p.role==='roman-gate') return ([x,,z])=>
    (Math.abs(x)<=4.751 && Math.abs(z)<=1.841) ||
    Math.hypot(Math.abs(x)-4.65,z+.51)<=2.211;
  const path=p.path;
  const polygon=p.role==='belmonte-wall'?[path.map(([x,,z])=>[x,z])]:p.rings;
  const lines=path?[path]:polygon.map(ring=>[...ring,ring[0]].map(([x,z])=>[x,0,z]));
  const pieces=lines.flatMap(line=>line.slice(1).map(([x,,z],i)=>{
    const [a,,b]=line[i], dx=x-a,dz=z-b;
    return {a,b,dx,dz,length:dx*dx+dz*dz};
  }));
  const tolerance=((p.role==='almeida-bastion'?2.8:p.role==='belmonte-wall'?1.175:0)+.0001)**2;
  return ([x,,z])=>{
    if(polygon && pointInPolygon(polygon,x,z)) return true;
    for(const {a,b,dx,dz,length} of pieces){
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/length));
      if((x-a-dx*t)**2+(z-b-dz*t)**2<=tolerance) return true;
    }
    return false;
  };
}

function checkGeometry(parts,id,survey,control) {
  const shapes=survey.filter(p=>p.role!=='reference').map(contains);
  let min=Infinity,max=-Infinity,tris=0;
  for(const part of parts){
    tris+=part.triangles.length;
    for(const [a,b,c] of part.triangles){
      const centre=a.map((v,k)=>(v+b[k]+c[k])/3);
      const samples=[a,b,c,centre];
      for(const [u,v] of [[a,b],[b,c],[c,a]]) samples.push(u.map((x,k)=>(x+v[k])/2));
      if(!shapes.some(f=>samples.every(f))) assert.fail('Crosses survey '+id+' '+centre);
    }
    for(const q of part.points){
      if(!shapes.some(f=>f(q))) assert.fail('Outside '+id+' '+q);
      min=Math.min(min,q[1]);
      max=Math.max(max,q[1]);
    }
  }
  assert.ok(Math.abs(min-control[2])<.002 && Math.abs(max-control[3])<.002,'vertical limits '+[min,max]);
  return tris;
}

function digest(model) {
  const hash=createHash('sha256');
  model.traverse(m=>{
    if (!m.isMesh) return;
    hash.update(m.material.name);
    for (const attr of Object.values(m.geometry.attributes)) hash.update(attr.array);
    if (m.isInstancedMesh) hash.update(m.instanceMatrix.array);
    if (m.geometry.index?.array) hash.update(m.geometry.index.array);
  });
  return hash.digest('hex');
}

for (const [id,control] of Object.entries(sites)) {
  test(id+' keeps its own plan, height and deterministic LODs',()=>{
    const record=LANDMARKS.find(r=>r.id===id);
    assert.equal(record.heightM,control[0]);
    assert.deepEqual(record.osmIds,control.slice(4));
    assert.equal(cameras.filter(c=>c.name===id).length,1);
    const survey=getLandmarkParts(id);
    const before=JSON.stringify(survey);
    let previous=0;
    for (const quality of ['low','medium','high','ultra']) {
      const ctx={THREE,groundZ:control[1],settings:{quality}};
      const model=createLandmark(id,ctx), copy=createLandmark(id,ctx);
      try {
        assert.equal(digest(model),digest(copy));
        const count=checkGeometry(partsFor(model),id,survey,control);
        assert.ok(count>=previous && count<=32000,quality+" "+count);
        previous=count;
        if (quality!=='high') continue;
        const camera=new THREE.Group();
        camera.zoom=1;
        let last=Infinity;
        for (const [tier,metres] of [30,200,500].entries()) {
          camera.position.z=metres;
          camera.updateMatrixWorld(true);
          model.traverse(o=>{ if (o.isLOD) o.update(camera); });
          const fixed=createLandmark(id,ctx,tier);
          try {
            const visible=checkGeometry(partsFor(model),id,survey,control);
            assert.equal(visible,partsFor(fixed).reduce((sum,p)=>sum+p.triangles.length,0));
            assert.ok(visible<last);
            last=visible;
          } finally { disposeLandmark(fixed); }
        }
      } finally { disposeLandmark(model); disposeLandmark(copy); }
    }
    assert.equal(JSON.stringify(getLandmarkParts(id)),before);
  });
}
