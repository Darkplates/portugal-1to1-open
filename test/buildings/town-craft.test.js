import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import { ARCH,BF,MAT,ROOF,STYLE } from '../../shared/enums.js';
import { HISTORIC_CENTRES } from '../../shared/style-data.js';
import { project,tileOf } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { terrainSampler } from '../../client/ground/terrain.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { PERIOD_FRONT } from '../../client/buildings/period-fronts.js';
import { VILLA } from '../../client/buildings/north-fabric.js';
import { building } from './fixture.js';

function sample(name,extra={},opts={}) {
  const centre=HISTORIC_CENTRES.find(c=>c.name===name);
  const b=building({archetype:ARCH.TERRACED_HOUSE,style:centre?.style??STYLE.MINHO_GRANITE,
    levels:2,height:8,baseZ:20,groundZ:20,roofShape:ROOF.HIPPED,roofHeight:1.6,
    flags:0,caop:{municipality:name},...extra});
  const tile={zone:0,x:0,y:0,originX:centre?.e??0,originY:centre?.n??0,size:512,level:0,
    terrain:{n:2,heights:Float32Array.of(20,20,20,20)},buildings:[b]};
  return buildBuildings(tile,{quality:'high',detail:1,infillPlan:[],...opts});
}
function finish(meshes) {
  const a=meshes.find(m=>m.key==='bld.facade').attrs;
  return {material:a.aFinish.array[0],period:Boolean(a.aAppearance.array[1]&PERIOD_FRONT)};
}

test('interior North stone, recorded age and rural use take priority over inferred villa paint',()=>{
  for(const extra of [{tags:{'building:material':'stone',start_date:'2007'}},{tags:{start_date:'1949'}},
    {appearanceEra:'1880-1930'},{material:MAT.GRANITE},{archetype:ARCH.RURAL_HOUSE},
    {userData:{synthetic:true},levels:1}]){
    assert.equal(finish(sample('Lousada',extra)).material&15,MAT.GRANITE);
  }
  for(const year of ['1950','1999','2010'])
    assert.equal(finish(sample('Lousada',{archetype:ARCH.RURAL_HOUSE,tags:{start_date:year}})).material,VILLA);
});

test('historic limits, dates, azulejo evidence and deterministic fronts',()=>{
  const craft = { historicRowFinishes:false };
  for(const name of ['Viseu','Vila Real','Chaves','Castelo Branco','Beja','Elvas','Portalegre','Leiria']){
    const now=sample(name,{},craft);
    assert.ok(finish(now).period,name);
    assert.deepEqual(now,sample(name,{},craft));
    const trasOsMontes=name==='Vila Real' || name==='Chaves';
    assert.equal(finish(sample(name,{tags:{'building:material':'azulejo'}},craft)).material,
      trasOsMontes ? MAT.GRANITE : MAT.AZULEJO);
    for(const opts of [{quality:'low'},{detail:0},{detail:2}])
      assert.deepEqual(sample(name,{},{...opts,...craft}),sample(name,{},{...opts,...craft,townCraft:false}));
  }
  for(const extra of [{flags:BF.LANDMARK},{landmark:'test'},{flags:BF.PART},
    {tags:{start_date:'1950'}},{appearanceEra:'1990+'},{archetype:ARCH.CHURCH},
    {tags:{building:'warehouse'}},{levels:5},{material:MAT.GLASS}])
    assert.deepEqual(sample('Viseu',extra,craft),sample('Viseu',extra,{...craft,townCraft:false}));
  // Guarda joined the treated districts in Round 9. Lamego is outside both surveys.
  assert.deepEqual(sample('Lamego',{},craft),sample('Lamego',{},{...craft,townCraft:false}));
});

test('town review poses have absolute heights, stable shells and bounded merged geometry',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  const read=tileReader('data/tiles-v10'),seen=new Set(),counts=new Map();
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r8.json'));
  let before=0,after=0,max=0;
  for(const c of cameras){
    const [e,n]=project(0,c.lon,c.lat),[x,y]=tileOf(0,e,n);
    const tile=styleRuralBuildings(read(0,x,y)),range=Number(c.name.split('-').at(-1));
    const h=terrainSampler(tile)(e-tile.originX,n-tile.originY);
    assert.ok(Math.abs(c.h-h-(range===200?100:1.75))<.002,c.name);
    counts.set(range,(counts.get(range)??0)+1);
    if(seen.has(x+'/'+y))continue;
    seen.add(x+'/'+y);
    const build=townCraft=>buildBuildings(tile,{townCraft,detail:1,quality:'high'});
    const a=build(false),b=build(true);
    assert.ok(b.every(m=>m.positions.every(Number.isFinite)));
    const shell=ms=>ms.find(m=>m.key==='bld.facade');
    assert.deepEqual(shell(a)?.positions,shell(b)?.positions,c.name);
    assert.deepEqual(shell(a)?.attrs.aFloorH,shell(b)?.attrs.aFloorH,c.name);
    assert.deepEqual(shell(a)?.attrs.aGroundFloorH,shell(b)?.attrs.aGroundFloorH,c.name);
    const tris=ms=>ms.reduce((n,m)=>n+m.indices.length/3,0);
    before+=tris(a);after+=tris(b);max=Math.max(max,tris(b)/tris(a));
    assert.ok(b.length<=a.length,c.name);
    assert.ok(tris(b)<=tris(a)*1.15,c.name);
  }
  for(const range of [10,50,200])assert.equal(counts.get(range),8);
  console.log({townCells:seen.size,before,after,max});
});
