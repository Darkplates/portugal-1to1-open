import { Mesh } from '../../client/props/mesh.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyTile } from '../../shared/tilecodec.js';
import { AREA, LC, PT, ROAD, RF } from '../../shared/enums.js';
import { buildProps } from '../../client/props/build.js';
import { streetSites } from '../../client/props/street-sites.js';
import { crossing, views, guide, fairs, locations } from '../../client/props/wayfinding-data.js';
import { WAYS, wayKey } from '../../client/props/wayfinding.js';

function fixture() {
  const tile=emptyTile(0,0,0,0);
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.roads=[{id:1,cls:ROAD.RESIDENTIAL,pts:[50,100,450,100],width:6,z:[0,0]}];
  return tile;
}
const point=(id,kind,x,y)=>({id,kind,x,y,z:0,dir:-1,attr:0});
const first=set=>set.values().next().value;

test('a surveyed crossing moves one mast to the approach verge and keeps the untagged light',()=>{
  const t=fixture();
  const id=[...crossing].find(([,s])=>s===1)[0];
  t.points=[point(id,PT.TRAFFIC_SIGNALS,151,100),point(42,PT.TRAFFIC_SIGNALS,252,100)];
  const near=buildProps(t,{yards:false});
  assert.deepEqual(near,buildProps(t,{yards:false}));
  const far=buildProps(t,{yards:false,detail:0});
  for(const name of ['traffic-signals','crossing-signals']){
    const {matrices}=near.instances.find(v=>v.model===name);
    assert.equal(matrices.length,16);
    assert.deepEqual(far.instances.find(v=>v.model===name+'@far').matrices,matrices);
    if(name==='crossing-signals') {
      assert.ok(matrices[12]<151 && -matrices[14]<97);
      assert.ok(matrices[8]>.9);
    }
  }
  t.landcover.cls.fill(LC.WATER);
  assert.equal(streetSites(t).length,0);
  assert.equal(buildProps(t,{yards:false}).instances.find(v=>v.model==='traffic-signals').matrices.length,32);
});

test('direction boards require exact guidepost IDs and safe placement',()=>{
  const t=fixture();
  for(const [id,[kind,label]] of guide) {
    t.points=[point(id,PT.POI_OTHER,156,106)];
    const items=streetSites(t);
    assert.equal(items.length,1);
    assert.equal(items[0].model,wayKey(kind,label));
    assert.deepEqual(items,streetSites(t));
  }
  t.points[0].id=42;
  assert.deepEqual(streetSites(t),[]);
});

test('motorway boards are upstream of a real exit and reject bridges',()=>{
  const [key,rows]=Object.entries(locations).find(([,rows])=>rows.some(([,x,y,label])=>
    x>70 && x<440 && y>45 && y<465 && !['base','tower'].includes(label)));
  const [,x,y,label]=rows.find(([,x,y,label])=>x>70 && x<440 && y>45 && y<465 && !['base','tower'].includes(label));
  const [z,tx,ty]=key.split('/').map(Number);
  const t=emptyTile(z,0,tx,ty);
  t.landcover.cls.fill(LC.BUILTUP);
  t.roads=[{id:8,cls:ROAD.MOTORWAY,pts:[x-50,y,x+50,y],width:12,z:[0,0]}];
  const b=streetSites(t).find(v=>v.model===wayKey('exit',label));
  assert.ok(b.x<x && b.y<y-6);
  t.roads[0].flags=RF.BRIDGE;
  assert.deepEqual(streetSites(t),[]);
});

test('tower placement requires the original beach polygon and dry land',()=>{
  const t=emptyTile(0,0,-203,-63);
  t.terrain.heights.fill(2);
  t.landcover.cls.fill(LC.SAND);
  assert.deepEqual(streetSites(t),[]);
  t.areas=[{cls:AREA.BEACH,rings:[[5,5,205,5,205,255,5,255]]}];
  assert.equal(streetSites(t).filter(p=>p.model==='rescue-tower').length,2);
  t.landcover.cls.fill(LC.SEA);
  assert.deepEqual(streetSites(t),[]);
});

test('seats yield to an existing bench and historic fair IDs alone cannot place stalls',()=>{
  const t=fixture();
  t.points=[point(first(views),PT.VIEWPOINT,155,117),point(first(fairs),PT.POI_OTHER,252,118)];
  assert.deepEqual(streetSites(t).map(p=>p.model),['lookout-seat']);
  t.points.push(point(43,PT.BENCH,155,119),point(44,PT.TREE,253,118));
  assert.ok(!streetSites(t).some(p=>['lookout-seat','market-stall'].includes(p.model)));
});

test('all guide arrows leave a clear gap before the first letter in viewer coordinates',()=>{
  for(const [key,build] of Object.entries(WAYS)) {
    if(!key.startsWith('guide-'))continue;
    const m=new Mesh();
    build(m,false);
    let arrow=-Infinity,first=Infinity;
    for(let i=0;i<m.positions.length;i+=3) {
      const x=-m.positions[i],z=m.positions[i+2];
      if(Math.abs(z+.174)<1e-6)arrow=Math.max(arrow,x);
      if(Math.abs(z+.176)<1e-6)first=Math.min(first,x);
    }
    assert.ok(Number.isFinite(first-arrow) && first-arrow>.08,key);
  }
});

test('a viewpoint on the road moves its rail and seat together onto the verge',()=>{
  const t=fixture();
  t.points=[point(first(views),PT.VIEWPOINT,185,101)];
  const [rail,seat]=streetSites(t);
  assert.equal(rail.model,'lookout-rail');
  assert.equal(seat.model,'lookout-seat');
  assert.ok(rail.y>105 && seat.y>rail.y);
  assert.equal(buildProps(t,{yards:false}).instances.find(b=>b.model==='lookout-rail').matrices.length,16);
});
