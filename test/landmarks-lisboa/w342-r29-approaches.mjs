import { project, unproject } from '../../shared/geo.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { buildProps } from '../../client/props/build.js';
import { TREES } from '../../client/props/trees.js';
import { Mesh } from '../../client/props/mesh.js';
import { LANDMARKS, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';
import { cast, meshes } from './w342-r26-scan.mjs';

// Facing surveyed walls, keyed by outer-ring edge. Heights are relative
// to the same landmark datum used by the renderer.
export const choices = {
  'teatro-da-trindade': [[13,14,16,11,6], 9.8],
  'torre-vts-de-alges': [[2,4,3,1], 23],
  monumental: [[2,4,6,8,10,0], 15],
  'armazens-do-chiado': [[51,52,50,0], 12.6],
  'pacos-do-concelho-de-sintra': [[8,7,9,13], 8.7],
  'mesquita-central-de-lisboa': [[7,8,6], 7],
  infinity: [[0,1,6,10,11,16,21,22,27],42],
  'igreja-da-memoria': [[7,8,6,9], 12.8],
};

const size = TILE_SIZE[0];
const models = new Map();
function bounds(model) {
  if (!models.has(model)) {
    const mesh = new Mesh();
    TREES[model](mesh, false);
    const lo = [Infinity, Infinity, Infinity], hi = lo.map(v => -v);
    for (let i=0;i<mesh.positions.length;i++) {
      const axis=i%3, value=mesh.positions[i];
      lo[axis]=Math.min(lo[axis],value);
      hi[axis]=Math.max(hi[axis],value);
    }
    models.set(model,{lo,hi});
  }
  return models.get(model);
}


export function treeScreen(read) {
  const cache = new Map();
  function trees(x,y) {
    const key=x+'/'+y;
    if (cache.has(key)) return cache.get(key);
    const tile=read(0,x,y);
    const result=[];
    if (tile) for (const {model,matrices:m} of buildProps(tile,{level:0,detail:1}).instances) {
      if (!Object.hasOwn(TREES,model)) continue;
      const {lo,hi}=bounds(model);
      for (let i=0;i<m.length;i+=16) {
        const [u,h,v]=[m[i+12]+x*size,m[i+13],-m[i+14]+y*size];
        const corners=[];
        for(const a of [lo[0],hi[0]]) for(const b of [lo[1],hi[1]]) for(const c of [lo[2],hi[2]]) {
          corners.push([u+a*m[i]+b*m[i+4]+c*m[i+8],h+a*m[i+1]+b*m[i+5]+c*m[i+9],
            v-a*m[i+2]-b*m[i+6]-c*m[i+10]]);
        }
        const mins=corners[0].map((_,k)=>Math.min(...corners.map(p=>p[k]))-.38);
        const maxs=corners[0].map((_,k)=>Math.max(...corners.map(p=>p[k]))+.38);
        result.push([mins,maxs]);
      }
    }
    cache.set(key,result);
    return result;
  }
  return (origin,delta) => {
    const [e,,n]=origin, [de,,dn]=delta;
    for(let x=Math.floor((Math.min(e,e+de)-15)/size);x<=Math.floor((Math.max(e,e+de)+15)/size);x++) {
      for(let y=Math.floor((Math.min(n,n+dn)-15)/size);y<=Math.floor((Math.max(n,n+dn)+15)/size);y++) {
        for(const [mins,maxs] of trees(x,y)) {
          let start=0,end=1;
          for(let k=0;k<3 && start<=end;k++) {
            if(Math.abs(delta[k])<1e-8) {
              if(origin[k]<mins[k]||origin[k]>maxs[k]) start=2;
            } else {
              const a=(mins[k]-origin[k])/delta[k],b=(maxs[k]-origin[k])/delta[k];
              start=Math.max(start,Math.min(a,b));
              end=Math.min(end,Math.max(a,b));
            }
          }
          if(start<=end) return true;
        }
      }
    }
    return false;
  };
}

export function framing(world,treeBlocked,scene,record,view) {
  const [e,n]=project(0,view.lon,view.lat);
  const target={id:record.id,osmIds:record.osmIds};
  let visible=0, trees=0, neighbours=0;
  // Sample the centre and adjacent parts of a 67 degree perspective.
  for (const a of [-.135,0,.135]) for (const b of [-.105,0,.105]) {
    const {front,back}=cast(scene,view,a,b);
    const pitch=view.pitch+b,yaw=view.yaw+a, span=front?.t??48;
    const dx=-span*Math.cos(pitch)*Math.sin(yaw),dn=span*Math.cos(pitch)*Math.cos(yaw),dh=span*Math.sin(pitch);
    if (world.blocked(0,e,n,view.h,dx,dn,dh,target,true)) neighbours++;
    else if (treeBlocked([e,view.h,n],[dx,dh,dn])) trees++;
    else if (front && front.t<122 && (!back || front.t<=back.t+.04) &&
      !world.blocked(0,e,n,view.h,dx,dn,dh,target)) visible++;
  }
  return {visible,trees,neighbours};
}


const verticalFov=67*Math.PI/180, halfV=Math.tan(verticalFov/2), halfH=halfV*16/9;

export function aboveGrade(scene,world) {
  const unique=new Map();
  for(const {triangle} of scene.triangles) for(const [x,y,z] of triangle) {
    const key=[x,y,z].join('/');
    if(unique.has(key)) continue;
    const [e,n]=scene.frame.position(x,z),h=scene.frame.base+y;
    unique.set(key,h>=world.ground(0,e,n).h-.45 ? [e,h,n] : null);
  }
  return [...unique.values()].filter(Boolean);
}

export function projectedBox(points,[e,h,n],yaw,pitch) {
  const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
  const box=[Infinity,Infinity,-Infinity,-Infinity];
  for(const [x,y,z] of points) {
    const u=x-e,v=y-h,w=z-n;
    const ahead=-u*sy+w*cy,depth=ahead*cp+v*sp;
    if(depth<=.01) return [0,0,Infinity,Infinity];
    const px=(u*cy+w*sy)/(depth*halfH),py=(v*cp-ahead*sp)/(depth*halfV);
    box[0]=Math.min(box[0],px);box[2]=Math.max(box[2],px);
    box[1]=Math.min(box[1],py);box[3]=Math.max(box[3],py);
  }
  return box;
}

function silhouetteSamples(points) {
  const selected=new Set();
  for(let i=0;i<24;i++)for(const p of [-2,-.55,0,.55,2]){
    const a=2*Math.PI*i/24, u=Math.cos(a),v=Math.sin(a);
    let extreme=-Infinity,choice;
    for(const point of points){
      const value=point[0]*u+point[1]*p+point[2]*v;
      if(value>extreme){extreme=value;choice=point;}
    }
    selected.add(choice);
  }
  return [...selected];
}


export function silhouetteClearance(world,treeBlocked,scene,record,view,box) {
  const [x,y]=project(0,view.lon,view.lat);
  const target={id:record.id,osmIds:record.osmIds};
  const sy=Math.sin(view.yaw),cy=Math.cos(view.yaw),sp=Math.sin(view.pitch),cp=Math.cos(view.pitch);
  let hits=0, trees=0, neighbours=0;
  for(let i=0;i<7;i++)for(let j=0;j<7;j++){
    const a=(box[0]+(box[2]-box[0])*(i+.5)/7)*halfH;
    const b=(box[1]+(box[3]-box[1])*(j+.5)/7)*halfV;
    const e=-sy*cp+a*cy+b*sy*sp,n=cy*cp+a*sy-b*cy*sp,h=sp+b*cp;
    const yaw=Math.atan2(-e,n),pitch=Math.atan2(h,Math.hypot(e,n));
    const {front}=cast(scene,view,yaw-view.yaw,pitch-view.pitch);
    if(!front) continue;
    hits++;
    const scale=front.t/Math.hypot(e,n,h);
    const ray=[e*scale,h*scale,n*scale];
    if(treeBlocked([x,view.h,y],ray)) trees++;
    if(world.blocked(0,x,y,view.h,ray[0],ray[2],ray[1],target,true)) neighbours++;
  }
  return {hits, trees, neighbours};
}

function cameraFor(world,treeBlocked,scene,record) {
  const ring=SURVEYS.get(record.id)[0].points[0], [edges,preferredHeight]=choices[record.id];
  const points=aboveGrade(scene,world), samples=silhouetteSamples(points);
  const mean=key=>(Math.min(...samples.map(v=>v[key]))+Math.max(...samples.map(v=>v[key])))/2;
  const e0=mean(0), h0=mean(1), n0=mean(2);
  let best, bestScore=-Infinity, bestOcclusions=Infinity;
  for (const edge of edges) {
    const [x,z]=ring[edge],[u,v]=ring[(edge+1)%ring.length],w=Math.hypot(u-x,v-z);
    if(w<.2) continue;
    const angle=Math.atan2(-(v-z)/w,(u-x)/w);
    for(const turn of [0,.16,-.16,.33,-.33,.53,-.53,.81,-.81,1.15,-1.15]) {
      for(const d of [33,39,47,55,64,73]) {
        const [e,n]=scene.frame.position((x+u)/2+Math.sin(angle+turn)*d,(z+v)/2+Math.cos(angle+turn)*d);
        const [lon,lat]=unproject(0,e,n), ground=world.ground(0,e,n).h;
        for(const height of [9,15,23,31,40,48,57,65,70,75,4,1.65]) {
          const h=+(ground+height).toFixed(3);
          let yaw=Math.atan2(e-e0,n0-n),pitch=Math.atan2(h0-h,Math.hypot(e0-e,n0-n));
          for(let iter=0;iter<2;iter++){
            const [a,b,c,d]=projectedBox(samples,[e,h,n],yaw,pitch);
            yaw-=Math.atan((a+c)*halfH/2);
            pitch+=Math.atan((b+d)*halfV/2);
          }
          const envelope=projectedBox(points,[e,h,n],yaw,pitch);
          if(envelope.some(v=>!Number.isFinite(v)||Math.abs(v)>1.005))continue;
          const width=(envelope[2]-envelope[0])/2,heightShare=(envelope[3]-envelope[1])/2;
          const score=.62*Math.max(width,heightShare)+.38*Math.min(width,heightShare)-.001*Math.abs(height-8)-.25*Math.max(0,Math.abs(pitch)-.37);
          if(bestOcclusions===0 && score<=bestScore)continue;
          const view={name:record.id,lat,lon,h,yaw,pitch,time:15,date:'2026-06-21',weather:'clear_nortada',
            mode:'fly',wait:70};
          const {front,back}=cast(scene,view);
          if(!front||front.t<30||front.t>80||(back&&back.t<front.t-.04))continue;
          if(Math.abs(front.point[1]-preferredHeight)>Math.max(6.1,record.heightM*.54))continue;
          const [te,tn]=scene.frame.position(front.point[0],front.point[2]),targetH=scene.frame.base+front.point[1];
          const target={id:record.id,osmIds:record.osmIds};
          if(treeBlocked([e,h,n],[te-e,targetH-h,tn-n])||world.blocked(0,e,n,h,te-e,tn-n,targetH-h,target))continue;
          // Place the collider endpoint just inside the surveyed face.
          const [tlon,tlat]=unproject(0,e+(te-e)*1.002,n+(tn-n)*1.002);
          view.target={lat:tlat,lon:tlon,h:h+(targetH-h)*1.002};
          if(checkPose(world,view).before.bad)continue;
          const grid=framing(world,treeBlocked,scene,record,view);
          if(grid.visible>=7&&!grid.neighbours&&!grid.trees){
            const wide=silhouetteClearance(world,treeBlocked,scene,record,view,envelope);
            const occlusions=wide.trees+wide.neighbours;
            if(occlusions)continue;
            if(occlusions>bestOcclusions || (occlusions===bestOcclusions && score<=bestScore))continue;
            best=view;bestScore=score;bestOcclusions=occlusions;
            if(!occlusions&&score>.74)return view;
          }
        }
      }
    }
  }
  return best;
}

export function approaches(read = tileReader('data/tiles-v10'), ids = Object.keys(choices)) {
  const world=createWorld(read), treeBlocked=treeScreen(read);
  return ids.map(id=>{
    const record=LANDMARKS.find(row=>row.id===id), scene=meshes(world,id);
    try {
      const view=cameraFor(world,treeBlocked,scene,record);
      if(!view) throw Error('No clear framing for '+id);
      return view;
    } finally {disposeLandmark(scene.model);}
  });
}

if (import.meta.main) {
  const ids=process.argv.slice(2);
  console.log(JSON.stringify(approaches(undefined,ids.length?ids:undefined),null,2));
}
