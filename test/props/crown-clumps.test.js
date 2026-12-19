import assert from 'node:assert/strict';
import test from 'node:test';
import { CROWN_CLUMPS, crownClumpUniform, leafyCrownsEnabled, patchCrownClumps, withCrownClumps }
  from '../../client/props/crown-clumps.js';
import { UPPER_TIER_LEAF_MODELS } from '../../client/props/crown-foliage.js';
import { createPropModels } from '../../client/props/models.js';

class BufferGeometry {
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  setIndex(indices) { this.index = { array: Float32Array.from(indices), count: indices.length }; }
  computeBoundingBox() {}
  computeBoundingSphere() {}
}
class Float32BufferAttribute {
  constructor(values, itemSize) {
    this.array = Float32Array.from(values);
    this.itemSize = itemSize;
    this.count = values.length / itemSize;
  }
}
class MeshStandardMaterial {
  constructor(options) { this.options = options; }
  customProgramCacheKey() { return this.onBeforeCompile?.toString() ?? ''; }
}
const THREE = { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial };

// The chunks the crown material and the clump patch hook into, in program order.
function litShader() {
  return {
    uniforms: {},
    vertexShader: 'void main() {\n#include <color_vertex>\n#include <begin_vertex>\n' +
      '#include <beginnormal_vertex>\n#include <project_vertex>\n}',
    fragmentShader: 'void main() {\n#include <color_fragment>\n#include <normal_fragment_maps>\n' +
      '#include <alphatest_fragment>\n#include <lights_fragment_end>\n}',
  };
}

function withSwitch(value, run) {
  const previous = globalThis.PORTUGAL_LEAFY_CROWNS;
  globalThis.PORTUGAL_LEAFY_CROWNS = value;
  try { return run(); } finally {
    if (previous === undefined) delete globalThis.PORTUGAL_LEAFY_CROWNS;
    else globalThis.PORTUGAL_LEAFY_CROWNS = previous;
  }
}

test('leaf clumps switch on only for High and Ultra and follow quality changes', () => {
  const settings = { quality: 'low' };
  const uniform = crownClumpUniform(settings);
  const seen = ['low', 'medium', 'high', 'ultra'].map(quality => {
    settings.quality = quality;
    return uniform.value;
  });
  assert.deepEqual(seen, [0, 0, 1, 1]);
  assert.equal(crownClumpUniform(undefined).value, 0);
  assert.ok(leafyCrownsEnabled());
  assert.equal(withSwitch(0, leafyCrownsEnabled), false);
  assert.ok(CROWN_CLUMPS.octaves >= 2 && CROWN_CLUMPS.cell > 0);
});

