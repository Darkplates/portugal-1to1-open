import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ARCH, BF, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { houseTiles, measure } from '../../client/buildings/tools/house-audit.mjs';
import { PORCH } from '../../client/buildings/house-details.js';
import { building } from './fixture.js';

function build(overrides = {}, options = {}, road = true) {
  const b = building({ style:STYLE.OESTE_RIBATEJO, archetype:ARCH.DETACHED_HOUSE,
    flags:0,levels:2,height:8.6,baseZ:0,groundZ:0,roofShape:ROOF.HIPPED,
    roofHeight:2.2,seed:1537,...overrides });
  const tile = { zone:0,level:0,x:0,y:0,originX:0,originY:0,size:512,buildings:[b],
    roads:road ? [{cls:ROAD.RESIDENTIAL,flags:0,width:6,pts:Float32Array.of(-12,-8,32,-8)}] : [] };
  return buildBuildings(tile,{quality:'high',detail:1,infillPlan:[],...options});
}
const roof = parts => parts.find(m=>m.key === 'bld.roof.tile');
const words = parts => [...parts.find(m=>m.key === 'bld.facade').attrs.aFinish.array];
function points(parts) {
  const m = roof(parts), vertices = [];
  m.attrs.aRoofDetail.array.forEach((v,i)=>{
    if (v >= 128) {
      assert.deepEqual([...m.uvs.slice(2*i,2*i+2)],[8200,-5]);
      vertices.push([...m.positions.slice(i*3,i*3+3)]);
    }
  });
  return vertices;
}

test('house fittings reuse the roof batch and the single original bay grid',()=>{
  const result = build(), before = build({},{houses:false});
  assert.deepEqual(result,build());
  assert.deepEqual(result.map(m=>m.key),before.map(m=>m.key));
  assert.deepEqual(words(result).map(x=>x&15),words(before));
  assert.deepEqual(words(result).filter((_,i)=>!(i%4)).map(x=>x>>4),[15,13,13,13]);
  assert.ok(words(build({}, {}, false)).every(v=>v>>4 === 13));
  for (const attr of ['aGroundFloorH','aFloorH','aBayW'])
    assert.deepEqual(result[0].attrs[attr],before[0].attrs[attr]);
  const appearance = result[0].attrs.aAppearance.array;
  assert.ok(appearance[1] & PORCH);
  assert.deepEqual(appearance.map((v,i)=>i%4 === 1 ? v & ~PORCH : v),before[0].attrs.aAppearance.array);
  const p = points(result);
  assert.ok(p.every(v=>v.every(Number.isFinite)));
  assert.ok(p.some(([,y,z])=>Math.abs(z-.52)<.001 && Math.abs(y-6.4)<.001));
  assert.ok(p.some(([,y,z])=>Math.abs(z-1.2)<.001 && y>2));
  assert.ok(p.some(([,y,z])=>y>7.5 && z<0));
  assert.ok(points(build({levels:1,height:5.4})).every(([,,z])=>z<.6));
});

test('historic, landmark, shop, far, Low and already detailed paths remain untouched',()=>{
  for (const b of [{flags:BF.HISTORIC},{flags:BF.HAS_SHOPS},{flags:BF.PART},
    {landmark:'test'},{levels:4},{style:STYLE.AZORES},{archetype:ARCH.INDUSTRIAL_SHED}])
    assert.deepEqual(build(b),build(b,{houses:false}));
  for (const opts of [{detail:0},{detail:2},{quality:'low'},{detailCenter:[808.01,5]}])
    assert.deepEqual(build({},opts),build({},{...opts,houses:false}));
  assert.ok(points(build({},{detailCenter:[808,5]})).length);
  const explicit = {roofColor:0x684d40};
  const old = roof(build(explicit,{houses:false}));
  assert.deepEqual(roof(build(explicit)).colors.slice(0,old.colors.length),old.colors);
});

test('granite stairs rise from grade and annexes turn onto the side wall',()=>{
  const rural = {style:STYLE.BEIRA_GRANITE,archetype:ARCH.RURAL_HOUSE,seed:2046};
  const stair = points(build(rural)).filter(([,y,z])=>z>1 && y<4.2);
  assert.ok(Math.min(...stair.map(([,y])=>y))<0);
  assert.ok(new Set(stair.map(([,y])=>y)).size>=10);
  const lean = points(build({...rural,levels:1,height:5.7,seed:2045}));
  assert.ok(lean.some(([x,y])=>x>18 && y<0));
  assert.ok(lean.some(([x,y])=>x>18 && Math.abs(y-2.36)<.001));
});

test('eight High residential tiles retain draw counts and triangle bounds', {
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  for (const {camera,tile} of houseTiles()) {
    const before = measure(tile,false), after = measure(tile,true);
    assert.equal(after.groups,before.groups,camera.name);
    assert.ok(after.triangles<=before.triangles*1.15,camera.name);
    assert.ok(after.marked>0 && after.equipped>0,camera.name);
  }
});
