import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from '../bake.mjs';
import { samplePath } from '../../client/life/graph.js';
import { createPath } from '../../client/life/transit.js';
import { MountedRailCorridors } from '../../client/life/rail-corridors.js';
import { inspectRailViews, readRailViews } from './rail-corridor-client.mjs';
import { candidates, handoff, retainedGrade, r21Corridors as railCorridors, surveyCorridors, withRailBundle } from './rail-corridor-survey.mjs';

const skip=!existsSync('data/tiles-v10/places.json');

test('all six selected rail profiles have a dated absolute-altitude camera',()=>{
  const views=readRailViews();
  assert.equal(views.length,6);
  assert.equal(handoff.length,10);
  assert.equal(candidates.length,7);
  assert.deepEqual(views.map(p=>p.rail.id),railCorridors.map(p=>p.id));
  assert.deepEqual(views.filter(r=>r.rail.heldBySharedDeck).map(p=>p.rail.id),[493318801]);
  assert.ok(views.every(v=>Number.isFinite(v.h)&&v.eye===undefined&&v.date&&Number.isFinite(v.time)));
  assert.deepEqual(handoff.filter(p=>!railCorridors.some(r=>r.id===p.id)).map(p=>p.id),
    [88507534,88507576,retainedGrade,98935720]);
});

test('the body and pitch meet the original pose continuously at the two feather limits',()=>{
  const path=createPath(Float64Array.of(0,0,9,12,0,9,25,0,10,53,0,15,68,0,20,90,0,20));
  const direction={path,dir:0}, mounted=new MountedRailCorridors();
  mounted.active.set('fixture/0',[{id:7,ties:[[30,30,0],[45,45,0]],heads:[[30,9.3],[45,11.3]]}]);
  for(const [boundary,side] of [[12,1],[63,-1]]){
    const outside=samplePath(path,boundary-.001*side,{},8), inside=samplePath(path,boundary+.001*side,{},8);
    const base={...inside};
    mounted.fit('fixture',direction,boundary-.001*side,6,outside);
    mounted.fit('fixture',direction,boundary+.001*side,6,inside);
    assert.equal(outside.railCorridor,undefined);
    assert.equal(inside.railCorridor,7);
    assert.ok(Math.abs(inside.h-base.h)<1e-5);
    assert.ok(Math.abs(inside.grade-base.grade)<1e-5);
    assert.ok(Math.abs(inside.railE-base.e)<1e-5);
  }
});

test('seven historical candidate profiles match the pre-Round-24 staged steel and preserve the section joins', {skip}, async t=>{
  await withRailBundle(candidates,base=>surveyCorridors(base,candidates,row=>{
    assert.equal(row.missing,0,String(row.id));
    assert.equal(row.misses,0,String(row.id));
    assert.ok(row.heads>100&&row.largest<.03&&row.maxClearance>4,String(row.id));
    assert.ok(row.paths.every(p=>p.maxOffset<.05&&!p.hidden&&!p.backwards),String(row.id));
    assert.ok(row.joints.length===4&&row.joints.every(p=>p.step<.02),String(row.id));
    t.diagnostic(row.id+' '+row.heads+' steel heads; maximum error '+row.largest.toFixed(5)+' m');
  }));
});

test('pre-Round-24 stock Ground keeps the six crossings on their existing profiles', {skip}, async()=>{
  await inspectRailViews(readRailViews(),{stock:true});
});

test('the historical mesh stage fits five corridors and reproduces the separate road deck', {skip}, async t=>{
  await inspectRailViews(readRailViews(),{running:true,report(row){
    if(row.sharedDeck){
      assert.equal(row.sharedDeck.way,99511376);
      assert.ok(row.targets.every(p=>!p.active));
      t.diagnostic(row.name+' overlapping asphalt sits '+row.sharedDeck.verticalDifference+' m above the staged steel');
      return;
    }
    assert.deepEqual(row.running.wheels,[88,88],row.name);
    assert.ok(row.running.max.every(m=>m<.30),row.name+' wheel elevation '+JSON.stringify(row));
    assert.ok(row.running.minMargin.every(m=>m>0),row.name+' wheel lateral reach '+JSON.stringify(row));
    t.diagnostic(row.name+' '+row.running.wheels.join('/')+' wheel contacts; '+row.running.max.join('/')+' m vertical deviation');
  }});
});
