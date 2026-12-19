import { writeFileSync } from 'node:fs';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { terrainSampler, buildTerrain, prepareMadeiraGround } from '../../client/ground/terrain.js';
import { meshRay } from '../../client/ground/audit-pavement.mjs';
import { seatBuilding } from '../../client/landmarks/ilhas/building-seating.js';
import { seatArieiro } from '../../client/landmarks/ilhas/arieiro-seating.js';
import * as islands from '../../client/landmarks/ilhas/index.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { THREE } from './three-fixture.mjs';

const SIZE=512, BIN=8;
const key=(x,z)=>Math.floor(x/BIN)+':'+Math.floor(z/BIN);
const subtract=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const round=x=>Number(x.toFixed(5));

function terrainLookup(directory, rendered) {
  const read=tileReader(directory), cache=new Map();
  function cell(zone,i,j) {
    const key=[zone,i,j].join('/');
    if(!cache.has(key)) {
      if(cache.size>=8) cache.delete(cache.keys().next().value);
      const tile=read(zone,i,j);
      const sample=tile && terrainSampler(tile);
      cache.set(key,{tile,sample});
    }
    return cache.get(key);
  }
  async function prepare(zone,i,j) {
    const cellData=cell(zone,i,j);
    if(!rendered || cellData.ray || !cellData.tile) return;
    await prepareMadeiraGround(cellData.tile);
    const mesh=buildTerrain(cellData.tile,{level:0,quality:'high',detail:1}).meshes
      .find(mesh=>mesh.key==='gnd.terrain');
    if(mesh) {
      cellData.ray=meshRay([mesh],SIZE);
      if(zone===1 && [i,j].join('/')==='-27/-20') cellData.mesh=mesh;
    }
  }
  function at(zone,e,n,useMesh) {
    const i=Math.floor(e/SIZE),j=Math.floor(n/SIZE);
    const {ray,sample}=cell(zone,i,j);
    const x=e-i*SIZE,z=n-j*SIZE;
    const h=useMesh ? ray?.(x,z) : undefined;
    return Number.isFinite(h) ? h : sample?.(x,z) ?? 0;
  }
  return { cell,prepare,at };
}

// The terrain grid crosses an edge at its easting, northing and
// SE–NW diagonal intervals. Also probe every metre for rendered cuts.
export function edgeStations(a,b,step=4) {
  const n=Math.max(2,Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])));
  const cuts=[0,1,...Array.from({length:n-1},(_,i)=>(i+1)/n)];
  for(const [x,y] of [[a[0],b[0]],[a[2],b[2]],[a[0]+a[2],b[0]+b[2]]]) {
    const from=Math.floor(Math.min(x,y)/step)+1, end=Math.max(x,y);
    for(let i=from;i*step<end;i++) cuts.push((i*step-x)/(y-x));
  }
  return cuts.sort((x,y)=>x-y);
}

function longestEdge(triangle) {
  const sides=triangle.map((p,i)=>[i,Math.hypot(...subtract(triangle[(i+1)%3],p))]);
  return sides.reduce((a,b)=>b[1]>a[1]?b:a);
}

function wallSegments(triangle, normal, name) {
  if(Math.abs(normal[1])>Math.hypot(normal[0],normal[2])*.44) return [];
  let i=0,length=0;
  for(let j=0;j<3;j++) {
    const a=triangle[j],b=triangle[(j+1)%3], d=Math.hypot(a[0]-b[0],a[2]-b[2]);
    if(d>length) {i=j;length=d;}
  }
  if(length<.7) return [];
  const a=triangle[i],b=triangle[(i+1)%3],c=triangle[(i+2)%3];
  const dx=b[0]-a[0],dz=b[2]-a[2];
  const t=((c[0]-a[0])*dx+(c[2]-a[2])*dz)/length**2;
  const mid=mix(a,b,t);
  // A steep scarp needs the plan position of the actual lower edge.
  if(t>0 && t<1 && c[1]<mid[1]-.06)
    return [[a,c],[c,b]].filter(([p,q])=>Math.hypot(q[0]-p[0],q[2]-p[2])>=.55)
      .map(([p,q])=>({a:p,b:q,name}));
  return c[1]>=mid[1]-.06 ? [{a,b,name}] : [];
}

function facesBelow(faces) {
  const bins=new Map();
  for(const [a,b,c] of faces) {
    const u=subtract(b,a),v=subtract(c,a), determinant=u[0]*v[2]-u[2]*v[0];
    if(Math.abs(determinant)<.04) continue;
    const min=[0,2].map(k=>Math.floor(Math.min(a[k],b[k],c[k])/BIN));
    const max=[0,2].map(k=>Math.floor(Math.max(a[k],b[k],c[k])/BIN));
    // Runway, water and slope patches are large. Their registered type
    // remains explicit in the report, and their solid deck can support trim.
    for(let i=min[0];i<=max[0];i++) for(let j=min[1];j<=max[1];j++) {
      const index=i+':'+j;
      if(!bins.has(index)) bins.set(index,[]);
      bins.get(index).push({a,u,v,determinant});
    }
  }
  return (x,y,z)=> {
    for(const {a,u,v,determinant} of bins.get(key(x,z))??[]) {
      const dx=x-a[0],dz=z-a[2];
      const s=(dx*v[2]-dz*v[0])/determinant,t=(dz*u[0]-dx*u[2])/determinant;
      if(s>=-1e-6 && t>=-1e-6 && s+t<=1.000001 && a[1]+u[1]*s+v[1]*t<y-.08) return true;
    }
    return false;
  };
}

