import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { MID_WALL } from '../../client/buildings/mid-facade.js';
import { residentRoofEligible,residentRoofPlans,RESIDENT_EARLY,RESIDENT_LATE } from '../../client/buildings/resident-roofs.js';
import { building,sizes } from './fixture.js';
import { round56Build } from './round56-control.mjs';

const apartment = (overrides={}) => building({ archetype:ARCH.MODERN_APARTMENT, material:MAT.PLASTER,
  flags:0,levels:5,height:16,roofHeight:0,roofShape:ROOF.FLAT,style:STYLE.LISBOA_MODERN,
  tags:{start_date:'1974'},...overrides });
const surface = (style, arch=ARCH.MODERN_APARTMENT, pitched=false) => ({
  area:208,pitch:pitched ? {heightAt:()=>21} : undefined,roofShape:pitched ? ROOF.HIPPED : ROOF.FLAT,
  finish:{arch,style,material:MAT.PLASTER,rawSeed:17,profile:{massing:{type:'apartment-slab'}},seed:.51},
});

function distribution(year,style,zone) {
  const geometry=surface(style);
  const counts={};
  for (let id=1;id<=2048;id++) {
    const b=apartment({id,tags:{start_date:String(year)}});
    const kinds=residentRoofPlans(b,geometry,zone).map(plan=>plan.kind);
    for (const kind of kinds.length ? kinds : ['empty']) counts[kind]=(counts[kind] ?? 0)+1;
  }
  return counts;
}

test('flat roof densities reflect era and solar region, with no fixtures for dated recent flats', () => {
  const older=distribution(1968,STYLE.MINHO_GRANITE,ZONE.MAINLAND);
  const later=distribution(1995,STYLE.MINHO_GRANITE,ZONE.MAINLAND);
  const south=distribution(1995,STYLE.ALGARVE,ZONE.MAINLAND);
  const islands=distribution(1995,STYLE.AZORES,ZONE.AZORES_E);
  assert.ok(older.antenna>later.antenna*1.6);
  assert.ok(later.ac>older.ac*1.6);
  assert.ok(south.solar>later.solar);
  assert.equal(islands.solar,south.solar);
  assert.deepEqual(distribution(2005,STYLE.ALGARVE,ZONE.MAINLAND),{empty:2048});
  const terrace=surface(STYLE.ALGARVE,ARCH.TERRACED_HOUSE);
  const tanks=Array.from({length:256},(_,i)=>residentRoofPlans(building({id:i+1,flags:0,levels:2}),terrace,0))
    .filter(plans=>plans.some(plan=>plan.kind==='solar' || plan.kind==='tank'));
  assert.ok(tanks.length>200);
});

test('ordinary old-town pots are regional and protected buildings never select a fitting', () => {
  const opts={archetype:ARCH.HISTORIC_TOWNHOUSE,flags:0,levels:2,tags:{}};
  for (const [style, expected] of [[STYLE.ALGARVE,'algarve'],[STYLE.MINHO_GRANITE,'granite'],
    [STYLE.LISBOA_ALFAMA_MOURARIA,'render']]) {
    const g=surface(style,opts.archetype,true);
    const forms=new Set(Array.from({length:64},(_,i)=>residentRoofPlans(building({...opts,id:i+1}),g,0))
      .flatMap(plans=>plans.map(plan=>plan.kind)));
    assert.ok(forms.has(expected) && forms.has('skylight'));
    assert.equal(forms.has('algarve'),style===STYLE.ALGARVE);
    for (const protectedRecord of [{flags:BF.HISTORIC},{flags:BF.LANDMARK},{landmark:'protected'},
      {tags:{heritage:'2'}},{tags:{historic:'monument'}},{flags:BF.PART}]) {
      const b=building({...opts,...protectedRecord});
      assert.equal(residentRoofEligible(b,g),false);
      assert.deepEqual(residentRoofPlans(b,g,0),[]);
    }
  }
  const darkSlope = mesh => Array.from(mesh.attrs.aRoofFinish.array,(code,i)=>{
    const v=mesh.uvs[i*2+1];
    return code>=256 && v<-4096 && (Math.floor((-v-4096)/64)&1) ? i : -1;
  }).filter(i=>i>=0);
  for (const [style,zone] of [[STYLE.MINHO_GRANITE,ZONE.MAINLAND],[STYLE.AZORES,ZONE.AZORES_E]]) {
    const b=building({...opts,style,material:MAT.PLASTER,roofShape:ROOF.GABLED,roofHeight:2,
      roofDirection:0,roofColor:0xb76a4b});
    const roof = record=>buildBuildings({zone,level:0,size:512,buildings:[record]},
      {detail:1,quality:'ultra',residentRoofscape:true,infillPlan:[]}).find(m=>m.key==='bld.roof.tile');
    const mesh=roof(b), damp=darkSlope(mesh);
    assert.ok(damp.length>0,style);
    assert.ok(damp.every(i=>mesh.normals[i*3+2]<-.12),style);
    assert.deepEqual(darkSlope(roof({...b,flags:BF.HISTORIC})),[]);
  }
});

