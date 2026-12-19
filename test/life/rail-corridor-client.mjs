import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { project, tileOf } from '../../shared/geo.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { railheadPair } from '../../client/life/rail-corridors.js';
import { samplePath } from '../../client/life/graph.js';
import { laneSurface } from '../../client/life/lane-surface.js';
import { makeClientProbe } from './civic-client.mjs';
import { LINEAR_THREE } from './civic-matrix.mjs';
import { nearbyPublished, published } from './bridge-traffic-client.mjs';
import { layerFor } from './civic-scene.mjs';
import { nearestBridge } from './rail-corridor-cameras.mjs';
import { handoff, matchedPath, r21Corridors as railCorridors, trackProbe, withRailBundle } from './rail-corridor-survey.mjs';

const manifest=new URL('../../tools/qa/cameras/polish-w358-r21.json',import.meta.url);
export function readRailViews(){return JSON.parse(readFileSync(manifest,'utf8'));}
const round=n=>+n.toFixed(5);

export function railProofLayer(view,furniture){
  return Object.assign(layerFor(view,furniture),{range:220,threshold:20,ruralLabels:true});
}

function laneLookup(path,e,n,station){
  const {lengths,points}=path;
  const start=station-22,end=station+22;
  let lo=1,hi=lengths.length-1,best;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(lengths[mid]<start)lo=mid+1;
    else hi=mid;
  }
  for(let i=lo;i<lengths.length&&lengths[i-1]<end;i++){
    const a=3*i-3,x=points[a],y=points[a+1],dx=points[a+3]-x,dy=points[a+4]-y,d=dx*dx+dy*dy;
    if(!d)continue;
    const t=Math.max(0,Math.min(1,((e-x)*dx+(n-y)*dy)/d));
    const gap=Math.hypot(e-x-t*dx,n-y-t*dy);
    if(!best||gap<best.gap)
      best={e:x+t*dx,n:y+t*dy,h:points[a+2]+t*(points[a+5]-points[a+2]),dx,dy,gap};
  }
  return best;
}

export function stationOnPath(path,e,n,origin,reach=260){
  let best;
  const a=path.lengths.findIndex(s=>s>=origin-reach);
  for(let i=Math.max(1,a);i<path.lengths.length&&path.lengths[i-1]<=origin+reach;i++){
    const j=i*3-3,x=path.points[j],y=path.points[j+1];
    const dx=path.points[j+3]-x,dy=path.points[j+4]-y,d=dx*dx+dy*dy;
    if(!d)continue;
    const t=Math.min(1,Math.max(0,((e-x)*dx+(n-y)*dy)/d));
    const gap=Math.hypot(e-x-dx*t,n-y-dy*t);
    if(!best||gap<best.gap)best={gap,station:path.lengths[i-1]+t*(path.lengths[i]-path.lengths[i-1])};
  }
  return best?.station;
}

export function surfaceLookup(tiles,key,highest=false){
  const keys=Array.isArray(key)?key:[key];
  const byTile=new Map(tiles.map(p=>[p.key,highest
    ? laneSurface({...p,terrain:undefined},null,mesh=>keys.includes(mesh.key)?[0,mesh.indices.length]:undefined)
    : trackProbe(p,key)]));
  return (e,n,h)=>{
    const [x,y]=tileOf(0,e,n);
    let best;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const observed=byTile.get([0,0,x+i,y+j].join('/'))?.(e,n,h);
      if(Number.isFinite(observed)&&(best===undefined||(highest?observed>best:Math.abs(observed-h)<Math.abs(best-h))))best=observed;
    }
    return best;
  };
}

