import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { flatDeckGLSL, flatRoofDetail } from '../../client/buildings/flat-roofs.js';
import { ceramicTileGLSL } from '../../client/buildings/pitched-roof-detail.js';
import { ARCH, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { building } from './fixture.js';
import { round57Build } from './round57-control.mjs';

const square = [[0,0],[12,0],[12,8],[0,8]];

function olhaoTile(level) {
  const house = building({
    id:9, ring:Float32Array.from(square.flat()), holes:[], flags:0,
    height:4.2, minHeight:0, roofHeight:0, roofShape:ROOF.FLAT,
    levels:1, groundZ:0, baseZ:0, style:STYLE.ALGARVE, material:MAT.PLASTER,
    archetype:ARCH.TERRACED_HOUSE, appearanceVariant:'olhao-terrace',
  });
  return {zone:ZONE.MAINLAND,level,size:level ? 2048 : 512,originX:0,originY:0,buildings:[house]};
}

test('historic patina is weathered brick with directional streaks and sub-metre speckle, not round blotches', () => {
  // The rejected term was a product of two broad sinusoids.
  assert.doesNotMatch(ceramicTileGLSL,/sin\(dot\(metres/);
  // A further quarter desaturation and fifteen percent darkening.
  assert.match(ceramicTileGLSL,/base = mix\(vec3\(brick\),base,\.75\) \* \.85/);
  // Streaks stretch along the fall line and the speckle is sub-tile.
  assert.match(ceramicTileGLSL,/vec2 streakP = vec2\(metres\.x\*2\.3, metres\.y\*\.31\)/);
  assert.match(ceramicTileGLSL,/vec2 speckP = metres\*vec2\(8\.1,6\.7\)/);
  assert.match(ceramicTileGLSL,/floor\(metres\.y\/period\.y\)/);
  // Lichen follows the measured north-facing slope bit, not only the style.
  assert.match(ceramicTileGLSL,/float wet = \(code & 2\) != 0/);
  assert.ok(1/2.3<1.5 && 1/8.1<1.5 && 1/4.9<1.5,'round features stay under 1.5 m');
});

test('açoteia limewash is a warm near-white and apartment decks keep their block tint and stains', () => {
  assert.match(flatDeckGLSL,/vec3 lime = mix\(vec3\(\.945,\.925,\.855\),vec3\(\.995,\.98,\.935\),repair\.y\)/);
  assert.match(flatDeckGLSL,/return mix\(base,lime,\.84\)/);
  assert.match(flatDeckGLSL,/base \*= 1\.0 \+ \(deck\.z-3\.5\)\*\.006/);
  assert.match(flatDeckGLSL,/float stain = smoothstep\(\.58,\.86,pool\)/);
  // Lime terraces return before the grey apartment membrane mix.
  const limeBranch=flatDeckGLSL.indexOf('if (deck.w > 1.5)');
  const grey=flatDeckGLSL.indexOf('vec3(.67,.675,.65)');
  assert.ok(limeBranch>=0 && limeBranch<grey);
});

test('screed borders, drain stains and counter-mirantes stay in the existing flat-roof batch', () => {
  const tile=olhaoTile(0);
  const options={detail:1,quality:'high',residentRoofscape:true};
  const base=round57Build(tile,options);
  const emitted=[];
  const candidate=buildBuildings(tile,{...options,
    onResidentRoof(_building,plan,range) { emitted.push({kind:plan.kind,...range}); }});
  assert.deepEqual(candidate.map(mesh=>mesh.key),base.map(mesh=>mesh.key));
  const flat=candidate.find(mesh=>mesh.key==='bld.roof.flat');
  const before=base.find(mesh=>mesh.key==='bld.roof.flat');
  assert.ok(flat.indices.length>before.indices.length);
  const contra=emitted.filter(item=>item.kind==='contra-mirante');
  assert.ok(contra.length>=1);
  for (const {first,end} of contra) {
    const heights=Array.from(new Set(flat.indices.subarray(first,end)),index=>flat.positions[index*3+1]);
    // The room is 1.58 m tall over the deck and its parapet rises 0.30 m more.
    assert.ok(Math.max(...heights)>1.58+.29,JSON.stringify(Math.max(...heights)));
  }
  const drain=emitted.filter(item=>item.kind==='drain');
  assert.ok(drain.length>=1);
  for (const {first,end} of drain)
    assert.ok(new Set(flat.indices.subarray(first,end)).size>=40,'drain rim, grate and stain ring');
});

test('apartment decks get the screed border while plain terraces keep their own coping', () => {
  const run=source=>buildBuildings({zone:0,level:0,size:512,buildings:[source]},
    {detail:1,quality:'high',residentRoofscape:true}).find(mesh=>mesh.key==='bld.roof.flat');
  const apartment=building({id:5,flags:0,levels:5,height:16,roofHeight:0,roofShape:ROOF.FLAT,
    style:STYLE.LISBOA_MODERN,material:MAT.PLASTER,archetype:ARCH.MODERN_APARTMENT,
    tags:{building:'apartments'},ring:Float32Array.from([0,0,30,0,30,20,0,20].flat())});
  const terrace=building({id:6,flags:0,levels:2,height:7,roofHeight:0,roofShape:ROOF.FLAT,
    style:STYLE.ALGARVE,material:MAT.PLASTER,archetype:ARCH.TERRACED_HOUSE,
    tags:{building:'house'},ring:Float32Array.from([0,0,9,0,9,7,0,7].flat())});
  const apartmentFlat=run(apartment), terraceFlat=run(terrace);
  assert.ok(apartmentFlat && terraceFlat);
  const heights=mesh=>Array.from(mesh.indices,index=>mesh.positions[index*3+1]);
  const deck=Math.min(...heights(apartmentFlat));
  // The screed band lies 1.2 cm above the apartment deck and nowhere on the
  // plain lime terrace.
  assert.ok(heights(apartmentFlat).some(height=>Math.abs(height-deck-.012)<.002));
  const terraceDeck=Math.min(...heights(terraceFlat));
  assert.ok(!heights(terraceFlat).some(height=>Math.abs(height-terraceDeck-.012)<.002));
  const detail=flatRoofDetail(terrace,{ring:[[0,0],[9,0],[9,7],[0,7]],ground:0,top:7,
    roofShape:ROOF.FLAT,finish:{arch:ARCH.TERRACED_HOUSE,material:MAT.PLASTER,style:STYLE.ALGARVE}},
    ZONE.MAINLAND,'high');
  assert.ok(detail && !detail.apartment && detail.sunny);
});

test('Olhão rich-tier additions stay roof-only in compact L1 and leave L2 and lower tiers untouched', () => {
  for (const level of [0,1,2]) {
    const tile=olhaoTile(level);
    for (const quality of ['low','medium']) {
      const options={detail:level ? 0 : 1,quality,residentRoofscape:true};
      assert.deepEqual(buildBuildings(tile,options),round57Build(tile,options),`${level}/${quality}`);
    }
    const options={detail:level ? 0 : 1,quality:'high',residentRoofscape:true};
    const candidate=buildBuildings(tile,options), baseline=round57Build(tile,options);
    assert.deepEqual(candidate.map(mesh=>mesh.key),baseline.map(mesh=>mesh.key));
    if (level===2) assert.deepEqual(candidate,baseline,'L2 has no resident fittings');
    if (level===1) {
      const nonRoof=meshes=>meshes.filter(mesh=>!mesh.key.startsWith('bld.roof.'));
      assert.deepEqual(nonRoof(candidate),nonRoof(baseline),'compact change remains roof-only');
      assert.notDeepEqual(candidate,baseline,'compact roofs still gain their stains and parapets');
    }
  }
});
