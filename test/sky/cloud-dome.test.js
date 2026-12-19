import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CLOUD_DOME_FRAGMENT, CLOUD_DOME_GLSL, CLOUD_DOME_SIZE, cloudDomeRay, cloudDomeUV } from '../../client/sky/cloud-dome.js';
import { domesClouds, reflectsClouds } from '../../client/sky/plugin.js';
import { SKY_FRAGMENT } from '../../client/sky/display.js';
import { SEA_CLOUD_SHARE, waterOpticsGLSL } from '../../client/ocean/water-optics.js';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const near = (a, b, tolerance, label) => assert.ok(Math.abs(a - b) <= tolerance, `${label}: ${a} vs ${b}`);

test('only High and Ultra lay clouds into the dome, and the switch turns it off', () => {
  const previous = globalThis.PORTUGAL_CLOUD_DOME;
  try {
    delete globalThis.PORTUGAL_CLOUD_DOME;
    for (const quality of ['low', 'medium', 'high', 'ultra']) assert.equal(domesClouds(quality), reflectsClouds(quality), quality);
    assert.equal(domesClouds('low'), false);
    assert.equal(domesClouds('medium'), false);
    assert.equal(domesClouds('high'), true);
    globalThis.PORTUGAL_CLOUD_DOME = 0;
    for (const quality of ['low', 'medium', 'high', 'ultra']) assert.equal(domesClouds(quality), false, quality);
  } finally {
    if (previous === undefined) delete globalThis.PORTUGAL_CLOUD_DOME;
    else globalThis.PORTUGAL_CLOUD_DOME = previous;
  }
});

test('a direction of the upper hemisphere returns from its map coordinates', () => {
  const directions = [[1, 0, 0], [0, 0, 1], [-0.6, 0.3, 0.74], [0.2, 0.9, -0.39], [-0.5, 0.01, -0.87], [0, 1, 0]];
  for (const raw of directions) {
    const length = Math.hypot(...raw), direction = raw.map(value => value / length);
    const [u, v] = cloudDomeUV(direction);
    assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1, `inside the map: ${u}, ${v}`);
    cloudDomeRay([u, v]).forEach((value, axis) => near(value, direction[axis], 1e-9, `axis ${axis} of ${raw}`));
  }
  // Elevation is linear in angle, and a falling direction reads the horizon row.
  near(cloudDomeUV([Math.cos(Math.PI / 6), 0.5, 0])[1], 1 / 3, 1e-12, '30 degrees up');
  assert.equal(cloudDomeUV([0.8, -0.6, 0])[1], 0);
  // The azimuth wraps where the map closes, so both edges are the same direction.
  cloudDomeRay([0, 0.25]).forEach((value, axis) => near(value, cloudDomeRay([1, 0.25])[axis], 1e-12, `seam axis ${axis}`));
});

test('the shader mapping carries the same constants as the script mapping', () => {
  const turn = /atan\(direction\.z, direction\.x\);\s*return vec2\(azimuth \* ([0-9.]+) \+ 0\.5, asin\(clamp\(direction\.y, 0\.0, 1\.0\)\) \* ([0-9.]+)\);/
    .exec(CLOUD_DOME_GLSL);
  assert.ok(turn, 'direction to map coordinates');
  near(Number(turn[1]), 1 / (2 * Math.PI), 1e-7, 'turns per radian');
  near(Number(turn[2]), 2 / Math.PI, 1e-7, 'quarter turns per radian');
  const back = /float azimuth = \(uv\.x - 0\.5\) \* ([0-9.]+), elevation = uv\.y \* ([0-9.]+);/.exec(CLOUD_DOME_GLSL);
  assert.ok(back, 'map coordinates to direction');
  near(Number(back[1]), 2 * Math.PI, 1e-7, 'radians per turn');
  near(Number(back[2]), Math.PI / 2, 1e-7, 'radians per quarter turn');
  assert.ok(CLOUD_DOME_SIZE[0] >= 4 * 256 && CLOUD_DOME_SIZE[1] >= 256, 'no coarser than the faces it is laid from');
});

