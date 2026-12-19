import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { regionalApartmentSurface, regionalSuburbanWord, REGIONAL_SUBURBAN as REGION } from '../../client/buildings/suburban-surfaces.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { ARCH, MAT, STYLE, ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sizes } from './fixture.js';

const json = path => JSON.parse(readFileSync(new URL(path,import.meta.url)));
const cameras = json('../../tools/qa/cameras/buildings-sample-r44.json');
const tileAt = (zone,level,x,y) => decodeTile(gunzipSync(readFileSync(new URL(
  '../../data/tiles-v10/'+zone+'/'+level+'/'+x+'/'+y+'.bin.gz',import.meta.url))));
const selection = (overrides={},finish={},zone=ZONE.MAINLAND,era=0,altitude=680) => regionalApartmentSurface(
  {id:71,levels:4,tags:{building:'apartments',start_date:'1974'},...overrides},
  {arch:ARCH.MODERN_APARTMENT,material:MAT.PLASTER,style:STYLE.BEIRA_GRANITE,...finish},zone,era,altitude);

test('substrate, protected finish and era constrain each regional apartment palette', () => {
  const cases=[
    [STYLE.BEIRA_GRANITE,0,REGION.granite],[STYLE.TRAS_OS_MONTES,0,REGION.granite],
    [STYLE.ALENTEJO_WHITE,0,REGION.alentejo],[STYLE.EVORA_HISTORIC,0,REGION.alentejo],
    [STYLE.ALGARVE,0,REGION.algarve],[STYLE.MADEIRA,1,REGION.madeira],[STYLE.AZORES,4,REGION.azores],
  ];
  for (const [style,zone,family] of cases) {
    const early=selection({},{style},zone,0);
    const late=selection({tags:{building:'apartments',start_date:'1988'}},{style},zone,1);
    assert.equal(early.family,family);
    assert.equal(late.family,family);
    assert.notEqual(early.color,late.color);
    assert.deepEqual(selection({},{style},zone,0),early);
    assert.ok(early.mode!==2 || family===REGION.granite);
    assert.equal(selection({},{style},zone===0 ? 1 : 0),undefined);
  }
  assert.equal(selection().mode,2);
  assert.equal(selection({},{},0,0,609).mode,1);
  assert.equal(selection({levels:5},{style:STYLE.ALENTEJO_WHITE}),undefined);
  assert.ok(selection({levels:3},{style:STYLE.ALENTEJO_WHITE}));
  assert.equal(selection({tags:{start_date:'2006',building:'apartments'}}),undefined);
  assert.equal(selection({tags:{start_date:'1949',building:'apartments'}}),undefined);
  assert.equal(selection({facadeColor:0x859e36}),undefined);
  assert.equal(selection({material:MAT.GRANITE}),undefined);
  assert.equal(selection({},{appearance:[0,0,3,7]}),undefined);
  assert.equal(selection({},{regionalProtectedVariant:'island-town'}),undefined);
  assert.equal(selection({},{style:STYLE.LISBOA_MODERN}),undefined);
  assert.equal(selection({},{style:STYLE.PORTO_MODERN}),undefined);
  for (const region of Object.values(REGION)) {
    assert.ok(regionalSuburbanWord(region,false)>=16);
    assert.ok(regionalSuburbanWord(region,true)<32);
  }
});

