import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { MAX_RELIEF_TRIANGLES, MAX_RELIEF_VERTICES, RELIEF_BACK, RELIEF_SHADED } from '../../client/buildings/facade-relief.js';
import { facadeWeatherProfiles } from '../../client/buildings/facade-surfaces.js';
import { RELIEF_FASCIA, shopFascia, shopFrontPoints } from '../../client/buildings/shopfronts.js';
import { ARCH, BF, MAT, PT, ROOF, STYLE } from '../../shared/enums.js';
import { building } from './fixture.js';
import { baixaPoses, inspectShopCells, measureBaixa, measureSign } from './round32-proof.mjs';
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

const read = file=>JSON.parse(readFileSync(new URL(file,import.meta.url)));

test('Baixa climate caps deposits and runoff below the historic Porto levels', () => {
  const [field,damp,runoff,deposit] = facadeWeatherProfiles[STYLE.LISBOA_BAIXA_CHIADO];
  assert.ok(field<=.020 && damp<=.060 && runoff<=.050 && deposit<=.025);
  assert.ok(damp>0 && runoff>0);
  assert.deepEqual(facadeWeatherProfiles[STYLE.PORTO_HISTORIC],[.29,.31,.35,.17]);
  assert.deepEqual(facadeWeatherProfiles[STYLE.LISBOA_ALFAMA_MOURARIA],[.31,.29,.34,.15]);
});

test('a fascia encodes only the exact name from an active OSM shop point', () => {
  const shop = {kind:PT.POI_SHOP,id:4,name:'  Mercearia do Poço  '};
  const sign = shopFascia(shop);
  assert.equal(sign.title,'Mercearia do Poço');
  assert.ok(sign.glyphs[15][2]&31,'cedilla is present in the last accent row');
  assert.ok(sign.glyphs.every(word=>word.every(n=>n>=0 && n<=32767)));
  assert.equal(shopFascia({...shop,name:''}),undefined);
  assert.equal(shopFascia({...shop,name:undefined,tags:{shop:'grocery',brand:'Example'}}),undefined);
  assert.equal(shopFascia({...shop,tags:{shop:'vacant'}}),undefined);
  assert.equal(shopFascia({...shop,tags:{shop:'grocery',brand:'Example'}}),undefined);
  assert.equal(shopFascia({...shop,kind:PT.POI_OTHER}),undefined);
  assert.equal(shopFascia({...shop,name:'Unknown \uD83C\uDFEA'}),undefined);
});

test('named fascia points cannot cross the street, or migrate across adjoining bays', () => {
  const wall={a:[0,0],b:[9,0],length:9,nx:0,nz:1};
  const point={x:4,y:1,kind:PT.POI_SHOP,id:33,name:'Loja das Flores'};
  const resolve=shopFrontPoints([point,{...point,x:5.2,id:34},{...point,y:-2,id:35}]);
  assert.equal(resolve(wall,{x0:3,x1:5}).point.id,33);
  assert.equal(resolve(wall,{x0:5.7,x1:7.7}).point,undefined);
  assert.equal(shopFrontPoints([{...point,y:-2}])(wall,{x0:3,x1:5}).point,undefined);
  assert.equal(resolve(wall,{x0:3,x1:5},[[0,0],[9,0],[9,.7],[0,.7]]).point,undefined);
});

