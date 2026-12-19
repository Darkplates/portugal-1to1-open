import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r7.json' with { type: 'json' };

// Registry height, legacy elevation limits and permanent signature boxes
// (width, bottom, finish and minimum count). Chalet doors follow local grades.
const sites={
  'chales-das-penhas-douradas':[78,-1.46,76.36741,1.06,null,'dark',7],
  'fabrica-da-vista-alegre':[30,-0.56,29.6,3.16,0.33,'dark',1],
  'farol-da-barra':[62,0,62,1.66,0.31,'glass',1],
  'mosteiro-de-lorvao':[34,0,34,3.84,0.41,'dark',1],
  'mosteiro-de-santa-cruz':[28,-0.28,28.05,4.21,0.52,'dark',1],
  'igreja-matriz-de-seia':[21,0,21,2.82,0.38,'dark',1],
};

function backingFaces(id,plans) {
  const edges=plans.flatMap(rings=>rings.flatMap(r=>r.map((a,i)=>[a,r.at(i-1)])));
  const add=loop=>loop.forEach((a,i)=>edges.push([a,loop.at(i-1)]));
  const tower=(x,z,size)=>add([[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>[x+u*size/2,z+v*size/2]));
  if(id==='mosteiro-de-lorvao'){
    add([[29.97,39.68],[48.76,39.68],[48.76,31.48],[29.97,31.48]]);
    for(const x of [26.41,52.26]) tower(x,36.57,6.16);
  }
  if(id==='igreja-matriz-de-seia') for(const x of [-8.14,7.58]) tower(x,17.59,3.86);
  return edges;
}

function checkGeometry(parts,id,survey,control) {
  const [,bottom,top,width,base,finish,min]=control;
  const plans=survey.filter(p=>p.rings).map(p=>p.rings);
  const edges=backingFaces(id,plans);
  const inside=(p,rings)=>pointInPolygon(rings,p[0],p[2]) || rings.some(r=>distance(p,r)<0.00005);
  const doors=new Set();
  const peaks=plans.map(()=>-Infinity);
  let foot=Infinity, peak=-Infinity, signatures=0, triangles=0;
  for(const part of parts){
    triangles+=part.triangles.length;
    for(const p of part.points){
      const owner=plans.findIndex(r=>inside(p,r));
      if(owner<0) assert.fail('Outside survey '+p);
      peaks[owner]=Math.max(peaks[owner],p[1]);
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
        const i=plans.findIndex((r,k)=>inside(left,r) && Math.abs(left[1]-survey[k].y-0.33)<0.001);
        assert.ok(i>=0);
        doors.add(i);
        signatures++;
      } else if(Math.abs(left[1]-base)<0.001) signatures++;
    }
    if(id==='farol-da-barra' && left[1]>6){
      const radii=part.points.map(([x,,z])=>Math.hypot(x-0.05,z-0.04));
      const y=Math.min(...part.points.map(p=>p[1]));
      if(y>56) {
        const radius=y>58 ? 1.87 : 4.39;
        assert.ok(Math.min(...radii)<radius && Math.max(...radii)>radius);
      } else {
        const radius=3.91-0.134*(y-6.75)/5.33;
        assert.ok(Math.min(...radii)<radius && Math.max(...radii)>radius);
      }
      continue;
    }
    if(id==='mosteiro-de-santa-cruz' && left[1]>24.9){
      assert.ok(part.points.every(([x,,z])=>Math.abs(x)<0.76 && Math.abs(z-17.12)<0.11));
      continue;
    }
    assert.ok(edges.some(segment=>[left,right].every(p=>Math.abs(distance(p,segment)-0.395)<0.004)),
      'Detached trim '+left+' / '+right);
  }
  if(base===null) {
    assert.equal(doors.size,7);
    const legacy=[8.60164,25.96073,14.43518,42.54148,35.14660,52.24921,76.36741,5.44];
    peaks.forEach((y,i)=>assert.ok(Math.abs(y-legacy[i])<0.002,'chalet crest '+i+' '+y));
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
