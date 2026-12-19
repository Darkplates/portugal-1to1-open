import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {ROAD,RF,SURF} from '../../shared/enums.js';
import {planTiles,selectTiles,tileKey} from '../../client/engine/lod.js';
import {project,tileOf} from '../../shared/geo.js';
import {emptyTile} from '../../shared/tilecodec.js';
import {buildRoads} from '../../client/ground/build.js';
import {laneCode} from '../../client/ground/street-insets.js';
import {cycleLanes} from '../../client/ground/cycle-lanes.js';
import {createWorld,tileReader} from '../../tools/qa/pose/world.mjs';
import {validateCameras} from '../../tools/qa/cameras.mjs';
import {checkPose} from '../../tools/qa/pose-check.mjs';
import {clientReader,previousReader} from './w354-r10-client.mjs';
import {targets} from './w354-r10-targets.mjs';
import {roundNineRoads} from './w354-r10-reference.mjs';

const local={skip:!existsSync('data/tiles-v10/manifest.json') && 'No local v10 bake'};
const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r10.json'));
for(const [site,cell] of [['a1',[-59,118]],['a4-marao-vale',[24,343]]]) {
  test('worker sends deck and pier triangles for '+site+' across streaming levels',local,async t=>{
    const [e,n,h]=targets.get('r10-'+site);
    const camera=cameras.find(c=>c.name==='r10-'+site);
    const roots=selectTiles(0,...project(0,camera.lon,camera.lat),'high');
    const load=clientReader(),previous=await previousReader();
    for(const level of [2,1,0]) {
      const [x,y]=tileOf(level,e,n);
      if(!level) assert.deepEqual([x,y],cell);
      const tile=await load(x,y,level);
      // A single outstanding sibling is sufficient to keep the parent visible,
      // even with the tile under the camera already built.
      const [cx,cy]=tileOf(Math.max(0,level-1),e,n);
      const pending=level ? tileKey(0,level-1,cx%4===0?cx+1:cx-1,cy) : '';
      assert.ok(planTiles(roots,k=>k!==pending).visible.has(tile.key),tile.key);
      if(level) {
        const old=await previous(x,y,level);
        assert.ok(!old.meshes.some(m=>m.key==='gnd.kerb'||m.key==='gnd.asphalt'));
        assert.equal(tile.meshes.length,old.meshes.length+1);
        assert.equal(tile.instances.length,old.instances.length);
      }
      const near=[], counts={deck:0,pier:0};
      for(const m of tile.meshes){
        if(!['gnd.asphalt','gnd.kerb'].includes(m.key)) continue;
        const {positions:p,indices:idx,bounds:b}=m;
        assert.ok(idx.length>0 && idx.length%3===0 && p.every(Number.isFinite));
        assert.ok(b?.length===6 && b.every(Number.isFinite) && b.slice(0,3).every((a,i)=>a<b[i+3]));
        assert.ok(idx.every(i=>i<p.length/3));
        for(let i=0;i<idx.length;i+=3) {
          const a=3*idx[i],u=3*idx[i+1],v=3*idx[i+2];
          if(Math.hypot(tile.originX+p[a]-e,tile.originY-p[a+2]-n)>60) continue;
          const top=Math.max(p[a+1],p[u+1],p[v+1]),low=Math.min(p[a+1],p[u+1],p[v+1]);
          const horizontalArea=(p[u+2]-p[a+2])*(p[v]-p[a])-(p[u]-p[a])*(p[v+2]-p[a+2]);
          const style=m.attrs.aGroundStyle?.array[idx[i]];
          if(horizontalArea>0.1 && Math.abs(top-h)<18 &&
            (level?style===7:m.key==='gnd.asphalt')) counts.deck++;
          else if(m.key==='gnd.kerb' && (level ? style===0 : style===8) && Math.abs(horizontalArea)<0.001 && top-low>2 && Math.abs(top-h)<20) counts.pier++;
          else continue;
          near.push([p[a],p[a+1],p[a+2]]);
        }
      }
      t.diagnostic(tile.key+' '+JSON.stringify(counts));
      assert.ok(counts.deck && counts.pier,tile.key);
      for(const axis of [0,1,2]) {
        const q=near.map(p=>p[axis]);
        assert.ok(Math.max(...q)-Math.min(...q)>2);
      }
    }
  });
}

