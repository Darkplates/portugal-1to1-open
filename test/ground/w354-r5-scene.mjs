// Offscreen static scene. The terrain, water, street, building and prop
// geometry is from the local bake and the client builders. A shared
// daylight shader keeps the surroundings identical in both passes.
import { buildProps } from '../../client/props/build.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildWater } from '../../client/ground/build.js';
import { MONTADO_MODELS } from '../../client/props/montado.js';
import { MONTADO_TREES, montadoCanopy, TREES } from '../../client/props/trees.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { HERITAGE_MODELS } from '../../client/props/heritage-models.js';
import { HORTA_MODELS, hortaMesh } from '../../client/props/hortas.js';
import { Mesh } from '../../client/props/mesh.js';
import { CAR_MODELS } from '../../client/props/catalog.js';
import { createVehicleGeometry } from '../../client/props/vehicle-geometry.js';

export const daylight = `#version 300 es
precision highp float;
in vec4 vGroundData;
in vec2 vGroundMetres;
out vec4 result;
void main(){
  vec3 c=vGroundData.rgb;
  if (vGroundData.w>0.5) {
    // Mapped bay widths and floor heights drive this diagnostic facade.
    vec2 p=fract(vGroundMetres);
    vec2 d=abs(p-0.5);
    float edge=max(d.x*3.8,d.y*3.1);
    if(edge<1.0) c=vec3(0.64,0.598,0.52);
    if(edge<0.86) c=vec3(0.044,0.072,0.092)*(0.65+p.y);
    if(edge<0.83 && min(d.x,d.y)<0.012) c=vec3(0.41);
  }
  result=vec4(c,0);
}`;

export function sky(batch) {
  for (const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
    const rgb=y>0 ? [0.134,0.381,0.78] : [0.94,0.95,0.96];
    batch.push(x*1000,y*1000,1000,...rgb,0,0,0,0,0,0,0,0,0);
  }
}

const assets = {...TREES,...FURNITURE,...HERITAGE_MODELS};
for(const [i,name] of MONTADO_MODELS.entries()) {
  assets[name]=(mesh,far)=>far ? montadoCanopy(mesh,true) : MONTADO_TREES[i](mesh);
}
for (const [region,[open,framed]] of Object.entries(HORTA_MODELS)) {
  assets[open]=(m,far)=>hortaMesh(m,far,region,false);
  assets[framed]=(m,far)=>hortaMesh(m,far,region,true);
}
const cache = new Map();
// Attribute storage for the production vehicle geometry builder.
class Geometry {
  setAttribute(name,a) { this[name]=a.array; }
  computeBoundingBox() {}
  computeBoundingSphere() {}
}
const storage={BufferGeometry:Geometry,Float32BufferAttribute:class {
  constructor(values) { this.array=values; }
}};

function modelFor(model,far) {
  const name=model.replace(/@far$/,'');
  const key=name+Number(far);
  if(cache.has(key)) return cache.get(key);
  let mesh;
  if (assets[name]) {
    mesh=new Mesh();
    assets[name](mesh,far);
  } else if (CAR_MODELS.includes(name)) {
    const g=createVehicleGeometry(storage,name,far?2:0);
    mesh={positions:g.position,normals:g.normal,colors:g.color,paint:g.aPaint};
  } else return;
  cache.set(key,mesh);
  return mesh;
}

function* furniture(tile,opts,e,n,stats) {
  for (const {model,matrices:m,colors:tint} of buildProps(tile,opts).instances) {
    for(let i=0;i<m.length;i+=16) {
      const range=Math.hypot(tile.originX+m[i+12]-e,tile.originY-m[i+14]-n);
      if(range>95) continue;
      const mesh=modelFor(model,range>28);
      if(!mesh) {stats.missing.add(model);continue;}
      stats.props++;
      const {positions:p,normals:q,colors:c,paint}=mesh;
      const positions=new Float32Array(p.length), normals=new Float32Array(p.length);
      const colors=tint ? new Float32Array(c) : c;
      for(let j=0;j<p.length;j+=3) for(let k=0;k<3;k++) {
        const a=m[i+k],b=m[i+k+4],d=m[i+k+8];
        positions[j+k]=a*p[j]+b*p[j+1]+d*p[j+2]+m[i+k+12];
        normals[j+k]=a*q[j]+b*q[j+1]+d*q[j+2];
        if(tint && paint?.[j/3]) colors[j+k]*=tint[3*i/16+k];
      }
      yield {key:'prop',positions,normals,colors};
    }
  }
}

