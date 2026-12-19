import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ARCH, BF, ROAD, ROOF, STYLE, PT } from '../../shared/enums.js';
import { POSTWAR, RENDER, RECENT } from '../../client/buildings/suburban-belts.js';
import { beltTiles, measureBelt } from '../../client/buildings/tools/belt-audit.mjs';
import { building } from './fixture.js';

function sample(extra={},options={},enabled=true) {
  const b=building({archetype:ARCH.MODERN_APARTMENT,flags:BF.HAS_SHOPS,
    style:STYLE.LISBOA_MODERN,caop:{municipalityCode:'1115'},tags:{start_date:'1985'},
    levels:8,height:25,roofShape:ROOF.FLAT,roofHeight:0,baseZ:20,groundZ:20,...extra});
  const tile={zone:0,x:0,y:0,level:0,size:512,originX:0,originY:0,buildings:[b],
    terrain:{n:2,heights:Float32Array.of(20,20,20,20)},
    roads:[{cls:ROAD.SECONDARY,pts:Float32Array.of(-10,-9,30,-9),width:7,flags:0}],...options};
  return measureBelt(tile,enabled);
}
const has=(record,code)=>record.counts[code-RENDER]>0;

test('belt blocks follow CAOP, dated apartment tags, size and replacement masks',()=>{
  for (const municipalityCode of ['1111','1115','1116','1107','1503','1510','1504','1306',
    '1315','1304','1317','1308','0303','0308']) {
    assert.ok(has(sample({caop:{municipalityCode}}),RENDER+1),municipalityCode);
  }
  assert.ok(has(sample({tags:{start_date:'2000'}}),RECENT+1));
  assert.ok(has(sample({tags:{start_date:'1968'}}),POSTWAR+1));
  for (const extra of [{levels:5},{levels:13},{height:14},{flags:BF.LANDMARK},{flags:BF.HISTORIC},
    {flags:BF.PART},{tags:{building:'office',start_date:'2008'}},{tags:{start_date:'1912'}},
    {caop:{municipality:'Porto'}},{caop:{municipalityCode:'1317',freguesia:'Canidelo'}}]) {
    assert.deepEqual(sample(extra),sample(extra,{},false));
  }
  const inferred={tags:{building:'apartments'}};
  assert.deepEqual(sample(inferred),sample(inferred));
});

test('street awnings use the detail batch and leave nearby shop POIs clear',()=>{
  const front=sample(), poi=sample({}, {points:[{x:4,y:0,kind:PT.POI_SHOP},{x:12,y:0,kind:PT.POI_FOOD}]});
  assert.ok(has(front,RENDER+1));
  assert.equal(front.meshes.length,poi.meshes.length);
  assert.equal(front.triangles-poi.triangles,10);
  assert.ok(has(sample({}, {roads:[]}),RENDER));
});

test('real belt cameras use absolute terrain heights and bounded merged batches',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  const seen=new Set(), totals=[0,0,0,0,0,0], poses=new Set();
  for (const {tile,camera,ground} of beltTiles()) {
    poses.add(camera.name);
    assert.ok(Math.abs(camera.h-ground-(camera.name.endsWith('street') ? 1.75 : 100))<.002,camera.name);
    const id=tile.x+'/'+tile.y;
    if (seen.has(id)) continue;
    seen.add(id);
    const before=measureBelt(tile,false), after=measureBelt(tile,true);
    assert.deepEqual(after.owners,before.owners);
    assert.ok(after.triangles<=before.triangles*1.15,camera.name);
    assert.ok(after.meshes.length<=before.meshes.length,camera.name);
    assert.ok(after.meshes.every(m=>m.positions.every(Number.isFinite)));
    after.counts.forEach((v,i)=>totals[i]+=v);
  }
  assert.equal(poses.size,28);
  assert.ok(totals.slice(0,4).every(n=>n>0));
});
