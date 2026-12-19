// Static scene comparison. Supply the pre-change top-level builder directory
// (or a git revision) followed by the output prefix. No browser or rebake.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { floodlightWeights } from '../../client/landmarks/materials.js';
import { project, tileOf } from '../../shared/geo.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { localTimeToUtc, solarPosition } from '../../client/engine/solar.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as ocean from '../../client/ocean/build.js';
import { BRIDGE_PLACEMENTS, bridgeForLandmark } from '../../client/landmarks/bridge-decks.js';
import * as national from '../../client/landmarks/models.js';
import * as north from '../../client/landmarks/norte/index.js';
import * as runtime from '../../client/landmarks/bridge-night.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { adapter, partsFor } from './elevations.mjs';
import { approachRibbon, bridgeCoordinates, railWitnesses, referenceHeight, roadWitnesses,
  trafficBridges } from './traffic-evidence.mjs';

const [baseline,prefix,round='r8'] = process.argv.slice(2);
assert.ok(['r8','r9','r10','r11','r17','r18','r19','r20','r21'].includes(round));
const vascoMerge = round === 'r21';
const poses=JSON.parse(readFileSync(vascoMerge ? 'tools/qa/cameras/polish-w354-r15.json' :
  'tools/qa/cameras/polish-w341-'+round+'.json','utf8'));
if (vascoMerge) {
  const night = poses.filter(view => view.name.startsWith('ponte-vasco-da-gama-'))
    .map(view => ({ ...view, name:view.name.replace(/-(\d+m)$/, '-night-$1'), time:23.75 }));
  poses.push(...night);
}
if(round==='r17') poses.splice(0,poses.length-3);
assert.ok(baseline && prefix,'Pass the previous source directory or revision and a PNG prefix');
const traffic = round === 'r20';
const monuments = round === 'r18' || traffic ? createWorld(tileReader('data/tiles-v10')) : null;
const hook = registerHooks({
  resolve(specifier,ctx,next) {
    const r=next(specifier,ctx);
    if (ctx.parentURL?.endsWith('?r21') && /\/(bridge-spans|bridge-light-plans)\.js$/.test(r.url))
      r.url+='?r21';
    if (ctx.parentURL?.endsWith('?r8') && (/\/(models|bridges|bridge-details|bridge-light-plans|civil-details)\.js$/.test(r.url)
        || (round==='r17' && r.url.endsWith('/secondary-spans.js'))
        || (round==='r9' && r.url.endsWith('/alcantara-aqueduct.js'))))
      r.url+='?r8';
    return r;
  },
  load(url,ctx,next) {
    const name=new URL(url).pathname.split('/').at(-1);
    if (!url.endsWith('?r8') && !(url.endsWith('?r21') && name !== 'bridge-night.js')) return next(url,ctx);
    const source=existsSync(baseline) ? readFileSync(join(baseline,name),'utf8') :
      execFileSync('git',['show',baseline+':client/landmarks/'+name],{encoding:'utf8'});
    return {format:'module',source,shortCircuit:true};
  },
});
const previous = monuments || vascoMerge ? national : await import('../../client/landmarks/models.js?r8');
const oldRuntime = vascoMerge ? await import('../../client/landmarks/bridge-night.js?r21') :
  monuments ? runtime : await import('../../client/landmarks/bridge-night.js?r8');
const previousLighting = traffic ? await import('../../client/landmarks/monument-night.js?r8') : null;
hook.deregister();
const THREE={...adapter,InstancedBufferGeometry:adapter.BufferGeometry,
  InstancedBufferAttribute:adapter.Float32BufferAttribute,
  ShaderMaterial:class {constructor(opts){Object.assign(this,opts)} dispose(){}},
};
const cache=new Map();
async function load(key) {
  if (cache.has(key)) return cache.get(key);
  const [,level,x,y]=key.split('/').map(Number);
  const path='data/tiles-v10/'+key+'.bin.gz';
  const tile=existsSync(path)?decodeTile(gunzipSync(readFileSync(path))):null;
  if(tile) await ocean.prepare(tile);
  const data=await buildTilePayload({key,zone:0,x,y,level,quality:'high',time:15,
    landmarkIds:monuments||vascoMerge||round==='r19'?LANDMARKS.map(site=>site.id):undefined},tile,
    {ground,buildings,plugins:{ocean:ocean.build},adjustLakeTerrain:ocean.adjustLakeTerrain});
  const meshes=data.meshes.map(({key,positions,indices,attrs})=>{
    if(key==='gnd.terrain' && data.plugins.ocean)
      positions=ocean.lowerSeaFloor(positions,data.plugins.ocean,data.size);
    if(key==='gnd.water') positions=ocean.seatLegacyMarineWater(positions,attrs?.aWater);
    return {key,positions,indices,attrs};
  });
  if (cache.size>=28) cache.delete(cache.keys().next().value);
  cache.set(key,meshes);
  return meshes;
}

