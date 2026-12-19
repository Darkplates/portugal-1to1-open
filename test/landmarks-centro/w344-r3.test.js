import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r3.json' with { type: 'json' };

// Peak above part datum, signature box width, bottom, material and minimum count.
const sites = {
  'antiga-capitania-de-aveiro':[16,0.83,-0.55,'granite',6],
  'mosteiro-santa-clara-a-velha':[18,3.2,0.34,'dark',1],
  'museu-do-caramulo':[13,4.99,4.83,'granite',1],
  'igreja-matriz-de-valega':[24,14.91,0.69,'polychrome',1],
  'museu-da-ceramica-caldas':[15,3.98,4.1,'tile',2],
  'igreja-de-sao-joao-de-alporao':[14,1.72,0.31,'dark',1],
  'torre-de-menagem-da-guarda':[14,1.36,0.93,'dark',1],
};

function distance([x,z], ring) {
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
  const [height,width,base,material,minimum]=control;
  const rings=survey.points??survey.rings;
  const caramulo=id==='museu-do-caramulo';
  const supports=[...rings];
  if (id==='museu-da-ceramica-caldas') supports.push([[-8.75,-1.25],[-8.75,4.25],[-3.25,4.25],[-3.25,-1.25]]);
  if (id==='igreja-matriz-de-valega') supports.push([[-5.68,17.62],[-5.68,22.75]]);
  const covered=([x,z],ring)=>pointInPolygon([ring],x,z)||distance([x,z],ring)<0.00005;
  const contains=p=>caramulo
    ? (covered(p,rings[0]) && (!pointInPolygon([rings[1]],...p) || distance(p,rings[1])<0.00005)) || covered(p,rings[2])
    : covered(p,rings[0]);
  let peak=-Infinity, foot=Infinity, signatures=0, triangles=0;
  for (const part of parts) {
    triangles+=part.triangles.length;
    for (const [x,y,z] of part.points) {
      if (!contains([x,z])) assert.fail('Vertex outside surveyed walls: '+[x,y,z]);
      peak=Math.max(peak,y);
      foot=Math.min(foot,y);
    }
    if (part.instance===undefined) {
      for (const [p,q,r] of part.triangles) {
        const centre=[0,2].map(k=>(p[k]+q[k]+r[k])/3);
        if (!contains(centre)) assert.fail('Triangle over a void: '+centre);
      }
      continue;
    }
    const [left,,,,right]=part.points;
    const span=Math.hypot(right[0]-left[0],right[2]-left[2]);
    if (Math.abs(span-width)<0.001 && Math.abs(left[1]-survey.y-base)<0.001 &&
        part.material==='landmark.'+material) signatures++;
    // The full-depth tide mill supports run across the canal. All other
    // instances must be rooted at the recessed backing of their own face.
    if (id==='antiga-capitania-de-aveiro' && left[1]<3.15) {
      assert.ok(Math.abs(left[2])>7 && part.points[1][2]>7);
      continue;
    }
    assert.ok(supports.some(ring=>[left,right].every(([x,,z])=>
      Math.abs(distance([x,z],ring)-0.395)<0.027)), 'Detached relief '+left+' / '+right);
  }
  const crest=id==='torre-de-menagem-da-guarda' ? 13.9 : height;
  assert.ok(Math.abs(peak-survey.y-crest)<0.002,'peak '+peak);
  const oldFoot={
    'antiga-capitania-de-aveiro':-0.55,'mosteiro-santa-clara-a-velha':-0.13,
    'museu-do-caramulo':-1.53,'igreja-matriz-de-valega':-0.77,
    'museu-da-ceramica-caldas':-1.70,'igreja-de-sao-joao-de-alporao':-0.78,
    'torre-de-menagem-da-guarda':-1.76,
  };
  assert.ok(Math.abs(foot-oldFoot[id])<0.002,'foot '+foot);
  assert.ok(signatures>=minimum,'missing signature '+material+' '+width);
  return triangles;
}

for (const [id,control] of Object.entries(sites)) {
  test(id+' keeps its own plan, attachments, height and deterministic LODs',()=>{
    const record=LANDMARKS.find(r=>r.id===id);
    assert.equal(record.heightM,control[0]);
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
