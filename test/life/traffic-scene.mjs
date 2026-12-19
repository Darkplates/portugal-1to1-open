import { prepare } from '../../client/life/build.js';
import { writeFileSync } from 'node:fs';
import { encodePng } from '../../tools/qa/png.mjs';
import { crowdWeatherInput,replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import * as props from '../../client/props/build.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { TREES } from '../../client/props/trees.js';
import { Mesh } from '../../client/props/mesh.js';
import { isCarBody } from '../../client/props/vehicle-fleet.js';
import { PARKED_FADE_OFFSET } from '../../client/life/parked-vehicles.js';
import { THREE } from './three.mjs';
import { captureFrame,cameraProjector } from './transport-capture.mjs';
import { render } from './transport-raster.mjs';
import views from '../../tools/qa/cameras/polish-w358-r5.json' with {type:'json'};

const width=1280,height=720;
const shapes=new Map();
const paint={
  'gnd.water':0x367992,'gnd.asphalt':0x595c5f,'gnd.grass':0x739055,'gnd.terrain':0x97a471,
  'gnd.kerb':0xdad7cf,'gnd.calcada':0xc9c5b9,'gnd.sett':0x9b9589,'gnd.dirt':0xc0ad89,
};
const sRGB=x=>Math.round(255*Math.min(1,Math.max(0,x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055)));
const stationPaint = new Map([
  [26, [0.134, 0.121, 0.112]], [27, [0.265, 0.246, 0.206]], [28, [0.031, 0.039, 0.028]],
  [29, [0.411, 0.396, 0.346]], [30, [1.0, 0.655, 0.014]], [31, [0.574, 0.32, 0.071]],
  [32, [0.725, 0.687, 0.59]], [33, [0.167, 0.146, 0.124]],
].map(([key, channels]) => [key, channels.map(c => sRGB(c) / 255)]));

function stationColors(mesh) {
  const styles = mesh.attrs?.aGroundStyle?.array;
  if (!styles?.some(code => stationPaint.has(code))) return;
  const colors = new Float32Array(styles.length * 3);
  for (let i = 0; i < styles.length; i++) colors.set(stationPaint.get(styles[i]) ?? [.855, .843, .812], i * 3);
  return { array: colors };
}

function colourGeometry(geometry,linear=true){
  const attributes={...geometry.attributes};
  if(linear && attributes.color) attributes.color={array:Float32Array.from(attributes.color.array,x=>sRGB(x)/255)};
  if(attributes.aPaint) attributes.lifeTint=attributes.aPaint;
  return {attributes,index:geometry.index,
    ...(geometry.vehicleShadow && {vehicleShadow:geometry.vehicleShadow,drawRange:geometry.drawRange})};
}

function propShape(model) {
  if (!shapes.has(model)){
    const [name,lod]=model.split('@'),build=TREES[name]??FURNITURE[name];
    if(!build) return;
    const m=new Mesh();
    build(m,lod==='far');
    shapes.set(model,colourGeometry(m.toGeometry(THREE)));
  }
  return shapes.get(model);
}

// A parked vehicle is submitted via the raw buffer, not setMatrixAt.
function matrixPose(matrix,i,offset=[0,0,0]){
  const pose=[offset[0]+matrix[i+12],offset[1]+matrix[i+13],offset[2]+matrix[i+14]];
  pose.basis=matrix.subarray(i,i+12);
  pose.transform=[0,0,1];
  return pose;
}

export function frame(input,life,sample,extension) {
  // Three copies GPU matrices when a batch grows. The double keeps a
  // separate pose list for projections, so mirror that copy on growth.
  if (sample) {
    const models=life.models,slot=models.vehicleSlot;
    models.vehicleSlot=function(model,lod,fade) {
      const name=model+['','@mid','@far'][lod];
      const old=this.batches.get(name)?.mesh;
      const batch=slot.call(this,model,lod,fade);
      if(old && batch.mesh!==old) batch.mesh.positions=old.positions.slice();
      return batch;
    };
    extension?.beforeSample?.(life,input);
    try { captureFrame(life,sample); } finally { models.vehicleSlot=slot; }
  }
  const {camera,origin,player}=life.ctx;
  const layer={frame:new Uint32Array(width*height).fill(extension?.night?0x1182239:0x1afcbe1),depth:new Float32Array(width*height),
    labels:new Uint32Array(width*height),night:extension?.night,id:0,far:extension?.range??(extension?380:150)};
  const items=[null];
  let propsDrawn=0;
  const visible=(pose,range=90)=>Math.hypot(pose[0]-camera.position.x,pose[2]-camera.position.z)<range;
  for (const tile of input.tiles) {
    if(!tile.streetScene)continue;
    const pose=origin.local(tile.originX,tile.originY,0);
    pose.transform=[0,0,1];
    const project=cameraProjector(camera,pose);
    for(const m of tile.meshes){
      if(!m.positions?.length)continue;
      const geometry={attributes:{position:{array:m.positions}},index:{array:m.indices}};
      if (extension?.railMarkings && m.key === 'gnd.kerb') geometry.attributes.color = stationColors(m);
      const base=geometry.attributes.color ? undefined :
        paint[m.key]??(m.key.includes('roof')?0xaf5c42:m.key.includes('glass')?0x486778:0xd9c7af);
      // Resolve exact sea-level terrain ties in favour of the water surface.
      layer.water=m.key==='gnd.water';
      render({geometry},0,0,project,undefined,layer,base);
      layer.water=false;
    }
    for (const b of tile.instances) {
      if(isCarBody(b.model.split('@')[0])) continue;
      for(let j=0;j<b.matrices.length;j+=16){
        const p=matrixPose(b.matrices,j,pose);
        if(!visible(p,70))continue;
        const geometry=propShape(b.model);
        if(!geometry)continue;
        render({geometry},0,0,cameraProjector(camera,p),undefined,layer);
        propsDrawn++;
      }
    }
  }
  if(extension) extension(life.ctx,({name,geometry,pose,flat,d,parked=false})=>{
    if(!visible(pose,extension.range??360))return;
    layer.id=name ? items.push({name,parked,d,pixels:0})-1 : 0;
    render({geometry:colourGeometry(geometry)},0,0,cameraProjector(camera,pose),undefined,layer,flat);
  },matrixPose,input);
  const ids=new Map();
  for(const [name,b] of life.models.batches){
    const mesh=b.mesh;
    const count = sample ? b.used : mesh.count;
    if (!count || name==='walkerShadow' || !sample && !mesh.visible) continue;
    const geometry=colourGeometry(mesh.geometry,Boolean(b.vehicleFade)||name==='apronProp'||Boolean(extension?.linearLife));
    const walker=name.startsWith('walker');
    for(let i=0;i<count;i++) {
      const parked=i<b.parked;
      const p=parked || !sample ? matrixPose(mesh.instanceMatrix.array,16*i) : mesh.positions[i];
      if (!p || !visible(p,extension?.range??(extension?335:120))) continue;
      const tint=mesh.instanceColor?.array.subarray(i*3,i*3+3);
      const color=parked||extension?.linearLife?Array.from(tint,x=>sRGB(x)/255):tint;
      const [e,n]=origin.absolute(...p);
      const d=Math.round(Math.hypot(e-player.e,n-player.n));
      const base=name.split('@')[0];
      const key=[base,parked,...p].join('/');
      if(!ids.has(key)) ids.set(key,items.push({name:base,parked,d,pixels:0,
        ...(base.startsWith('civic-passenger') || extension?.ruralLabels ? { e, n } : {})})-1);
      layer.id=ids.get(key);
      layer.fade=b.vehicleFade ? b.vehicleFade.array[i]-(parked?PARKED_FADE_OFFSET:0) : 0;
      layer.vehicleNear = mesh.geometry.vehicleColourCount > mesh.geometry.vehicleShadow?.start ? b.vehicleNear?.array[i] : undefined;
      layer.localLight = undefined;
      layer.vehicleTrim = undefined;
      if (extension?.vehicleLighting && b.baseGeometry && p.basis) {
        const sun = [.40,.78,.48];
        layer.localLight = [0,4,8].map(start => {
          const axis = p.basis.subarray(start,start+3);
          return sun.reduce((sum,value,j) => sum + value * axis[j],0) / (Math.hypot(...axis) || 1);
        });
        const width = Math.hypot(...p.basis.subarray(0,3)), length = Math.hypot(...p.basis.subarray(8,11));
        layer.vehicleTrim = { slidingDoor: length > 1, quarterPanel: length < width };
      }
      render({geometry},0,0,cameraProjector(camera,p),color,layer,
        walker?0x494754:geometry.attributes.color?undefined:0x516776);
    }
  }
  extension?.inspectFrame?.(layer,items);
  for(const id of layer.labels) if(id) items[id].pixels++;
  const subjects=items.slice(1).filter(t=>t.pixels>=(extension?.threshold??50) && t.d<=(extension?.range??(extension?300:55)) && !t.name.startsWith('walker'))
    .sort((a,b)=>b.pixels-a.pixels);
  const rgba=Buffer.alloc(width*height*4);
  for(let i=0;i<layer.frame.length;i++)rgba.writeUInt32BE(((layer.frame[i]<<8)|255)>>>0,i*4);
  return {subjects,propsDrawn,rgba,routes:life.transit.filter(t=>Math.hypot(t.at.e-player.e,t.at.n-player.n)<=50).map(t=>t.route),services:life.simulation.vehicles.filter(c=>c.service).map(c=>[c.model,c.seed,c.speed])};
}

export async function streetCapture(view,reverse=false,extension){
  const raw=new Map();
  const input=await crowdWeatherInput(view,'data/tiles-v10',{preset:'high',radius:reverse?560:760,includeDecor:true,
    includeSeats:extension?.includeSeats, prepareTile:extension?prepare:undefined, inspectTile:(tile,key)=>raw.set(key,tile)});
  const {e,n}=input.player;
  for (const tile of input.tiles) {
    if (Math.max(Math.abs(tile.originX+256-e),Math.abs(tile.originY+256-n))>(extension?.tilesRange??(extension?576:366)))continue;
    const scene=await buildTilePayload({...tile,quality:'high',time:view.time},raw.get(tile.key),{buildings,ground,props});
    await extension?.inspectTile?.(raw.get(tile.key),scene);
    tile.streetScene=true;
    tile.meshes=scene.meshes;
    tile.instances=scene.instances;
  }
  if(reverse)input.tiles.reverse();
  const replay=await replayCrowdWeather(view,input,{preset:'high',inspect:(life,sample)=>frame(input,life,sample,extension)});
  try {return replay.snapshot;} finally {replay.dispose();}
}

if(import.meta.main)for(const view of views){
  if(process.argv[3] && !process.argv.slice(3).includes(view.name))continue;
  const {subjects,services,propsDrawn,rgba}=await streetCapture(view);
  console.log(view.name,services,propsDrawn,subjects.slice(0,12));
  if(process.argv[2]) writeFileSync(process.argv[2]+'-'+view.name+'.png',encodePng({width,height,rgba}),{flag:'wx'});
}