const w=480,h=270,W=w*2,H=h*2;
function smooth(a,b,v) {
  const t=Math.max(0,Math.min(1,(v-a)/(b-a)));
  return t*t*(3-2*t);
}
function frame(camera) {
  const sun=solarPosition(camera.lat,camera.lon,localTimeToUtc(camera.date,camera.time,'Europe/Lisbon'));
  const night=monuments||vascoMerge||round==='r10'?1-smooth(-8,3,sun.elevation):0;
  const rgb=new Uint32Array(W*H).fill(night>.9?0x0b1528:night>0?0x755f79:0xbcd8ed),depth=new Float32Array(W*H);
  const c=Math.cos(camera.yaw),s=Math.sin(camera.yaw),p=Math.cos(camera.pitch),q=Math.sin(camera.pitch);
  const f=H/(2*Math.tan(67*Math.PI/360));
  function draw(pos,index,x,z,colour,alpha=1,structure=false,shade=null,clip=round==='r19'||traffic||vascoMerge) {
    const screen=new Float32Array(pos.length);
    const distance=clip?new Float64Array(pos.length/3):null;
    const clipped=[];
    for (let i=0;i<pos.length;i+=3) {
      const e=x+pos[i],n=-z-pos[i+2],up=pos[i+1]-camera.h,fw=n*c-e*s;
      const d=fw*p+up*q;
      if(distance) distance[i/3]=d;
      screen[i]=W/2+f*(e*c+n*s)/d;
      screen[i+1]=H/2-f*(up*p-fw*q)/d;
      screen[i+2]=d>.1?1/d:0;
    }
    for (let i=0;i<(index?.length??pos.length/3);i+=3) {
      const a=3*(index?.[i]??i),b=3*(index?.[i+1]??i+1),d=3*(index?.[i+2]??i+2);
      if (!screen[a+2]||!screen[b+2]||!screen[d+2]) {
        // Clip triangles crossing the near plane. Dropping the entire
        // triangle makes gaps in the terrain of a street-level view.
        if (clip && (screen[a+2] || screen[b+2] || screen[d+2])) {
          const polygon=[], indices=[a,b,d];
          for(let j=0;j<3;j++) {
            const u=indices[j],v=indices[(j+1)%3];
            const start=distance[u/3],end=distance[v/3];
            if(start>.1) polygon.push([pos[u],pos[u+1],pos[u+2]]);
            if((start>.1)!==(end>.1)) {
              const plane=.1+Math.min(.0001,(Math.max(start,end)-.1)/2);
              const t=(plane-start)/(end-start);
              polygon.push([0,1,2].map(k=>pos[u+k]+t*(pos[v+k]-pos[u+k])));
            }
          }
          for(let j=1;j<polygon.length-1;j++) clipped.push(...polygon[0],...polygon[j],...polygon[j+1]);
        }
        continue;
      }
      const x1=screen[a],x2=screen[b],x3=screen[d],y1=screen[a+1],y2=screen[b+1],y3=screen[d+1];
      const l=Math.max(0,Math.ceil(Math.min(x1,x2,x3))),r=Math.min(W-1,Math.floor(Math.max(x1,x2,x3)));
      const t=Math.max(0,Math.ceil(Math.min(y1,y2,y3))),u=Math.min(H-1,Math.floor(Math.max(y1,y2,y3)));
      if (l>r||t>u) continue;
      const det=(y2-y3)*(x1-x3)+(x3-x2)*(y1-y3);
      if (Math.abs(det)<1e-8) continue;
      const ax=pos[b]-pos[a],ay=pos[b+1]-pos[a+1],az=pos[b+2]-pos[a+2];
      const bx=pos[d]-pos[a],by=pos[d+1]-pos[a+1],bz=pos[d+2]-pos[a+2];
      const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
      const k=(.58+.41*Math.abs(.31*nx+.83*ny-.46*nz)/Math.hypot(nx,ny,nz))*
        (1-night*(structure?.71:.89));
      const value=(((colour>>16)*k)<<16)|(((colour>>8&255)*k)<<8)|((colour&255)*k|0);
      for (let j=t;j<=u;j++) for(let i=l;i<=r;i++){
        const v=((y2-y3)*(i-x3)+(x3-x2)*(j-y3))/det;
        const m=((y3-y1)*(i-x3)+(x1-x3)*(j-y3))/det;
        if(v<0||m<0||v+m>1)continue;
        const at=j*W+i,z=v*screen[a+2]+m*screen[b+2]+(1-v-m)*screen[d+2];
        if(z<=depth[at])continue;
        if(alpha<1) {
          let mixed=0;
          for(const shift of [0,8,16]) mixed|=((value>>shift&255)*alpha+(rgb[at]>>shift&255)*(1-alpha))<<shift;
          rgb[at]=mixed;
        } else {depth[at]=z;rgb[at]=value;
          if(shade && night) {
            const wa=v*screen[a+2]/z, wb=m*screen[b+2]/z;
            const atPoint=k=>wa*pos[a+k]+wb*pos[b+k]+(1-wa-wb)*pos[d+k];
            rgb[at]=shade(value,atPoint(0),atPoint(1),atPoint(2),nx,ny,nz,1/(f*z));
          }}
      }
    }
    if(clipped.length) draw(clipped,null,x,z,colour,alpha,structure,shade,false);
  }
  // Rasterise the actual additive batches last, against the shared depth
  // buffer. Use the same projected radius, twilight, halo and fog as GLSL.
  function lights(mesh) {
    const {aLightCentre:centres,aLight:colors,aCutoff}=mesh.geometry.attributes;
    const old=!aCutoff;
    let written=0;
    for(let i=0;i<centres.count;i++) {
      const e=centres.array[i*3]+mesh.position.x,n=-centres.array[i*3+2]-mesh.position.z;
      const up=centres.array[i*3+1]-camera.h,fw=n*c-e*s,d=fw*p+up*q;
      if(d<.1)continue;
      const x=W/2+f*(e*c+n*s)/d,y=H/2-f*(up*p-fw*q)/d;
      const size=colors.array[i*4+3];
      const r=f*(old?Math.max(size/d,.0026):Math.max(1.6*size/d,.0039+.0019*size));
      const range=Math.hypot(e,n,up);
      const cutoff=aCutoff?.array[i];
      const amount=night*Math.exp(-.00005*range)*(old?1:1-smooth(.65*cutoff,cutoff,range));
      for(let v=Math.max(0,Math.ceil(y-r));v<=Math.min(H-1,y+r);v++)
        for(let u=Math.max(0,Math.ceil(x-r));u<=Math.min(W-1,x+r);u++){
          const at=v*W+u,t=Math.hypot(u-x,v-y)/r;
          if(t>=1 || depth[at]>1/d) continue;
          const a=amount*(.86*(1-smooth(.10,.59,t))+(old?.14:.19)*(1-smooth(old?.31:.23,1,t)));
          let sum=0;
          for(let k=0;k<3;k++){
            const shift=16-8*k, intensity=colors.array[i*4+k];
            const mapped=Math.pow(intensity/(1+intensity),1/2.2);
            sum|=Math.min(255,Math.round((rgb[at]>>shift&255)+255*mapped*a))<<shift;
          }
          if(sum!==rgb[at])written++;
          rgb[at]=sum;
        }
    }
    return written;
  }
  return {draw,lights,rgb,depth,night};
}