export function treads(instance,path,station,steel,gauge){
  const {vertices:v,m}=instance,axles=new Map();
  for(let i=0;i<v.length;i+=3){
    if(v[i+1]>.005||Math.abs(v[i+2])<2)continue;
    const key=Math.round(v[i+2]*1000)/1000;
    const row=axles.get(key)??{x:0,y:v[i+1]};
    row.x=Math.max(row.x,Math.abs(v[i]));
    row.y=Math.min(row.y,v[i+1]);
    axles.set(key,row);
  }
  assert.equal(axles.size,4,instance.model+' axle treads');
  return [...axles].flatMap(([z,{x,y}])=>{
    assert.ok(x>=gauge*.5,instance.model+' tread does not span the track gauge');
    const e=instance.e+m[4]*y+m[8]*z,n=instance.n-m[6]*y-m[10]*z;
    const track=laneLookup(path,e,n,station);
    assert.ok(track,instance.model+' axle misses the route');
    const heads=railheadPair(steel,track.e,track.n,track.dx,track.dy,track.h+3,gauge,true);
    const axleH=instance.h+m[5]*y+m[9]*z;
    return heads.map(head=>{
      assert.ok(head,instance.model+' lacks steel at axle '+z);
      const wheel=m[0]*(head.e-e)+m[1]*(head.h-axleH)-m[2]*(head.n-n);
      const h=axleH+m[1]*wheel;
      return {delta:h-head.h,across:track.gap,head:head.h,h,z,margin:x-Math.abs(wheel)};
    });
  });
}

export function bodyClearance(instance,terrain){
  const {vertices:v,m}=instance;
  let low=Infinity,high=-Infinity,half=0;
  const y=.53;
  for(let i=0;i<v.length;i+=3){
    if(Math.abs(v[i+1]-y)>.006)continue;
    low=Math.min(low,v[i+2]);high=Math.max(high,v[i+2]);half=Math.max(half,Math.abs(v[i]));
  }
  if(!(half>0))return Infinity;
  let clearance=Infinity;
  for(let i=0;i<=12;i++)for(const x of [-half,0,half]){
    const z=low+(high-low)*i/12,h=instance.h+m[1]*x+m[5]*y+m[9]*z;
    const e=instance.e+m[0]*x+m[4]*y+m[8]*z,n=instance.n-m[2]*x-m[6]*y-m[10]*z;
    clearance=Math.min(clearance,h-(terrain(e,n,h)??-Infinity));
  }
  return clearance;
}

export function matchingInstance(instances,pose){
  const at={e:pose.at.railE??pose.at.e,n:pose.at.railN??pose.at.n};
  return nearbyPublished(instances,at,p=>p.model===pose.model);
}

export function unchanged(poses){
  return poses.map(p=>[p.id,p.index,p.model,p.route,p.stop,p.speed,p.at.e,p.at.n,p.yaw,p.at.segment]);
}

function clockWitnesses(life,record,view,collectTransit){
  const service=life.landTransit.find(s=>s.id===view.rail.service), profile=railCorridors.find(r=>r.id===record.id);
  const day=Date.parse(view.date+'T00:00:00Z')/1000, slots=new Map();
  const desired=service.directions.map((direction,i)=>{
    const {hits,reverse}=matchedPath(record,record.paths[i]);
    const sectionIds=record.profiles.flatMap((p,j)=>p.points.slice(j?1:0).map(()=>p.id));
    const marks=hits.filter((p,j)=>sectionIds[j]===record.id);
    const nativeA=marks[0].s,nativeB=marks.at(-1).s, bridgeLo=Math.min(nativeA,nativeB),bridgeHi=Math.max(nativeA,nativeB);
    const [a,b]=profile.running[i].ties.map(p=>p[0]),lo=Math.min(a,b),hi=Math.max(a,b);
    const slots=[lo-10,lo-3,lo,bridgeLo,bridgeLo+(bridgeHi-bridgeLo)*.17,(bridgeLo+bridgeHi)/2,
      bridgeLo+(bridgeHi-bridgeLo)*.83,bridgeHi,hi,hi+3,hi+10];
    return {path:direction.path, origin:(lo+hi)/2,slots,reverse,lo,hi};
  });
  const miss=new Set();
  const player=life.ctx.player,start=Math.round(view.time*3600);
  // Every interval uses the shipped timetable. The broad search finds a
  // service going each way, then a short subsecond search fills its stations.
  const trips=new Map();
  for(let delta=0;delta<21600;delta+=3){
    const time=day+start+delta;
    for(const p of collectTransit([service],time,player,420,life.mountedRail)){
      const direction=Number(p.id.split('/')[1]);
      if(!trips.has(direction)&&p.at.railCorridor===record.id)trips.set(direction,time);
    }
    if(trips.size===2)break;
  }
  assert.equal(trips.size,2,record.id+' running train directions');
  for(const [dir,arrival] of trips){
    const requested=desired[dir];
    for(let delta=-45;delta<=150;delta+=.04){
      const time=arrival+delta,poses=collectTransit([service],time,player,420,life.mountedRail);
      for(const pose of poses){
        if(pose.at.railCorridor!==record.id||Number(pose.id.split('/')[1])!==dir)continue;
        const distance=stationOnPath(requested.path,pose.at.e,pose.at.n,requested.origin);
        for(const [i,s] of requested.slots.entries()){
          const gap=Math.abs(distance-s),key=dir+'/'+i;
          if(gap>3.1||gap>=(slots.get(key)?.gap??Infinity))continue;
          slots.set(key,{time,poses,pose,gap,distance,path:requested.path,dir,slot:i});
        }
      }
    }
    for(const i of requested.slots.keys())if(!slots.has(dir+'/'+i))miss.add(dir+'/'+i);
  }
  assert.equal(miss.size,0,record.id+' missed stations '+[...miss].join(', '));
  return {service,slots};
}

