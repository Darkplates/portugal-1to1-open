import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { FLAT_DECK_FIRST, flatDeckGLSL } from '../../client/buildings/flat-roofs.js';
import { ceramicRoofCode, PITCHED_CERAMIC, PITCHED_CERAMIC_END,
  ceramicTileGLSL } from '../../client/buildings/pitched-roof-detail.js';
import { residentFlatPlans } from '../../client/buildings/resident-roofs.js';
import { ARCH, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { building } from './fixture.js';
import { assertRoofOnlyCompact } from './round56-control.mjs';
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

test('historic ceramic codes produce aged regional colour, limited repairs and north-pitch patina', () => {
  const source=building({id:91,flags:0,style:STYLE.PORTO_HISTORIC,roofShape:ROOF.HIPPED});
  const geometry={roofShape:ROOF.HIPPED,pitch:{heightAt:()=>1},finish:{style:STYLE.PORTO_HISTORIC,rawSeed:17}};
  const code=ceramicRoofCode(source,geometry,{marselha:true},undefined,false,false,false);
  assert.ok(code>=PITCHED_CERAMIC+512 && code<PITCHED_CERAMIC_END);
  assert.equal((code-PITCHED_CERAMIC)&7,5);
  assert.match(ceramicTileGLSL,/float saturation = \.69 \+ \.10\*age/);
  assert.match(ceramicTileGLSL,/float roofRepair = step\(\.91/);
  assert.match(ceramicTileGLSL,/if \(\(code & 6\) != 0\)/);
  assert.match(flatDeckGLSL,/vec3\(\.67,\.675,\.65\)/);
  assert.ok(FLAT_DECK_FIRST>0);
});

test('Bela Vista premium flat-roof plans increase legible aerials, tanks and solar heaters', () => {
  const plansFor=ultra=>residentFlatPlans({id:994,tags:{building:'apartments',start_date:'1974'},levels:5},{
    ring:[[0,0],[45,0],[45,25],[0,25]],holes:[],top:16,ground:0,roofShape:ROOF.FLAT,
    finish:{arch:ARCH.MODERN_APARTMENT,material:MAT.PLASTER,style:STYLE.LISBOA_MODERN},
    flatRoofDetail:{area:1125,apartment:true,estate:true,sunny:false,seed:1234,ultra},
  });
  for (const ultra of [false,true]) {
    const plans=plansFor(ultra);
    assert.ok(plans.filter(plan=>plan.kind==='antenna').length >= (ultra?8:6));
    assert.ok(plans.filter(plan=>plan.kind==='tank').length>=2);
    assert.ok(plans.filter(plan=>plan.kind==='solar').length>=2);
    assert.ok(plans.some(plan=>plan.kind==='stair'));
  }
});

test('Olhão stepped terraces, contra-mirantes, laundry and plants are rich-tier-only in the existing roof batch', () => {
  for (const level of [0,1,2]) {
    const tile=olhaoTile(level), detail=level===0 ? 1 : 0;
    for (const quality of ['low','medium']) {
      const options={detail,quality,residentRoofscape:true};
      assert.deepEqual(buildBuildings(tile,options),round57Build(tile,options),`${level}/${quality}`);
    }
    const options={detail,quality:'high',residentRoofscape:true};
    const baseline=round57Build(tile,options);
    const emitted=[];
    const candidate=buildBuildings(tile,{...options,onResidentRoof(_building,plan,range){
      emitted.push({kind:plan.kind,...range});
    }});
    assert.deepEqual(candidate.map(mesh=>mesh.key),baseline.map(mesh=>mesh.key),`${level}/high groups`);
    if (level===2) {
      assert.deepEqual(candidate,baseline,'L2 remains byte-identical');
      continue;
    }
    if (level===1) {
      assertRoofOnlyCompact(candidate,baseline,'compact rich-tier changes remain roof-only');
      continue;
    }
    for (const kind of ['contra-mirante','laundry','planter'])
      assert.ok(emitted.some(item=>item.kind===kind && item.key==='bld.roof.flat'),`${level}: ${kind}`);
    assert.ok(candidate.find(mesh=>mesh.key==='bld.roof.flat').indices.length >
      baseline.find(mesh=>mesh.key==='bld.roof.flat').indices.length,`${level}: roof-only additions`);
  }
});
