import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { DRESSED_STONE, DRESSED_STONE_ANCHOR, applyDressedStone, dressedStoneEnabled, dressedStoneGLSL }
  from '../../client/buildings/dressed-stone.js';
import { facadeMapsGLSL } from '../../client/buildings/facade-maps.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';

const threeHook = registerHooks({resolve(specifier, context, next) {
  return specifier === 'three' ? {url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true} : next(specifier, context);
}});
const {createBuildingMaterials} = await import('../../client/buildings/materials.js');
threeHook.deregister();
const renderer = {capabilities: {getMaxAnisotropy: () => 16}};

function facade(quality, key = 'bld.facade') {
  const {[key]: material} = createBuildingMaterials({THREE: auditThree, settings: {quality}, renderer});
  const shader = standardShader();
  material.onBeforeCompile(shader);
  return {material, shader};
}

function withSwitch(value, run) {
  const before = globalThis.PORTUGAL_DRESSED_STONE;
  globalThis.PORTUGAL_DRESSED_STONE = value;
  try { return run(); } finally {
    if (before === undefined) delete globalThis.PORTUGAL_DRESSED_STONE;
    else globalThis.PORTUGAL_DRESSED_STONE = before;
  }
}

test('the base map paint still carries the statement the pass extends', () => {
  assert.equal(facadeMapsGLSL.split(DRESSED_STONE_ANCHOR).length, 2);
  const spliced = applyDressedStone(facadeMapsGLSL);
  // The base statement stays first, so the pass only overrides the masonry layers.
  assert.ok(spliced.includes(DRESSED_STONE_ANCHOR));
  assert.equal(spliced.length, facadeMapsGLSL.length + dressedStoneGLSL.length - DRESSED_STONE_ANCHOR.length);
  assert.equal(applyDressedStone('void main() {}'), 'void main() {}');
});

test('dressed stone is spliced into the street-surface facade of the rich tiers only', () => {
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const rich = quality === 'high' || quality === 'ultra';
    const {material, shader} = facade(quality);
    assert.equal(shader.fragmentShader.includes('stoneCoarse'), rich, quality);
    assert.equal(/:dressed-stone/.test(material.customProgramCacheKey()), rich, quality);
  }
  // Curtain walls and the quick stand-in never take it.
  assert.doesNotMatch(facade('high', 'bld.glass').shader.fragmentShader, /stoneCoarse/);
});

test('the switch restores the base facade program', () => {
  assert.equal(dressedStoneEnabled(), true);
  const lean = facade('medium');
  const on = facade('high');
  const off = withSwitch(0, () => {
    assert.equal(dressedStoneEnabled(), false);
    const built = facade('high');
    // The key is read at each compile, so it follows the switch too.
    assert.doesNotMatch(built.material.customProgramCacheKey(), /dressed-stone/);
    return built;
  });
  assert.doesNotMatch(off.shader.fragmentShader, /stoneCoarse/);
  assert.equal(on.shader.fragmentShader.replace(dressedStoneGLSL, DRESSED_STONE_ANCHOR), off.shader.fragmentShader);
  assert.doesNotMatch(lean.shader.fragmentShader, /stoneCoarse/);
});

test('the pass covers the masonry layers, follows the look and keeps its tones bounded', () => {
  assert.match(dressedStoneGLSL, /layer==2 \|\| layer==3 \|\| layer==4 \|\| layer==6/);
  assert.match(dressedStoneGLSL, /uBldFacadeFx > \.5/);
  // One extra read of the map, blurred wider than a joint.
  assert.equal(dressedStoneGLSL.split('textureGrad(').length, 2);
  assert.ok(DRESSED_STONE.blurTexels >= 4 && DRESSED_STONE.blurTexels <= 12);
  // Blocks swing far less than the base gain of 2.58; joints stay dark.
  assert.ok(DRESSED_STONE.blockGain < 1.2);
  assert.ok(DRESSED_STONE.jointTone > 0.4 && DRESSED_STONE.jointTone < 0.8);
  assert.ok(DRESSED_STONE.range[0] >= 0.4 && DRESSED_STONE.range[1] <= 1.5);
  // The procedural grain leaves before its cell reaches the pixel.
  assert.match(dressedStoneGLSL, /stoneNear = 1\.0-smoothstep\(\.0015,\.0045,stoneMetres\)/);
  assert.ok(1 / DRESSED_STONE.fineCells > 0.0045);
});
