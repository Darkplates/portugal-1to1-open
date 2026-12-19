import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {ARCH,BF,MAT,ROOF,STYLE} from '../../shared/enums.js';
import {project,tileOf,zoneForLonLat} from '../../shared/geo.js';
import {tileReader} from '../../tools/qa/pose/world.mjs';
import {terrainSampler} from '../../client/ground/terrain.js';
import {styleRuralBuildings} from '../../client/landscape/build.js';
import {buildBuildings} from '../../client/buildings/build.js';
import {corniceSeat} from '../../client/buildings/period-fronts.js';
import {housingFamily,FAMILY,SHORE,CERAMIC,NINETIES,MILLENNIUM,RECENT_GLASS} from '../../client/buildings/coast-housing.js';
import {building} from './fixture.js';

const flat={roofShape:ROOF.FLAT,roofHeight:0,levels:6,height:19,flags:0,
  archetype:ARCH.MODERN_APARTMENT,style:STYLE.SUBURBAN_GENERIC,groundZ:20,
  tags:{start_date:'2016',building:'apartments'},caop:{municipalityCode:'1107'}};
function family(b) {
  return housingFamily(b,{holes:[],area:118,ground:20,eave:20+b.height,roofShape:b.roofShape,
    finish:{arch:b.archetype,material:b.material,appearance:[0,0,0,0],rawSeed:b.seed}});
}

test('fishing housing is scoped by parish, use, age, size and authored finishes',()=>{
  const house=building({flags:0,levels:2,height:7,archetype:ARCH.TERRACED_HOUSE,
    material:MAT.PLASTER,caop:{parishCode:'131628'}});
  for(const parishCode of ['101102','131322','131628','110906','101407','151102','081003'])
    assert.equal(family({...house,caop:{parishCode}}),SHORE);
  assert.equal(family({...house,material:MAT.AZULEJO}),CERAMIC);
  for(const change of [{flags:BF.PART},{landmark:'site'},{flags:BF.LANDMARK},{levels:3},
    {tags:{start_date:'2006'}},{tags:{building:'warehouse'}},{material:MAT.GRANITE},
    {caop:{parishCode:'110901'}}]) assert.equal(family({...house,...change}),0);
});

test('apartment decades use explicit dates before inferred vintage across regions',()=>{
  for(const [year,expected] of [[1989,0],[1990,NINETIES],[2000,MILLENNIUM],
    [2010,RECENT_GLASS],[2020,RECENT_GLASS],[2021,0]]) {
    for(const municipalityCode of ['1107','0907','1316','3103','4203'])
      assert.equal(family(building({...flat,caop:{municipalityCode},tags:{start_date:String(year)}})),expected);
  }
  for(const change of [{material:MAT.GLASS},{flags:BF.HISTORIC},{minHeight:5},
    {tags:{building:'office'}},{levels:2}]) assert.equal(family(building({...flat,...change})),0);
});

test('a clipped roof valley away from the midpoint anchors the cornice below the lowest wall cut',()=>{
  const edge={a:[0,0],b:[12,0],ux:1,uy:0,len:12};
  const pitch={heightAt:()=>14,walls:[[0,0,14],[2,0,11.8],[5,0,14],[2,1,7],[14,0,8]]};
  assert.ok(Math.abs(corniceSeat(pitch,edge,14)-11.755)<1e-6);
  assert.ok(corniceSeat({heightAt:p=>p[0]===12?10:14},edge,14)<10);
});

// Intersect a horizontal section of the ledge with the actual wall quads.
// The facade can be set back from the footprint at a shared boundary.
function supported(shell,wall,front,back) {
  for(let i=wall.i;i<wall.end;i+=6){
    const v=shell.indices[i]*3, p=shell.positions;
    const x=p[v], z=p[v+2], dx=p[v+3]-x, dz=p[v+5]-z;
    const length2=dx*dx+dz*dz;
    const u=((back[0]-x)*dx+(back[2]-z)*dz)/length2;
    if(u<0 || u>1)continue;
    const side=q=>(q[0]-x)*dz-(q[2]-z)*dx;
    if(side(front)*side(back)>.001*length2)continue;
    const high=p[v+10]*(1-u)+p[v+7]*u;
    if(high>=back[1]-.001 && p[v+1]<=back[1])return true;
  }
  return false;
}

