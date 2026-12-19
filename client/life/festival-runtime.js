import { festivalOpen } from './festival-calendar.js';
import { hash32 } from '../../shared/hash.js';

export const FESTIVAL_REACH = 250;
const budgetByQuality = { low:3000,medium:4800,high:7300,ultra:9000 };
const colours = [0x9a3e57,0x30798b,0x557848,0xd18c58,0x825c93,0xe5b34d,0x4c537d];
const grounded = new Set(['table','bench','basil','grill','pole','hammer','guest','cook','leek','lavradeira','carpet','tabuleiro','bearer']);
const unit=(seed,i)=>hash32(seed,i)/2**32;

export function fitFestivalSites(sites, decor) {
  const terraces=decor?.near?.filter(p=>p.kind==='terrace'&&p.anchor)??[];
  const places=new Set();
  return sites.filter(site=>{
    if(site.festival!=='lisbon')return true;
    if(places.has(site.place))return false;
    if(terraces.some(({anchor,wide,parasol})=>{
      const clearance=wide?1.46:parasol?1.15:.99;
      return site.members.some(p=>grounded.has(p.role)&&Math.abs(p.h-anchor.h)<1.9&&
        Math.hypot(anchor.x-p.x,anchor.y-p.y)<p.radius+clearance+.32);
    }))return false;
    places.add(site.place);
    return true;
  });
}

export function moveProcession(site,date,time,hour) {
  const {line,id}=site, n=line.length-1;
  const pairs=3;
  const move=hour<16?0:((hour-16)*3600+time)*.66;
  const positions=[];
  for(let i=0;i<pairs;i++) {
    const along=(n*(i+.58)/pairs+move)%n;
    if(along<.6||along>n-.6)continue;
    const j=Math.floor(along),t=along-j;
    const a=line[j],b=line[j+1],yaw=a.yaw;
    const x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t,h=a.h+(b.h-a.h)*t;
    for (const [role,side] of [['tabuleiro',-.41],['bearer',.43]])
      positions.push({role,x:x+side*Math.cos(yaw),y:y+side*Math.sin(yaw),h,yaw,radius:.48,seed:hash32(id,date,i)});
  }
  return positions;
}

function moveAtmosphere(item,site,clock,i) {
  const seed=hash32(site.id,clock.day,i);
  if(item.role==='smoke'){
    return Array.from({length:3},(_,j)=>{
      const t=(clock.time*.32+j/3+unit(seed,j))%1;
      return {...item,x:item.x+t*.62,y:item.y+t*.25,h:item.h+.18+t*1.44,
        scale:[.68+t*.81,.51+t*.47,.65+t*.83],radius:.46,seed:seed+j};
    });
  }
  if(item.role==='balloon'){
    const t=(clock.time/38+unit(seed,9))%1;
    return [{...item,x:item.x+t*9,y:item.y+t*6,h:item.h+t*34,yaw:item.yaw+t*.79,seed}];
  }
  if(item.role==='burst'){
    const phase=(clock.time*.17+clock.hour*250+unit(seed,9))%1;
    if(phase>.91)return [];
    const expand=.58+.77*Math.sqrt(phase);
    return [{...item,h:item.h-5*phase,yaw:item.yaw+phase*1.98,scale:[expand,expand,expand],seed}];
  }
  return [{...item,seed}];
}

export function festivalMembers(site,clock) {
  return site.kind==='procession'?moveProcession(site,clock.day,clock.time,clock.hour):
    site.members.flatMap((p,i)=>moveAtmosphere(p,site,clock,i));
}

function publishedGeometry(models,members,cap) {
  for (const simplify of [false,true]) {
    const ready=members.map(p=>{
      const suffix=simplify||p.distance>82?'@far':'';
      const model='festival-'+p.role+suffix,batch=models.batch(model);
      return {...p,model,batch};
    });
    if(ready.reduce((sum,p)=>sum+p.batch.triangles,0)>cap)continue;
    const counts=new Map();
    for(const p of ready)counts.set(p.batch,(counts.get(p.batch)??0)+1);
    if([...counts].every(([b,n])=>b.used+n<=b.max))return ready;
  }
}

export class FestivalLife {
  tiles = new Map();
  witnesses = [];
  triangles = 0;

  add(key,data,pavement,decor) {
    this.tiles.delete(key);
    if(!data?.festivals?.length)return;
    const festivals=fitFestivalSites(data.festivals,decor);
    if(festivals.length)this.tiles.set(key,{key,zone:data.zone,size:data.size,originX:data.originX,originY:data.originY,
      festivals,pavement});
  }

  remove(key){this.tiles.delete(key);}

  submit(models,player,quality,visible,clock,remaining,audit){
    this.witnesses.length=0;
    this.triangles=0;
    const eye=models.observer??player, batches=[];
    for(const tile of this.tiles.values()){
      if(tile.zone!==player.zone||Math.hypot(Math.max(tile.originX-eye.e,0,eye.e-tile.originX-tile.size),
        Math.max(tile.originY-eye.n,0,eye.n-tile.originY-tile.size))>FESTIVAL_REACH)continue;
      for(const site of tile.festivals){
        if(!festivalOpen(site.festival,site.kind,clock.day,clock.hour))continue;
        const members=[];
        for(const p of festivalMembers(site,clock)){
          const at={e:tile.originX+p.x,n:tile.originY+p.y,h:p.h};
          if(tile.pavement&&grounded.has(p.role)){
            const actual=tile.pavement(at.e,at.n,at.h);
            if(Math.abs(actual-at.h)<=.30)at.h=actual;
          }
          const distance=Math.hypot(at.e-eye.e,at.n-eye.n,at.h-(eye.h??at.h));
          if(distance<=FESTIVAL_REACH&&visible(at,p.role==='tabuleiro'?2.2:(p.radius??.4)+.8))members.push({...p,at,distance});
        }
        if(members.length)batches.push({tile,site,members,d:Math.min(...members.map(p=>p.distance))});
      }
    }
    let remainingFrame=Math.min(remaining,budgetByQuality[quality]??budgetByQuality.high);
    const claimed=new Map();
    const order=(a,b)=>Number(b.site.kind==='fireworks')-Number(a.site.kind==='fireworks') || a.d-b.d || a.site.id-b.site.id;
    for(const {tile,site,members} of batches.sort(order)){
      const local=claimed.get(tile.key)??0;
      const list=publishedGeometry(models,members,Math.min(remainingFrame,5100-local));
      if(!list)continue;
      let drawn=0;
      for(const p of list){
        const index=p.batch.used,top=colours[p.seed%colours.length];
        const scale=p.scale??(p.length?[1,1,p.length]:undefined);
        models.put(p.model,p.at,p.yaw,p.pitch??0,p.seed,0,0,{top,scale});
        if(p.batch.used>index){
          drawn+=p.batch.triangles;
          if(audit)this.witnesses.push({...p,batch:undefined,tile:tile.key,site,index});
        }
      }
      remainingFrame-=drawn;
      this.triangles+=drawn;
      claimed.set(tile.key,local+drawn);
    }
  }
}
