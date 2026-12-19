import { project, unproject } from '../../shared/geo.js';
import { LANDMARKS, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';
import { cast, meshes } from './w342-r26-scan.mjs';

export const choices = {
  'palacio-das-necessidades': [[7,9,0,81],8.98,.11,'lioz'],
  'mosteiro-de-odivelas': [[1],15.64,.16,'lioz'],
  'museu-nacional-de-historia-natural-e-da-ciencia': [[2,3],13.56,.14,'lioz'],
  'planetario-de-marinha': [[2,3,1,4,0,5,6,8,9,10,11,12],6.92,.22,'concrete'],
  'casino-lisboa': [[10],18.81,.24,'silver'],
  'palacio-do-grilo': [[20,22],11.55,.15,'lioz'],
  'gare-maritima-da-rocha-do-conde-de-obidos': [[33],5.94,.22,'silver'],
  'atrium-saldanha': [[30,29,28,33,25],11.11,.13,'silver'],
};

export function framing(world,scene,record,view) {
  const [e,n]=project(0,view.lon,view.lat);
  const target={id:record.id,osmIds:record.osmIds};
  let visible=0,neighbours=0;
  for(const a of [-.14,0,.14]) for(const b of [-.10,0,.10]) {
    const {front}=cast(scene,view,a,b);
    const yaw=view.yaw+a,pitch=view.pitch+b,span=front?.t??45;
    const dx=-span*Math.cos(pitch)*Math.sin(yaw);
    const dn=span*Math.cos(pitch)*Math.cos(yaw);
    const dh=span*Math.sin(pitch);
    if(world.blocked(0,e,n,view.h,dx,dn,dh,target,true)) neighbours++;
    else if(front && front.t<65 && !world.blocked(0,e,n,view.h,dx,dn,dh,target)) visible++;
  }
  return {visible,neighbours};
}

function cameraFor(world,scene,record) {
  const ring=record.id==='mosteiro-de-odivelas'
    ? [[-7.65,68.15],[-7.65,91.74],[56.9,91.74],[56.9,68.15]]
    : SURVEYS.get(record.id)[0].points[0];
  const [edges,y,depth,material]=choices[record.id];
  for(const edge of edges) {
    const [x,z]=ring[edge],[u,v]=ring[(edge+1)%ring.length];
    const w=Math.hypot(u-x,v-z),c=(u-x)/w,s=(v-z)/w;
    for(const f of [.5,.42,.58]) {
      const px=x+(u-x)*f+s*depth,pz=z+(v-z)*f-c*depth;
      const [te,tn]=scene.frame.position(px,pz), targetH=scene.frame.base+y;
      const [lonTarget,latTarget]=unproject(0,te,tn);
      for(const height of [1.65,3,5,8,12,16,20,24,30]) for(const turn of [.16,-.16,0,.4,-.4,.65,-.65,1,-1,1.3,-1.3]) {
        for(const d of [23,27,31,37,18,15.2]) {
          const direction=Math.atan2(-s,c)+turn;
          const [e,n]=scene.frame.position(px+Math.sin(direction)*d,pz+Math.cos(direction)*d);
          const ground=world.ground(0,e,n);
          const h=ground.h+height,[lon,lat]=unproject(0,e,n),dx=te-e,dn=tn-n,dh=targetH-h;
          const view={name:record.id,lat,lon,h:+h.toFixed(3),yaw:Math.atan2(-dx,dn),pitch:Math.atan2(dh,d),
            time:15,date:'2026-06-21',weather:'clear_nortada',mode:'fly',wait:70,
            target:{lat:latTarget,lon:lonTarget,h:targetH}};
          if(ground.water || checkPose(world,view).before.bad) continue;
          const {front,back}=cast(scene,view);
          if(!front || front.material!=='landmark.'+material || front.t<15 || front.t>40 ||
             (back && back.t<front.t-.02) || Math.abs(front.t-Math.hypot(d,dh))>.72) continue;
          const grid=framing(world,scene,record,view);
          if(grid.visible>=7 && !grid.neighbours) return view;
        }
      }
    }
  }
}

export function approaches(world) {
  return Object.keys(choices).map(id=>{
    const scene=meshes(world,id),record=LANDMARKS.find(row=>row.id===id);
    try {
      const view=cameraFor(world,scene,record);
      if(!view) throw Error('No clear framing for '+id);
      return view;
    } finally { disposeLandmark(scene.model); }
  });
}

if(import.meta.main) {
  const v10=createWorld(tileReader('data/tiles-v10'));
  console.log(JSON.stringify(approaches(v10),null,2));
}
