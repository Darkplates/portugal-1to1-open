// Exercise the real adapter, material registration, sky and shadow hooks.
// Minimal CPU geometry types implement the subset the adapter uses at mount.
import {auditThree,standardShader} from '../../client/render/program-audit.mjs';
import {createTileAdapter} from '../../client/engine/render.js';
import {patchMaterial} from '../../client/sky/chunks.js';
import {isStreetSurface,patchStreetPools} from '../../client/render/night-lighting.js';
import {CascadedShadows} from '../../client/render/shadows.js';
import {clientReader} from './w354-r10-client.mjs';
import {project,tileOf} from '../../shared/geo.js';
import {readFileSync} from 'node:fs';

export const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r11.json'));
class Group {
  userData={}; children=[]; visible=true;
  position={set:(x,y,z)=>Object.assign(this.position,{x,y,z})};
  matrixWorld={copy(){},multiplyMatrices(){}};
  add(o){this.children.push(o)}
  updateMatrix(){}
  updateWorldMatrix(){}
}
class Box3 {
  constructor(min,max){Object.assign(this,{min,max})}
  getBoundingSphere(s){return s}
  setFromObject(){return this}
  isEmpty(){return false}
  expandByScalar(){}
}
class BufferGeometry extends auditThree.BufferGeometry {
  attributes={};
  setAttribute(k,v){this.attributes[k]=v;return this}
  setIndex(index){this.index=index}
}
const THREE={...auditThree,Group,Box3,BufferGeometry,Sphere:class {},
  Mesh:class extends Group {constructor(geometry,material){super();Object.assign(this,{geometry,material})}},
  BufferAttribute:class {constructor(array,itemSize,normalized){Object.assign(this,{array,itemSize,normalized})}},
  LineBasicMaterial:auditThree.Material,
  MeshStandardMaterial:class extends auditThree.MeshStandardMaterial {
    constructor(opts){super({transparent:false,opacity:1,depthWrite:true,visible:true,...opts})}
  }
};

export async function makeView({includeDefaultVisibility=false}={}){
  const ctx={THREE,scene:new Group(),player:{zone:0},uniforms:{},settings:{quality:'high'},
    services:{materials:new Map()}};
  ctx.services.sky={patchMaterial:m=>patchMaterial(m,ctx)};
  const adapter=await createTileAdapter(ctx,true);
  const csm=new CascadedShadows(ctx);
  const read=clientReader();
  return async camera=>{
    const [e,n]=project(0,camera.lon,camera.lat);
    const [x0,y0]=tileOf(0,e-200,n-200), [x1,y1]=tileOf(0,e+200,n+200);
    const meshes=[];
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
      const payload=await read(x,y);
      const tile={...payload,instances:[],payload};
      adapter.mount(tile,{e,n});
      adapter.show(tile,true);
      for(const mesh of tile.staticMeshes) {
        const m=mesh.material;
        if(!tile.node.visible||!mesh.visible||!m||
          (includeDefaultVisibility ? m.visible===false : !m.visible))continue;
        if(isStreetSurface(m))patchStreetPools(m,{value:0});
        csm.addMaterial(m);
        meshes.push({mesh,offset:tile.node.position});
      }
    }
    return meshes;
  };
}

export function program(m){
  // r170 meshphysical starts with a directive in column one. In particular,
  // adding a blank line before it would hide a missing chunk boundary.
  const s=standardShader();
  s.vertexShader='#define STANDARD\n'+s.vertexShader;
  s.fragmentShader='#define STANDARD\n'+s.fragmentShader;
  m.onBeforeCompile(s);
  return s;
}
