import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {test} from 'node:test';
import {ARCH,BF} from '../../shared/enums.js';
import {project,tileOf} from '../../shared/geo.js';
import {tileReader} from '../../tools/qa/pose/world.mjs';
import {terrainSampler} from '../../client/ground/terrain.js';
import {styleRuralBuildings} from '../../client/landscape/build.js';
import {cleanRing,containsPoint} from '../../client/buildings/polygon.js';
import {minhoEdges} from '../../client/buildings/minho.js';
import {buildBuildings} from '../../client/buildings/build.js';
import {largeUse,serviceSites,DECK,SCHOOL,HEALTH,HALL,RETAIL,WORKS,FUEL} from '../../client/buildings/large-buildings.js';

test('large use combines direct tags and decoded uses, excluding landmarks and parts',()=>{
  const b={archetype:ARCH.GENERIC,flags:0};
  for(const [tags,kind] of [[{building:'school'},SCHOOL],[{amenity:'college'},SCHOOL],
    [{healthcare:'clinic'},HEALTH],[{amenity:'hospital'},HEALTH],[{leisure:'sports_hall'},HALL],
    [{shop:'supermarket'},RETAIL],[{building:'warehouse'},WORKS],[{landuse:'industrial'},WORKS],
    [{building:'roof',amenity:'fuel'},FUEL],[{building:'apartments',landuse:'industrial'},0]]) {
    assert.equal(largeUse({...b,tags}),kind);
    for(const flags of [BF.LANDMARK,BF.PART,BF.HISTORIC,BF.OUTLINE_HAS_PARTS])
      assert.equal(largeUse({...b,tags,flags}),0);
  }
  assert.equal(largeUse({...b,archetype:ARCH.SCHOOL}),SCHOOL);
  assert.equal(largeUse({...b,archetype:ARCH.HOSPITAL}),HEALTH);
});

test('equipment clears concave returns, courtyard holes and existing service cores',()=>{
  const ring=[[0,0],[90,0],[90,27],[32,27],[32,81],[0,81]];
  const holes=[[[19,2],[19,12],[29,12],[29,2]]];
  const edges=minhoEdges(ring).sort((a,b)=>b.len-a.len);
  const sites=serviceSites({ring,holes,modern:{site:{x:65,y:6}}},edges);
  assert.ok(sites.length>=2);
  for(const {x,y} of sites){
    assert.ok(Math.hypot(x-65,y-6)>=10);
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16,u=x+4.8*Math.cos(a),v=y+4.8*Math.sin(a);
      assert.ok(containsPoint(ring,u,v) && !containsPoint(holes[0],u,v));
    }
  }
});

const available=existsSync('data/tiles-v10');
const read=available && tileReader('data/tiles-v10');
const build=(t,largeBuildings,extra={})=>buildBuildings(t,{detail:1,quality:'high',largeBuildings,...extra});
const triangles=ms=>ms.reduce((n,m)=>n+m.indices.length/3,0);
const samples=[
  [84,-551,1580422634,DECK],[-80,328,678488248,WORKS],[35,-572,656615055,SCHOOL],
  [35,-574,-20395708,HEALTH],[33,-574,178471106,HALL],[-194,-194,1125325214,RETAIL],
  [85,-551,465263830,FUEL],[-78,328,-6547280,HEALTH],
];

test('Tavira L plan and public buildings retain top and roof batches across repeats',
  {skip:!available},()=>{
  for(const [x,y,id,kind] of samples) {
    const t=styleRuralBuildings(read(0,x,y)),spans=[];
    const b=t.buildings.find(o=>o.id===id);
    const raw=structuredClone(b);
    const ms=build(t,true,{onGeometry(owner,key,i,end){
      if(owner.id===id && key.startsWith('bld.roof.')) spans.push([key,i,end]);
    }});
    assert.deepEqual(b,raw);
    assert.deepEqual(ms,build(t,true));
    assert.deepEqual(build(t,true,{detail:0}),build(t,false,{detail:0}));
    assert.ok(ms.every(m=>m.positions.every(Number.isFinite)));
    const [key,index,end]=spans[0],m=ms.find(m=>m.key===key);
    const vertices=m.indices.subarray(index,end);
    assert.ok(vertices.some(v=>Math.floor((m.attrs.aRoofFinish.array[v]-34000)/180)===kind),String(id));
    const top=Math.max(...Array.from(vertices,v=>m.positions[v*3+1]));
    assert.ok(Math.abs(top-b.groundZ-b.height)<.02,String(id));
    if(kind===HALL || kind===WORKS)assert.ok((end-index)/3>8);
    if(kind===DECK){
      assert.ok(spans.length>=2);
      const ring=cleanRing(b.ring);
      for(const [,start,stop] of spans.slice(1)) for(const v of m.indices.subarray(start,stop)){
        assert.ok(containsPoint(ring,m.positions[3*v],-m.positions[3*v+2]));
        assert.ok(m.positions[3*v+1]<=top);
      }
    }
  }
});

test('large roof triangle and batch deltas on built-up and industrial v10 owners',
  {skip:!available},t=>{
  const tiles=[...samples.map(a=>a.slice(0,2)),[-172,-198],[-172,-207],[-174,-200],[-83,340],[-79,339],
    [-142,-143],[-130,-235],[-130,-233],[22,-551],[33,-575],[37,-573],[-174,-198],[-79,330],[-52,410]];
  let peak=0,calls=0;
  for(const [x,y] of tiles){
    const local=styleRuralBuildings(read(0,x,y));
    const a=build(local,false),b=build(local,true);
    const before=triangles(a),after=triangles(b);
    assert.ok(after<=before*1.15 && b.length<=a.length,[x,y].join('/'));
    peak=Math.max(peak,after/before-1);calls=Math.max(calls,b.length-a.length);
    t.diagnostic([x,y,before,after,a.length,b.length].join(' '));
  }
  t.diagnostic(JSON.stringify({peak,calls}));
});

test('full scene cameras use absolute elevations in each near and air pair',{skip:!available},()=>{
  const views=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r13.json'));
  assert.equal(views.length,samples.length*2);
  for(const c of views){
    const [e,n]=project(0,c.lon,c.lat),tile=read(0,...tileOf(0,e,n));
    const above=c.h-terrainSampler(tile)(e-tile.originX,n-tile.originY);
    assert.ok(c.eye===undefined && Number.isFinite(c.pitch) && Number.isFinite(c.yaw));
    assert.ok(/-(air|roof)$/.test(c.name) ? above>30 && above<=100 : above>1.7 && above<6);
  }
});
