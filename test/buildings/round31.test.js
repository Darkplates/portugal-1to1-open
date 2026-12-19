import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onlyWithFiles } from '../bake.mjs';
import { World } from '../../client/engine/world.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { facadeReliefDimensions, MAX_RELIEF_TRIANGLES, MAX_RELIEF_VERTICES, RELIEF_BACK, RELIEF_SHADED, reliefTrim } from '../../client/buildings/facade-relief.js';
import { regionalGLSL, southernBarraPigment } from '../../client/buildings/regional-finish.js';
import { ARCH, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { building } from './fixture.js';
import { round26Cameras, savedBuildings } from './round26-scene.mjs';
import { inspectWorker, revealViews } from './round31-worker.mjs';
import { weatherPanels } from './round27-weather.mjs';
import { assertPlasterTarget } from './round30-proof.mjs';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

// These recorded geometry pins predate wall clutter (a High/Ultra detail-2 feature with its own
// budget, covered by wall-clutter.test.js), so they build with clutter off.
globalThis.PORTUGAL_WALL_CLUTTER = 0;
// Wall trim (wall-trim.js, covered by wall-trim.test.js) is likewise a later High/Ultra detail-2 pass.
globalThis.PORTUGAL_WALL_TRIM = 0;
// Quarter offices (quarter-offices.js, covered by quarter-offices.test.js) are a later High/Ultra content pass:
// these recorded pins keep the buildings as the tile maps them.
globalThis.PORTUGAL_QUARTER_OFFICES = 0;

const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)));

test('only nearby level zero world requests carry the projected facade eye', () => {
  const e=422.75,n=238.125;
  let requests;
  const world=new World({origin:new FloatingOrigin(e,n),quality:'high',adapter:{},
    createPool:()=>({sync(next) { requests=next; },pending:0,close() {}})});
  try {
    world.beginSpawn(e,n,0);
    world.update(e,n,12,0);
    assert.deepEqual(requests.get('0/0/0/0').facadeEye,[e,n]);
    assert.ok([...requests.values()].some(request=>request.level>0));
    for (const request of requests.values()) {
      if (request.level===0 && request.distance<512) assert.deepEqual(request.facadeEye,[e,n]);
      else assert.equal(request.facadeEye,undefined,request.key);
    }
    world.update(e+30,n-1,12,100);
    assert.deepEqual(requests.get('0/0/0/0').facadeEye,[e+30,n-1]);
  } finally { world.close(); }
});

test('street apertures in Alfama, Faro and Ponta Delgada use the focused production worker geometry', {
  skip:!existsSync('data/tiles-v10/manifest.json'),
}, async () => {
  const archived=read('./r31/worker.json');
  const control = await savedBuildings(process.env.W340_ROUND31);
  for (const name of revealViews) {
    const camera=round26Cameras.find(p=>p.name===name);
    // Keep the archived R31 geometry comparison independent of the later
    // opt-in rooftop fixture pass. Round 39 tests that live request separately.
    const fresh=await inspectWorker(camera,(tile,opts)=>buildBuildings(tile,{...opts,nearRoofTrim:false,
      residentRoofscape:false}),0,true);
    const far=await inspectWorker(camera,(tile,opts)=>buildBuildings(tile,{...opts,residentRoofscape:false}),512);
    const before=archived.find(entry=>entry.name===name);
    if (control) assert.deepEqual(await inspectWorker(camera,control,0,true),before.R31,name);
    assert.deepEqual(far,before.beyond,name);
    assert.equal(before.R30.detail,2,name);
    assert.equal(before.R30.direct,null,name);
    assert.equal(fresh.detail,2,name);
    assert.equal(fresh.detailCenter?.length,2,name);
    assert.ok(fresh.direct.replayDistance>=3 && fresh.direct.replayDistance<=15,name);
    assert.equal(fresh.draws,far.draws,name);
    assert.ok(fresh.vertices-far.vertices<=MAX_RELIEF_VERTICES,name);
    assert.ok(fresh.triangles-far.triangles<=MAX_RELIEF_TRIANGLES,name);
    assert.equal(far.detail,1,name);
    assert.equal(far.backs,0,name);
  }
});