test('coarse bridge fallback skips tunnels, masked ways, invalid grades and ordinary roads',()=>{
  const tile=emptyTile(0,1,-1,0);
  const road={id:1,cls:ROAD.MOTORWAY,width:8,pts:[200,150,300,150],z:[20,20],flags:RF.BRIDGE};
  tile.roads.push(road);
  assert.equal(buildRoads(tile).length,1);
  assert.deepEqual(buildRoads(tile,{maskedLineIds:new Set([1])}),[]);
  for(const flags of [0,RF.TUNNEL|RF.BRIDGE]) {
    road.flags=flags;
    assert.deepEqual(buildRoads(tile),[]);
  }
  road.flags=RF.BRIDGE;
  road.z=[1,NaN];
  assert.deepEqual(buildRoads(tile),[]);
});

test('lane side bits survive quantization without replacing BUS, crossing or link paint',()=>{
  assert.equal(cycleLanes.get(28433727),3);
  assert.equal(cycleLanes.get(804737577),2);
  const road={id:28433727,cls:ROAD.RESIDENTIAL,lanes:2,width:6,surface:SURF.ASPHALT,
    pts:[30,30,90,30],z:[1,1],flags:0};
  const tile=emptyTile(0,0,0,0);
  tile.roads.push(road);
  const a=buildRoads(tile).find(m=>m.key==='gnd.asphalt').attrs.aGroundPacked.array;
  for(let i=2;i<a.length;i+=4)assert.equal(a[i],50*8+3);
  const entry={road,width:6};
  assert.equal(laneCode(entry,64),64);
  assert.equal(laneCode({...entry,paint:1},2),2);
  assert.equal(laneCode({...entry,width:4},2),2);
  assert.equal(laneCode({...entry,road:{...road,id:804737577}},2),50.25);
  assert.equal(laneCode({...entry,road:{...road,cls:ROAD.LINK}},57),57);
});

test('both city tram beds retain the dark slot, head and stone courses',()=>{
  for(const [x,y] of [[-171,-207],[-80,319]]) {
    const tile=emptyTile(0,0,x,y);
    tile.roads.push({id:9,cls:ROAD.TRAM,flags:0,width:0.9,pts:[50,60,90,60],z:[0,0],surface:SURF.GRAVEL});
    const mesh=buildRoads(tile).find(m=>m.key==='gnd.rail');
    assert.deepEqual(new Set(mesh.attrs.aGroundStyle.array),new Set([0,1,2]));
    assert.ok(mesh.positions.some((z,i)=>i%3===2 && Math.abs(z+60.9)<0.001));
  }
});

test('garage warning bands end at the mouth, independently of aisle length',()=>{
  const text=readFileSync('client/ground/approach-shader.js','utf8');
  assert.match(text,/groundInterval\(s,0\.08,1\.30,px.x\)/);
  assert.match(text,/loading\?10\.5:1\.35/);
});

test('Round 10 camera placements and repeatable L0 geometry',local,async t=>{
  validateCameras(cameras,{complete:true});
  const read=tileReader('data/tiles-v10'),world=createWorld(read),before=await roundNineRoads();
  let batches=0,points=0,triangles=0;
  for(const c of cameras) {
    assert.ok(Number.isFinite(c.h)&&c.eye===undefined);
    assert.equal(checkPose(world,c).before.bad,false,c.name);
    const [e,n]=targets.get(c.name),tile=read(0,...tileOf(0,e,n)),opts={quality:'high',detail:1};
    const count=tile.points.length;
    const a=before(tile,opts),b=buildRoads(tile,opts);
    assert.deepEqual(b,buildRoads(tile,opts),c.name);
    assert.ok(b.every(m=>m.positions.every(Number.isFinite)));
    assert.equal(b.length,a.length);
    assert.equal(count,tile.points.length);
    points+=count;batches+=b.length;
    const size=l=>l.reduce((s,m)=>s+m.indices.length/3,0);
    triangles+=size(b)-size(a);
  }
  t.diagnostic([points,'points',batches,'batches',triangles,'extra triangles'].join(' '));
});