test('fittings are deterministic, supported by their deck and merged at both streamed details', () => {
  const records = Array.from({length:32},(_,i)=>{
    const x=(i%8)*32, y=(i>>3)*26;
    return apartment({id:i+1,style:STYLE.ALGARVE,ring:Float32Array.of(x,y,x+22,y,x+22,y+17,x,y+17)});
  });
  const tile={zone:ZONE.MAINLAND,level:0,size:512,buildings:records};
  for (const detail of [0,1]) {
    const options={detail,quality:'high',infillPlan:[],modernPolish:false,residentRoofscape:true};
    const scene=detail===0 ? {...tile,level:1,size:2048,
      buildings:records.map(record=>({...record,style:STYLE.LISBOA_MODERN}))} : tile;
    const fixtures=[];
    const before=round56Build(scene,{...options,residentRoofscape:false});
    const after=round56Build(scene,{...options,onResidentRoof:(b,plan,range)=>fixtures.push({id:b.id,kind:plan.kind,...range})});
    assert.deepEqual(after,round56Build(scene,options));
    assert.ok(fixtures.length>=3, `missing equipment at detail ${detail}`);
    assert.equal(sizes(after).groups,sizes(before).groups);
    assert.ok(sizes(after).triangles-sizes(before).triangles<=5200);
    const plane=after.find(mesh=>mesh.key==='bld.roof.flat');
    for (const fixture of fixtures) {
      const indices=plane.indices.subarray(fixture.first,fixture.end);
      const elevations=Array.from(indices,index=>plane.positions[index*3+1]);
      const height=Math.max(...elevations)-Math.min(...elevations);
      assert.ok(height>.25);
      if (fixture.kind==='antenna') assert.ok(height>=2 && height<=3);
      if (fixture.kind==='bulkhead') assert.ok(height>=2.5 && height<=3);
      assert.ok(Math.abs(Math.min(...elevations)-(detail===0 ? 36 : 35.35))<.0001,
        'fitting must start at the solid roof deck');
    }
    if (detail===0) {
      const far=after.find(mesh=>mesh.key==='bld.facade.far');
      assert.ok(far.attrs.aBldLightGrid.array.some((value,i)=>i%4===2 && value>>>13===MID_WALL.early));
    } else {
      const near=after.find(mesh=>mesh.key==='bld.facade');
      assert.ok(near.attrs.aAppearance.array.some((value,i)=>i%4===1 && value&RESIDENT_EARLY));
      assert.ok(!near.attrs.aAppearance.array.some((value,i)=>i%4===1 && value&RESIDENT_LATE));
    }
  }
  const original=apartment({id:42,ring:Float32Array.of(0,0,26,0,26,20,0,20)});
  for (const detail of [0,1,2]) {
    const fixtures=[];
    buildBuildings({...tile,level:detail ? 0 : 1,buildings:[original]},
      {detail,quality:'high',residentRoofscape:true,modernPolish:false,infillPlan:[],
        onResidentRoof:(_building,plan)=>fixtures.push(plan.kind)});
    assert.ok(fixtures.filter(kind=>kind==='antenna').length>=5,fixtures.join(', '));
    assert.ok(fixtures.filter(kind=>kind==='solar').length>=2,fixtures.join(', '));
  }
});

test('the live building request enables resident details in both supported tile levels', async () => {
  for (const [level,quality,detail,enabled] of [[0,'high',2,true],[0,'medium',2,true],[0,'ultra',2,true],[0,'low',1,false],
    [1,'high',0,true],[2,'high',0,false]]) {
    const tile={zone:0,x:0,y:0,level,size:[512,2048,8192][level],originX:0,originY:0,
      terrain:{n:33,heights:new Float32Array(33**2)},areas:[],roads:[],buildings:[],points:[],blocks:[]};
    let requestOptions;
    await buildTilePayload({zone:0,x:0,y:0,level,quality,distance:0,key:`0/${level}/0/0`,pluginIds:[]},tile,{
      buildings:{buildBuildings(_tile,opts){requestOptions=opts;return[];}},
      ground:{buildTerrain(){return[];}},
    });
    assert.equal(requestOptions.detail,detail);
    assert.equal(Boolean(requestOptions.residentRoofscape),enabled);
  }
});

