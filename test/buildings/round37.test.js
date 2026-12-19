import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { generateFacadeMaps, FACADE_MAP_SEED } from '../../client/buildings/facade-maps.js';
import { hash32 } from '../../shared/hash.js';

const mean = values => values.reduce((sum,value)=>sum+value,0)/values.length;
const deviation = values => {
  const average = mean(values);
  return Math.sqrt(mean(values.map(value=>(value-average)**2)));
};

test('granite has a low intra-block variance at hand scale and retains crystal, block and mortar contrast', t => {
  const { albedo, normalRoughness, size } = generateFacadeMaps();
  const graniteOffset = 2*size*size*4;
  const columns = 5, courses = 8;
  const graniteSeed = hash32(FACADE_MAP_SEED,2)+6;
  const bond = (column,row) => hash32(graniteSeed,column,row)/2**32;
  const blockMeans = [], interiorDeviations = [], crystalDeviations = [], reliefDeviations = [], jointTones = [];
  const offset = (u,v) => {
    const column = Math.floor((u-Math.floor(u))*size);
    const row = Math.floor(v*size);
    return graniteOffset+4*(row*size+column);
  };
  for (let row=0; row<courses; row++) for (let col=0; col<columns; col++) {
    const shift = (row%2)*.5+(bond(0,row)-.5)*.37;
    const left = col+.36*(bond(col,row)-.5);
    const right = col+1+.36*(bond((col+1)%columns,row)-.5);
    const centre = ((left+right)*.5-shift)/columns;
    const midCourse = (row+.5)/courses;
    const patches = [], grains = [], normals = [];
    // Sample nine 7×7 patches across each dressed stone, well clear of
    // the bevel. Patch means measure swirls; raw samples measure crystals.
    for (const dy of [-.18,0,.18]) for (const dx of [-.17,0,.17]) {
      const pixels = [], relief = [];
      for (let y=-3; y<=3; y++) for (let x=-3; x<=3; x++) {
        const index = offset(centre+dx/columns+x/size,midCourse+dy/courses+y/size);
        pixels.push(albedo[index]);
        relief.push(normalRoughness[index],normalRoughness[index+1]);
      }
      patches.push(mean(pixels));
      grains.push(deviation(pixels));
      normals.push(deviation(relief));
    }
    blockMeans.push(mean(patches));
    interiorDeviations.push(deviation(patches));
    crystalDeviations.push(mean(grains));
    reliefDeviations.push(mean(normals));
    jointTones.push(albedo[offset(centre,row/courses)]);
  }
  const cloud = Math.max(...interiorDeviations), crystals = mean(crystalDeviations);
  const bondTone = deviation(blockMeans), relief = mean(reliefDeviations), mortar = mean(blockMeans)-mean(jointTones);
  t.diagnostic(JSON.stringify({cloud, crystals, bondTone, relief, mortar}));
  assert.ok(cloud<=4.2, `Maximum standard deviation between intra-block patch means is ${cloud}`);
  assert.ok(crystals>=7, `Fine mineral contrast is ${crystals}`);
  assert.ok(bondTone>=24, `Block-to-block standard deviation is ${bondTone}`);
  assert.ok(relief<=2.4, `Dressed-face normal standard deviation is ${relief}`);
  assert.ok(mortar>=30, `Mortar-to-block contrast is ${mortar}`);
});

test('the wider survey has twelve distinct street-level daytime camera poses', () => {
  const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/buildings-sample-r37.json',import.meta.url)));
  assert.equal(cameras.length,12);
  assert.equal(new Set(cameras.map(camera=>camera.name)).size,12);
  assert.equal(new Set(cameras.map(camera=>`${camera.lat},${camera.lon}`)).size,12);
  for (const camera of cameras) {
    assert.ok([camera.lat,camera.lon,camera.yaw].every(Number.isFinite));
    assert.equal(camera.time,11);
    assert.equal(camera.h,undefined);
  }
});
