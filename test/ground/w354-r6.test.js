import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LC, ROAD, RF, SURF } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildRoads, prepareWaterfront } from '../../client/ground/build.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { corridor } from '../../client/ground/corridor.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { roundFiveRoads } from './w354-r4-reference.mjs';

function fixture(bridge=true) {
  const tile=emptyTile(0,0,-58,444);
  tile.landcover.cls.fill(LC.GRASS);
  const height=bridge?42:0;
  tile.roads.push({id:777,cls:bridge?ROAD.MOTORWAY:ROAD.TERTIARY,pts:[35,200,211,200],
    z:[height,height],flags:bridge?RF.BRIDGE|RF.LIT:0,width:bridge?12:6,lanes:2,surface:SURF.ASPHALT});
  return tile;
}
const kerb=list=>list.find(m=>m.key==='gnd.kerb');
const styles=m=>new Set(m.attrs.aGroundStyle.array);

test('Ribeira granite has no geographic inlay in either sett or paving meshes',()=>{
  const text=readFileSync('client/ground/paving.js','utf8');
  const body=text.split('vec3 coursedGranite(')[1].split('return granite;')[0];
  assert.ok(body.includes('faceTone'));
  assert.doesNotMatch(body,/40287|163598|groundBand\(|inlay/);
});

test('viaduct retains passable road and lamp positions with open rails and twin stems',async()=>{
  const tile=fixture(), before=await roundFiveRoads();
  const old=before(tile),now=buildRoads(tile);
  const lamps=planStreetLamps(tile).lamps;
  assert.ok(lamps.length>0);
  assert.deepEqual(now.map(m=>m.key),old.map(m=>m.key));
  assert.deepEqual(now.find(m=>m.key==='gnd.asphalt'),old.find(m=>m.key==='gnd.asphalt'));
  const structure=kerb(now), palette=styles(structure);
  for(const s of [7,8,9,10,11]) assert.ok(palette.has(s));
  const ys=new Set();
  for(let i=0;i<structure.positions.length;i+=3) {
    if(structure.positions[i+1]<0) ys.add(Math.sign(-structure.positions[i+2]-200));
  }
  assert.deepEqual(ys,new Set([-1,1]));
  for(const lamp of lamps) assert.ok(Math.abs(lamp.y-200)<=6.98);
  assert.ok(structure.indices.length/3<2200);
  assert.ok(kerb(buildRoads(tile,{detail:0})).indices.length<structure.indices.length);
  assert.deepEqual(now,buildRoads(tile));
});

test('viaduct shifts a pier away from the mapped road underneath',()=>{
  const tile=fixture();
  tile.roads.push({id:778,cls:ROAD.SERVICE,pts:[123,120,123,340],z:[0,0],width:6,flags:0,surface:SURF.ASPHALT});
  const m=kerb(buildRoads(tile));
  let nearby=false;
  for(let i=0;i<m.positions.length;i+=3) if(m.positions[i+1]<0) {
    const d=Math.abs(m.positions[i]-123);
    assert.ok(d>3);
    if(d<12) nearby=true;
  }
  assert.ok(nearby);
});

test('grass verges and granite walls replace only inferred rural sidewalks',()=>{
  const tile=fixture(false),road=tile.roads[0];
  const result=buildRoads(tile);
  assert.ok(!result.some(m=>m.key==='gnd.calcada'));
  assert.ok(styles(kerb(result)).has(12));
  assert.ok(styles(kerb(result)).has(15));
  for (const flags of [RF.LIT,RF.SIDEWALK_RIGHT,RF.SIDEWALK_LEFT,RF.TUNNEL,RF.BRIDGE])
    assert.equal(corridor.country(tile,{...road,flags}),false);
  const city=fixture(false);
  city.landcover.cls.fill(LC.RESIDENTIAL);
  assert.equal(corridor.country(city,city.roads[0]),false);
  assert.deepEqual(result,buildRoads(tile));
});

test('v10 Round 6 cameras and road builds are deterministic with fixed source placements',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'No local v10 bake'
},async t=>{
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r6.json'));
  validateCameras(cameras,{complete:true});
  const read=tileReader('data/tiles-v10'),world=createWorld(read);
  const before=await roundFiveRoads(),seen=new Set(),opts={quality:'high',detail:1};
  let points=0,batches=0,prior=0,base=0,next=0;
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
    assert.ok(b.length<=a.length+1,key);
    assert.equal(count,tile.points.length);
    assert.ok(b.every(m=>m.positions.every(Number.isFinite)));
    const surface=kerb(b);
    if(c.name==='r6-beira') assert.ok(styles(surface).has(13));
    if(c.name==='r6-aldeia') assert.ok(styles(surface).has(14));
    if(c.name==='r6-minho') assert.ok(styles(surface).has(12));
    points+=count;
    prior+=a.length;
    batches+=b.length;
    for(const m of a) base+=m.indices.length/3;
    for(const m of b) next+=m.indices.length/3;
  }
  t.diagnostic([seen.size,'cells',points,'points',prior,'to',batches,'batches',base,'to',next,'triangles'].join(' '));
});
