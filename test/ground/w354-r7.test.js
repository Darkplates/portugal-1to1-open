import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LC } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildTerrain } from '../../client/ground/build.js';
import { MeshBatch } from '../../client/ground/buffers.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { APPROACH_GLSL } from '../../client/ground/approach-shader.js';
import { quayDetail } from '../../client/ground/quays.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { roundSixAreas, roundSevenAreas } from './w354-r4-reference.mjs';
import { targets } from './w354-r7-targets.mjs';

test('garage keeps the asphalt centre and limits warning paint to 14 cm edges',()=>{
  const branch=APPROACH_GLSL.split('if (m<56.5)')[1].split('return mix(c,bed,mask)')[0];
  assert.match(branch,/groundInterval\(edge,0\.0,0\.14,px.y\)/);
  assert.match(branch,/bed=mix\(c,.*yellow,teeth.*skirt\)/);
  assert.doesNotMatch(branch,/panel|stem|loop|0\.012,0\.094/);
});

test('only masonry walls get coping and duplicate water polygons share the same stones',()=>{
  const tile=emptyTile(0,0,20,20);
  tile.landcover.cls.fill(LC.GRASS);
  const wall=[10,4,-10,10,-2,-10,20,4,-10,20,-2,-10];
  function run(style,n) {
    const batch=new MeshBatch(tile);
    const walls=[{key:'gnd.bank',attrs:{aGroundStyle:{array:new Float32Array(4*n).fill(style)}},
      positions:new Float32Array(Array(n).fill(wall).flat())}];
    quayDetail(batch,{walls,heightAt:()=>4},()=>4);
    return batch.finish();
  }
  assert.deepEqual(run(0,1),[]);
  const result=run(1,1);
  assert.deepEqual(result,run(1,2));
  assert.deepEqual(new Set(result[0].attrs.aGroundStyle.array),new Set([2,3,9,4]));
  assert.ok(result[0].positions.every(Number.isFinite));
});

test('Round 7 absolute poses, deterministic quay geometry and unchanged underlying area meshes',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'No local v10 bake'
},async t=>{
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r7.json'));
  validateCameras(cameras,{complete:true});
  const read=tileReader('data/tiles-v10'),world=createWorld(read);
  const buildAreas=await roundSevenAreas(),before=await roundSixAreas(),seen=new Set(),opts={quality:'high',detail:1};
  let triangles=0;
  for(const c of cameras) {
    assert.ok(Number.isFinite(c.h) && c.eye===undefined);
    assert.equal(checkPose(world,c).before.bad,false,c.name);
    const [e,n]=targets.get(c.name),xy=tileOf(0,e,n);
    const key=xy.join('/');
    if(seen.has(key)) continue;
    seen.add(key);
    const tile=read(0,...xy);
    await prepareCoast(tile);
    const count=tile.points.length;
    buildTerrain(tile,opts);
    const a=before(tile,opts),b=buildAreas(tile,opts);
    assert.deepEqual(b,buildAreas(tile,opts),key);
    assert.deepEqual(b.filter(m=>m.key!=='gnd.bank'),a,key);
    assert.ok(b.length<=a.length+1,key);
    assert.equal(count,tile.points.length);
    const bank=b.find(m=>m.key==='gnd.bank');
    if(c.name==='r7-garage') continue;
    assert.ok(bank,c.name);
    assert.ok(bank.positions.every(Number.isFinite));
    const styles=new Set(bank.attrs.aGroundStyle.array);
    const required=/afurada|tejo/.test(c.name)?[8,9]:/cascais|lagos/.test(c.name)?[2,3,4]:[5,6,7];
    for(const style of required) assert.ok(styles.has(style),c.name+' missing '+style+' from '+[...styles]);
    triangles+=bank.indices.length/3;
  }
  t.diagnostic(seen.size+' target cells, '+triangles+' quay triangles');
});
