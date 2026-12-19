import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {ARCH,BF,ROOF,STYLE} from '../../shared/enums.js';
import {project,tileOf,zoneForLonLat} from '../../shared/geo.js';
import {tileReader} from '../../tools/qa/pose/world.mjs';
import {terrainSampler} from '../../client/ground/terrain.js';
import {styleRuralBuildings} from '../../client/landscape/build.js';
import {buildBuildings} from '../../client/buildings/build.js';
import {flightFinish,flightShape,slopeUV} from '../../client/buildings/roof-flight.js';
import {limitAccents,MUTED,RENDER} from '../../client/buildings/suburban-belts.js';

const owner={caop:{municipalityCode:'0907'},flags:BF.HEIGHT_ESTIMATED,
  archetype:ARCH.TERRACED_HOUSE,levels:2,roofDirection:-1,roofColor:-1};

test('regional roof choices are stable, with explicit roofs and protected owners left alone',()=>{
  const choices=style=>Array.from({length:500},(_,seed)=>
    flightShape({...owner,seed},ROOF.GABLED,style));
  for(const style of [STYLE.LISBOA_ALFAMA_MOURARIA,STYLE.EVORA_HISTORIC,STYLE.TRAS_OS_MONTES]){
    const roofs=choices(style);
    assert.deepEqual(roofs,choices(style));
    const hips=roofs.filter(s=>s===ROOF.HIPPED).length;
    assert.ok(style===STYLE.TRAS_OS_MONTES ? hips>50 && hips<160 : hips>350 && hips<475);
  }
  for(const extra of [{flags:0},{flags:BF.PART|BF.HEIGHT_ESTIMATED},{landmark:'protected'},
    {tags:{'roof:shape':'gabled'}},{roofDirection:35},{minHeight:4}])
    for(let seed=0;seed<20;seed++)
      assert.equal(flightShape({...owner,...extra,seed},ROOF.GABLED,STYLE.ALENTEJO_WHITE),ROOF.GABLED);
});

test('tile, paint and date evidence, terrace municipalities and north slope distances',()=>{
  function finish(extra,flat=false) {
    const g={finish:{rawSeed:441,arch:owner.archetype,style:STYLE.MINHO_GRANITE},
      pitch:!flat,roofShape:flat?ROOF.FLAT:ROOF.GABLED};
    flightFinish({...owner,...extra},g);
    return g.finish;
  }
  assert.equal(finish({tags:{'roof:material':'marselha'}}).marseille,true);
  assert.equal(finish({tags:{'roof:material':'lusa'}}).marseille,false);
  assert.notEqual(finish({tags:{start_date:'1932'}}).clay,finish({tags:{start_date:'2012'}}).clay);
  for(const extra of [{roofColor:0},{tags:{'roof:material':'metal'}},{landmark:'site'}])
    assert.equal(finish(extra).flight,undefined);
  for(const municipalityCode of ['0810','0814'])
    assert.ok(finish({caop:{municipalityCode}},true).terracePaving);
  assert.equal(finish({},true).terracePaving,undefined);
  for(const wet of [true,false]) for(const nz of [-.5,.5]) for(const h of [104,105.5,107]){
    const v=Math.fround(slopeUV(h,104,107,.5,nz,wet));
    const band=Math.floor((-v-4096)/64);
    assert.equal(band%2,Number(wet && nz<0));
    assert.equal(Math.floor(band*.5)*.05,6);
    assert.equal(v+4097+64*band,-(h-104)/.5 || 0);
  }
});

test('strong landing trim cannot exceed one in seven visible older blocks per municipality',()=>{
  const words=new Uint8Array(44);
  const plans=Array.from({length:22},(_,id)=>({
    building:{id,caop:{municipalityCode:id<6?'A':'B'}},geometry:{finish:{key:'wall'}},
    walls:[id*2,id*2+2],accent:.001*id,
  }));
  const run=items=>{
    for(let i=0;i<words.length;i++) words[i]=RENDER+(i&1);
    limitAccents(items,new Map([['wall',{attrs:{aFinish:{array:words}}}]]));
    return [...words];
  };
  const result=run(plans);
  assert.deepEqual(run([...plans].reverse()),result);
  assert.equal(result.slice(0,12).filter(n=>n===MUTED).length,6);
  assert.equal(result.slice(12).filter(n=>n===RENDER).length,2);
  assert.ok(result.every((n,i)=>(n&1)===(i&1)));
});

test('flight cameras use absolute height, finite batches and bounded owner-cell triangles',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  const read=tileReader('data/tiles-v10'),seen=new Set();
  const cams=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r10.json'));
  let aerial=0,before=0,after=0,peak=0,wet=0,slopes=0;
  for(const c of cams){
    const zone=zoneForLonLat(c.lon,c.lat),[e,n]=project(zone,c.lon,c.lat);
    const [x,y]=tileOf(0,e,n),key=[zone,x,y].join('/');
    const tile=styleRuralBuildings(read(zone,x,y));
    const z=terrainSampler(tile)(e-tile.originX,n-tile.originY);
    const height=Number(c.name.split('-').at(-1));
    assert.ok(Math.abs(c.h-z-height)<.002,c.name);
    if(height>=80 && height<=300)aerial++;
    if(seen.has(key))continue;
    seen.add(key);
    const build=(roofFlight,detail=1)=>buildBuildings(tile,{quality:'high',detail,roofFlight});
    const a=build(false),b=build(true);
    const tris=ms=>ms.reduce((n,m)=>n+m.indices.length/3,0);
    assert.ok(b.length<=a.length,c.name);
    assert.ok(tris(b)<=tris(a)*1.15,c.name);
    peak=Math.max(peak,tris(b)/tris(a));
    before+=tris(a);
    after+=tris(b);
    for(const m of b){
      assert.ok(m.positions.every(Number.isFinite) && (!m.uvs || m.uvs.every(Number.isFinite)),c.name);
      if(m.key!=='bld.roof.tile')continue;
      for(let j=1;j<m.uvs.length;j+=2){
        const v=m.uvs[j];
        if(v>=-4096)continue;
        const band=Math.floor((-v-4096)/64),along=-v-4097-band*64;
        assert.ok(along>=-.03 && along<=Math.floor(band*.5)*.05+.04,c.name);
        if(band%2){
          assert.ok(m.normals[(j-1)/2*3+2]<-.119);
          wet++;
        }
        slopes++;
      }
    }
    if(seen.size===1){
      assert.deepEqual(build(true),b);
      assert.deepEqual(build(false,0),build(true,0));
    }
  }
  assert.ok(cams.length>=16 && aerial>=10 && slopes>wet && wet>0);
  console.log({aerial,owners:seen.size,before,after,peak,slopes,wet});
});
