import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { suburbanShopIndex, suburbanShopKind, SUBURBAN_AWNING_PANEL, SUBURBAN_SHOP_PANEL } from '../../client/buildings/suburban-commerce.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { PT } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sizes } from './fixture.js';

const json = path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const cameras = json('../../tools/qa/cameras/buildings-sample-r43.json');

onlyWithBake('the ten accepted poses are retained and both new storefront poses are at pavement height', () => {
  assert.deepEqual(cameras.slice(0,10),json('../../tools/qa/cameras/buildings-sample-r42.json'));
  assert.equal(cameras.length,12);
  for (const pose of cameras.slice(10)) {
    const [e,n]=project(0,pose.lon,pose.lat);
    const [x,y]=tileOf(0,e,n);
    const tile=decodeTile(gunzipSync(readFileSync(new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`,import.meta.url))));
    assert.ok(Math.abs(pose.h-terrainSampler(tile)(e-tile.originX,n-tile.originY)-1.7)<.015,pose.name);
  }
});

test('integral shop types require mapped retail; one point cannot claim two storefronts', () => {
  const cafe={id:1,kind:PT.POI_FOOD,attr:2,x:3,y:1};
  const pharmacy={id:2,kind:PT.PHARMACY,attr:3,x:19,y:1};
  assert.equal(suburbanShopKind(cafe),5);
  assert.equal(suburbanShopKind(cafe,{amenity:'restaurant'}),6);
  assert.equal(suburbanShopKind(pharmacy),7);
  assert.equal(suburbanShopKind({...pharmacy,kind:PT.POI_OTHER}),0);
  assert.equal(suburbanShopKind(cafe,{shop:'vacant'}),0);
  const plan=suburbanShopIndex({points:[
    cafe,pharmacy,{id:5,kind:PT.POI_SHOP,x:12,y:-1},{id:6,kind:PT.POI_SHOP,x:11,y:3},
  ]});
  const ring=[[0,0],[22,0],[22,7],[0,7]];
  const court=[[[8,2],[13,2],[13,5],[8,5]]];
  const sites=plan(ring,court,{bay:3,seed:.5},()=>true,()=>true);
  assert.deepEqual(sites.map(site=>[site.point.id,site.type]),[[1,5],[2,7]]);
  assert.deepEqual(plan(ring,court,{bay:3,seed:.5},()=>true,()=>true),[]);
});

onlyWithBake('the real Odivelas and Ramalde tiles put mapped storefronts in the existing facade draw', async t=>{
  for (const pose of cameras.slice(10)) {
    const [e,n]=project(0,pose.lon,pose.lat);
    const [x,y]=tileOf(0,e,n);
    const tile=decodeTile(gunzipSync(readFileSync(new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`,import.meta.url))));
    const shops=[];
    await buildTilePayload({zone:0,x,y,level:0,key:`0/0/${x}/${y}`,quality:'high',distance:0,facadeEye:[e,n],pluginIds:[]},tile,{
      ground:{buildTerrain:()=>[]},
      buildings:{buildBuildings(input,opts) {
        const current=buildBuildings(input,{...opts,onSuburbanShop:(building,site,range)=>shops.push({building,site,range})});
        const before=buildBuildings(input,{...opts,suburbanCommerce:false});
        const afterStats=sizes(current), beforeStats=sizes(before);
        assert.deepEqual(current.map(mesh=>mesh.key),before.map(mesh=>mesh.key));
        const shopTriangles=shops.reduce((sum,{range})=>sum+(range.end-range.first)/3,0);
        assert.equal(afterStats.triangles-beforeStats.triangles,shopTriangles);
        assert.ok(shopTriangles<=96);
        const wall=current.find(mesh=>mesh.key==='bld.facade');
        const sample=terrainSampler(tile);
        for (const {site,range} of shops) {
          for (const id of wall.indices.subarray(range.first,range.end)) {
            const [px,h,pz]=wall.positions.subarray(id*3,id*3+3);
            const offset=(px-site.a[0])*site.uy+(pz+site.a[1])*site.ux;
            const profile=wall.attrs.aAppearance.array[id*4];
            assert.ok(offset>=.047 && offset<=.572);
            assert.ok([SUBURBAN_SHOP_PANEL,SUBURBAN_AWNING_PANEL].includes(profile));
            if (profile===SUBURBAN_AWNING_PANEL) assert.equal(site.type,5);
            if (profile===SUBURBAN_AWNING_PANEL) assert.ok(h-sample(px,-pz)>=2.2);
          }
        }
        t.diagnostic(`${pose.name}: ${shopTriangles} triangles, ${afterStats.groups} unchanged batches; ${shops.length} storefronts`);
        return current;
      }},
    });
    const seen=shops.map(({building,site,range})=>[building.id,site.point.id,site.type,(range.end-range.first)/3]);
    const expected=pose.name.startsWith('odivelas') ? [[383092910,1159701050,7,2]] :
      [[1045525801,8811634019,5,6],[1045525801,1216751938,7,2]];
    for (const shop of expected)
      assert.ok(seen.some(row=>row.every((value,i)=>value===shop[i])),JSON.stringify(seen));
  }
});

test('recorded 720p street changes fade at altitude and leave the approved roofs unchanged', ()=>{
  const views=json('./r43/readback.json');
  assert.deepEqual(Object.keys(views).sort(),cameras.map(({name})=>name).sort());
  for (const [view,record] of Object.entries(views)) {
    assert.equal(record.roofChanged,0,view);
    assert.deepEqual(Object.keys(record.changedSurfaces),['32'],view);
    if (view.endsWith('-street')) assert.ok(record.moreThan20>4000,view);
  }
  for (const pose of cameras.slice(0,10).filter(pose=>pose.name.endsWith('-60m'))) {
    const street=pose.name.replace('-60m','-street');
    assert.ok(views[pose.name].moreThan20<views[street].moreThan20*.3,pose.name);
  }
});

test('both 1440p profiles stay within the Round 42 draw and p95 budgets', ()=>{
  for (const profile of ['gpu','gpu-compact']) {
    const views=json(`./r43/${profile}.json`);
    assert.equal(Object.keys(views).length,7);
    for (const [view,{baseline,candidate,deltaP95}] of Object.entries(views)) {
      assert.equal(baseline.frames,120,view);
      assert.equal(candidate.frames,120,view);
      assert.equal(candidate.draws,baseline.draws,view);
      assert.ok(deltaP95<=.4,`${view} ${profile}: ${deltaP95} ms`);
      assert.equal(deltaP95,Number((candidate.p95-baseline.p95).toFixed(4)),view);
    }
  }
});
