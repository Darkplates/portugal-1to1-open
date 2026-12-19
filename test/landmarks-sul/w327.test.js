import test from 'node:test';
import assert from 'node:assert/strict';
import { replay } from './w327-replay.mjs';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { coastalAppearance, weatherLimestone } from '../../client/landmarks/sul/coastal-finish.js';

const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

test('High v10 Piedade sea rays pass through the outer arch between solid piers', async t => {
  const view = await replay('ponta-da-piedade', 'k-piedade-arches');
  if (!view) return t.skip('No local v10 coast tiles');
  for (const x of [-160, -156, -152]) {
    const aim = [x, 6, 107];
    const hit = view.hit(aim);
    assert.ok(hit.distance > distance(aim, view.origin) + 8);
    assert.ok(Number.isFinite(hit.distance));
  }
  assert.equal(view.hit([-166, 6, 107]).key, 'Piedade outer spur');
  assert.equal(view.hit([-156, 16, 107]).key, 'Piedade outer spur');
  assert.equal(view.hit([-136, 6, 107]).key, 'Piedade tidal pinnacle');
  t.diagnostic(view.count + ' instance-expanded landmark triangles');
});

test('High v10 Benagil sea and overhead rays enter within 15 m of all three OSM nodes', async t => {
  const view = await replay('algar-de-benagil', 'k-benagil-algar');
  if (!view) return t.skip('No local v10 coast tiles');
  const {west, east, eye} = SURVEY['algar-de-benagil'].parts;
  for (const [part, x, z] of [[west,-31,31], [east,28,36]]) {
    const [ex,ez] = part.rings[0][0];
    assert.ok(Math.hypot(x-ex,z-ez) < 15);
    for (const dx of [-2, 0, 2]) {
      const aim = [x+dx, 6, z];
      const hit = view.hit(aim);
      const depth = hit.distance - distance(aim, view.origin);
      assert.ok(depth > 7 && depth < 90, part.osm[1] + ' depth ' + depth);
      assert.equal(view.hit([x+dx, 22, z]).key, 'Benagil chamber and skylight');
    }
  }
  const [x,z] = eye.rings[0][0];
  for (const offset of [-4,0,4,12,-12]) {
    const hit = view.hit([x+offset, 0, z], [x+offset, 60, z]);
    if (Math.abs(offset) < 10) assert.ok(hit.distance > 55);
    else assert.equal(hit.key, 'Benagil chamber and skylight');
  }
  t.diagnostic(view.count + ' instance-expanded landmark triangles');
});

test('Limestone darkens at sea level and bakes deterministic pitting into the existing map', () => {
  const wet = [], dry = [];
  coastalAppearance(0,0,0,[],wet);
  coastalAppearance(0,5,0,[],dry);
  assert.ok(wet.every((v,i) => v < dry[i]*0.7));
  function bake() {
    const data = new Uint8ClampedArray(128*128*4).fill(210);
    const ctx = { getImageData: () => ({data}), putImageData() {} };
    const map = {image:{width:128,height:128,getContext:()=>ctx}};
    weatherLimestone({map,color:{setHex(){}}});
    assert.ok(map.needsUpdate);
    return data;
  }
  const a = bake();
  assert.deepEqual(a, bake());
  assert.ok(a.filter(v => v < 135).length > 150);
});
