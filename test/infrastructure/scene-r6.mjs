// CPU scene replay. Keep the very same depth and colour buffer for A and B.
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {project} from '../../shared/geo.js';
import {buildTerrain,buildRoads,buildAreas} from '../../client/ground/build.js';
import {sceneContent} from '../ground/w354-r5-scene.mjs';
import {HEADLESS_THREE as THREE} from '../landmarks/headless-three.js';
import {prepare,build} from '../../client/infrastructure/build.js';
import {createInfrastructure} from '../../client/infrastructure/plugin.js';
import {model} from '../../client/infrastructure/models.js';
import {model as windModel,indexSites,tileSites} from '../../client/energy/turbines.js';
import wind from '../../client/energy/wind-turbines.json' with {type:'json'};
import {createGrid,gridModel} from '../../client/energy/grid.js';
import lines from '../../client/energy/grid.json' with {type:'json'};
import {encodePng} from '../../tools/qa/png.mjs';
import {raster} from './raster.mjs';
import shots from '../../tools/qa/cameras/polish-w356-r6.json' with {type:'json'};
import assert from 'node:assert/strict';

const width=640,height=360,windIndex=indexSites(wind.turbines);
const blank=()=>({positions:[],colors:[],indices:[]});
function append(out,g,transform){
  const first=out.positions.length/3;
  for(let i=0;i<g.positions.length;i+=3){
    out.positions.push(...transform(g.positions[i],g.positions[i+1],g.positions[i+2],i/3));
    out.colors.push(g.colors[i],g.colors[i+1],g.colors[i+2]);
  }
  for(const i of g.indices)out.indices.push(first+i);
}
function turbine(out,site,x,y,h){
  const g=windModel(0),colors=[],indices=[];
  for(const [i,p] of g.parts.entries()){
    colors.push(...(p===1?[.37,.36,.33]:p===5?[.055,.12,.16]:[.84,.86,.87]));
    if(p!==4)indices.push(i);
  }
  const s=Math.sin(site.phase),c=Math.cos(site.phase);
  append(out,{...g,colors,indices},(u,v,w,i)=>{
    const part=g.parts[i];
    if(part===0)v*=site.hub;
    if(part===3)[u,v]=[(u*c-v*s)*site.radius/45,(u*s+v*c)*site.radius/45];
    if(part>=2)v+=site.hub;
    return [site.e-x+(-u-w)*Math.SQRT1_2,site.base+v-h,y-site.n+(u-w)*Math.SQRT1_2];
  });
}
function context(out,tile,m,x,y,h){
  const p=m.positions,q=m.normals,rgb=m.colors??m.attrs?.aColor?.array;
  if(!p?.length)return;
  const scale=rgb instanceof Uint8Array?1/255:1;
  const key=m.key??'';
  const base=key.includes('water')?[.045,.2,.29]:key.includes('roof')?[.43,.17,.08]:
    key.includes('facade')?[.65,.55,.42]:key.includes('grass')?[.18,.27,.11]:
    key.includes('asphalt')||key.includes('runway')?[.12,.13,.14]:[.29,.28,.25];
  const dx=tile.originX-x,dz=y-tile.originY,land=tile.landcover;
  const mapped=new Map();
  function vertex(i){
    if(mapped.has(i))return mapped.get(i);
    const k=3*i,id=out.positions.length/3;
    mapped.set(i,id);
    out.positions.push(p[k]+dx,p[k+1]-h,p[k+2]+dz);
    let tone=base;
    if(key==='gnd.terrain'&&land){
      const cell=v=>Math.max(0,Math.min(land.n-1,Math.floor(v*land.n/512)));
      const cls=land.cls[cell(-p[k+2])*land.n+cell(p[k])];
      tone=cls===1||cls===2?[.05,.21,.3]:[3,4,18,25,28].includes(cls)?[.31,.29,.26]:[.17,.23,.09];
    }
    const l=q?.length?(.53+.5*Math.max(0,(.41*q[k]+.79*q[k+1]-.45*q[k+2])/(Math.hypot(q[k],q[k+1],q[k+2])||1))):1;
    for(let j=0;j<3;j++)out.colors.push(Math.min(1,l*(rgb?.[k+j]===undefined?tone[j]:rgb[k+j]*scale)));
    return id;
  }
  const ix=m.indices;
  for(let i=0;i<(ix?.length??p.length/3);i+=3){
    const a=ix?ix[i]:i,b=ix?ix[i+1]:i+1,c=ix?ix[i+2]:i+2;
    if(Math.min(p[a*3],p[b*3],p[c*3])+dx>360||Math.max(p[a*3],p[b*3],p[c*3])+dx< -360||
       Math.min(p[a*3+2],p[b*3+2],p[c*3+2])+dz>360||Math.max(p[a*3+2],p[b*3+2],p[c*3+2])+dz< -360)continue;
    out.indices.push(vertex(a),vertex(b),vertex(c));
  }
}
function composite(pixels,offset,rgba){
  for(let i=0;i<pixels.length;i++){
    const k=4*((i%width)+offset+Math.floor(i/width)*2*width),c=pixels[i];
    rgba[k]=c>>16&255;rgba[k+1]=c>>8&255;rgba[k+2]=c&255;rgba[k+3]=255;
  }
}
const frame=()=>({depth:new Float64Array(width*height).fill(Infinity),
  pixels:new Uint32Array(width*height).fill(0x1afcde6)});
