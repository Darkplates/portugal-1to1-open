import {emptyTile} from '../../shared/tilecodec.js';
import {AREA,LC} from '../../shared/enums.js';
import {planActivities} from '../../client/life/context-sites.js';
import {planOutdoorLife} from '../../client/life/outdoor-placement.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {nearRestrictedBeach,restrictedBeach} from '../../client/life/beach-access.js';
import {drySeat} from '../../client/life/mender-offset.js';
import {WalkerClearance} from '../../client/life/walker-clearance.js';
import {terraceSeats} from '../../client/life/terrace-seats.js';

test('coastal activity respects named, tagged, point-only and v10 restricted beaches',()=>{
  for(const area of [{id:222679381},{id:-6172498},{name:'Praia Naturista'},{tags:{nudism:'yes'}},
    {access:'private'},{tags:{foot:'no'}},{tags:{swimming:'no'}}])assert.ok(restrictedBeach(area));
  assert.ok(!restrictedBeach({name:'Praia da Nazare',tags:{access:'yes',nudism:'no'}}));
  assert.ok(nearRestrictedBeach({zone:0,originX:-55296,originY:94208},254,270));
  assert.ok(!nearRestrictedBeach({zone:0,originX:-55296,originY:94208},0,0));
  // Exercise the real planners, including swimmers and surf lanes.
  const t=emptyTile(0,0,0,0);
  t.coastlines=[Float64Array.of(-5,100,520,100)];
  t.landcover.cls.fill(LC.SAND);
  t.landcover.cls.fill(LC.SEA,0,128*25);
  const a={id:20,cls:AREA.BEACH,name:'Bay',rings:[Float32Array.of(100,100,200,100,200,164,100,164)]};
  t.areas.push(a);
  const plan=()=>planOutdoorLife(t,0,(x,y)=>y<100?0:2).beach;
  assert.ok(plan()?.length);
  a.tags={access:'no'};
  assert.equal(plan(),undefined);
  a.id=27265003;
  const surf=()=>planActivities({...t,x:-218,y:-147},()=>0,{level:()=>0},()=>true);
  assert.equal(surf(),undefined);
  a.tags={nudism:'yes'};
  assert.equal(surf(),undefined);
  a.tags={};
  assert.equal(surf()[0].kind,'surf');
});

test('unprotected net menders need a dry buffer on every side of their seats',()=>{
  assert.equal(drySeat(undefined,0,0),false);
  for(const angle of [0,.28,.8,1.77,3.54,5.92]){
    const edge={level:(x,y)=>x*Math.cos(angle)+y*Math.sin(angle)>.99?0:undefined};
    assert.equal(drySeat(edge,0,0),false);
    assert.equal(drySeat(edge,-Math.cos(angle),-Math.sin(angle)),true);
  }
});

test('unfitted terrain uses individual seat bases and rejects incomplete terrace pairs',()=>{
  const mounts=[12,11.91,12.15].map((h,i)=>({anchor:{x:i,y:0,h,yaw:0},seat:i>0}));
  const seats=()=>terraceSeats({placements:[{kind:'terrace',mounts}]},'high');
  assert.deepEqual(seats()[0].people.map(p=>p.z),[11.91,12.15]);
  mounts.pop();
  assert.deepEqual(seats(),[]);
});

test('final pose clearance covers rotated solids, archways, zones and retirement',()=>{
  const c=new WalkerClearance();
  const tile={zone:0,level:0,originX:0,originY:0,colliders:[
    {ring:[2,2,4,2,4,4,2,4],baseZ:4,topZ:9}]};
  const matrices=[0,0,-1,0,0,.2,0,0,.4,0,0,0,8,.75,-8,1];
  c.add('owner',tile,{batches:[{model:'box',matrices}]});
  assert.equal(c.blocked(0,8,7.44,0),true);
  assert.equal(c.blocked(0,7.44,8,0),false);
  assert.equal(c.blocked(1,8,7.44,0),false);
  assert.equal(c.blocked(0,3,3,0),false);
  assert.equal(c.blocked(0,3,3,4),true);
  c.remove('owner');
  assert.equal(c.blocked(0,8,7.44,0),false);
  assert.equal(c.cells.size,0);
});