test('each face of the environment lays only its own share into the dome', () => {
  assert.match(CLOUD_DOME_FRAGMENT, /if \(clip\.w <= 0\.0\) discard;/);
  const overlap = /if \(max\(abs\(face\.x\), abs\(face\.y\)\) > ([0-9.]+)\) discard;/.exec(CLOUD_DOME_FRAGMENT);
  assert.ok(overlap, 'texels outside the face are left to the other faces');
  assert.ok(Number(overlap[1]) >= 1 && Number(overlap[1]) < 1.02, 'faces overlap by a hair at most');
  const plugin = read('client/sky/plugin.js');
  const hook = plugin.slice(plugin.indexOf('reflect.onBeforeRender'), plugin.indexOf('reflectScene.add(reflect)'));
  assert.ok(hook.indexOf('pass(cloudPass,reflectCloud)') < hook.indexOf('pass(domePass,cloudDome)'), 'the face is marched first');
  assert.match(hook, /if \(!domesClouds\(currentQuality\)\) return;/);
  // The faces are laid over each other, and the renderer's clear flag returns as it was.
  assert.match(hook, /renderer\.autoClear = false;\s*pass\(domePass,cloudDome\);\s*renderer\.autoClear = autoClear;/);
  assert.match(plugin, /cloudDome\.texture\.wrapS = THREE\.RepeatWrapping;/);
});

test('the dome is published only while it holds the clouds of the current environment', () => {
  const plugin = read('client/sky/plugin.js');
  assert.match(plugin, /const domed = domesClouds\(currentQuality\);\s*uniforms\.tSkyCloudDome\.value = domed \? cloudDome\.texture : null;\s*internal\.skyCloudDomeOn\.value = Number\(domed\);/);
  assert.match(plugin, /'tSkyCloudDome'\]\) \{\s*uniforms\[name\]\.value = null;/);
  assert.match(plugin, /reflectCloud,cloudDome\]/);
});

test('water lays the dome over the clear sky it reflects, and is unchanged without a dome', () => {
  assert.match(waterOpticsGLSL, /uniform sampler2D tWaterCloudDome;\s*uniform float uWaterCloudDome;/);
  const radiance = waterOpticsGLSL.slice(waterOpticsGLSL.indexOf('vec3 waterSkyRadiance('), waterOpticsGLSL.indexOf('float waterReflectionRoughness('));
  assert.match(radiance, /if \(uWaterCloudDome > 0\.5\) \{/);
  assert.match(radiance, /vec4 cloud = portugalCloudDome\(tWaterCloudDome, direction\) \* waterCloudShare;/);
  // Premultiplied clouds over the sky behind them: a clear direction keeps its radiance exactly.
  assert.match(radiance, /radiance = radiance \* \(1\.0 - cloud\.a \* \(1\.0 - 0\.68 \* dusk\)\) \+ cloud\.rgb;/);
  assert.ok(radiance.indexOf('uWaterSkyView > 0.5') < radiance.indexOf('uWaterCloudDome > 0.5'), 'inside the sky-view branch');
  for (const path of ['client/ocean/plugin.js', 'client/ground/water-material.js', 'client/ocean/small-river-material.js']) {
    const source = read(path);
    assert.match(source, /tSkyCloudDome\?\.value \?\? null/, `${path} follows the shared dome`);
    assert.match(source, /uWaterCloudDome\.value = Number\(/, `${path} gates the lookup`);
  }
});

test('a mirrored view of the sky reads the dome in place of the overcast stand-in', () => {
  const branch = SKY_FRAGMENT.slice(SKY_FRAGMENT.indexOf('} else if (skyCloudsEnabled < 0.5) {'), SKY_FRAGMENT.indexOf('if (skyCloudsEnabled > 0.5) {'));
  assert.match(branch, /if \(skyCloudDomeOn > 0\.5\) \{/);
  assert.match(branch, /vec4 cloud = portugalCloudDome\(skyCloudDome,ray\)\*above;/);
  assert.match(branch, /color = color\*\(1\.0-cloud\.a\) \+ cloud\.rgb;/);
  // Without a dome the stand-in is drawn as before.
  assert.match(branch, /\} else \{\s*\/\/ A reflection without marched clouds stands in for them with an overcast tint\.\s*float overcast = smoothstep\(0\.22,0\.83,uCloudCover\);/);
});

test('the open sea keeps part of the reflected clouds and sheltered water all of them', () => {
  assert.ok(SEA_CLOUD_SHARE > 0.3 && SEA_CLOUD_SHARE < 1, 'clouds show on open water without greying it out');
  assert.match(waterOpticsGLSL, new RegExp(`const float WATER_SEA_CLOUD_SHARE = ${SEA_CLOUD_SHARE.toFixed(2)};`));
  assert.match(waterOpticsGLSL, /float waterCloudShare = 1\.0;/);
  const sea = read('client/ocean/shaders.js');
  const lookup = sea.slice(sea.indexOf('waterCloudShare = mix('), sea.indexOf('skyReflection = mix(waterMarineReflection(reflectedSky)'));
  assert.match(lookup, /waterCloudShare = mix\(WATER_SEA_CLOUD_SHARE, 1\.0, max\(calm, marina\)\);/);
  // The share is handed back before the river and estuary terms take their own sky.
  assert.match(lookup, /waterFilteredSky\([^;]+;\s*waterCloudShare = 1\.0;/);
});
