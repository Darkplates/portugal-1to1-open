import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { HOME, regionalHomeSurface } from '../../client/buildings/regional-homes.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { terrainSampler } from '../../client/ground/terrain.js';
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

const poses=JSON.parse(readFileSync(new URL('../../tools/qa/cameras/buildings-sample-r46.json',import.meta.url)));
const tileAt=(zone,level,x,y)=>decodeTile(gunzipSync(readFileSync(new URL(
  `../../data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`,import.meta.url))));

test('ordinary homes deterministically pick era and regional palettes while preserving authored finishes',()=>{
  const building={id:9478965101,levels:2,material:MAT.AUTO,tags:{building:'detached',start_date:'1980'}};
  const finish={arch:ARCH.DETACHED_HOUSE,material:MAT.PLASTER,style:STYLE.MINHO_GRANITE};
  const geometry={finish,area:90,eave:6,ground:0,roofShape:ROOF.HIPPED,
    ring:[[0,0],[15,0],[15,6],[0,6]]};
  const choose=(attrs,style=STYLE.MINHO_GRANITE,zone=ZONE.MAINLAND,surface={}) =>
    regionalHomeSurface({...building,...attrs},{...geometry,finish:{...finish,...surface,style}},zone);
  const maison=choose({});
  assert.equal(maison.family,HOME.maison);
  assert.deepEqual(choose({}),maison);
  assert.equal(choose({tags:{building:'house',start_date:'1900'}}).family,HOME.granite);
  assert.deepEqual(choose({material:MAT.GRANITE}),{family:HOME.granite,color:undefined});
  assert.deepEqual(choose({material:MAT.SCHIST},STYLE.BEIRA_SCHIST),{family:HOME.inland,color:undefined});
  assert.equal(choose({levels:1,tags:{building:'farmhouse'}},STYLE.ALENTEJO_WHITE).family,HOME.monte);
  assert.equal(choose({},STYLE.ALGARVE).family,HOME.algarve);
  assert.equal(choose({},STYLE.MADEIRA,ZONE.MADEIRA).family,HOME.lime);
  assert.equal(choose({},STYLE.AZORES,ZONE.AZORES_E).family,HOME.azores);
  assert.equal(choose({},STYLE.AZORES),undefined);
  for (const attrs of [{flags:BF.LANDMARK},{flags:BF.HISTORIC},{facadeColor:0x9a6f1a},{material:MAT.AZULEJO},
    {levels:5},{minHeight:1},{tags:{building:'retail'}},{tags:{historic:'manor'}}])
    assert.equal(choose(attrs),undefined,JSON.stringify(attrs));
  assert.equal(choose({},STYLE.MINHO_GRANITE,0,{arch:ARCH.MODERN_APARTMENT}),undefined);
  assert.equal(choose({},STYLE.MINHO_GRANITE,0,{rowPaint:{}}),undefined);
});

onlyWithBake('real tile workers use regional home codes without changing review cell geometry budgets',async t=>{
  const archive=JSON.parse(gunzipSync(readFileSync(new URL('./r46/round45-source.json.gz',import.meta.url))));
  const links=round24Sources(file=>archive[file],45);
  const {buildBuildings:before}=await import(links.previous('build.js'));
  links.deregister();
  for (const pose of poses.filter(p=>p.name.endsWith('-street'))) {
    const zone=zoneForLonLat(pose.lon,pose.lat),eye=project(zone,pose.lon,pose.lat);
    for (const level of [0,1]) {
      const [x,y]=tileOf(level,...eye);
      const tile=tileAt(zone,level,x,y);
      if (level===0) {
        const terrain=terrainSampler(tile)(eye[0]-tile.originX,eye[1]-tile.originY);
        assert.ok(Math.abs(pose.h-terrain-1.7)<.03,pose.name);
      }
      const key=[zone,level,x,y].join('/');
      await buildTilePayload({zone,x,y,level,key,quality:'high',distance:level?800:0,facadeEye:eye,pluginIds:[]},
        tile,{ground:{buildTerrain:()=>[]},buildings:{buildBuildings(input,opts){
          // Measure the Round 46 home surfaces with the original opening plan.
          const current=buildBuildings(input,{...opts,villageRoofs:false,nearWindowReveals:false,roofDetail:false}),control=before(input,opts);
          const budget=sizes(current);
          assert.deepEqual(budget,sizes(control),pose.name);
          for (const [index,part] of current.entries()) {
            assert.equal(part.key,control[index].key,pose.name);
            assert.deepEqual(part.positions,control[index].positions,pose.name);
            assert.deepEqual(part.indices,control[index].indices,pose.name);
          }
          const part=current.find(p=>p.key===(level?'bld.facade.far':'bld.facade'));
          const attribute = level ? 'aBldLightGrid' : 'aStyle';
          const code = part.attrs[attribute].array;
          const original = control.find(p=>p.key===part.key).attrs[attribute].array;
          const marked = code.reduce((count,n,i)=>count+Number((!level || i%4===1) && n!==original[i]),0);
          assert.ok(marked>0,pose.name+' L'+level+' must carry regional home codes');
          t.diagnostic(pose.name+' L'+level+' changed facade vertices '+marked+' '+JSON.stringify(budget));
          return current;
        }}});
    }
  }
});

test('real-worker readbacks show the regional facades at street level and 150 m without changing roof pixels',()=>{
  const report=JSON.parse(readFileSync(new URL('./r46/readback.json',import.meta.url)));
  assert.deepEqual(Object.keys(report).sort(),poses.map(p=>p.name).sort());
  for (const pose of poses) {
    const result=report[pose.name];
    assert.ok(result.moreThan20>0,pose.name);
    assert.equal(result.roofChanged,0,pose.name);
    assert.deepEqual(Object.keys(result.changedSurfaces),['32'],pose.name);
  }
});

test('paired 1440p detailed and compact runs keep the production draw and p95 budgets',()=>{
  for (const file of ['gpu','gpu-compact']) {
    const report=JSON.parse(readFileSync(new URL(`./r46/${file}.json`,import.meta.url)));
    assert.equal(Object.keys(report).length,7);
    for (const [name,{baseline,candidate,deltaP95}] of Object.entries(report)) {
      assert.equal(baseline.frames,120,name);
      assert.equal(candidate.frames,120,name);
      assert.equal(candidate.draws,baseline.draws,name);
      assert.equal(deltaP95,Number((candidate.p95-baseline.p95).toFixed(4)),name);
      assert.ok(deltaP95<=.4,name);
    }
  }
});
