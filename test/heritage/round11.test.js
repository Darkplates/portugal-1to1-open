import test from 'node:test';
import assert from 'node:assert/strict';
import { ARCH, BF, PT, ROAD, STYLE, ZONE } from '../../shared/enums.js';
import { build, PRESETS } from '../../client/heritage/build.js';
import { identifiesImperio } from '../../client/heritage/devotional.js';

const b = { id: 45, baseZ: 9, groundZ: 10, height: 6, roofHeight: 2,
  ring: [40,40,46,40,46,50,40,50], archetype: ARCH.CHAPEL, style: STYLE.AZORES };
const island = {zone:ZONE.AZORES_C, mock:true, size:512};
const make = (name,fields={}) => ({...island, buildings:[{...b,name,...fields}]});
const point = {kind:PT.POI_OTHER,id:123,x:43,y:43,z:10,name:'Império do Espírito Santo'};

test('explicit Azorean names and religious tags select the festival front', () => {
  for (const name of ['IMPÉRIO das Hortas','Imperio do Divino Espirito Santo','Impe\u0301rio da Praça']) {
    assert.equal(build(make(name)).data.counts.imperio,1);
  }
  for(const key of ['amenity','historic'])
    assert.equal(build(make('',{tags:{[key]:'imperio_do_espirito_santo'}})).data.counts.imperio,1);
  for(const name of ['Igreja do Espírito Santo','Residência Imperial','Rua do Império','Café Império',''])
    assert.equal(identifiesImperio({name}),false);
  assert.equal(identifiesImperio({name:point.name,tags:{shop:'yes'}}),false);
  for(const zone of [ZONE.MAINLAND,ZONE.MADEIRA])
    assert.equal(build({...make(point.name),zone}).data.counts.imperio,undefined);
  for(const flags of [BF.LANDMARK,BF.UNDERGROUND,BF.OUTLINE_HAS_PARTS])
    assert.deepEqual(build(make(point.name,{flags})),{});
});

test('named point sites respect built footprints, landmark claims and roads', () => {
  const tile={...island,points:[point]};
  assert.equal(build(tile).data.counts.imperio,1);
  assert.ok(build(tile).data.triangles.imperio<=650);
  assert.equal(build({...tile,points:[point,{...point,id:975}]}).data.counts.imperio,1);
  assert.deepEqual(build({...tile,points:[{...point,name:'Ribeirinha (Império Vermelho)'}]}),{});
  assert.deepEqual(build(tile,{level:1}),{});
  assert.equal(build({...make(point.name),points:[point]}).data.counts.imperio,1);
  assert.deepEqual(build({...make(point.name,{flags:BF.LANDMARK}),points:[point]}),{});
  assert.deepEqual(build({...tile,points:[{...point,id:2385379036}]}),{});
  assert.deepEqual(build({...tile,points:[{...point,kind:PT.BUS_STOP}]}),{});
  assert.deepEqual(build({...tile,roads:[{cls:ROAD.RESIDENTIAL,width:5,pts:[41,38,41,58]}]}),{});
});

test('crown and chapel skylines survive LOD, stay finite and use a single opaque batch', () => {
  for(const tile of [make(point.name),make('Capela'),{...make('Ermida de São Pedro',
    {style:STYLE.ALENTEJO_WHITE}),zone:ZONE.MAINLAND}]) {
    const far=build(tile,{level:1});
    const highest = r => Math.max(...r.meshes[0].positions.filter((v,i)=>i%3===1));
    for(const quality of Object.keys(PRESETS)) {
      const result=build(tile,{quality});
      assert.deepEqual(result,build(tile,{quality}));
      assert.equal(result.meshes.length,1);
      const m=result.meshes[0];
      assert.ok(m.positions.every(Number.isFinite));
      assert.ok(m.indices.every(i=>i<m.positions.length/3));
      assert.ok(m.indices.length/3<=650);
      assert.ok(m.indices.length>far.meshes[0].indices.length);
      assert.ok(Math.abs(highest(result)-highest(far))<.01);
    }
  }
});

test('Alentejo chapel returns stop at an occupied approach', () => {
  const base={...make('Ermida de São Pedro',{style:STYLE.ALENTEJO_WHITE}),zone:ZONE.MAINLAND};
  const roads=[{cls:ROAD.PEDESTRIAN,width:5,pts:[38,38,48,38]},
    {cls:ROAD.PEDESTRIAN,width:5,pts:[38,52,48,52]}];
  assert.equal(build(base).data.triangles.chapel-build({...base,roads}).data.triangles.chapel,96);
});

test('repeated festival sites obey each transactional triangle limit', () => {
  const tile={...island,buildings:Array.from({length:80},(_,id)=>({...b,id,name:point.name}))};
  for(const [quality,{limit}] of Object.entries(PRESETS)){
    const result=build(tile,{quality});
    assert.equal(result.data.counts.imperio+result.data.omitted,80);
    assert.ok(result.meshes[0].indices.length/3<=limit);
  }
});
