import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import { LC,ROAD,RF,SURF } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildRoads } from '../../client/ground/build.js';
import { cells,rings } from '../../client/ground/railway-sites.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { createWorld,tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { roundEightRoads } from './w354-r9-reference.mjs';
import { targets } from './w354-r9-targets.mjs';

const mesh=(list,key='kerb')=>list.find(m=>m.key==='gnd.'+key);
const styles=(list,key)=>new Set(mesh(list,key)?.attrs?.aGroundStyle.array);
function line(x,y) {
  return {id:101,cls:ROAD.RAIL,flags:0,width:1.668,pts:[x-20,y,x+19,y],z:[0,0],surface:SURF.GRAVEL};
}
function tileAt(x,y) {
  const tile=emptyTile(0,0,...tileOf(0,x,y));
  tile.landcover.cls.fill(LC.GRASS);
  return tile;
}

test('standalone rail keeps the gauge and 65 cm rhythm with distinct shoulders, web and invert',async()=>{
  const tile=tileAt(200,200);
  tile.roads.push(line(200,200));
  const before=await roundEightRoads(),base=before(tile),now=buildRoads(tile);
  assert.deepEqual(now,buildRoads(tile));
  assert.deepEqual(styles(now,'dirt'),new Set([2]));
  assert.deepEqual(styles(now,'rail'),new Set([3,4]));
  assert.deepEqual(styles(now),new Set([24,25,26,27,28]));
  const kerb=mesh(now),xs=[];
  kerb.attrs.aGroundStyle.array.forEach((v,i)=>{if(v===24) xs.push(kerb.positions[3*i]);});
  assert.equal(xs.length,60*4);
  for(let i=4;i<xs.length;i+=4) assert.ok(Math.abs(xs[i]-xs[i-4]-0.65)<0.0001);
  const rail=mesh(now,'rail');
  const offsets=new Set();
  rail.attrs.aGroundStyle.array.forEach((v,i)=>{
    if(v===3) offsets.add(Math.round(1000*(-rail.positions[i*3+2]-200)));
  });
  assert.deepEqual(offsets,new Set([-869,-799,799,869]));
  assert.equal(now.length,base.length);
  assert.equal(mesh(buildRoads(tile,{detail:0})),undefined);
  tile.roads[0].flags=RF.TUNNEL;
  assert.deepEqual(buildRoads(tile),[]);
  tile.roads[0].flags=RF.BRIDGE;
  assert.ok(!styles(buildRoads(tile)).has(28));
  tile.roads[0].flags=0;
  tile.roads[0].cls=ROAD.TRAM;
  assert.deepEqual(buildRoads(tile),before(tile));
});

test('level crossing 498389593 requires its node, aligned road and track at grade',()=>{
  const e=-43826.93,n=-280866.86,tile=tileAt(e,n);
  const x=e-tile.originX,y=n-tile.originY;
  const road={id:102,cls:ROAD.RESIDENTIAL,flags:0,width:6,pts:[x,y-18,x,y+18],z:[0,0],surface:SURF.ASPHALT};
  tile.roads.push(line(x,y),road);
  const result=buildRoads(tile);
  for(const key of [34,35,36]) assert.ok(styles(result).has(key));
  road.z=[2,2];
  assert.ok(!styles(buildRoads(tile)).has(34));
  road.z=[0,0];
  road.pts=[x-15,y,x+15,y];
  assert.ok(!styles(buildRoads(tile)).has(34));
  road.pts=[x,y-18,x,y+18];
  const plain=tileAt(200,200);
  plain.roads.push(...tile.roads);
  assert.ok(!styles(buildRoads(plain)).has(34));
});

test('rail survey references complete platform rings and unique mapped crossing nodes',()=>{
  const nodes=new Set(),ids=new Set();
  for(const [points,index] of Object.values(cells)) {
    assert.equal(points.length%3,0);
    for(let i=0;i<points.length;i+=3) {
      assert.ok(!nodes.has(points[i]));
      nodes.add(points[i]);
      assert.ok(points[i+1]>=0 && points[i+1]<51200 && points[i+2]>=0 && points[i+2]<51200);
    }
    for(const i of index) {
      assert.ok(rings[i].length>=5 && rings[i].length%2===1);
      ids.add(rings[i][0]);
    }
  }
  assert.equal(nodes.size,1458);
  assert.equal(ids.size,1192);
});

test('Round 9 absolute cameras, deterministic rail meshes, placement and batch bounds on v10',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'No local v10 bake'
},async t=>{
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r9.json'));
  validateCameras(cameras,{complete:true});
  const read=tileReader('data/tiles-v10'),world=createWorld(read),before=await roundEightRoads();
  const opts={quality:'high',detail:1},seen=new Set();
  let prior=0,next=0,batches=0,points=0;
  for(const c of cameras) {
    assert.ok(Number.isFinite(c.h) && c.eye===undefined);
    assert.equal(checkPose(world,c).before.bad,false,c.name);
    const [e,n]=targets.get(c.name),xy=tileOf(0,e,n);
    const tile=read(0,...xy);
    await prepareCoast(tile);
    const count=tile.points.length;
    const a=before(tile,opts),b=buildRoads(tile,opts);
    assert.deepEqual(b,buildRoads(tile,opts),c.name);
    assert.ok(b.every(m=>m.positions.every(Number.isFinite)));
    assert.ok(b.length<=a.length+1);
    assert.equal(count,tile.points.length);
    assert.ok(styles(b,'rail').has(3),c.name);
    const required=c.name.endsWith('cais')?[29,30,31,32,33]:c.name.endsWith('pn')?[34,35,36]:[24,25,26];
    for(const s of required) assert.ok(styles(b).has(s),c.name+' missing '+s);
    const key=xy.join('/');
    if(seen.has(key))continue;
    seen.add(key);
    points+=count;batches+=b.length-a.length;
    const triangles=list=>list.reduce((v,m)=>v+m.indices.length/3,0);
    prior+=triangles(a);next+=triangles(b);
  }
  t.diagnostic([seen.size,'target cells',points,'points',prior,'to',next,'triangles',batches,'extra batches'].join(' '));
});
