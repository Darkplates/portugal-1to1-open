import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { groundNoise, smoothstep } from '../../client/ground/noise.js';
import { rockRegionWeights, sampleRockSurface } from '../../client/ground/rock-surface.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { build, MODEL, STRIDE } from '../../client/landscape/build.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const zone = 0;
const tiles = 'data/tiles-v8';
const hasTiles = existsSync(`${tiles}/manifest.json`);

function readTile(e, n) {
  const [x, y] = tileOf(0, e, n);
  return decodeTile(gunzipSync(readFileSync(`${tiles}/${zone}/0/${x}/${y}.bin.gz`)));
}

function phase(e, n, h, broad) {
  return (h + 0.055 * e + 0.028 * n + broad * 1.5) / 4.7;
}

function band(phase, width) {
  const distance = Math.abs(phase + 0.5 - Math.floor(phase + 0.5) - 0.5);
  return (1 - smoothstep(0.12, 0.12 + Math.max(0.006, width), distance)) * (1 - smoothstep(0.10, 0.58, width));
}

function bandContrast(samples, member) {
  // Fit the repeating signal against the old layer phase in each local window.
  let covariance = 0, variance = 0;
  for (let first = 0; first < samples.length; first += 64) {
    const window = samples.slice(first, first + 64);
    const avgBand = window.reduce((sum, p) => sum + p.band, 0) / window.length;
    const avgShade = window.reduce((sum, p) => sum + p[member], 0) / window.length;
    for (const p of window) {
      covariance += (p.band - avgBand) * (p[member] - avgShade);
      variance += (p.band - avgBand) ** 2;
    }
  }
  return Math.abs(covariance / variance);
}

test('Monsanto downhill transect loses the contour signal of the old mineral shader', {
  skip: !hasTiles && 'v8 tiles are absent',
}, t => {
  const [east, n] = project(zone, -7.114, 40.039);
  const sampleByTile = new Map();
  const ground = e => {
    const key = tileOf(0, e, n).join('/');
    if (!sampleByTile.has(key)) {
      const tile = readTile(e, n), sample = terrainSampler(tile);
      const { mask, side } = build(tile).data;
      sampleByTile.set(key, x => {
        const u = x - tile.originX, v = n - tile.originY;
        const cell = tile.size / side;
        const kind = mask[4 * (Math.floor(v / cell) * side + Math.floor(u / cell)) + 1];
        return { h: sample(u, v), kind };
      });
    }
    return sampleByTile.get(key)(e);
  };
  const samples = [];
  let altitudeResponse = 0;
  for (let d = 146; d <= 386; d += 0.5) {
    const e = east + d;
    const { h, kind } = ground(e);
    if (kind !== COVER.ROCK) continue;
    const broad = groundNoise(e * 0.024, n * 0.024);
    const minus = ground(e - 0.5).h, plus = ground(e + 0.5).h;
    const lsSlope = 1 - 1 / Math.hypot(1, plus - minus);
    const layerWidth = Math.abs(plus - minus + 0.055) / 4.7;
    const oldBand = band(phase(e, n, h, broad), layerWidth);
    const mineral = [0.43, 0.39, 0.34].map(c => c * (0.82 + broad * 0.34));
    const inputs = { zone, e, n, h, slope: lsSlope, broad, fine: 0.5, footprint: 1, layerWidth, mineral };
    const updated = sampleRockSurface(inputs);
    // Shift only elevation by half a legacy period to separate phase response from patch colour.
    const shifted = sampleRockSurface({ ...inputs, h: h + 2.35 });
    altitudeResponse = Math.max(altitudeResponse, Math.abs(shifted.color[1] - updated.color[1]));
    samples.push({ h, band: oldBand, before: mineral[1] * (0.86 + 0.24 * oldBand), after: updated.color[1] });
  }
  assert.ok(samples.length > 300);
  assert.ok(samples[0].h - samples.at(-1).h > 20);
  const before = bandContrast(samples, 'before'), after = bandContrast(samples, 'after');
  t.diagnostic(`${samples.length} exposed-rock samples; ${(samples[0].h - samples.at(-1).h).toFixed(1)} m descent; ` +
    `contour-fit green channel ${before.toFixed(5)} → ${after.toFixed(5)}; altitude-only response ${altitudeResponse}`);
  assert.ok(before > 0.07);
  assert.ok(after < before * 0.25);
  assert.equal(altitudeResponse, 0);
});

test('granite controls are elevation independent at Monsanto, Estrela and Penedono', () => {
  for (const [lon, lat] of [[-7.114, 40.039], [-7.612, 40.322], [-7.3938, 40.9887]]) {
    const [e, n] = project(zone, lon, lat);
    assert.deepEqual(rockRegionWeights(zone, e, n), { granite: 1, sedimentary: 0 });
    assert.deepEqual(rockRegionWeights(1, e, n), { granite: 0, sedimentary: 0 });
    const inputs = { zone, e, n, slope: 0.5, broad: 0.5, fine: 0.5,
      footprint: 0.5, layerWidth: 0.04, mineral: [0.31, 0.28, 0.24] };
    assert.deepEqual(sampleRockSurface({ ...inputs, h: 612.5 }), sampleRockSurface({ ...inputs, h: 614 }));
    assert.notDeepEqual(sampleRockSurface({ ...inputs, h: 612.5 }), sampleRockSurface({ ...inputs, e: e + 7, h: 612.5 }));
  }
});

test('steep limestone keeps the existing sedimentary colour and bump in Marinha and Peniche', () => {
  for (const [lon, lat] of [[-8.411, 37.09], [-9.406, 39.364]]) {
    const [e, n] = project(zone, lon, lat);
    assert.deepEqual(rockRegionWeights(zone, e, n), { granite: 0, sedimentary: 1 });
    const inputs = { zone, e, n, slope: 0.5, broad: 0.5, fine: 0.5,
      footprint: 0.5, layerWidth: 0.04, mineral: [0.45, 0.32, 0.21] };
    for (const p of [0, 0.13, 0.28]) {
      const h = (Math.round(phase(e, n, 24, inputs.broad)) + p) * 4.7 - 0.055 * e - 0.028 * n - inputs.broad * 1.5;
      const strata = band(phase(e, n, h, inputs.broad), inputs.layerWidth);
      const sample = sampleRockSurface({ ...inputs, h });
      assert.ok(Math.abs(sample.color[1] - inputs.mineral[1] * (0.86 + 0.24 * strata)) < 1e-12);
      assert.ok(Math.abs(sample.bump - 0.13 * strata) < 1e-12);
      assert.equal(sampleRockSurface({ ...inputs, h, slope: 0.05 }).bump, 0);
    }
  }
});

test('the v8 Pinhao L0 control keeps vineyard terrace cover and geometry', {
  skip: !hasTiles && 'v8 tiles are absent',
}, t => {
  const [e, n] = project(zone, -7.546, 41.19);
  const { biome, groups, mask } = build(readTile(e, n)).data;
  assert.equal(biome, BIOME.DOURO);
  assert.deepEqual(rockRegionWeights(zone, e, n), { granite: 0, sedimentary: 0 });
  const cells = mask.filter((value, i) => i % 4 === 1 && value === COVER.TERRACE).length;
  const instances = groups.filter(group => group.model === MODEL.TERRACE)
    .reduce((sum, group) => sum + group.values.length / STRIDE, 0);
  assert.ok(cells > 0 && instances > 0);
  t.diagnostic(`${cells} terrace cells; ${instances} retaining wall and tread instances`);
});
