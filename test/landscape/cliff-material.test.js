import assert from 'node:assert/strict';
import test from 'node:test';
import { smoothstep } from '../../client/ground/noise.js';
import { CLIFF_ROCK, cliffToneLayers, createCliffMaterial } from '../../client/landscape/cliff-lithology.js';
import { patchMaterial } from '../../client/sky/chunks.js';
import { project } from '../../shared/geo.js';

const mix = (a, b, t) => a + (b - a) * t;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// CPU reference for the GLSL hash and filtered interpolation. The layer
// orientations, strengths and offsets drive the same field on either path.
function pigment(x, y) {
  let h = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801);
  h = Math.imul(h ^ h >>> 16, 0x7feb352d);
  h = Math.imul(h ^ h >>> 15, 0x846ca68b);
  return ((h ^ h >>> 16) >>> 8) / 16777216;
}

function noise(u, v) {
  const i = Math.floor(u), j = Math.floor(v);
  const s = smoothstep(0, 1, u - i), t = smoothstep(0, 1, v - j);
  return mix(mix(pigment(i, j), pigment(i + 1, j), s),
    mix(pigment(i, j + 1), pigment(i + 1, j + 1), s), t);
}

function tones(rock, origin, tangent, step) {
  const footprint = v => step * (Math.abs(dot(v, tangent)) + Math.abs(v[1]));
  const layers = cliffToneLayers(rock).map((layer, i) => ({
    ...layer, offset: 37.5 * i,
    contrast: 1 - smoothstep(0.36, 1.05, Math.max(footprint(layer.u), footprint(layer.v))),
  }));
  return (along, h) => {
    const p = [origin[0] + along * tangent[0], h, origin[2] + along * tangent[2]];
    return layers.reduce((sum, { u, v, strength, fissure, offset, contrast }) => {
      const tone = noise(dot(p, u) + offset, dot(p, v) + offset);
      return sum + strength * contrast * (fissure ? smoothstep(0.58, 0.88, tone) : tone - 0.5);
    }, 0);
  };
}

function peakShare(sample, step, vertical) {
  const count = 512;
  const spectrum = new Float64Array(count / 2);
  for (let trace = 0; trace < 28; trace++) {
    const values = Array.from({ length: count }, (_, i) => vertical ? sample(trace * 1.73, i * step) : sample(i * step, trace * 1.17));
    // Differentiate the signal to isolate the fine grid from broad staining.
    const detail = values.slice(1).map((value, i) => (value - values[i]) * Math.sin(Math.PI * i / (count - 2)) ** 2);
    for (let k = 1; k < spectrum.length; k++) {
      let real = 0, imaginary = 0;
      for (let i = 0; i < detail.length; i++) {
        const phase = 2 * Math.PI * k * i / detail.length;
        real += detail[i] * Math.cos(phase);
        imaginary += detail[i] * Math.sin(phase);
      }
      spectrum[k] += real ** 2 + imaginary ** 2;
    }
  }
  const total = spectrum.reduce((sum, value) => sum + value, 0);
  assert.ok(total > 0.1, 'a uniform face cannot pass the spectrum check');
  return Math.max(...spectrum) / total;
}

test('cliff pigment has no narrow horizontal or vertical spectral peak', t => {
  const step = 0.125;
  const regularGrid = (x, y) => Math.sin(x * 2 * Math.PI / 2.125) + Math.cos(y * 2 * Math.PI / 1.375);
  assert.ok(peakShare(regularGrid, step, false) > 0.45 && peakShare(regularGrid, step, true) > 0.45);
  for (const [site, lon, lat, bearing, rock] of [
    ['Marinha', -8.4135, 37.0893, 0.35, CLIFF_ROCK.CALCARENITE],
    ['Benagil', -8.4237, 37.0872, -0.75, CLIFF_ROCK.CALCARENITE],
    ['Carvoeiro', -8.4714, 37.0955, 0.85, CLIFF_ROCK.CALCARENITE],
    ['Peniche', -9.4050, 39.3610, 1.24, CLIFF_ROCK.LIMESTONE],
  ]) {
    const [e, n] = project(0, lon, lat);
    const sample = tones(rock, [e, 0, -n], [Math.cos(bearing), 0, Math.sin(bearing)], step);
    const horizontal = peakShare(sample, step, false), vertical = peakShare(sample, step, true);
    t.diagnostic(`${site}: ${(100 * horizontal).toFixed(2)}% horizontal, ${(100 * vertical).toFixed(2)}% vertical peak energy`);
    assert.ok(horizontal < 0.12 && vertical < 0.12);
  }
});

