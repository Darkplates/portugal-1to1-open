import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { suburbanSurface, SUBURBAN_BAY_STRIDE, SUBURBAN_STYLE_STRIDE } from '../../client/buildings/suburban-surfaces.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { building, sizes } from './fixture.js';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/buildings-sample-r42.json',import.meta.url)));
const shell = (meshes, detail) => meshes.find(mesh=>mesh.key===(detail ? 'bld.facade' : 'bld.facade.far'));
const codes = (mesh,detail) => detail ? Array.from(mesh.attrs.aStyle.array,n=>n>>5) :
  Array.from(mesh.attrs.aBldLightGrid.array).filter((_,i)=>i%4===1).map(n=>Math.floor(n/SUBURBAN_BAY_STRIDE));

test('by construction era, pastilha dominates the first era and regional palettes stay distinct', () => {
  const combinations = [];
  for (const style of [STYLE.LISBOA_MODERN,STYLE.PORTO_MODERN,STYLE.ALGARVE]) {
    const finish = {arch:ARCH.MODERN_APARTMENT,style,material:MAT.PLASTER};
    const sample = (year,era) => Array.from({length:256},(_,i)=>suburbanSurface({
      id:i+1,levels:6,tags:{building:'apartments',start_date:String(year)},
    },finish,ZONE.MAINLAND,era));
    const early = sample(1972,0), late = sample(1988,1);
    assert.deepEqual(sample(1972,0),early);
    const tiled = early.filter(pattern=>pattern.mode>1);
    assert.ok(tiled.length>=145 && tiled.length<=198);
    assert.equal(new Set(tiled.map(pattern=>pattern.color)).size,4);
    assert.ok(late.every(pattern=>pattern.mode===1));
    assert.equal(new Set(late.map(pattern=>pattern.color)).size,5);
    assert.ok(sample(2005,1).every(pattern=>pattern===undefined));
    combinations.push(late.map(pattern=>pattern.color));
  }
  assert.notDeepEqual(combinations[0],combinations[1]);
  assert.notDeepEqual(combinations[0],combinations[2]);
});

test('both wall streams reserve suburban finishes for unpainted, unprotected apartment stock', () => {
  const plain = building({
    id:781,style:STYLE.LISBOA_MODERN,archetype:ARCH.MODERN_APARTMENT,
    roofShape:ROOF.FLAT,roofHeight:0,levels:7,height:22,flags:0,
    tags:{building:'apartments',start_date:'1969'},
    ring:Float32Array.of(10,10,57,10,57,19,10,19),
  });
  const variants = [
    {facadeColor:0x9f4d38},{material:MAT.BRICK},{material:MAT.GRANITE},{material:MAT.AZULEJO},
    {flags:BF.HISTORIC},{landmark:'test'},{tags:{...plain.tags,'building:colour':'orange'}},
    {tags:{...plain.tags,start_date:'1955'}},{archetype:ARCH.CONTEMPORARY},
  ];
  for (const detail of [0,1,2]) {
    const make = (record,extra={})=>buildBuildings({zone:0,x:0,y:0,level:0,size:512,buildings:[record]},{
      quality:'high',detail,residentRoofscape:true,infillPlan:[],...extra,
    });
    const current = make(plain);
    const baseline = make(plain,{suburbanSurfaces:false});
    assert.deepEqual(make(plain),current);
    assert.deepEqual(sizes(current),sizes(baseline));
    const facade = shell(current,detail);
    const before = shell(baseline,detail);
    const marked = codes(facade,detail).filter(code=>code);
    assert.ok(marked.some(code=>!(code&4)) && marked.some(code=>code&4),`detail ${detail}`);
    if (detail) {
      // The new upper coat shares the legacy paint channel on these walls.
      // The composing shaders retain existing finish/trim/base flags and RGB.
      assert.deepEqual(facade.attrs.aFinish,before.attrs.aFinish);
      assert.deepEqual(facade.attrs.aAppearance,before.attrs.aAppearance);
      assert.deepEqual(facade.attrs.aColor,before.attrs.aColor);
    } else {
      const currentGrid = facade.attrs.aBldLightGrid.array;
      const originalGrid = before.attrs.aBldLightGrid.array;
      // The window grid shares the packed word with the new finish. The lows
      // retain their original bay count, and seed, eave and floors stay exact.
      assert.ok(currentGrid.every((value,i)=>i%4===1 ?
        value%SUBURBAN_BAY_STRIDE===originalGrid[i] : value===originalGrid[i]));
    }
    for (const variant of variants) {
      const record = {...plain,...variant};
      assert.deepEqual(make(record),make(record,{suburbanSurfaces:false}));
    }
    for (let i=0;i<current.length;i++) {
      assert.deepEqual(current[i].positions,baseline[i].positions);
      assert.deepEqual(current[i].indices,baseline[i].indices);
    }
  }
});

