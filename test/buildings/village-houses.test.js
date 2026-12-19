import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { pitchedRoof } from '../../client/buildings/roofs.js';
import { STREET, VILLAGE, villageCandidate, villageContext } from '../../client/buildings/village-houses.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { ARCH, BF, LC, MAT, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { building, sizes } from './fixture.js';

const detached = (attrs = {}) => building({
  height: 8, levels: 2, archetype: ARCH.DETACHED_HOUSE, style: STYLE.MINHO_GRANITE,
  flags: BF.HEIGHT_ESTIMATED, tags: { building: 'detached', start_date: '1983' }, ...attrs,
});

test('survey use, dates and explicit materials protect older and unlike buildings', () => {
  for (const date of ['1965', '1974-05', '2005'])
    assert.ok(villageCandidate(detached({ tags: { building: 'house', start_date: date } })));
  for (const date of ['1751', '1964', '2006', '2020'])
    assert.equal(villageCandidate(detached({ tags: { building: 'house', start_date: date } })), false, date);
  for (const attrs of [
    { landmark: 'handmade' }, { flags: BF.PART }, { flags: BF.HISTORIC },
    { material: MAT.GRANITE }, { facadeColor: 0xbb240f }, { minHeight: 1.2 },
    { tags: { building: 'warehouse' } }, { tags: { building: 'house', historic: 'manor' } },
    { tags: { building: 'house', 'building:material': 'granite' } },
    { tags: { building: 'house', shop: 'convenience' } },
    { tags: { building: 'house', amenity: 'school' } },
    { archetype: ARCH.RURAL_HOUSE, tags: { building: 'house' } },
    { archetype: ARCH.DETACHED_HOUSE, appearanceEra: '1930-1960', tags: { building: 'yes' } },
  ]) assert.equal(villageCandidate(detached(attrs)), false, JSON.stringify(attrs));
});

test('detached settlement inference respects region, historic cores and adjoining houses', () => {
  const b = detached();
  const getContext = ({ lon=-8.28, lat=41.27, zone=0, cover=LC.RESIDENTIAL, neighbours=[] }={}) => {
    const [originX, originY] = project(zone,lon,lat);
    return villageContext({
      tile:{zone,level:0,size:512,originX,originY,landcover:{n:1,cls:[cover]},roads:[]},
      flight:true, detail:1, neighbours:[], context:{street:()=>({partyRanges:()=>neighbours})},
    }, { quality:'high' });
  };
  const g = (...more) => ({
    ring:[[12,12],[28,12],[28,22],[12,22]], area:160, ground:20,eave:25,top:28,
    roofShape:ROOF.HIPPED,
    finish:{key:'bld.facade',appearance:[0,0,0]},
    ...more[0],
  });
  assert.ok(getContext().prepare(b,g()));
  assert.equal(getContext({lat:39.49}).prepare(b,g()), undefined);
  assert.ok(getContext({lat:39.51}).prepare(b,g()));
  assert.equal(getContext({cover:LC.INDUSTRIAL}).prepare(b,g()), undefined);
  assert.equal(getContext({cover:LC.FARMLAND}).prepare(b,g()), undefined);
  assert.equal(getContext({neighbours:[[0,2]]}).prepare(b,g()), undefined);
  assert.equal(getContext().prepare(b,g({location:{}})), undefined);
  assert.equal(getContext({lon:-16.9,lat:32.7,zone:1}), undefined);
  const shaped=g({roofShape:ROOF.GABLED});
  shaped.finish.rawSeed=71;
  const contour=shaped.ring.map(point=>point.slice());
  shaped.pitch=pitchedRoof(shaped.ring,ROOF.GABLED,-1,25,3,false);
  const explicit={...shaped,finish:{...shaped.finish}};
  getContext().prepare(b,shaped);
  getContext().prepare(detached({tags:{...b.tags,'roof:shape':'gabled'}}),explicit);
  assert.equal(explicit.roofShape,ROOF.GABLED);
  assert.equal(shaped.roofShape,ROOF.HIPPED);
  assert.deepEqual(shaped.ring,contour);
  const roofZ=shaped.pitch.faces.flat().map(point=>point[2]);
  assert.ok(Math.abs(Math.max(...roofZ)-28)<.001 && Math.abs(Math.min(...roofZ)-25)<.001);
});

const available=existsSync('data/tiles-v10/manifest.json');
const read=available && tileReader('data/tiles-v10');
const opts={quality:'high',detail:1,infillPlan:[]};

