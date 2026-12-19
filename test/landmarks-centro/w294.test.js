import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark } from '../../client/landmarks/centro/index.js';
import { W288_SURVEY } from '../../client/landmarks/centro/w288-data.js';
import { project } from '../../shared/geo.js';
import { adapter } from '../landmarks/elevations.mjs';
import { percentile } from '../shared/paired-timing.mjs';

const cameras = JSON.parse(readFileSync(new URL('./w288-cameras.json', import.meta.url)));

class DataTexture {
  constructor(data, width, height) { this.image = { data, width, height }; }
  dispose() {}
}

test('Centum Cellas binds light grey to ochre granite albedo and metre-scaled courses', t => {
  const THREE = { ...adapter, DataTexture, SRGBColorSpace: 'srgb', RepeatWrapping: 'repeat',
    LinearFilter: 'linear', LinearMipmapLinearFilter: 'trilinear' };
  const model = createLandmark('torre-de-centum-cellas', { THREE }, 0);
  try {
    let wall;
    model.traverse(child => {
      if (child.isMesh && child.material.name === 'landmarks-centro.centumAshlar') wall = child;
    });
    assert.ok(wall, 'The tower shell must use the Centum granite finish');
    const { color, map } = wall.material;
    assert.equal(color.getHex?.() ?? color.value, 0xffffff, 'The albedo must not be darkened by a second tint');
    assert.equal(map.colorSpace, THREE.SRGBColorSpace);
    assert.equal(map.minFilter, THREE.LinearMipmapLinearFilter);
    assert.equal(map.wrapS, THREE.RepeatWrapping);
    assert.equal(map.wrapT, THREE.RepeatWrapping);
    assert.equal(map.generateMipmaps, false);
    assert.deepEqual(map.mipmaps.map(level => level.width), [128, 64, 32, 16, 8, 4, 2, 1]);
    const luma = [], warmth = [];
    for (let i = 0; i < map.image.data.length; i += 4) {
      const [r, g, b, a] = map.image.data.subarray(i, i + 4);
      assert.equal(a, 255);
      luma.push(.2126 * r + .7152 * g + .0722 * b);
      warmth.push(r - b);
    }
    const [p10, p50, p90] = [.10, .50, .90].map(p => percentile(luma, p));
    const [neutral, ochre] = [.10, .90].map(p => percentile(warmth, p));
    assert.ok(p10 >= 155 && p50 >= 180 && p90 <= 232 && p90 - p10 >= 24);
    assert.ok(neutral <= 12 && ochre >= 24 && ochre <= 44);
    const [r, g, b] = map.mipmaps.at(-1).data;
    assert.ok(r >= 180 && r <= 215 && g >= 175 && b >= 155 && r - b <= 30);

    const { position, uv } = wall.geometry.attributes;
    const courseHeights = [[], []];
    for (let i = 0; i < position.count; i += 3) {
      for (const [a, b] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
        if (position.getX(a) !== position.getX(b) || position.getZ(a) !== position.getZ(b)) continue;
        const height = Math.abs(position.getY(b) - position.getY(a));
        if (height < .2) continue;
        const texelHeight = Math.abs(uv.getY(b) - uv.getY(a));
        const aboveBreak = Math.min(position.getY(a), position.getY(b)) > 7.77;
        courseHeights[+aboveBreak].push(height / texelHeight / 4);
      }
    }
    assert.ok(courseHeights.every(level => level.length > 10));
    for (const [i, expected] of [.66, .66 / 1.7].entries()) {
      assert.ok(courseHeights[i].every(height => Math.abs(height - expected) < .001));
    }
    t.diagnostic(`sRGB luma p10/p50/p90 ${[p10, p50, p90].map(x => x.toFixed(1)).join('/')}; ` +
      `red–blue spread p10/p90 ${neutral}/${ochre}; coarse RGB ${r}/${g}/${b}`);
  } finally { disposeLandmark(model); }
});

test('the Dornes eye pose shows only a subset of the five surveyed exterior planes', t => {
  const site = W288_SURVEY['torre-de-dornes'];
  const raw = site.parts[0].rings[0];
  assert.equal(raw.length, 6);
  const [a, b, c] = raw;
  const chord = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) /
    Math.hypot(c[0] - a[0], c[1] - a[1]);
  assert.ok(chord < .01, 'The stair junction lies on its wall chord');
  const pentagon = [a, ...raw.slice(2)];
  function visibleFaces(suffix) {
    const camera = cameras.find(camera => camera.name === 'torre-de-dornes-' + suffix);
    const [e, n] = project(0, camera.lon, camera.lat);
    const [x, z] = [e - site.origin[0], site.origin[1] - n];
    return pentagon.flatMap(([a, b], i) => {
      const [c, d] = pentagon[(i + 1) % pentagon.length];
      return (b - d) * (x - a) + (c - a) * (z - b) > 0 ? [i] : [];
    });
  }
  const eye = visibleFaces('eye'), aerial = visibleFaces('aerial');
  assert.equal(eye.length, 2);
  assert.ok(aerial.some(i => !eye.includes(i)));
  t.diagnostic(`Stair node ${(chord * 1000).toFixed(2)} mm off chord; eye faces ${eye}; aerial faces ${aerial}`);
});
