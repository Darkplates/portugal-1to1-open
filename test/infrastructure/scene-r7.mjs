// Render a measured family mask against the submitted scene at the normal camera distance.
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {project} from '../../shared/geo.js';
import {buildTerrain,buildRoads,buildAreas} from '../../client/ground/build.js';
import {sceneContent} from '../ground/w354-r5-scene.mjs';
import {HEADLESS_THREE as THREE} from '../landmarks/headless-three.js';
import {prepare,build} from '../../client/infrastructure/build.js';
import {createInfrastructure} from '../../client/infrastructure/plugin.js';
import {model} from '../../client/infrastructure/models.js';
import {tileSites} from '../../client/energy/turbines.js';
import {createGrid,gridModel} from '../../client/energy/grid.js';
import lines from '../../client/energy/grid.json' with {type:'json'};
import {encodePng} from '../../tools/qa/png.mjs';
import {raster} from './raster.mjs';
import {append,blank,context,frame,turbine,windIndex} from './scene-r6.mjs';
import shots from '../../tools/qa/cameras/polish-w356-r7.json' with {type:'json'};
import {FloatingOrigin} from '../../client/engine/origin.js';
import {LifeRuntime} from '../../client/life/plugin.js';
import routes from '../../client/life/routes.generated.js';
import {createService,decodePath} from '../../client/life/transit.js';
import {THREE as lifeThree,Group} from '../life/three.mjs';
import {visualTide} from '../../client/ocean/waves.js';
import assert from 'node:assert/strict';

