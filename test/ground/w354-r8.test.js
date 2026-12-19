import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import { AREA,ARCH,LC,PT,ROAD,RF } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildAreas,buildRoads,buildTerrain } from '../../client/ground/build.js';
import { islandInterior } from '../../client/ground/roadside.js';
import { stationPlans } from '../../client/ground/forecourts.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { createWorld,tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { roundSevenAreas } from './w354-r4-reference.mjs';
import { targets } from './w354-r8-targets.mjs';

function fixture() {
  const tile=emptyTile(0,0,20,20);
  tile.landcover.cls.fill(LC.BUILTUP);
  return tile;
}
const rect=Float32Array.of(42,40,58,40,58,60,42,60);
const styles=m=>new Set(m.find(x=>x.key==='gnd.kerb')?.attrs.aGroundStyle.array);
function modes(list) {
  const m=list.find(x=>x.key==='gnd.asphalt');
  const a=m.attrs.aGroundPacked?.array??m.attrs.aGround.array;
  const s=m.attrs.aGroundPacked?8:1,out=new Set();
  for(let i=2;i<a.length;i+=4) out.add(a[i]/s);
  return [...out];
}

test('disabled bay bit requires surveyed capacity and excluded parking has no stalls',()=>{
  const tile=fixture(),area={cls:AREA.PARKING,id:42,rings:[rect]};
  tile.areas.push(area);
  const a=buildAreas(tile);
  assert.deepEqual(modes(a),[4002]);
  assert.deepEqual(styles(a),new Set([10,18,19]));
  area.id=938096614;
  const b=buildAreas(tile);
  assert.deepEqual(modes(b),[4002.25]);
  assert.equal(a[1].indices.length-b[1].indices.length,60);
  tile.roads.push({cls:ROAD.SERVICE,width:2,pts:[35,59,65,59]});
  const shifted=buildAreas(tile)[0].attrs.aGroundPacked.array;
  assert.equal(shifted[2],4002.25*8);
  assert.equal(shifted[3],7*128+1);
  tile.roads[0].width=45;
  assert.deepEqual(modes(buildAreas(tile)),[4002]);
  tile.roads.length=0;
  area.id=452995391;
  const c=buildAreas(tile);
  assert.deepEqual(modes(c),[0]);
  assert.equal(styles(c).size,0);
});

test('fuel evidence and mapped roofs control concrete, shade and plain pump plinths',()=>{
  const tile=fixture();
  tile.buildings.push({id:42,archetype:ARCH.ROOF_ONLY,ring:rect,holes:[]});
  assert.deepEqual(stationPlans(tile),[]);
  tile.points.push({kind:PT.FUEL,x:50,y:50,z:0});
  assert.equal(stationPlans(tile).length,1);
  const a=buildAreas(tile);
  assert.deepEqual(a,buildAreas(tile));
  for(const s of [18,19,21,22,23]) assert.ok(styles(a).has(s));
  tile.buildings.length=0;
  assert.deepEqual(styles(buildAreas(tile)),new Set([21]));
});

test('Landscape gets the clear interior only when one-way approaches enclose it',()=>{
  const circle=r=>Float32Array.from(Array.from({length:24},(_,i)=>
    [50+r*Math.cos(i*Math.PI/12),50+r*Math.sin(i*Math.PI/12)]).flat());
  const road={cls:ROAD.SECONDARY,flags:RF.ONEWAY,width:6,pts:circle(12)};
  const area={cls:AREA.GRASS,rings:[circle(6)]};
  const info=islandInterior(area,[road]);
  assert.ok(Math.abs(info.radius-5.55)<0.001 && Math.abs(info.x-50)<0.001);
  assert.equal(islandInterior(area,[]),undefined);
  assert.equal(islandInterior(area,[road,{cls:ROAD.SERVICE,pts:[45,50,62,50]}]),undefined);
});

test('Round 8 absolute views have deterministic v10 geometry, fixed placements and mapped bus paint',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'No local v10 bake'
},async t=>{
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r8.json'));
  validateCameras(cameras,{complete:true});
  const read=tileReader('data/tiles-v10'),world=createWorld(read),before=await roundSevenAreas();
  const opts={quality:'high',detail:1},seen=new Set();
  let extra=0,batches=0,points=0;
  for(const c of cameras) {
    assert.ok(Number.isFinite(c.h) && c.eye===undefined);
    assert.equal(checkPose(world,c).before.bad,false,c.name);
    const [e,n]=targets.get(c.name),xy=tileOf(0,e,n);
    const tile=read(0,...xy);
    await prepareCoast(tile);
    const count=tile.points.length;
    buildTerrain(tile,opts);
    const a=before(tile,opts),b=buildAreas(tile,opts);
    assert.deepEqual(b,buildAreas(tile,opts),c.name);
    assert.ok(b.every(m=>m.positions.every(Number.isFinite)));
    assert.ok(b.length<=a.length+1);
    assert.equal(count,tile.points.length);
    if(/bus|paragem/.test(c.name)) {
      assert.ok(tile.points.some(p=>p.kind===PT.BUS_STOP));
      assert.ok(modes(buildRoads(tile,opts)).some(m=>m>=1984 && m<3904));
    } else if(/rotunda|anel|lancil/.test(c.name)) {
      for(const s of [17,19,20]) assert.ok(styles(b).has(s),c.name);
    } else if(/posto|bombas|pala|ilha/.test(c.name)) {
      for(const s of [21,22]) assert.ok(styles(b).has(s),c.name);
    } else {
      assert.ok(styles(b).has(19),c.name);
      if(c.name.endsWith('acessivel')) assert.ok(modes(b).some(m=>m>4000 && m%1===0.25));
    }
    const key=xy.join('/');
    if(seen.has(key)) continue;
    seen.add(key);
    points+=count;batches+=b.length-a.length;
    const triangles=list=>list.reduce((v,m)=>v+m.indices.length/3,0);
    extra+=triangles(b)-triangles(a);
  }
  t.diagnostic([seen.size,'target cells',points,'points',extra,'extra triangles',batches,'extra area batches'].join(' '));
});
