import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { project } from '../../shared/geo.js';
import cameras from '../../tools/qa/cameras/polish-w344-r5.json' with { type: 'json' };
import previous from '../../tools/qa/cameras/polish-w344-r4.json' with { type: 'json' };

// Registry height, original vertical limits, signature width, bottom, finish and count.
const sites={
  'se-da-guarda':[31,0,31,3.54,0.43,'dark',1],
  'santa-maria-maior-covilha':[22,0,22,18.61,0.54,'azulejo',1],
  'ermida-da-memoria-nazare':[6.4,0,6.4,2.22,1.07,'azulejo',1],
  'museu-de-leiria':[25,-0.21,24.97,3.41,0.56,'dark',1],
  'torre-das-cabacas':[31.4,-0.23,31.454,1.64,21.78,'dark',8],
  'igreja-da-graca-santarem':[24,0,24,4.82,0.34,'dark',1],
};

function checkGeometry(parts,id,survey,control) {
  const [,bottom,top,width,base,finish,min]=control;
  const plans=survey.map(p=>p.points??p.rings);
  const supports=plans.flat();
  const keep=id==='se-da-guarda', tower=id==='torre-das-cabacas';
  // Survey nodes divide these nearly straight portal walls in two.
  const span={'se-da-guarda':5,'ermida-da-memoria-nazare':3,'igreja-da-graca-santarem':21}[id];
  const outer=plans[0][0];
  if(span!==undefined) supports.push([outer[span],outer[(span+2)%outer.length]]);
  if(keep){
    const r=plans[0][0];
    supports.push([...r.slice(0,6),[-3.22,22.64],[-8.31,22.64],r[39]],
      [...r.slice(7,14),[10.23,22.63],[4.71,22.63]]);
  }
  if(tower) supports.push([[-4.88,3.6],[4.88,3.6],[4.88,-3.6],[-4.88,-3.6]]);
  if(id==='santa-maria-maior-covilha') supports.push([[5.19,12.46],[5.19,17.62],[10.35,17.62],[10.35,12.46]]);
  const check=p=>{
    if(!plans.some(rings=>pointInPolygon(rings,p[0],p[2]) || rings.some(r=>distance(p,r)<0.00005)))
      assert.fail('Outside survey '+p);
  };
  let foot=Infinity, peak=-Infinity, signatures=0, triangles=0;
  for(const part of parts){
    triangles+=part.triangles.length;
    for(const p of part.points){
      check(p);
      foot=Math.min(foot,p[1]);
      peak=Math.max(peak,p[1]);
    }
    for(const [a,b,c] of part.triangles){
      check(a.map((x,i)=>(x+b[i]+c[i])/3));
      for(const [u,v] of [[a,b],[b,c],[c,a]]) {
        if(Math.hypot(u[0]-v[0],u[2]-v[2])>0.5) check(u.map((x,i)=>(x+v[i])/2));
      }
    }
    if(part.instance===undefined) continue;
    const [left,,,,right]=part.points;
    const span=Math.hypot(right[0]-left[0],right[2]-left[2]);
    if(Math.abs(span-width)<0.001 && Math.abs(left[1]-base)<0.001 &&
       part.material==='landmark.'+finish) signatures++;
    if(tower && part.points.every(([,y])=>y>25.9)){
      assert.ok(part.points.every(([x,,z])=>Math.max(Math.abs(x),Math.abs(z))<1.93));
      continue;
    }
    if(id==='ermida-da-memoria-nazare' && left[1]>5.7){
      assert.ok(part.points.every(([x,,z])=>Math.hypot(x,z)<0.23));
      continue;
    }
    // Both ends must return to the same face's recessed wall.
    assert.ok(supports.some(ring=>ring.some((a,i)=>{
      const segment=[a,ring.at(i-1)];
      return [left,right].every(p=>Math.abs(distance(p,segment)-0.395)<0.03);
    })),'Detached trim '+left+' / '+right);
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

// Rasterise the model alone from the original capture. A roof hidden
// behind a full stone gable still has the right height and triangle count.
test('Joanina exposes the front hip, four columns and crown to the round 4 camera',()=>{
  const id='biblioteca-joanina', camera=previous.find(c=>c.name===id);
  const site=LANDMARKS.find(r=>r.id===id);
  const [e,n]=project(0,site.lon,site.lat), [ce,cn]=project(0,camera.lon,camera.lat);
  const angle=-site.rotationDeg*Math.PI/180;
  const {cos,sin}=Math;
  const focal=270/Math.tan(67*Math.PI/360);
  const screen=([x,y,z])=>{
    const east=e-ce+x*cos(angle)+z*sin(angle), north=n-cn+x*sin(angle)-z*cos(angle);
    const up=y-11; // Original eye height above the surveyed ground.
    const forward=north*cos(camera.yaw)-east*sin(camera.yaw);
    const depth=forward*cos(camera.pitch)+up*sin(camera.pitch);
    return [480+focal*(east*cos(camera.yaw)+north*sin(camera.yaw))/depth,
      270-focal*(up*cos(camera.pitch)-forward*sin(camera.pitch))/depth,1/depth];
  };
  const model=createLandmark(id,{THREE});
  try {
    const depth=new Float64Array(960*540), pixels=new Array(depth.length);
    for(const part of partsFor(model)) for(const tri of part.triangles){
      const [[a,b,d],[x,y,h],[u,v,k]]=tri.map(screen);
      const det=(x-a)*(v-b)-(y-b)*(u-a);
      if(Math.abs(det)<1e-8) continue;
      for(let j=Math.ceil(Math.min(b,y,v));j<=Math.max(b,y,v);j++)
        for(let i=Math.ceil(Math.min(a,x,u));i<=Math.max(a,x,u);i++){
          const s=((i-a)*(v-b)-(j-b)*(u-a))/det, t=((j-b)*(x-a)-(i-a)*(y-b))/det;
          if(s<0 || t<0 || s+t>1) continue;
          const q=d+s*(h-d)+t*(k-d), index=j*960+i;
          if(q>depth[index]) {
            depth[index]=q;
            pixels[index]=part.material;
          }
        }
    }
    const count=key=>pixels.filter(m=>m==='landmark.'+key).length;
    assert.ok(count('tile')>2200,'visible roof pixels '+count('tile'));
    // The stone crown stands proud of its shadow moulding.
    const [u,v]=screen([0,12.78,17.84]);
    const crown=Math.round(v)*960+Math.round(u);
    assert.equal(pixels[crown],'landmark.marble');
    assert.ok(Math.abs(1/depth[crown]-1/screen([0,12.78,17.84])[2])<0.08);
    for(const x of [-4.87,-3.39,3.39,4.87]){
      const [i,j]=screen([x,5,17.8]);
      const index=Math.round(j)*960+Math.round(i);
      assert.equal(pixels[index],'landmark.marble');
      assert.ok(Math.abs(1/depth[index]-1/screen([x,5,17.8])[2])<0.15);
    }
  } finally { disposeLandmark(model); }
});
