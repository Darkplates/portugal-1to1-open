import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import { ARCH,BF,LC,MAT,ROOF,STYLE } from '../../shared/enums.js';
import { project,tileOf } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { terrainSampler } from '../../client/ground/terrain.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { urbanCentres } from '../../client/buildings/urban-centres.js';
import { farmContext, farmCourt, farmFinish, MONTE, GRANITE, XISTO, QUINTA, BARROCAL } from '../../client/buildings/farmsteads.js';
import { building } from './fixture.js';

const b=building({style:STYLE.ALENTEJO_WHITE,archetype:ARCH.RURAL_HOUSE,flags:0,
  levels:1,caop:{municipalityCode:'0705'},height:4.7,roofHeight:1.55});
const tile={zone:0,size:512,originX:300000,originY:500000,buildings:[b,building({id:2,
  ring:Float32Array.of(32,0,42,0,42,6,32,6)})]};
const g={ring:[[0,0],[16,0],[16,10],[0,10]],area:160,ground:110,eave:113,holes:[],
  roofShape:ROOF.GABLED,pitch:{},finish:{appearance:[0,0,0,0],style:b.style,rawSeed:12}};
function classify(change={},t=tile,style=b.style) {
  return farmContext(t)({...b,...change},{...g,finish:{...g.finish,style}},8,5);
}

test('farm compounds require isolation and preserve authored buildings',()=>{
  assert.equal(classify(),MONTE);
  const [,x,y]=urbanCentres.find(([zone])=>!zone);
  assert.equal(classify({},{...tile,originX:x,originY:y}),undefined);
  assert.equal(classify({},{...tile,buildings:[b]}),undefined);
  assert.equal(classify({name:'Monte da Serra'},{...tile,buildings:[b]}),MONTE);
  assert.equal(classify({},{...tile,buildings:Array(18).fill(b)}),undefined);
  for(const change of [{flags:BF.LANDMARK},{landmark:'site'},{flags:BF.PART},
    {levels:2},{material:MAT.AZULEJO},{facadeColor:123},{tags:{building:'warehouse'}},
    {tags:{start_date:'2012'}},{tags:{'building:material':'stone'}},{caop:null}])
    assert.equal(classify(change),undefined);
});

test('Douro vine cover, upland stone, schist, barrocal and roof overrides',()=>{
  const north={caop:{municipalityCode:'1708'}};
  const vines={...tile,landcover:{n:32,cls:new Uint8Array(1024).fill(LC.VINEYARD)}};
  assert.equal(classify(north,vines,STYLE.TRAS_OS_MONTES),QUINTA);
  assert.equal(classify(north,tile,STYLE.TRAS_OS_MONTES),GRANITE);
  assert.equal(classify({caop:{municipalityCode:'0607'}},tile,STYLE.BEIRA_SCHIST),XISTO);
  assert.equal(classify({caop:{municipalityCode:'0813'}},tile,STYLE.ALGARVE),BARROCAL);
  for(const material of ['slate','roof_tiles']){
    const finish=structuredClone(g.finish);
    farmFinish(GRANITE,{...b,tags:{'roof:material':material}},{...g,finish});
    assert.equal(finish.slate,material==='slate');
  }
});

test('monte walls leave a gate, avoid the lean-to and reject slopes or party walls',()=>{
  const front={a:[0,0],ux:1,uy:0,len:16};
  const side={a:[16,0],ux:0,uy:1,len:10};
  const plan={b,g,edges:[front,side]};
  const run=(sampleSynthetic,partyRanges)=>{
    const boxes=[];
    farmCourt(plan,{tile:{...tile,roads:[]},sampleSynthetic,context:{street:()=>({partyRanges})}},
      {},(_,x,y,z,ux,uy,w,d,h)=>boxes.push({x,y,z,w,d,h}));
    return boxes;
  };
  const walls=run(()=>110,()=>[]);
  assert.equal(walls.length,4);
  assert.ok(walls.every(w=>w.z<110 && w.z+w.h>111));
  const [left,right]=walls.filter(w=>w.d===.24);
  assert.ok(Math.abs(right.x-left.x-(right.w+left.w)/2-2.6)<1e-6);
  assert.equal(run((x,y)=>110+y,()=>[]).length,0);
  assert.equal(run(()=>110,()=>[[2,6]]).length,0);
});

test('rural camera owners share roof batches, preserve far LOD and repeat exactly',
  {skip:!existsSync('data/tiles-v10')},()=>{
  const read=tileReader('data/tiles-v10');
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r12.json'));
  let low=0,air=0,before=0,after=0,peak=0;
  const seen=new Set(),counts=new Map(),fixtures=new Set();
  for(const c of cameras){
    const [e,n]=project(0,c.lon,c.lat),[x,y]=tileOf(0,e,n);
    const t=styleRuralBuildings(read(0,x,y));
    const h=c.h-terrainSampler(t)(e-t.originX,n-t.originY);
    if(h>=10 && h<=50) low++;
    else {assert.ok(h>=150 && h<=400);air++;continue;}
    const key=x+'/'+y;
    if(seen.has(key))continue;
    seen.add(key);
    const opts={quality:'high',detail:1};
    const run=(ruralPolish,detail=1)=>buildBuildings(t,{...opts,detail,ruralPolish});
    const old=run(false),spans=[];
    const next=buildBuildings(t,{...opts,onGeometry(b,k,i,end){spans.push([b,k,i,end]);}});
    const tris=ms=>ms.reduce((a,m)=>a+m.indices.length/3,0);
    before+=tris(old);after+=tris(next);peak=Math.max(peak,tris(next)/tris(old));
    assert.ok(tris(next)<=tris(old)*1.15 && next.length<=old.length,c.name);
    assert.deepEqual(run(true,0),run(false,0));
    assert.deepEqual(next,run(true));
    assert.ok(next.every(m=>m.positions.every(Number.isFinite)));
    const m=next.find(m=>m.key==='bld.facade');
    const kinds=new Map();
    for(const [owner,k,i,end] of spans){
      if(k==='bld.facade'){
        const kind=(m.attrs.aAppearance.array[m.indices[i]*4+2]>>10)&15;
        if(kind<MONTE || kind>QUINTA)continue;
        kinds.set(owner.id,kind);
        counts.set(kind,(counts.get(kind)??0)+1);
        assert.ok(!owner.landmark && !(owner.flags&(BF.LANDMARK|BF.PART)));
      } else if(k.startsWith('bld.roof') && end-i>=120 && kinds.has(owner.id))
        fixtures.add(kinds.get(owner.id));
    }
  }
  console.log({low,air,before,after,peak,counts,fixtures});
  assert.equal(low,air);assert.ok(low>=8);
  for(const kind of [MONTE,GRANITE,XISTO,BARROCAL,QUINTA])assert.ok(counts.has(kind));
  for(const kind of [MONTE,GRANITE,BARROCAL])assert.ok(fixtures.has(kind));
});