test('the clump patch composes with the crown program and leaves shadow programs alone', () => {
  const { plane, jacaranda, palm } = createPropModels({ THREE, settings: { quality: 'high' } });
  for (const material of [plane.material, jacaranda.material]) {
    const shader = litShader();
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uPropCrownClumps.value, 1);
    assert.match(material.customProgramCacheKey(), /:crown-clumps$/);
    assert.match(shader.vertexShader, /vPropClumpX = normalize\(propClumpBasis\[0\]\);/);
    assert.match(shader.fragmentShader, /vec3 propClumpCell\(vec3 p/);
    // The helpers sit after the hash they use and before the bark function.
    assert.ok(shader.fragmentShader.indexOf('float propTreeHash') < shader.fragmentShader.indexOf('propClumpCell'));
    assert.match(shader.fragmentShader, /if \(treeWidth < 0.19 && !propClumpsOn\)/);
    assert.match(shader.fragmentShader, /#include <lights_fragment_end>\s*#if NUM_DIR_LIGHTS > 0/);
  }
  assert.notEqual(palm.material, plane.material);
  // A program without the crown anchors, such as a depth pass, is not touched.
  const depth = { uniforms: {}, vertexShader: 'void main() {}', fragmentShader: 'void main() {}' };
  assert.equal(patchCrownClumps(depth, { value: 1 }), false);
  assert.deepEqual(depth, { uniforms: {}, vertexShader: 'void main() {}', fragmentShader: 'void main() {}' });
});

test('with the switch off the crown materials compile exactly as before', () => {
  const on = createPropModels({ THREE, settings: { quality: 'high' } });
  const off = withSwitch(0, () => createPropModels({ THREE, settings: { quality: 'high' } }));
  const a = litShader(), b = litShader();
  on.plane.material.onBeforeCompile(a);
  off.plane.material.onBeforeCompile(b);
  assert.equal(b.uniforms.uPropCrownClumps, undefined);
  assert.doesNotMatch(b.fragmentShader, /propClump/);
  assert.doesNotMatch(off.plane.material.customProgramCacheKey(), /crown-clumps/);
  const material = new MeshStandardMaterial();
  const compile = material.onBeforeCompile = () => {};
  withSwitch(0, () => withCrownClumps(material, { value: 1 }));
  assert.equal(material.onBeforeCompile, compile);
  assert.notEqual(a.fragmentShader, b.fragmentShader);
});

test('the forest canopy switch picks a blended octave change instead of a screen dither', () => {
  const previous = globalThis.PORTUGAL_FOREST_CANOPY;
  const compileWith = value => {
    globalThis.PORTUGAL_FOREST_CANOPY = value;
    const { plane } = createPropModels({ THREE, settings: { quality: 'high' } });
    const shader = litShader();
    plane.material.onBeforeCompile(shader);
    return shader.fragmentShader;
  };
  try {
    const clumps = source => source.slice(source.indexOf('bool propClumpsOn'), source.indexOf('if (treeWidth < 0.19'));
    const blended = clumps(compileWith(1)), dithered = clumps(compileWith(0));
    assert.ok(blended.length > 0 && dithered.length > 0);
    assert.doesNotMatch(blended, /gl_FragCoord/);
    assert.match(blended, /clump = mix\(clump, coarse, blend\);/);
    assert.match(dithered, /float pick = fract\(52\.9829189 \* fract\(dot\(gl_FragCoord\.xy/);
    assert.doesNotMatch(dithered, /coarse/);
    assert.ok(CROWN_CLUMPS.blend[0] < CROWN_CLUMPS.blend[1]);
    // The program key follows the switch, so the two octave changes never share a program.
    const keyWith = value => {
      globalThis.PORTUGAL_FOREST_CANOPY = value;
      return createPropModels({ THREE, settings: { quality: 'high' } }).plane.material.customProgramCacheKey();
    };
    assert.match(keyWith(1), /:octave-blend:crown-clumps$/);
    assert.doesNotMatch(keyWith(0), /octave-blend/);
  } finally {
    if (previous === undefined) delete globalThis.PORTUGAL_FOREST_CANOPY;
    else globalThis.PORTUGAL_FOREST_CANOPY = previous;
  }
});

test('upper tiers give leaf cards to more street species without touching Low and Medium', () => {
  const settings = { quality: 'low' };
  const models = createPropModels({ THREE, settings });
  const legacy = withSwitch(0, () => createPropModels({ THREE, settings: { quality: 'high' } }));
  for (const name of UPPER_TIER_LEAF_MODELS) {
    settings.quality = 'low';
    const low = models[name].geometry;
    assert.equal(low.attributes.aCrownLeaf, undefined, name);
    assert.deepEqual(low, legacy[name].geometry, name);
    settings.quality = 'medium';
    assert.equal(models[name].geometry, low, name);
    for (const quality of ['high', 'ultra']) {
      settings.quality = quality;
      const leaf = models[name].geometry.attributes.aCrownLeaf;
      assert.ok(leaf, `${name} ${quality}`);
      const cards = leaf.array.filter((value, i) => i % 4 === 3 && value === 2).length / 4;
      assert.ok(cards >= 120 && cards <= 320, `${name} ${quality}: ${cards} cards`);
    }
    assert.equal(models[name + '@far'].geometry.attributes.aCrownLeaf, undefined, name);
    assert.equal(legacy[name].geometry.attributes.aCrownLeaf, undefined, name);
  }
});
