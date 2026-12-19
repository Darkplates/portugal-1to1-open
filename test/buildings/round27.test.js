import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onlyWithFiles } from '../bake.mjs';
import { isDeepStrictEqual } from 'node:util';
import { buildBuildings } from '../../client/buildings/build.js';
import { MAX_RELIEF_TRIANGLES, MAX_RELIEF_VERTICES, RELIEF_BACK } from '../../client/buildings/facade-relief.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { ARCH, MAT, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { building, sizes } from './fixture.js';
import { round26Cameras, surfaceScene } from './round26-scene.mjs';
import { alfamaFronts, cameraRay, facadeHit, sceneFacades } from './round27-scene.mjs';
import { measureWeather } from './round27-weather.mjs';

// These recorded geometry pins predate wall clutter (a High/Ultra detail-2 feature with its own
// budget, covered by wall-clutter.test.js), so they build with clutter off.
globalThis.PORTUGAL_WALL_CLUTTER = 0;
// Wall trim (wall-trim.js, covered by wall-trim.test.js) is likewise a later High/Ultra detail-2 pass.
globalThis.PORTUGAL_WALL_TRIM = 0;

const empty = {zone:0,x:0,y:0,level:0,size:512,originX:0,originY:0,
  terrain:{n:33,heights:new Float32Array(33**2)},areas:[],roads:[],buildings:[],points:[],blocks:[]};
const baseOpts = {level:0,detail:1,quality:'high',infillPlan:[]};
const streamedOpts = {...baseOpts,detail:2,streamedFacadeRelief:true};
const shell = meshes => meshes.find(mesh=>mesh.key==='bld.facade');
const count = mesh => mesh.positions.length/3;
const backingTriangles = mesh => {
  const parts=[];
  const word=mesh.attrs.aAppearance.array;
  for (let i=0; i<mesh.indices.length; i+=3) {
    const vertex=mesh.indices[i];
    if (!(word[vertex*4]&RELIEF_BACK)) continue;
    parts.push(Array.from(mesh.indices.subarray(i,i+3),j=>mesh.positions.subarray(j*3,j*3+3).join()).join('/'));
  }
  return parts.sort();
};

test('only Buildings gets physical aperture plans on every L0 request', async () => {
  let structure, props, terrain;
  const modules={
    buildings:{buildBuildings(_tile,opts){structure=opts;return[];}},
    ground:{buildTerrain(_tile,opts){terrain=opts;return[];}},
    props:{buildProps(_tile,opts){props=opts;return{};}},
  };
  for (const [level,quality,distance,expected] of [
    [0,'high',0,2],[0,'medium',511.99,2],[0,'ultra',30,2],[0,'low',0,1],
    [0,'high',512,2],[0,'high',520,2],[0,'high',-1,2],[0,'high',NaN,2],
    [0,'high',Infinity,2],[0,'high','7',2],[0,'high',undefined,2],[1,'high',0,0],[2,'low',0,0],
  ]) {
    const tile={...empty,level,size:512*2**level};
    await buildTilePayload({zone:0,x:0,y:0,level,quality,distance,key:`0/${level}/0/0`,pluginIds:[]},tile,modules);
    assert.equal(structure.detail,expected);
    assert.equal(structure.streamedFacadeRelief,expected===2 ? true : undefined);
    assert.equal(structure.nearWindowReveals,level===0 ? true : undefined);
    assert.equal(structure.detailCenter,undefined);
    assert.equal(props.detail,level===0 ? 1 : 0);
    assert.equal(terrain.detail,props.detail);
    assert.equal(props.nearWindowReveals,undefined);
    assert.equal(terrain.nearWindowReveals,undefined);
    assert.deepEqual(props.infillPlan,structure.infillPlan);
  }
});

