import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r10.json' with { type: 'json' };

// Registry height, legacy elevation limits and permanent signature boxes.
const sites={
  'castelo-de-torres-novas':[13,-17.78,5.11,3.62,-6.36,'dark',1],
  'castelo-da-lousa':[17,-5.09,14.3,1.61,1.51,'dark',1],
  'museu-nacional-de-machado-de-castro':[23,-6.18,24.59,2.91,1.93,'dark',1],
  'portugal-dos-pequenitos':[10,-0.47,8.54,1.26,0.23,'dark',1],
  'paco-das-escolas':[20,-0.21,20.96,2.49,0.08,'dark',1],
  'mosteiro-santa-clara-a-nova':[31,-2.07,29,3.86,0.47,'dark',1],
};

function backingFaces(id,plans) {
  const edges=plans.flatMap(rings=>rings.flatMap(r=>r.map((a,i)=>[a,r.at(i-1)])));
  function tower(x,z,w){
    const r=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>[x+w*u/2,z+w*v/2]);
    r.forEach((a,i)=>edges.push([a,r.at(i-1)]));
  }
  if(id==='museu-nacional-de-machado-de-castro'){
    tower(49.71,3.81,4.91);
    const church=plans.at(-2)[0];
    edges.push([church[5],church[0]]);
  }
  if(id==='portugal-dos-pequenitos') tower(-12.69,26.94,2.08);
  if(id==='mosteiro-santa-clara-a-nova') for(const x of [-25.67,25.67]) tower(x,6.11,6.61);
  return edges;
}

function checkGeometry(parts,id,survey,control) {
  const [,bottom,top,width,base,finish,min]=control;
  const plans=survey.flatMap(p=>p.role==='outline'?p.points.map(r=>[r]):[p.rings??p.points]);
  const edges=backingFaces(id,plans);
  const inside=(p,rings)=>pointInPolygon(rings,p[0],p[2]) || rings.some(r=>distance(p,r)<0.00005);
  let foot=Infinity, peak=-Infinity, signatures=0, triangles=0;
  for(const part of parts){
    triangles+=part.triangles.length;
    for(const p of part.points){
      const owner=plans.findIndex(r=>inside(p,r));
      if(owner<0) assert.fail('Outside survey '+p);
      foot=Math.min(foot,p[1]);
      peak=Math.max(peak,p[1]);
    }
    for(const [a,b,c] of part.triangles){
      const samples=[a,b,c,a.map((x,i)=>(x+b[i]+c[i])/3)];
      for(const [u,v] of [[a,b],[b,c],[c,a]]) {
        if(Math.hypot(u[0]-v[0],u[2]-v[2])>0.5) samples.push(u.map((x,i)=>(x+v[i])/2));
      }
      if(!plans.some(r=>samples.every(p=>inside(p,r)))) assert.fail('Crosses building or court '+[a,b,c]);
    }
    if(part.instance===undefined) continue;
    const [left,,,,right]=part.points;
    const span=Math.hypot(right[0]-left[0],right[2]-left[2]);
    if(Math.abs(span-width)<0.001 && part.material==='landmark.'+finish &&
      Math.abs(left[1]-base)<0.001) signatures++;
    assert.ok(edges.some(segment=>[left,right].every(p=>Math.abs(distance(p,segment)-0.395)<0.004)),
      'Detached trim '+left+' / '+right);
  }
  assert.ok(Math.abs(foot-bottom)<0.002 && Math.abs(peak-top)<0.002,'vertical limits '+[foot,peak]);
  assert.ok(signatures>=min,'signature '+finish+' '+signatures);
  return triangles;
}

function distance([x,,z], ring) {
  let nearest=Infinity;
  for (let i=0;i<ring.length;i++) {
    const [a,b]=ring[i], [u,v]=ring.at(i-1), dx=u-a, dz=v-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    nearest=Math.min(nearest,Math.hypot(x-a-t*dx,z-b-t*dz));
  }
  return nearest;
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
  test(id+' keeps its own plan, attachments, height and deterministic LODs',()=>{
    const record=LANDMARKS.find(r=>r.id===id);
    assert.equal(record.heightM,control[0]);
    assert.equal(cameras.filter(c=>c.name===id).length,1);
    const survey=getLandmarkParts(id);
    const before=JSON.stringify(survey);
    let previous=0;
    for (const [level,quality] of ['low','medium','high','ultra'].entries()) {
      const ctx={THREE,groundZ:record.groundM??0,settings:{quality}};
      const model=createLandmark(id,ctx), copy=createLandmark(id,ctx);
      try {
        assert.equal(digest(model),digest(copy));
        const count=checkGeometry(partsFor(model),id,survey,control);
        assert.ok(count>=previous && count<=[12000,20000,32000,44000][level]);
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
