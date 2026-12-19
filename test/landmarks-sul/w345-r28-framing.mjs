import { project } from '../../shared/geo.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { buildProps } from '../../client/props/build.js';
import { Mesh } from '../../client/props/mesh.js';
import { TREES, MONTADO_TREES } from '../../client/props/trees.js';
import { MONTADO_MODELS } from '../../client/props/montado.js';

const size=TILE_SIZE[0];
const verticalFov=67*Math.PI/180, aspect=16/9;
const treeBuilders={...TREES,...Object.fromEntries(MONTADO_MODELS.map((name,i)=>[name,MONTADO_TREES[i]]))};
const corners=([a,b,c],[x,y,z])=>[a,x].flatMap(e=>[b,y].flatMap(h=>[c,z].map(n=>[e,h,n])));
const treeLocalBounds=new Map();

function treeCorners(name){
  if (!treeLocalBounds.has(name)){
    const mesh=new Mesh(), lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
    treeBuilders[name](mesh,false);
    for(let i=0;i<mesh.positions.length;i++){
      const axis=i%3, value=mesh.positions[i];
      lo[axis]=Math.min(lo[axis],value);
      hi[axis]=Math.max(hi[axis],value);
    }
    const pad=[.22,.25,.22];
    treeLocalBounds.set(name,corners(lo.map((v,i)=>v-pad[i]),hi.map((v,i)=>v+pad[i])));
  }
  return treeLocalBounds.get(name);
}

export function treeWorld(read){
  const cache=new Map();
  function tileTrees(x,y){
    const key=x+'/'+y;
    if(cache.has(key)) return cache.get(key);
    const tile=read(0,x,y), trees=[];
    if(tile) for(const {model,matrices} of buildProps(tile,{level:0,quality:'high'}).instances){
      if(!Object.hasOwn(treeBuilders,model)) continue;
      for(let i=0;i<matrices.length;i+=16){
        const m=matrices.subarray(i,i+16);
        const points=treeCorners(model).map(([a,b,c])=>[
          tile.originX+m[12]+m[0]*a+m[4]*b+m[8]*c,
          m[13]+m[1]*a+m[5]*b+m[9]*c,
          tile.originY-m[14]-m[2]*a-m[6]*b-m[10]*c,
        ]);
        trees.push({e:tile.originX+m[12],n:tile.originY-m[14],points});
      }
    }
    if(cache.size>=30) cache.delete(cache.keys().next().value);
    cache.set(key,trees);
    return trees;
  }
  return (e,n,distance)=>{
    const rows=[];
    for(let i=Math.floor((e-distance)/size);i<=Math.floor((e+distance)/size);i++){
      for(let j=Math.floor((n-distance)/size);j<=Math.floor((n+distance)/size);j++){
        for(const tree of tileTrees(i,j)){
          if(Math.hypot(tree.e-e,tree.n-n)<=distance) rows.push(tree.points);
        }
      }
    }
    return rows;
  };
}

function screenBounds(points,camera,e,n){
  const tan=Math.tan(verticalFov/2);
  const c=Math.cos(camera.yaw),s=Math.sin(camera.yaw);
  const cp=Math.cos(camera.pitch),sp=Math.sin(camera.pitch);
  let minX=Infinity,minY=Infinity,near=Infinity,maxX=-Infinity,maxY=-Infinity,far=-Infinity;
  for(const [x,h,y] of points){
    const east=x-e,north=y-n,up=h-camera.h;
    const forward=north*c-east*s;
    const z=forward*cp+up*sp;
    near=Math.min(near,z);
    if(z<=.1) continue;
    const u=(east*c+north*s)/(z*tan*aspect),v=(up*cp-forward*sp)/(z*tan);
    minX=Math.min(minX,u);maxX=Math.max(maxX,u);minY=Math.min(minY,v);maxY=Math.max(maxY,v);far=Math.max(far,z);
  }
  return {minX,minY,near,maxX,maxY,far};
}

export function framing(camera,parts,frame,trees){
  const [e,n]=project(0,camera.lon,camera.lat);
  const points=parts.flatMap(part=>part.points.map(([x,y,z])=>{
    const [east,north]=frame.world(x,z);
    return [east,frame.base+y,north];
  }));
  const subject=screenBounds(points,camera,e,n);
  const width=(subject.maxX-subject.minX)/2,height=(subject.maxY-subject.minY)/2;
  const fits=subject.near>0 && subject.minX>=-.99 && subject.maxX<=.99 &&
    subject.minY>=-.99 && subject.maxY<=.99 && (width>=.30 || height>=.30);
  if(!fits) return {width,height,fits,treeOccluded:false};
  const treeOccluded=trees(e,n,Math.max(95,subject.far*1.52)).some(points=>{
    const p=screenBounds(points,camera,e,n);
    return p.far>0 && p.near<subject.far &&
      p.minX<=subject.maxX && p.maxX>=subject.minX && p.minY<=subject.maxY && p.maxY>=subject.minY;
  });
  return {width,height,fits,treeOccluded};
}
