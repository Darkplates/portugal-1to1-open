import { readFileSync } from 'node:fs';
import { unproject } from '../../shared/geo.js';
import { disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';
import { cast, meshes } from './w342-r26-scan.mjs';

function chapel(id,role) {
  const {points:[ring],y}=SURVEYS.get(id).find(p=>p.role===role);
  return ring.map(([x,z],i)=>{
    const [u,v]=ring[(i+1)%ring.length], dx=u-x,dz=v-z;
    return { point:[(x+u)/2,y+2.25,(z+v)/2],
      angle:Math.atan2(-dz,dx), width:Math.hypot(dx,dz) };
  }).sort((a,b)=>b.width-a.width);
}

const view = (x,y,z,angle=0) => ({point:[x,y,z],angle});
const choices={
  'convento-velho-da-arrabida':chapel('convento-velho-da-arrabida','upper-chapel'),
  'convento-da-arrabida':chapel('convento-da-arrabida','church'),
  'museu-nacional-dos-coches':[view(-69.23,11,-36.69,-1.57),view(0,6,75)],
  'pavilhao-carlos-lopes':[view(1,11,30,.64),view(14.77,14,19.87,.64)],
  'casino-estoril':[view(-14,17,74.55),view(-15.59,4.36,71.38)],
  'casa-das-historias-paula-rego':[view(-1.415,3.8,21.93)],
  'arquivo-nacional-da-torre-do-tombo':[view(-9.45,3.6,-77.23,Math.PI),view(-23,10,50.1)],
  'pavilhao-do-conhecimento':[view(-18,7.18,27.90)],
};

function cameraFor(world,scene,id,{point:[x,y,z],angle}) {
  const {frame}=scene, [te,tn]=frame.position(x,z), targetH=frame.base+y;
  const [targetLon,targetLat]=unproject(0,te,tn);
  for(const height of [1.65,3,5,8,12,16,24,30]) for(const turn of [.21,-.21,0,.4,-.4,.65,-.65,1,-1,1.3,-1.3,1.7,-1.7]) {
    for (const distance of [25,31,36,21,17]) {
      const direction=angle+turn;
      const [e,n]=frame.position(x+Math.sin(direction)*distance,z+Math.cos(direction)*distance);
      const ground=world.ground(0,e,n);
      const h=ground.h+height, [lon,lat]=unproject(0,e,n);
      const dx=te-e,dn=tn-n,dh=targetH-h;
      const camera={name:id,lat,lon,h:+h.toFixed(3),yaw:Math.atan2(-dx,dn),pitch:Math.atan2(dh,distance),
        time:15,date:'2026-06-21',weather:'clear_nortada',mode:'fly',wait:70,
        target:{lat:targetLat,lon:targetLon,h:targetH}};
      if(ground.water || checkPose(world,camera).before.bad) continue;
      const {front,back}=cast(scene,camera);
      if(!front || front.t<15 || front.t>40 || (back && back.t<front.t-.02)) continue;
      const projected=front.t/Math.hypot(distance,dh);
      let blocked=false;
      for (let t=.04;t<projected;t+=.04) {
        if(world.ground(0,e+t*dx,n+t*dn).h>h+t*dh-.15) { blocked=true; break; }
      }
      if(!blocked) return camera;
    }
  }
}

export function approaches(world) {
  const views=Object.entries(choices).map(([id,targets])=>{
    const scene=meshes(world,id);
    try {
      for(const target of targets) {
        const camera=cameraFor(world,scene,id,target);
        if (camera) return camera;
      }
      throw Error('No visible approach to '+id);
    } finally { disposeLandmark(scene.model); }
  });
  // The R25 viewpoint is inside a dedicated barrack. The original R24
  // viewpoint lies between the barracks and sees the inner curtain.
  const old=JSON.parse(readFileSync('tools/qa/cameras/polish-w342-r24.json','utf8'));
  views.push(old.find(camera=>camera.name==='forte-de-santo-antonio-da-barra'));
  return views;
}

if (import.meta.main) {
  console.log(JSON.stringify(approaches(createWorld(tileReader('data/tiles-v10'))),null,2));
}
