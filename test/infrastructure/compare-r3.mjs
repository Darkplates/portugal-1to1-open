import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {buildBuildings} from '../../client/buildings/build.js';
import {gridModel,spanMatrix} from '../../client/energy/grid.js';
import {equipment} from '../../client/infrastructure/equipment.js';
import {model} from '../../client/infrastructure/models.js';
import {raster} from './raster.mjs';

const empty=()=>({positions:[],colors:[],indices:[]});
function append(mesh,g,transform=(x,y,z)=>[x,y,z]){
  const start=mesh.positions.length/3;
  for(let i=0;i<g.positions.length;i+=3){
    mesh.positions.push(...transform(...g.positions.slice(i,i+3)));
    mesh.colors.push(...g.colors.slice(i,i+3));
  }
  for(const index of g.indices)mesh.indices.push(index+start);
  return mesh;
}
function compare(name,view,before,after){
  const values=[10,50,200].map(distance=>{
    const a=raster(view,distance,before),b=raster(view,distance,after);
    const changed=a.reduce((s,v,i)=>s+(v!==b[i]),0);
    assert.ok(changed>0,name+' at '+distance+' m');
    return (changed*100/a.length).toFixed(4);
  });
  console.log(name,...values);
}

for(const id of [103079646,99716829]){
  const [,e,n,,h,,radius,height]=equipment.find(o=>o[9]===id);
  const path='data/tiles-v10/0/0/'+Math.floor(e/512)+'/'+Math.floor(n/512)+'.bin.gz';
  if(!existsSync(path)){console.log('Skipped missing',path);continue;}
  const tile=decodeTile(gunzipSync(readFileSync(path)));
  tile.buildings=tile.buildings.filter(b=>b.id===id);
  const before=empty();
  for(const g of buildBuildings(tile,{detail:1,infillPlan:[]})){
    const rgb=g.colors??g.attrs?.aColor?.array;
    const colors=Array.from(g.positions,(_,i)=>rgb?(rgb[i]/255)**2.2:.5);
    append(before,{...g,colors},(x,y,z)=>[x+tile.originX-e,y-h,z-tile.originY+n]);
  }
  assert.ok(before.indices.length);
  const after=append(empty(),before);
  append(after,model('tank',0,true),(x,y,z)=>[x*radius,y*height,z*radius]);
  compare('tank-'+id,[0,height*.76,radius,0],before,after);
}

// Before R3 these equipment layers did not exist. Measure their isolated
// coverage rather than counting changes to unrelated scenery or lighting.
compare('beacon',[0,6,0,.62],empty(),model('beacon',0,true));
compare('jetway',[14,4,0,.29],empty(),append(empty(),model('jetway',0,true),(x,y,z)=>[x*29,y,z]));
const van=model('van',0,true);
// R3 adds five 12-triangle boxes after the original six chassis boxes.
const original={...van,indices:van.indices.filter((_,i)=>i<6*36||i>=11*36)};
compare('service',[0,2,0,1.14],original,van);
const grid=gridModel('tower'), wires=empty();
for(const side of [-1,1])for(const h of [27,34,41]){
  const m=spanMatrix({e:0,n:0,angle:0,base:0},{e:0,n:-320,angle:0,base:0},side,h);
  append(wires,gridModel('wire'),(x,y,z)=>[m[0]*x+m[8]*z+m[12],m[5]*y+m[9]*z+m[13],m[2]*x+m[10]*z+m[14]]);
}
compare('tower',[0,34,0,.32],empty(),grid);
compare('span',[7.6,21.4,160,1.33],empty(),wires);
