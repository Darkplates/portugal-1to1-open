import test from 'node:test';
import { needsBake } from './bake.mjs';
import assert from 'node:assert/strict';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { views, renderIcon } from './icon-pixels.mjs';

test('national icon cameras form deterministic 10, 50 and 200 metre triplets', needsBake, () => {
  const world = createWorld(tileReader('data/tiles-v10'));
  const cameras = views();
  assert.equal(new Set(cameras.map(v => v.site.id)).size,7);
  assert.equal(cameras.length,21);
  for (const [i,view] of cameras.entries()) {
    const id = cameras[i-i%3].site.id;
    assert.equal(view.camera.name,id+'-'+[10,50,200][i%3]+'m');
    const image = renderIcon(world,view);
    assert.deepEqual(renderIcon(world,view),image,view.camera.name);
    assert.ok(new Set(image).size>8,view.camera.name+' has insufficient tonal variation');
  }
});
