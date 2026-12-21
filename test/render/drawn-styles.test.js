import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LOOKS, FORZA_LOOKS, LOOKS, NEUTRAL_LOOK, resolveLook } from '../../client/render/looks.js';
import { DISPLAY, INK_NARROW, INK_STEP, STYLIZE } from '../../client/render/shaders.js';
import { RenderPipeline } from '../../client/render/pipeline.js';

const STYLE_FIELDS = { outline: 0, outlineWidth: 1, paint: 0, bands: 0, halftone: 0, misprint: 0, wallDetail: 2 };
// Fields a drawn style inherits from forza unchanged: the lighting, the sky and the night.
const SHARED = ['ibl', 'fillScale', 'fogSunTint', 'reflection', 'bounce', 'scatter', 'ambientWarmth', 'cumulus', 'cumulusEdge',
  'cloudAfterglow', 'cloudBoost', 'sunWarmth', 'sunStrength', 'skyGlow', 'nightExposure', 'nightFill', 'nightBloom', 'nightLights'];

test('drawn-style fields are neutral by default and in the default look of the lean tiers', () => {
  for (const [key, value] of Object.entries(STYLE_FIELDS)) {
    assert.equal(NEUTRAL_LOOK[key], value, key);
    for (const quality of ['low', 'medium']) assert.equal(resolveLook(DEFAULT_LOOKS[quality])[key], value, key);
  }
  assert.deepEqual(resolveLook('forza').outlineInk, [0, 0, 0]);
});

test('the rich tiers open in the natural look, which draws no line and no brush', () => {
  assert.deepEqual({ ...DEFAULT_LOOKS }, { low: 'current', medium: 'current', high: 'natural', ultra: 'natural' });
  const natural = resolveLook('natural');
  for (const key of ['outline', 'paint', 'bands', 'halftone', 'misprint', 'shadowTintStrength', 'highlightTintStrength']) {
    assert.equal(natural[key], 0, key);
  }
});

test('the anime style draws over the forza lighting', () => {
  const anime = resolveLook('anime'), forza = resolveLook('forza');
  assert.ok(FORZA_LOOKS.includes('anime'));
  assert.ok(anime.outline > 0 && anime.paint > 0, 'a drawn line and a brushed surface');
  for (const key of SHARED) assert.equal(anime[key], forza[key], key);
});

test('drawn-style fields are clamped and reject values that are not numbers', () => {
  const wild = resolveLook({ outline: 5, outlineWidth: 40, paint: 99, bands: -3, halftone: 2, misprint: 9, wallDetail: 7,
    outlineInk: [2, -1, 0.5] });
  assert.deepEqual([wild.outline, wild.outlineWidth, wild.paint, wild.bands, wild.halftone, wild.misprint, wild.wallDetail],
    [1, 4, 8, 0, 1, 4, 2]);
  assert.deepEqual(wild.outlineInk, [1, 0, 0.5]);
  const bad = resolveLook({ outline: '1', paint: NaN, wallDetail: null, outlineInk: [1, 1] });
  assert.deepEqual([bad.outline, bad.paint, bad.wallDetail], [0, 0, 2]);
  assert.deepEqual(bad.outlineInk, [0, 0, 0]);
});

test('only the forza family carries a drawn style, and it keeps the forza lighting', () => {
  const forza = resolveLook('forza');
  for (const [name, preset] of Object.entries(LOOKS)) {
    if (!FORZA_LOOKS.includes(name)) {
      for (const key of [...Object.keys(STYLE_FIELDS), 'outlineInk']) assert.equal(Object.hasOwn(preset, key), false, `${name}: ${key}`);
      continue;
    }
    const look = resolveLook(name);
    // The natural look has its own daylight fill; the sun, the clouds and the night are the shared ones.
    const shared = name === 'natural' ? SHARED.filter(key => !['ibl', 'fillScale', 'fogSunTint', 'ambientWarmth'].includes(key)) : SHARED;
    for (const key of shared) assert.equal(look[key], forza[key], `${name}: ${key}`);
  }
  for (const name of FORZA_LOOKS) assert.ok(Object.hasOwn(LOOKS, name), name);
  const drawn = FORZA_LOOKS.filter(name => name !== 'forza').map(resolveLook);
  assert.ok(drawn.every(look => look.outline > 0 || look.paint > 0 || look.bands > 0 || look.wallDetail < 2));
});

test('the style pass runs only for a look that draws', () => {
  const wants = name => RenderPipeline.prototype.wantsStyle.call({ look: resolveLook(name) });
  for (const name of Object.keys(LOOKS)) {
    const look = resolveLook(name);
    assert.equal(wants(name), look.outline > 0.001 || look.paint > 0.25, name);
  }
  assert.equal(wants('current'), false);
  assert.equal(wants('forza'), false);
  assert.equal(wants('toon'), true);
});

test('the style shaders declare their inputs, bound their loops and leave a neutral look alone', () => {
  for (const name of ['tColor', 'tDepth', 'uOutline', 'uOutlineWidth', 'uOutlineInk', 'uPaint', 'uPixel', 'uNearFar']) {
    assert.match(STYLIZE, new RegExp(`uniform [A-Za-z0-9 ]+ ${name};`), name);
  }
  assert.match(STYLIZE, /for \(int k = 0; k < 8; k\+\+\)/);
  assert.match(STYLIZE, /uPaint > 0\.25 \? painted\(vUv\) : texture\(tColor, vUv\)\.rgb/);
  assert.match(STYLIZE, /if \(uOutline > 0\.0\)/);
  for (const name of ['uStyleBands', 'uStyleHalftone', 'uStyleMisprint']) assert.match(DISPLAY, new RegExp(`uniform float ${name};`));
  // Every style branch of the display transform is behind its own weight.
  assert.match(DISPLAY, /if \(uStyleBands > 0\.0 \|\| uStyleHalftone > 0\.0\) \{/);
  assert.match(DISPLAY, /if \(uStyleMisprint > 0\.0\) \{/);
});

test('ink lines on things narrower than the line keep only a share of their strength', () => {
  assert.ok(INK_NARROW > 0 && INK_NARROW < 0.5);
  assert.ok(INK_STEP > 0 && INK_STEP < 0.012, 'the narrow test reacts before a bold line would be drawn');
  assert.ok(STYLIZE.includes(`const float INK_NARROW = ${INK_NARROW.toFixed(2)};`));
  assert.ok(STYLIZE.includes(`const float INK_STEP = ${INK_STEP.toFixed(3)};`));
  // Each ring neighbour is paired with the one on the opposite side of the pixel.
  const ring = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
  const across = /const int INK_ACROSS\[8\] = int\[8\]\(([0-9, ]+)\);/.exec(STYLIZE)[1].split(',').map(Number);
  ring.forEach(([x, y], k) => assert.ok(ring[across[k]][0] + x === 0 && ring[across[k]][1] + y === 0, `neighbour ${k}`));
  // A pixel in front of both opposite neighbours is narrow; so is a neighbour in front with the view back behind it.
  assert.match(STYLIZE, /ring\[k\] - zc > INK_STEP \* zc && ring\[j\] - zc > INK_STEP \* zc\) narrowHere = true;/);
  assert.match(STYLIZE, /narrow = beyond - zq > 0\.5 \* \(zc - zq\);/);
  // Narrow strokes are kept apart from the rest and scaled once, at the end.
  assert.match(STYLIZE, /return max\(line, narrowLine \* INK_NARROW\) \*/);
});
