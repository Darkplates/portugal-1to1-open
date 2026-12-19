import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { REGIONAL_SUBURBAN as REGION, regionalApartmentSurface, regionalSuburbanWord } from '../../client/buildings/suburban-surfaces.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { ARCH, MAT, STYLE, ZONE } from '../../shared/enums.js';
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

const json = path => JSON.parse(readFileSync(new URL(path,import.meta.url)));
const poses = json('../../tools/qa/cameras/buildings-sample-r45.json');
const prior = json('../../tools/qa/cameras/buildings-sample-r44.json');
const regions = [REGION.coastal,REGION.tagus,REGION.granite,REGION.tagus,REGION.coastal,REGION.granite,REGION.granite];
const tileAt = (zone,level,x,y) => decodeTile(gunzipSync(readFileSync(new URL(
  `../../data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`,import.meta.url))));
const choose = (style,id,extra={},finish={},zone=ZONE.MAINLAND,era=0) => regionalApartmentSurface(
  {id,levels:4,tags:{building:'apartments',start_date:'1974'},...extra},
  {arch:ARCH.MODERN_APARTMENT,material:MAT.PLASTER,style,...finish},zone,era,410);
const luma = rgb => [.2126,.7152,.0722].reduce((sum,weight,i) =>
  sum + weight * (rgb >> (16-8*i) & 255),0);

test('coastal whitewash is the brightest stock palette and municipal refinements preserve authored finishes', () => {
  const styles=[[STYLE.BEIRA_GRANITE,0],[STYLE.ALENTEJO_WHITE,0],[STYLE.CENTRO_LITORAL,0],
    [STYLE.OESTE_RIBATEJO,0],[STYLE.MADEIRA,1],[STYLE.AZORES,4]];
  for(let id=1;id<=64;id++) for (const era of [0,1]){
    const south=choose(STYLE.ALGARVE,id,{},{},0,era);
    for (const [style,zone] of styles) assert.ok(luma(south.color)>luma(choose(style,id,{},{},zone,era).color));
    assert.deepEqual(choose(STYLE.ALGARVE,id,{},{},0,era),south);
  }
  const castle={caop:{municipalityCode:'0502'}};
  const sado={caop:{municipalityCode:'1512'}};
  for(const [extra,family,mode] of [[castle,REGION.granite,3],[sado,REGION.tagus,2],[{},REGION.alentejo,1]]){
    const surface=choose(STYLE.ALENTEJO_WHITE,89,extra);
    assert.equal(surface.family,family);
    assert.equal(surface.mode,mode);
    assert.equal(choose(STYLE.ALENTEJO_WHITE,89,{...extra,facadeColor:0x9c5e40}),undefined);
    assert.equal(choose(STYLE.ALENTEJO_WHITE,89,{...extra,material:MAT.GRANITE}),undefined);
  }
  assert.ok(choose(STYLE.CENTRO_LITORAL,79,{}, {appearance:[0,0,6144,0]}));
  assert.equal(choose(STYLE.CENTRO_LITORAL,79,{}, {appearance:[0,0,6147,3]}),undefined);
  assert.equal(choose(STYLE.LISBOA_MODERN,89),undefined);
  assert.ok(regionalSuburbanWord(REGION.tagus,true)*1024+1023<32768);
});

onlyWithBake('real level-one workers restore the regional family without administrative tile tags',async()=>{
  for (const [pose,family] of [[poses[8],REGION.granite],[poses[9],REGION.tagus]]){
    const eye=project(0,pose.lon,pose.lat),[x,y]=tileOf(1,...eye);
    const tile=tileAt(0,1,x,y);
    assert.ok(tile.buildings.every(building=>!building.caop?.municipalityCode));
    await buildTilePayload({zone:0,x,y,level:1,key:[0,1,x,y].join('/'),quality:'high',distance:800,facadeEye:eye,pluginIds:[]},
      tile,{ground:{buildTerrain:()=>[]},buildings:{buildBuildings(input,opts){
        assert.equal(opts.detail,0);
        const parts=buildBuildings(input,opts);
        const words=parts.find(part=>part.key==='bld.facade.far').attrs.aBldLightGrid.array;
        assert.ok(words.some((word,i)=>i%4===1 && word<32768 &&
          Math.floor(word/2048)===regionalSuburbanWord(family,false)/2),pose.name);
        return parts;
      }}});
  }
});