function validateRunning(life,tiles,view,record,collectTransit){
  const original=life.transit,priorFrustum=life.useFrustum;
  const {slots,service}=clockWitnesses(life,record,view,collectTransit);
  const steel=surfaceLookup(tiles,'gnd.rail'),terrain=surfaceLookup(tiles,'gnd.terrain');
  const gauge=railCorridors.find(p=>p.id===record.id).gauge;
  const wheels=[0,0],max=[0,0],maxAcross=[0,0],minMargin=[Infinity,Infinity],maxAt=[null,null];
  const lowerBody=[Infinity,Infinity],bodyAt=[null,null];
  try{
    life.useFrustum=false;
    for(const {time,poses,pose,distance,path,dir,slot} of slots.values()){
      assert.deepEqual(unchanged(poses),unchanged(collectTransit([service],time,life.ctx.player,420)));
      life.transit=poses;
      life.updateModels(0);
      const instance=matchingInstance(published(life),pose);
      assert.ok(instance,view.name+' scheduled carriage was not submitted');
      const clearance=bodyClearance(instance,terrain);
      if(clearance<lowerBody[dir]){
        lowerBody[dir]=clearance;
        bodyAt[dir]=[slot,round(distance),pose.model,round(instance.e),round(instance.n)];
      }
      const contacts=treads(instance,path,distance,steel,gauge);
      for(const {delta,across,margin} of contacts){
        wheels[dir]++;
        if(Math.abs(delta)>max[dir]){
          max[dir]=Math.abs(delta);
          maxAt[dir]=[slot,round(distance),pose.model,round(delta)];
        }
        maxAcross[dir]=Math.max(across,maxAcross[dir]);
        minMargin[dir]=Math.min(margin,minMargin[dir]);
      }
    }
  }finally{
    life.transit=original;
    life.useFrustum=priorFrustum;
    life.updateModels(0);
  }
  return {wheels,max:max.map(round),maxAcross:maxAcross.map(round),minMargin:minMargin.map(round),maxAt,
    lowerBody:lowerBody.map(round),bodyAt};
}

