import {nightFrame,nightTile,markedLamp} from './lighting-night.mjs';
import {createPropModels} from '../../client/props/models.js';
import {buildTilePayload} from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import {build as decor} from '../../client/decor/build.js';
import {tileReader} from '../../tools/qa/pose/world.mjs';
import {project,tileOf,zoneForLonLat} from '../../shared/geo.js';
import {encodePng,decodePng} from '../../tools/qa/png.mjs';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';

const read = tileReader('data/tiles-v10');
const modules = {ground,buildings,props,plugins:{decor}};
async function payload(zone,x,y,time) {
  const tile = read(zone,x,y);
  return tile && buildTilePayload({zone,x,y,level:0,key:[zone,0,x,y].join('/'),quality:'high',time},tile,modules);
}
import {Mesh} from '../../client/props/mesh.js';
import {render} from '../life/transport-raster.mjs';
import {cameraProjector,captureFrame} from '../life/transport-capture.mjs';
import {crowdWeatherInput,replayCrowdWeather} from '../../client/life/measure-crowd-weather.mjs';

// The raster receives the actual worker triangles and matrices, including
// nearby tiles, plus Life's submitted instances. No canvas or browser.
class BufferGeometry {
  attributes={};
  setAttribute(name,a){this.attributes[name]=a;}
  setIndex(ids){this.index={array:ids};}
  computeBoundingBox(){}
  computeBoundingSphere(){}
}
class Float32BufferAttribute {
  constructor(values,n){this.array=Float32Array.from(values);this.itemSize=n;this.count=values.length/n;}
}
class MeshStandardMaterial {
  constructor(options){this.options=options;}
  clone(){return new MeshStandardMaterial(this.options);}
  customProgramCacheKey(){return '';}
}
const THREE={BufferGeometry,Float32BufferAttribute,MeshStandardMaterial};
const catalog=createPropModels({THREE});
for(const {geometry} of Object.values(catalog)) {
  const attr=geometry.attributes;
  if (!attr.color || attr.color.srgb) continue;
  attr.color={srgb:true,array:Float32Array.from(attr.color.array,k=>Math.min(1,Math.max(0,k)**.455))};
}
const primitives={};
for(const name of ['box','cylinder','cone','leaves']) {
  const m=new Mesh();
  if(name==='box')m.box(0,-.5,0,1,1,1,0xffffff);
  else if(name==='leaves')m.crown(0,0,0,.5,1,.5,5,[0xffffff]);
  else m.cylinder(0,-.5,0,1,.5,name==='cone'?0:.5,8,0xffffff);
  primitives[name]={geometry:m.toGeometry(THREE)};
}
const palette={'gnd.terrain':0x8c9b6b,'gnd.asphalt':0x53575c,'gnd.kerb':0xd2cbb7,
  'gnd.water':0x3f869d,'gnd.calcada':0xcdbfa6,'gnd.sett':0x908679,'gnd.grass':0x85a661,
  'gnd.sand':0xe1c38a,'gnd.dirt':0xcaa776,'bld.facade':0xe7d2ab,'bld.glass':0x718694,
  'bld.roof.tile':0xbe6544,'bld.roof.flat':0x9b9186};
