import { tileOf } from '../../shared/geo.js';
import { laneSurface } from './lane-surface.js';
import { samplePath } from './graph.js';
import { railCorridors } from './rail-corridors-data.js';

// Ground's running head is 0.175 m above the surveyed track base.
// LifeModels adds its existing lift to the model's zero-height treads.
export const carriageLift = .067;
const feather = 18, steelTolerance = .028;
const routeKey = (route,dir) => route+'/'+dir;
const probesByTile = new Map(), tilesByCorridor = new Map();
for(const corridor of railCorridors){
  // Matching steel is insufficient while the swept carriage body is obstructed.
  if(corridor.heldBySharedDeck||corridor.heldByClearance)continue;
  const tiles = new Set();
  for(const sample of corridor.witnesses){
    const key = '0/0/'+tileOf(0,sample[0],sample[1]).join('/');
    if(!probesByTile.has(key))probesByTile.set(key,new Map());
    const parts=probesByTile.get(key);
    if(!parts.has(corridor))parts.set(corridor,[]);
    parts.get(corridor).push(sample);
    tiles.add(key);
  }
  tilesByCorridor.set(corridor,tiles);
}

export function railheadPair(surface,e,n,dx,dy,height,gauge,contact=false){
  const length=Math.hypot(dx,dy);
  if(!(length>0))return [];
  return [-1,1].map(side=>{
    let best,hitE,hitN;
    for(let i=0;i<=10;i++)for(const offset of i?[i*.018,-i*.018]:[0]){
      const across=(gauge*.5+offset)*side;
      const x=e-dy*across/length,y=n+dx*across/length,rail=surface(x,y,height);
      if(Number.isFinite(rail)&&(best===undefined||Math.abs(rail-height)<Math.abs(best-height))){
        best=rail;hitE=x;hitN=y;
      }
    }
    return contact&&best!==undefined?{e:hitE,n:hitN,h:best}:best;
  });
}

function correctedHeight(heads,path,station,native){
  const first=heads[0],last=heads.at(-1),low=first[0],high=last[0];
  if(station<low||station>high){
    const edge=station<low?first:last, distance=Math.abs(edge[0]-station);
    if(distance>=feather)return native;
    const t=1-distance/feather, weight=t*t*(3-2*t);
    const shift=edge[1]-carriageLift-samplePath(path,edge[0]).h;
    return native+weight*shift;
  }
  let i=0,j=heads.length-1;
  while(j-i>1){
    const k=(i+j)>>>1;
    if(heads[k][0]<station)i=k;
    else j=k;
  }
  const [a,y]=heads[i],[b,z]=heads[j];
  return y+(z-y)*(station-a)/(b-a)-carriageLift;
}

export class MountedRailCorridors {
  tiles = new Map();
  active = new Map();

  refresh(corridor){
    const ready=[...tilesByCorridor.get(corridor)].every(key=>this.tiles.get(key)?.has(corridor));
    for(const running of corridor.running){
      const key=routeKey(running.route,running.direction), profiles=this.active.get(key)??[];
      const next=profiles.filter(p=>p.id!==corridor.id);
      if(ready)next.push({id:corridor.id,...running});
      if(next.length)this.active.set(key,next);
      else this.active.delete(key);
    }
  }

  add(key,payload){
    const interested=probesByTile.get(key);
    if(!interested)return;
    const sample=laneSurface(payload,null,mesh=>mesh.key==='gnd.rail'&&mesh.indices?.length?[0,mesh.indices.length]:undefined,
      steelTolerance);
    const passed=new Set();
    if(sample)for(const [corridor,points] of interested){
      if(points.every(([e,n,dx,dy,h])=>{
        const pair=railheadPair(sample,e,n,dx,dy,h,corridor.gauge);
        return pair.length===2&&pair.every(Number.isFinite);
      }))passed.add(corridor);
    }
    this.tiles.set(key,passed);
    for(const corridor of interested.keys())this.refresh(corridor);
  }

  remove(key){
    if(!this.tiles.delete(key))return;
    for(const corridor of probesByTile.get(key).keys())this.refresh(corridor);
  }

  clear(){
    this.tiles.clear();
    this.active.clear();
  }

  fit(route,direction,station,bogie,at){
    const {path,dir}=direction;
    const active=this.active.get(routeKey(route,dir));
    if(!active?.length)return;
    const profile=active.find(({heads})=>station>heads[0][0]-feather&&station<heads.at(-1)[0]+feather);
    if(!profile)return;
    for(const [s,e,n] of profile.ties){
      const p=samplePath(path,s);
      if(Math.hypot(p.e-e,p.n-n)>.055||path.hidden[p.segment])return;
    }
    const s=Math.max(0,station-bogie),t=Math.min(path.length,station+bogie);
    if(t<=s)return;
    const a=samplePath(path,s),b=samplePath(path,t);
    const lo=correctedHeight(profile.heads,path,s,a.h),hi=correctedHeight(profile.heads,path,t,b.h);
    const de=b.e-a.e,dn=b.n-a.n, distance=Math.hypot(de,dn);
    if(!(distance>0))return;
    // The logical station stays on the route. The body spans its two
    // bogies on a chord, with a continuous return to the ordinary pose.
    const fraction=(station-s)/(t-s);
    const first=profile.heads[0][0],last=profile.heads.at(-1)[0];
    const weight=Math.min(1,(station-first+feather)/bogie,(last+feather-station)/bogie);
    const blend=weight*weight*(3-2*weight);
    at.h+=blend*(lo+(hi-lo)*fraction-at.h);
    at.grade+=blend*((hi-lo)/distance-at.grade);
    at.railCorridor=profile.id;
    at.railE=at.e+blend*(a.e+de*fraction-at.e);
    at.railN=at.n+blend*(a.n+dn*fraction-at.n);
    const turn=Math.atan2(at.de*dn-at.dn*de,at.de*de+at.dn*dn);
    at.railTurn=blend*turn;
  }
}
