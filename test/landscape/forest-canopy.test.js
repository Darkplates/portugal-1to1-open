import assert from 'node:assert/strict';
import test from 'node:test';
import { createScatterMaterial } from '../../client/landscape/materials.js';
import { FOREST_CANOPY, forestCanopyEnabled, forestCanopyUniform, holeCut } from '../../client/landscape/forest-canopy.js';

class MeshStandardMaterial {}
const THREE = { MeshStandardMaterial };

function withSwitch(value, run) {
  const previous = globalThis.PORTUGAL_FOREST_CANOPY;
  globalThis.PORTUGAL_FOREST_CANOPY = value;
  try { return run(); } finally {
    if (previous === undefined) delete globalThis.PORTUGAL_FOREST_CANOPY;
    else globalThis.PORTUGAL_FOREST_CANOPY = previous;
  }
}

function compile(material) {
  const shader = {
    uniforms: {},
    vertexShader: '#include <color_vertex>\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>',
    fragmentShader: '#include <color_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_end>\n' +
      '#include <opaque_fragment>',
  };
  material.onBeforeCompile(shader);
  return shader;
}

test('forest canopy switches on only for High and Ultra and follows quality changes', () => {
  const settings = { quality: 'low' };
  const uniform = forestCanopyUniform(settings);
  const seen = ['low', 'medium', 'high', 'ultra'].map(quality => {
    settings.quality = quality;
    return uniform.value;
  });
  assert.deepEqual(seen, [0, 0, 1, 1]);
  assert.equal(forestCanopyUniform(undefined).value, 0);
  assert.ok(forestCanopyEnabled());
  for (const off of [0, false, '0']) assert.equal(withSwitch(off, forestCanopyEnabled), false);
});

test('the stand crown program carries clumps, bark and backlight; the switch restores the old program', () => {
  const settings = { quality: 'high' };
  const material = createScatterMaterial({ THREE, settings });
  const shader = compile(material);
  assert.equal(material.customProgramCacheKey(), 'landscape.scatter:forest-canopy');
  assert.equal(shader.uniforms.lsForestCanopy.value, 1);
  settings.quality = 'medium';
  assert.equal(shader.uniforms.lsForestCanopy.value, 0);
  assert.match(shader.vertexShader, /lsClump\.zw = normalize\(instanceMatrix\[0\]\.xz\)/);
  assert.match(shader.fragmentShader, /vec3 lsFcClumpCell\(vec3 p, out float nearest, out vec3 seed\)/);
  assert.match(shader.fragmentShader, /if \(d > mix\(9\.0, cut, holes\)\) discard;/);
  assert.match(shader.fragmentShader, /if \(fcWeight > 0\.0\) normal = normalize\(mix\(normal, fcNormal, fcWeight\)\)/);
  assert.match(shader.fragmentShader, /#include <lights_fragment_end>\n\s*#if NUM_DIR_LIGHTS > 0\s*if \(fcGlow > 0\.0\)/);
  // Stand model IDs are rounded before the model tests, so interpolation never drops a pixel out of the crown path.
  const ids = shader.fragmentShader.indexOf('m = round(lsInstance.x);');
  assert.ok(ids > shader.fragmentShader.indexOf('float m = lsInstance.w > 0.0'));
  assert.ok(ids < shader.fragmentShader.indexOf('bool chestnutDetail'));
  assert.doesNotMatch(shader.fragmentShader + shader.vertexShader, /lsFcDebug|__fcDebug|__fcTune|__fcPerfOff/);
  // The surface block runs after the pigment is final and before it is written.
  const surface = shader.fragmentShader.indexOf('int fcSpecies = lsFcSpecies(m, k);');
  assert.ok(surface > shader.fragmentShader.indexOf('bool clump = (m == M_CANOPY'));
  assert.ok(surface < shader.fragmentShader.indexOf('diffuseColor.rgb = pigment *'));
  // The clump footprint is measured across the view ray, not along the surface.
  assert.match(shader.fragmentShader, /float footprint = fcPixel \/ cell;/);
  // No static screen-space dither decides the cut-out.
  assert.doesNotMatch(shader.fragmentShader.slice(surface, surface + 4000), /gl_FragCoord/);

  const [plain, scrub] = withSwitch(0, () => [createScatterMaterial({ THREE, settings }),
    createScatterMaterial({ THREE, settings }, false)]);
  assert.equal(plain.customProgramCacheKey(), 'landscape.scatter');
  const old = compile(plain);
  assert.equal(old.uniforms.lsForestCanopy, undefined);
  assert.doesNotMatch(old.vertexShader + old.fragmentShader, /lsForestCanopy|lsFc|fcWeight/);
  // The scrub and maquis program never carries the stand crowns.
  const scrubProgram = compile(createScatterMaterial({ THREE, settings }, false));
  assert.doesNotMatch(scrubProgram.vertexShader + scrubProgram.fragmentShader, /lsForestCanopy/);
  assert.equal(scrub.name, 'landscape.scatter.scrub');
});

test('clump sizes keep several clumps across a crown and stay resolvable to the far stand range', () => {
  const { cell, stretch, holes, aerialCell, resolve, cutResolve } = FOREST_CANOPY;
  for (const list of [cell, stretch, holes]) assert.equal(list.length, 6);
  for (const size of cell) assert.ok(size >= 0.5 && size <= 1.5, `${size} m clumps`);
  assert.ok(aerialCell > Math.max(...cell) && aerialCell < 3);
  assert.ok(resolve[0] < resolve[1] && resolve[1] <= 1);
  // The holes close before a clump is smaller than a few pixels.
  assert.ok(cutResolve[1] <= 0.3 && cutResolve[0] < cutResolve[1]);
  // Eucalyptus is the sparse crown, pines are flattened tufts and eucalyptus hangs.
  assert.equal(Math.max(...holes), holes[2]);
  assert.ok(stretch[1] > 1 && stretch[2] < 1);
  // Only eucalyptus foliage is turned toward grey.
  assert.deepEqual(FOREST_CANOPY.grey.map(g => g > 0), [false, false, true, false, false, false]);
  // The far stand blend keeps a darkening and a flattening between none and full.
  for (const key of ['farFlat', 'farUp', 'farShade']) assert.ok(FOREST_CANOPY[key] > 0 && FOREST_CANOPY[key] <= 1, key);
});

test('the hole cut removes the requested share of a unit-density clump field', () => {
  for (const share of [0.12, 0.3, 0.42]) {
    const r = holeCut(share) * FOREST_CANOPY.radius;
    assert.ok(Math.abs(Math.exp(-4 / 3 * Math.PI * r ** 3) - share) < 1e-9);
  }
  assert.ok(holeCut(0.12) > holeCut(0.42));
});
