import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onlyWithBake, onlyWithFiles } from '../bake.mjs';
import { facadeMapBytes, facadeMapsGLSL, generateFacadeMaps, limePatch, packFacadeMaps } from '../../client/buildings/facade-maps.js';
import { linearByte, limeMacroRange, measureRound29, verifyModernPoses } from './round29-proof.mjs';
import { assertPlasterTarget, isLimeControl, measureRound30 } from './round30-proof.mjs';

const json = file => JSON.parse(readFileSync(new URL(file,import.meta.url)));

test('packed sRGB components recover the same albedo, linear normal XY and roughness within byte precision', () => {
  const logical=generateFacadeMaps(), packed=packFacadeMaps(logical);
  assert.equal(packed.data.length,packed.size*packed.size*packed.layers*4);
  assert.equal(facadeMapBytes(),2446668);
  const decode=Array.from({length:256},(_,i)=>linearByte(i));
  for (let i=0;i<packed.data.length;i+=4) {
    assert.equal(packed.data[i],logical.albedo[i]);
    assert.equal(packed.data[i+3],logical.normalRoughness[i+3]);
    for (let j=0;j<2;j++) assert.ok(Math.abs(decode[packed.data[i+1+j]]-logical.normalRoughness[i+j]/255)<.0045);
  }
  assert.equal((facadeMapsGLSL.match(/uniform highp sampler2DArray/g)??[]).length,1);
  assert.match(facadeMapsGLSL,/sqrt\(max\(\.03,1\.0-tilt\)\)/);
});

test('lime limits the repaint amplitude and returns one gain for all three colour channels', () => {
  assert.ok(limePatch.atlasAmplitude<=.030);
  assert.ok(limePatch.weatherAmplitude*.5<=.075);
  assert.ok(2*limePatch.cellMetres<=1.5);
  const {albedo,size}=generateFacadeMaps();
  const [low,high]=limeMacroRange(albedo,size);
  assert.ok(low>=.395 && high<=.48);
  assert.ok(high-low<=.070,'half-metre averages bound large wall patches');
  assert.match(facadeMapsGLSL,/return paint\*mix\(1\.0,tone,weight\)/);
  assert.match(facadeMapsGLSL,/range\.y = min\(range\.y,max\(1\.0,\.994/);
});

onlyWithFiles(new URL('./r29/lisboa-alfama-sao-miguel-weather-panels.png',import.meta.url))('fixed ANGLE contrasts preserve non-lime materials and current plaster is smooth in raking light', async () => {
  const report=await measureRound29();
  const archived=json('./r28/materials.json');
  assert.deepEqual(report,json('./r29/materials.json'));
  for (const [i,{name,R28,R29,chromaticity}] of report.views.entries()) {
    assert.ok(Math.abs(R28.sigma-archived.views[i].R28.sigma)<.075,name);
    if (!isLimeControl(name)) assertPlasterTarget({name,R29},'R29');
    assert.ok(chromaticity.p95MaxChannelShift<.012,name);
  }
  for (const view of measureRound30().views) assertPlasterTarget(view,'R30');
});

onlyWithBake('the 20, 50 and 80 m sightlines verify modern facade ownership and visible panel changes', () => {
  const rays=verifyModernPoses();
  assert.deepEqual(rays,json('./r29/modern-rays.json'));
  const apertures=json('./r29/modern.json');
  assert.equal(apertures.length,6);
  for (const [index,view] of apertures.entries()) {
    assert.equal(view.name,rays[index].name);
    assert.equal(view.distance,rays[index].distance);
    assert.equal(view.owner,rays[index].owner);
    assert.ok(view.fractionFive>=.02,view.name);
  }
});

test('the native GPU comparison keeps identical draws and evaluates the R27-relative p95 budget', t => {
  const profile=json('./r29/gpu-profile.json');
  assert.match(profile.adapter,/ANGLE/);
  assert.deepEqual([profile.width,profile.height],[2560,1440]);
  const earlier=json('./r28/gpu-profile.json');
  const overBudget=[];
  for (const [name,{meshSHA256,R27,R28,R29}] of Object.entries(profile.views)) {
    assert.equal(meshSHA256,earlier.views[name].meshSHA256);
    assert.equal(R27.draws,R28.draws);
    assert.equal(R29.draws,R27.draws);
    assert.deepEqual([R27.frames,R28.frames,R29.frames],[120,120,120]);
    const added=R29.p95-R27.p95;
    t.diagnostic(`${name} adds ${added.toFixed(3)} ms p95 vs R27 (1.0 ms target, 0.15 ms tolerance)`);
    if (added>1.15) overBudget.push(`${name}: +${added.toFixed(3)} ms p95`);
  }
  if (process.env.W340_REQUIRE_GPU_TARGET==='1') assert.deepEqual(overBudget,[], 'Measured GPU cost outside the target');
});