test('Viseu street neighbourhoods seat projected ledges at both ends and midspan',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  const read=tileReader('data/tiles-v10'),seen=new Set();
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r11.json'));
  let tested=0;
  for(const c of cameras.filter(c=>c.name.includes('viseu'))){
    const [tx,ty]=tileOf(0,...project(0,c.lon,c.lat));
    for(let x=tx-1;x<=tx+1;x++)for(let y=ty-1;y<=ty+1;y++){
      if(seen.has(x+'/'+y))continue;
      seen.add(x+'/'+y);
      const neighbours=[],spans=new Map();
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
        if(i||j)neighbours.push(read(0,x+i,y+j));
      const meshes=buildBuildings(styleRuralBuildings(read(0,x,y)),{quality:'high',detail:1,neighbours,
        onGeometry(b,key,i,end){
          if(!spans.has(b.id))spans.set(b.id,[]);
          spans.get(b.id).push({key,i,end});
        }});
      const shell=meshes.find(m=>m.key==='bld.facade'), roof=meshes.find(m=>m.key==='bld.roof.tile');
      for(const [id,list] of spans){
        const parts=list.filter(s=>s.key==='bld.roof.tile'),wall=list.find(s=>s.key==='bld.facade');
        const strip=parts.at(-1);
        if(!wall || parts.length<2 || strip.end-strip.i!==30)continue;
        // The ten-triangle ledge starts with its outside face and lid.
        const v=roof.indices[strip.i];
        const point=k=>roof.positions.subarray((v+k)*3,(v+k+1)*3);
        const mix=(a,b,t)=>point(a).map((q,i)=>q*(1-t)+point(b)[i]*t);
        const a=point(4),b=point(7);
        if(Math.hypot(a[0]-b[0],a[2]-b[2])<.3)continue;
        for(const t of [.1,.5,.9]){
          assert.ok(supported(shell,wall,mix(4,5,t),mix(7,6,t)),String(id));
          tested++;
        }
      }
    }
  }
  assert.ok(tested>0);
  console.log({contactSamples:tested});
});

test('a recessed storey meets the terrace and lid, retaining the footprint, crown and far LOD',()=>{
  const tile={zone:0,x:0,y:0,level:0,size:512,originX:0,originY:0,
    terrain:{n:2,heights:Float32Array.of(20,20,20,20)}};
  const build=(coastPolish,detail=1)=>buildBuildings(tile,{quality:'high',detail,coastPolish,infillPlan:[]});
  for(let id=1;id<=20;id++){
    tile.buildings=[building({...flat,id})];
    const meshes=build(true),m=meshes.find(m=>m.key==='bld.facade');
    if(!(m.attrs.aAppearance.array[2]&(8*FAMILY)))continue;
    assert.deepEqual(build(true),meshes);
    assert.deepEqual(build(true,0),build(false,0));
    const roof=meshes.find(m=>m.key==='bld.roof.flat');
    const floor=39-m.attrs.aFloorH.array[0];
    assert.equal(m.positions.length,32*3);
    for(let i=16;i<32;i++){
      const [x,y,z]=m.positions.subarray(i*3,i*3+3);
      assert.ok(x>1 && x<15 && z< -1 && z> -9);
      assert.ok(Math.abs(y-(i%4<2?floor:39))<.002);
      assert.ok(roof.positions.some((p,j)=>j%3===1 && Math.abs(p-y)<.002));
    }
    assert.equal(meshes.length,build(false).length);
    return;
  }
  assert.fail('expected a stepped apartment');
});

test('absolute housing poses exercise coastal tiles and apartment guards within the tile budget',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
},()=>{
  const read=tileReader('data/tiles-v10'),seen=new Set(),counts=Array(8).fill(0);
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r11.json'));
  let street=0,air=0,before=0,after=0,peak=0,stepped=0,rare=0,painted=0;
  for(const c of cameras){
    const zone=zoneForLonLat(c.lon,c.lat),[e,n]=project(zone,c.lon,c.lat),[x,y]=tileOf(0,e,n);
    const tile=styleRuralBuildings(read(zone,x,y));
    const h=c.h-terrainSampler(tile)(e-tile.originX,n-tile.originY);
    if(Math.abs(h-1.75)<.002)street++;
    else {assert.ok(h>=49.99 && h<=200.01,c.name);air++;}
    const key=[zone,x,y].join('/');
    if(seen.has(key))continue;
    seen.add(key);
    const spans=[];
    const a=buildBuildings(tile,{quality:'high',detail:1,coastPolish:false});
    const b=buildBuildings(tile,{quality:'high',detail:1,onGeometry(owner,k,i){
      if(k==='bld.facade')spans.push([owner,i]);
    }});
    const tris=ms=>ms.reduce((n,m)=>n+m.indices.length/3,0);
    before+=tris(a);
    after+=tris(b);
    peak=Math.max(peak,tris(b)/tris(a));
    assert.ok(tris(b)<=tris(a)*1.15 && b.length<=a.length,c.name);
    assert.ok(b.every(m=>m.positions.every(Number.isFinite)),c.name);
    const m=b.find(m=>m.key==='bld.facade');
    for(const [owner,i] of spans){
      const v=m.indices[i],kind=(m.attrs.aAppearance.array[v*4+2]>>10)&15;
      counts[kind&7]++;
      if(kind&8)stepped++;
      if(kind)assert.ok(!owner.landmark && !(owner.flags&(BF.PART|BF.LANDMARK)));
      if(owner.style===STYLE.ALENTEJO_WHITE && m.attrs.aFinish.array[v]===MAT.PLASTER &&
        m.attrs.aAppearance.array[v*4+1]&32768){
        painted++;
        const tint=(m.attrs.aSeedGrade.array[v*3]/65536*17.513+.173)%1;
        if(tint>=.925)rare++;
      }
    }
  }
  console.log({street,air,owners:seen.size,before,after,peak,counts,stepped,rare,painted});
  assert.ok(street>=8 && air>=5 && stepped && painted && rare<painted*.15);
  for(const kind of [SHORE,CERAMIC,NINETIES,MILLENNIUM,RECENT_GLASS])assert.ok(counts[kind]>0);
});
