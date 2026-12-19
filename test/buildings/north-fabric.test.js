import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ARCH, BF, LC, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { WORKS, SHOWROOM, VILLA, FLATS } from '../../client/buildings/north-fabric.js';
import { measureNorth, northTiles } from '../../client/buildings/tools/north-audit.mjs';
import { building } from './fixture.js';

function record(extra={}) {
  return building({style:STYLE.MINHO_GRANITE,archetype:ARCH.DETACHED_HOUSE,flags:BF.HEIGHT_ESTIMATED,
    levels:2,height:7.7,roofShape:ROOF.FLAT,roofHeight:0,baseZ:20,groundZ:20,
    ring:Float32Array.of(12,21,24,21,24,31,12,31),caop:{municipality:'Paredes'},...extra});
}
function tile(buildings,extra={}) {
  return {zone:0,x:0,y:0,level:0,size:512,originX:0,originY:0,buildings,
    terrain:{n:2,heights:Float32Array.of(20,20,20,20)},...extra};
}
function meshes(b,options={},extra={}) {
  return buildBuildings(tile([b],extra),{quality:'high',detail:1,infillPlan:[],...options});
}
function words(ms) {
  return [...new Set(ms.find(m=>m.key==='bld.facade')?.attrs.aFinish.array)];
}

test('municipal scope is independent of tile address and preserves historic and replacement records',()=>{
  for (const municipality of ['Paredes','Paços de Ferreira','Lousada','Felgueiras','Penafiel','Santo Tirso','Guimarães']) {
    assert.ok(words(meshes(record({caop:{municipality}}))).includes(VILLA));
  }
  for(const b of [record({caop:{municipality:'Porto'}}),record({flags:BF.HISTORIC}),
    record({flags:BF.LANDMARK}),record({flags:BF.PART}),record({caop:undefined})])
    assert.deepEqual(meshes(b),meshes(b,{northFabric:false}));
  for (const opts of [{detail:0},{quality:'low'}])
    assert.deepEqual(meshes(record(),opts),meshes(record(),{...opts,northFabric:false}));
});

test('factory tags, retail uses and industrial land select light sheds with a low slope',()=>{
  for(const kind of ['warehouse','industrial','retail','commercial']){
    const b=record({tags:{building:kind}});
    const old=structuredClone(b), ms=meshes(b);
    const code=['retail','commercial'].includes(kind)?SHOWROOM:WORKS;
    assert.ok(words(ms).includes(code+1));
    const roof=ms.find(m=>m.key==='bld.roof.tile');
    const y=roof.positions.filter((_,i)=>i%3===1);
    assert.ok(Math.max(...y)-Math.min(...y)>.6);
    assert.ok(Math.abs(Math.max(...y)-b.groundZ-b.height)<.001);
    assert.deepEqual(b,old);
    assert.deepEqual(ms,meshes(b));
  }
  const plot={landcover:{n:1,cls:Uint8Array.of(LC.INDUSTRIAL)}};
  const b=record({archetype:ARCH.GENERIC,ring:Float32Array.of(0,0,31,0,31,18,0,18)});
  assert.ok(words(meshes(b,{},plot)).includes(WORKS));
  assert.ok(!words(meshes({...b,tags:{building:'house'}},{},plot)).includes(WORKS));
  assert.ok(meshes(record({tags:{building:'warehouse','roof:shape':'flat'}})).some(m=>m.key==='bld.roof.flat'));
});

test('estimated villa hips and apartment bays preserve the source envelope',()=>{
  const house=record(), hip=meshes(house).find(m=>m.key==='bld.roof.tile');
  assert.ok(hip && hip.indices.length>=12);
  for(const levels of [3,4,5,6]){
    const b=record({archetype:ARCH.MODERN_APARTMENT,levels,height:levels*3.1,
      ring:Float32Array.of(0,0,52,0,52,17,0,17)});
    const m=meshes(b).find(m=>m.key==='bld.facade'), old=meshes(b,{northFabric:false}).find(m=>m.key==='bld.facade');
    assert.ok(m.attrs.aFinish.array.includes(FLATS));
    for (const attr of ['aBayW','aGroundFloorH','aFloorH']) assert.deepEqual(m.attrs[attr],old.attrs[attr]);
    assert.deepEqual(m.positions,old.positions);
  }
});

test('gated street walls require a road, sufficient setback and a clear, gently graded verge',()=>{
  const buildings=Array.from({length:18},(_,i)=>record({id:i+1,seed:201+i,
    ring:Float32Array.of(12+i*24,21,24+i*24,21,24+i*24,31,12+i*24,31)}));
  const road=y=>({cls:ROAD.RESIDENTIAL,pts:Float32Array.of(0,y,500,y),width:6,flags:0});
  const sample=(roads,extra={})=>measureNorth(tile(buildings,{roads,...extra}),true);
  assert.equal(sample([]).gates,0);
  assert.equal(sample([road(16)]).gates,0);
  assert.equal(sample([road(11)],{landcover:{n:1,cls:Uint8Array.of(LC.WATER)}}).gates,0);
  const a=sample([road(11)]);
  assert.ok(a.gates>0);
  assert.deepEqual(a,sample([road(11)]));
});

test('real Vale do Sousa cameras use absolute terrain heights and bounded merged batches',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  const seen=new Set(), totals=[0,0,0,0];
  let poses=0,gates=0;
  for (const {tile,camera,ground} of northTiles()) {
    poses++;
    assert.ok(Math.abs(camera.h-ground-(camera.name.endsWith('street') ? 1.75 : 100))<.002);
    const id=tile.x+'/'+tile.y;
    if (seen.has(id)) continue;
    seen.add(id);
    const before=measureNorth(tile,false), after=measureNorth(tile,true);
    assert.deepEqual(after.owners,before.owners);
    assert.ok(after.triangles<=before.triangles*1.15,camera.name);
    assert.ok(after.meshes.length<=before.meshes.length,camera.name);
    assert.ok(after.meshes.every(m=>m.positions.every(Number.isFinite)));
    after.counts.forEach((v,i)=>totals[i]+=v);
    gates+=after.gates;
  }
  assert.equal(poses,8);
  assert.ok(totals.every(n=>n>0) && gates>0);
});
