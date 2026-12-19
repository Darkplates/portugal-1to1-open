// Static neighbourhood depth and colour for the native Buildings readback.
// Use actual terrain, roads, water, heritage and instance transforms. Vertex
// colours approximate the non-building materials in this offscreen pass.
import { buildTerrain, buildAreas, buildRoads, buildWater } from '../../client/ground/build.js';
import { build as heritage } from '../../client/heritage/build.js';
import { build as landscape, STRIDE } from '../../client/landscape/build.js';
import { modelData } from '../../client/landscape/models.js';
import { build as decor } from '../../client/decor/build.js';
import { buildProps } from '../../client/props/build.js';
import { Mesh } from '../../client/props/mesh.js';
import { TREES } from '../../client/props/trees.js';
import { FURNITURE } from '../../client/props/furniture.js';

const models=modelData(), props=new Map();
const primitive=(count=4,cone=false)=>{
  const positions=[];
  const point=(i,y)=>{
    const a=2*Math.PI*(i+.5)/count,r=cone&&y>0?0:count===4?Math.SQRT1_2:.5;
    return [r*Math.cos(a),y,r*Math.sin(a)];
  };
  for(let j=0;j<count;j++){
    const a=point(j,-.5),b=point(j+1,-.5),c=point(j+1,.5),d=point(j,.5);
    positions.push(...a,...d,...c,...a,...c,...b,...a,...b,0,-.5,0,...d,0,.5,0,...c);
  }
  return {positions};
};
const box=primitive(), cone=primitive(8,true), drum=primitive(8);

function prop(model) {
  if(!props.has(model)){
    const build=TREES[model]??FURNITURE[model];
    if (!build) return;
    const mesh=new Mesh();
    build(mesh,true);
    props.set(model,mesh);
  }
  return props.get(model);
}

function surface(m,tone) {
  const size=m.positions.length;
  const colors=m.colors instanceof Uint8Array?m.colors:new Uint8Array(size);
  if(colors!==m.colors)for(let i=0;i<size;i++)colors[i]=tone[i%3];
  return {key:'scene',positions:m.positions,normals:m.normals??new Float32Array(size),
    indices:Uint32Array.from(m.indices),colors};
}

export function streetScene(tile,e,n) {
  const opts={quality:'high',detail:1,level:0};
  const meshes=[];
  if(Math.hypot(tile.originX+256-e,tile.originY+256-n)>650)
    return buildTerrain(tile,opts).meshes.map(m=>surface(m,[96,101,69]));
  for(const m of [...buildTerrain(tile,opts).meshes,...buildRoads(tile,opts),
    ...buildAreas(tile,opts),...buildWater(tile,opts),...(heritage(tile,opts).meshes??[])]) {
    const tone=m.key.includes('terrain')?[96,101,69]:m.key.includes('water')?[26,63,79]:
      m.key.includes('asphalt')?[47,46,43]:[136,122,104];
    meshes.push(surface(m,tone));
  }
  const positions=[],colors=[];
  const near=(x,z,r)=>Math.hypot(tile.originX+x-e,tile.originY-z-n)<r;
  function place(shape,a,k,colour) {
    const p=shape.positions;
    for(let i=0;i<p.length;i+=3){
      const x=p[i],y=p[i+1],z=p[i+2];
      for(let u=k;u<k+3;u++){
        positions.push(a[u+12]+x*a[u]+y*a[u+4]+z*a[u+8]);
        colors.push(colour?.[u-k]??Math.min(255,255*(shape.colors?.[i+u-k]??.36)));
      }
    }
  }
  for(const {model,values:v} of landscape(tile,opts).data?.groups??[]){
    const g=models[model];
    if(!g)continue;
    for(let i=0;i<v.length;i+=STRIDE){
      const [x,y,z,angle,w,h,d]=v.subarray(i,i+7);
      if(!near(x,z,245))continue;
      const c=Math.cos(angle),s=Math.sin(angle);
      place(g,[c*w,0,-s*w,0,0,h,0,0,s*d,0,c*d,0,x,y,z,1],0);
    }
  }
  for(const {model,matrices:a} of buildProps(tile,opts).instances??[]){
    for(let i=0;i<a.length;i+=16){
      if(!near(a[i+12],a[i+14],225))continue;
      const shape=prop(model);
      if(shape)place(shape,a,i);
    }
  }
  for(const {model,matrices:a,colors:tint} of decor(tile,opts).data?.batches??[]){
    const shape=model==='cone'?cone:model==='cylinder'?drum:box;
    for(let i=0;i<a.length;i+=16){
      if(!near(a[i+12],a[i+14],120))continue;
      place(shape,a,i,tint.subarray(i/16*3,i/16*3+3));
    }
  }
  if(positions.length)meshes.push({key:'scene',positions:Float32Array.from(positions),
    normals:new Float32Array(positions.length),colors:Uint8Array.from(colors),
    indices:Uint32Array.from({length:positions.length/3},(_,i)=>i)});
  return meshes;
}