export {append,blank,context,frame,turbine,windIndex};
if(import.meta.main)for(const shot of shots){
  const kind=shot.name.slice(5);
  if(process.argv[2]&&kind!==process.argv[2])continue;
  const [x,y]=project(0,shot.target.lon,shot.target.lat),h=shot.target.h;
  const [e,n]=project(0,shot.lon,shot.lat);
  const scene=new THREE.Group(),plugin=createInfrastructure(),ctx={THREE,scene,player:{e,n,zone:0},origin:{e:x,n:y}};
  plugin.init(ctx);
  const grid=createGrid(ctx,lines);
  const background=blank(),addition=blank(),stats={missing:new Set()};
  for(let i=Math.floor(x/512)-1;i<=Math.floor(x/512)+1;i++)
    for(let j=Math.floor(y/512)-1;j<=Math.floor(y/512)+1;j++){
      const path='data/tiles-v10/0/0/'+i+'/'+j+'.bin.gz';
      if(!existsSync(path))continue;
      const tile=decodeTile(gunzipSync(readFileSync(path)));
      grid.add(path,tile);
      await prepare(tile);
      plugin.onTileAdded(path,null,{zone:0,plugins:{infrastructure:build(tile).data}});
      for(const site of tileSites(windIndex,tile))turbine(Math.hypot(site.e-x,site.n-y)<.2?addition:background,site,x,y,h);
      if(!tile.terrain||Math.abs(i*512+256-x)>616||Math.abs(j*512+256-y)>616)continue;
      const opts={quality:'high',level:0};
      const terrain=buildTerrain(tile,opts);
      for(const group of [terrain.meshes,buildRoads(tile,opts),buildAreas(tile,opts),sceneContent(tile,opts,x,y,stats)])
        for(const m of group)context(background,tile,m,x,y,h);
    }
  plugin.update(0,ctx);
  grid.update(ctx);
  for(const mesh of scene.children){
    if(mesh.visible===false)continue;
    const [name,v,near]=mesh.name.split('.')[1].split('-');
    const g=mesh.name.startsWith('energy.')?gridModel(name):model(name,Number(v)||0,near!=='false');
    for(let i=0;i<mesh.count;i++){
      const m=mesh.instanceMatrix.array.subarray(i*16,i*16+16);
      const ox=m[12]+mesh.position.x,oz=m[14]+mesh.position.z;
      if(Math.hypot(ox,oz)>480)continue;
      append(name===kind?addition:background,g,(u,v,w)=>[ox+m[0]*u+m[8]*w,
        m[13]+mesh.position.y-h+m[1]*u+m[5]*v+m[9]*w,oz+m[2]*u+m[10]*w]);
    }
  }
  plugin.dispose();
  grid.dispose();
  assert.ok(addition.indices.length,kind);
  const distances=kind==='ceidao'?[Math.hypot(e-x,n-y,shot.h-h)]:
    kind.endsWith('light')?[10,15,50,200]:[10,50,200];
  for(const d of distances){
    const view=[0,0,0,shot.yaw,-shot.pitch];
    const layer=frame();
    const before=raster(view,d,background,true,layer).slice();
    const after=raster(view,d,addition,kind==='ceidao',layer);
    const count=after.reduce((s,c,i)=>s+(c!==before[i]),0);
    assert.ok(count>0,kind+' hidden at '+d);
    console.log(kind,d.toFixed(1),count,(100*count/after.length).toFixed(4),background.indices.length/3,stats.missing.size);
    const rgba=Buffer.alloc(8*width*height);
    if(kind==='ceidao'){
      // Round 4's original w356-access pose, before the framing correction.
      const [u,v]=project(0,-8.186832898701352,40.56953216537789);
      const old=[u-x,988.1343738431292-h,y-v,-2.707908662085927,.5557683228649534];
      const previous=frame(),range=20/Math.sin(old[4]);
      raster(old,range,background,true,previous);
      raster(old,range,addition,true,previous);
      composite(previous.pixels,0,rgba);
    }else composite(before,0,rgba);
    composite(after,width,rgba);
    writeFileSync('test/infrastructure/r6-'+kind+'-'+Math.round(d)+'.png',encodePng({width:width*2,height,rgba}));
  }
}
