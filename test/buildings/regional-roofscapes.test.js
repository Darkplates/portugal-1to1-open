import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { metroBeltWall, metroFront } from '../../client/buildings/metro-apartments.js';
import { BELT_PAINT, BELT_RECENT, BELT_SHOP, BELT_WALL, NORTH_WALL, surveyPlaces } from '../../client/buildings/regional-roofscapes.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { ARCH, BF, LC, MAT, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { building } from './fixture.js';
import { auditPlace } from './regional-roofscape-source.mjs';
import { granaryCamera } from './regional-roofscape-details.mjs';

const high={detail:1,quality:'high',infillPlan:[]};
const baseline = (tile,opts) => buildBuildings(tile,{...high,...opts,regionalRoofscapes:false});
const candidate = (tile,opts) => buildBuildings(tile,{...high,...opts});
const group = (meshes,key) => meshes.find(m=>m.key===key);
const triangles = meshes=>meshes.reduce((sum,m)=>sum+m.indices.length/3,0);
const markers = mesh=>mesh.attrs.aAppearance.array.filter((_,i)=>i%4===3);
const fixture = (name, b, cover=LC.BUILTUP) => {
  const {code,e,n}=surveyPlaces.find(p=>p.name===name);
  return {zone:0,x:0,y:0,level:0,size:512,originX:e-256,originY:n-256,
    terrain:{n:2,heights:Float32Array.of(20,20,20,20)},
    landcover:{n:128,cls:new Uint8Array(128*128).fill(cover)},
    roads:[{cls:ROAD.RESIDENTIAL,pts:Float32Array.of(185,235,290,235),width:6,flags:0}],
    buildings:[building({caop:{municipalityCode:code}, style:STYLE.MINHO_GRANITE,
      archetype:ARCH.HISTORIC_TOWNHOUSE, flags:0, groundZ:20,baseZ:20, roofDirection:-1,
      levels:2,height:8,roofShape:ROOF.HIPPED,roofHeight:1.75,
      ring:Float32Array.of(244,251,260,251,260,262,244,262),...b})]};
};

test('Minho facade and eaves keep the measured footprint, floors and ridge',()=>{
  const tile=fixture('braga');
  const before=baseline(tile), after=candidate(tile);
  const a=group(before,'bld.facade'), b=group(after,'bld.facade');
  assert.ok(markers(b).every(word=>word & NORTH_WALL));
  assert.deepEqual(b.positions,a.positions);
  assert.deepEqual(b.indices,a.indices);
  for (const attr of ['aFloorH','aGroundFloorH','aBayW','aRoofline','aSeedGrade'])
    assert.deepEqual(b.attrs[attr],a.attrs[attr],attr);
  assert.equal(Math.max(...group(after,'bld.roof.tile').positions.filter((_,i)=>i%3===1)),28);
  assert.deepEqual(candidate(tile),after);
  for (const options of [{detail:0},{detail:2},{quality:'low'}])
    assert.deepEqual(candidate(tile,options),baseline(tile,options));
});

test('explicit materials, uses and heights are protected',()=>{
  for (const b of [
    {landmark:'replacement'},{flags:BF.PART},{flags:BF.OUTLINE_HAS_PARTS},{minHeight:2},
    {material:MAT.GRANITE},{material:MAT.AZULEJO},{facadeColor:0x9e8d76},
    {tags:{start_date:'1974'}},{tags:{building:'warehouse'}},
    {tags:{historic:'monument'}},{tags:{amenity:'school'}},{tags:{'building:material':'brick'}},
    {tags:{'building:colour':'#71859a'}},{caop:{municipalityCode:'0000'}},
  ]) {
    const tile=fixture('barcelos',b);
    assert.deepEqual(candidate(tile),baseline(tile),JSON.stringify(b));
  }
  const tile=fixture('barcelos',{roofColor:0x705952,flags:BF.HEIGHT_ESTIMATED,
    roofShape:ROOF.GABLED,tags:{'roof:material':'metal','roof:shape':'gabled','roof:height':'1.75'}});
  const wallColor=mesh=>mesh.colors.subarray(0,12);
  assert.deepEqual(wallColor(group(candidate(tile),'bld.roof.tile')),wallColor(group(baseline(tile),'bld.roof.tile')));
});

function manyHomes(tile) {
  const b=tile.buildings[0];
  for (let i=0;i<560;i++) {
    const x=14+(i%24)*20, row=Math.floor(i/24);
    const y=14+row*14+(row>=16 ? 60 : 0);
    tile.buildings.push({...b,id:200+i,caop:{municipalityCode:'0000'},seed:i*237083,
      flags:BF.HISTORIC,archetype:ARCH.HISTORIC_TOWNHOUSE,
      ring:Float32Array.of(x,y,x+14,y,x+14,y+11,x,y+11)});
  }
}

