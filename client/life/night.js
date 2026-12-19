import {laneSurface} from './lane-surface.js';
import {feastNight} from './festival-calendar.js';

// OSM contributors, ODbL. Surveyed features-v4 point amenities (v10
// collapses the subtypes) and adjacent way IDs, L0 metres and tangent.
// A row is invalidated when the source way, POI or usable footprint changes.
const rows=[
  ["alto","party","-172/-207",23658848,14365707002,"bar",160.41,402.97,-1.5589],
  ["alto","party","-172/-207",23658801,14365700609,"bar",130.18,352.06,3.181],
  ["alto","party","-172/-207",1164153560,6726661186,"bar",119.23,430.32,4.9885],
  ["alto","rank","-172/-207",24279297,2851649959,"taxi",214.03,391.11,1.8001],
  ["cais","party","-172/-208",146283133,5134097921,"nightclub",156.76,287.6,2.7058],
  ["cais","party","-172/-208",708571905,2607963678,"nightclub",188.16,276.66,3.4141],
  ["cais","party","-172/-208",1581588682,5035238624,"bar",62.85,292.56,-0.5114],
  ["ribeira","party","-79/319",39679967,9012102417,"bar",186.51,257.14,3.2954],
  ["ribeira","party","-79/319",39679967,2204347238,"restaurant",241.57,267.13,3.3079],
  ["ribeira","party","-79/319",459651561,2206402533,"bar",167.49,285.55,1.7414],
  ["ribeira","festival","-79/319",39679967,0,"",186.57,256.7,3.2954],
  ["ribeira","festival","-79/319",39679967,0,"",241.64,266.69,3.3079],
  ["ribeira","rank","-80/319",226921792,2467193841,"taxi",455.2,389.58,6.2536],
  ["ribeira","rank","-79/320",715176795,5118553704,"taxi",345.54,313.37,1.4539],
  ["albufeira","party","-21/-560",90171391,14352276727,"bar",175.61,385.12,3.1766],
  ["albufeira","party","-21/-560",1581132402,12863367901,"bar",129.68,369.5,-2.6779],
  ["albufeira","party","-21/-560",1200021205,12561352903,"restaurant",52.34,382.93,5.1376],
  ["albufeira","rank","-21/-560",153104927,10276898510,"taxi",342.7,323.69,5.9533],
  ["alfama","festival","-170/-207",104595627,0,"",362.16,220.56,1.0598],
  ["alfama","festival","-170/-207",242413647,0,"",377.73,260.05,0.8204],
  ["mouraria","festival","-171/-206",410604818,0,"",491.89,184.94,2.8002],
  ["bica","festival","-173/-207",1151081729,0,"",350.6,63.34,2.9036],
  ["bica","festival","-173/-208",23686764,0,"",360.57,500.18,2.873],
  ["fontainhas","festival","-77/319",252528408,0,"",36.22,487.23,3.7972],
  ["fontainhas","festival","-77/320",221041085,0,"",38.94,102.1,1.9332],
  ["fontainhas","rank","-78/320",14327351,10916368719,"taxi",207.27,189.06,5.8614],
];
const cells=new Map();
for(const [area,kind,key,path,poi,amenity,x,y,yaw] of rows){
  if(!cells.has(key))cells.set(key,[]);
  cells.get(key).push({area,kind,path,poi,amenity,x,y,yaw,id:poi||path});
}

export function nightSites(tile,height,water,clear){
  const cell=cells.get(tile.x+'/'+tile.y);
  if(!cell || tile.zone!==0 || tile.level!==0)return [];
  const out=[];
  for(const s of cell){
    const {x,y,path,poi,yaw,kind}=s;
    const rank=kind==='rank',fest=kind==='festival';
    if(poi && !tile.points?.some(p=>p.id===poi && Math.hypot(p.x-x,p.y-y)<18.1))continue;
    const way=tile.roads?.find(r=>r.id===path);
    if(!way)continue;
    const c=Math.cos(yaw),d=Math.sin(yaw),h=height(x,y);
    const half=rank?4.3:fest?2.45:1.8,pad=fest?1.44:1.04;
    let valid=Number.isFinite(h);
    for(let i=-5;i<=5 && valid;i++){
      const u=x+c*i*half/5,v=y+d*i*half/5;
      valid=clear(u,v,pad) && !Number.isFinite(water?.level(u,v)) &&
        Math.abs(height(u,v)-h)<(rank?.325:fest?.195:.225);
    }
    if(!valid)continue;
    const grade=(height(x+c*half,y+d*half)-height(x-c*half,y-d*half))/(2*half);
    out.push({...s,h:h+.045,c,d,grade});
  }
  return out;
}

