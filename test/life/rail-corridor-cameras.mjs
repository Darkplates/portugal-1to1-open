import { writeFileSync } from 'node:fs';
import { unproject } from '../../shared/geo.js';
import { decodePath, createService, collectTransit } from '../../client/life/transit.js';
import catalogue from '../../client/life/routes.generated.js';
import { createWorld } from '../../tools/qa/pose/world.mjs';
import { bakeReader } from '../bake.mjs';
import { candidates, retainedGrade, r21Corridors as railCorridors } from './rail-corridor-survey.mjs';

const date='2026-09-22', start=Date.parse(date+'T00:00:00Z')/1000;
const world=createWorld(bakeReader());
export const services=catalogue.filter(s=>candidates.some(p=>p.services.includes(s.id)))
  .map(s=>createService(s,s.paths.map(decodePath)));

export function bridgeStations(record) {
  const {points}=record.profiles.find(p=>p.id===record.id);
  return points.map(([e,n,h],i)=>({e,n,h,s:i}));
}

export function nearestBridge(record,e,n){
  const points=bridgeStations(record);
  let best;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],de=b.e-a.e,dn=b.n-a.n,d=de*de+dn*dn;
    const t=Math.max(0,Math.min(1,((e-a.e)*de+(n-a.n)*dn)/d));
    const gap=Math.hypot(e-a.e-t*de,n-a.n-t*dn);
    if(!best||gap<best.gap)best={gap,progress:(i-1+t)/(points.length-1),h:a.h+t*(b.h-a.h),de,dn};
  }
  return best;
}

function findTime(record,target){
  const service=services.find(s=>record.services.includes(s.id));
  let best;
  for(let second=7*3600;second<17*3600;second++){
    for(const pose of collectTransit([service],start+second,{...target,zone:0},120)){
      const gap=Math.hypot(pose.at.e-target.e,pose.at.n-target.n);
      if(gap>3)continue;
      const score=gap+Math.abs(pose.index-1)*.65+Math.abs(second/3600-10)*.28;
      if(!best||score<best.score)best={pose,second,score};
    }
  }
  return best;
}

export function viewsFor(record, lift, {heldBySharedDeck}={}){
  const points=bridgeStations(record),options=[];
  for(const fraction of [.50,.43,.57,.36,.64]){
    const mid=Math.round(fraction*(points.length-1)),p=points[mid],a=points[mid-1],b=points[mid+1];
    const {pose,second}=findTime(record,p)??{};
    if(!pose)continue;
    const e=pose.at.e,n=pose.at.n,base=nearestBridge(record,e,n).h;
    const targetH=base+1.6;
    const heading=Math.atan2(b.n-a.n,b.e-a.e);
    const angles=lift>=14?[.62,.83,1.1,1.4,1.75,2.1,-.62,-.83,-1.1,-1.4,-1.75,-2.1]:
      [1.1,1.4,1.75,2.1,-1.1,-1.4,-1.75,-2.1];
    for(const distance of [27,38,51])for(const offset of angles){
      const E=e+distance*Math.cos(heading+offset),N=n+distance*Math.sin(heading+offset);
      const ground=world.ground(0,E,N),h=Math.max(ground.h+1.72,targetH+2.35)+lift;
      if(h>targetH+Math.max(14,lift+8)||world.blocked(0,E,N,h,e-E,n-N,targetH-h,true))continue;
      const near=a.s/(points.length-1),visibleTrack=[-7,7,-14,14].filter(k=>{
        const q=points[Math.max(0,Math.min(points.length-1,mid+k))];
        return !world.blocked(0,E,N,h,q.e-E,q.n-N,q.h+.6-h,true);
      }).length;
      const [lon,lat]=unproject(0,E,N),[targetLon,targetLat]=unproject(0,e,n);
      const name='rail-'+record.id+'-'+record.services[0].toLowerCase()+(heldBySharedDeck?'-diagnostic':'');
      const score=visibleTrack+1.5*Math.sin(Math.abs(offset))-.025*Math.abs(distance-37)-
        .18*(h-targetH)-Math.abs(near-.5)+(lift>=14?1.8*Math.abs(Math.cos(offset)):0);
      options.push({score,name,lon,lat,h,yaw:Math.atan2(E-e,n-N),pitch:Math.atan2(targetH-h,distance),
        time:second/3600,date,mode:'fly',wait:50,weather:'clear_nortada',
        target:{lon:targetLon,lat:targetLat,h:targetH},
        rail:{id:record.id,service:record.services[0],direction:Number(pose.id.split('/')[1]),heldBySharedDeck}});
    }
  }
  return options.sort((a,b)=>b.score-a.score).map(({score,...view})=>view);
}

if(import.meta.main){
  const args=process.argv.slice(2),ids=args.filter(a=>/^\d+$/.test(a));
  const file=args.find(a=>a.startsWith('--out='))?.slice(6);
  const count=Number(args.find(a=>a.startsWith('--alternatives='))?.split('=')[1]??1);
  const lift=Number(args.find(a=>a.startsWith('--lift='))?.slice(7)??0);
  const views=candidates.filter(r=>r.id!==retainedGrade&&(!ids.length||ids.includes(String(r.id))))
    .flatMap(row=>viewsFor(row,lift,railCorridors.find(c=>c.id===row.id)).slice(0,count));
  const json=JSON.stringify(views,null,2)+'\n';
  if(file)writeFileSync(file,json);
  else process.stdout.write(json);
}