test('the rock material shades absolute zone coordinates and composes with the sky hook', () => {
  class StandardMaterial {
    isMeshStandardMaterial = true;
    constructor(options) { Object.assign(this, options); }
  }
  const ctx = { THREE: { MeshStandardMaterial: StandardMaterial, DoubleSide: 2 }, services: {
    sky: { patchMaterial: material => patchMaterial(material, ctx) },
  } };
  const keys = new Set();
  for (const rock of Object.values(CLIFF_ROCK)) {
    const material = createCliffMaterial(ctx, rock);
    keys.add(material.customProgramCacheKey());
    assert.equal(material.side, 2);
    assert.equal(material.map, undefined);
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>',
    };
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /vLsCliff = vec3\(uv\.x, position\.y, uv\.y\)/);
    assert.match(shader.fragmentShader, /fwidth\(p\)/);
    if (rock === CLIFF_ROCK.BASALT) {
      assert.match(shader.fragmentShader, /diffuseColor\.rgb = lsVolcanicAlbedo\(vLsCliff/);
      assert.match(shader.fragmentShader, /vec3 weights = faceNormal \* faceNormal/);
      assert.match(shader.fragmentShader, /lsVolcanicNoise\(p\.zy /);
      assert.match(shader.fragmentShader, /lsVolcanicNoise\(p\.xz /);
      assert.match(shader.fragmentShader, /lsVolcanicNoise\(p\.xy /);
      assert.equal(material.vertexColors, false);
    } else assert.match(shader.fragmentShader, /diffuseColor\.rgb \*= lsCliffTone\(vLsCliff\)/);
    assert.match(shader.fragmentShader, /portugalWetPosition/);
  }
  assert.equal(keys.size, Object.keys(CLIFF_ROCK).length);
});

test('volcanic lava beds have near-horizontal contrast at offshore viewing scale', t => {
  const [e, n] = project(1, -17.005, 32.655), step = 1.6;
  const layers = cliffToneLayers(CLIFF_ROCK.BASALT);
  const beds = layers.filter(layer => layer.strength >= 0.3);
  assert.equal(beds.length, 2);
  for (const { v } of beds) assert.ok(Math.hypot(v[0], v[2]) / Math.abs(v[1]) < Math.tan(5 * Math.PI / 180));
  const tone = tones(CLIFF_ROCK.BASALT, [e, 0, -n], [1, 0, 0], step);
  let sum = 0, squares = 0, horizontal = 0, vertical = 0;
  const count = 80 * 220;
  for (let j = 0; j < 220; j++) for (let i = 0; i < 80; i++) {
    const x = i * step, y = 55 + j * step, value = tone(x, y);
    sum += value;
    squares += value ** 2;
    horizontal += (tone(x + step, y) - value) ** 2;
    vertical += (tone(x, y + step) - value) ** 2;
  }
  const spread = Math.sqrt(squares / count - (sum / count) ** 2);
  const ratio = Math.sqrt(vertical / horizontal);
  const diagnostic = `Pigment tone σ ${spread.toFixed(3)}, vertical/horizontal contrast ${ratio.toFixed(2)}`;
  t.diagnostic(diagnostic);
  assert.ok(spread > 0.065 && ratio > 2.0, diagnostic);
});
