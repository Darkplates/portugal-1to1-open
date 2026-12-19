import assert from 'node:assert/strict';
import test from 'node:test';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { createInversion, inversion } from '../../client/sky/inversion.js';

function sample(lon=-16.928, lat=32.753966, h=1850, hour=9, preset='clear_nortada', season=0.47) {
  const zone = zoneForLonLat(lon);
  return inversion(zone,...project(zone,lon,lat),h,hour,25,season,preset);
}

test('only daylight island banks under nortada or a front', () => {
  for (const [lon,lat] of [[-9.14,38.71],[-16.34,33.06],[-25.1,36.98],[-28,39]]) {
    assert.equal(sample(lon,lat),null);
  }
  for (const hour of [0,6,18,23]) assert.equal(sample(undefined,undefined,1850,hour),null);
  for (const preset of ['storm','levante','alentejo_heat','fog_sintra','morning_mist_douro']) {
    assert.equal(sample(undefined,undefined,1850,9,preset),null);
  }
  const {zone,e,n} = sample().bank;
  assert.equal(inversion(zone,e,n,1000,9,-1,0.5,'atlantic_front'),null);
  assert.equal(inversion(zone,e,n,NaN,9,25,0.5,'clear_nortada'),null);
});

test('Arieiro and caldera relief stays bounded across seasons and floating origins', () => {
  for (const [lon,lat] of [[-16.928,32.753966],[-28.398,38.47],[-25.47,37.77],[-31.21,39.46]]) {
    const b = sample(lon,lat).bank;
    for (const season of [0,0.25,0.5,0.75]) {
      for (let x=-5000; x<=5000; x+=125) {
        const args = [b.zone,b.e+x,b.n-x/2,1850,9,25,season,'clear_nortada'];
        const deck = inversion(...args);
        assert.deepEqual(deck,inversion(...args));
        assert.ok(deck.top >= (b.madeira ? 1200 : 800) && deck.top <= 1500);
        assert.equal(deck.fog,0);
        assert.equal(deck.below,0);
      }
    }
  }
  assert.notEqual(sample().top,sample(undefined,undefined,1850,9,'clear_nortada',0).top);
});

test('lee breakup, front fill, ceiling and interior fog', () => {
  const {bank:b,cover} = sample();
  const at = (z,h,hour=9,preset='clear_nortada') => inversion(b.zone,b.e,b.n-z,h,hour,25,0.47,preset);
  const interior = z => at(z,at(z,0).top-150).fog;
  assert.ok(interior(-4000)>0.004 && interior(6000)>0.004);
  assert.ok(interior(22000)<0.001);
  assert.ok(at(0,0,15).cover < cover/2);
  assert.ok(at(0,0,9,'atlantic_front').cover > cover);
  assert.equal(at(0,0).below,1);
  assert.equal(at(0,0).fog,0);
});

test('depth-tested grid stays below summits, rebases, hides and releases resources', () => {
  let grid;
  class Vector { set(...values) { this.values = values; } }
  class Resource { constructor(options) { Object.assign(this,options); } dispose() { this.done = true; } }
  class Mesh {
    constructor(geometry,material) { Object.assign(this,{geometry,material,position:new Vector()}); }
  }
  class Grid extends Resource { copy() { return this; } }
  const layer = createInversion({Mesh,Vector4:Vector,PlaneGeometry:Resource,InstancedBufferGeometry:Grid,ShaderMaterial:Resource},
    {add:m=>{grid=m;},remove:m=>assert.equal(m,grid)},{});
  layer.update(null);
  assert.equal(grid,undefined);
  const deck = sample();
  layer.update(deck,100,200);
  assert.equal(grid.material.depthTest,true);
  assert.equal(grid.material.depthWrite,false);
  assert.equal(grid.geometry.instanceCount,4);
  assert.match(grid.material.fragmentShader,/logdepthbuf_fragment/);
  const [x,y,z] = grid.position.values;
  assert.ok(y+55+30+18 < 1850);
  layer.update(deck,600,300);
  assert.deepEqual(grid.position.values,[x-500,y,z+100]);
  layer.update(sample(-28.48893,38.4208,600),0,0);
  assert.deepEqual(grid.material.uniforms.bankLight.value.values.slice(1),[1,0,1]);
  layer.update(sample(-16.928,32.753966,3160,9,'atlantic_front'),0,0);
  assert.deepEqual(grid.material.uniforms.bankLight.value.values,[1,0,1,0]);
  layer.update(null);
  assert.equal(grid.visible,false);
  layer.dispose();
  assert.ok(grid.geometry.done && grid.material.done);
});

test('June coverage extends offshore at 08:00 and 11:00 before afternoon breakup', () => {
  for (const lat of [32.754,32.90]) {
    const afternoon = sample(-16.928,lat,3160,16);
    for (const hour of [8,11]) {
      const morning = sample(-16.928,lat,3160,hour);
      assert.equal(morning.opacity,1);
      assert.ok(morning.cover > 0.77);
      assert.ok(morning.cover-morning.lee > 0.58);
      assert.ok(afternoon.cover < 0.35*morning.cover);
    }
  }
});
