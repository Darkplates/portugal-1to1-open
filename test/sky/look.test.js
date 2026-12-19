import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyWorldLook, tintFogColor, worldLookNeutral } from '../../client/engine/sky-look.js';

const plugin = readFileSync(new URL('../../client/sky/plugin.js', import.meta.url), 'utf8');

test('world look helpers resolve presets and clamp, neutral by default', () => {
  assert.deepEqual(worldLookNeutral(), { ibl: 0, fillScale: 1, fogScale: 1, fogSunTint: 0 });
  assert.deepEqual(applyWorldLook(worldLookNeutral(), 'current'), worldLookNeutral());
  const atmos = applyWorldLook(worldLookNeutral(), 'aaa-atmos');
  assert.deepEqual(atmos, { ibl: 1, fillScale: 0.45, fogScale: 1.8, fogSunTint: 0.35 });
  assert.equal(applyWorldLook(worldLookNeutral(), { ibl: 50 }).ibl, 2);
  assert.throws(() => applyWorldLook(worldLookNeutral(), 'nope'), RangeError);
});

test('fog tint is a no-op at zero, keeps luminance and moves toward the sun hue', () => {
  const fog = { r: 0.5, g: 0.6, b: 0.7 }, sun = { r: 1, g: 0.6, b: 0.3 };
  assert.deepEqual(tintFogColor({ ...fog }, sun, 0), fog);
  assert.deepEqual(tintFogColor({ ...fog }, { r: 0, g: 0, b: 0 }, 1), fog);
  const luma = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const tinted = tintFogColor({ ...fog }, sun, 1);
  assert.ok(Math.abs(luma(tinted) - luma(fog)) < 1e-9);
  assert.ok(tinted.r > fog.r && tinted.b < fog.b);
  const half = tintFogColor({ ...fog }, sun, 0.5);
  assert.ok(half.r > fog.r && half.r < tinted.r);
});

test('the sky plugin exposes setLook and applies every field through neutral-safe paths', () => {
  assert.match(plugin, /setLook\(nameOrObject\) \{\s+applyWorldLook\(look, nameOrObject\);\s+applyLookLighting\(\);/);
  assert.match(plugin, /skyLight\.intensity = hemisphereBase \* look\.fillScale/);
  assert.match(plugin, /uniforms\.uFogDensity\.value = \(air\.fog \+ \(deck\?\.fog \?\? 0\)\) \* look\.fogScale/);
  assert.match(plugin, /fog\.density \*= look\.fogScale/);
  assert.match(plugin, /look\.fogSunTint \* \(1 - uniforms\.uNight\.value\)/);
  assert.match(plugin, /look\.ibl > 0 \? look\.ibl \* light\.diffuse : environmentIntensity/);
  assert.equal((plugin.match(/scene\.environmentIntensity = /g) ?? []).length, 3, 'intensity is set in 2 look-aware places plus dispose restore');
  assert.doesNotMatch(plugin, /scene\.environmentIntensity = environmentIntensity/);
});

test('sky look fields are neutral by default and the plugin gates every one of them on its neutral value', async () => {
  const { applySkyLook, skyLookNeutral, warmSunColor } = await import('../../client/engine/sky-look.js');
  const { NEUTRAL_LOOK } = await import('../../client/render/looks.js');
  const neutral = skyLookNeutral();
  for (const [key, value] of Object.entries(neutral)) assert.equal(NEUTRAL_LOOK[key], value, key);
  assert.deepEqual(applySkyLook(skyLookNeutral(), 'current'), neutral);
  assert.deepEqual(applySkyLook(skyLookNeutral(), { cumulus: 9, sunStrength: 0, skyGlow: -1 }),
    { ...neutral, cumulus: 0.6, sunStrength: 0.5, skyGlow: 0 });
  const color = [1, 0.8, 0.6];
  assert.equal(warmSunColor(color, 10, 0), color);
  assert.deepEqual(warmSunColor(color, 70, 2), color);
  assert.deepEqual(warmSunColor(color, 1, 2), color);
  // A sun within ten degrees of the horizon is already deep orange and gets no extra warmth.
  assert.deepEqual(warmSunColor(color, 8, 2), color);
  const warm = warmSunColor(color, 24, 1);
  assert.deepEqual(warm, [1, 0.8 ** 2, 0.6 ** 2]);
  // The added warmth grows steadily as the sun climbs out of the low band, with no step.
  const greens = [10, 12, 14, 16, 18, 20, 22].map(elevation => warmSunColor(color, elevation, 1)[1]);
  for (let i = 1; i < greens.length; i++) assert.ok(greens[i] < greens[i - 1] && greens[i - 1] - greens[i] < 0.05, `step ${i}`);
  assert.match(plugin, /warmSunColor\(beam\.color, elevation, skyLook\.sunWarmth\)/);
  assert.match(plugin, /beam\.intensity \* light\.beam \* skyLook\.sunStrength/);
  assert.match(plugin, /lookCumulus = skyLook\.cumulus\*/);
  // Native shader harnesses leave uniforms unset (0), so every sky uniform must be neutral at 0.
  for (const name of ['skyAfterglow', 'skyCloudBoost', 'skyGlow', 'skyCumulusEdge']) {
    assert.match(plugin, new RegExp(`${name}: uniform\\(0\\)`), name);
  }
  assert.match(plugin, /skyCumulusEdge\.value = skyLook\.cumulusEdge - 1/);
  const display = readFileSync(new URL('../../client/sky/display.js', import.meta.url), 'utf8');
  const clouds = readFileSync(new URL('../../client/sky/clouds.js', import.meta.url), 'utf8');
  assert.match(display, /if \(skyGlow > 0\.0\) color \+= skyHorizonGlow/);
  assert.match(clouds, /solarGain \*= 1\.0\+skyCloudBoost\*/);
  assert.match(clouds, /bool sunlit = skyAfterglow > 0\.5 \? uSunDir\.y > CLOUD_AFTERGLOW_SUN_Y : daylight > 0\.0;/);
});