onlyWithBake('the original Amadora camera tile delivers antenna banks and collector arrays through the live worker', async t => {
  const [e,n]=project(0,-9.2302,38.7536);
  const [x,y]=tileOf(0,e,n);
  const file=new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`,import.meta.url);
  const tile=decodeTile(gunzipSync(readFileSync(file)));
  const targets=new Set([813667483,1307747382]);
  const groups=new Map();
  await buildTilePayload({zone:0,x,y,level:0,key:`0/0/${x}/${y}`,quality:'high',distance:0,
    facadeEye:[e,n],pluginIds:[]},tile,{
    ground:{buildTerrain:()=>[]},
    buildings:{buildBuildings(input,opts) {
      return buildBuildings(input,{...opts,onResidentRoof(b,plan) {
        if (targets.has(b.id)) {
          if (!groups.has(b.id)) groups.set(b.id,[]);
          groups.get(b.id).push(plan.kind);
        }
      }});
    }},
  });
  for (const id of targets) {
    const kinds=groups.get(id) ?? [];
    const antennas=kinds.filter(kind=>kind==='antenna').length;
    const collectors=kinds.filter(kind=>kind==='solar').length;
    t.diagnostic(`L0 Amadora ${id}: ${antennas} antennas, ${collectors} collectors`);
    assert.ok(antennas>=5,`${id}: ${kinds}`);
    assert.ok(collectors>=2,`${id}: ${kinds}`);
  }
  const [col,row]=tileOf(1,e,n);
  const parentFile=new URL(`../../data/tiles-v10/0/1/${col}/${row}.bin.gz`,import.meta.url);
  const parent=decodeTile(gunzipSync(readFileSync(parentFile)));
  const counts={};
  await buildTilePayload({zone:0,x:col,y:row,level:1,key:`0/1/${col}/${row}`,quality:'high',distance:0,
    pluginIds:[]},parent,{
    ground:{buildTerrain:()=>[]},
    buildings:{buildBuildings(input,opts) {
      assert.equal(opts.detail,0);
      return buildBuildings(input,{...opts,onResidentRoof(_building,plan,range) {
        assert.ok(range.key==='bld.roof.flat' || range.key==='bld.roof.tile.far');
        counts[plan.kind]=(counts[plan.kind] ?? 0)+1;
      }});
    }},
  });
  t.diagnostic(`L1 Amadora ${JSON.stringify(counts)}`);
  assert.ok(counts.antenna>=5 && counts.solar>=2,JSON.stringify(counts));
});

onlyWithBake('most ordinary close Olhão terraces receive a white tank in the live worker', async t => {
  const cameras=JSON.parse(readFileSync(new URL('../../tools/qa/cameras/buildings-sample-r39.json',import.meta.url)));
  const {lon,lat,h,yaw,pitch}=cameras.find(camera=>camera.name==='olhao-resident-roofs');
  const [e,n]=project(0,lon,lat);
  const [x,y]=tileOf(0,e,n);
  const tile=decodeTile(gunzipSync(readFileSync(new URL(
    `../../data/tiles-v10/0/0/${x}/${y}.bin.gz`,import.meta.url))));
  const [sy,cy,sp,cp]=[Math.sin(yaw),Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)];
  const halfField=Math.tan(67*Math.PI/360);
  const visible=new Set(tile.buildings.filter(b=>{
    if (b.archetype!==ARCH.TERRACED_HOUSE || b.roofShape!==ROOF.FLAT || b.levels>3 ||
        b.flags&(BF.HISTORIC|BF.LANDMARK|BF.PART)) return false;
    let east=0,north=0;
    for (let i=0;i<b.ring.length;i+=2) {east+=b.ring[i];north+=b.ring[i+1];}
    east=east*2/b.ring.length+tile.originX-e;
    north=north*2/b.ring.length+tile.originY-n;
    const height=b.baseZ+b.height-h;
    const along=east*sy-north*cy;
    const depth=-along*cp+height*sp;
    return depth>0 && Math.hypot(east,north,height)<250 &&
      Math.abs(east*cy+north*sy)<depth*halfField*16/9 && Math.abs(along*sp+height*cp)<depth*halfField;
  }).map(b=>b.id));
  const tanks=new Set();
  await buildTilePayload({zone:0,x,y,level:0,key:`0/0/${x}/${y}`,quality:'high',distance:0,
    facadeEye:[e,n],pluginIds:[]},tile,{
    ground:{buildTerrain:()=>[]},
    buildings:{buildBuildings(input,opts) {
      return buildBuildings(input,{...opts,onResidentRoof(b,p) {
        if (visible.has(b.id) && (p.kind==='tank' || p.kind==='solar')) tanks.add(b.id);
      }});
    }},
  });
  t.diagnostic(`Olhão near terrace roofs ${tanks.size}/${visible.size}`);
  assert.ok(visible.size>=400 && tanks.size/visible.size>.70);
});

test('the three recorded ANGLE views meet the draw and GPU budget', () => {
  for (const report of ['gpu','gpu-compact']) {
    const views=JSON.parse(readFileSync(new URL(`./r39/${report}.json`,import.meta.url)));
    assert.deepEqual(Object.keys(views).sort(),[
      'amadora-suburb-200','lisboa-rua-augusta-200','porto-santa-catarina-200',
    ]);
    for (const [view,{baseline,candidate,deltaP95}] of Object.entries(views)) {
      assert.equal(baseline.frames,120,view);
      assert.equal(candidate.frames,120,view);
      assert.ok(candidate.draws-baseline.draws<=2,view);
      assert.ok(candidate.p95-baseline.p95<=.4,view);
      assert.equal(deltaP95,Number((candidate.p95-baseline.p95).toFixed(4)),view);
    }
  }
});