const width=1280,height=720;
const round=process.argv.includes('--round10')?10:process.argv.includes('--round9')?9:process.argv.includes('--round8')?8:process.argv.includes('--round7')?7:process.argv.includes('--round6')?6:5;
const folder=round>=7?'test/props/r'+round+'/':'test/props/evidence/';
if(round>=7)mkdirSync(folder,{recursive:true});
const frames=process.argv.slice(2).filter(s=>s!=='--round6' && s!=='--round7' && s!=='--round8' && s!=='--round9' && s!=='--round10');
const poses=JSON.parse(readFileSync('tools/qa/cameras/polish-w355-r'+round+'.json'));
for(const [row,v] of poses.entries()){
  if(frames.length && !frames.includes(String(row))) continue;
  const zone=zoneForLonLat(v.lon,v.lat), [e,n]=project(zone,v.lon,v.lat);
  const [te,tn]=project(zone,v.target.lon,v.target.lat), [tx,ty]=tileOf(0,e,n);
  const layer={frame:new Uint32Array(width*height).fill(0x1accee0),depth:new Float32Array(width*height)};
  const cy=Math.cos(v.yaw),sy=Math.sin(v.yaw),cp=Math.cos(v.pitch),sp=Math.sin(v.pitch);
  const cleared=round===7 && v.name==='chouto-clear';
  const night=round===8 && v.time===23,tiles=[];
  if(night)layer.labels=new Uint8Array(width*height);
  let subject;
  for(let x=tx-1;x<=tx+1;x++)for(let y=ty-1;y<=ty+1;y++){
    if(Math.max(Math.abs(x*512+256-e),Math.abs(y*512+256-n))>406)continue;
    const t=await payload(zone,x,y,v.time);
    if(!t)continue;
    const E=t.originX-e,N=t.originY-n;
    if(round>=9 && x===tx && y===ty){
      const {railScene}=await import('./rail-scene.mjs');
      t.instances.push(...await railScene(read,zone,e,n,tx,ty));
    }
    function projection(m,i){
      const X=E+(m?.[i+12]??0),Y=(m?.[i+13]??0)-v.h,Z=N-(m?.[i+14]??0);
      return (p,j)=>{
        const a=p[j],b=p[j+1],c=p[j+2];
        const u=X+(m?m[i]*a+m[i+4]*b+m[i+8]*c:a);
        const h=Y+(m?m[i+1]*a+m[i+5]*b+m[i+9]*c:b);
        const w=Z-(m?m[i+2]*a+m[i+6]*b+m[i+10]*c:c);
        const f=w*cy-u*sy;
        return [u*cy+w*sy,h*cp-f*sp,f*cp+h*sp];
      };
    }
    if(night)tiles.push(nightTile(E,N,t.instances));
    for(const g of t.meshes) {
      if(night)layer.id=/^gnd\.(asphalt|calcada|sett|kerb|terrain)/.test(g.key)?tiles.length:0;
      if(!g.positions?.length || g.key.endsWith('.far'))continue;
      const geometry={attributes:{position:{array:g.positions}},index:{array:g.indices}};
      render({geometry},0,0,projection(),undefined,layer,palette[g.key]??0xa69b88);
    }
    if(night)layer.id=0;
    for(const decor of [false,true])for(const {model,matrices:m,colors,season,mesh:infra} of (decor?t.plugins.decor?.batches??[]:t.instances)){
      if(season)continue;
      let mesh=decor?(primitives[model]??primitives.box):infra??catalog[model];
      if(!mesh)continue;
      if(night)mesh=markedLamp(mesh);
      for(let i=0;i<m.length;i+=16){
        const dx=E+m[i+12],dy=N-m[i+14],forward=dy*cy-dx*sy;
        if(forward< -12 || forward>150 || Math.abs(dx*cy+dy*sy)>forward*1.25+24)continue;
        const project=projection(m,i), k=i/16*3;
        const rgb=decor?colors[k]*65536+colors[k+1]*256+colors[k+2]:undefined;
        if(cleared && model==='market-stall')throw Error('Stall returned to Chouto');
        if(!decor && (round>=9?v.name.endsWith('-'+model):v.name.endsWith(model)) && Math.hypot(dx+e-te,dy+n-tn)<.08) {
          subject={mesh,project};
        } else render(mesh,0,0,project,undefined,layer,rgb);
      }
    }
  }
  if(!cleared && !subject)throw Error('Missing target '+v.name);
  const input=await crowdWeatherInput(v,'data/tiles-v10',{preset:'high',radius:150,includeDecor:true});
  const replay=await replayCrowdWeather(v,input,{preset:'high',settleSeconds:1,inspect(life,sample){
    captureFrame(life,sample);
    for(const [name,batch] of life.models.batches){
      if(name==='walkerShadow')continue;
      const mesh=batch.mesh;
      for(let i=0;i<batch.used;i++){
        const pose=mesh.positions[i];
        if(!pose?.transform)continue;
        const tint=mesh.instanceColor?.array.subarray(i*3,i*3+3);
        render(mesh,0,0,cameraProjector(life.ctx.camera,pose),tint,layer,
          mesh.geometry.attributes.lifeTint && !name.startsWith('walker') ? undefined : 0x525b65);
      }
    }
  }});
  replay.dispose();
  const {mesh,project:projectTarget}=subject??{};
  const full=cleared ? new Uint32Array(width*height) : render(mesh,0,0,projectTarget);
  const visible=cleared ? full : render(mesh,0,0,projectTarget,undefined,{frame:new Uint32Array(full.length),depth:layer.depth});
  if(night)nightFrame(layer,visible,v,tiles);
  let seen=0,total=0;
  const rgba=Buffer.alloc(full.length*4);
  for(let i=0;i<full.length;i++){
    if(visible[i])seen++;
    if(full[i])total++;
    rgba.writeUInt32BE(((((night?0:visible[i])||layer.frame[i])<<8)|255)>>>0,i*4);
  }
  console.log(row,v.name,seen,total,cleared?'no stall':(100*seen/total).toFixed(1));
  writeFileSync(folder+'w355-r'+round+'-'+v.name+'.png',encodePng({width,height,rgba}));
}

// Preserve each complete frame and supply one contact sheet at half resolution.
function sheet() {
  const width=1280,height=Math.ceil(poses.length/2)*360,rgba=Buffer.alloc(width*height*4,255);
  for (const [i,p] of poses.entries()) {
    const img=decodePng(readFileSync(folder+'w355-r'+round+'-'+p.name+'.png'));
    const offset=i===poses.length-1 && i%2===0 ? 320 : i%2*640;
    for (let y=0;y<360;y++) for (let x=0;x<640;x++) {
      const a=((y+(i>>1)*360)*width+offset+x)*4,b=(2*y*1280+2*x)*4;
      for(let j=0;j<3;j++)rgba[a+j]=(img.rgba[b+j]+img.rgba[b+4+j]+img.rgba[b+5120+j]+img.rgba[b+5124+j])/4;
    }
  }
  writeFileSync(folder+'w355-round'+round+'.png',encodePng({width,height,rgba}));
}
if(!frames.length || frames.includes('--sheet'))sheet();