test('the shop frame, transom and lettering stay in the facade batch above a recessed opening', () => {
  const shop=building({style:STYLE.LISBOA_BAIXA_CHIADO,archetype:ARCH.POMBALINE_BLOCK,material:MAT.PLASTER,
    flags:BF.HAS_SHOPS,groundZ:0,baseZ:0,height:12,levels:3,roofShape:ROOF.FLAT,roofHeight:0,
    ring:Float32Array.of(0,0,9,0,9,9,0,9)});
  const opts={quality:'high',detail:2,infillPlan:[],streamedFacadeRelief:true,detailCenter:[4,-7]};
  const tile={zone:0,x:0,y:0,level:0,originX:0,originY:0,size:512,buildings:[shop],points:[],roads:[]};
  const openings=[];
  const blank=buildBuildings(tile,{...opts,onShopfront:(b,w,o,d)=>openings.push({w,o,d})});
  const front=openings.find(({w,o})=>w.nx===0 && w.nz===1 && o.board);
  assert.ok(front,'near stone shopfront and blank fascia');
  const {w,o,d}=front;
  assert.ok(o.transom && d>=.19);
  const x = w.a[0]+(w.b[0]-w.a[0])*(o.x0+o.x1)/(2*w.length);
  const withShop={...tile,points:[{id:7,kind:PT.POI_SHOP,name:'Loja Poço',x,y:.20}]};
  const named=buildBuildings(withShop,opts);
  assert.deepEqual(named.map(mesh=>mesh.key),blank.map(mesh=>mesh.key));
  const facade=mesh=>mesh.find(m=>m.key==='bld.facade');
  assert.ok(!facade(blank).attrs.aAppearance.array.some((value,i)=>i%4===0 && value===RELIEF_FASCIA));
  const mesh=facade(named), ids=[...new Set(mesh.indices)], word=mesh.attrs.aAppearance.array;
  const glyphs=ids.filter(i=>word[i*4]===RELIEF_FASCIA);
  assert.ok(glyphs.length>=4);
  assert.ok(glyphs.every(i=>Math.abs(mesh.positions[3*i+2]-.035)<.00001),
    'letter cells are contiguous with the fascia plane');
  assert.ok(ids.some(i=>word[i*4]===RELIEF_SHADED && Math.abs(mesh.positions[3*i+2]+d-.045)<.00001),
    'transom in front of recessed glazing');
  assert.ok(ids.some(i=>Boolean(word[i*4]&RELIEF_BACK) && Math.abs(mesh.positions[3*i+2]+d)<.00001),
    'shopfront backing behind the wall plane');
});

test('street shop fronts preserve the recorded draw and geometry budgets and match baked points', {
  skip:!existsSync('data/tiles-v10/manifest.json'),
}, async () => {
  const record=read('./r32/shops.json'), result=await inspectShopCells(process.env.W340_ROUND31);
  for (const [i,row] of result.entries()) {
    const previous=record[i].R31;
    assert.deepEqual({...row,R31:row.R31??previous},record[i]);
    assert.equal(row.R32.draws,previous.draws,row.name);
    assert.ok(row.R32.triangles-row.detail1.triangles<=MAX_RELIEF_TRIANGLES,row.name);
    assert.ok(row.R32.vertices-row.detail1.vertices<=MAX_RELIEF_VERTICES,row.name);
    assert.ok(row.shops>0 && row.transoms>0,row.name);
    for (const sign of row.signatures) for (const label of sign.labels) {
      assert.ok(label.offset<.6 && Math.abs(label.deltaY)<.18,'a coinciding Decor fascia covers its fallback');
    }
  }
  assert.ok(result.some(row=>row.signatures.some(s=>!s.labels.length)),'one named fallback is outside Decor');
  const native=measureSign();
  assert.deepEqual(native,read('./r32/sign.json'));
  assert.equal(native.R31,0);
  assert.ok(native.R32>200,'legible sign ink in the fixed Setubal replay crop');
});

test('Rua Augusta stays bright from 10 to 40 m and evening openings still emit', {
  skip:!existsSync('data/tiles-v10/manifest.json'),
}, () => {
  assert.deepEqual(baixaPoses(),read('./r32/poses.json').filter(p=>p.range));
  const views=measureBaixa();
  assert.deepEqual(views,read('./r32/baixa.json'));
  for (const view of views) {
    assert.ok(view.R32.mean>=view.R31.mean-1,view.range+' m brightness');
    assert.ok(view.R32.sigma<=view.R31.sigma,view.range+' m even paint');
  }
  const night=read('./r32/night.json');
  assert.ok(night.live>0 && night.candidateLive>=night.live*.9);
});

test('the paired shader timings keep the same draws and Round 31 p95 ceiling', () => {
  const {views,width,height}=read('./r32/gpu-profile.json');
  assert.deepEqual([width,height],[2560,1440]);
  for (const [name,{R31,R32}] of Object.entries(views)) {
    assert.equal(R31.draws,R32.draws,name);
    assert.ok(R32.p95<=R31.p95,name);
  }
});
