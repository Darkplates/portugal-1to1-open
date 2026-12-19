import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { LifeModels } from '../../client/life/models.js';
import { PARKED_FADE_OFFSET } from '../../client/life/parked-vehicles.js';
import { WalkerSpace } from '../../client/life/walker-space.js';
import { THREE } from './three.mjs';
import { chaves, replay, replayInput } from './w259-replay.mjs';

test('a pavement queue uses lateral room without stepping off the path or merging floors', () => {
  const space = new WalkerSpace();
  const queue = { dn: 1, de: 0, lateral: -.44, bound: .47 };
  const at = { e: 0, n: 0, h: 0 };
  const dry = (e, n) => e >= 0 && n >= 0;
  space.begin();
  space.place(at, 0, 100, 0);
  const spaced = space.place({ ...at, n: .7 }, 0, 101, 0, undefined, dry, queue);
  assert.ok(spaced.e > 0 && Math.hypot(spaced.e, spaced.n) >= .8);
  assert.ok(Math.abs(queue.lateral + spaced.e) <= queue.bound);
  const upstairs = space.place({ ...at, h: 3 }, 0, 102, 0, undefined, dry, queue);
  assert.equal(upstairs.e, at.e);
  assert.equal(upstairs.n, at.n);
});

test('parked glazing shares moving fleet batches and a complementary LOD fade', () => {
  const player = { e: 0, n: 0, h: 0 };
  const models = new LifeModels({ THREE, player, origin: { local: (e, n, h) => [e, h, -n] }, scene: new THREE.Group() });
  const matrix = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 30, 0, 0, 1);
  models.begin();
  models.putParked('van', 30 ** 2, matrix, 0, [1, 1, 1], 0, 0);
  models.putVehicle('van', { ...player, e: 30, h: -.8 }, 0, 0, 0);
  assert.equal(models.batches.size, 2);
  for (const [name, fade] of [['van', .5], ['van@mid', -.5]]) {
    const batch = models.batches.get(name);
    assert.equal(batch.mesh.material, models.vehicleMaterial);
    assert.deepEqual([...batch.vehicleFade.array.subarray(0, 2)], [PARKED_FADE_OFFSET + fade, fade]);
  }
  const shader = { uniforms: {}, vertexShader: '#include <color_vertex>',
    fragmentShader: '#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <aomap_fragment>' };
  models.vehicleMaterial.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /aVehicleFade - vLifeParked/);
  assert.match(shader.fragmentShader, /vLifeParked > 0.5 && vVehicleSurface > 0.5 && vVehicleSurface < 1.5/);
  assert.match(shader.fragmentShader, /reflectedLight\.directSpecular \*= gain/);
  models.dispose();
});

test('Chaves crowd spacing over 200 steps on the v10 street graph', {
  skip: !existsSync('data/tiles-v10/manifest.json') && 'The national v10 bake is unavailable',
}, async t => {
  const view = { eye: 1.7, ...chaves };
  const result = await replay(view, await replayInput(view));
  try {
    const { peakCrowded, peakVisible, checked, minimum } = result.snapshot;
    t.diagnostic(`${peakCrowded} close walkers at peak, ${peakVisible} placements at peak, ` +
      `${checked} same-floor pair checks, ${minimum.toFixed(3)} m minimum across all pairs`);
    assert.ok(peakVisible >= 12 && checked >= 10_000, 'The fixture must exercise the plaza crowd');
    assert.ok(peakCrowded <= 2);
  } finally { result.dispose(); }
});
