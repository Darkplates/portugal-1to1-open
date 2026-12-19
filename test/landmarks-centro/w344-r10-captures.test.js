import test from 'node:test';
import assert from 'node:assert/strict';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, getLandmarkParts } from '../../client/landmarks/centro/index.js';

// Perspective depth buffer at the centre of each front, 1920 x 1080,
// vertical FOV 67 degrees. Include the gable, trim and foundation.
function coverage(p,parts,colors){
  const ring=p.rings[0], i=p.id===544549462?3:0;
  const [x,z]=ring[i], [u,v]=ring[(i+1)%ring.length];
  const w=Math.hypot(u-x,v-z), c=(u-x)/w, s=(v-z)/w;
  const focal=540/Math.tan(67*Math.PI/360);
  const W=2*Math.floor(w*focal/100), H=180, buffer=new Float64Array(W*H);
  const paint=new Uint8Array(W*H);
  function project([a,y,b]){
    const dx=a-(x+u)/2,dz=b-(z+v)/2;
    const d=50+s*dx-c*dz;
    return [W/2+(c*dx+s*dz)*focal/d,H/2+(y-p.y-p.h/2)*focal/d,1/d];
  }
  for(const part of parts){
    const boards=part.material==='landmarks-centro.paint';
    for(const [j,face] of part.triangles.entries()){
      const [[a,b,d],[e,f,g],[h,k,l]]=face.map(project);
      const area=(f-k)*(a-h)+(h-e)*(b-k);
      if(Math.abs(area)<1e-8) continue;
      const label=boards?(Math.min(colors.getX(3*j),colors.getY(3*j),colors.getZ(3*j))<0.1?3:2):
        part.material==='landmark.tile'?0:1;
      for(let y=Math.max(0,Math.floor(Math.min(b,f,k)));y<Math.min(H,Math.max(b,f,k));y++){
        for(let x=Math.max(0,Math.floor(Math.min(a,e,h)));x<Math.min(W,Math.max(a,e,h));x++){
          const r=((f-k)*(x+0.5-h)+(h-e)*(y+0.5-k))/area;
          const t=((k-b)*(x+0.5-h)+(a-h)*(y+0.5-k))/area;
          if(r<0 || t<0 || r+t>1) continue;
          const inverse=r*d+t*g+(1-r-t)*l, index=y*W+x;
          if(inverse>buffer[index] && inverse>=1/51 && inverse<=1/49){
            buffer[index]=inverse;
            paint[index]=label;
          }
        }
      }
    }
  }
  return [paint.filter(v=>v>0).length,paint.filter(v=>v>=2).length,paint.filter(v=>v===3).length];
}

test('Costa Nova boards dominate each facade at 50 m',t=>{
  const id='palheiros-da-costa-nova', model=createLandmark(id,{THREE,settings:{quality:'high'}});
  try {
    let colors;
    model.traverse(o=>{ if(o.material?.name==='landmarks-centro.paint') colors=o.geometry.attributes.color; });
    const parts=partsFor(model), sums=[0,0,0];
    for(const p of getLandmarkParts(id)){
      const row=coverage(p,parts,colors);
      const [total,boards,colour]=row;
      row.forEach((v,j)=>sums[j]+=v);
      t.diagnostic([p.id,total,boards,colour].join(' '));
      assert.ok(total>4000 && boards/total>0.8 && colour/total>0.34);
    }
    t.diagnostic('Facade / boards / saturated pixels '+sums);
  } finally { disposeLandmark(model); }
});

test('Casino has a light panel screen above its street entrances',()=>{
  const model=createLandmark('casino-da-figueira-da-foz',{THREE});
  try {
    const parts=partsFor(model);
    assert.ok(parts.some(p=>p.material==='landmarks-centro.casinoPanel' && p.points.some(([,y])=>y>12)));
    for(const p of parts.filter(p=>p.material==='landmark.glass')) assert.ok(p.points.every(([,y])=>y<4.2));
  } finally { disposeLandmark(model); }
});
