import test from 'node:test';
import assert from 'node:assert/strict';
import { addCoastalFormation } from '../../client/landscape/coastal-survey.js';
import { cliffDepth } from '../../client/landscape/cliff-relief.js';
import { CLIFF_ROCK, createCliffMaterial, coastalRockPigment } from '../../client/landscape/cliff-lithology.js';
import cameras from '../../tools/qa/cameras/polish-w356-r13.json' with {type:'json'};

test('W356 offshore relief is deterministic with a fixed crest and foot', () => {
  const traces = new Set();
  for (const rock of Object.values(CLIFF_ROCK)) {
    const trace = [];
    for (let x = -56; x <= 56; x += 2) {
      const depth = f => cliffDepth(rock,-25846+x,-286480,-1.35,29,f,false);
      assert.equal(depth(0),0);
      assert.equal(depth(1),0);
      for (let j = 1; j < 20; j++) {
        const d = depth(j/20);
        assert.equal(d,depth(j/20));
        assert.ok(Number.isFinite(d) && Math.abs(d)<6);
        trace.push(d);
      }
    }
    traces.add(JSON.stringify(trace));
  }
  assert.ok(traces.size>=5);
});

test('W356 a mapped arch has recessed shaded intrados and uses exactly 48 triangles', () => {
  const feature={e:30,n:40,angle:.73,arch:true,rock:CLIFF_ROCK.CALCARENITE,width:16,height:14};
  function render(originX) {
    const b={positions:[],colors:[],uv:[],normals:[]};
    addCoastalFormation(feature,{originX,originY:0},'high',b);
    return b;
  }
  const b=render(0);
  assert.deepEqual(b,render(0));
  assert.equal(b.positions.length,48*9);
  for (let j=0;j<6;j++) {
    const start=j*72;
    const lip = b.colors[start+3], soffit = b.colors[start+54];
    assert.ok(soffit < lip*.7);
    const depth = i => -Math.sin(feature.angle)*(b.positions[i]-feature.e)
      - Math.cos(feature.angle)*(b.positions[i+2]+feature.n);
    if(j)assert.ok(depth(start+3)>depth(start));
  }
  const other=render(-512);
  for(let i=0;i<b.uv.length;i++)assert.ok(Math.abs(other.uv[i]-b.uv[i])<.0001);
});

test('W356 rock families separate in linear daylight and compile their own metre-scale detail', () => {
  const {LIMESTONE,CALCARENITE,BASALT,SCHIST}=CLIFF_ROCK;
  const pale=coastalRockPigment(LIMESTONE), orange=coastalRockPigment(CALCARENITE);
  assert.ok(pale[2]>orange[2]*4 && orange[0]>orange[1]*1.8);
  assert.ok(pale[1]>coastalRockPigment(SCHIST)[1]*5);
  const THREE={MeshStandardMaterial:class{constructor(o){Object.assign(this,o);}}};
  for(const rock of [LIMESTONE,CALCARENITE,SCHIST,BASALT]){
    const shader={vertexShader:'#include <common>\n#include <begin_vertex>',
      fragmentShader:'#include <common>\n#include <color_fragment>'};
    createCliffMaterial({THREE},rock).onBeforeCompile(shader);
    assert.doesNotMatch(shader.fragmentShader,/sampler2D|undefined/);
    assert.match(shader.fragmentShader,rock===BASALT?/clinker/:/lsOutcrop/);
    if(rock===SCHIST)assert.match(shader.fragmentShader,/sin\(1\.81 \* along/);
  }
});

test('W356 camera manifest covers sea, beach, islands and 300 m with absolute elevations', () => {
  assert.ok(cameras.length>=14 && cameras.length<=20);
  assert.equal(new Set(cameras.map(c=>c.name)).size,cameras.length);
  assert.ok(cameras.some(c=>c.name.includes('beach')&&c.h<5));
  assert.ok(cameras.some(c=>c.h===300));
  assert.ok(cameras.some(c=>c.lon< -25) && cameras.some(c=>c.lat<34));
  for (const c of cameras) {
    assert.ok([c.h,c.lat,c.lon,c.yaw,c.pitch,c.target.h].every(Number.isFinite));
    assert.equal(c.eye,undefined);
  }
});
