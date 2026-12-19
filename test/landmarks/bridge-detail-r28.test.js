import assert from 'node:assert/strict';
import test from 'node:test';
import { bridgeDeckHeight } from '../../client/landmarks/bridge-decks.js';
import { EDGAR_GRADES, SALGUEIRO_GRADES } from '../../client/landmarks/bridge-crossing-surveys.js';
import { mondego, tagus } from '../../client/landmarks/bridge-spans.js';
import { douroFoundations } from '../../client/landmarks/douro-foundations.js';
import { crossings } from '../../client/landmarks/river-crossings.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { adapter, bounds3, meshStats, partsFor } from './elevations.mjs';
import { bridges, daytimeScene } from './bridge-detail-r28.mjs';

const budgets = [
  [[936,936,936],2],
  [[2208,2208,1344],3],
  [[1884,1884,1308],4],
  [[2212,2212,2212],3],
];

test('added bridge details keep the original draw counts and add at most 25 percent triangles in every tier', () => {
  for (const [i,id] of bridges.entries()) {
    const [before,draws] = budgets[i];
    const { fallback, mounted } = daytimeScene(id,meshStats);
    for (const [lod,stats] of fallback.entries()) {
      assert.equal(stats.draws,draws,id+' tier '+lod);
      assert.ok(stats.triangles>before[lod] && stats.triangles<=before[lod]*1.25,id+' tier '+lod);
    }
    if (mounted) {
      assert.deepEqual(mounted[0],{ triangles:3520, draws:3 });
      assert.equal(mounted[1].draws,1);
      assert.ok(mounted[0].triangles+mounted[1].triangles<=3652*1.25);
    }
  }
});

function modelParts(build, palette, detail) {
  const materials=Object.fromEntries(palette.map(name=>[name,new adapter.MeshStandardMaterial({ color:0x9c938a })]));
  const g=new ModelBuilder(adapter,materials,'test structure');
  build(g,detail);
  return partsFor(g.finish());
}

function slabTops(parts, heightAt) {
  return parts.flatMap(part=>part.triangles??[]).filter(triangle=>triangle.every(([x,h,z])=>
    Math.abs(h-heightAt(x,z))<.00003)).filter(triangle=>
    Math.max(...triangle.map(p=>p[2]))-Math.min(...triangle.map(p=>p[2]))>5);
}

test('Salgueiro Maia struts meet the slab from below and keep both carriageway surfaces at their surveyed levels', () => {
  const centre=x=>.46+.00045*x;
  for (const [detail,bays] of [16,15,7].entries()) {
    const parts=modelParts(tagus,['concrete','cable'],detail);
    // At the shared median line the two carriageways have distinct heights.
    // Check each side separately, including the two original outer edges.
    for (const sign of [-1,1]) {
      const lane=sign<0 ? 0 : 1;
      const grade=x=>bridgeDeckHeight(SALGUEIRO_GRADES[lane],x);
      const face=parts.find(part=>part.triangles.some(triangle=>triangle.every(([x,h,z])=>
        Math.abs(h-grade(x))<.00003 && (z-centre(x))*sign>=-.00002) &&
        triangle.some(([x,,z])=>Math.abs((z-centre(x))*sign-10.96)<.00002)));
      assert.ok(face, 'original surveyed deck plane on side '+sign);
      const struts=parts.filter(part=>part.instance!==undefined).map(part=>bounds3([part]))
        .filter(box=>(box.minY+box.maxY)*sign>0 && box.maxY-box.minY>5 && box.maxY-box.minY<6 &&
          box.top-box.bottom>1.9 && box.top-box.bottom<2.2 && box.maxX-box.minX<.8);
      assert.equal(struts.length,bays);
      for (const box of struts) {
        const x=(box.minX+box.maxX)/2;
        assert.ok(box.top>grade(x)-.79 && box.top<grade(x));
      }
    }
  }
});

test('Edgar Cardoso guardrails and cable sleeves keep all 23 deck segments on their original profiles', () => {
  for (const detail of [0,1,2]) {
    const parts=modelParts(mondego,['concrete','iron','cable'],detail);
    const height=side=>x=>bridgeDeckHeight(EDGAR_GRADES[side],x);
    for (const side of [0,1]) {
      const triangles=slabTops(parts,(x)=>height(side)(x)).filter(triangle=>
        triangle.every(p=>(side===0 ? -p[2] : p[2])>=-.00001));
      assert.equal(triangles.length,(EDGAR_GRADES[side].length-1)*2,'every segment keeps both running-surface triangles');
    }
  }
});

test('Leziria coping sits on the abutting barriers and the Freixo retrofit sits at the outer deck edges', () => {
  const { build, palette }=crossings.find(site=>site.id==='ponte-da-leziria');
  const leziria=modelParts(build,palette,2).map(part=>bounds3([part]));
  const copings=leziria.filter(box=>box.bottom>5.55 && box.maxX-box.minX>800);
  assert.equal(copings.length,2);
  for (const coping of copings) {
    const z=(coping.minY+coping.maxY)/2;
    assert.ok(leziria.some(box=>box.bottom<5 && box.top>coping.bottom &&
      box.minY<z && box.maxY>z && box.maxX-box.minX>800));
  }
  const freixo=modelParts(g=>douroFoundations(g,'ponte-do-freixo',true),['concrete'],2)
    .map(part=>bounds3([part]));
  const fence=freixo.filter(box=>box.bottom>26.7 && box.top>28.7);
  assert.equal(fence.length,32);
  for (const box of fence) assert.ok(Math.abs((box.minY+box.maxY)/2-18.01)<.001 ||
    Math.abs((box.minY+box.maxY)/2+18.01)<.001);
});
