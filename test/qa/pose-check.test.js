import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { emptyTile } from '../../shared/tilecodec.js';
import { unproject } from '../../shared/geo.js';
import { LC } from '../../shared/enums.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

function point(x,y) {
  const [lon,lat]=unproject(0,x,y);
  return {lon,lat};
}
const camera={name:'test',...point(100,100),yaw:0,pitch:0,eye:2};
const box=(x,y,w,d)=>Float32Array.of(x,y,x+w,y,x+w,y+d,x,y+d);
const building=(ring,opts={})=>({id:42,ring,height:10,baseZ:0,groundZ:0,...opts});
function scene(buildings=[],setup=()=>{}) {
  const tile=emptyTile(0,0,0,0);
  tile.buildings=buildings;
  setup(tile);
  return createWorld((z,x,y)=>x===0 && y===0 ? tile : null);
}

test('Inside a footprint, above a roof, in a courtyard and under an elevated floor',()=>{
  const ring=box(95,95,10,10);
  const world=scene([building(ring)]);
  assert.ok(checkPose(world,camera).before.insideBuilding);
  assert.ok(!checkPose(world,{...camera,eye:11}).before.bad);
  for (const opts of [{holes:[box(99,99,2,2)]},{minHeight:4}])
    assert.ok(!checkPose(scene([building(ring,opts)]),camera).before.insideBuilding);
  const result=checkPose(world,camera,true);
  assert.ok(result.metres>0 && result.metres<=60);
  assert.equal(result.camera.yaw,0);
  assert.ok(!checkPose(world,result.camera).before.bad);
});

test('Near ray catches a thin west wall, ignores it when facing north and respects pitch',()=>{
  const world=scene([building(box(94,99,.02,2))]);
  const west={...camera,yaw:Math.PI/2};
  assert.ok(checkPose(world,west).before.facingWall);
  assert.ok(!checkPose(world,camera).before.facingWall);
  assert.ok(!checkPose(world,{...west,pitch:1.2}).before.facingWall);
});

test('Low clearance, sea datum, terrain ridge and non-blocking water',()=>{
  const world=scene([],t=>t.landcover.cls.fill(LC.SEA));
  const result=checkPose(world,camera);
  assert.ok(result.before.overWater && !result.before.bad);
  const low=checkPose(world,{...camera,eye:.3},true);
  assert.ok(low.before.belowTerrain && !low.after.bad);
  const ridge=scene([],t=>{t.terrain.heights[26*129+25]=5;});
  assert.ok(checkPose(ridge,camera).before.facingWall);
  const submerged=scene([],t=>{
    t.terrain.heights.fill(4);
    t.landcover.cls.fill(LC.WATER);
  });
  assert.ok(checkPose(submerged,camera).before.belowTerrain);
});

test('Target sight line ignores the subject itself and fixes a separate intervening wall',()=>{
  const shot={...camera,target:{...point(100,130),h:2}};
  const subject=building(box(98,128,4,4));
  assert.ok(!checkPose(scene([subject]),shot).before.targetOccluded);
  const world=scene([subject,building(box(98,114,4,2))]);
  const r=checkPose(world,shot,true);
  assert.ok(r.before.targetOccluded && !r.before.facingWall);
  assert.ok(!r.after.bad && r.metres<=60);
  assert.notEqual(r.camera.yaw,shot.yaw);
  assert.deepEqual(r.camera.target,shot.target);
});

test('A cross-boundary footprint is found from its neighbouring owner',()=>{
  const world=scene([building(box(-5,90,20,20))]);
  assert.ok(checkPose(world,{...camera,...point(-1,100)}).before.insideBuilding);
});

test('Real v10 L0 decode, tour controls and corrected poses',{
  skip:existsSync('data/tiles-v10/0/0') ? false : 'National v10 data absent'
},()=>{
  const world=createWorld(tileReader('data/tiles-v10'));
  const controls=new Map([['u-gaia-cais',true],['u-oceanario',true],['i-cabo-girao-sky',true],
    ['u-jeronimos-front',false],['u-arrabida-beach',false]]);
  for (const name of ['70','74-islands']) {
    const shots=JSON.parse(readFileSync('tools/qa/cameras/tour-w'+name+'.json','utf8'));
    for (const c of shots) if (controls.has(c.name)) {
      const r=checkPose(world,c,true);
      assert.equal(r.before.bad,controls.get(c.name),c.name);
      assert.equal(checkPose(world,r.camera).before.bad,false,c.name);
      controls.delete(c.name);
    }
  }
  assert.equal(controls.size,0);
});