onlyWithBake('a level one worker request applies the finish in its normal compact material', async t => {
  const {lon,lat} = cameras[0];
  const [x,y] = tileOf(1,...project(0,lon,lat));
  const path = new URL(`../../data/tiles-v10/0/1/${x}/${y}.bin.gz`,import.meta.url);
  const tile = decodeTile(gunzipSync(readFileSync(path)));
  await buildTilePayload({zone:0,x,y,level:1,key:`0/1/${x}/${y}`,quality:'high',distance:0,pluginIds:[]},tile,{
    ground:{buildTerrain:()=>[]},
    buildings:{buildBuildings(input,opts) {
      assert.equal(opts.detail,0);
      assert.equal(opts.residentRoofscape,true);
      const current = buildBuildings(input,opts);
      const control = buildBuildings(input,{...opts,suburbanSurfaces:false});
      const codesBefore = codes(shell(control,0),0);
      const marked = codes(shell(current,0),0).filter((code,i)=>code!==codesBefore[i]);
      assert.ok(marked.length>0);
      assert.deepEqual(sizes(current),sizes(control));
      t.diagnostic(`Level 1 Amadora ${x}/${y}: ${marked.length} facade vertices, ${JSON.stringify(sizes(current))}`);
      return current;
    }},
  });
});

onlyWithBake('all sampled local tiles stream suburban finishes at the original batch size', async t => {
  assert.equal(cameras.length,10);
  for (const camera of cameras.filter(camera=>camera.name.endsWith('street'))) {
    const [e,n] = project(0,camera.lon,camera.lat);
    const [x,y] = tileOf(0,e,n);
    const path = new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`,import.meta.url);
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const air = cameras.find(p=>p.name===camera.name.replace('-street','-60m'));
    for (const [view,above] of [[camera,1.7],[air,60]]) {
      const [cE,cN] = project(0,view.lon,view.lat);
      const [cx,cy] = tileOf(0,cE,cN);
      const ground = cx===x && cy===y ? tile : decodeTile(gunzipSync(readFileSync(new URL(
        `../../data/tiles-v10/0/0/${cx}/${cy}.bin.gz`,import.meta.url))));
      assert.ok(Math.abs(view.h-terrainSampler(ground)(cE-ground.originX,cN-ground.originY)-above)<.06,view.name);
    }
    const request = {zone:0,x,y,level:0,key:`0/0/${x}/${y}`,quality:'high',distance:0,facadeEye:[e,n],pluginIds:[]};
    for (const detail of [0,2]) {
      let candidate, control, ranges;
      await buildTilePayload(request,tile,{
        ground:{buildTerrain:()=>[]},
        buildings:{buildBuildings(input,opts) {
          assert.equal(opts.detail,2);
          assert.equal(opts.residentRoofscape,true);
          ranges=[];
          candidate=buildBuildings(input,{...opts,detail,onGeometry(record,key,start,end) {
            if (key===(detail ? 'bld.facade' : 'bld.facade.far')) ranges.push([record.id,start,end]);
          }});
          control=buildBuildings(input,{...opts,detail,suburbanSurfaces:false});
          return candidate;
        }},
      });
      assert.deepEqual(sizes(candidate),sizes(control));
      const mesh = shell(candidate,detail);
      const prior = shell(control,detail);
      const changed = detail ? (v)=>mesh.attrs.aStyle.array[v]>=SUBURBAN_STYLE_STRIDE :
        (v)=>mesh.attrs.aBldLightGrid.array[v*4+1]!==prior.attrs.aBldLightGrid.array[v*4+1];
      const ids = new Set(ranges.filter(([,start,end])=>mesh.indices.subarray(start,end).some(changed)).map(row=>row[0]));
      assert.ok(ids.size>0,`${camera.name} detail ${detail}`);
      t.diagnostic(`${camera.name} detail ${detail}: ${ids.size} buildings; ${JSON.stringify(sizes(candidate))}`);
    }
  }
});

test('recorded 720p views preserve roofs and the existing Odivelas ashlar plinth', () => {
  const views = JSON.parse(readFileSync(new URL('./r42/readback.json',import.meta.url)));
  assert.deepEqual(Object.keys(views).sort(),cameras.map(camera=>camera.name).sort());
  for (const [view,record] of Object.entries(views)) {
    assert.ok(record.moreThan20>0,view);
    assert.equal(record.roofChanged,0,view);
    assert.deepEqual(Object.keys(record.changedSurfaces),['32'],view);
  }
  const ashlar = views['odivelas-facades-street'].ashlarPlinth;
  assert.equal(ashlar.samples,952);
  assert.ok(ashlar.maximum<=1);
});

test('recorded 1440p detailed and compact views have identical draws and meet the 0.4 ms budget', () => {
  for (const report of ['gpu','gpu-compact']) {
    const views = JSON.parse(readFileSync(new URL(`./r42/${report}.json`,import.meta.url)));
    assert.equal(Object.keys(views).length,7);
    for (const [view,{baseline,candidate,deltaP95}] of Object.entries(views)) {
      assert.equal(baseline.frames,120,view);
      assert.equal(candidate.frames,120,view);
      assert.equal(candidate.draws,baseline.draws,view);
      assert.ok(deltaP95<=.4,`${view} ${report} increased by ${deltaP95} ms`);
      assert.equal(deltaP95,Number((candidate.p95-baseline.p95).toFixed(4)),view);
    }
  }
});
