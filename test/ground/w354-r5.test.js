import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { PT, ROAD, RF, SURF } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildRoads, prepareWaterfront } from '../../client/ground/build.js';
import { approaches, approachMode } from '../../client/ground/approach.js';
import { offsetPolyline } from '../../client/ground/lines.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { roundFourRoads } from './w354-r4-reference.mjs';

const way=(cls,pts,flags=0)=>({id:1,cls,pts,z:Array(pts.length/2).fill(0),flags,
  surface:SURF.ASPHALT,width:4.5,lanes:1});
function mode(tile,road) {
  return approachMode(approaches(tile),{road,width:road.width,
    path:offsetPolyline(road.pts,road.z,road.width/2)},0);
}

test('slip noses require a connected one-way branch at the same grade',()=>{
  const tile=emptyTile(0,0,0,0);
  tile.roads.push(way(ROAD.MOTORWAY,[20,10,20,40,20,80]));
  const slip=way(ROAD.LINK,[20,40,30,70],RF.ONEWAY);
  tile.roads.push(slip);
  assert.equal(mode(tile,slip),57);
  slip.pts=[20,40,10,70];
  assert.equal(mode(tile,slip),58);
  slip.z[0]=5;
  assert.equal(mode(tile,slip),0);
  slip.z[0]=0;
  slip.flags=0;
  assert.equal(mode(tile,slip),0);
  slip.flags=RF.ONEWAY;
  slip.pts=[30,10,20,40];
  assert.equal(mode(tile,slip),-57.5);
});

test('portal treatment stays on the exposed aligned road at the baked tunnel grade',()=>{
  const tile=emptyTile(0,0,0,0);
  const underground=way(ROAD.TRUNK,[40,20,40,100],RF.TUNNEL);
  underground.z.fill(-8);
  tile.roads.push(underground);
  assert.deepEqual(buildRoads(tile),[]);
  const surface=way(ROAD.TRUNK,[40,1,40,20]);
  surface.lanes=2;
  assert.equal(mode(tile,surface),-61);
  surface.pts=[1,20,40,20];
  assert.equal(mode(tile,surface),0);
});

test('service entrances use endpoint stationing and reject unrelated or clipped roads',()=>{
  const tile=emptyTile(0,0,0,0);
  const road=way(ROAD.SERVICE,[1,20,31,20]);
  tile.roads.push(road);
  assert.equal(mode(tile,road),0);
  tile.points.push({kind:PT.PARKING_ENTRANCE,x:31,y:20,z:0});
  assert.equal(mode(tile,road),-55);
  const data=buildRoads(tile).find(m=>m.key==='gnd.asphalt').attrs.aGroundPacked.array;
  assert.equal(data[0],30*16);
  assert.equal(data[2],55*8);
  tile.points[0].z=4;
  assert.equal(mode(tile,road),0);
  road.id=217299526;
  assert.equal(mode(tile,road),0);
  tile.originX=-86521.5;
  tile.originY=-98957.1;
  assert.equal(mode(tile,road),-56);
  road.cls=ROAD.FOOTWAY;
  road.surface=SURF.WOOD;
  assert.equal(mode(tile,road),53);
});

test('Carris stone strips occupy the rail batch and leave a clear flangeway',async()=>{
  const tile=emptyTile(0,0,-171,-207);
  const road=way(ROAD.TRAM,[100,100,130,100]);
  road.width=0.9;
  tile.roads.push(road);
  const base=(await roundFourRoads())(tile), current=buildRoads(tile);
  const rail=meshes=>meshes.find(m=>m.key==='gnd.rail');
  const m=rail(current);
  assert.equal(rail(base).indices.length,m.indices.length);
  assert.deepEqual(current.map(m=>m.key),base.map(m=>m.key));
  const heights=[59,53,55], styles=m.attrs.aGroundStyle.array;
  assert.deepEqual(new Set(styles),new Set([0,1,2]));
  for(let i=0;i<styles.length;i++) {
    assert.equal(Math.round(m.positions[3*i+1]*1000),heights[styles[i]]);
  }
});

test('Round 5 poses, deterministic road meshes and placement counts on v10', {
  skip:!existsSync('data/tiles-v10/manifest.json') && 'No local v10 bake',
},async t=>{
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r5.json'));
  validateCameras(cameras,{complete:true});
  const read=tileReader('data/tiles-v10'),world=createWorld(read);
  const before=await roundFourRoads(),seen=new Set(),opts={quality:'high',detail:1};
  let points=0,batches=0,base=0,next=0;
  for(const c of cameras) {
    assert.ok(Number.isFinite(c.h) && c.eye===undefined);
    assert.equal(checkPose(world,c).before.bad,false,c.name);
    const z=zoneForLonLat(c.lon,c.lat),xy=tileOf(0,...project(z,c.lon,c.lat));
    const key=[z,...xy].join('/');
    if(seen.has(key)) continue;
    seen.add(key);
    const tile=read(z,...xy);
    await prepareWaterfront(tile);
    const count=tile.points.length;
    const a=before(tile,opts),b=buildRoads(tile,opts);
    assert.deepEqual(b,buildRoads(tile,opts),key);
    assert.deepEqual(b.map(m=>m.key),a.map(m=>m.key),key);
    assert.equal(count,tile.points.length);
    assert.ok(b.every(m=>m.positions.every(Number.isFinite)));
    points+=count;
    batches+=b.length;
    for(const m of a) base+=m.indices.length/3;
    for(const m of b) next+=m.indices.length/3;
  }
  t.diagnostic([seen.size,'cells',points,'points',batches,'batches',base,'to',next,'triangles'].join(' '));
});

test('Algarve boardwalks have open post spans and keep the original deck and batch count',async()=>{
  const tile=emptyTile(0,0,0,-560);
  const road=way(ROAD.FOOTWAY,[10,20,50,20],RF.BRIDGE);
  road.width=3;
  road.z=[1,1];
  road.surface=SURF.WOOD;
  tile.roads.push(road);
  const previous=await roundFourRoads();
  const base=previous(tile), current=buildRoads(tile);
  const mesh=(list,key)=>list.find(m=>m.key===key);
  assert.deepEqual(current.map(m=>m.key),base.map(m=>m.key));
  assert.deepEqual(mesh(base,'gnd.asphalt').positions,mesh(current,'gnd.asphalt').positions);
  const rail=mesh(current,'gnd.kerb');
  assert.ok(rail.attrs.aGroundStyle.array.every(style=>style===6));
  assert.ok(rail.positions.every(Number.isFinite));
  assert.ok(rail.indices.length/3<500);
  // No solid side panel spans the 40 m between deck and handrail.
  for(let i=0;i<rail.indices.length;i+=3) {
    const ids=rail.indices.subarray(i,i+3);
    const x=Array.from(ids,j=>rail.positions[j*3]),h=Array.from(ids,j=>rail.positions[j*3+1]);
    if(Math.max(...x)-Math.min(...x)>1) assert.ok(Math.max(...h)-Math.min(...h)<0.23);
  }
  // Tiles and their cached deck surveys are immutable during a build.
  const concrete=emptyTile(0,0,0,-560);
  concrete.roads.push({...road,surface:SURF.CONCRETE});
  assert.deepEqual(buildRoads(concrete),previous(concrete));
});