export async function inspectRailViews(views,{stock=false,raster=false,running=false,report,output=false,diagnostic=false}={}){
  const staged=stock?[]:handoff.filter(p=>railCorridors.some(r=>r.id===p.id));
  return withRailBundle(staged,async base=>{
    const probe=await makeClientProbe(base,LINEAR_THREE,{frameLayer:railProofLayer});
    const {collectTransit}=await import(new URL('client/life/transit.js',base));
    const results=[];
    for(const view of views){
      let row;
      const frame=await probe(view,raster,({life,tiles})=>{
        const record=handoff.find(p=>p.id===view.rail.id);
        const profile=railCorridors.find(p=>p.id===record.id);
        const expected=!stock&&(!profile.heldBySharedDeck||diagnostic);
        const scene=published(life);
        const active=()=>[...life.mountedRail.active.values()].flat().some(p=>p.id===record.id);
        assert.equal(active(),expected,view.name+' mounted profile gate');
        const targets=life.transit.flatMap(p=>{
          if(p.id.split('/')[0]!==view.rail.service)return [];
          const track=nearestBridge(record,p.at.e,p.at.n);
          if(track.gap>.16||track.progress<.025||track.progress>.975)return [];
          const instance=matchingInstance(scene,p);
          return instance?[{model:p.model,e:instance.e,n:instance.n,h:instance.h,
            delta:round(instance.h-track.h-.175),active:p.at.railCorridor===record.id}]:[];
        });
        assert.ok(targets.length&&targets.every(t=>t.active===expected),view.name+' train on the bridge');
        row={name:view.name,targets};
        if(!stock&&profile.heldBySharedDeck){
          const [e,n]=project(0,view.target.lon,view.target.lat),p=nearestBridge(record,e,n);
          const heads=railheadPair(surfaceLookup(tiles,'gnd.rail'),e,n,p.de,p.dn,p.h+.175,profile.gauge);
          assert.ok(heads.length===2&&heads.every(h=>Math.abs(h-p.h-.175)<.03));
          const asphalt=surfaceLookup(tiles,'gnd.asphalt')(e,n,p.h+5);
          const gap=asphalt-(heads[0]+heads[1])/2;
          assert.ok(gap>.3&&gap<3.65,view.name+' shared pavement is no longer inside the rail vehicle envelope');
          row.sharedDeck={way:profile.heldBySharedDeck,railhead:round((heads[0]+heads[1])/2),
            asphalt:round(asphalt),verticalDifference:round(gap)};
        }
        if(expected){
          const relevant=tiles.filter(t=>life.mountedRail.tiles.get(t.key)?.size);
          assert.ok(relevant.length,view.name+' no tile witnesses');
          const witness=relevant.find(t=>[...life.mountedRail.tiles.get(t.key)].some(p=>p.id===record.id));
          assert.ok(witness);
          const time=Date.parse(view.date+'T00:00:00Z')/1000+view.time*3600;
          const service=life.landTransit.find(s=>s.id===view.rail.service);
          const full=collectTransit([service],time,life.ctx.player,420,life.mountedRail);
          life.mountedRail.remove(witness.key);
          assert.equal(active(),false,view.name+' partial chain remained active');
          const partial=collectTransit([service],time,life.ctx.player,420,life.mountedRail);
          assert.deepEqual(unchanged(partial),unchanged(full));
          assert.ok(!partial.some(p=>p.at.railCorridor===record.id));
          life.mountedRail.add(witness.key,witness);
          assert.equal(active(),true,view.name+' complete chain did not recover');
        }
        if(running&&expected)row.running=validateRunning(life,tiles,view,record,collectTransit);
      });
      if(raster){
        row.seen=row.targets.flatMap(p=>frame.subjects.filter(s=>s.name===p.model&&Math.hypot(s.e-p.e,s.n-p.n)<.09)
          .map(({name,pixels})=>[name,pixels]));
        assert.ok(row.seen.some(([,pixels])=>pixels>=350),view.name+' train is occluded: '+JSON.stringify(row));
        if(output){
          const dir=new URL('r21/',import.meta.url);
          mkdirSync(dir,{recursive:true});
          writeFileSync(new URL(view.name+'.png',dir),encodePng({width:1280,height:720,rgba:frame.rgba}));
        }
      }
      report?.(row);results.push(row);
      globalThis.gc?.();
    }
    return results;
  },diagnostic);
}

if(import.meta.main){
  const args=process.argv.slice(2),pick=args.filter(s=>!s.startsWith('--'));
  const file=args.find(p=>p.startsWith('--views='))?.slice(8);
  const diagnostic=args.includes('--shared-deck-diagnostic');
  const views=(file?JSON.parse(readFileSync(file,'utf8')):readRailViews())
    .filter(v=>(!pick.length||pick.includes(String(v.rail.id)))&&
      (diagnostic?Boolean(v.rail.heldBySharedDeck):!args.includes('--png')||!v.rail.heldBySharedDeck));
  await inspectRailViews(views,{stock:args.includes('--stock'),running:args.includes('--running'),
    output:args.includes('--png'),raster:args.includes('--png')||args.includes('--raster'),diagnostic,
    report:r=>console.log(JSON.stringify(r))});
}
