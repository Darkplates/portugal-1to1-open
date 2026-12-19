import { writeFileSync } from 'node:fs';
import { unproject } from '../../shared/geo.js';
import { plans } from '../../client/landmarks/sul/w345-plans.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { approach } from './w345-r26-cameras.mjs';
import { visibility } from './w345-checks.mjs';

export const views = [
  ['cine-teatro-curvo-semedo',2,.50,6.6],
  ['praca-de-touros-de-beja',4,.50,4.0],
  ['santa-maria-da-devesa',1,.50,6.3],
  ['museu-da-tapecaria-de-portalegre',3,.58,4.05],
  ['se-catedral-de-beja',5,.50,5.9],
  ['matriz-de-santa-barbara-de-nexe',0,.47,8.0],
  ['sao-sebastiao-de-lagos',1,.29,5.7],
  ['matriz-de-olhao',0,.50,7.6],
];

function facade([id,edge,fraction,y]) {
  const ring=plans[id].parts.main.rings[0];
  const a=ring[edge], b=ring[(edge+1)%ring.length];
  const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
  const winding=Math.sign(ring.reduce((area,[x,z],i)=>{
    const [u,v]=ring[(i+1)%ring.length];
    return area+x*v-z*u;
  },0));
  return {x:a[0]+dx*fraction,z:a[1]+dz*fraction,y,nx:winding*dz/length,nz:-winding*dx/length};
}

export function subjectPixels(camera,parts,base,[id]) {
  const scratch=[[id,0,0,camera.target.h-base,0,0,0,'-r27']];
  const stone=new Set(parts.filter(p=>/\.(lioz|ochre|granite|dark)$/.test(p.material)));
  return [
    visibility(id,parts,new Set(parts),0,scratch,[camera],'')[0],
    visibility(id,parts,stone,0,scratch,[camera],'')[0],
  ];
}

export function clearFront(world,camera,frame,view) {
  const {x,z,y,nx,nz}=facade(view);
  for (const offset of [-1.25,1.25]) {
    const [e,n]=frame.world(x+.26*nx+offset*nz,z+.26*nz-offset*nx);
    const [lon,lat]=unproject(0,e,n);
    const target={lon,lat,h:frame.base+y};
    if(checkPose(world,{...camera,target}).before.bad) return false;
  }
  return true;
}

if(import.meta.main) {
  const world=createWorld(tileReader('data/tiles-v10'));
  const poses=views.map(view=>{
    const narrow=view[0]==='museu-da-tapecaria-de-portalegre';
    return approach(world,view,{
      ...(narrow && {min:8,max:24,ranges:[14,11,17,9,21,24,28,34]}),
      locate:facade,suffix:'-r27',
      accept:(camera,parts,frame)=>{
        if (!clearFront(world,camera,frame,view)) return false;
        const [model,features]=subjectPixels(camera,parts,frame.base,view);
        return model>=900 && features>=140;
      },
    });
  });
  writeFileSync(process.argv[2],JSON.stringify(poses,null,2)+'\n',{flag:'wx'});
}
