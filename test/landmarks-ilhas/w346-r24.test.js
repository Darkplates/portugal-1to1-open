import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync,readFileSync } from 'node:fs';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { fortFootings,rampartSurveys } from '../../client/landmarks/ilhas/rampart-surveys.js';
import { createWorld,tileReader } from '../../tools/qa/pose/world.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { approachEvidence } from './w346-r23-approaches.mjs';
import { collect,presets } from './w346-r23-counts.mjs';
import { audit,edgeStations,inspect } from './w346-r24-audit.mjs';
import { footholds,repaired } from './w346-r24-footings.mjs';
import { fortSurveys,surveys } from './w346-r24-ramparts.mjs';

const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url),'utf8'));
const skip=!existsSync('data/tiles-v10') && 'No local v10 terrain';
const world=()=>createWorld(tileReader('data/tiles-v10'));

test('Geometry audit detects suspended and buried bases, high vertices and stretched degenerate faces',()=>{
  const wall=[
    [[0,0,0],[12,0,0],[12,5,0]],
    [[0,0,0],[12,5,0],[0,5,0]],
  ];
  const sample=x=>x<4 ? -2.3 : x<8 ? -5.3 : 3.2;
  const {reports}=inspect([
    {name:'wall',triangles:wall},
    {name:'high vertex',triangles:[[[0,24,0],[1,24,0],[1,25,0]]]},
    {name:'stretch',triangles:[[[0,0,0],[110,0,0],[200,0,0]]]},
    {name:'narrow fascia',triangles:[[[0,0,0],[110,0,0],[110,.012,0]]]},
  ],sample,10,[0,0],10);
  assert.ok(reports.aBelow.worst>=3.2 && reports.aUnsupported.worst>=5.3);
  assert.ok(reports.c.worst>=5.3 && reports.c.span>2);
  assert.equal(reports.b.worst,15);
  assert.equal(reports.d.worst,200);
  assert.equal(reports.dSlender.altitude,.012);
  // A diagonal can cross terrain between otherwise safe wall end samples.
  assert.ok(edgeStations([.5,0,.5],[3.5,0,3.5]).includes(.5));
  const short=inspect([{name:'short gap',triangles:[[[0,0,0],[.9,0,0],[0,5,0]]]}],
    x=>x>.3 && x<.6 ? -5 : 0,10);
  assert.ok(short.reports.c);
  const supported=inspect([{name:'seated',triangles:wall}],()=>0,10);
  assert.deepEqual(supported.reports,{});
});

test('The generated wall sections reproduce from the same terrain without moving OSM axes',{skip},()=>{
  const terrain=world();
  assert.deepEqual(surveys(terrain),rampartSurveys);
  assert.deepEqual(fortSurveys(terrain),fortFootings);
});

test('Repaired wall bases have no unsupported spans across profiles and LODs',{skip},t=>{
  const terrain=world();
  for(const id of repaired) for(const quality of ['low','high']) for(const tier of [0,1,2]) {
    const {min,max,count,missing}=footholds(terrain,id,quality,tier);
    assert.ok(count>0 && missing===0,id+' missing a footprint edge');
    assert.ok(max<0,id+' contact gap '+max);
    assert.ok(min>=-2,id+' unexpectedly deep foundation '+min);
    if(quality==='high' && !tier) t.diagnostic(id+' depth '+min.toFixed(3)+'…'+max.toFixed(3)+' m');
  }
});

test('Repaired geometry stays within the former triangle and draw budgets',()=>{
  const baseline=read('./w346-r24-budgets.json');
  const first=collect(repaired);
  assert.deepEqual(collect(repaired),first);
  for(const [id,byQuality] of Object.entries(baseline)) for(const preset of presets)
    for(const [tier,[previousTriangles,previousDraws,triangles,draws]] of byQuality[preset].entries()) {
      assert.deepEqual([first[id][preset][tier].triangles,first[id][preset][tier].draws],[triangles,draws],id);
      assert.ok(triangles<=previousTriangles && draws<=previousDraws,id);
    }
});

test('All repaired landmarks have a close approach facing the repaired structure',{skip},()=>{
  const cameras=validateCameras(read('../../tools/qa/cameras/polish-w346-r24.json'),{complete:true});
  assert.deepEqual(cameras.map(c=>c.name),repaired);
  for(const p of cameras) {
    const evidence=approachEvidence(p,undefined,true);
    assert.ok(evidence.wall && evidence.clean && evidence.targetClear,p.name);
    assert.ok(evidence.distance>=15 && evidence.distance<=40 && Math.abs(evidence.height-1.65)<.002,p.name);
  }
});

test('The complete landmark audit visits every model and reports only finite positions',{skip},async t=>{
  const result=await audit({rendered:true});
  assert.deepEqual(Object.keys(result).sort(),LANDMARKS.map(e=>e.id).sort());
  const terrainOrRouteEnvelope=new Set([
    'teleferico-funchal-monte','cabo-girao','ponta-de-sao-lourenco','monte-palace','eira-do-serrado',
    'algar-do-carvao','poco-da-ribeira-do-ferreiro','caldeirao-do-corvo','forte-de-sao-bras-santa-maria',
    'paul-da-serra-3500162059','paul-da-serra-3500167816',
  ]);
  let levels=0;
  for(const [id,{tiers}] of Object.entries(result)) for(const {triangles,reports} of tiers) {
    assert.ok(triangles>0,id);
    assert.equal(reports.nonFinite,undefined,id);
    assert.equal(reports.d,undefined,id+' stretched degenerate face');
    assert.ok(!reports.b || terrainOrRouteEnvelope.has(id),id+' overshoots declared height');
    assert.ok(!reports.bLocal || id==='cabo-girao',id+' overshoots its local grade');
    levels++;
  }
  t.diagnostic(Object.keys(result).length+' registered models / '+levels+' geometry levels');
});

