import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ARCH, BF, STYLE } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { PERIOD_FRONT } from '../../client/buildings/period-fronts.js';
import { frontTiles, survey } from '../../client/buildings/tools/front-audit.mjs';
import { building } from './fixture.js';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;
// A shop mapped as retail in an old quarter is rebuilt as a block of that quarter on High and Ultra;
// the selection pinned here is the mapped one.
globalThis.PORTUGAL_QUARTER_OFFICES = 0;

function build(record={},opts={},count=1) {
  const buildings = Array.from({length:count},(_,i)=>{
    const x = 20*(i%20), y = 16*Math.floor(i/20);
    return building({id:i+1,style:STYLE.LISBOA_ALFAMA_MOURARIA,
      ring:Float32Array.of(x,y,x+12,y,x+12,y+10,x,y+10),...record});
  });
  return buildBuildings({zone:0,x:0,y:0,level:0,size:512,originX:0,originY:0,buildings},
    {quality:'high',detail:1,infillPlan:[],...opts});
}

test('period fronts retain the original wall, street flags and light grid',()=>{
  const record = {flags:BF.HISTORIC|BF.HAS_SHOPS};
  const before = build(record,{periodFronts:false});
  const result = build(record);
  const a = result.find(m=>m.key==='bld.facade').attrs.aAppearance.array;
  for(let i=1;i<a.length;i+=4) {
    assert.ok(a[i]&PERIOD_FRONT);
    a[i] &= ~PERIOD_FRONT;
  }
  assert.deepEqual(result,before);
});

test('historic selection excludes modern dates, parts, replacements and other LODs',()=>{
  for (const record of [{levels:1},{levels:6},{flags:BF.PART},{landmark:'replacement'},
    {tags:{start_date:'1960'}},{archetype:ARCH.MODERN_APARTMENT},
    {archetype:ARCH.RETAIL_BOX},{style:STYLE.AZORES}])
    assert.deepEqual(build(record),build(record,{periodFronts:false}));
  for (const opts of [{detail:0},{detail:2},{quality:'low'}])
    assert.deepEqual(build({},opts),build({},{...opts,periodFronts:false}));
});

test('solid dormers and eaves use the existing tile roof without duplicate caps',()=>{
  const spans = [];
  const before = build({},{periodFronts:false},160);
  const after = build({},{onGeometry(b,key,start,end) {
    if (key==='bld.roof.tile') spans.push({b,start,end});
  }},160);
  assert.deepEqual(after,build({},{},160));
  assert.deepEqual(after.map(m=>m.key),before.map(m=>m.key));
  const m = after.find(m=>m.key==='bld.roof.tile');
  const original = before.find(m=>m.key==='bld.roof.tile').indices.length;
  const added = spans.filter(s=>s.start>=original);
  assert.ok(added.some(s=>s.end-s.start===30));
  assert.ok(added.some(s=>s.end-s.start===78));
  for (const {start,end} of added) {
    const faces = new Set();
    for(let i=start;i<end;i+=3) {
      const corners = Array.from(m.indices.slice(i,i+3),v=>Array.from(m.positions.slice(3*v,3*v+3)).join(','));
      assert.equal(new Set(corners).size,3);
      const key = corners.sort().join('/');
      assert.ok(!faces.has(key));
      faces.add(key);
    }
  }
});

test('period camera tiles remain within detail and draw ceilings',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  for (const {camera,tile} of frontTiles()) {
    const before = survey(tile), after = survey(tile,true);
    assert.ok(after.selected>0,camera.name);
    assert.equal(before.draws,after.draws,camera.name);
    assert.ok(after.triangles<=before.triangles*1.055,camera.name);
  }
});
