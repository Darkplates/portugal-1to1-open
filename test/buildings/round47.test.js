import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { belaVistaPaint, BELA_VISTA_COMPACT, BELA_VISTA_PROFILE } from '../../client/buildings/bela-vista.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { compactVillageSlope, villageRoofFinish, villageRoofShape } from '../../client/buildings/village-roofs.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sizes } from './fixture.js';
import { round24Sources } from './round24-scene.mjs';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

// These recorded geometry pins predate wall clutter (a High/Ultra detail-2 feature with its own
// budget, covered by wall-clutter.test.js), so they build with clutter off.
globalThis.PORTUGAL_WALL_CLUTTER = 0;
// Wall trim (wall-trim.js, covered by wall-trim.test.js) is likewise a later High/Ultra detail-2 pass.
globalThis.PORTUGAL_WALL_TRIM = 0;

const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const views=json('../../tools/qa/cameras/buildings-sample-r47.json');
const prior=json('../../tools/qa/cameras/buildings-sample-r46.json');
const olhao=json('../../tools/qa/cameras/buildings-sample-r39.json').find(p=>p.name==='olhao-resident-roofs');
const tileAt=(zone,level,x,y)=>decodeTile(gunzipSync(readFileSync(new URL(
  `../../data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`,import.meta.url))));
const estate=[384409350,384409353,384409348,384409354,384409339,384409297];

test('ordinary roof choice is stable, region-weighted and leaves surveyed roof inputs intact',()=>{
  const b={id:48,archetype:ARCH.DETACHED_HOUSE,levels:1,flags:BF.HEIGHT_ESTIMATED,roofColor:-1,
    roofHeight:1.55,roofDirection:-1,tags:{building:'house'}};
  const g={finish:{style:STYLE.TRAS_OS_MONTES},roofShape:ROOF.GABLED,pitch:{},
    holes:[],area:83,top:6.5,eave:5};
  assert.deepEqual(villageRoofFinish(b,g),villageRoofFinish({...b},g));
  assert.equal(villageRoofFinish({...b,tags:{'roof:material':'fibre_cement'}},g).fibre,true);
  assert.equal(villageRoofFinish({...b,tags:{'roof:material':'slate'}},g).slate,true);
  for (const attrs of [{roofColor:0x5d747d},{flags:BF.HISTORIC},{landmark:3},{tags:{'roof:material':'copper'}}])
    assert.equal(villageRoofFinish({...b,...attrs},g),undefined);
  for (const attrs of [{roofColor:0x5d747d},{roofDirection:63},{tags:{'roof:shape':'hipped'}},{tags:{'roof:height':'2'}}])
    assert.equal(villageRoofShape({...b,...attrs},ROOF.HIPPED,STYLE.MINHO_GRANITE),ROOF.HIPPED);
  const sample=Array.from({length:200},(_,id)=>({...b,id}));
  for (const [style,expected] of [[STYLE.MINHO_GRANITE,ROOF.GABLED],[STYLE.MADEIRA,ROOF.HIPPED]]) {
    const count=sample.filter(b=>villageRoofShape(b,ROOF.GABLED,style)===expected).length;
    assert.ok(count>130 && count<170,style);
  }
  const finishes=sample.map(b=>villageRoofFinish(b,g));
  assert.ok(new Set(finishes.map(x=>x.color)).size>=9);
  assert.ok(finishes.some(x=>x.fibre) && finishes.some(x=>x.slate));
  const deck=villageRoofFinish(b,{...g,pitch:null,roofShape:ROOF.FLAT,finish:{style:STYLE.ALGARVE}});
  assert.equal(deck.terrace,true);
  assert.ok((deck.color>>16)>224 && ((deck.color>>8)&255)>220);
  assert.deepEqual(villageRoofFinish(b,{...g,pitch:null},true),villageRoofFinish(b,g));
  assert.equal(villageRoofFinish({...b,roofHeight:0},{...g,pitch:null},true),undefined);
});

test('compact roof colouring has no moss on the south slope',()=>{
  const points=[[1,1,7],[2,1,5],[1,2,5]];
  const shade=(wet,nz)=>{
    const mesh={colors:new Uint8Array(9).fill(64)};
    compactVillageSlope(mesh,0,points,nz,{top:7,eave:5},{wet});
    return [...mesh.colors];
  };
  assert.deepEqual(shade(true,.44),shade(false,.44));
  assert.deepEqual(shade(true,-.44).slice(0,3),shade(false,-.44).slice(0,3));
  assert.notDeepEqual(shade(true,-.44).slice(3),shade(false,-.44).slice(3));
});

