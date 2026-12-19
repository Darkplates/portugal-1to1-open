import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r8.json' with { type: 'json' };

// Registry height, legacy elevation limits and permanent signature boxes.
const sites={
  'arco-de-almedina':[17,-3.35,14.02,1.14,8.99,'dark',3],
  'castelo-de-porto-de-mos':[23,0,23.03,2.59,0.29,'dark',1],
  'igreja-sao-joao-baptista-tomar':[34,0,34.19,3.59,0.23,'dark',1],
  'hospital-termal-caldas':[20,0,20.93,2.88,0.31,'dark',1],
  'capela-da-vista-alegre':[21,0,21.23,2.19,0.36,'dark',1],
  'se-nova-de-coimbra':[35,0,34,4.56,0.42,'dark',1],
};

function backingFaces(id,plans) {
  const edges=plans.flatMap(rings=>rings.flatMap(r=>r.map((a,i)=>[a,r.at(i-1)])));
  const add=loop=>loop.forEach((a,i)=>edges.push([a,loop.at(i-1)]));
  const tower=(x,z,size)=>add([[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>[x+u*size/2,z+v*size/2]));
  const ring=plans[0][0];
  if(id==='arco-de-almedina') add([ring[0],ring[2],ring[8],ring[10]]);
  if(id==='igreja-sao-joao-baptista-tomar') edges.push([ring[0],ring[2]]);
  if(id==='hospital-termal-caldas') tower(5.11,-41.24,4.66);
  if(id==='capela-da-vista-alegre') edges.push([ring[8],ring[10]]);
  if(id==='se-nova-de-coimbra'){
    add([[-24.32,59.37],[5.87,58.69],[5.87,6.16],[-24.32,6.16]]);
    add([[-17.04,59.15],[-1.42,58.79],[-1.42,55.81],[-17.04,55.81]]);
    for(const x of [-20.67,2.21]) tower(x,31.34,5.64);
  }
  return edges;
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
    // Upper drum, balusters and apex cross rest on their own roof structure.
    if(id==='igreja-sao-joao-baptista-tomar' && left[1]>18.19 &&
      part.points.every(([x,,z])=>Math.hypot(x+8.89,z-18.06)<4.21)) continue;
    if(id==='se-nova-de-coimbra' && Math.abs(left[1]-19.99)<0.001 &&
      part.points.every(([x,,z])=>Math.hypot(x+9.23,z-23.5)<6.22)) continue;
    if(id==='se-nova-de-coimbra' && left[1]>31.4 &&
      part.points.every(([x,,z])=>Math.abs(x+9.23)<0.83 && Math.abs(z-57.22)<0.19)) continue;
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

test('Capture corrections retain plaster fields, opaque casino wings and saturated vertical boards',()=>{
  const models=['igreja-da-misericordia-de-viseu','casino-da-figueira-da-foz','palheiros-da-costa-nova']
    .map(id=>createLandmark(id,{THREE,groundZ:0}));
  try {
    const [church,casino,houses]=models;
    const panels=partsFor(church).filter(p=>p.instance!==undefined && p.material==='landmark.white');
    assert.equal(panels.length,13);
    const facade=partsFor(casino);
    assert.ok(facade.some(p=>p.material==='landmark.red' && p.points.some(([,y])=>y>14)));
    for(const part of facade.filter(p=>p.material==='landmark.glass')){
      const ys=part.points.map(p=>p[1]);
      if(ys.length) assert.ok(Math.max(...ys)-Math.min(...ys)<4);
    }
    const paints=new Set();
    houses.traverse(m=>{
      if(m.material?.name!=='landmarks-centro.paint') return;
      const {color,position}=m.geometry.attributes;
      assert.equal(color.count,position.count);
      for(let i=0;i<color.count;i+=6){
        const rgb=[color.getX(i),color.getY(i),color.getZ(i)];
        if(Math.min(...rgb)>0.75) continue;
        assert.ok(Math.min(...rgb)<0.012 && Math.max(...rgb)>0.4);
        paints.add(rgb.join());
        assert.ok(position.getY(i+2)-position.getY(i)>3);
        assert.equal(position.getY(i),position.getY(i+1));
      }
    });
    assert.equal(paints.size,4);
  } finally { models.forEach(model=>disposeLandmark(model)); }
});
