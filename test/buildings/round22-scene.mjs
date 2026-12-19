import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { buildBuildings } from '../../client/buildings/build.js';
import { INLAND_FINISH } from '../../client/buildings/inland-towns.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { PLACE, PT, STYLE, ARCH, ROOF } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { bakeReader } from '../bake.mjs';
import { building } from './fixture.js';
import { round21Hooks, round21URL } from './round22-baseline.mjs';

export const round20Cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w340-r20.json',import.meta.url)));
export const babeStairCamera = {
  name:'babe-stair',lon:-6.634104842270117,lat:41.821618467526946,h:862.4707114345802,
  yaw:-.7541994612894823,pitch:.09734856113623347,time:11,mode:'fly',date:'2026-06-14',weather:'clear',
};
const read = bakeReader();

export function cameraCell(camera) {
  const [x,y] = tileOf(0,...project(0,camera.lon,camera.lat));
  const tile = styleRuralBuildings(read(0,x,y));
  const neighbours = [-1,0,1].flatMap(dx => [-1,0,1].filter(dy => dx || dy)
    .map(dy => read(0,x+dx,y+dy))).filter(Boolean);
  return {tile,neighbours,cell:`0/${x}/${y}`};
}

export function stairFixture(changes = {}, extraSheds = 0) {
  const [east,north]=project(0,-6.65831,41.81529);
  const house=building({
    id:391,seed:12451840,style:STYLE.TRAS_OS_MONTES,archetype:ARCH.DETACHED_HOUSE,levels:2,height:7.7,
    groundZ:20,baseZ:20,roofHeight:1.75,roofShape:ROOF.GABLED,flags:0,
    ring:Float32Array.of(245,253,251.4,253,251.4,257.1,245,257.1), ...changes,
  });
  const buildings = [house];
  // Keep the isolated house in the foreground and populate the cell's
  // existing batch with distant sheds so the production cell cap applies.
  for (let i=0; i<620+extraSheds; i++) {
    const x=6+(i%40)*12,y=i<620 ? 340+Math.floor(i/40)*10 : 10+Math.floor((i-620)/40)*10;
    buildings.push(building({id:1000+i,style:STYLE.DEFAULT,archetype:ARCH.GARAGE_SHED,
      groundZ:20,baseZ:20,flags:0,levels:1,height:3,roofShape:ROOF.FLAT,roofHeight:0,
      ring:Float32Array.of(x,y,x+5,y,x+5,y+4,x,y+4)}));
  }
  return {zone:0,x:0,y:0,level:0,size:512,originX:east-256,originY:north-256,buildings,
    terrain:{n:2,heights:Float32Array.of(20,20,20,20)},roads:[],areas:[],
    points:[{kind:PT.PLACE_LABEL,attr:PLACE.HAMLET,x:256,y:256}]};
}

export function geometry(tile, options = {}, build = buildBuildings) {
  const stairs = [];
  const meshes = build(tile,{quality:'high',detail:1,infillPlan:[],...options,
    onExteriorStair(building,site,key,first,end) { stairs.push({building,site,key,first,end}); },
  });
  return {meshes,stairs};
}

export const triangles = meshes => meshes.reduce((sum,m)=>sum+m.indices.length/3,0);

if (import.meta.main) {
  const baseline = process.env.W340_ROUND21 || undefined;
  const hooks = baseline && round21Hooks(baseline);
  const before = baseline && (await import(round21URL('build.js'))).buildBuildings;
  hooks?.deregister?.();
  const minho = process.argv.includes('--minho');
  const cameras = minho ? ['../../tools/qa/cameras/polish-w340-r21.json','r21/extra-cameras.json']
    .flatMap(file=>JSON.parse(readFileSync(new URL(file,import.meta.url)))) :
    [...round20Cameras,babeStairCamera];
  for (const camera of cameras) {
    const {tile,neighbours,cell} = cameraCell(camera);
    const walls = [];
    const {meshes,stairs} = geometry(tile,{neighbours,onGeometry(b,key,start) {
      if (key==='bld.facade' && b.style===STYLE.ALENTEJO_WHITE) walls.push([b.id,start]);
    }});
    const old = before && geometry(tile,{neighbours},before).meshes;
    const facade=meshes.find(m=>m.key==='bld.facade'), sampled=new Map();
    for (const [id,index] of walls) {
      const word=facade.attrs.aAppearance.array[4*facade.indices[index]+2];
      if ((word&INLAND_FINISH)===INLAND_FINISH) sampled.set(id,((word>>3)&1)+((word>>4)&2));
    }
    const trim=[0,0,0,0];
    for (const color of sampled.values()) trim[color]++;
    console.log(JSON.stringify({name:camera.name,cell,old:old && triangles(old),oldGroups:old && old.map(m=>m.key),
      triangles:triangles(meshes),groups:meshes.map(m=>m.key),stairs:stairs.map(s=>[s.building.id,s.site.open]),
      trim: sampled.size ? trim : undefined, identical: old && isDeepStrictEqual(old,meshes)}));
  }
  if (!minho) {
    const tile = stairFixture();
    console.log('fixture',JSON.stringify(geometry(tile).stairs));
  }
}