function segmentIndex(segments) {
  const bins=new Map();
  for(const segment of segments) {
    const {a,b}=segment;
    for(let x=Math.floor(Math.min(a[0],b[0])/BIN);x<=Math.floor(Math.max(a[0],b[0])/BIN);x++)
      for(let z=Math.floor(Math.min(a[2],b[2])/BIN);z<=Math.floor(Math.max(a[2],b[2])/BIN);z++) {
        const index=x+':'+z;
        if(!bins.has(index)) bins.set(index,[]);
        bins.get(index).push(segment);
      }
  }
  return ([x,y,z],source) => {
    const {a,b}=source;
    for(const segment of bins.get(key(x,z))??[]) {
      const {a:p,b:q}=segment, v=q[0]-p[0],w=q[2]-p[2];
      if(segment===source || Math.min(p[1],q[1])>=y-.08) continue;
      const t=((x-p[0])*v+(z-p[2])*w)/(v*v+w*w);
      if(t<0 || t>1) continue;
      // Use other layers of the same elevation, including recessed jambs.
      const parallel=Math.abs((b[0]-a[0])*w-(b[2]-a[2])*v) <
        Math.hypot(b[0]-a[0],b[2]-a[2])*Math.hypot(v,w)*.11;
      if(parallel && Math.hypot(p[0]+v*t-x,p[2]+w*t-z)<.19 &&
        p[1]+(q[1]-p[1])*t<y-.08) return true;
    }
    return false;
  };
}

export function inspect(parts, sample, top, anchor=[0,0], declaredHeight=Infinity) {
  const segments=[], faces=[], reports={};
  let triangles=0;
  function report(rule, measure, points, name, extra={}) {
    const existing=reports[rule];
    const finding={count:(existing?.count??0)+1,worst:existing?.worst??0};
    if(measure>=finding.worst) Object.assign(finding,{
      worst:round(measure), name, points:points.map(p=>p.map(round)), ...extra,
    });
    else Object.assign(finding,existing,{count:finding.count});
    reports[rule]=finding;
  }
  for(const {triangles:facesOfPart,material,name} of parts) {
    const label=name || material;
    for(const p of facesOfPart??[]) {
      triangles++;
      if(p.some(v=>!v.every(Number.isFinite))) {
        report('nonFinite',1,[],label);
        continue;
      }
      const normal=cross(subtract(p[1],p[0]),subtract(p[2],p[0]));
      const [,length]=longestEdge(p);
      const altitude=Math.hypot(...normal)/length;
      if(length>80 && altitude<.001) report('d',length,p,label,{altitude:round(altitude)});
      else if(length>80 && altitude<length/1000) report('dSlender',length,p,label,{altitude:round(altitude)});
      for(const v of p) if(v[1]>top+10) {
        const excess=v[1]-sample(v[0],v[2])-declaredHeight;
        report('b',v[1]-top,[v],label);
        if(excess>10) report('bLocal',excess,[v],label);
      }
      faces.push(p);
      if(Math.hypot(...normal)>.001) segments.push(...wallSegments(p,normal,label));
    }
  }
  const supported=segmentIndex(segments), lower=facesBelow(faces);
  for(const source of segments) {
    const {a,b,name}=source;
    let rise=0,burial=0,high,low,continuous=0,span=0,worstSpan;
    let contactRise=0, contactHigh;
    const dx=b[0]-a[0],dz=b[2]-a[2];
    const length=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const absolute=p=>[anchor[0]+p[0],p[1],anchor[1]+p[2]];
    const stations=edgeStations(absolute(a),absolute(b));
    let previous=0;
    for(const t of stations) {
      // Ignore a point touching a neighbouring facade only at the corner.
      const p=mix(a,b,Math.min(.9999,Math.max(.0001,t)));
      const gap=p[1]-sample(p[0],p[2]);
      if(supported(p,source)) {continuous=0;previous=t;continue;}
      if(gap>rise) {rise=gap;high=p;}
      const rim=0.16/length;
      if(gap>contactRise && !lower(p[0]+dz*rim,p[1],p[2]-dx*rim) &&
          !lower(p[0]-dz*rim,p[1],p[2]+dx*rim)) {contactRise=gap;contactHigh=p;}
      if(-gap>burial) {burial=-gap;low=p;}
      continuous=gap>4 ? continuous+(t-previous)*length : 0;
      if(continuous>span) {span=continuous;worstSpan=p;}
      previous=t;
    }
    if(rise>2) report('aAbove',rise,[a,high,b],name);
    if(contactRise>2) report('aUnsupported',contactRise,[a,contactHigh,b],name);
    if(burial>2) report('aBelow',burial,[a,low,b],name);
    if(span>0 || rise>4) report('c',rise,[a,worstSpan??high,b],name,{span:round(span)});
  }
  return {triangles,reports};
}

