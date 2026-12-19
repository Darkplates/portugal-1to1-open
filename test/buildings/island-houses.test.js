import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {ARCH,BF,LC,MAT,ROOF,ZONE} from '../../shared/enums.js';
import {project,tileOf,zoneForLonLat} from '../../shared/geo.js';
import {tileReader} from '../../tools/qa/pose/world.mjs';
import {terrainSampler} from '../../client/ground/terrain.js';
import {styleRuralBuildings} from '../../client/landscape/build.js';
import {buildBuildings} from '../../client/buildings/build.js';
import {ROOF_SURFACE} from '../../client/buildings/appearance.js';
import {islandKind,ISLAND,AZOREAN,MIGUEL,PICO,MADEIRA,HILLSIDE,SANTANA,PORTO_SANTO,TOWN}
  from '../../client/buildings/island-houses.js';
import {building} from './fixture.js';

function kind(zone,municipalityCode,props={},g={},cover=LC.GRASS) {
  const b=building({flags:0,levels:1,archetype:ARCH.DETACHED_HOUSE,caop:{municipalityCode},...props});
  const tile={zone,originX:300000,originY:500000,size:512,landcover:{n:1,cls:[cover]}};
  return islandKind(b,{area:105,ring:[[0,0],[15,0],[15,7],[0,7]],ground:20,eave:23,
    roofShape:ROOF.GABLED,pitch:{},finish:{key:'bld.facade',appearance:[0,0,0,0]},...g},tile);
}

test('island finishes distinguish settlement, island and exposed stone',()=>{
  assert.equal(kind(ZONE.MAINLAND,'4203'),0);
  assert.equal(kind(ZONE.AZORES_W,'4801'),0);
  assert.equal(kind(ZONE.AZORES_E,'4203'),MIGUEL);
  assert.equal(kind(ZONE.AZORES_E,'4101'),AZOREAN);
  assert.equal(kind(ZONE.AZORES_C,'4701'),AZOREAN);
  assert.equal(kind(ZONE.AZORES_C,'4601',{seed:9}),PICO);
  assert.equal(kind(ZONE.AZORES_C,'4601',{seed:91}),AZOREAN);
  assert.equal(kind(ZONE.AZORES_C,'4601',{seed:91,archetype:ARCH.RURAL_HOUSE}),PICO);
  assert.equal(kind(ZONE.AZORES_C,'4601',{}, {},LC.RESIDENTIAL),AZOREAN);
  assert.equal(kind(ZONE.AZORES_C,'4601',{archetype:ARCH.TERRACED_HOUSE}),AZOREAN|TOWN);
  assert.equal(kind(ZONE.AZORES_C,'4601',{material:MAT.BASALT},{},LC.RESIDENTIAL),PICO);
  assert.equal(kind(ZONE.AZORES_C,'4601',{tags:{start_date:'2013'}}),AZOREAN);
  assert.equal(kind(ZONE.MADEIRA,'3103'),MADEIRA);
  assert.equal(kind(ZONE.MADEIRA,'3201'),PORTO_SANTO);
  assert.equal(kind(ZONE.MADEIRA,'3102',{archetype:ARCH.MODERN_APARTMENT},
    {pitch:null,roofShape:ROOF.FLAT}),HILLSIDE);
  assert.equal(kind(ZONE.MADEIRA,'3102',{archetype:ARCH.MODERN_APARTMENT,levels:6},
    {pitch:null,roofShape:ROOF.FLAT}),0);
});

test('religious sites, protected shapes and authored materials keep previous treatment',()=>{
  for(const props of [{flags:BF.LANDMARK},{landmark:'site'},{flags:BF.PART},
    {archetype:ARCH.CHAPEL},{name:'Imp\u00e9rio do Esp\u00edrito Santo'},
    {tags:{amenity:'place_of_worship'}},{flags:BF.OUTLINE_HAS_PARTS},
    {minHeight:3},{material:MAT.AZULEJO},{tags:{'building:colour':'blue'}}])
    assert.equal(kind(3,'4301',props),0);
  assert.equal(kind(1,'3109',{}, {area:36,eave:20.3}),0);
});

const available=existsSync('data/tiles-v10/manifest.json');
const read=available && tileReader('data/tiles-v10');
const build=(tile,islandPolish,extra={})=>buildBuildings(tile,{quality:'high',detail:1,islandPolish,...extra});
const tris=ms=>ms.reduce((n,m)=>n+m.indices.length/3,0);
function owner(tile,id,islandPolish){
  const spans=[];
  const ms=build(tile,islandPolish,{onGeometry(b,key,start,end){
    if (b.id===id) spans.push([key,start,end]);
  }});
  return spans.map(([key,start,end])=>{
    const mesh=ms.find(m=>m.key===key);
    return {key,mesh,vertices:Array.from(mesh.indices.subarray(start,end))};
  });
}

