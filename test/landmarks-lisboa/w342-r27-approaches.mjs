import { unproject } from '../../shared/geo.js';
import { disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';
import { cast, meshes } from './w342-r26-scan.mjs';

function face(id, part, indices, height, station, depth, keys) {
  const ring=SURVEYS.get(id)[part].points[0];
  return indices.map(i=>{
    const [x,z]=ring[i], [u,v]=ring[(i+1)%ring.length], w=Math.hypot(u-x,v-z);
    const c=(u-x)/w, s=(v-z)/w;
    const offset=station(w,i);
    return {
      point:[x+c*offset+s*depth,height,z+s*offset-c*depth],
      angle:Math.atan2(-s,c),
      materials:keys.split(' ').map(key=>'landmark.'+key),
    };
  });
}

const mid=w=>w/2;
const alvalade='estadio-jose-alvalade';
const stadiumEdges=SURVEYS.get(alvalade)[0].points[0].map((p,i,r)=>
  i%4===0 && Math.hypot(p[0]-r[(i+1)%r.length][0],p[1]-r[(i+1)%r.length][1])>3.5 ? i : null)
  .filter(i=>i!==null);
export const choices={
  'palacio-de-mafra':face('palacio-de-mafra',0,[19,18,30,31,16,15,28,21,29],16.25,mid,.17,'marble'),
  'praca-do-bocage':face('praca-do-bocage',0,[8,7],3.05,(w,i)=>w/2+(i===8 ? 2 : 1.75)+.87,.11,'lioz'),
  'fundacao-champalimaud':face('fundacao-champalimaud',1,[2],7.55,mid,1.22,'glass'),
  gulbenkian:face('gulbenkian',2,[14,19],6.34,mid,1.91,'wood'),
  'pavilhao-de-portugal':face('pavilhao-de-portugal',1,[13],10.31,mid,.18,'iron'),
  'mae-de-agua-das-amoreiras':face('mae-de-agua-das-amoreiras',0,[10],13.12,mid,.25,'lioz'),
  'igreja-de-sao-domingos':face('igreja-de-sao-domingos',0,[17],19.78,w=>w/2+.67,.073,'lioz'),
  [alvalade]:face(alvalade,0,stadiumEdges,5.84,mid,.24,'iron'),
};

function cameraFor(world,scene,id,{point:[x,y,z],angle,materials}) {
  const {frame}=scene, [te,tn]=frame.position(x,z), targetH=frame.base+y;
  const [targetLon,targetLat]=unproject(0,te,tn);
  for(const height of [1.65,3,5,8,12,16,20,24,30]) for(const turn of [.21,-.21,0,.4,-.4,.65,-.65,1,-1,1.3,-1.3]) {
    for (const distance of [25,31,35,21,17]) {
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
      if(!front || !materials.includes(front.material) || front.t<15 || front.t>40 ||
         (back && back.t<front.t-.02)) continue;
      const targetDistance=Math.hypot(distance,dh);
      if(Math.abs(front.t-targetDistance)>.75) continue;
      const projected=front.t/targetDistance;
      let blocked=false;
      for(let t=.04;t<projected;t+=.04) {
        if(world.ground(0,e+t*dx,n+t*dn).h>h+t*dh-.15) { blocked=true; break; }
      }
      if(!blocked) return camera;
    }
  }
}

export function approaches(world) {
  return Object.entries(choices).map(([id,targets])=>{
    const scene=meshes(world,id);
    try {
      for(const target of targets) {
        const camera=cameraFor(world,scene,id,target);
        if(camera) return camera;
      }
      throw Error('No visible approach to the worked face of '+id);
    } finally { disposeLandmark(scene.model); }
  });
}

if(import.meta.main) {
  console.log(JSON.stringify(approaches(createWorld(tileReader('data/tiles-v10'))),null,2));
}
