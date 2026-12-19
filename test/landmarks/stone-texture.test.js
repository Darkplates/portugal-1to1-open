import assert from 'node:assert/strict';
import test from 'node:test';
import { makeMaterials } from '../../client/landmarks/materials.js';
import { centroMaterials } from '../../client/landmarks/centro/materials.js';
import { srgbToLinear, stoneMipmaps } from '../../client/landmarks/stone-texture.js';
import { HEADLESS_THREE } from './headless-three.js';

function stats(values) {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return { mean, variance };
}

function spectrum({ data, width: n }) {
  const cos = new Float64Array(n * n), sin = new Float64Array(n * n);
  for (let k = 0; k < n; k++) for (let x = 0; x < n; x++) {
    const phase = 2 * Math.PI * k * x / n;
    cos[k * n + x] = Math.cos(phase);
    sin[k * n + x] = Math.sin(phase);
  }
  const gray = Float64Array.from({ length: n * n }, (_, i) => srgbToLinear(data[i * 4]));
  const real = new Float64Array(n * n), imag = new Float64Array(n * n);
  for (let y = 0; y < n; y++) for (let k = 0; k < n; k++) {
    for (let x = 0; x < n; x++) {
      real[y * n + k] += gray[y * n + x] * cos[k * n + x];
      imag[y * n + k] -= gray[y * n + x] * sin[k * n + x];
    }
  }
  let high = 0, peak = 0;
  const radius = k => Math.min(k, n - k);
  for (let k = 0; k < n; k++) for (let l = 0; l < n; l++) {
    if (!k && !l) continue;
    let a = 0, b = 0;
    for (let y = 0; y < n; y++) {
      const re = real[y * n + k], im = imag[y * n + k];
      const c = cos[l * n + y], s = sin[l * n + y];
      a += re * c + im * s;
      b += im * c - re * s;
    }
    const energy = (a * a + b * b) / n ** 4;
    const r = Math.hypot(radius(k), radius(l));
    if (r >= 0.4 * n) high += energy;
    peak = Math.max(peak, energy);
  }
  return { ...stats(gray), high, peak };
}

for (const [kind, size, baseline] of [['lioz', 128, 226], ['granite', 128, 203], ['plaster', 128, 232], ['plaster', 64, 232]]) {
  test(`${kind} ${size}px mip chain limits above-band energy and preserves linear albedo`, t => {
    const mips = stoneMipmaps(kind, size);
    assert.equal(mips.at(-1).width, 1);
    assert.equal(mips.length, Math.log2(size) + 1);
    let previous = Infinity;
    const diagnostics = [];
    for (const [i, level] of mips.entries()) {
      assert.equal(level.width, size >> i);
      assert.equal(level.data.length, level.width ** 2 * 4);
      const { high, mean, variance, peak } = spectrum(level);
      assert.ok(high < 5e-6, `${level.width}px above-band power ${high}`);
      assert.ok(Math.abs(mean - srgbToLinear(baseline)) < 0.009, `${level.width}px albedo ${mean}`);
      assert.ok(variance <= previous + 5e-6, `${level.width}px variance ${variance}`);
      if (i === 0) {
        assert.ok(variance > 0.0007, 'close crop retains grain');
        assert.ok(peak < variance * 0.05, 'no dominant directional tone');
      }
      previous = variance;
      diagnostics.push(`${level.width}px stddev ${Math.sqrt(variance).toFixed(4)} / residual ${high.toExponential(2)}`);
    }
    t.diagnostic(diagnostics.join(', '));
  });
}

test('stone and plaster map factories use explicit trilinear mips and own the texture instance', () => {
  const THREE = {
    ...HEADLESS_THREE, DataTexture: class {
      constructor(data, width, height) { this.image = { data, width, height }; }
    },
    RepeatWrapping: 1000, LinearFilter: 1006, LinearMipmapLinearFilter: 1008, SRGBColorSpace: 'srgb',
  };
  const uniforms = { uNight: { value: 0 } };
  const { lioz, marble, granite } = makeMaterials(THREE, ['lioz', 'marble', 'granite'], uniforms.uNight);
  const { stone: plaster } = centroMaterials('santuario-da-nazare', { THREE, uniforms }, 2, 'white');
  for (const { map } of [lioz, marble, granite, plaster]) {
    assert.equal(map.colorSpace, THREE.SRGBColorSpace);
    assert.equal(map.wrapS, THREE.RepeatWrapping);
    assert.equal(map.wrapT, THREE.RepeatWrapping);
    assert.equal(map.magFilter, THREE.LinearFilter);
    assert.equal(map.minFilter, THREE.LinearMipmapLinearFilter);
    assert.equal(map.generateMipmaps, false);
    assert.equal(map.anisotropy, 8);
    assert.deepEqual(map.image, map.mipmaps[0]);
  }
  assert.notEqual(lioz.map, marble.map);
  assert.equal(lioz.map.image.data, marble.map.image.data);
});