// Some raised pavement strips have no laneSurface ranges. Resolve the
// front and rear axle supports once, keeping only the fitted heights.
export function fitRanks(data,payload){
  if(!data?.activities?.some(s=>s.kind==='rank'))return data;
  const surface=laneSurface(payload,null,m=>m.key==='gnd.calcada'?[0,m.indices.length]:null);
  if(!surface)return data;
  return {...data,activities:data.activities.map(s=>{
    if(s.kind!=='rank')return s;
    const support=u=>{
      const fallback=s.h+s.grade*u;
      const top=surface(data.originX+s.x+s.c*u,data.originY+s.y+s.d*u,fallback);
      return top-fallback<.85?Math.max(fallback,top-.051):fallback;
    };
    const cars=[2.52,-2.52].map(u=>{
      const front=support(u+1.37),rear=support(u-1.37);
      return {h:(front+rear)/2,tilt:Math.atan((front-rear)/2.74)};
    });
    return {...s,cars};
  })};
}

export function isFeast(area,date){
  if(area==='ribeira'||area==='fontainhas')return date===623 || date===624;
  return ['alfama','mouraria','bica'].includes(area) && (date===612 || date===613);
}

export function nightState(site,hour,date){
  const winter=date>=1201 || date>0 && date<301;
  const late=hour<6?hour+24:hour;
  if(site.kind==='rank')return late>=20 && late<28?'taxi':null;
  if(site.kind==='festival'){
    const city=site.area==='ribeira'||site.area==='fontainhas'?'porto':'lisbon';
    return isFeast(site.area,date)&&feastNight(city,date,hour)?'feast':null;
  }
  if(winter && hour>=10 && hour<17)return 'cold';
  if(isFeast(site.area,date) && site.area==='ribeira' && site.path===39679967)return null;
  const close=site.amenity==='nightclub'?28:site.amenity==='bar'?26:24;
  return late>=19 && late<close?'social':null;
}

const palette=[0xac3345,0x32788a,0xe29d3f,0x408376,0x495382,0xe2c6ae];
const coats=[0x24324f,0x713439,0x344c45,0x705238];
const guests=[[-.79,.44,-1.3],[.75,.39,1.35],[-.26,-.46,3.55],[.62,-.54,2.52]];
const crowd=[[-2,.78,-1.6],[-1.28,.96,1.2],[-.47,.93,.12],[.36,1.05,.23],[1.22,.81,-.97],[2.12,.66,1.08],[2,-.44,2.98],[-2.1,-.38,3.22]];
export function submitNight(site,tile,models,eye,visible,hour,time,date){
  const state=nightState(site,hour,date);
  if(!state)return;
  const {x,y,h,c,d,yaw,id,grade}=site;
  const e=tile.originX+x,n=tile.originY+y;
  if((e-eye.e)**2+(n-eye.n)**2+(h-(eye.h??h))**2>90**2 || !visible({e,n,h:h+1.7},6))return;
  const wet=models.weather?.opening>.5, winter=state==='cold'||date>=1201||date>0&&date<301;
  const draw=(name,u,z,a,i=0,tilt=0)=>{
    const at={e:e+c*u+d*z,n:n+d*u-c*z,h:h+grade*u};
    if(site.cars){
      at.h=site.cars[i].h;
      tilt=site.cars[i].tilt;
    }else if(tile.pavement){
      const road=tile.pavement(at.e,at.n,at.h);
      if(road-at.h<.52)at.h=Math.max(at.h,road+.012);
      if(state==='taxi'){
        // A rank straddles the kerb. Sample both wheel tracks.
        for(const offset of [-.78,.78]){
          const side=tile.pavement(at.e+d*offset,at.n-c*offset,at.h);
          if(side-at.h<.48)at.h=Math.max(at.h,side);
        }
      }
    }
    const colours=winter?coats:palette;
    models.put(name,at,yaw+a,tilt,id+i,0,0,{top:colours[(id+i)%colours.length]});
  };
  if(state==='taxi'){
    draw('taxiGreen',2.52,0,-Math.PI/2,0,Math.atan(grade));
    draw('taxiBeige',-2.52,0,-Math.PI/2,1,Math.atan(grade));
    return;
  }
  const feast=state==='feast';
  if(feast){
    draw('local-lights',0,0,0);
    draw('local-grill',0,-.52,0);
    draw('local-cook',0,-1.11,Math.PI);
  }else if(state==='social' && hour<24 && hour>=19 && site.amenity!=='nightclub'){
    draw('local-delivery',1.72,0,0);
  }
  const people=feast?crowd:guests;
  const count=wet?2:feast?8:winter?2:4;
  for(let i=0;i<count;i++){
    let [u,z,a]=people[i];
    if(wet && feast){u=i?1.7:-1.7;z=.85;a=0}
    const role=wet?'raincoat':winter?'coat':'guest'+(i%2);
    draw('local-'+role,u,z,a+.12*Math.sin(time*1.25+i),i);
  }
}

