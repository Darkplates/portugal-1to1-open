import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tileOf } from '../../shared/geo.js';
import { samplePath } from '../../client/life/graph.js';
import { laneSurface } from '../../client/life/lane-surface.js';
import { decodePath } from '../../client/life/transit.js';
import { railheadPair } from '../../client/life/rail-corridors.js';
import { railCorridors } from '../../client/life/rail-corridors-data.js';
import routes from '../../client/life/routes.generated.js';
import audit from '../ground/bridge-abutment-r22-results.json' with { type: 'json' };
import { clientReader } from '../ground/w354-r10-client.mjs';
import { withBundle } from './civic-client.mjs';
import { vougaR21 } from './rail-corridor-r21-vouga.mjs';

export const handoff=audit.railway.cases;
export const candidates=handoff.filter(p=>p.profiles);
export const retainedGrade=88508986;
export const baseRevision='291e79b';
export const r21Corridors=[24816802,83742488,88507572,88540343,97575270]
  .map(id=>{
    const {heldByClearance,...historic}=railCorridors.find(c=>c.id===id);
    return historic;
  }).concat(vougaR21);

export async function withRailBundle(staged, run, diagnostic=false){
  return withBundle(true, async base=>{
    const url=new URL('client/ground/bridge-abutment-r22-data.js',base).href.replaceAll('%7E','~');
    const r24=new URL('client/ground/rail-bridge-grades-data.js',base).href.replaceAll('%7E','~');
    const lifeData=new URL('client/life/rail-corridors-data.js',base).href.replaceAll('%7E','~');
    const records=staged.flatMap(p=>p.profiles.map(({id,points,cutLimitM})=>{
      const e=points.map(p=>p[0]),n=points.map(p=>p[1]);
      return {id,points,zone:p.zone,approachProfile:id!==p.id,cut:cutLimitM,half:2.4,sampleStep:3,
        bounds:[Math.min(...e),Math.min(...n),Math.max(...e),Math.max(...n)],approaches:[]};
    }));
    const hook=registerHooks({load(name,context,next){
      const result=next(name,context);
      const actual=name.replaceAll('%7E','~');
      if(actual===url&&records.length)
        return {...result,source:String(result.source)+'\ncorridorRepairs.push(...'+JSON.stringify(records)+');'};
      if(actual===r24)
        return {...result,source:'export const railBridgeProfiles=[]; export const railShoulders=[];'};
      if(actual===lifeData){
        const history=diagnostic?r21Corridors.map(({heldBySharedDeck,...profile})=>profile):r21Corridors;
        return {...result,source:'export const railCorridors='+JSON.stringify(history)+';'};
      }
      return result;
    }});
    try {return await run(base);} finally {hook.deregister();}
  },{baseRevision, transitSurfaces:true});
}

export function trackProbe(payload,key,band=Infinity){
  return laneSurface(payload,null,mesh=>mesh.key===key?[0,mesh.indices.length]:undefined,band);
}

function project(path,p,lo,hi){
  const {points,lengths,hidden}=path;
  let best;
  for(let i=1;i<lengths.length;i++){
    if(lengths[i]<lo)continue;
    if(lengths[i-1]>hi)break;
    const x=points[i*3-3],y=points[i*3-2],dx=points[i*3]-x,dy=points[i*3+1]-y,d=dx*dx+dy*dy;
    if(!d)continue;
    const t=Math.max(0,Math.min(1,((p[0]-x)*dx+(p[1]-y)*dy)/d));
    const s=lengths[i-1]+t*(lengths[i]-lengths[i-1]);
    if(s<lo-.01||s>hi+.01)continue;
    const gap=Math.hypot(p[0]-x-t*dx,p[1]-y-t*dy);
    if(!best||gap<best.gap)best={s,gap,hidden:Boolean(hidden[i-1])};
  }
  return best;
}

export function matchedPath(record,pathSpec){
  const spec=routes.find(r=>r.id===pathSpec.route);
  const path=decodePath(spec.paths[pathSpec.pathIndex]);
  const [a,b]=pathSpec.terminalStations.map(t=>t.stationM),lo=Math.min(a,b),hi=Math.max(a,b);
  const knots=record.profiles.flatMap(({points},i)=>i?points.slice(1):points);
  const hits=knots.map(p=>project(path,p,lo-.08,hi+.08));
  assert.ok(hits.every(Boolean),record.id+' missing route projection');
  const from=samplePath(path,a),to=samplePath(path,b);
  const ties=[knots[0],knots.at(-1)];
  return {path,hits,knots,ties:[from.h-ties[0][2],to.h-ties[1][2]],reverse:a>b,
    maxOffset:Math.max(...hits.map(p=>p.gap)),
    hidden:hits.filter(p=>p.hidden).length,
    backwards:hits.slice(1).filter((p,i)=>(p.s-hits[i].s)*(a>b?-1:1)<=0).length,
  };
}

