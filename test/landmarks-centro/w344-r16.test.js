import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r16.json' with { type: 'json' };

import { tileReader } from '../../tools/qa/pose/world.mjs';
import { matchLandmark } from '../../pipeline/bake/inputs.js';
import { existsSync } from 'node:fs';

// Registry height above the anchor, foundation, roof and replacement ID.
const sites={
  'biblioteca-universidade-aveiro': [16.2,-0.33,16.2,506437297],
  'coliseu-figueirense': [12.5,-1.35,12.5,-2325369],
  'pousada-serra-da-estrela': [20.5,-7.57,20.5,1368344373],
  'palacio-da-quinta-da-cardiga': [16,-4.82,16,-11145654],
  'anfiteatro-romano-de-bobadela': [3,-0.56,3,-10187568],
  'praca-de-touros-da-nazare': [10.6,-2.78,10.6,-13369966],
};

test('replacement IDs resolve against the decoded v10 L0 cells',
  {skip:!existsSync('data/tiles-v10/0')},()=>{
    const read=tileReader('data/tiles-v10');
    const cells=[[-88,209],[-122,105],[99,135],[-54,-49],[39,150],[-158,-13]];
    for(const [i,[id,[,,,osm]]] of Object.entries(sites).entries()){
      const building=read(0,...cells[i]).buildings.find(b=>b.id===osm);
      assert.ok(building,id);
      assert.equal(matchLandmark(LANDMARKS,0,building),id);
    }
  });

function checkGeometry(parts,id,survey,control) {
  const [,bottom,top]=control;
  const plans=survey.map(p=>p.rings);
  const inside=(p,rings)=>pointInPolygon(rings,p[0],p[2]) || rings.some(r=>distance(p,r)<0.00005);
  let foot=Infinity, peak=-Infinity, triangles=0;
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
  }
  assert.ok(Math.abs(foot-bottom)<0.002 && Math.abs(peak-top)<0.002,'vertical limits '+[foot,peak]);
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
  test(id+' keeps its own plan, height and deterministic LODs',()=>{
    const record=LANDMARKS.find(r=>r.id===id);
    assert.equal(record.heightM,control[0]);
    assert.deepEqual(record.osmIds,[control[3]]);
    assert.equal(cameras.filter(c=>c.name===id).length,1);
    const survey=getLandmarkParts(id);
    // The palace has two courtyards. All three arenas have open centres.
    const expectedRings={
      'coliseu-figueirense':2,'palacio-da-quinta-da-cardiga':3,
      'anfiteatro-romano-de-bobadela':2,'praca-de-touros-da-nazare':2,
    };
    assert.equal(survey[0].rings.length,expectedRings[id]??1);
    const before=JSON.stringify(survey);
    let previous=0;
    for (const [level,quality] of ['low','medium','high','ultra'].entries()) {
      const ctx={THREE,groundZ:record.groundM,settings:{quality}};
      const model=createLandmark(id,ctx), copy=createLandmark(id,ctx);
      try {
        assert.equal(digest(model),digest(copy));
        const count=checkGeometry(partsFor(model),id,survey,control);
        assert.ok(count>=previous && count<=[12000,20000,32000,44000][level],quality+" "+count);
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
