import { writeFileSync } from 'node:fs';
import { project,unproject } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { buildProps } from '../../client/props/build.js';
import { Mesh } from '../../client/props/mesh.js';
import { TREES } from '../../client/props/trees.js';
import { tileReader,createWorld } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { modelFor,ray } from './w346-r23-approaches.mjs';
import { auditThree as THREE } from './w346-r24-audit.mjs';
import { outline } from './w346-r25-ground.mjs';
import { ids } from './w346-r28-ground.mjs';

const SIZE=512, TAN=Math.tan(67*Math.PI/360), ASPECT=16/9;
const fronts={
  [ids[0]]:[0],
  [ids[1]]:[0],
  [ids[2]]:[0,1,3,2],
  [ids[3]]:[10,11],
  [ids[4]]:[0],
  [ids[5]]:[18],
  [ids[6]]:[11],
  [ids[7]]:[1,2],
};
const add=(a,b,s=1)=>a.map((v,i)=>v+b[i]*s);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0);
const length=(a)=>Math.hypot(...a);
const norm=(a)=>a.map(v=>v/length(a));
const lerp=(a,b,t)=>a+(b-a)*t;
function basis(direction) {
  const forward=norm(direction), right=norm([forward[1],-forward[0],0]);
  const [a,b,c]=right,[x,y,z]=forward;
  return {forward,right,up:[b*z-c*y,c*x-a*z,a*y-b*x]};
}

function coordinates(point,eye,{forward,right,up}) {
  const v=sub(point,eye), d=dot(v,forward);
  return [dot(v,right)/d,dot(v,up)/d,d];
}

function viewport(vertices,eye,axes) {
  const xy=vertices.map(p=>coordinates(p,eye,axes));
  if(xy.some(p=>p[2]<=.3)) return null;
  const xs=xy.map(p=>p[0]),ys=xy.map(p=>p[1]);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}

function aim(eye,point,vertices) {
  let unit=norm(sub(point,eye));
  for(let i=0;i<3;i++) {
    const axes=basis(unit), box=viewport(vertices,eye,axes);
    if(!box) return null;
    unit=norm(add(add(unit,axes.right,(box[0]+box[2])/2),axes.up,(box[1]+box[3])/2));
  }
  return basis(unit);
}

function corners(min,max) {
  return [min[0],max[0]].flatMap(x=>[min[1],max[1]].flatMap(y=>
    [min[2],max[2]].map(z=>[x,y,z])));
}

const shapeCache=new Map();
function treeShape(key) {
  if(!shapeCache.has(key)) {
    const far=key.endsWith('@far'), name=key.replace(/@far$/,'');
    const builder=TREES[name];
    if(!builder) return null;
    const mesh=new Mesh(), min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
    builder(mesh,far);
    for(let i=0;i<mesh.positions.length;i++) {
      const axis=i%3,value=mesh.positions[i];
      min[axis]=Math.min(min[axis],value);
      max[axis]=Math.max(max[axis],value);
    }
    shapeCache.set(key,corners(min,max));
  }
  return shapeCache.get(key);
}

function treeBoxes(read,zone,e,n) {
  const result=[];
  for(let i=Math.floor((e-160)/SIZE);i<=Math.floor((e+160)/SIZE);i++)
    for(let j=Math.floor((n-160)/SIZE);j<=Math.floor((n+160)/SIZE);j++) {
      const tile=read(zone,i,j);
      if(!tile) continue;
      for(const {model,matrices:m} of buildProps(tile,{level:0,quality:'high',detail:2}).instances) {
        const shape=treeShape(model);
        if(!shape) continue;
        for(let k=0;k<m.length;k+=16) {
          if(Math.hypot(i*SIZE+m[k+12]-e,j*SIZE-m[k+14]-n)>160) continue;
          const vertices=shape.map(p=>[0,2,1].map((axis,r)=>{
            const v=m[k+12+axis]+p.reduce((sum,value,l)=>sum+m[k+4*l+axis]*value,0);
            return r===0 ? i*SIZE+v : r===1 ? j*SIZE-v : v;
          }));
          const lo=[0,1,2].map(axis=>Math.min(...vertices.map(p=>p[axis]))-.14);
          const hi=[0,1,2].map(axis=>Math.max(...vertices.map(p=>p[axis]))+.14);
          result.push({lo,hi,vertices:corners(lo,hi)});
        }
      }
    }
  return result;
}