function sectionSamples(record){
  return record.profiles.flatMap(({id,points})=>points.slice(1).flatMap(([E,N,H],i)=>{
    const [e,n,h]=points[i],dx=E-e,dy=N-n;
    return [.18,.5,.82].map(t=>({id,e:e+t*dx,n:n+t*dy,h:h+t*(H-h),dx,dy}));
  }));
}

export async function surveyCorridors(base,records,report,generate=false){
  const {listenForTiles}=await import(new URL('client/workers/tile-worker.js',base));
  const tiles=new Map(),read=clientReader(listenForTiles);
  async function load(e,n) {
    for(const de of [-1.4,1.4])for(const dn of [-1.4,1.4]){
      const [x,y]=tileOf(0,e+de,n+dn), key=[x,y].join('/');
      if(tiles.has(key))continue;
      const tile=await read(x,y);
      tiles.set(key,['gnd.rail','gnd.terrain','gnd.water'].map(m=>trackProbe(tile,m)));
    }
  }
  for(const record of records){
    const gauge=record.services.includes('CP-Vouga')?1:1.668,deck=[];
    const samples=sectionSamples(record);
    for(const {e,n} of samples)await load(e,n);
    const at=(index,e,n,h)=>{
      const [x,y]=tileOf(0,e,n);
      let found;
      for(const [a,b] of [[x,y],[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){
        const f=tiles.get([a,b].join('/'))?.[index]?.(e,n,h);
        if(f!==undefined&&(found===undefined||Math.abs(f-h)<Math.abs(found-h)))found=f;
      }
      return found;
    };
    let largest=0,missing=0;
    const band=[];
    for(const p of samples){
      const h=p.h+.175,heads=railheadPair((e,n,y)=>at(0,e,n,y),p.e,p.n,p.dx,p.dy,h,gauge);
      for(const observed of heads){
        if(observed===undefined)missing++;
        else largest=Math.max(largest,Math.abs(observed-h));
        if(observed===undefined||Math.abs(observed-h)>.30)band.push([p.id,p.e,p.n,h,observed]);
      }
      if(p.id!==record.id)continue;
      const terrain=at(1,p.e,p.n,h)??-Infinity,water=at(2,p.e,p.n,h)??-Infinity;
      deck.push({e:p.e,n:p.n,ground:Math.max(terrain,water),h:p.h});
    }
    const clearance=deck.filter(p=>Number.isFinite(p.ground)).map(p=>p.h-p.ground);
    const paths=[], running=[], witnesses=[], joints=[];
    const witness=(e,n,dx,dy,h)=>{
      const [x,y]=tileOf(0,e,n);
      if(Math.min(e-x*512,y*512+512-n,(x+1)*512-e,n-y*512)<1.4)return;
      witnesses.push([e,n,dx,dy,h].map(v=>+v.toFixed(5)));
    };
    if(generate)for(const p of samples.filter((_,i)=>i%12===0))witness(p.e,p.n,p.dx,p.dy,p.h+.175);
    for(const p of record.paths){
      const {path,ties,maxOffset,hidden,backwards,hits,knots}=matchedPath(record,p);
      const [a,b]=p.terminalStations.map(t=>t.stationM), dir=Math.sign(b-a), shoulders=[];
      if(p.pathIndex===0){
        const [lo,hi]=[a,b].sort((x,y)=>x-y);
        for(const [kind,points] of [['abutment',record.terminals.map(t=>[t.east,t.north])],['outer',record.outerTies]]){
          for(const [i,point] of points.entries()){
            const {s}=project(path,point,lo-.08,hi+.08),sense=i?-dir:dir;
            const sections=[];
            for(const distance of [-4,-.8,-.4,.4,.8,4]){
              const q=samplePath(path,s+sense*distance,{},.6);
              await load(q.e,q.n);
              const pair=railheadPair((e,n,h)=>at(0,e,n,h),q.e,q.n,q.de,q.dn,q.h+12,gauge,true);
              const heads=pair.every(Boolean)?pair.map(p=>p.h):[];
              const burial=pair.filter(Boolean).map(p=>Math.max(at(1,p.e,p.n,p.h)??-Infinity,at(2,p.e,p.n,p.h)??-Infinity)-p.h);
              sections.push({distance,heads,burial});
            }
            const extrapolate=(a,b)=>a.heads.map((h,i)=>2*h-b.heads[i]);
            const first=extrapolate(sections[2],sections[1]),last=extrapolate(sections[3],sections[4]);
            const step=first.length===2&&last.length===2?Math.max(...first.map((h,i)=>Math.abs(h-last[i]))):undefined;
            joints.push({kind,end:i,step,maxBurial:Math.max(...sections.flatMap(p=>p.burial)),
              outerFourMetres:sections[0].heads,sections});
          }
        }
      }
      for(const [s,toward] of [[a,dir],[b,-dir]]){
        const values=[];
        for(const offset of [2,0,-1,-2,-4,-8,-12,-16,-24,-36,-48,-60,-90,-120]){
          const q=samplePath(path,s+toward*offset,{},.6);
          await load(q.e,q.n);
          const heads=railheadPair((e,n,y)=>at(0,e,n,y),q.e,q.n,q.de,q.dn,q.h+3,gauge);
          const h=heads.every(Number.isFinite)?(heads[0]+heads[1])/2:undefined;
          values.push([offset,h!==undefined?+(h-q.h-.067).toFixed(3):null,h!==undefined?+h.toFixed(3):null,+(q.h+.067).toFixed(3)]);
        }
        shoulders.push(values);
      }
      paths.push({ties,maxOffset,hidden,backwards,shoulders});
      if(!generate)continue;
      const ends=[];
      for(const [s,toward,i] of [[a,dir,0],[b,-dir,1]]){
        const values=[],close=[];
        for(let distance=2;distance<=320;distance+=2){
          const station=s-toward*distance;
          if(station<=.1||station>=path.length-.1)break;
          const q=samplePath(path,station,{},.6);
          await load(q.e,q.n);
          const heads=railheadPair((e,n,y)=>at(0,e,n,y),q.e,q.n,q.de,q.dn,q.h+3,gauge);
          if(!heads.every(Number.isFinite)){close.length=0;continue;}
          const h=(heads[0]+heads[1])/2;
          values.push({station,h,distance,q});
          close.push(Math.abs(h-q.h-.067)<.19);
          if(close.length>7)close.shift();
          if(distance>=32&&close.length===7&&close.every(Boolean))break;
        }
        assert.ok(values.length>=12,record.id+' lacks approachable rails');
        const join=samplePath(path,s),outer=values.at(-1),delta=outer.h-outer.q.h-.067;
        assert.ok(Math.abs(delta)<.23,record.id+' cannot rejoin the baked rail path: '+JSON.stringify([i,outer.distance,delta]));
        for(const row of values.filter((_,j)=>!(j%8)))witness(row.q.e,row.q.n,row.q.de,row.q.dn,row.h);
        const end=knots[i?knots.length-1:0];
        ends.push({tie:[s,join.e,join.n,end[2]+.175],values,reach:outer.distance,delta});
      }
      const points=knots.map((q,i)=>[hits[i].s,q[2]+.175]);
      for(const {values} of ends)points.push(...values.map(q=>[q.station,q.h]));
      points.sort((a,b)=>a[0]-b[0]);
      running.push({route:p.route,direction:p.pathIndex,ties:ends.map(p=>p.tie.map(v=>+v.toFixed(4))),
        heads:points.map(p=>p.map(v=>+v.toFixed(4)))});
      paths.at(-1).extensions=ends.map(({reach,delta})=>[reach,+delta.toFixed(3)]);
    }
    report({id:record.id,heads:samples.length*2,largest,missing,misses:band.length,
      worst:band.slice(0,4),minClearance:Math.min(...clearance),maxClearance:Math.max(...clearance),paths,joints,
      ...(generate&&{data:{id:record.id,gauge,witnesses,running}})});
  }
}

if(import.meta.main){
  const args=process.argv.slice(2);
  const file=args.find(a=>a.startsWith('--data='))?.slice(7),data=[];
  const records=candidates.filter(r=>(!file||r.id!==retainedGrade)&&(!args.some(a=>/^\d+$/.test(a))||args.includes(String(r.id))));
  await withRailBundle(args.includes('--current')?[]:records,
    base=>surveyCorridors(base,records,({data:record,...row})=>{
      console.log(JSON.stringify(row));
      if(record)data.push(record);
    },Boolean(file)));
  if(file)writeFileSync(file,JSON.stringify(data)+'\n');
}
