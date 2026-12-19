import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import { ARCH,BF,MAT,ROOF,STYLE } from '../../shared/enums.js';
import { HISTORIC_CENTRES } from '../../shared/style-data.js';
import { project,tileOf,zoneForLonLat } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { terrainSampler } from '../../client/ground/terrain.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { DISTRICT,KEEP_COLOUR } from '../../client/buildings/district-finish.js';
import { accentPhase,renderPhase,RENDER,MUTED } from '../../client/buildings/suburban-belts.js';
import { building } from './fixture.js';

function sample(place,extra={},options={}) {
  const [lon,lat,style,municipalityCode]=place;
  const zone=zoneForLonLat(lon,lat),[originX,originY]=project(zone,lon,lat);
  const b=building({archetype:ARCH.TERRACED_HOUSE,style,levels:2,height:8,baseZ:20,
    groundZ:20,roofShape:ROOF.HIPPED,roofHeight:1.6,flags:0,caop:{municipalityCode},...extra});
  const tile={zone,x:0,y:0,originX,originY,size:512,level:0,
    terrain:{n:2,heights:Float32Array.of(20,20,20,20)},buildings:[b]};
  return buildBuildings(tile,{quality:'high',detail:1,infillPlan:[],...options});
}
const motif=ms=>ms.find(m=>m.key==='bld.facade').attrs.aAppearance.array[2];
const islands=[
  [-25.669,37.749,STYLE.AZORES,'4203'],[-27.2196,38.6552,STYLE.AZORES,'4301'],
  [-28.6294,38.5344,STYLE.AZORES,'4701'],[-25.5226,37.8217,STYLE.AZORES,'4205'],
  [-16.909,32.6644,STYLE.MADEIRA,'3103'],[-16.7665,32.7186,STYLE.MADEIRA,'3104'],
];

test('the seven remaining centres use existing masks and respect newer construction',()=>{
  const names=['Guarda','Bragança','Santarém','Tomar','Barcelos','Viana do Castelo'];
  const places=names.map(n=>HISTORIC_CENTRES.find(c=>c.name===n)).map(c=>[c.lon,c.lat,c.style]);
  places.push([-7.9094,38.571,STYLE.EVORA_HISTORIC,'0705']);
  for(const p of places){
    const a=sample(p);
    assert.ok(motif(a)&DISTRICT,p.join());
    assert.deepEqual(a,sample(p));
    assert.equal(motif(sample(p,{tags:{start_date:'1974'}}))&DISTRICT,0);
    for(const extra of [{flags:BF.LANDMARK},{landmark:'test'},{flags:BF.PART},
      {archetype:ARCH.CHURCH},{tags:{building:'warehouse'}}])
      assert.deepEqual(sample(p,extra),sample(p,extra,{districtPolish:false}));
  }
});

test('island town finish preserves tile indices, explicit paint, central Ponta Delgada and other municipalities',()=>{
  for(const place of islands){
    assert.ok(motif(sample(place))&DISTRICT,place.join());
    const ceramic={material:MAT.AZULEJO};
    const word=motif(sample(place,ceramic));
    assert.ok(word&KEEP_COLOUR);
    assert.equal(word&16383,motif(sample(place,ceramic,{districtPolish:false})));
    assert.ok(motif(sample(place,{facadeColor:0xe6c6a2}))&KEEP_COLOUR);
    for(const opts of [{quality:'low'},{detail:0},{detail:2}])
      assert.deepEqual(sample(place,{},opts),sample(place,{},{...opts,districtPolish:false}));
    assert.equal(motif(sample(place,{caop:{municipalityCode:'0000'}}))&DISTRICT,0);
  }
  assert.equal(motif(sample([-25.667,37.741,STYLE.AZORES,'4203']))&DISTRICT,0);
  assert.ok(motif(sample(islands[4],{appearanceVariant:'funchal-quinta'}))&DISTRICT);
});

test('collector wedge touches the lift lid, sits below its cylinder and shares the roof cutoff',()=>{
  const place=[-9.23,38.756,STYLE.SUBURBAN_GENERIC,'1115'];
  const record={seed:128,archetype:ARCH.MODERN_APARTMENT,levels:8,height:25,roofHeight:0,
    roofShape:ROOF.FLAT,tags:{building:'apartments',start_date:'1982'}};
  const ms=sample(place,record),old=sample(place,record,{districtPolish:false});
  assert.deepEqual(ms,sample(place,record));
  assert.equal(ms.length,old.length);
  const m=ms.find(m=>m.key==='bld.detail');
  const heights=[...m.positions].filter((_,i)=>i%3===1);
  // First twenty vertices are the four walls and lid of the lift housing.
  const lid=heights[16];
  assert.ok(lid>45);
  assert.equal(Math.min(...heights.slice(20,34)),lid);
  assert.ok(Math.abs(Math.max(...heights.slice(20,34))-lid-.94)<.001);
  assert.ok(Math.min(...heights.slice(34,70))<lid+.94);
  assert.ok(Math.max(...heights.slice(34,70))>lid+1.35);
  for(let i=20;i<70;i++){
    assert.ok(m.uvs[i*2]>4096);
    assert.ok(m.positions[i*3]>0 && m.positions[i*3]<16);
    assert.ok(m.positions[i*3+2]<0 && m.positions[i*3+2]>-10);
  }
  assert.deepEqual(sample(place,record,{detail:0}),sample(place,record,{detail:0,districtPolish:false}));
});