test('opaque verandas, eaves and courtyard walls share the existing pitched batch',()=>{
  const tile=emptyTile(0,0,...tileOf(0,...project(0,-8.4,41.36)));
  tile.landcover.cls.fill(LC.RESIDENTIAL);
  tile.roads=Array.from({length:7},(_,i)=>{
    const y=60+i*64;
    return {cls:ROAD.RESIDENTIAL,width:6,pts:Float32Array.of(0,y,512,y)};
  });
  tile.buildings=Array.from({length:112},(_,i)=>{
    const x=8+i%16*31,y=70+Math.floor(i/16)*64;
    return detached({id:127+i,baseZ:0,groundZ:0,height:8.6,roofHeight:1.55,
      ring:Float32Array.of(x,y,x+12,y,x+12,y+9,x,y+9)});
  });
  const baseline=buildBuildings(tile,{...opts,villageHouses:false});
  for(const [seed,triangles,minNorth] of [[66,102,68.6],[16384,74,63.9]]){
    tile.buildings[0].seed=seed;
    const roofRanges=[];
    const meshes=buildBuildings(tile,{...opts,onGeometry(b,key,start,end){
      if(b.id===127 && key==='bld.roof.tile') roofRanges.push([start,end]);
    }});
    assert.deepEqual(meshes.map(m=>m.key),baseline.map(m=>m.key));
    const [start,end]=roofRanges[1];
    assert.equal((end-start)/3,triangles);
    const roof=meshes.find(m=>m.key==='bld.roof.tile');
    let south=Infinity;
    for(const vertex of roof.indices.subarray(start,end)) {
      assert.ok(roof.positions[vertex*3+1]<=8.6);
      south=Math.min(south,-roof.positions[vertex*3+2]);
    }
    assert.ok(south>=minNorth-.25 && south<=minNorth+.4);
  }
});

test('village camera tiles have deterministic batches, checked elevations and bounded triangle deltas',
  {skip:!available}, t=>{
  const poses=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r15.json','utf8'));
  const tiles=new Map(), get=(x,y)=>{
    const key=[x,y].join('/');
    if(!tiles.has(key)) {
      const tile=read(0,x,y);
      tiles.set(key,tile && styleRuralBuildings(tile));
    }
    return tiles.get(key);
  };
  const owner=new Map();
  for(const p of poses){
    const [e,n]=project(0,p.lon,p.lat),[x,y]=tileOf(0,e,n);
    const tile=get(x,y);
    assert.ok(tile);
    const h=p.h-terrainSampler(tile)(e-tile.originX,n-tile.originY);
    assert.ok(p.name.endsWith('-street') ? h>2 && h<3 : h>=60 && h<=120,p.name);
    owner.set([x,y].join('/'),tile);
  }
  assert.equal(poses.length,14);
  assert.equal(poses.filter(p=>p.name.endsWith('-street')).length,7);
  const sum={baseline:0,candidate:0,maxDelta:0,maxPct:0,drawIncrease:0,changedBuildings:0};
  for(const [key,tile] of owner){
    const neighbours=[];
    for(let x=tile.x-1;x<=tile.x+1;x++)for(let y=tile.y-1;y<=tile.y+1;y++){
      if(x===tile.x && y===tile.y)continue;
      const n=get(x,y);
      if(n)neighbours.push(n);
    }
    const options={...opts,neighbours};
    const spans=[];
    const a=buildBuildings(tile,{...options,villageHouses:false});
    const b=buildBuildings(tile,{...options,onGeometry(o,k,i,end){spans.push([o,k,i,end]);}});
    assert.deepEqual(b,buildBuildings(tile,options),key);
    assert.deepEqual(buildBuildings(tile,{...options,detail:0}),
      buildBuildings(tile,{...options,detail:0,villageHouses:false}),key);
    assert.deepEqual(b.map(m=>m.key),a.map(m=>m.key),key);
    const {triangles:baseline,groups:draws}=sizes(a);
    const {triangles:candidate,groups:next}=sizes(b);
    const delta=candidate-baseline, pct=100*delta/baseline;
    assert.ok(pct<=8,key);
    for(const mesh of b) assert.ok(mesh.positions.every(Number.isFinite),key);
    const byKey=new Map(b.map(mesh=>[mesh.key,mesh]));
    const changed=new Set();
    for(const [o,k,i,end] of spans){
      if(k!=='bld.facade') continue;
      const m=byKey.get(k);
      const words=m.attrs.aFinish.array;
      if(!m.indices.subarray(i,end).some(v=>words[v]===VILLAGE || words[v]===STREET))continue;
      changed.add(o.id);
      assert.ok(villageCandidate(o));
      for(const v of m.indices.subarray(i,end))
        assert.ok(m.positions[v*3+1]<=o.groundZ+o.height+.025,key);
    }
    sum.baseline+=baseline;
    sum.candidate+=candidate;
    sum.maxDelta=Math.max(sum.maxDelta,delta);
    sum.maxPct=Math.max(sum.maxPct,pct);
    sum.drawIncrease=Math.max(sum.drawIncrease,next-draws);
    sum.changedBuildings+=changed.size;
    t.diagnostic(JSON.stringify({key,baseline,candidate,delta,pct,draws,next,finishCount:changed.size}));
  }
  t.diagnostic(JSON.stringify(sum));
  assert.ok(owner.size>=7 && sum.changedBuildings>30);
});