function crossesBox(first,last,{lo,hi}) {
  let from=0,to=1;
  for(let axis=0;axis<3;axis++) {
    const delta=last[axis]-first[axis];
    if(Math.abs(delta)<1e-8) {
      if(first[axis]<lo[axis] || first[axis]>hi[axis]) return false;
      continue;
    }
    const a=(lo[axis]-first[axis])/delta,b=(hi[axis]-first[axis])/delta;
    from=Math.max(from,Math.min(a,b)); to=Math.min(to,Math.max(a,b));
    if(from>=to) return false;
  }
  return true;
}

function hit(view,eye,axes,x,y) {
  const direction=add(add(axes.forward,axes.right,x),axes.up,y);
  const result=ray(eye,add(eye,direction,135),view.faces,1);
  return result.found ? add(eye,direction,135*result.nearest) : null;
}

function assess(view,eye,axes,{divisions=7,strict=false}={}) {
  const box=viewport(view.vertices,eye,axes);
  if(!box || Math.max(Math.abs(box[0]),Math.abs(box[2]))>TAN*ASPECT*.97 ||
      Math.max(Math.abs(box[1]),Math.abs(box[3]))>TAN*.97) return null;
  const centre=hit(view,eye,axes,0,0);
  if(!centre || length(sub(centre,eye))<30 || length(sub(centre,eye))>80) return null;
  const width=(box[2]-box[0])/(2*TAN*ASPECT),height=(box[3]-box[1])/(2*TAN);
  const {world,trees,entry}=view;
  const target={id:entry.id,osmIds:entry.osmIds??[]};
  const exposed=p=>p[2]>=world.ground(entry.zone,p[0],p[1]).h+.035;
  if(!exposed(centre)) return null;
  const blocked=p=>world.blocked(entry.zone,...eye,...sub(p,eye),target);
  const wooded=p=>trees.some(tree=>crossesBox(eye,p,tree));
  if(strict && (blocked(centre) || wooded(centre))) return null;
  const targets=[];
  for(let i=0;i<divisions;i++) for(let j=0;j<divisions;j++) {
    const p=hit(view,eye,axes,lerp(box[0],box[2],(i+.5)/divisions),lerp(box[1],box[3],(j+.5)/divisions));
    if(p && exposed(p)) {
      if(strict && (blocked(p) || wooded(p))) return null;
      targets.push(p);
    }
  }
  if(!targets.length) return null;
  let buildingHits=0,treeHits=0;
  if(!strict) for(const p of [centre,...targets]) {
    if(blocked(p)) buildingHits++;
    if(wooded(p)) treeHits++;
  }
  // Sample projected tree-box overlaps as well as the regular facade grid.
  // This catches thin trunks that can fit between the regular rays.
  for(const tree of trees) {
    const b=viewport(tree.vertices,eye,axes);
    if(!b) continue;
    const left=Math.max(box[0],b[0]),right=Math.min(box[2],b[2]);
    const low=Math.max(box[1],b[1]),high=Math.min(box[3],b[3]);
    if(left>=right || low>=high) continue;
    for(const a of [.2,.5,.8]) for(const k of [.2,.5,.8]) {
      const p=hit(view,eye,axes,lerp(left,right,a),lerp(low,high,k));
      if(p && exposed(p) && crossesBox(eye,p,tree)) treeHits++;
    }
  }
  return {centre,width,height,buildingHits,treeHits,rays:targets.length+1};
}