test('pre-2000 belt paint stays varied and strong terracotta remains a minority on the review cells',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  const read=tileReader('data/tiles-v10'),seen=new Set(),owners=new Set();
  const palette=[0,0,0,0,0];
  let accents=0;
  for(const c of JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r7.json'))){
    const [x,y]=tileOf(0,...project(0,c.lon,c.lat)),key=x+'/'+y;
    if(seen.has(key))continue;
    seen.add(key);
    const tile=styleRuralBuildings(read(0,x,y)),spans=[];
    const m=buildBuildings(tile,{quality:'high',detail:1,
      onGeometry(b,k,i,j){if(k==='bld.facade')spans.push({b,i,j});}}).find(m=>m.key==='bld.facade');
    for(const {b,i,j} of spans)for(let k=i;k<j;k+=6){
      const v=m.indices[k],word=m.attrs.aFinish.array[v];
      if(owners.has(b.id)||![RENDER,MUTED].includes(word&254))continue;
      owners.add(b.id);
      const seed=m.attrs.aSeedGrade.array[v*3]/65536;
      const phase=([scale,bias])=>(seed*scale+bias)%1;
      const wash=phase(renderPhase);
      palette[wash<.24?0:wash<.50?1:wash<.63?2:wash<=.81?3:4]++;
      if((word&254)===RENDER && phase(accentPhase)<.085)accents++;
    }
  }
  assert.ok(palette.every(n=>n>0));
  assert.ok(accents>0 && accents<owners.size*.15);
  console.log({olderBlocks:owners.size,palette,accents});
});

test('absolute district cameras preserve finite owner meshes and the triangle and batch limits',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  const read=tileReader('data/tiles-v10'),seen=new Set(),counts=new Map();
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r9.json'));
  let before=0,after=0,max=0,treated=0,solar=0;
  for(const c of cameras){
    const zone=zoneForLonLat(c.lon,c.lat);
    const [e,n]=project(zone,c.lon,c.lat),[x,y]=tileOf(0,e,n);
    const tile=styleRuralBuildings(read(zone,x,y)),range=Number(c.name.split('-').at(-1));
    const h=terrainSampler(tile)(e-tile.originX,n-tile.originY);
    assert.ok(Math.abs(c.h-h-(range===200?100:1.75))<.002,c.name);
    counts.set(range,(counts.get(range)??0)+1);
    const key=[zone,x,y].join('/');
    if(seen.has(key))continue;
    seen.add(key);
    const ids=new Set();
    function build(districtPolish) {
      const spans=[];
      const meshes=buildBuildings(tile,{districtPolish,detail:1,quality:'high',
        onGeometry(b,key,start,end){spans.push({b,key,start,end});}});
      if (districtPolish) for(const {b,key,start,end} of spans){
        const m=meshes.find(m=>m.key===key);
        if(key==='bld.facade' && m.attrs.aAppearance.array[4*m.indices[start]+2]&DISTRICT)ids.add(b.id);
        if((key==='bld.detail'||key==='bld.roof.tile') && end-start>=108){
          const first=m.indices[start];
          if(m.uvs[first*2]>4096 && Math.abs(m.positions[(first+22)*3+1]-m.positions[(first+20)*3+1]-.94)<.001)solar++;
        }
      }
      return meshes;
    }
    const a=build(false),b=build(true);
    treated+=ids.size;
    assert.ok(b.every(m=>m.positions.every(Number.isFinite)));
    const shell=ms=>ms.find(m=>m.key==='bld.facade');
    assert.deepEqual(shell(a)?.positions,shell(b)?.positions,c.name);
    for(const name of ['aFloorH','aGroundFloorH','aBayW','aRoofline'])
      assert.deepEqual(shell(a)?.attrs[name],shell(b)?.attrs[name],c.name);
    const tris=ms=>ms.reduce((n,m)=>n+m.indices.length/3,0);
    before+=tris(a);after+=tris(b);max=Math.max(max,tris(b)/tris(a));
    assert.ok(b.length<=a.length,c.name);
    assert.ok(tris(b)<=tris(a)*1.15,c.name);
  }
  assert.equal(counts.get(200),8);
  assert.equal(counts.get(10)+counts.get(50),16);
  console.log({districtCells:seen.size,before,after,max,treated,solar});
  assert.ok(treated>0 && solar>0);
});