test('Santana uses only the two source-backed A-frames in the three sampled tiles',
  {skip:!available},()=>{
  const ids=[];
  for(const [x,y] of [[-16,-10],[-15,-10],[-15,-11]]) {
    const t=read(1,x,y),spans=[];
    const m=build(t,true,{onGeometry(b,key,start){if(key==='bld.facade')spans.push([b,start]);}})
      .find(m=>m.key==='bld.facade');
    for(const [b,i] of spans){
      if((m.attrs.aAppearance.array[m.indices[i]*4+2]&16383)!==(ISLAND|SANTANA))continue;
      ids.push(b.id);
      const old=owner(t,b.id,false),next=owner(t,b.id,true);
      const points=rows=>rows.map(({mesh,vertices})=>vertices.map(v=>Array.from(mesh.positions.subarray(v*3,v*3+3))));
      assert.deepEqual(points(old),points(next));
      const roof=next.find(s=>s.key==='bld.roof.tile');
      assert.ok(roof.vertices.every(v=>roof.mesh.attrs.aRoofDetail.array[v]&ROOF_SURFACE.thatch));
      const heights=roof.vertices.map(v=>roof.mesh.positions[v*3+1]-b.groundZ);
      assert.ok(Math.min(...heights)<.45 && Math.abs(Math.max(...heights)-b.height)<.02);
    }
  }
  assert.deepEqual(ids.sort(),[697199911,697199912]);
});

test('island views preserve far buffers, shell positions, heights and draw groups',
  {skip:!available},t=>{
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r14.json'));
  const tiles=new Map(),kinds=new Map();
  let extra=0,max=0,calls=0,stacks=0,terraces=0,old=0;
  assert.equal(cameras.length,16);
  for(const c of cameras) {
    const z=zoneForLonLat(c.lon,c.lat),[e,n]=project(z,c.lon,c.lat),[x,y]=tileOf(0,e,n);
    const tile=styleRuralBuildings(read(z,x,y));
    const h=c.h-terrainSampler(tile)(e-tile.originX,n-tile.originY);
    assert.ok(c.eye===undefined && (c.name.endsWith('-near') ? h>=2 && h<3 : h>18 && h<56),c.name);
    tiles.set([z,x,y].join('/'),tile);
  }
  for(const [key,tile] of tiles){
    const spans=[],a=build(tile,false),b=build(tile,true,{onGeometry(o,k,i,end){spans.push([o,k,i,end]);}});
    assert.deepEqual(b,build(tile,true),key);
    assert.deepEqual(build(tile,true,{detail:0}),build(tile,false,{detail:0}),key);
    assert.deepEqual(b.map(m=>m.key),a.map(m=>m.key));
    for(const m of b){
      const initial=a.find(o=>o.key===m.key);
      assert.deepEqual(m.positions.subarray(0,initial.positions.length),initial.positions,key);
      assert.ok(m.positions.every(Number.isFinite));
    }
    const before=tris(a),after=tris(b);
    t.diagnostic([key,before,after,a.length,b.length].join(' '));
    old+=before;extra+=after-before;max=Math.max(max,after/before-1);calls=Math.max(calls,b.length-a.length);
    assert.ok(after<=1.05*before,key);
    for(const [o,k,i,end] of spans){
      const m=b.find(m=>m.key===k),v=m.indices[i];
      if(k==='bld.facade'){
        const word=m.attrs.aAppearance.array[v*4+2];
        if((word&ISLAND)!==ISLAND)continue;
        kinds.set(word&7,(kinds.get(word&7)??0)+1);
        assert.ok(!o.landmark && !(o.flags&(BF.LANDMARK|BF.PART)));
      }
      if(k==='bld.roof.flat' && Math.floor((m.attrs.aRoofFinish.array[v]-34000)/180)===12)terraces++;
      if(k==='bld.roof.tile' && i>=a.find(m=>m.key===k).indices.length){
        assert.equal(o.caop.municipalityCode.slice(0,2),'42');
        assert.equal(end-i,90);
        for(const j of m.indices.subarray(i,end))
          assert.ok(m.positions[j*3+1]<=o.height+o.groundZ+.02);
        stacks++;
      }
    }
  }
  t.diagnostic(JSON.stringify({old,extra,max,calls,stacks,terraces,kinds:[...kinds]}));
  for(const k of [AZOREAN,MIGUEL,PICO,MADEIRA,SANTANA,PORTO_SANTO])assert.ok(kinds.has(k));
  assert.ok(stacks>0 && terraces>0);
});
