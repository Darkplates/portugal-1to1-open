import test from 'node:test';
import assert from 'node:assert/strict';
import { ARCH, AREA, BF, MAT, PT, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { build } from '../../client/heritage/build.js';
import { exposedGranite } from '../../client/heritage/granite.js';
import { Batch } from '../../client/heritage/geometry.js';
import { approach, precinctCross } from '../../client/heritage/approach.js';
import { frame, paletteAt, roadIndex } from '../../client/heritage/site.js';
import { waterwork } from '../../client/heritage/waterworks.js';
import { WATER } from '../../client/heritage/precinct-sites.js';
import { drinkingWater } from '../../client/props/street-survey.js';

const terrain = {n:2,heights:[0,0,0,0]};
const tile = {mock:true, zone:0, size:20, terrain};
const f = {...frame(10,10,1,0),width:10};
const palette = paletteAt({},10,10,0,STYLE.MINHO_GRANITE);

test('OSM finish precedes age and seeded northern parish mix', () => {
  for (const key of ['building:material','building:wall','wall:material','wall']) {
    assert.ok(exposedGranite({tags:{[key]:'granite'}},32,65535));
    assert.ok(!exposedGranite({tags:{[key]:'lime'},flags:BF.HISTORIC},900,0));
  }
  assert.ok(exposedGranite({material:MAT.STONE},32,65535));
  assert.ok(!exposedGranite({material:MAT.PLASTER},932,0));
  const count = (area, tags) => Array.from({length:2048},(_,id)=>
    exposedGranite({id,tags},area,hash32(id))).filter(Boolean).length;
  const mixed = (count(100)+count(450))/4096;
  assert.ok(mixed>.46 && mixed<.57);
  assert.ok(count(500,{start_date:'1778'})>1700);
  assert.ok(count(500,{start_date:'1982'})<500);
  assert.equal(count(500,{start_date:'C18'}),count(500,{start_date:'1778'}));
});

test('historic taps and wash basins use positive evidence and respect Props and landmarks', () => {
  const point = {id:123,x:10,y:10,z:0,kind:PT.POI_OTHER};
  const emit = (tags,others=[]) => build({...tile,points:[{...point,tags},...others]});
  const wash = {amenity:'lavoir'}, tap = {amenity:'drinking_water',historic:'yes'};
  assert.deepEqual(emit(wash),emit(wash));
  assert.equal(emit(wash).data.counts.washhouse,1);
  assert.equal(emit(tap).data.counts.fontanario,1);
  for (const tags of [{amenity:'fountain'},{amenity:'drinking_water'},{...tap,historic:'no'},
      {...wash,access:'private'}, {name:'Lavadouro'}]) assert.deepEqual(emit(tags),{});
  assert.deepEqual(emit(tap,[{...point,kind:PT.FOUNTAIN}]),{});
  for (const [id] of Object.values(WATER).flat()) assert.ok(!drinkingWater.has(id));
  const batch = new Batch();
  waterwork(batch,tile,{...point,wash:true,b:{flags:BF.LANDMARK,archetype:ARCH.ROOF_ONLY}},roadIndex([]));
  assert.equal(batch.triangles,0);
});

test('a mapped cross must face the portal, clear the street and have no existing model', () => {
  function count(x,y,points=[],roads=[]) {
    const b = new Batch();
    precinctCross(b,{...tile,points},f,x,y,palette,roadIndex(roads));
    return b.triangles;
  }
  assert.equal(count(10,4),72);
  assert.equal(count(10,4,[{kind:PT.CROSS,x:11,y:4}]),0);
  assert.equal(count(10,12),0);
  assert.equal(count(18,4),0);
  assert.equal(count(10,4,[],[{cls:1,width:3,pts:[2,4,18,4]}]),0);
});

test('stone risers follow a moderate frontage drop only on a mapped square', () => {
  const b = new Batch(), t = {...tile,terrain:{n:2,heights:[-1.6,-1.6,1.6,1.6]}};
  approach(b,t,f,0,2,palette);
  assert.equal(b.triangles,0);
  approach(b,{...t,areas:[{cls:AREA.PLAZA,rings:[[2,3,18,3,18,13,2,13]]}]},f,0,2,palette);
  assert.ok(b.triangles>58);
  assert.ok(b.positions.every(Number.isFinite));
});
