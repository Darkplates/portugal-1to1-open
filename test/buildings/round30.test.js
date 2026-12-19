import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onlyWithBake, onlyWithFiles } from '../bake.mjs';
import { MAT, STYLE } from '../../shared/enums.js';
import { FACADE_MAP_ANISOTROPY, facadeMapsGLSL, generateFacadeMaps, packFacadeMaps } from '../../client/buildings/facade-maps.js';
import { decodeRegionalRow, regionalRowPaint, regionalRowPalettes, ROW_KIND } from '../../client/buildings/regional-row-finishes.js';
import { linearByte } from './round29-proof.mjs';
import { assertPlasterTarget, inspectSouthernFacades, measureRound30 } from './round30-proof.mjs';

const json = file => JSON.parse(readFileSync(new URL(file,import.meta.url)));

test('lime atlas has no fine-scale pigment flecks and preserves a broad trowel normal', () => {
  const maps=generateFacadeMaps();
  const {size,albedo,normalRoughness}=maps;
  let maxHop=0;
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const i=4*(y*size+x);
    for (const j of [4*(y*size+(x+1)%size),4*(((y+1)%size)*size+x)])
      maxHop=Math.max(maxHop,Math.abs(albedo[i]-albedo[j]));
  }
  assert.ok(maxHop<=2, `Adjacent lime texels differ by ${maxHop}/255`);
  assert.ok(normalRoughness.some((value, i) => i<size*size*4 && i%4===0 && Math.abs(value-128)>6));
  const {data}=packFacadeMaps(maps);
  const previous = new Map([
    [5,'74374ebee62ab1e78f22b2770b0bd984db51fa8630e7ece5d398ad1e6efd8eeb'],
  ]);
  for (const [layer,hash] of previous) {
    const bytes=size*size*4;
    assert.equal(createHash('sha256').update(data.subarray(layer*bytes,(layer+1)*bytes)).digest('hex'),hash);
  }
});

onlyWithBake('Madeira and Algarve rendered fields use plaster and never inferred exposed stone', () => {
  for (const palette of [regionalRowPalettes.madeira,regionalRowPalettes.algarve]) {
    const row={b:{levels:2},seed:1,rect:{east:8,west:0,north:8,south:0},links:[],
      choice:{kind:ROW_KIND.stone,color:0x615a53,trim:4},options:{palette,previous:false}};
    const facade={key:'bld.facade',appearance:[0,0,0,0]};
    const bytes=Array.from({length:256},(_,i)=>linearByte(i));
    const wash=regionalRowPaint(row,facade,null,bytes);
    assert.deepEqual(decodeRegionalRow(wash.wall),{kind:ROW_KIND.white,trim:4});
    assert.ok(wash.paint[0]>.7);
    row.options.previous=true;
    assert.equal(regionalRowPaint(row,facade,null,bytes),undefined);
  }
  const areas=inspectSouthernFacades();
  const audit=json('./r30/paint-owners.json');
  assert.deepEqual(areas,audit.R30);
  assert.deepEqual(audit.R29,audit.R30);
  for (const {name,owners} of areas) {
    assert.ok(owners.length>0,name);
    for (const wall of owners) {
      assert.ok([STYLE.MADEIRA,STYLE.ALGARVE].includes(wall.style));
      assert.equal(wall.output,MAT.PLASTER,`${name} ${wall.id}`);
      assert.ok(['white','plaster'].includes(wall.finish),name);
    }
  }
});

onlyWithFiles(new URL('./r30/lisboa-alfama-sao-miguel-raking-weather-panels.png',import.meta.url))('native ANGLE captures keep smooth lime in the 5–7 target under raking light', () => {
  const report=measureRound30();
  assert.deepEqual(report,json('./r30/materials.json'));
  for (const view of report.views) assertPlasterTarget(view,'R30');
  for (const {R29,R30} of report.solar11) assert.ok(R30.sigma<=R29.sigma+.1);
});

test('one material sample per fragment, fourfold anisotropy cap and paired GPU timings', t => {
  assert.equal(FACADE_MAP_ANISOTROPY,4);
  assert.equal((facadeMapsGLSL.match(/textureGrad\(uBldMaterialMap/g)??[]).length,1);
  const profile=json('./r30/gpu-profile.json');
  const control=json('./r29/gpu-profile.json');
  const over=[];
  assert.deepEqual([profile.width,profile.height],[2560,1440]);
  for (const [name,{meshSHA256,R27,R29,R30}] of Object.entries(profile.views)) {
    assert.equal(meshSHA256,control.views[name].meshSHA256);
    assert.deepEqual([R27.frames,R29.frames,R30.frames],[120,120,120]);
    assert.deepEqual([R29.draws,R30.draws],[R27.draws,R27.draws]);
    const p95=R30.p95-R27.p95;
    t.diagnostic(`${name} draws ${R30.draws}; +${p95.toFixed(3)} ms p95 vs R27`);
    if (p95>1) over.push(name);
  }
  if (process.env.W340_REQUIRE_GPU_TARGET==='1') assert.deepEqual(over,[], 'Measured GPU cost outside the target');
});