export function* sceneContent(tile,opts,e,n,stats) {
  const full={...opts,level:0,time:13};
  full.infillPlan=planBuildingInfill(tile,full);
  yield* buildWater(tile,full);
  yield* buildBuildings(tile,full);
  yield* furniture(tile,full,e,n,stats);
}

const grass=[0.185,0.251,0.073], sand=[0.71,0.57,0.34], water=[0.045,0.205,0.276];
const city=[0.35,0.32,0.265], stone=[0.235,0.205,0.17];
export function contextVertex(buf,v,a,i,m,tile) {
  const {attrs,positions:p,normals:q,key}=m;
  const facade=key==='bld.facade';
  const rgb=m.colors??attrs?.aColor?.array;
  let tone=key.includes('water')?water:key.includes('sand')?sand:key.includes('grass')?grass:stone;
  if(key==='gnd.terrain' && tile.landcover) {
    const span=tile.size||512;
    const {n,cls}=tile.landcover;
    const j=Math.min(n-1,Math.max(0,Math.floor(p[a]*n/span)));
    const k=Math.min(n-1,Math.max(0,Math.floor(-p[a+2]*n/span)));
    const id=cls[k*n+j];
    tone=id===1||id===2?water:id===14?sand:id===15?stone:[3,4,18,25,28].includes(id)?city:grass;
  }
  const dot=q?(0.41*q[a]+0.79*q[a+1]-0.45*q[a+2])/(Math.hypot(q[a],q[a+1],q[a+2])||1):1;
  const scale=(0.5+0.59*Math.max(0,dot))/(rgb instanceof Uint8Array?255:1);
  buf.push(v[a],v[a+1],v[a+2],(rgb?.[a]??tone[0])*scale,(rgb?.[a+1]??tone[1])*scale,
    (rgb?.[a+2]??tone[2])*scale,Number(facade),
    facade?m.uvs[2*i]/(attrs.aBayW.array[i]||2.8):0,
    facade?m.uvs[2*i+1]/(attrs.aFloorH.array[i]||3):0,0,0,0,0,0,0);
}

export function probeScenes(d,keys,save,focal) {
  const quad=[[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]];
  for(const [name,z,e,n,h,k,old,style] of [
    ['ponta',4,-23649,21049,4,3,14,14],['angra',3,68011,948,4,3,5,5],
    ['madeira',1,-9510,-22422,2.5,3,6,6],['quarteira',0,3211,-288970,2.5,3,0,18],
    ['boardwalk',0,-40915,-282000,1.5,1,0,53],['exit',0,-86490,-98937,2.25,1,0,57],
    ['merge',0,-86490,-98937,2.25,1,0,57.5],['portal',0,-89488,-104333,4.5,1,18,61],
    ['garage',0,-87560,-106230,1.75,1,0,55],['dock',0,-86490,-98937,1.75,1,0,56],
    ['carris',0,-87510,-106007,3.5,2,0,0],
  ]) {
    const [ox,oy]=z===1?[-10318,-22448]:z===3?[68011,948]:z===4?[-23649,21049]:[-87518,-105486];
    const batches=[...keys,...keys].map(()=>[]);
    for (const side of [0,1]) {
      function strip(index,offset,width,rise,mode) {
        for(const [a,b] of quad) {
          const x=offset+a*width, y=b*(name==='dock'||name==='garage'?6:18);
          batches[side*keys.length+index].push(x*focal*9/16,(y+rise)*focal/Math.SQRT2,d+(y-rise)/Math.SQRT2,
            (name==='dock'||name==='garage'?6-y:y+18),-x,mode,h,x,y,0,0,e,n,e-ox,n-oy);
        }
      }
      strip(k,0,h,0,side?style:old);
      if(name==='carris') for (const sign of [-1,1]) {
        const c=sign*0.45, head=side?0.009:0.002;
        strip(5,c,0.035,head,0);
        strip(5,c-sign*0.055,0.020,side?0.003:0.001,1);
        strip(5,c-sign*0.086,0.011,head,0);
        if(side) {
          strip(5,c+sign*0.1725,0.1375,0.005,2);
          strip(5,c-sign*0.2035,0.1065,0.005,2);
        }
      }
    }
    save('probe-'+name+d,z,batches);
  }
}
