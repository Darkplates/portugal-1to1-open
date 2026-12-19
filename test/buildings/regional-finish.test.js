import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ARCH, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { regionalTiles, survey } from '../../client/buildings/tools/regional-audit.mjs';
import { ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { building } from './fixture.js';

function build(record, regionalFinish, quality='high') {
  const b = building({flags:0,levels:2,height:8,material:MAT.PLASTER,archetype:ARCH.DETACHED_HOUSE,...record});
  return buildBuildings({zone:0,x:0,y:0,level:0,size:512,originX:0,originY:0,buildings:[b]},
    {detail:1,infillPlan:[],quality,regionalFinish});
}

test('recessed Algarve paving and Madeira tile courses retain roof geometry',()=>{
  const terrace={style:STYLE.ALGARVE,roofShape:ROOF.FLAT,roofHeight:0};
  const deck=enabled=>build(terrace,enabled).find(m=>m.key==='bld.roof.flat');
  const before=deck(false), after=deck(true);
  assert.deepEqual(after.positions,before.positions);
  assert.deepEqual(after.indices,before.indices);
  assert.notDeepEqual(after.colors,before.colors);
  const hip={style:STYLE.MADEIRA,roofShape:ROOF.HIPPED};
  const roof=enabled=>build(hip,enabled).find(m=>m.key==='bld.roof.tile');
  assert.deepEqual(roof(true).positions,roof(false).positions);
  assert.ok(roof(true).attrs.aRoofDetail.array.some(code=>code & ROOF_SURFACE.marselha));
  assert.deepEqual(build(terrace,true,'low'),build(terrace,false,'low'));
});

test('paired postwar slabs step back within the original projection and leave later blocks alone',()=>{
  const slab=year=>({style:STYLE.LISBOA_MODERN,archetype:ARCH.MODERN_APARTMENT,
    levels:8,height:24,roofShape:ROOF.FLAT,roofHeight:0,tags:{start_date:String(year)}});
  const detail=enabled=>build(slab(1962),enabled).find(m=>m.key==='bld.detail');
  const a=detail(false), b=detail(true);
  assert.deepEqual(a.indices,b.indices);
  assert.notDeepEqual(a.positions,b.positions);
  for(let axis=0;axis<3;axis++) {
    const oldAxis=a.positions.filter((_,i)=>i%3===axis);
    const newAxis=b.positions.filter((_,i)=>i%3===axis);
    if (axis===1) assert.deepEqual(newAxis,oldAxis);
    assert.ok(Math.min(...newAxis)>=Math.min(...oldAxis));
    assert.ok(Math.max(...newAxis)<=Math.max(...oldAxis));
  }
  assert.deepEqual(build(slab(1995),true),build(slab(1995),false));
});

test('eight regional L0 tiles preserve owner tops, shell positions, lighting grids and batch budgets',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  let cells=0;
  for(const {camera,tile} of regionalTiles()){
    const a=survey(tile,false), b=survey(tile,true);
    assert.deepEqual(a.heights,b.heights,camera.name);
    assert.equal(a.triangles,b.triangles,camera.name);
    assert.deepEqual(a.meshes.map(m=>m.key),b.meshes.map(m=>m.key));
    for(const [i,m] of b.meshes.entries()){
      assert.ok(m.positions.every(Number.isFinite));
      assert.deepEqual(m.indices,a.meshes[i].indices);
      if(m.key==='bld.facade'||m.key==='bld.glass') assert.deepEqual(m,a.meshes[i],camera.name);
    }
    cells++;
  }
  assert.equal(cells,8);
});