const localIds=['ponte-dom-luis-i','ponte-da-arrabida','ponte-25-de-abril','ponte-vasco-da-gama'];
const ids=[...localIds,'ponte-do-infante','ponte-maria-pia','ponte-sao-joao'];
function bridges(view,leaves,e,n,api,night,target) {
  const scene=new THREE.Group(),camera=new THREE.Object3D();
  const ctx={THREE,scene,camera,world:{zone:0},origin:{e,n},uniforms:{uNight:{value:target.night}},settings:{quality:'high'}};
  camera.position.y=view.h;
  const service=night.createBridgeNight(ctx),owned=[];
  if (round==='r9' || round==='r11') {
    const {id,lon,lat,rotationDeg}=LANDMARKS.find(a=>a.id==='aqueduto-das-aguas-livres');
    const [x,y]=project(0,lon,lat);
    const key='0/0/'+tileOf(0,x,y).join('/');
    if (leaves.has(key)) {
      const root=api.createLandmark(id,{...ctx,landmarkDistance:Math.hypot(x-e,y-n,view.h)});
      root.rotation.y=-rotationDeg*Math.PI/180;
      root.position.set(x-e,0,n-y);
      scene.add(root);
      owned.push([api,root]);
      service.add(key,{children:scene.children});
    }
  }
  for (const id of ids) {
    const [lat,lon,angle]=BRIDGE_PLACEMENTS[id],[x,y]=project(0,lon,lat);
    const key='0/0/'+tileOf(0,x,y).join('/');
    if (!leaves.has(key)) continue;
    const owner=localIds.includes(id)?api:north;
    const root=owner.createLandmark(id,{...ctx,groundZ:0,landmarkDistance:Math.hypot(x-e,y-n,view.h)});
    root.rotation.y=-angle*Math.PI/180;
    root.position.set(x-e,0,n-y);
    scene.add(root);
    owned.push([owner,root]);
    service.add(key,{children:scene.children});
  }
  service.update();
  scene.updateMatrixWorld(true);
  const lamps=[];
  scene.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    if(mesh.geometry.attributes.aLightCentre){lamps.push(mesh);return;}
    if((round==='r19'||traffic||vascoMerge) && mesh.instanceColor) {
      const byColour = new Map(), colours = mesh.instanceColor.array;
      for (const part of partsFor(mesh,false)) {
        const tint = colours.subarray(part.instance * 3, part.instance * 3 + 3);
        const rgb = part.color.reduce((hex, channel, k) =>
          (hex << 8) | Math.round(channel * tint[k] ** (1 / 2.2)), 0);
        if (!byColour.has(rgb)) byColour.set(rgb, []);
        const points = byColour.get(rgb);
        for (const triangle of part.triangles) for (const point of triangle) points.push(...point);
      }
      for (const [rgb,points] of byColour) target.draw(points,null,0,0,rgb,1,true);
      return;
    }
    const pos=[];
    for(const part of partsFor(mesh,false)) for(const tri of part.triangles) for(const pt of tri)pos.push(...pt);
    target.draw(pos,null,0,0,mesh.material.color.value,mesh.material.opacity??1,true);
  });
  target.samples=lamps.reduce((count,m)=>count+target.lights(m),0);
  service.dispose();
  for(const [owner,root] of owned)owner.disposeLandmark(root);
}

