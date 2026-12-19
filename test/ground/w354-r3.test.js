import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AREA, ROAD, RF, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildAreas, buildRoads } from '../../client/ground/build.js';
import { parkingGrid } from '../../client/ground/roadside.js';
import { specialLane } from '../../client/ground/roadside-paint.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { roundTwo } from './w354-r2-reference.mjs';

const rectangle = Float32Array.of(12,12,43,12,43,30,12,30);
const metadata = mesh => mesh.attrs.aGroundPacked.array;
const grid = area => parkingGrid({rings:[rectangle], ...area});

test('parking stalls fit the boundary with clear margins and no change to the original mesh', async () => {
  const tile = emptyTile(0,0,0,0);
  tile.areas.push({id:41,cls:AREA.PARKING,rings:[rectangle]});
  const reference = await roundTwo();
  const old = reference.buildAreas(tile), now = buildAreas(tile);
  assert.deepEqual(now,buildAreas(tile));
  assert.equal(now.length,old.length+1);
  assert.equal(now[1].key,'gnd.kerb');
  assert.deepEqual(now[0].positions, old[0].positions);
  assert.deepEqual(now[0].indices, old[0].indices);
  const a=metadata(now[0]);
  assert.equal(grid().cols,12);
  assert.equal(grid().rows,2);
  assert.equal(grid({surface:SURF.GRAVEL}), undefined);
  assert.equal(grid({rings:[rectangle,rectangle]}), undefined);
  assert.equal(grid({rings:[[0,0,10,0,10,10,7,10,7,2,3,2,3,10,0,10]]}), undefined);
  for (let i=0;i<a.length;i+=4) {
    assert.equal(a[i+2],4002*8);
    assert.equal(a[i+3],12*128);
  }
  assert.ok(metadata(old[0]).every(x=>x===0));
  tile.areas[0].cls=AREA.ROAD_AREA;
  assert.ok(metadata(buildAreas(tile)[0]).every(x=>x===0));
});

test('mapped cycle surfaces, trunk and toll codes preserve positions and batches', async () => {
  const reference = await roundTwo();
  const tile = emptyTile(0,0,0,0);
  const road = {id:909230568, cls:ROAD.CYCLEWAY, surface:SURF.ASPHALT, width:3, lanes:0,
    pts:[30,20,30,50], z:[0,0]};
  tile.roads.push(road);
  for (const [cls,id,lanes,expected] of [
    [ROAD.CYCLEWAY,909230568,0,51], [ROAD.CYCLEWAY,1192046148,0,48],
    [ROAD.CYCLEWAY,1,0,52], [ROAD.TRUNK,1,2,18], [ROAD.MOTORWAY,1,2,18],
    [ROAD.LINK,1049622403,1,0],
  ]) {
    Object.assign(road,{id,cls,lanes});
    const old = reference.buildRoads(tile), now = buildRoads(tile);
    assert.deepEqual(now,buildRoads(tile));
    assert.deepEqual(now.map(m=>m.key),old.map(m=>m.key));
    assert.deepEqual(now[0].positions,old[0].positions);
    assert.equal(metadata(now[0])[2]/8,expected);
  }
  assert.equal(specialLane(road,{points:[{x:241.1,y:314.8,distance:20}]}),3954.5);
  road.id=890143334;
  assert.equal(specialLane(road,{points:[{x:235.3,y:188.5,distance:20}]}),3906.5);
  road.lanes=2;
  assert.equal(specialLane(road,{points:[{x:235.3,y:188.5,distance:20}]}),0);
});

test('a raised planted garden requires an enclosing one-way road and no through road', () => {
  const tile=emptyTile(0,0,0,0);
  const circle=r=>Float32Array.from(Array.from({length:24},(_,i)=>
    [50+r*Math.cos(i*Math.PI/12),50+r*Math.sin(i*Math.PI/12)]).flat());
  tile.areas.push({id:51,cls:AREA.GARDEN,rings:[circle(6)]});
  const ring={cls:ROAD.SECONDARY,id:1,width:6,flags:RF.ONEWAY,pts:circle(12),z:new Float32Array(24)};
  tile.roads.push(ring);
  const meshes=buildAreas(tile);
  assert.deepEqual(meshes,buildAreas(tile));
  assert.equal(meshes.length,1);
  assert.equal(meshes[0].key,'gnd.kerb');
  assert.equal(meshes[0].indices.length,24*(15+24));
  assert.ok(meshes[0].positions[1]>0.25);
  assert.deepEqual(new Set(meshes[0].attrs.aGroundStyle.array),new Set([2,17,18,19,20,14]));
  ring.flags=0;
  assert.equal(buildAreas(tile).length,0);
  ring.flags=RF.ONEWAY;
  tile.roads.push({cls:ROAD.SERVICE,id:2,width:3,pts:[50,50,80,50]});
  assert.equal(buildAreas(tile).length,0);
});

test('pier stone remains on its original surface and outside plaza border processing', async () => {
  const tile=emptyTile(0,0,0,0);
  tile.areas.push({id:3,cls:AREA.PIER,rings:[rectangle]});
  const prior=(await roundTwo()).buildAreas(tile)[0], now=buildAreas(tile)[0];
  assert.equal(now.key,'gnd.sett');
  assert.deepEqual(now.positions,prior.positions);
  assert.deepEqual(now.indices,prior.indices);
  assert.ok(now.attrs.aGroundStyle.array.every((s,i)=>s===prior.attrs.aGroundStyle.array[i]+20));
});

test('round three includes the motorway, plaza, parking, island, track and quay controls', () => {
  const shots=JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w354-r3.json',import.meta.url)));
  assert.equal(validateCameras(shots,{complete:true}).length,14);
});
