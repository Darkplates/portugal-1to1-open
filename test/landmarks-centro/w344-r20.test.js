import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import cameras from '../../tools/qa/cameras/polish-w344-r20.json' with { type: 'json' };

// Registered heights, absolute ground, measured foot and crest per preset, signed IDs.
const sites={
  'castelo-de-castelo-novo':[13,638.0901276951814,[-1.9,-1.9,-1.9,-1.9],[11.18,11.18,11.18,11.18],219475400,219475401],
  'ponte-pedro-e-ines':[12.5,16.5,[-5.97039,-5.97039,-5.96885,-5.96885],[7.63766,7.63766,7.63766,7.63766]],
  'muralhas-e-portas-de-trancoso':[26,865.024844562415,[-12.2,-12.2,-12.2,-12.2],[13.01,13.01,13.01,13.01],644447427,987634520,987634522,987634523,987634521,987634524,987634525,1098263760,1098263759],
  'roda-do-mouchao':[7,51.32408888127422,[-0.19,-0.19,-0.19,-0.19],[7,7,7,7]],
  'castelo-de-sortelha':[29,753.8046802161751,[-6.41,-6.41,-6.41,-6.41],[23.00066,23.00287,23.00043,23.00634],-10408227],
  'ermida-da-memoria-nazare':[6.4,105.25398925733691,[0,0,0,0],[6.4,6.4,6.4,6.4],151964427]
};
function contains(p) {
  // Swept walls, surveyed tower polygons and the original point envelopes.
  if(p.role==='water-wheel') return ([x,,z])=>x>=-3.701 && x<=2.94 && Math.abs(z)<=2.211;
  if(p.role==='town-gate'||p.role==='trancoso-gate'){
    const a=p.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    return ([x,,z])=>Math.abs((x-p.x)*c+(z-p.z)*s)<=(p.w||7.06)/2+.001 &&
      Math.abs((z-p.z)*c-(x-p.x)*s)<=(p.d||4.5)/2+.001;
  }
  const polygon=p.rings, path=polygon?null:p.path;
  const lines=path?[path]:polygon.map(ring=>[...ring,ring[0]].map(([x,z])=>[x,0,z]));
  const pieces=lines.flatMap(line=>line.slice(1).map(([x,,z],i)=>{
    const [a,,b]=line[i], dx=x-a,dz=z-b;
    return {a,b,dx,dz,length:dx*dx+dz*dz};
  }));
  const width=p.role==='medieval-wall'?.975:p.role==='wall'?1.1:0;
  let length=0;
  for(const piece of pieces){
    piece.start=length;
    length+=Math.sqrt(piece.length);
  }
  return ([x,,z])=>{
    if(polygon && pointInPolygon(polygon,x,z)) return true;
    for(const {a,b,dx,dz,length:len,start} of pieces){
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/len));
      // Four metre crossing with a widened, eight metre central plaza.
      const station=(start+t*Math.sqrt(len))/length;
      const half=p.role==='footbridge' ? 2.08+2*Math.max(0,1-Math.abs(station-.49)*11) : width;
      if((x-a-dx*t)**2+(z-b-dz*t)**2<=(half+.0001)**2) return true;
    }
    return false;
  };
}

function checkGeometry(parts,id,survey,control,level) {
  const shapes=survey.filter(p=>p.role!=='reference').map(contains);
  let min=Infinity,max=-Infinity,tris=0;
  for(const part of parts){
    tris+=part.triangles.length;
    for(const [a,b,c] of part.triangles){
      const centre=a.map((v,k)=>(v+b[k]+c[k])/3);
      const samples=[a,b,c,centre];
      for(const [u,v] of [[a,b],[b,c],[c,a]]) samples.push(u.map((x,k)=>(x+v[k])/2));
      if(!shapes.some(f=>samples.every(f))) assert.fail('Crosses survey '+id+' '+JSON.stringify(samples.filter(q=>!shapes.some(f=>f(q)))));
    }
    for(const q of part.points){
      if(!shapes.some(f=>f(q))) assert.fail('Outside '+id+' '+q);
      min=Math.min(min,q[1]);
      max=Math.max(max,q[1]);
    }
  }
  assert.ok(Math.abs(min-control[2][level])<.002 && Math.abs(max-control[3][level])<.002,'vertical limits '+[min,max]);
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
    for (const [level,quality] of ['low','medium','high','ultra'].entries()) {
      const ctx={THREE,groundZ:control[1],settings:{quality}};
      const model=createLandmark(id,ctx), copy=createLandmark(id,ctx);
      try {
        assert.equal(digest(model),digest(copy));
        const count=checkGeometry(partsFor(model),id,survey,control,level);
        assert.ok(count>=previous && count<=(record.kind==='set'?44000:16000),quality+" "+count);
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
            const visible=checkGeometry(partsFor(model),id,survey,control,level);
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