// CPU reference for the two projected bands. The baseline uses the original
// footing flood. Both passes share the exact same triangle and tile buffers.
function monumentScene(view,leaves,e,n,before,after) {
  const settings={quality:'high',date:new Date(localTimeToUtc(view.date,view.time,'Europe/Lisbon'))};
  for(const record of LANDMARKS) {
    const {id,lon,lat,heightRef,rotationDeg} = record;
    if(localIds.includes(id)) continue;
    const [x,y]=project(0,lon,lat);
    if(!leaves.has('0/0/'+tileOf(0,x,y).join('/'))) continue;
    const base=heightRef==='sea'?0:monuments.ground(0,x,y).h;
    const root=national.createLandmark(id,{THREE,settings,uniforms:{uNight:{value:after.night}},
      groundZ:base,landmarkDistance:Math.hypot(x-e,y-n,view.h-base)});
    root.rotation.y=-rotationDeg*Math.PI/180;
    root.position.set(x-e,base,n-y);
    root.updateMatrixWorld(true);
    root.traverseVisible(mesh=>{
      if(!mesh.isMesh)return;
      const pos=[];
      for(const part of partsFor(mesh,false)) for(const tri of part.triangles) for(const pt of tri)pos.push(...pt);
      const shader={uniforms:{},fragmentShader:'#include <emissivemap_fragment>'};
      mesh.material.onBeforeCompile(shader);
      const u=shader.uniforms, colour=mesh.material.color.value;
      const albedo=[16,8,0].map(k=>((colour>>k&255)/255)**2.2);
      for(const target of [before,after]) {
        const old=target===before && previousLighting?.monumentNight(record,settings);
        const profile=old || (target===after && u.uMonumentBand && {
          band:u.uMonumentBand.value,centres:u.uMonumentCentres.value,radius:u.uMonumentRadius.value,
          gain:u.uMonumentGain.value,wash:u.uMonumentWash.value,schedule:u.uMonumentSchedule,
        });
        target.draw(pos,null,0,0,colour,1,true,(pixel,X,Y,Z,nx,ny,nz,mpp)=>{
          const length=Math.hypot(nx,ny,nz);
          nx/=length; ny/=length; nz/=length;
          X-=x-e; Z-=n-y;
          const h=Math.max(0,Y-base),station=(X*nz-Z*nx)/Math.max(.01,Math.hypot(nx,nz));
          const roof=u.uLandmarkMaxIncidence.value<1;
          const {fill,direct}=floodlightWeights(station,h,[nx,ny,nz],1,u.uLandmarkReach.value,mpp,roof);
          const power=u.uLandmarkFlood.value;
          let upper=0,bell=0;
          if(profile){
            const [stage,height,sill,head]=profile.band;
            const [footReach,poolFloor]=profile.wash ?? [.62*stage,.44];
            const t=(h-stage)/(height-stage);
            const wash=.84/(1+(h/footReach)**2)+smooth(-.25,.05,t)/(1+1.4*t*t);
            const [a,b,c,d]=profile.centres,r=profile.radius;
            const grazing=Math.min(roof?.12:1,1-.88*smooth(.12,.93,Math.abs(ny)))*(.76+.24*(.8*nx+.6*nz));
            bell=smooth(sill-.4,sill+.4,h)*(1-smooth(head-.4,head+.4,h))*grazing*
              (1-smooth(r-.6,r+.6,Math.min(Math.hypot(X-a,Z-b),Math.hypot(X-c,Z-d))));
            upper=grazing*wash*(poolFloor+(1-poolFloor)*direct/(5.25*fill))*profile.gain*power;
          }
          let rgb=0;
          for(let i=0;i<3;i++){
            const light=albedo[i]*(power*(fill*[1,.51,.22][i]+direct*[1,.44,.15][i])+
              upper*[1,.63,.32][i])+bell*[.52,.235,.065][i];
            const linear=((pixel>>(16-i*8)&255)/255)**2.2+light*target.night*(profile?profile.schedule.value:1);
            rgb=rgb*256+Math.min(255,Math.round(255*linear**(1/2.2)));
          }
          return rgb;
        });
      }
    });
    national.disposeLandmark(root);
  }
}