test('Azores basalt and southern pigments are used for their existing regional trim', () => {
  const finish={arch:ARCH.HISTORIC_TOWNHOUSE,material:MAT.PLASTER,seed:.3,trim:0x928779,appearance:[0,0,0,0]};
  assert.deepEqual(reliefTrim({...finish,style:STYLE.AZORES},0),[.064,.061,.064]);
  for (const style of [STYLE.ALGARVE,STYLE.ALENTEJO_WHITE]) {
    const blue=reliefTrim({...finish,style},0), ochre=reliefTrim({...finish,style,seed:.60},0);
    assert.equal(blue,southernBarraPigment(.3));
    assert.equal(ochre,southernBarraPigment(.60));
    assert.ok(blue[2]>blue[1] && blue[1]>blue[0]);
    assert.ok(ochre[0]>ochre[1] && ochre[1]>ochre[2]);
  }
  assert.match(regionalGLSL.paint,/whiteTownHouse/);
  assert.match(regionalGLSL.paint,/max\(max\(curb,stripe\),max\(quoin,cornice\)\)/);
  assert.match(regionalGLSL.paint,/bldPlatibanda\(crown,buildingU,footprint\)/);
  assert.match(regionalGLSL.openings,/surroundStone = localStone/);
});

test('streamed openings have an inset backing, shaded returns, and a 67 millimetre sill', () => {
  for (const style of [STYLE.ALGARVE,STYLE.AZORES]) {
    const tile={zone:style===STYLE.AZORES?4:0,level:0,x:0,y:0,originX:0,originY:0,size:512,
      buildings:[building({style,archetype:ARCH.HISTORIC_TOWNHOUSE,material:MAT.PLASTER,flags:0,
        groundZ:0,baseZ:0,height:7,levels:2,roofShape:ROOF.FLAT,roofHeight:0,ring:Float32Array.of(0,0,9,0,9,9,0,9)})],
      roads:[],points:[]};
    const mesh=buildBuildings(tile,{detail:2,quality:'high',infillPlan:[],streamedFacadeRelief:true,detailCenter:[4,-7]})
      .find(mesh=>mesh.key==='bld.facade');
    const words=mesh.attrs.aAppearance.array;
    const ids=[...new Set(mesh.indices)];
    const backing=ids.filter(i=>words[i*4]&RELIEF_BACK);
    const solids=ids.filter(i=>words[i*4]===RELIEF_SHADED);
    const {reveal}=facadeReliefDimensions(style,ARCH.HISTORIC_TOWNHOUSE);
    assert.ok(reveal>=.15 && reveal<=.30);
    assert.ok(backing.some(i=>Math.abs(mesh.positions[3*i+2]+reveal)<.00001),style);
    assert.ok(solids.some(i=>Math.abs(mesh.positions[3*i+2]-.067)<.00001),style);
    assert.ok(solids.some(i=>Math.abs(mesh.positions[3*i+2]-.035)<.00001),style);
    assert.ok(solids.some(i=>mesh.normals[3*i+1]<-.99),'head underside');
    assert.ok(solids.some(i=>Math.abs(mesh.normals[3*i])>.99),'vertical jamb');
    const tones=new Set(solids.map(i=>mesh.attrs.aColor.array[i*3]));
    assert.ok(tones.size>=3,'different head, jamb and outer moulding tones');
  }
});

onlyWithFiles(new URL('./r31/lisboa-alfama-sao-miguel-raking-weather-panels.png',import.meta.url))('atlas patina keeps the native raking-light contrast on the approved plaster and modern walls', () => {
  const views=weatherPanels(new URL('./r31/',import.meta.url),'R30','R31','-raking-weather-panels');
  const earlier=read('./r30/materials.json');
  for (const [i,view] of views.entries()) {
    assert.deepEqual(view.R30,earlier.views[i].R30);
    assertPlasterTarget(view,'R31');
    assert.ok(Math.abs(view.R31.mean-view.R30.mean)<6,view.name);
  }
});

test('the shader timing comparison uses identical packets and evaluates the GPU budget', t => {
  const {views,width,height}=read('./r31/gpu-profile.json');
  const previous=read('./r30/gpu-profile.json').views;
  assert.deepEqual([width,height],[2560,1440]);
  const over=[];
  for (const [name,{meshSHA256,R27,R30,R31}] of Object.entries(views)) {
    assert.equal(meshSHA256,previous[name].meshSHA256);
    assert.deepEqual([R27.frames,R30.frames,R31.frames],[120,120,120]);
    assert.deepEqual([R30.draws,R31.draws],[R27.draws,R27.draws]);
    assert.ok(R31.p95<R30.p95,name);
    const added=R31.p95-R27.p95;
    if (added>1) over.push(name);
    t.diagnostic(`${name} adds ${added.toFixed(3)} ms p95 vs R27`);
  }
  if (process.env.W340_REQUIRE_GPU_TARGET==='1') assert.deepEqual(over,[]);
});
