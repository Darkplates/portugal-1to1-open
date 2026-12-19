import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r4.json' with { type: 'json' };

// Legacy elevation limits and a permanent signature per building
// [width, base above datum, finish, minimum occurrences].
const sites = {
  'capela-de-sao-goncalinho':[0,11,[2.14,0.24,'dark',1]],
  'se-de-aveiro':[0.01,30.01,[8.12,6.61,'lioz',1],[[10.52,10.24,6.13]]],
  'antiga-estacao-de-aveiro':[0.02,12.02,[5.22,4.32,'azulejo',1]],
  'casa-dos-patudos':[-0.63,17,[2.71,0.44,'sage',5],[[-12.975,-1.1045,5.55]]],
  'biblioteca-joanina':[0,18,[11.81,9.14,'marble',1]],
  'igreja-da-misericordia-de-viseu':[-2.44,25,[1.94,17.24,'dark',8],[[-7.64,10.55,5.96],[12.76,10.55,5.96]]],
};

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

function checkGeometry(parts,id,survey,control) {
  const [bottom,top,[width,base,finish,min],towers=[]]=control;
  const rings=survey.points??survey.rings;
  const supports=[...rings,...towers.map(([x,z,size])=>
    [[-1,-1],[-1,1],[1,1],[1,-1]].map(([a,b])=>[x+a*size/2,z+b*size/2]))];
  const check=p=>{
    if (!pointInPolygon(rings,p[0],p[2]) && distance(p,rings[0])>0.00005)
      assert.fail('Outside survey '+p);
  };
  if(id==='capela-de-sao-goncalinho')
    assert.ok(parts.some(p=>p.material==='landmark.azulejo' && p.points.some(([,y])=>y>9)));
  let foot=Infinity, peak=-Infinity, signatures=0, triangles=0;
  for (const part of parts) {
    triangles+=part.triangles.length;
    for (const p of part.points) {
      check(p);
      foot=Math.min(foot,p[1]);
      peak=Math.max(peak,p[1]);
    }
    for (const [a,b,c] of part.triangles) {
      check(a.map((x,i)=>(x+b[i]+c[i])/3));
      for(const [u,v] of [[a,b],[b,c],[c,a]]) {
        if(Math.hypot(u[0]-v[0],u[2]-v[2])>0.5) check(u.map((x,i)=>(x+v[i])/2));
      }
    }
    if(part.instance===undefined) continue;
    const [left,,,,right]=part.points;
    const span=Math.hypot(right[0]-left[0],right[2]-left[2]);
    if(Math.abs(span-width)<0.001 && Math.abs(left[1]-survey.y-base)<0.001 &&
       part.material==='landmark.'+finish) signatures++;
    if(id==='capela-de-sao-goncalinho' && left[1]>9) {
      assert.ok(part.points.every(([x,,z])=>Math.hypot(x,z)<0.35));
      continue;
    }
    const portal=id==='biblioteca-joanina' && left[2]>16 && right[2]>16 && Math.abs(left[0]-right[0])>0.01;
    const faces=portal ? [[rings[0][2],rings[0][4]]] : supports;
    const gallery = id==='casa-dos-patudos' && [left,right].every(p=>
      Math.abs(distance(p,[rings[0][2],rings[0][3]])-1.035)<0.03);
    assert.ok(gallery || faces.some(ring=>[left,right].every(p=>Math.abs(distance(p,ring)-(portal ? 0.955 : 0.395))<0.03)),
      'Detached trim '+left+' / '+right);
  }
  assert.ok(Math.abs(foot-bottom)<0.002 && Math.abs(peak-top)<0.002,'vertical limits '+[foot,peak]);
  assert.ok(signatures>=min,'signature '+finish+' '+signatures);
  return triangles;
}

for (const [id,control] of Object.entries(sites)) {
  test(id+' keeps its own plan, attachments, height and deterministic LODs',()=>{
    const record=LANDMARKS.find(r=>r.id===id);
    assert.equal(record.heightM,Math.round(control[1]));
    assert.equal(cameras.filter(c=>c.name===id).length,1);
    const survey=getLandmarkParts(id)[0];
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
    assert.equal(JSON.stringify(getLandmarkParts(id)[0]),before);
  });
}