// The standard CPU fixture exposes primitive counts only. Supply the
// existing elevation adapter's physical triangles for those primitives.
export const auditThree=THREE.DataTexture ? THREE : {
  ...THREE,
  BoxGeometry:adapter.BoxGeometry,
  CylinderGeometry:adapter.CylinderGeometry,
  SphereGeometry:adapter.SphereGeometry,
  ExtrudeGeometry:adapter.ExtrudeGeometry,
  LatheGeometry:adapter.LatheGeometry,
  DataTexture:class {
    constructor(data,width,height){this.image={data,width,height};}
    dispose(){this.image=null;}
  },
};
export async function audit({directory='data/tiles-v10', ids, rendered=false,quality='high'}={}) {
  const {byTile}=indexLandmarks([islands]), terrain=terrainLookup(directory,rendered);
  const results={};
  for(const [cell,entries] of byTile) for(const entry of entries) {
    const {id,zone,e,n,heightM,heightRef,rotationDeg}=entry;
    if(ids && !ids.includes(id)) continue;
    const [, ,i,j]=cell.split('/').map(Number);
    const x=e-i*SIZE,z=n-j*SIZE;
    const groundZ=heightRef==='sea'?0:terrain.at(zone,e,n);
    const root=entry.create(id,{THREE:auditThree,settings:{quality},services:{},zone,e,n,groundZ});
    try {
      root.position.set(x,groundZ,-z);
      root.rotation.y=-(rotationDeg??0)*Math.PI/180;
      const world={sampleGround:(e,n)=>terrain.at(zone,e,n,true)};
      await terrain.prepare(zone,i,j);
      const {tile,mesh}=terrain.cell(zone,i,j);
      if(root.children?.[0]?.userData?.foundation && tile) seatBuilding(root,{
        ...tile,originX:i*SIZE,originY:j*SIZE,
      },world);
      if(root.userData.seatArieiro && mesh) seatArieiro(root,tile,{
        position:mesh.positions,index:mesh.indices,
      });
      root.userData.seatFumaroles?.((x,z)=>{
        const c=Math.cos(root.rotation.y),s=Math.sin(root.rotation.y);
        return terrain.at(zone,e+c*x+s*z,n+s*x-c*z)-groundZ;
      });
      const levels=root.isLOD ? root.levels.map(({object})=>object):[root];
      const direct=new Set(root.children.filter(child=>!levels.includes(child)));
      root.updateMatrixWorld(true);
      const collect=parts=>parts.map(part=>({
        ...part,points:undefined,
        triangles:part.triangles?.map(p=>p.map(([x,y,z])=>[x,y,-z])),
      }));
      const shared=root.isLOD?[...direct].flatMap(object=>collect(partsFor(object,false))):[];
      const report=[];
      for(const object of levels) {
        const parts=collect(partsFor(object,false)).concat(shared);
        // Keep neighbour terrain available for long corridors and structures.
        if(rendered) {
          const cells=new Set([i+':'+j]);
          for(const {triangles} of parts) for(const p of triangles??[]) for(const v of p)
            cells.add(Math.floor(i+v[0]/SIZE)+':'+Math.floor(j+v[2]/SIZE));
          for(const key of cells) await terrain.prepare(zone,...key.split(':').map(Number));
        }
        const datum=groundZ+(root.isLOD?object.position.y:0);
        const result=inspect(parts,(x,z)=>terrain.at(zone,x+i*SIZE,z+j*SIZE,rendered),
          Number.isFinite(entry.peakM)?entry.peakM:datum+heightM,[i*SIZE,j*SIZE],heightM);
        report.push(result);
      }
      results[id]={cell,anchor:[x,groundZ,z].map(round),tiers:report};
    } finally {islands.disposeLandmark(root);}
  }
  return results;
}

if(import.meta.main) {
  const rendered=process.argv.includes('--rendered');
  const ids=process.argv.slice(2).filter(arg=>!arg.startsWith('-'));
  const quality=process.argv.find(arg=>arg.startsWith('--quality='))?.slice(10)??'high';
  const result=await audit({ids:ids.length?ids:undefined,rendered,quality});
  const out=process.argv.find(arg=>arg.startsWith('--out='))?.slice(6);
  if(out) writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  for(const [id,{tiers}] of Object.entries(result)) {
    const rows=tiers.map(({reports})=>Object.entries(reports).map(([rule,o])=>
      rule+':'+o.count+'/'+o.worst+' '+o.name).join(' '));
    if(rows.some(Boolean)) console.log(id,rows.join(' / '));
  }
}