test('the domestic granary requires farmland and clear ground next to a farmhouse',()=>{
  const home={archetype:ARCH.RURAL_HOUSE,tags:{building:'farmhouse'}};
  const tile=fixture('guimaraes-outskirts',home,LC.FARMLAND);
  manyHomes(tile);
  const options={houses:false,roofFlight:false,periodFronts:false};
  const a=baseline(tile,options),b=candidate(tile,options);
  const roof=group(b,'bld.roof.tile'), old=group(a,'bld.roof.tile');
  const colorAt = (v, given) => [given>>16,given>>8&255,given&255].every((c,j)=>
    roof.colors[3*v+j]===Math.round(255*(c<=10 ? c/255/12.92 : ((c/255+.055)/1.055)**2.4)));
  const granary=roof.indices.slice(old.indices.length).find(v=>colorAt(v,0x998365));
  assert.ok(granary!==undefined,`${triangles(a)} -> ${triangles(b)} triangles`);
  assert.ok(roof.positions[3*granary+1]>20.5 && roof.positions[3*granary+1]<22);
  assert.ok(roof.positions[3*granary]>=238 && roof.positions[3*granary]<=266);
  const facade=group(b,'bld.facade');
  assert.deepEqual(facade.attrs.aFlags,group(a,'bld.facade').attrs.aFlags);
  tile.landcover.cls.fill(LC.BUILTUP);
  assert.equal(triangles(candidate(tile,options)),triangles(baseline(tile,options)));
});

test('a source solar receives a plain stone panel within an existing roof batch',()=>{
  const tile=fixture('ponte-de-lima',{archetype:ARCH.PALACE,appearanceVariant:'minho-solar',
    tags:{historic:'manor',name:'Solar das Casas'},height:9});
  manyHomes(tile);
  const a=baseline(tile),b=candidate(tile);
  assert.deepEqual(b.map(m=>m.key),a.map(m=>m.key));
  assert.equal(triangles(b)-triangles(a),10);
  const roof=group(b,'bld.roof.tile'),old=group(a,'bld.roof.tile');
  const tones=new Set();
  for(let i=old.positions.length/3;i<roof.positions.length/3;i++)
    tones.add(roof.colors.slice(i*3,i*3+3).join('/'));
  assert.equal(tones.size,1);
});

test('metro coverage adds diverse apartment bays while retaining the legacy metro mask and source geometry',()=>{
  const opts={metroApartments:false,houses:false};
  const b={archetype:ARCH.MODERN_APARTMENT,style:STYLE.PORTO_MODERN,
    height:24,levels:8,roofShape:ROOF.FLAT,roofHeight:0,seed:1};
  const counts=[];
  for (let seed=1;seed<70;seed++) {
    const tile=fixture('gaia-interior',{...b,seed:seed*97729});
    const after=candidate(tile,opts);
    const facade=group(after,'bld.facade');
    if (!markers(facade).some(word=>word&BELT_WALL)) continue;
    const before=baseline(tile,opts), original=group(before,'bld.facade');
    assert.deepEqual(facade.positions,original.positions);
    assert.deepEqual(facade.attrs.aFinish,original.attrs.aFinish);
    assert.deepEqual(after.map(m=>m.key),before.map(m=>m.key));
    assert.deepEqual(candidate(tile,opts),after);
    counts.push(seed);
    tile.buildings[0].facadeColor=0xb9866e;
    const explicit=group(candidate(tile,opts),'bld.facade');
    assert.ok(markers(explicit).every(word=>!(word&BELT_PAINT)));
    if (counts.length===3) break;
  }
  assert.equal(counts.length,3);
  const recent = fixture('gaia-interior',{...b,tags:{building:'apartments',start_date:'2007'},facadeColor:0xb9866e});
  const before=group(baseline(recent),'bld.facade'), after=group(candidate(recent),'bld.facade');
  assert.ok(markers(after).some(word=>word&BELT_RECENT));
  assert.ok(markers(after).every(word=>!(word&BELT_PAINT)));
  assert.deepEqual(after.attrs.aColor,before.attrs.aColor);
  assert.deepEqual(after.attrs.aFinish,before.attrs.aFinish);
  const [unpainted]=fixture('gaia-interior',{...b}).buildings;
  const edge={a:[244,251],len:16,kind:1};
  const finish={color:0xe9e3d8,material:MAT.PLASTER};
  const plan=metroFront(unpainted,{finish,area:216},[edge],true);
  assert.equal(metroBeltWall(plan,edge.a,0,MAT.PLASTER,0,0,0),BELT_WALL|BELT_PAINT|BELT_SHOP);
  assert.equal(metroBeltWall(plan,[260,251],0,MAT.PLASTER,0,0,0),BELT_WALL|BELT_PAINT);
  assert.equal(metroBeltWall(plan,edge.a,0,MAT.PLASTER,0,0,2),BELT_WALL);
  assert.equal(metroBeltWall(plan,edge.a,0,MAT.GRANITE,0,0,0),BELT_WALL);
  assert.equal(metroBeltWall(plan,edge.a,0,54,0,0,0),BELT_WALL);
});

