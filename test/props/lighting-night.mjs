import {createStreetLightGrid,streetPavingRadiance,STREET_IRRADIANCE_RANGE} from '../../client/props/street-light-profile.js';

// A temporary flat raster ID carries the actual lamp shader mask through
// depth testing. Do not select emissive geometry by its daytime colour.
export const glassID=0x1ff00fc;
export function markedLamp(mesh) {
  const {geometry:g}=mesh,attr=g.attributes;
  if(!attr.aLampGlass)return mesh;
  const array=attr.color.array.slice();
  for(let i=0;i<attr.aLampGlass.array.length;i++)
    if(attr.aLampGlass.array[i])array.set([1,0,252/255],i*3);
  return {geometry:{index:g.index,attributes:{...attr,color:{array}}}};
}

// Reconstruct the visible paving receiver at each raster sample. The local
// grid evaluates the same direct light and bounce as the production CPU path.
export function nightFrame(layer,visible,v,tiles) {
  const {frame,labels,depth}=layer;
  const f=360/Math.tan(33.5*Math.PI/180);
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw),cp=Math.cos(v.pitch),sp=Math.sin(v.pitch);
  const positions=new Float32Array(frame.length*3);
  let glass=0,lit=0;
  for(let i=0;i<frame.length;i++) {
    if(visible[i])frame[i]=visible[i];
    if(!labels[i]||visible[i])continue;
    const d=1/depth[i],u=(i%1280-640)*d/f,r=(360-Math.floor(i/1280))*d/f;
    const forward=d*cp-r*sp;
    const {E,N}=tiles[labels[i]-1];
    positions[3*i]=u*c-forward*s-E;
    positions[3*i+1]=v.h+d*sp+r*cp;
    positions[3*i+2]=N-u*s-forward*c;
  }
  // Sample only the pixels belonging to each tile, in contiguous runs.
  for(let i=0;i<frame.length;) {
    const id=labels[i];
    if(!id||visible[i]){i++;continue;}
    let end=i+1;
    while(end<frame.length && labels[end]===id && !visible[end])end++;
    const weights=tiles[id-1].sample(positions.subarray(i*3,end*3));
    const offset=i;
    for(;i<end;i++) {
      if(!weights)continue;
      const j=(i-offset)*3;
      positions[3*i]=weights[j]*STREET_IRRADIANCE_RANGE/255;
      positions[3*i+1]=weights[j+1]*STREET_IRRADIANCE_RANGE/255;
      positions[3*i+2]=weights[j+2]*STREET_IRRADIANCE_RANGE/255;
      labels[i]=weights[j]?255:0;
    }
  }
  for(let i=0;i<frame.length;i++){
    const rgb=frame[i];
    if(!depth[i]){frame[i]=0x101c38;continue;}
    if(rgb===glassID){
      // Emissive radiance at full night with a simple per-channel shoulder.
      const tone=k=>Math.round(255*Math.pow(k*3.6/(1+k*3.6),1/2.2));
      frame[i]=tone(1)*65536+tone(.58)*256+tone(.25);
      if(visible[i])glass++;
      continue;
    }
    const base=[rgb>>16&255,rgb>>8&255,rgb&255].map(k=>(k/255)**2.2);
    const pool=labels[i]===255&&!visible[i];
    const emission=pool?streetPavingRadiance(base,positions.subarray(i*3,i*3+3),1):[0,0,0];
    if(pool)lit++;
    frame[i]=base.reduce((a,k,n)=>a*256+Math.min(255,Math.round(255*(k*[.058,.083,.148][n]+emission[n])**(1/2.2))),0);
  }
  console.log(v.name,{glass,lit});
  if(!glass)throw Error('Target glass not visible at night');
}
export function nightTile(E,N,batches) {
  return {E,N,sample:createStreetLightGrid(batches)};
}
