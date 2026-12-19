import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { belaVistaRoof } from '../../client/buildings/bela-vista.js';
import { FLAT_DECK_END, FLAT_DECK_FIRST, FLAT_MINERAL_FIRST, flatRoofDetail } from '../../client/buildings/flat-roofs.js';
import { cleanRing, containsPoint } from '../../client/buildings/polygon.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { building } from './fixture.js';
import { round56Build } from './round56-control.mjs';

const isDeck = value => value >= FLAT_DECK_FIRST && value < FLAT_DECK_END;
const blocks = new Set(['stair','lift','tank','antenna','solar','drain','ac','dish']);
const northWing = [
  [0,0],[72,0],[72,35],[54,35],[54,17],[18,17],[18,35],[0,35],
];
const source = building({
  id: 57, flags:0, levels:4, height:13, roofHeight:0, roofShape:ROOF.FLAT,
  style:STYLE.ALGARVE, material:MAT.PLASTER, archetype:ARCH.MODERN_APARTMENT,
  tags:{building:'apartments',start_date:'1974'}, ring:Float32Array.from(northWing.flat()),
});

test('flat roof tier and material selection is deterministic and excludes protected and pitched records', () => {
  const geometry = {ring:northWing,ground:20,top:33,roofShape:ROOF.FLAT,
    finish:{arch:source.archetype,material:source.material,style:source.style}};
  const southern = flatRoofDetail(source,geometry,ZONE.MAINLAND,'high');
  assert.ok(isDeck(southern.code));
  assert.ok(southern.code<FLAT_MINERAL_FIRST);
  assert.ok(southern.apartment && southern.sunny && !southern.gravel);
  assert.deepEqual(southern,flatRoofDetail(source,geometry,ZONE.MAINLAND,'high'));
  for (const tier of ['low','medium']) assert.equal(flatRoofDetail(source,geometry,0,tier),undefined);
  for (const patch of [{ flags:BF.HISTORIC },{ flags:BF.LANDMARK },{ tags:{heritage:'2'} },{ flags:BF.PART }])
    assert.equal(flatRoofDetail({...source,...patch},geometry,0,'ultra'),undefined);
  assert.equal(flatRoofDetail(source,{...geometry,roofShape:ROOF.GABLED},0,'ultra'),undefined);
  const house = {...source,archetype:ARCH.TERRACED_HOUSE,tags:{building:'house'}};
  const terrace = {...geometry,finish:{...geometry.finish,arch:house.archetype}};
  const white = flatRoofDetail(house,terrace,0,'ultra');
  assert.ok(isDeck(white.code) && white.code>=FLAT_MINERAL_FIRST && !white.apartment);
  const northern = {...geometry,finish:{...geometry.finish,style:STYLE.PORTO_MODERN}};
  const surfaces = Array.from({length:64},(_,i)=>flatRoofDetail({...source,id:i+1},northern,0,'high'));
  assert.ok(surfaces.some(s=>s.gravel));
  assert.ok(surfaces.some(s=>!s.gravel));
});

test('concave apartment roofs retain their batch and support every fitting on the deck at L0 and L1', () => {
  for (const level of [0,1]) {
    const tile = { zone:0, level, size:level ? 2048 : 512, buildings:[source] };
    const opts = { detail:level ? 0 : 1, infillPlan:[], residentRoofscape:true, modernPolish:false };
    for (const quality of ['low','medium']) {
      const settings = { ...opts,quality };
      assert.deepEqual(buildBuildings(tile,settings),round56Build(tile,settings),quality);
    }
    for (const quality of ['high','ultra']) {
      const fixtures = [];
      const settings = { ...opts,quality };
      const baseline = round56Build(tile,settings);
      const meshes = buildBuildings(tile,{...settings,onResidentRoof(_building,plan,range) {
        fixtures.push({kind:plan.kind,...range});
      }});
      assert.deepEqual(meshes,buildBuildings(tile,settings));
      assert.deepEqual(meshes.map(m=>m.key),baseline.map(m=>m.key));
      const flat = meshes.find(m=>m.key==='bld.roof.flat');
      const deck = flat.attrs.aRoofFinish.array.findIndex(isDeck);
      assert.ok(deck>=0);
      const deckZ = flat.positions[deck*3+1];
      assert.ok(deckZ>=32 && deckZ<32.8);
      assert.ok(flat.positions.some((value,i)=>i%3===1 && value>33.08 && value<33.11),'coping rests at roof edge');
      assert.deepEqual(new Set(fixtures.map(p=>p.kind)),blocks);
      for (const {kind,key,first,end} of fixtures) {
        assert.equal(key,'bld.roof.flat');
        const vertices=flat.indices.subarray(first,end);
        const bottom=Math.min(...Array.from(vertices,v=>flat.positions[v*3+1]));
        assert.ok(Math.abs(bottom-deckZ-(kind==='drain' ? .024 : 0))<.001,kind);
        assert.ok(vertices.every(v=>containsPoint(northWing,flat.positions[v*3],-flat.positions[v*3+2])),kind);
      }
    }
  }
});

onlyWithBake('Bela Vista courtyard blocks receive their own fixtures through the live L0 and compact workers', async t => {
  const { lat, lon } = JSON.parse(readFileSync(new URL(
    '../../tools/qa/cameras/buildings-sample-r49.json',import.meta.url)))[1];
  const eye = project(0,lon,lat);
  for (const level of [0,1]) {
    const [x,y] = tileOf(level,...eye);
    const key = `0/${level}/${x}/${y}`;
    const tile = decodeTile(gunzipSync(readFileSync(new URL(
      `../../data/tiles-v10/${key}.bin.gz`,import.meta.url))));
    for (const quality of ['high','ultra']) await buildTilePayload({
      zone:0,x,y,level,key,quality,distance:level ? 800 : 0,facadeEye:eye,pluginIds:[],
    },tile,{
      ground:{ buildTerrain:()=>[] },
      buildings:{ buildBuildings(input,opts) {
        const estates = new Map();
        for (const b of input.buildings) {
          const ring=cleanRing(b.ring);
          const holes=b.holes?.map(cleanRing).filter(Boolean) ?? [];
          if (ring && belaVistaRoof(b,{ring,holes},input)!==undefined) estates.set(b.id,new Set());
        }
        assert.ok(estates.size>=2,key);
        const control = round56Build(input,opts);
        const candidate = buildBuildings(input,{...opts,onResidentRoof(b,p,range) {
          if (!estates.has(b.id)) return;
          assert.equal(range.key,'bld.roof.flat');
          estates.get(b.id).add(p.kind);
        }});
        assert.deepEqual(candidate.map(m=>m.key),control.map(m=>m.key),key);
        for (const [id,kinds] of estates) assert.deepEqual(kinds,blocks,String(id));
        const flat=candidate.find(m=>m.key==='bld.roof.flat');
        const before=control.find(m=>m.key==='bld.roof.flat');
        assert.ok(flat.attrs.aRoofFinish.array.some(isDeck));
        t.diagnostic(`${quality} ${key}: ${estates.size} courtyard blocks, ${before.indices.length/3} -> ${flat.indices.length/3} roof triangles, ${candidate.length} groups`);
        return candidate;
      } },
    });
  }
});
