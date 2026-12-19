import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUD_FRAGMENT, SHADOW_FRAGMENT, SKY_QUALITY } from '../../client/sky/clouds.js';
import { makeCloudVolume } from '../../client/sky/noise.js';

const channel = (data, offset) => {
  let sum = 0, squares = 0;
  const count = data.length / 4;
  for (let i = offset; i < data.length; i += 4) {
    sum += data[i];
    squares += data[i] * data[i];
  }
  const mean = sum / count;
  return { mean: mean / 255, deviation: Math.sqrt(Math.max(0, squares / count - mean * mean)) / 255 };
};

// Mean absolute difference between the texels at x = a and x = b, over every row of the volume.
function across(data, size, a, b, offset) {
  let total = 0;
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      const row = (z * size + y) * size;
      total += Math.abs(data[(row + a) * 4 + offset] - data[(row + b) * 4 + offset]);
    }
  }
  return total / (size * size);
}

test('cumulus volumes are deterministic, opaque in alpha and varied in every colour channel', () => {
  const shape = makeCloudVolume(32, 0x5102), detail = makeCloudVolume(16, 0x1207, true);
  assert.equal(shape.length, 32 ** 3 * 4);
  assert.equal(detail.length, 16 ** 3 * 4);
  assert.deepEqual(shape, makeCloudVolume(32, 0x5102));
  assert.notDeepEqual(shape, makeCloudVolume(32, 0x5103));
  for (const data of [shape, detail]) {
    for (let i = 3; i < data.length; i += 4) assert.equal(data[i], 255);
    for (let offset = 0; offset < 3; offset++) {
      const { mean, deviation } = channel(data, offset);
      assert.ok(mean > 0.35 && mean < 0.8, `channel ${offset} mean ${mean}`);
      assert.ok(deviation > 0.04, `channel ${offset} deviation ${deviation}`);
    }
  }
});

test('cumulus volumes repeat without a seam', () => {
  // The shader tiles them every few kilometres: the step across the wrap must look like any other step.
  for (const [size, detail] of [[32, false], [16, true]]) {
    const data = makeCloudVolume(size, 0x77, detail);
    for (let offset = 0; offset < 3; offset++) {
      const inside = across(data, size, size / 2 - 1, size / 2, offset);
      const seam = across(data, size, size - 1, 0, offset);
      assert.ok(seam < inside * 1.6 + 1, `channel ${offset}: seam ${seam} against ${inside} inside`);
    }
  }
});

test('only High and Ultra use the cumulus volumes and the long march', () => {
  assert.deepEqual(SKY_QUALITY.low,
    { scale: 0.17, steps: 6, lightSteps: 1, shadow: 80, temporal: false, shafts: false, rain: 750 });
  assert.deepEqual(SKY_QUALITY.medium,
    { scale: 0.22, steps: 10, lightSteps: 2, shadow: 128, temporal: false, shafts: false, rain: 1600 });
  const bound = Number(/for \(int i=0; i<(\d+); i\+\+\) \{\n\s+if \(remaining<0\.016\) break;/.exec(CLOUD_FRAGMENT)?.[1]);
  assert.ok(Number.isInteger(bound));
  for (const name of ['high', 'ultra']) {
    const quality = SKY_QUALITY[name];
    assert.equal(quality.rich, true);
    assert.equal(quality.temporal, true, 'the jittered march needs the history');
    assert.ok(quality.richSteps > quality.steps);
    assert.ok(quality.richSteps <= bound, `${name}: ${quality.richSteps} steps do not fit the shader loop of ${bound}`);
  }
  assert.ok(SKY_QUALITY.ultra.richSteps > SKY_QUALITY.high.richSteps);
});

test('the cumulus path is switched by one uniform that defaults to the earlier clouds', () => {
  // A program whose skyRich was never set reads 0 and marches exactly as before.
  for (const source of [CLOUD_FRAGMENT, SHADOW_FRAGMENT]) {
    assert.match(source, /uniform float skyRich;/);
    assert.match(source, /if \(skyRich > 0\.5 && layer < 2\) \{\n\s+\/\/[^\n]+\n\s+float gathered/);
    assert.match(source, /return skyRich > 0\.5 && layer == 1 \? [\d.]+ : CLOUD_EXT\[layer\];/);
  }
  assert.match(CLOUD_FRAGMENT, /bool heaped = skyRich > 0\.5 && layer < 2;/);
  assert.match(CLOUD_FRAGMENT, /float kept = skyRich > 0\.5 \? 1\.0 : 1\.0-smoothstep\(0\.15,0\.82,rejection\);/);
  // Cloud shadows on the ground keep close to their earlier depth under the denser cumulus.
  assert.match(SHADOW_FRAGMENT, /min\(cloudExtinction\(layer\),CLOUD_EXT\[layer\]\*1\.6\)/);
});