export function makeView(id,read=tileReader('data/tiles-v10'),world=createWorld(read)) {
  const entry=LANDMARKS.find(e=>e.id===id),{zone,lat,lon,rotationDeg}=entry;
  const [e,n]=project(zone,lon,lat),yaw=-rotationDeg*Math.PI/180, c=Math.cos(yaw),s=Math.sin(yaw);
  const xy=([x,z])=>[e+c*x+s*z,n+s*x-c*z];
  const faces=modelFor(entry,true,THREE);
  // Quantise duplicate vertices only for projection. Occlusion rays use
  // the complete geometry, including the tower and roof.
  const vertices=[...new Map(faces.flatMap(({a,u,v})=>[a,add(a,u),add(a,v)])
    .map(p=>[p.map(a=>a.toFixed(3)).join(),p])).values()];
  return {entry,xy,faces,vertices,world,trees:treeBoxes(read,zone,e,n)};
}

export function evidence(view,camera) {
  const xy=project(view.entry.zone,camera.lon,camera.lat);
  const {yaw,pitch}=camera, c=Math.cos(pitch);
  return assess(view,[...xy,camera.h],basis([-Math.sin(yaw)*c,Math.cos(yaw)*c,Math.sin(pitch)]),{divisions:9});
}

export function findView(id,view=makeView(id)) {
  const {entry,xy,world,vertices}=view, ring=outline(id);
  const origin=xy([0,0]), candidates=[];
  const ground=world.ground(entry.zone,...origin).h;
  for(const i of fronts[id]) {
    const a=xy(ring[i]),b=xy(ring[(i+1)%ring.length]);
    const mid=a.map((v,k)=>(v+b[k])/2);
    const tangent=norm(sub(b,a));
    const perpendicular=[tangent[1],-tangent[0]];
    const outward=dot(perpendicular,sub(mid,origin))>0 ? perpendicular : perpendicular.map(v=>-v);
    const angle=Math.atan2(outward[0],outward[1]);
    const target=[...mid,ground+entry.heightM*.48];
    for(const distance of [30.5,32,35,39,45,52,62,74]) for(const offset of [0,.16,-.16,.33,-.33,.5,-.5,.67,-.67,.85,-.85,1.02,-1.02]) {
      const bearing=angle+offset;
      const point=add(mid,[Math.sin(bearing),Math.cos(bearing)],distance);
      const grade=world.ground(entry.zone,...point);
      if(grade.water) continue;
      for(const elevation of [1.65,3.8,6,9,12,16,20,25,29,34,40]) {
        const eye=[...point,grade.h+elevation],axes=aim(eye,target,vertices);
        if(!axes) continue;
        const box=viewport(vertices,eye,axes);
        const fill=Math.max((box[2]-box[0])/(2*TAN*ASPECT),(box[3]-box[1])/(2*TAN));
        candidates.push({eye,axes,score:fill-elevation*.004-Math.abs(offset)*.037});
      }
    }
  }
  for(const {eye,axes} of candidates.sort((a,b)=>b.score-a.score)) {
    const report=assess(view,eye,axes,{divisions:9,strict:true});
    if(!report || report.buildingHits || report.treeHits) continue;
    const [lon,lat]=unproject(entry.zone,eye[0],eye[1]),[tlon,tlat]=unproject(entry.zone,...report.centre);
    const [x,y,z]=axes.forward;
    const shot={name:id,lat,lon,h:+eye[2].toFixed(5),yaw:Math.atan2(-x,y),pitch:Math.asin(z),
      target:{lat:tlat,lon:tlon,h:report.centre[2]},time:15,date:'2026-06-21',wait:60,mode:'fly',weather:'clear_nortada'};
    if(!checkPose(world,shot).before.bad) return shot;
  }
  throw Error('No clear 30–80 m framing for '+id);
}

if (import.meta.main) {
  const file=process.argv[2];
  if (!file) throw Error('Provide an unused output path');
  const cameras=ids.map(id=>{
    const view=makeView(id), camera=findView(id,view);
    console.log(id,evidence(view,camera),camera.h);
    return camera;
  });
  writeFileSync(file,JSON.stringify(cameras,null,2)+'\n',{flag:'wx'});
}
