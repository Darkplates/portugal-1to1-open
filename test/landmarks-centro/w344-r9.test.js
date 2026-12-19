import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r9.json' with { type: 'json' };

// Registry height, legacy elevation limits and permanent signature boxes.
const sites={
  'castelo-de-ourem':[13,-0.27,12.29,2.31,0.59,'dark',1],
  'castelo-de-castelo-novo':[13,-1.9,11.18,1.81,0.66,'dark',1],
  'castelo-de-pombal':[15.5,-2.35,13,1.72,3.54,'dark',1],
  'castelo-do-sabugal':[36,-6.12,30.10,3.27,0.31,'dark',1],
  'paco-dos-condes-de-ourem':[26,-9.48,18.46,0.92,10.93,'dark',6],
  'se-velha-de-coimbra':[23,-0.06,22.93,3.04,0.28,'dark',1],
};

function backingFaces(id,plans) {
  const edges=plans.flatMap(rings=>rings.flatMap(r=>r.map((a,i)=>[a,r.at(i-1)])));
  const ring=plans[0][0];
  if(id==='castelo-de-ourem') edges.push([plans[3][0][1],plans[3][0][3]]);
  if(id==='paco-dos-condes-de-ourem') edges.push([ring[2],ring[10]],[ring[11],ring[0]]);
  if(id==='se-velha-de-coimbra'){
    edges.push([ring[22],ring[24]]);
    const crossing=[[-3.67,-9.41],[-3.67,-2.16],[3.67,-2.16],[3.67,-9.41]];
    crossing.forEach((a,i)=>edges.push([a,crossing.at(i-1)]));
  }
  return edges;
}

// Check the topmost stones against actual supporting surfaces. A survey
// alone would still allow a disconnected crown above a lower roof.
function checkSupport(parts,id,peak){
  const drop={
    'castelo-de-ourem':0.92,
    'castelo-de-pombal':0.92,
    'castelo-do-sabugal':1,
    'se-velha-de-coimbra':0.94,
  }[id];
  if(!drop) return;
  const level=y=>parts.flatMap(p=>p.triangles.filter(face=>
    face.every(v=>Math.abs(v[1]-y)<0.001)));
  const caps=level(peak),support=level(peak-drop);
  assert.ok(caps.length>=6);
  for(const [a,b,c] of caps){
    const x=(a[0]+b[0]+c[0])/3, z=(a[2]+b[2]+c[2])/3;
    assert.ok(support.some(face=>pointInPolygon([face.map(v=>[v[0],v[2]])],x,z)),
      'Unsupported crown at '+[x,z]);
  }
}

function checkGeometry(parts,id,survey,control) {
  const [,bottom,top,width,base,finish,min]=control;
  const plans=survey.filter(p=>p.rings).map(p=>p.rings);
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
  checkSupport(parts,id,peak);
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
