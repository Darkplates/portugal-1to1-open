// Short surveyed routes in projected metres. OpenStreetMap contributors,
// ODbL, features-v4. The stand inventory stays in infrastructure/sites.js.
// Each service stays on one L0 so unloading it retires the whole movement.
export const apronRuns = [
  {zone:0, way:398077611, apron:112027708, from:[-86642.33,-98006.29], to:[-86689.17,-98076.02], phase:15},
  {zone:0, way:217176479, apron:112027716, from:[-86567.45,-98268.14], to:[-86538.66,-98224.84], phase:128},
  {zone:4, way:1583605885, apron:784011686, from:[-26531.11,21322.59], to:[-26547.79,21281.87], phase:19},
];

// West of the landmark boats at POI 3398944840. Leave the Choupelo
// landing and the gaps between piers 332760419 and 332760424 clear.
export const berths = [[-40555,163300],[-40531,163298],[-40507,163297]];
export const circuits = [
  {name:'Douro',e:-40590,n:163382,rx:118,ry:22,period:240},
  {name:'Tagus',e:-91360,n:-107847,rx:164,ry:63,period:300},
];

const tau=2*Math.PI;
const modulo=(a,b)=>((a%b)+b)%b;
export function circuitPose(route,seconds,second=false) {
  // Half a lap apart. The offset loop keeps the small tender inside the
  // cruiser. The tangent determines heading at both ends of each turn.
  const a=tau*modulo(seconds,route.period)/route.period+(second?Math.PI:0);
  const x=route.rx-(second?12:0), y=route.ry-(second?6:0);
  return {e:route.e+x*Math.cos(a),n:route.n+y*Math.sin(a),
    yaw:Math.atan2(x*Math.sin(a),y*Math.cos(a))};
}

export function apronPose(run,seconds) {
  // Nose-in taxi, service dwell, slow straight pushback, hold. The heading
  // never flips. A cubic ramp gives zero speed at the stand and hold line.
  const t=modulo(seconds+run.phase,240);
  const u=t<36?t/36:t<115?1:t<175?(175-t)/60:0;
  const k=u*u*(3-2*u);
  const [e,n]=run.from, de=run.to[0]-e,dn=run.to[1]-n;
  return {e:e+k*de,n:n+k*dn,yaw:Math.atan2(-de,dn)};
}

const local=new Map();
function index(zone,x,y,item) {
  const key=zone+'/'+Math.floor(x/512)+'/'+Math.floor(y/512);
  if(!local.has(key)) local.set(key,[]);
  local.get(key).push(item);
}
for(const run of apronRuns) index(run.zone,...run.from,{run});
for(const route of circuits) index(0,route.e,route.n,{route});
for(const berth of berths) index(0,...berth,{berth});

// Check the complete swept lane against the decoded tile at build time.
// Missing water data is not evidence that a berth or circuit is usable.
export function planHarbourTraffic(tile,water,height) {
  const {originX:x,originY:y}=tile;
  const sites=local.get(tile.zone+'/'+x/512+'/'+y/512);
  if(!sites || tile.size && tile.size!==512) return;
  const result=[];
  const wet=(e,n)=>{
    const u=e-x,v=n-y;
    return u>=0 && v>=0 && u<512 && v<512 && Math.abs(water?.level(u,v))<.25 && height(u,v)<.3;
  };
  for(const item of sites) {
    if(item.run) {
      const {from,to}=item.run;
      const profile=[];
      for(let j=0;j<=32;j++) {
        const h=height(from[0]-x+(to[0]-from[0])*j/32,from[1]-y+(to[1]-from[1])*j/32);
        if(!Number.isFinite(h) || h<1 || j && Math.abs(h-profile[j-1])>.4)break;
        profile.push(h);
      }
      if(profile.length===33) result.push({...item,profile});
    } else if(item.berth) {
      const [e,n]=item.berth;
      let clear=true;
      for(let i=-12;i<=12 && clear;i++)for(let j=-4;j<=4;j++) if(!wet(e+i,n+j))clear=false;
      if(clear)result.push(item);
    } else {
      let clear=true;
      for(let i=0;i<360 && clear;i++) {
        const a=tau*i/360, {e,n,rx,ry}=item.route;
        for(const offset of [-19,-12,-6,0,7]) {
          if(!wet(e+(rx+offset)*Math.cos(a),n+(ry+offset)*Math.sin(a)))clear=false;
        }
      }
      if(clear)result.push(item);
    }
  }
  if(result.length)return result;
}

export function submitHarbourTraffic(tiles,models,player,visible,seconds,ocean) {
  const eye=models.observer??player;
  const close=(at,r)=>Math.hypot(at.e-eye.e,at.n-eye.n,(eye.h??0)-at.h)<420 && visible(at,r);
  const surface=at=>{
    const level=ocean?.sampleSurface?.(at.e,at.n);
    return Number.isFinite(level)?level:0;
  };
  for(const {zone,items} of tiles.values()) {
    if(zone!==player.zone)continue;
    for(const {run,profile,route,berth} of items) {
      if(run) {
        const p=apronPose(run,seconds);
        const ratio=(p.e-run.from[0])/(run.to[0]-run.from[0]);
        const t=Math.max(0,Math.min(32,32*ratio)), i=Math.min(31,Math.floor(t));
        const rise=profile[i+1]-profile[i];
        p.h=profile[i]+rise*(t-i);
        const length=Math.hypot(run.from[0]-run.to[0],run.from[1]-run.to[1]);
        if(close(p,22)) models.put('apronProp',p,p.yaw,Math.atan(32*rise/length),run.way);
      } else if(berth) {
        const p={e:berth[0],n:berth[1]};
        p.h=surface(p);
        if(close(p,14))models.put('mooredRabelo',p,-1.62,0);
      } else {
        for(const tender of [false,true]) {
          const p=circuitPose(route,seconds,tender);
          p.h=surface(p);
          if(close(p,9))models.putMarinaBoat(tender?2:1,Math.hypot(p.e-eye.e,p.n-eye.n)>150,
            p,p.yaw,1,1,tender?51:31,0,0);
        }
      }
    }
  }
}