onlyWithBake('Bela Vista marks the six mapped estate footprints and respects authored paint',()=>{
  const tile=tileAt(0,0,-126,-248);
  const all=tile.buildings.filter(b=>estate.includes(b.id));
  assert.equal(all.length,estate.length);
  const color=(b,t=tile)=>belaVistaPaint(b,{
    ring:Array.from({length:b.ring.length/2},(_,i)=>[b.ring[i*2],b.ring[i*2+1]]),
    area:800,finish:{arch:b.archetype,material:MAT.PLASTER},
  },t);
  assert.ok(new Set(all.map(b=>color(b))).size>=4);
  assert.ok(all.every(b=>color(b)!==undefined && color({...b,facadeColor:0x807080})===undefined));
  assert.ok(all.every(b=>color(b,{...tile,originY:tile.originY+1024})===undefined));
});

onlyWithBake('the 16 poses retain Round 46 and real worker owners stay within R46 geometry budgets',async t=>{
  assert.deepEqual(views.slice(0,prior.length),prior);
  assert.equal(views.length,prior.length+2);
  const archive=JSON.parse(gunzipSync(readFileSync(new URL('./r47/round46-source.json.gz',import.meta.url))));
  const links=round24Sources(file=>archive[file],46);
  const {buildBuildings:before}=await import(links.previous('build.js'));
  links.deregister();
  const estateArchive=JSON.parse(gunzipSync(readFileSync(new URL('./r51/round50-source.json.gz',import.meta.url))));
  const estateLinks=round24Sources(file=>estateArchive[file],50);
  const {buildBuildings:approvedEstate}=await import(estateLinks.previous('build.js'));
  estateLinks.deregister();
  for (const pose of [...views,olhao]) {
    const zone=zoneForLonLat(pose.lon,pose.lat),eye=project(zone,pose.lon,pose.lat);
    for (const level of [0,1]) {
      const bela=pose.name==='setubal-bela-vista-estate-street';
      const [x,y]=bela ? level===0 ? [-126,-248] : [-32,-62] : tileOf(level,...eye);
      const tile=tileAt(zone,level,x,y);
      const [a,b]=tileOf(0,...eye);
      if (!level && pose.name.endsWith('-street')) {
        const owner=bela ? tileAt(zone,0,a,b) : tile;
        const grade=terrainSampler(owner)(eye[0]-owner.originX,eye[1]-owner.originY);
        assert.ok(Math.abs(pose.h-grade-1.7)<.03,pose.name);
      }
      const key=[zone,level,x,y].join('/');
      await buildTilePayload({zone,level,x,y,key,quality:'high',distance:level?800:0,facadeEye:eye,pluginIds:['landscape']},
        tile,{styleRuralBuildings,ground:{buildTerrain:()=>[]},buildings:{buildBuildings(input,opts){
          // Round 47 compares its roof pass against the old geometry budget.
          const historical={...opts,nearWindowReveals:false,roofDetail:false}; // Rounds 58-59 roof detail is High-tier extra (2x policy)
          const meshes=(bela ? approvedEstate : buildBuildings)(input,historical),control=before(input,historical);
          const a=sizes(meshes), b=sizes(control);
          t.diagnostic(pose.name+' '+key+' '+JSON.stringify({before:b,after:a}));
          assert.ok(a.groups<=b.groups,pose.name+' '+key+' draw groups');
          assert.ok(a.triangles<=b.triangles*1.1,pose.name+' '+key+' triangles');
          assert.ok(a.bytes<=b.bytes*1.1,pose.name+' '+key+' transfer');
          if (bela) {
            const facade=meshes.find(m=>m.key===(level?'bld.facade.far':'bld.facade'));
            const words=facade.attrs[level?'aBldLightGrid':'aAppearance'].array;
            assert.ok(words.some((word,i)=>level
              ? i%4===1 && (word>>>10)===BELA_VISTA_COMPACT
              : i%4===0 && (word&BELA_VISTA_PROFILE)!==0));
          }
          return meshes;
        }}});
    }
  }
});

test('720p readbacks show strong roof and island signals in actual worker representations',()=>{
  const main=json('./r47/readback.json');
  const compact=json('./r47/readback-compact.json');
  for (const pose of [...views,olhao]) assert.ok(main[pose.name],pose.name);
  for (const name of ['feitosa-roofscape-150m','olhao-resident-roofs','montesinho-150m']) {
    assert.ok(main[name].roofMoreThan20>4000,name);
    assert.ok(compact[name].roofMoreThan20>1000,name);
  }
  for (const name of ['setubal-bela-vista-estate-street','sete-cidades-street','curral-freiras-street'])
    assert.ok(main[name].changedSurfaces['32']>1000,name);
});

test('paired 1440p detailed and compact runs use the allowed draw and p95 budgets',()=>{
  for (const file of ['gpu','gpu-compact']) {
    const report=json(`./r47/${file}.json`);
    assert.ok(Object.keys(report).length>=7);
    for (const [name,{baseline,candidate,deltaP95}] of Object.entries(report)) {
      assert.equal(baseline.frames,120,name);
      assert.equal(candidate.frames,120,name);
      assert.ok(candidate.draws<=baseline.draws,name);
      assert.equal(deltaP95,Number((candidate.p95-baseline.p95).toFixed(4)),name);
      assert.ok(deltaP95<=.4,name);
    }
  }
});
