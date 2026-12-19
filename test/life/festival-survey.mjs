import { project, unproject, tileOf } from '../../shared/geo.js';
import { build, prepare } from '../../client/life/build.js';
import { festivalMembers } from '../../client/life/festival-runtime.js';
import { createWorld } from '../../tools/qa/pose/world.mjs';
import { bakeReader } from '../bake.mjs';
import { readFestivalViews } from './festival-client.mjs';

const read = bakeReader(), world = createWorld(read);
const preview = 8.766666666666667, day = date => Date.parse(date+'T00:00:00Z')/86400000;
const cache = new Map();

async function loadTile(x,y) {
  const key=[0,x,y].join('/');
  if(!cache.has(key)){
    const raw=read(0,x,y);
    if(!raw?.terrain||raw.sea){cache.set(key,undefined);return;}
    const tile={...raw,key,x,y,zone:0,size:512,originX:x*512,originY:y*512,level:0};
    await prepare(tile);
    tile.sites=build(tile,{level:0,quality:'high'}).data?.festivals??[];
    cache.set(key,tile);
  }
  return cache.get(key);
}

function choose(view,tile,site,distance) {
  const {name,date,time,festival}=view, mode=festival.mode;
  const positions=festivalMembers(site,{hour:time,day:day(date),time:preview});
  const sky=['balloon','fireworks'].includes(mode);
  const roles={
    grill:['grill','cook','smoke','basil','table'],garland:['strand','table','guest'],
    balloon:['balloon'],fireworks:['burst'],carpet:['carpet','lavradeira'],
  }[mode];
  const offset={strand:-.14,balloon:1.04,burst:0,smoke:0,grill:.87,table:.54,carpet:.07,bench:.36,basil:.35,tabuleiro:2.05,bearer:1.1};
  const weight={cook:2,smoke:1.4,strand:2.1,grill:2.0,table:1.4,basil:1.25,hammer:1.7,leek:2.0,
    burst:5,balloon:5,carpet:2.4,lavradeira:2.0,tabuleiro:2.7,bearer:1.4};
  const subjects=positions.filter(p=>sky?roles.includes(p.role):!['balloon','pole'].includes(p.role))
    .map(p=>({...p,e:tile.originX+p.x,n:tile.originY+p.y,z:p.h+(offset[p.role]??.94)}));
  if(!subjects.length)return [];
  const primary=roles?subjects.filter(p=>roles.includes(p.role)):subjects;
  const mean=key=>primary.reduce((s,p)=>s+p[key],0)/primary.length;
  const targetE=mean('e'),targetN=mean('n'),targetH=mean('z'),candidates=[];
  for(const d of [distance*.8,distance,distance*1.2])for(let k=0;k<48;k++){
    const a=2*Math.PI*k/48,e=targetE+Math.cos(a)*d,n=targetN+Math.sin(a)*d;
    if(Math.hypot(Math.floor(e/512)-tile.x,Math.floor(n/512)-tile.y)>1.42)continue;
    const ground=world.ground(0,e,n);
    if(ground.water)continue;
    const h=ground.h+(mode==='carpet'?2.35:1.72),de=targetE-e,dn=targetN-n,dh=targetH-h;
    if(world.blocked(0,e,n,h,de*.055,dn*.055,dh*.055))continue;
    const yaw=Math.atan2(-de,dn),pitch=Math.atan2(dh,d),horizontal=[];
    let score=0,seen=0;
    for(const p of subjects){
      const u=p.e-e,v=p.n-n,l=Math.hypot(u,v),height=p.z-h;
      const hf=Math.abs((u*dn-v*de)/(d*l)),vf=Math.abs(Math.atan2(height,l)-pitch);
      if(hf>.78||vf>.49||world.blocked(0,e,n,h,u,v,height,true))continue;
      seen++;
      const focus=!roles||roles.includes(p.role);
      score+=(weight[p.role]??1)*(focus?1:.42)*(1-.32*hf-.48*vf);
      if(focus&&['hammer','leek','lavradeira','tabuleiro','bearer','cook'].includes(p.role))
        score+=.31*Math.max(0,Math.cos(p.yaw-Math.atan2(u,-v)));
      if(focus&&p.role!=='strand')horizontal.push((u*dn-v*de)/(d*l));
    }
    if(!seen)continue;
    horizontal.sort((a,b)=>a-b);
    score+=horizontal.slice(1).reduce((s,x,i)=>s+Math.min(.11,x-horizontal[i]),0)*4.5;
    score-=Math.abs(d-distance)*.095;
    const [lon,lat]=unproject(0,e,n),[targetLon,targetLat]=unproject(0,targetE,targetN);
    candidates.push({score,...view,name,lon,lat,h,yaw,pitch,
      target:{lon:targetLon,lat:targetLat,h:targetH},
      festival:{...festival,kind:site.kind,id:site.id,tile:tile.key,source:site.source}});
  }
  return candidates;
}

async function scan(view,count,siteId,distance){
  const [cx,cy]=tileOf(0,...project(0,view.lon,view.lat)),options=[];
  for(let y=cy-1;y<=cy+1;y++)for(let x=cx-1;x<=cx+1;x++){
    const tile=await loadTile(x,y);
    for(const site of tile?.sites??[])if(site.place===view.festival.place&&site.id===siteId)
      options.push(...choose(view,tile,site,distance));
  }
  options.sort((a,b)=>b.score-a.score);
  const chosen=[];
  for(const {score,...pose} of options){
    if(chosen.some(p=>Math.hypot(p.lon-pose.lon,p.lat-pose.lat)<.000024))continue;
    chosen.push(pose);
    if(chosen.length>=count)break;
  }
  return chosen;
}

if(import.meta.main){
  const args=process.argv.slice(2),names=args.filter(s=>!s.startsWith('--'));
  const value=name=>Number(args.find(s=>s.startsWith('--'+name+'='))?.split('=')[1]);
  const result=[];
  for(const view of readFestivalViews().filter(p=>!names.length||names.includes(p.name))){
    const mode=view.festival.mode, distance=value('distance')||
      ({grill:7,garland:7,carpet:6,balloon:41,fireworks:125}[mode]??9);
    result.push(...await scan(view,value('alternatives')||1,value('site')||view.festival.id,distance));
  }
  console.log(JSON.stringify(result,null,2));
}