onlyWithBake('review inputs retain their street poses and audit town cells carry regional facade data within the old geometry budget',async t=>{
  assert.deepEqual(poses.slice(0,6),prior.filter(pose=>pose.name.endsWith('-street')));
  const archive=JSON.parse(gunzipSync(readFileSync(new URL('./r45/round44-source.json.gz',import.meta.url))));
  const links=round24Sources(file=>archive[file],44);
  const {buildBuildings: before}=await import(links.previous('build.js'));
  links.deregister();
  for (const [index,pose] of poses.entries()){
    const zone=zoneForLonLat(pose.lon,pose.lat),eye=project(zone,pose.lon,pose.lat),[x,y]=tileOf(0,...eye);
    const tile=tileAt(zone,0,x,y);
    const grade=terrainSampler(tile)(eye[0]-tile.originX,eye[1]-tile.originY);
    assert.ok(Math.abs(pose.h-grade-1.7)<.03,pose.name);
    const request={zone,x,y,level:0,key:[zone,0,x,y].join('/'),quality:'high',distance:0,facadeEye:eye,pluginIds:[]};
    await buildTilePayload(request,tile,{ground:{buildTerrain:()=>[]},buildings:{buildBuildings(input,opts){
      // Measure the Round 45 facade recipe independently of later apertures.
      const current=buildBuildings(input,{...opts,villageRoofs:false,nearWindowReveals:false,roofDetail:false}),control=before(input,opts);
      assert.deepEqual(sizes(current),sizes(control),pose.name);
      if (index>=6) {
        const mesh=buildBuildings(input,{...opts,detail:0}).find(part=>part.key==='bld.facade.far');
        const family=regions[index-6];
        const marked=mesh.attrs.aBldLightGrid.array.filter((word,i)=>i%4===1 && word<32768 &&
          Math.floor(word/2048)===regionalSuburbanWord(family,false)/2).length;
        assert.ok(marked>0,pose.name);
        t.diagnostic(pose.name+': '+marked+' compact facade vertices');
      }
      return current;
    }}});
  }
});

test('recorded 720p street comparisons keep roofs and show the three repaired and seven audited facades',()=>{
  const views=json('./r45/readback.json');
  assert.deepEqual(Object.keys(views).sort(),poses.map(p=>p.name).sort());
  for(const [index,pose] of poses.entries()){
    const result=views[pose.name];
    assert.equal(result.roofChanged,0,pose.name);
    if ([0,3,4].includes(index) || index>=6) {
      assert.ok(result.moreThan20>0,pose.name);
      assert.deepEqual(Object.keys(result.changedSurfaces),['32'],pose.name);
    }
  }
  const colour=json('./r45/colour-rois.json');
  assert.ok(colour.portimaoBase.luma[1]-colour.portimaoBase.luma[0]>75);
  assert.ok(colour.portimaoBlind.luma[1]-colour.portimaoBlind.luma[0]>25);
  assert.ok(colour.viseuWindow.luma[1]-colour.viseuWindow.luma[0]>5);
  assert.ok(colour.bejaGroundWindow.red[0]>900);
  assert.equal(colour.bejaGroundWindow.red[1],0);
  assert.ok(colour.bejaAllOpenings.red[1]<colour.bejaAllOpenings.red[0]*.15);
});

test('the 1440p detailed and compact profiles remain within the Round 44 draw and p95 budgets',()=>{
  for(const profile of ['gpu','gpu-compact']){
    const views=json('./r45/'+profile+'.json');
    assert.ok(Object.keys(views).length>=6);
    for(const [view,{baseline,candidate,deltaP95}] of Object.entries(views)){
      assert.equal(baseline.frames,120,view);
      assert.equal(candidate.frames,120,view);
      assert.equal(candidate.draws,baseline.draws,view);
      assert.ok(deltaP95<=.4,view+' '+profile+': '+deltaP95);
      assert.equal(deltaP95,Number((candidate.p95-baseline.p95).toFixed(4)),view);
    }
  }
});