onlyWithBake('all twelve cameras are terrain-checked and both real worker detail levels carry the style',async t=>{
  assert.equal(cameras.length,12);
  for(const [index,pose] of cameras.entries()){
    const zone=zoneForLonLat(pose.lon,pose.lat),eye=project(zone,pose.lon,pose.lat);
    const [x,y]=tileOf(0,...eye),tile=tileAt(zone,0,x,y);
    const grade=terrainSampler(tile)(eye[0]-tile.originX,eye[1]-tile.originY);
    assert.ok(Math.abs(pose.h-grade-(index%2 ? 60 : 1.7))<.035,pose.name);
    if (index%2) continue;
    for(const level of [0,1]){
      const [cx,cy]=tileOf(level,...eye),input=level===0 ? tile : tileAt(zone,level,cx,cy);
      const request={zone,x:cx,y:cy,level,key:[zone,level,cx,cy].join('/'),
        quality:'high',distance:0,facadeEye:eye,pluginIds:[]};
      await buildTilePayload(request,input,{ground:{buildTerrain:()=>[]},buildings:{buildBuildings(input,opts){
        assert.equal(opts.detail,level===0 ? 2 : 0);
        const current=buildBuildings(input,opts),control=buildBuildings(input,{...opts,suburbanSurfaces:false});
        assert.deepEqual(sizes(current),sizes(control));
        const mesh=current.find(m=>m.key===(level===0 ? 'bld.facade' : 'bld.facade.far'));
        const previous=control.find(m=>m.key===mesh.key);
        const marked=level===0 ? mesh.attrs.aStyle.array.filter(n=>n>=32).length :
          mesh.attrs.aBldLightGrid.array.filter((word,i)=>i%4===1 && word>=16*1024 && word<32768).length;
        assert.ok(marked>0,pose.name+' level '+level);
        assert.deepEqual(mesh.positions,previous.positions);
        assert.deepEqual(mesh.indices,previous.indices);
        t.diagnostic(pose.name+' L'+level+': '+marked+' vertices, '+JSON.stringify(sizes(current)));
        return current;
      }}});
    }
  }
});

onlyWithBake('compact rendering applies the regional finish across the six additional towns',()=>{
  const towns=[
    ['Guarda',0,143,188,REGION.granite],['Vila Real',0,64,353,REGION.granite],
    ['Elvas',0,162,-172,REGION.alentejo],['Faro',0,36,-573,REGION.algarve],
    ['Olhao',0,49,-572,REGION.algarve],['Ponta Delgada',4,-47,42,REGION.azores],
  ];
  for(const [town,zone,x,y,region] of towns){
    const tile=tileAt(zone,0,x,y);
    const mesh=buildBuildings(tile,{detail:0,quality:'high',residentRoofscape:true,infillPlan:[]})
      .find(mesh=>mesh.key==='bld.facade.far');
    assert.ok(mesh?.attrs.aBldLightGrid.array.some((word,i)=>i%4===1 &&
      Math.floor(word/1024)===regionalSuburbanWord(region,Boolean((word>>10)&1))),town);
  }
});

test('recorded 720p comparisons change every facade scene while leaving roofs intact',()=>{
  const views=json('./r44/readback.json');
  assert.deepEqual(Object.keys(views).sort(),cameras.map(({name})=>name).sort());
  for(const [view,result] of Object.entries(views)){
    assert.equal(result.roofChanged,0,view);
    assert.ok(result.moreThan20>0,view);
    assert.deepEqual(Object.keys(result.changedSurfaces),['32'],view);
  }
  const frost=json('./r44/frost.json');
  assert.equal(frost.pose,'braganca-rainha-santa-isabel-street');
  assert.equal(frost.baselinePixelsChanged,0);
  assert.ok(frost.candidatePixelsChanged>1000 && frost.moreThanFourLuma>100);
  assert.ok(frost.meanLumaIncrease>0 && frost.maxLumaIncrease<15);
  assert.ok(frost.boundingRect.y0>400 && frost.boundingRect.y1<720);
});

test('both 1440p profiles retain draw counts and stay within the Round 43 p95 envelope',()=>{
  for(const profile of ['gpu','gpu-compact']){
    const views=json('./r44/'+profile+'.json');
    assert.equal(Object.keys(views).length,9);
    for(const [view,{baseline,candidate,deltaP95}] of Object.entries(views)){
      assert.equal(baseline.frames,120,view);
      assert.equal(candidate.frames,120,view);
      assert.equal(candidate.draws,baseline.draws,view);
      assert.ok(deltaP95<=.4,view+' '+profile+': '+deltaP95);
      assert.equal(deltaP95,Number((candidate.p95-baseline.p95).toFixed(4)),view);
    }
  }
});
