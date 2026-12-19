import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { legacy14, belmonteInterior, terminus } from '../../client/landmarks/centro/w344-legacy14.js';
import { withRanges } from '../../client/landmarks/centro/w344-faces.js';
import { CentroBuilder } from '../../client/landmarks/centro/geometry.js';
import { centroMaterials } from '../../client/landmarks/centro/materials.js';

// Original registry height and whole-site extrema. Restrict individual
// footprint checks to the polygons replaced by this round.
const sites={
  'porta-romana-de-idanha-a-velha':[7.7,-0.48,7.21,'roman-gate'],
  'castelo-de-belmonte':[17,-2.49,14.38,'belmonte-wall'],
  'fortaleza-de-almeida':[33,-17.62,14.8751,'almeida-gate'],
  'ascensor-da-nazare':[97,-100.95,-3.95,'lower-station','upper-station'],
  'castelo-de-leiria':[60,-37.58,23.02,'leiria-palace'],
  // The peak belongs to an unchanged wall with quality-dependent tessellation.
  'castelo-de-sortelha':[29,-6.41,[23.00066,23.00287,23.00043,23.00634],'keep'],
};

function checkGeometry(parts,survey) {
  const plans=survey.map(p=>p.rings);
  const inside=(p,rings)=>pointInPolygon(rings,p[0],p[2]) || rings.some(r=>distance(p,r)<0.00005);
  let triangles=0;
  for(const part of parts){
    triangles+=part.triangles.length;
    for(const p of part.points){
      const owner=plans.findIndex(r=>inside(p,r));
      if(owner<0) assert.fail('Outside survey '+p);
    }
    for(const [a,b,c] of part.triangles){
      const samples=[a,b,c,a.map((x,i)=>(x+b[i]+c[i])/3)];
      for(const [u,v] of [[a,b],[b,c],[c,a]]) {
        if(Math.hypot(u[0]-v[0],u[2]-v[2])>0.5) samples.push(u.map((x,i)=>(x+v[i])/2));
      }
      if(!plans.some(r=>samples.every(p=>inside(p,r)))) assert.fail('Crosses building or court '+[a,b,c]);
    }
  }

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


    const survey=getLandmarkParts(id);
    const before=JSON.stringify(survey);
    let previous=0;
    for (const [level,quality] of ['low','medium','high','ultra'].entries()) {
      const ctx={THREE,groundZ:record.groundM,settings:{quality}};
      const model=createLandmark(id,ctx), copy=createLandmark(id,ctx);
      try {
        assert.equal(digest(model),digest(copy));
        const vertices=partsFor(model).flatMap(p=>p.points.map(v=>v[1]));
        const foot=Math.min(...vertices),peak=Math.max(...vertices);
        const top=Array.isArray(control[2])?control[2][level]:control[2];
        assert.ok(Math.abs(foot-control[1])<0.002 && Math.abs(peak-top)<0.002,'vertical limits '+[foot,peak]);
        let count=0;
        for(const p of survey.filter(p=>control.slice(3).includes(p.role))){
          const materials=centroMaterials(id,ctx,level,record.palette);
          const g=new CentroBuilder(THREE,materials,id,level);
          let rings=p.rings;
          if(p.role==='belmonte-wall'){
            rings=[p.path.slice(0,-1).map(([x,,z])=>[x,z])];
            withRanges(belmonteInterior)(g,p);
          }else if(p.role.endsWith('-station')){
            withRanges(terminus)(g,p);
          }else{
            // The point-only Roman gate uses its original twin drum envelope.
            if(p.role==='roman-gate') rings=[[[-6.86,-2.72],[-6.86,1.84],[6.86,1.84],[6.86,-2.72]]];
            legacy14({},{})[id](g,[p]);
          }
          const assembly=g.finish();
          try { count+=checkGeometry(partsFor(assembly),[{rings}]); }
          finally { disposeLandmark(assembly); }
        }
        assert.ok(count>0 && count>=previous && count<=[12000,20000,32000,44000][level],quality+" "+count);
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
            const visible=partsFor(model).reduce((sum,p)=>sum+p.triangles.length,0);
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