function passenger(ctx){
  const settings={...ctx.settings,quality:'high'},scene=new Group();
  const environment={...ctx,THREE:lifeThree,scene,settings,events:new EventTarget(),uniforms:{}};
  const fleet=routes.filter(r=>['ferry','catamaran'].includes(r.model));
  return new LifeRuntime(environment,fleet.map(r=>createService(r,r.paths.map(decodePath))));
}
function hull(life,kind,background,addition,x,y,h){
  const p=life.transit.find(r=>r.model===kind&&Math.hypot(r.at.e-x,r.at.n-y)<15);
  assert.ok(p,kind+' timetable mismatch '+JSON.stringify(life.transit));
  const batch=life.models.batches.get(kind).mesh;
  const {position,color}=batch.geometry.attributes;
  const g={positions:position.array,colors:color.array,indices:Array.from({length:position.count},(_,i)=>i)};
  const [elev]=batch.positions.filter(([u,,v])=>Math.hypot(u,v)<15).map(m=>m[1]);
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  const local=(u,v,w)=>[p.at.e-x+u*c+w*s,elev+v-h,y-p.at.n-u*s+w*c];
  append(background,g,local);
  append(addition,model(kind,0,true),local);
}
const sea=new Set(['beacon','ship','tanker','stack','crane','catamaran','ferry']);
// Face lighting in world space after instancing. Each authored panel has
// its own vertices. The same light and depth buffer serve both passes.
function daylight(g,start=0){
  const {positions:p,colors:c,indices}=g,seen=new Set();
  for(let i=start;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,d=indices[i+2]*3;
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
    const u=p[d]-p[a],v=p[d+1]-p[a+1],w=p[d+2]-p[a+2];
    const l=y*w-z*v,m=z*u-x*w,n=x*v-y*u;
    const k=.48+.55*Math.max(0,(.41*l+.79*m-.45*n)/(Math.hypot(l,m,n)||1));
    for(const j of [a,b,d]){
      if(seen.has(j))continue;
      seen.add(j);
      for(let t=j;t<j+3;t++)c[t]=Math.min(1,c[t]*k);
    }
  }
}
const directory='test/infrastructure/r7';
mkdirSync(directory,{recursive:true});
for(const shot of shots){
  const kind=shot.name.slice(5);
  if(process.argv.length>2&&!process.argv.slice(2).includes(kind))continue;
  const [x,y]=project(0,shot.target.lon,shot.target.lat),h=shot.target.h;
  const [e,n]=project(0,shot.lon,shot.lat);
  const settings={date:new Date(Date.parse(shot.date+'T00:00:00Z')+Math.round(shot.time*3600000))};
  const scene=new THREE.Group(),plugin=createInfrastructure(),ctx={THREE,scene,player:{e,n,zone:0},origin:new FloatingOrigin(x,y),settings,services:{}};
  plugin.init(ctx);
  const grid=createGrid(ctx,lines);
  const life=['catamaran','ferry'].includes(kind)?passenger(ctx):null;
  const background=blank(),addition=blank(),stats={missing:new Set()};
  if(sea.has(kind)){
    const y0=visualTide(settings.date)-h;
    background.positions.push(-550,y0,-550,550,y0,-550,550,y0,550,-550,y0,550);
    background.indices.push(0,1,2,0,2,3);
    for(let i=0;i<4;i++)background.colors.push(.035,.18,.25);
  }
  for(let i=Math.floor(x/512)-1;i<=Math.floor(x/512)+1;i++)
    for(let j=Math.floor(y/512)-1;j<=Math.floor(y/512)+1;j++){
      const path='data/tiles-v10/0/0/'+i+'/'+j+'.bin.gz';
      if(!existsSync(path))continue;
      const tile=decodeTile(gunzipSync(readFileSync(path)));
      grid.add(path,tile);
      life?.ferryGuides.add(path,tile);
      await prepare(tile);
      plugin.onTileAdded(path,null,{zone:0,plugins:{infrastructure:build(tile).data}});
      for(const site of tileSites(windIndex,tile))turbine(kind==='turbine'?addition:background,site,x,y,h);
      if(!tile.terrain||Math.abs(i*512+256-x)>616||Math.abs(j*512+256-y)>616)continue;
      const opts={quality:'high',level:0};
      for(const group of [buildTerrain(tile,opts).meshes,buildRoads(tile,opts),buildAreas(tile,opts),sceneContent(tile,opts,e,n,stats)])
        for(const m of group)context(background,tile,m,x,y,h);
    }
  const start=background.indices.length;
  if(life){life.update(0);hull(life,kind,background,addition,x,y,h);life.dispose();}
  plugin.update(0,ctx);
  grid.update(ctx);
  for(const mesh of scene.children){
    if(mesh.visible===false)continue;
    const [name,v,near]=mesh.name.split('.')[1].split('-');
    const energy=mesh.name.startsWith('energy.');
    const g=energy?gridModel(name):model(name,Number(v)||0,near!=='false');
    const target=energy?kind==='grid':name===kind||kind==='contact'&&name==='pole';
    for(let i=0;i<mesh.count;i++){
      const m=mesh.instanceMatrix.array.subarray(i*16,i*16+16);
      const ox=m[12]+mesh.position.x,oz=m[14]+mesh.position.z;
      if(Math.hypot(ox,oz)>480)continue;
      append(target?addition:background,g,(u,v,w)=>[ox+m[0]*u+m[8]*w,
        m[13]+mesh.position.y-h+m[1]*u+m[5]*v+m[9]*w,oz+m[2]*u+m[10]*w]);
    }
  }
  plugin.dispose();grid.dispose();
  daylight(background,start);daylight(addition);
  const d=Math.hypot(e-x,n-y,shot.h-h);
  const view=[0,0,0,shot.yaw,-shot.pitch],layer=frame();
  const before=raster(view,d,background,true,layer).slice();
  const after=raster(view,d,addition,kind==='turbine',layer);
  const count=after.reduce((s,c,i)=>s+(c!==before[i]),0);
  console.log(kind,d.toFixed(1),count,addition.indices.length/3,background.indices.length/3);
  const rgba=Buffer.alloc(4*after.length,255);
  for(let i=0;i<after.length;i++){
    rgba[i*4]=(after[i]>>16)&255;rgba[i*4+1]=(after[i]>>8)&255;rgba[i*4+2]=after[i]&255;
  }
  writeFileSync(directory+'/'+kind+'.png',encodePng({width:640,height:360,rgba}));
}