const witnessBox = [0,2,1,1,2,3,4,5,6,5,7,6,0,1,4,1,5,4,2,6,3,3,6,7,0,4,2,2,4,6,1,3,5,3,7,5];
function trafficScene(view,e,n,before,after) {
  const id=Object.keys(trafficBridges).find(key=>view.name.startsWith(key+'-'));
  if (!id) return;
  const frame=bridgeCoordinates(id),[x]=frame.local(...project(0,view.target.lon,view.target.lat));
  const rail=railWitnesses(id,x,150);
  const ribbon=approachRibbon(id,x,300);
  for(let i=0;i<ribbon.length;i+=3) {
    ribbon[i]-=e;
    ribbon[i+2]=n-ribbon[i+2];
  }
  after.draw(ribbon,null,0,0,0x557c9c,1,true);
  for(const [index,target] of [before,after].entries()) {
    const moving=roadWitnesses(id,x,185,Boolean(index));
    for (const at of [...moving,...rail]) {
      // Neutral silhouettes depict stable checkpoints. The reference panel
      // uses the proposed adapter. A live spawn is not part of this proof.
      const [length,width,height,colour]=at.kind==='rail'?[id==='ponte-25-de-abril'?24:10.4,2.65,3.55,0xd7d8df]:
        at.kind==='bus'?[10.5,2.35,2.85,0xf2bc59]:[4.4,1.88,1.49,0x40b8d5];
      const box=[];
      const h=referenceHeight(id,at,Boolean(index));
      for(const high of [0,height])for(const forward of [-length/2,length/2])for(const side of [-width/2,width/2]){
        box.push(at.e-e+at.de*forward+at.dn*side,h+high,n-at.n-at.dn*forward+at.de*side);
      }
      target.draw(box,witnessBox,0,0,colour,1,true);
    }
    target.samples=rail.length+moving.length;
  }
}