test('streamed recess selection is stable under shuffled footprints and reserves one cell allowance', () => {
  const source=[];
  const roads=[];
  for (let y=10; y<500; y+=70) {
    roads.push({cls:ROAD.PEDESTRIAN,width:3,pts:[0,y,512,y]});
    for (let x=10; x<500; x+=26) {
      source.push(building({id:source.length+1,archetype:ARCH.TERRACED_HOUSE,
        groundZ:0,baseZ:0,roofShape:ROOF.FLAT,roofHeight:0,flags:0,
        ring:Float32Array.of(x,y+3,x+12,y+3,x+12,y+13,x,y+13)}));
    }
  }
  const tile={...empty,buildings:source,roads};
  const far=buildBuildings(tile,baseOpts);
  const near=buildBuildings(tile,streamedOpts);
  const same=buildBuildings({...tile,buildings:[...source].reverse()},streamedOpts);
  const selected=backingTriangles(shell(near));
  assert.ok(selected.length>40);
  assert.deepEqual(backingTriangles(shell(same)),selected);
  assert.ok(sizes(near).triangles-sizes(far).triangles<=MAX_RELIEF_TRIANGLES);
  assert.ok(count(shell(near))-count(shell(far))<=MAX_RELIEF_VERTICES);
  for (const v of shell(near).indices) assert.ok(v<count(shell(near)));
  const medium={...streamedOpts,quality:'medium'};
  const compact=buildBuildings(tile,medium), before=buildBuildings(tile,{...medium,detail:1});
  assert.ok(sizes(compact).triangles-sizes(before).triangles<=MAX_RELIEF_TRIANGLES/2);
  assert.ok(count(shell(compact))-count(shell(before))<=MAX_RELIEF_VERTICES/2);
});

const streets = ['lisboa-rua-augusta','porto-santa-catarina','lisboa-alfama-sao-miguel'];
const noTiles = !existsSync('data/tiles-v10/manifest.json');
test('promoted streets retain their earlier material batches and emit in-budget physical backings',{skip:noTiles}, () => {
  for (const name of streets) {
    const {tiles,owner}=surfaceScene(round26Cameras.find(camera=>camera.name===name));
    const options={...baseOpts,neighbours:tiles.filter(tile=>tile!==owner)};
    const old=buildBuildings(owner,options);
    const next=buildBuildings(owner,{...options,...streamedOpts});
    assert.deepEqual(old.map(mesh=>mesh.key),next.map(mesh=>mesh.key),name);
    assert.ok(isDeepStrictEqual(old.filter(m=>m.key!=='bld.facade'),next.filter(m=>m.key!=='bld.facade')),name);
    assert.ok(sizes(next).triangles-sizes(old).triangles<=MAX_RELIEF_TRIANGLES,name);
    assert.ok(count(shell(next))-count(shell(old))<=MAX_RELIEF_VERTICES,name);
    assert.ok(backingTriangles(shell(next)).length>0,name);
  }
});

test('the Alfama street keeps its ochre and pink lime colours and the district sample is majority plaster',{skip:noTiles}, () => {
  const scene=surfaceScene(round26Cameras.find(camera=>camera.name===streets[2]));
  const mesh=sceneFacades(scene,buildBuildings);
  const ochre=facadeHit(scene,mesh,cameraRay(scene.pose,.32,.68));
  const pink=facadeHit(scene,mesh,cameraRay(scene.pose,.77,.67));
  assert.deepEqual([ochre.id,ochre.finish,ochre.rgb],[1297779339,'plaster',[227,195,138]]);
  assert.deepEqual([pink.id,pink.finish,pink.rgb],[1297779349,'plaster',[225,180,161]]);
  const data=JSON.parse(readFileSync(new URL('./r27/alfama.json',import.meta.url)));
  const current=alfamaFronts(scene,mesh);
  assert.deepEqual(current,data.versions.R27.owners);
  const local=Object.values(current);
  assert.ok(local.filter(own=>own.finish==='plaster').length>local.length/2);
  assert.ok(local.some(own=>own.finish==='azulejo'));
  const stone=building({style:STYLE.LISBOA_ALFAMA_MOURARIA,material:MAT.LIMESTONE,
    tags:{'building:material':'limestone'},facadeColor:0xe9ddd1});
  const masonry=shell(buildBuildings({...empty,buildings:[stone]},baseOpts));
  assert.ok(masonry.attrs.aFinish.array.every(word=>(word&15)===MAT.LIMESTONE));
});

onlyWithFiles(new URL('./r27/lisboa-alfama-sao-miguel-weather-panels.png',import.meta.url))('sunny 11:00 weathered plaster readbacks increase measured contrast on all four fixed regions', () => {
  const result=measureWeather();
  const saved=JSON.parse(readFileSync(new URL('./r27/weather.json',import.meta.url)));
  assert.deepEqual(result,saved);
  for (const {name,R26,R27} of result.views) assert.ok(R27.sigma>R26.sigma*1.35,name);
  assert.ok(result.views.at(-1).R27.sigma<result.views[0].R27.sigma);
});
