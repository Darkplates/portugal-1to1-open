import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onlyWithFiles } from '../bake.mjs';
import { PT } from '../../shared/enums.js';
import { PROFILES } from '../../client/buildings/appearance.js';
import { shopDisplay, shopFrontPoints, SHOP_DISPLAY_MASK } from '../../client/buildings/shopfronts.js';
import { paintReadback, shopReadback } from './round33-proof.mjs';
import { inspectShopCells } from './round32-proof.mjs';
import { savedBuildings } from './round26-scene.mjs';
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

test('display kind comes from the tags or baked point of the same host', () => {
  assert.ok(PROFILES.length<=SHOP_DISPLAY_MASK+1);
  assert.equal(shopDisplay({kind:PT.POI_SHOP,tags:{shop:'clothes'}}),1);
  assert.equal(shopDisplay({kind:PT.POI_SHOP,tags:{shop:'bakery'}}),2);
  assert.equal(shopDisplay({kind:PT.POI_FOOD,attr:2}),3);
  assert.equal(shopDisplay({kind:PT.POI_SHOP,tags:{shop:'cafe'}}),3);
  assert.equal(shopDisplay({kind:PT.POI_FOOD,tags:{amenity:'cafe'}}),3);
  assert.equal(shopDisplay({kind:PT.PHARMACY}),4);
  assert.equal(shopDisplay({kind:PT.POI_SHOP,name:'Pharmacy'}),0);
  assert.equal(shopDisplay({kind:PT.POI_SHOP,tags:{shop:'vacant'},attr:3}),0);
  const wall={a:[0,0],b:[9,0],length:9,nx:0,nz:1};
  const ring=[[0,0],[9,0],[9,3],[0,3]];
  const match=shopFrontPoints([{kind:PT.PHARMACY,id:1,x:4,y:4},{kind:PT.POI_FOOD,id:2,x:4,y:1,attr:1}]);
  assert.equal(match(wall,{x0:3,x1:5},ring).display,2);
  assert.equal(match(wall,{x0:3,x1:5},ring).point,undefined);
});

onlyWithFiles(new URL('./r33/baixa-10-panels.png',import.meta.url))('Baixa maintains bright soft lime and Avenidas uses the same restrained finish', () => {
  const result=paintReadback();
  assert.deepEqual(result,read('./r33/paint.json'));
  const close=result.baixa[0];
  assert.ok(close.R33.sigma>=3 && close.R33.sigma<=4.2, JSON.stringify(close));
  assert.ok(close.R33.mean>=close.R32.mean-4);
  assert.ok(result.avenidas.R33.sigma<6);
});

onlyWithFiles(new URL('./r33/shop-10-panels.png',import.meta.url))('daylight display is distinguishable from original glass and from the darker room at 10 to 30 m', () => {
  const result=shopReadback();
  assert.deepEqual(result,read('./r33/display.json'));
  for (const {range,display,room} of result) {
    assert.ok(display.R33.mean>=display.R32.mean+16,range+' m display lift');
    assert.ok(display.R33.mean>=room.R33.mean+10,range+' m darker room');
  }
  const night=read('./r33/night.json');
  assert.ok(night.live>0 && night.candidateLive===night.live && night.changed===0);
});

test('all five review cells retain Round 32 triangle, vertex and draw counts', {
  skip:!existsSync('data/tiles-v10/manifest.json'),
}, async () => {
  const historical=read('./r32/shops.json');
  const current=await inspectShopCells(process.env.W340_ROUND32);
  assert.equal(current.length,5);
  assert.equal(current.length,historical.length);
  for (const [i,row] of current.entries()) {
    assert.equal(row.name,historical[i].name);
    assert.deepEqual(row.R32,historical[i].R32,row.name);
    if (row.R31) assert.deepEqual(row.R32,row.R31,row.name+' replayed control');
  }
});

test('absent and empty snapshot paths both disable historical replay', async () => {
  assert.equal(await savedBuildings(), undefined);
  assert.equal(await savedBuildings(''), undefined);
});

test('matched-packet timings report the delta against Round 32', t => {
  const {width,height,views}=read('./r33/gpu-profile.json');
  assert.deepEqual([width,height],[2560,1440]);
  for (const [name,{R32,R33}] of Object.entries(views)) {
    assert.equal(R32.draws,R33.draws);
    assert.deepEqual([R32.frames,R33.frames],[120,120]);
    t.diagnostic(name+' p95 delta '+(R33.p95-R32.p95).toFixed(3)+' ms');
    if (process.env.W340_REQUIRE_GPU_TARGET==='1') assert.ok(R33.p95<=R32.p95,name);
  }
});