const rows=traffic||vascoMerge||round==='r19'?1:monuments?2:round==='r10'?4:round==='r9'||round==='r11'||round==='r17'?3:10;
const rgba=new Uint8Array(w*3*h*rows*4);
for(const [row,view] of validateCameras(poses,{complete:true}).entries()){
  const [e,n]=project(0,view.lon,view.lat);
  const leaves=new Set(tileLeaves(selectTiles(0,e,n,'high')).map(t=>t.key));
  const before=frame(view),after=frame(view);
  const masks=ids.filter(id=>{
    const [lat,lon]=BRIDGE_PLACEMENTS[id];
    return leaves.has('0/0/'+tileOf(0,...project(0,lon,lat)).join('/'));
  }).map(id=>bridgeForLandmark(id).attribute);
  let tiles=0;
  for(const key of leaves) {
    const [,level,x,y]=key.split('/').map(Number),size=TILE_SIZE[level];
    const east=(x+.5)*size-e,north=(y+.5)*size-n;
    const reach=monuments?1200:Number(view.name.match(/-(\d+)m$/)[1])+960;
    const forward=north*Math.cos(view.yaw)-east*Math.sin(view.yaw);
    if(level>1||forward<-.71*size||Math.hypot(east,north)>reach+.71*size)continue;
    for(const mesh of await load(key)){
      if(!mesh.positions?.length||masks.some(k=>mesh.attrs?.[k]))continue;
      const colour=/water|sea/.test(mesh.key)?0x43879f:/roof/.test(mesh.key)?0xbf7052:
        /terrain|grass|bank/.test(mesh.key)?0x829264:/asphalt/.test(mesh.key)?0x585860:0xd9cbb0;
      before.draw(mesh.positions,mesh.indices,x*size-e,n-y*size,colour);
    }
    tiles++;
  }
  after.rgb.set(before.rgb); after.depth.set(before.depth);
  bridges(view,leaves,e,n,previous,oldRuntime,before);
  bridges(view,leaves,e,n,national,runtime,after);
  if(monuments && (!traffic || view.time===21.5)) monumentScene(view,leaves,e,n,before,after);
  if(traffic && view.time===15) trafficScene(view,e,n,before,after);
  let changed=0;
  for(let i=0;i<w*h;i++){
    const at=((row%rows*h+Math.floor(i/w))*3*w+i%w)*4;
    const sample=Math.floor(i/w)*2*W+i%w*2;
    let delta=0;
    for(let k=0;k<3;k++){
      const channel=p=>p>>(16-8*k)&255;
      const average=({rgb})=>Math.round((channel(rgb[sample])+channel(rgb[sample+1])+
        channel(rgb[sample+W])+channel(rgb[sample+W+1]))/4);
      const a=average(before),b=average(after);
      rgba[at+k]=a;rgba[at+4*w+k]=b;
      delta=Math.max(delta,Math.abs(a-b));
    }
    rgba[at+3]=rgba[at+4*w+3]=rgba[at+8*w+3]=255;
    rgba[at+8*w]=Math.min(255,delta*8);
    rgba[at+8*w+1]=Math.min(255,delta*5);
    if(delta>=3)changed++;
  }
  console.log(view.name,tiles,changed,before.samples,after.samples);
  if(monuments && !traffic) assert.ok(tiles && (after.night ? changed>0 : changed===0),view.name);
  if(traffic) assert.ok(tiles && (after.night ? changed>0 : after.samples>0),view.name);
  if(row%rows===rows-1) {
    const suffix=round==='r19'||traffic||vascoMerge?view.name:(row+1)/rows;
    writeFileSync(prefix+'-'+suffix+'.png',encodePng({width:w*3,height:h*rows,rgba}));
  }
}