const data='data/tiles-v10';
const hasTiles=existsSync(data+'/manifest.json');
const mainCameras='tools/qa/cameras/polish-w340-r21.json';
const extraCameras='test/buildings/r21/extra-cameras.json';
const cameras = filename=>JSON.parse(readFileSync(filename,'utf8'));

test('all 18 localities have audited v10 buildings and checked absolute camera heights',{skip:!hasTiles},t=>{
  const read=tileReader(data), world=createWorld(read);
  const main=cameras(mainCameras),extra=cameras(extraCameras);
  assert.equal(main.length,16);
  assert.equal(extra.length,2);
  const views=[...main,...extra];
  assert.equal(new Set(views.map(p=>p.name)).size,18);
  for (const place of surveyPlaces) {
    const row=auditPlace(read,place);
    assert.ok(row.footprints>0 && row.eligible>0,place.name);
    const p=views.find(view=>view.name.replace(/-(street|aerial)$/,'')===place.name);
    assert.ok(p,place.name);
    const [e,n]=project(0,p.lon,p.lat);
    const {h,water}=world.ground(0,e,n);
    assert.equal(water,false,p.name);
    assert.equal(checkPose(world,p).before.bad,false,p.name);
    assert.ok(Math.abs(p.h-h-(p.name.endsWith('street') ? 1.77 : 66))<.001,p.name);
    t.diagnostic(JSON.stringify(row));
  }
  const [e,n]=project(0,granaryCamera.lon,granaryCamera.lat);
  const {h,water}=world.ground(0,e,n);
  assert.equal(water,false,granaryCamera.name);
  assert.equal(checkPose(world,granaryCamera).before.bad,false,granaryCamera.name);
  assert.ok(Math.abs(granaryCamera.h-h-1.77)<.001,granaryCamera.name);
});

test('round 21 cell budgets keep the round 20 draw groups and far buffers',{skip:!hasTiles},t=>{
  const read=tileReader(data), cache=new Map();
  function get(x,y) {
    const cell=`${x}/${y}`;
    if (!cache.has(cell)) {
      const tile=read(0,x,y);
      cache.set(cell,tile && styleRuralBuildings(tile));
    }
    return cache.get(cell);
  }
  const owners=new Map();
  for (const view of [...cameras(mainCameras),...cameras(extraCameras),granaryCamera]) {
    const [x,y]=tileOf(0,...project(0,view.lon,view.lat));
    const cell=`0/${x}/${y}`;
    owners.set(cell,{x,y,names:[...(owners.get(cell)?.names ?? []),view.name]});
  }
  let sum0=0,sum1=0,calls=0;
  for (const [cell,{x,y,names}] of owners) {
    const tile=get(x,y);
    const neighbours=[-1,0,1].flatMap(a=>[-1,0,1].filter(b=>a||b).map(b=>get(x+a,y+b))).filter(Boolean);
    const opts={neighbours,infillPlan:undefined};
    const a=baseline(tile,opts), b=candidate(tile,opts);
    const n0=triangles(a),n1=triangles(b);
    t.diagnostic(JSON.stringify({cell,names,n0,n1,groups:a.length,pct:100*(n1-n0)/n0}));
    assert.ok(n1<=n0*1.05,cell);
    assert.deepEqual(b.map(mesh=>mesh.key),a.map(mesh=>mesh.key),cell);
    assert.deepEqual(candidate(tile,{...opts,detail:0}),baseline(tile,{...opts,detail:0}),cell);
    assert.deepEqual(candidate(tile,opts),b,cell);
    sum0+=n0;sum1+=n1;calls+=a.length;
  }
  t.diagnostic(JSON.stringify({cells:owners.size,n0:sum0,n1:sum1,groups:calls}));
});
