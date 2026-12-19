import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r6.json' with { type: 'json' };

// Registry height, legacy elevation limits and permanent signature boxes
// (width, bottom, finish and minimum count). Cottage doors follow local grades.
const sites={
  'palheiros-da-costa-nova':[9,-0.85,8.35,1.12,null,'iron',10],
  'casino-da-figueira-da-foz':[17,0,17,22.64,13.78,'iron',1],
  'mosteiro-de-celas':[16,-1.32,16.06,3.01,0.34,'dark',1],
  'convento-de-sao-francisco-coimbra':[23,-5.04,22.87,3.61,0.25,'dark',1],
  'se-de-viseu':[32,-0.14,31.86,3.38,0.29,'dark',1],
  'museu-santa-joana':[19,-0.57,17.43,3.62,-0.29,'dark',1],
  'santuario-da-nazare':[29,0,29,3.91,0.46,'dark',1],
};

function backingFaces(id,plans) {
  const edges=plans.flatMap(rings=>rings.flatMap(r=>r.map((a,i)=>[a,r.at(i-1)])));
  const ring=plans[0][0];
  const add=loop=>loop.forEach((a,i)=>edges.push([a,loop.at(i-1)]));
  const tower=(x,z,size)=>add([[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>[x+u*size/2,z+v*size/2]));
  if(id==='casino-da-figueira-da-foz'){
    edges.push([ring[0],ring[2]]);
    add([[-12.6,23.72],[12.6,24.04],[12.6,13],[-12.6,13]]);
  }
  if(id==='se-de-viseu'){
    edges.push([ring[0],ring[5]]);
    for(const z of [-5.24,9.16]) tower(-21.24,z,6.84);
  }
  if(id==='santuario-da-nazare'){
    edges.push([ring[3],ring[7]]);
    for(const x of [-9.76,9.76]) tower(x,26.39,5.67);
  }
  if(id==='convento-de-sao-francisco-coimbra') edges.push([plans[1][0][10],plans[1][0][12]]);
  if(id==='museu-santa-joana') add([[30.83,28.67],[39.78,28.48],[39.71,22.83],[30.91,22.86]]);
  return edges;
}

function checkGeometry(parts,id,survey,control) {
  const [,bottom,top,width,base,finish,min]=control;
  const plans=survey.map(p=>p.points??p.rings);
  const edges=backingFaces(id,plans);
  const inside=(p,rings)=>pointInPolygon(rings,p[0],p[2]) || rings.some(r=>distance(p,r)<0.00005);
  const doors=new Set();
  let foot=Infinity, peak=-Infinity, signatures=0, triangles=0;
  for(const part of parts){
    triangles+=part.triangles.length;
    for(const p of part.points){
      if(!plans.some(r=>inside(p,r))) assert.fail('Outside survey '+p);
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
    if(Math.abs(span-width)<0.001 && part.material==='landmark.'+finish){
      if(base===null){
        const i=plans.findIndex((r,k)=>inside(left,r) && Math.abs(left[1]-survey[k].y-0.31)<0.001);
        assert.ok(i>=0);
        doors.add(i);
        signatures++;
      } else if(Math.abs(left[1]-base)<0.001) signatures++;
    }
    const cross={
      'mosteiro-de-celas':[2.28,1.47,15.53,0.2],
      'museu-santa-joana':[35.3,24.3,16.23,0.38],
      'santuario-da-nazare':[0,-7.67,25.31,0.35],
    }[id];
    if(cross && left[1]>=cross[2] && part.points.every(([x,,z])=>Math.hypot(x-cross[0],z-cross[1])<cross[3])) continue;
    assert.ok(edges.some(segment=>[left,right].every(p=>Math.abs(distance(p,segment)-0.395)<0.004)),
      'Detached trim '+left+' / '+right);
  }
  if(base===null) assert.equal(doors.size,survey.length);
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
