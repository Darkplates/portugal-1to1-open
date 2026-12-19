import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from '../bake.mjs';
import { bathingZones, inBathingZone } from '../../client/life/beach-access.js';
import { CoastalLife, coastalOpen, haulPose, haulRope } from '../../client/life/coast-runtime.js';
import { BEACH } from '../../client/life/outdoor-layout.js';
import { OutdoorLife, beachOpen } from '../../client/life/outdoor-runtime.js';
import { surferPose } from '../../client/life/surf-group.js';
import { swellSnapshot } from '../../client/ocean/waves.js';
import { inspectCoast, readCoastalViews } from './coast-client-r19.mjs';

test('Beach life and summer queues use their civil season while the haul works at dawn', () => {
  for (const month of [6,7,8,9]) {
    assert.ok(beachOpen(month,10,{},{}));
    assert.ok(beachOpen(month,18.999,{},{}));
    assert.equal(beachOpen(month,19,{},{}),false);
    assert.equal(beachOpen(month,9.999,{},{}),false);
    assert.ok(coastalOpen('guard',month,10,true));
    assert.ok(coastalOpen('ice',month,15,true));
  }
  for (const month of [5,10]) assert.equal(beachOpen(month,14,{},{}),false);
  assert.equal(coastalOpen('ice',7,11,true),false);
  assert.equal(coastalOpen('ice',7,15,false),false);
  assert.ok(coastalOpen('haul',7,6.75,true));
  assert.equal(coastalOpen('haul',7,8.5,true),false);
});

test('A legacy swimmer payload cannot bypass the positive bathing polygon', () => {
  function draw(zone,x,y,e,n,sampleSurface) {
    const life = new OutdoorLife();
    life.add('legacy',{zone,originX:x*512,originY:y*512,size:512,
      beach:Float32Array.of(e,n,0,0,1,BEACH.SWIM,128,0)});
    const actual=[];
    life.submit({putOutdoor:(_animal,kind,far,p)=>actual.push([kind,p.h])},
      {zone,e:x*512+e,n:y*512+n,h:2},'high',()=>true,1,{sampleSurface});
    return actual;
  }
  const [zone,x,y]=[3,-107,-27], [e,n]=[117.0113,230.0865];
  assert.ok(inBathingZone(bathingZones({zone,x,y}),e,n));
  assert.deepEqual(draw(zone,x,y,e,n,()=>.27),[[BEACH.SWIM,.27]]);
  assert.deepEqual(draw(zone,x,y,e,n,()=>null),[]);
  assert.equal(inBathingZone(bathingZones({zone,x,y}),500,500),false);
  assert.deepEqual(draw(zone,x,y,500,500,()=>.27),[]);
  assert.deepEqual(draw(0,-158,-15,100,100,()=>.27),[]);
});

test('Surf needs a wet atlas sample and usable exposed swell and shows an impostor within 250 metres', () => {
  const site={id:10,x:45,y:52,yaw:.7,seated:true}, tile={zone:0,originX:0,originY:0};
  const mild=swellSnapshot(1.55,0,76,.12,1,1);
  const broken=swellSnapshot(7.7,0,96,.18,1,1,1);
  function sample(range, conditions=mild, h=.05) {
    return surferPose(site,site,tile,{e:45+range,n:52,h:1},()=>true,
      {sampleSurface:()=>h,getSwell:()=>conditions},8);
  }
  assert.equal(sample(149)?.model,'local-surfWait');
  assert.equal(sample(150)?.model,'local-surfWaitFar');
  assert.equal(sample(251),undefined);
  assert.equal(sample(40,broken),undefined);
  assert.equal(sample(40,swellSnapshot(0,0)),undefined);
  assert.equal(sample(40,null),undefined);
  assert.equal(sample(40,mild,null),undefined);
});

test('A mounted lifeguard tower keeps only the seasonal Life flag', () => {
  const runtime=new CoastalLife(), guard={kind:'guard',id:10,x:30,y:31,h:3,yaw:0};
  runtime.add('a',{coastal:[guard]}, {instances:[{model:'rescue-tower',matrices:Float32Array.of(
    1,0,0,0,0,1,0,0,0,0,1,0,34,3,-29,1)}]});
  assert.equal(runtime.tiles.get('a').events[0].role,'flag');
  assert.equal(runtime.tiles.get('a').events[0].original,'rescue-tower');
  runtime.add('a',{coastal:[guard]}, {instances:[]});
  assert.equal(runtime.tiles.get('a').events[0].role,'tower');
});

test('The xávega tow rope spans the moving hook and the sloped forward edge of the net', () => {
  const site={id:133};
  const tractor={x:22,y:30,yaw:Math.PI*.5,dx:-3.6,dy:0,heights:[.8,1.3]};
  const net={x:27.6,y:30,yaw:Math.PI*.5,dx:-3.6,dy:0,heights:[.5,.9],grades:[.1,.19]};
  for (const time of [0,8.77,17,29,44]) {
    const a=haulPose(tractor,site,19000,time), b=haulPose(net,site,19000,time), r=haulRope(a,b);
    assert.ok(Math.abs(r.hitch.h-a.h-.54)<.00001);
    assert.ok(Math.abs(r.hitch.x-a.x-1.72)<.00001);
    assert.ok(r.lead.h>b.h+.21&&r.length>1.8&&r.length<2.4);
  }
});

test('The 16 coastal cameras publish real worker data through the complete Life plugin', {
  skip: !existsSync('data/tiles-v10/places.json'),
}, async t => {
  const views=readCoastalViews();
  assert.ok(views.length>=12&&views.length<=16);
  assert.ok(views.every(v=>Number.isFinite(v.h)&&v.eye===undefined&&v.date&&Number.isFinite(v.time)));
  assert.equal(views.filter(v=>v.coastal.kind==='surf').length,3);
  assert.deepEqual([...new Set(views.map(v=>v.coastal.kind))].sort(),
    ['beach','board','boat','dry-fish','guard','haul','ice','ride','run','surf','swim','walk']);
  await inspectCoast(views,{report:r=>t.diagnostic(`${r.name}: ${r.group.length} target instances, ${r.coastalTriangles} coastal triangles`)});
});
