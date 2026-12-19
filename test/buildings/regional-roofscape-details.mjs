import { buildBuildings } from '../../client/buildings/build.js';
import { surveyPlaces } from '../../client/buildings/regional-roofscapes.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { tileOf, unproject } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const colors={granary:0x998365,stair:0x938776,solar:0xa9a092};
const linear=c=>Math.round(255*(c<=10 ? c/255/12.92 : ((c/255+.055)/1.055)**2.4));
const tones=Object.fromEntries(Object.entries(colors).map(([name,value])=>[name,
  [value>>16,value>>8&255,value&255].map(linear)]));

export const granaryCamera = {
  name:'guimaraes-outskirts-granary',
  lon:-8.301240915927712,
  lat:41.43635470953772,
  h:200.97517452826608,
  yaw:1.5707963267948966,
  pitch:-.04586403671963627,
  mode:'fly',
  time:11,
  wait:50,
  date:'2026-06-14',
  weather:'clear',
};

export function auditDetails(read) {
  const cache = new Map(), world=createWorld(read);
  const get=(x,y)=>{
    const key=`${x}/${y}`;
    if (!cache.has(key)) {
      const tile=read(0,x,y);
      cache.set(key,tile && styleRuralBuildings(tile));
    }
    return cache.get(key);
  };
  const rows=[];
  const audited=new Set();
  for (const place of surveyPlaces.filter(p=>!p.metro)) {
    const [tx,ty]=tileOf(0,place.e,place.n);
    for (let x=tx-2;x<=tx+2;x++) for (let y=ty-2;y<=ty+2;y++) {
      const tile=get(x,y);
      if (!tile || audited.has(tile)) continue;
      audited.add(tile);
      const neighbours=[-1,0,1].flatMap(a=>[-1,0,1].filter(b=>a||b).map(b=>get(x+a,y+b))).filter(Boolean);
      const found=[];
      const meshes=buildBuildings(tile,{quality:'high',detail:1,neighbours,
        onGeometry(b,key,start,end) {
          if (key==='bld.roof.tile' && b.caop?.municipalityCode===place.code)
            found.push({b,start,end});
        }});
      const roof=meshes.find(m=>m.key==='bld.roof.tile');
      if (!roof) continue;
      for (const {b,start,end} of found) {
        const points=new Map();
        for (const v of new Set(roof.indices.subarray(start,end))) {
          for (const [kind,rgb] of Object.entries(tones)) {
            if (!rgb.every((c,j)=>c===roof.colors[3*v+j])) continue;
            const p=points.get(kind) ?? [];
            p.push([tile.originX+roof.positions[3*v],tile.originY-roof.positions[3*v+2],roof.positions[3*v+1]]);
            points.set(kind,p);
          }
        }
        for (const [kind,p] of points) {
          // Other fixtures may share a byte colour. These signatures
          // require the attachment's extent and elevation as well.
          const bounds=[0,1,2].map(axis=>[Math.min(...p.map(v=>v[axis])),Math.max(...p.map(v=>v[axis]))]);
          const [east,north,z]=bounds.map(([a,c])=>(a+c)*.5);
          const span=bounds.map(([a,c])=>c-a);
          if (kind==='granary' && (span[2]<.9||span[2]>1.1||z-b.groundZ>4) ||
              kind==='solar' && (span[2]<.5||span[2]>.55) ||
              kind==='stair' && (span[2]<1.4||span[2]>3.6)) continue;
          const h=kind==='granary' ? z+.23 : z;
          const views=[];
          for (const depth of [12,16,20,25]) for (let index=0;index<24;index++) {
            const angle=index*Math.PI/12,e=east+depth*Math.cos(angle),n=north+depth*Math.sin(angle);
            const {h:ground,water}=world.ground(0,e,n), cameraH=ground+1.77;
            if (water || world.blocked(0,e,n,cameraH,east-e,north-n,h-cameraH,true)) continue;
            const [lon,lat]=unproject(0,e,n);
            const pose={name:`${place.name}-${kind}`,lon,lat,h:cameraH,
              yaw:Math.atan2(e-east,north-n),pitch:Math.atan2(h-cameraH,depth),
              mode:'fly',time:11,wait:50,date:'2026-06-14',weather:'clear'};
            if (!checkPose(world,pose).before.bad) views.push(pose);
          }
          rows.push({place:place.name,kind,id:b.id,cell:[x,y],views});
        }
      }
    }
  }
  return rows;
}

if (import.meta.main) {
  const rows=auditDetails(tileReader('data/tiles-v10'));
  rows.forEach(({views,...row})=>console.log(JSON.stringify({...row,viewCount:views.length,sample:views[0]})));
}
