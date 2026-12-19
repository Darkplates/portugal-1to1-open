import test from 'node:test';
import assert from 'node:assert/strict';
import { LC } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { sampleMadeiraSummit } from '../../client/landscape/madeira-summit.js';
import { MONSANTO_TOR_MODELS, MONSANTO_TOR_NEAR_MODELS } from '../../client/landscape/build.js';
import { modelData } from '../../client/landscape/models.js';
import { triangleNormal } from '../../client/landscape/rock-geometry.js';
import { summitDrainage } from '../../client/landscape/summit-drainage.js';

const [east, north] = project(1, -16.9286, 32.733);
const sample = (x, y, h, slope = 0.42, channel = 0) =>
  sampleMadeiraSummit(east + x, north + y, h, LC.SCRUB, slope, 0.1, channel);

test('summit bedding has no dominant wavelength across independent vertical sections', t => {
  const size = 384, power = new Float64Array(size / 2);
  let sum = 0, squares = 0, adjacent = 0, adjacentSquares = 0, product = 0;
  const contrast = ({ color: [r, , b] }) => r - b;
  for (let i = 0; i < 32; i++) {
    const section = Array.from({ length: size }, (_, j) => {
      const a = contrast(sample(i * 57, i * 19, 1420 + j));
      const b = contrast(sample(i * 57 + 100, i * 19, 1420 + j));
      sum += a;
      squares += a * a;
      adjacent += b;
      adjacentSquares += b * b;
      product += a * b;
      return a;
    });
    for (let k = 1; k < power.length; k++) {
      let real = 0, imag = 0;
      for (let j = 0; j < size; j++) {
        const angle = 2 * Math.PI * k * j / size;
        real += section[j] * Math.cos(angle);
        imag += section[j] * Math.sin(angle);
      }
      power[k] += real ** 2 + imag ** 2;
    }
  }
  const total = power.reduce((a, b) => a + b);
  const fraction = Math.max(...power) / total;
  t.diagnostic('Strongest non-DC bin ' + (100 * fraction).toFixed(2) + '%');
  assert.ok(total > 1000 && fraction < 0.12);
  // Random thickness alone can pass a spectrum test while wrapping the
  // same bed around every ridge. Check loss of lateral coherence too.
  const count = 32 * size;
  const correlation = (product - sum * adjacent / count) /
    Math.sqrt((squares - sum ** 2 / count) * (adjacentSquares - adjacent ** 2 / count));
  t.diagnostic('Correlation at 100 m east ' + correlation.toFixed(3));
  assert.ok(Math.abs(correlation) < 0.45);
});

test('dykes cross beds on steep faces and heath favours sheltered channels', () => {
  let sheets = 0, previous = false, gain = 0;
  for (let x = 0; x < 2000; x++) {
    const steep = sample(x, 0, 1700);
    assert.deepEqual(steep, sample(x, 0, 1700));
    assert.equal(steep.plants, 0);
    assert.equal(steep.dyke, sample(x, 0, 1580).dyke);
    if (steep.dyke > 0.3 && !previous) sheets++;
    previous = steep.dyke > 0.3;
    const floor = sample(x, 0, 1700, 0.04, 1);
    assert.equal(floor.dyke, 0);
    gain += floor.plants - sample(x, 0, 1700, 0.04).plants;
  }
  assert.ok(sheets >= 1 && sheets <= 7 && gain > 25);
});

test('a gully widens as runoff reaches the gentle foot of a slope', () => {
  const n = 65;
  const heights = Float32Array.from({ length: n * n }, (_, i) => {
    const y = Math.floor(i / n), x = i % n - 32;
    return 1480 + y + Math.max(0, y - 25) * 8 + Math.abs(x) * 0.95;
  });
  const field = summitDrainage({ n, heights }, 512);
  assert.deepEqual(field, summitDrainage({ n, heights }, 512));
  assert.ok(field.pixels[18 * n + 33] > field.pixels[32 * n + 33] + 30);
});

test('each Monsanto block retains orthogonal planar walls and level caps through subdivision', () => {
  const catalogue = modelData(), repeat = modelData();
  for (const forms of [MONSANTO_TOR_MODELS, MONSANTO_TOR_NEAR_MODELS]) {
    for (const [form, id] of forms.entries()) {
      const { positions: p, tris } = catalogue[id];
      assert.deepEqual(p, repeat[id].positions);
      const first = forms === MONSANTO_TOR_MODELS ? 40 : 150;
      for (const [start, end] of form ? [[0, first], [first, tris]] : [[0, tris]]) {
        const area = [0, 0, 0];
        for (let i = start * 9; i < end * 9; i += 9) {
          const normal = triangleNormal(p, i, p, i + 3, p, i + 6);
          for (let k = 0; k < 3; k++) {
            if (p[i + k] === p[i + k + 3] && p[i + k] === p[i + k + 6])
              area[k] += Math.abs(normal[k]) / 2;
          }
          if (form === 1) for (let j = i; j < i + 9; j += 3)
            assert.ok(start ? p[j] > 0 : p[j] < 0);
        }
        assert.ok(area.every(a => a > 0.035), id + ' planar area ' + area);
      }
    }
  }
});
