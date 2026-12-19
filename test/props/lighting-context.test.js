import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,existsSync } from 'node:fs';
import { project,tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { PT,LC,ROAD,RF } from '../../shared/enums.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { Mesh } from '../../client/props/mesh.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { streetSites } from '../../client/props/street-sites.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { lit,stone,drinks,clocks } from '../../client/props/lighting-data.js';
import { createStreetLightGrid,streetLampProfile } from '../../client/props/street-light-profile.js';
import { buildProps } from '../../client/props/build.js';

const first=set=>set.values().next().value;
function interchange(id=first(lit),flags=RF.LIT) {
  const tile=emptyTile(0,0,0,0);
  tile.landcover.cls.fill(LC.GRASS);
  tile.roads=[{id,cls:ROAD.MOTORWAY,width:12,flags,pts:[20,130,320,130],z:[0,0]},
    {id:2,cls:ROAD.LINK,width:5,flags:0,pts:[170,130,216,190],z:[0,0]}];
  return tile;
}
const masts=t=>planStreetLamps(t).lamps.filter(p=>p.model==='lamp-mast');

test('only an actual motorway link and an explicit lit=yes way permit inferred masts',()=>{
  const t=interchange();
  const a=masts(t);
  assert.ok(a.length>0 && a.every(p=>Math.abs(p.x-170)<38));
  assert.deepEqual(a,masts(interchange()));
  const ordinary=planStreetLamps(interchange(-3)).lamps;
  assert.ok(ordinary.length && ordinary.every(p=>p.model==='lamp-modern'));
  assert.deepEqual(planStreetLamps(interchange(first(lit),0)).lamps,[]);
  for(const [x,y] of [[170,136],[490,130]]) {
    const other=interchange();
    other.roads[1].pts=[x,y,220,220];
    assert.deepEqual(masts(other),[]);
  }
  assert.deepEqual(masts(interchange(first(lit),RF.LIT|RF.TUNNEL)),[]);
});

test('one mapped lamp at an unlit interchange only promotes the matching verge fixture',()=>{
  const t=interchange(-1,0);
  t.points=[{kind:PT.STREET_LAMP,id:1,x:168,y:137,z:0},{kind:PT.STREET_LAMP,id:2,x:143,y:138,z:12}];
  const lamps=planStreetLamps(t).lamps;
  assert.equal(lamps.length,2);
  assert.equal(lamps[0].model,'lamp-mast');
  assert.ok(lamps[0].poolY<lamps[0].headY && lamps[0].headY<137);
  assert.notEqual(lamps[1].model,'lamp-mast');
});

test('tall glass aligns with the ground profile and regional aliases cast light',()=>{
  for(const model of ['lamp-mast','lamp-porto','lamp-colonnade']) {
    const profile=streetLampProfile(model);
    for(const far of [false,true]) {
      const m=new Mesh();
      FURNITURE[model](m,far);
      const ys=m.paint.flatMap((on,i)=>on?[m.positions[3*i+1]]:[]);
      assert.ok(ys.length>0 && Math.abs((Math.min(...ys)+Math.max(...ys))/2-profile.height)<.08);
      assert.ok(m.positions.length/9<=500);
    }
    const grid=createStreetLightGrid([{model,matrices:[1,0,0,0,0,1,0,0,0,0,1,0,35,8,-35,1]}]);
    const rgb=grid([35,8,-35]);
    assert.ok(rgb[0]>rgb[1] && rgb[1]>rgb[2] && rgb[2]>0);
    assert.equal(grid([35,20,-35]),undefined);
  }
});

test('mapped bracket without a facade becomes a pole and Guimaraes uses its own core masks',()=>{
  function at(lon,lat){
    const [e,n]=project(0,lon,lat),[x,y]=tileOf(0,e,n);
    const t=emptyTile(0,0,x,y);
    t.landcover.cls.fill(LC.BUILTUP);
    t.terrain.heights.fill(22);
    t.points=[{kind:PT.STREET_LAMP,attr:1,id:12,x:e-x*512,y:n-y*512,z:22}];
    return planStreetLamps(t).lamps[0].model;
  }
  assert.equal(at(-8.29284,41.44297),'lamp-ornate');
  assert.equal(at(-8.2952,41.443),'lamp-ornate');
  assert.equal(at(-8.311,41.443),'lamp-modern');
  assert.equal(at(-9.23,38.755),'lamp-modern');
});

test('only verified public clocks and water IDs survive, with mapped fountains taking precedence',()=>{
  const t=emptyTile(0,0,0,0);
  t.landcover.cls.fill(LC.PLAZA);
  t.points=[first(clocks),first(drinks),first(stone),123].map((id,i)=>({kind:PT.POI_OTHER,id,x:40+i*15,y:60,z:0}));
  const models=()=>streetSites(t).map(p=>p.model).sort();
  assert.deepEqual(models(),['drinking-fountain','public-clock','stone-spout']);
  t.points.reverse();
  assert.deepEqual(models(),['drinking-fountain','public-clock','stone-spout']);
  t.points.push({kind:PT.FOUNTAIN,id:55,x:71,y:60,z:0});
  assert.deepEqual(models(),['drinking-fountain','public-clock']);
  t.landcover.cls.fill(LC.SEA);
  assert.deepEqual(models(),[]);
});

test('each absolute camera has an actual target and night poses repeat their daylight counterpart', {
  skip:!existsSync('data/tiles-v10/manifest.json')
},()=>{
  const get=tileReader('data/tiles-v10');
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w355-r8.json'));
  assert.equal(cameras.filter(c=>c.time===23).length,4);
  for(const c of cameras){
    assert.ok(Number.isFinite(c.h));
    if(c.time===23){
      assert.deepEqual({...c,time:11,name:c.name.slice(6)},cameras.find(v=>v.name===c.name.slice(6)));
      continue;
    }
    const [e,n]=project(0,c.target.lon,c.target.lat),t=get(0,...tileOf(0,e,n));
    const matches=buildProps(t,{quality:'high'}).instances.some(({model,matrices:m})=>{
      if(!c.name.endsWith(model))return false;
      for(let i=12;i<m.length;i+=16)
        if(Math.hypot(m[i]+t.originX-e,t.originY-m[i+2]-n)<.08)return true;
      return false;
    });
    assert.ok(matches,c.name);
  }
});
