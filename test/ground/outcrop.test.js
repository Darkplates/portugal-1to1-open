import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { createTerrainMaterial } from '../../client/ground/materials.js';
import { patchOutcropTerrain, sampleOutcrop, sampleOutcropCoverage, sampleOutcropJoints } from '../../client/ground/outcrop.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { coastalFeatures, coastalShards } from '../../client/landscape/coastal-survey.js';
import { landscapeTerrainUniforms, patchLandscapeTerrain } from '../../client/landscape/materials.js';
import { build as buildOcean, lowerSeaFloor } from '../../client/ocean/build.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { diffuseSkyLight, solarLightAt } from '../../client/sky/atmosphere.js';

const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const deviation = values => {
  const mean = average(values);
  return Math.sqrt(average(values.map(value => (value - mean) ** 2)));
};

function readTile(lon, lat) {
  const [e, n] = project(0, lon, lat);
  const [x, y] = tileOf(0, e, n);
  return readAddress(0, x, y);
}

function readAddress(level, x, y) {
  const url = new URL(`../../data/tiles-v10/0/${level}/${x}/${y}.bin.gz`, import.meta.url);
  return existsSync(url) ? decodeTile(gunzipSync(readFileSync(url))) : undefined;
}

test('rock and scree retain macro contrast, weathering and slope-dependent fractures', t => {
  const [e, n] = project(0, -8.13, 41.80);
  const samples = [];
  for (let y = -128; y < 128; y += 0.7) for (let x = -128; x < 128; x += 2.9) {
    samples.push({ e: e + x, n: n + y, h: 800, coverage: 1 });
  }
  const gentle = samples.map(point => sampleOutcrop({ ...point, slope: 0.02 }));
  const steep = samples.map(point => sampleOutcrop({ ...point, slope: 0.58 }));
  const distant = samples.map(point => sampleOutcrop({ ...point, slope: 0.58, footprint: 22 }));
  const gentleY = gentle.map(result => luma(result.color)), steepY = steep.map(result => luma(result.color));
  assert.ok(deviation(steepY) > 0.022, deviation(steepY));
  assert.ok(deviation(distant.map(result => luma(result.color))) > 0.009);
  assert.ok(average(steepY) < average(gentleY) * 0.91);
  assert.ok(steep.some(result => result.lichen > 0.38));
  assert.ok(steep.some(result => result.cracks > 0.50 && result.bump < -0.035));
  assert.ok(steep.every(result => result.color.every(channel => channel > 0 && channel < 1)));
  assert.ok(distant.every(result => result.cracks === 0));
  t.diagnostic(`Mean linear luma gentle/steep: ${average(gentleY).toFixed(4)}/${average(steepY).toFixed(4)}; steep sigma near/far: ${deviation(steepY).toFixed(4)}/${deviation(distant.map(result => luma(result.color))).toFixed(4)}`);
});

test('mapped rock meets vegetation through continuous RGB over a native 4 m raster', t => {
  const [e, n] = project(0, -7.377, 39.394);
  const classify = (i, j) => i >= 64 ? 1 : j > 64 ? 2 : 0;
  const sample = (x, y) => {
    const cover = sampleOutcropCoverage(128, 512, x, y, classify);
    return { coverage: cover.rock, rgb: sampleOutcrop({
      e: e + x, n: n + y, h: 760, slope: 0.22, footprint: 1, coverage: cover.rock, forest: cover.forest,
    }).color };
  };
  let step = 0, near = 0;
  for (let y = 16; y < 496; y += 2) {
    for (let x = 251; x < 261; x += 0.5) {
      const a = sample(x, y), b = sample(x + 0.5, y);
      step = Math.max(step, ...a.rgb.map((v, i) => Math.abs(v - b.rgb[i])));
    }
    const a = sample(255.5, y), b = sample(256.5, y);
    near = Math.max(near, ...a.rgb.map((v, i) => Math.abs(v - b.rgb[i])));
  }
  assert.ok(sample(251, 315).coverage < 0.06);
  assert.ok(sample(261, 315).coverage > 0.94);
  assert.ok(step < 0.11, step);
  assert.ok(near < 0.11, near);
  t.diagnostic(`Largest linear RGB channel step in boundary band: ${step.toFixed(4)} across 0.5 m, ${near.toFixed(4)} across 1 m centred on the edge`);
});

test('v10 mapped outcrops have material contrast and Torre heath receives no outcrop overlay', t => {
  const sites = [
    { name: 'Gerês mapped rock', tile: readTile(-8.124, 41.802), alpineProtected: false },
    { name: 'Marvão mapped rock', tile: readTile(-7.377, 39.394), alpineProtected: false },
    { name: 'Torre open plateau', tile: readTile(-7.6114, 40.3217), alpineProtected: true },
  ];
  if (sites.some(site => !site.tile)) return t.skip('v10 upland tiles are unavailable');
  for (const { name, tile, alpineProtected } of sites) {
    const { n, cls } = tile.landcover;
    const shade = terrainSampler(tile);
    const lumas = [];
    let unchanged = 0, openCount = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const lc = cls[j * n + i];
      if (alpineProtected ? lc !== LC.SCRUB && lc !== LC.GRASS && lc !== LC.DEFAULT : lc !== LC.ROCK) continue;
      const x = (i + 0.5) * tile.size / n, y = (j + 0.5) * tile.size / n;
      const { rock, forest } = sampleOutcropCoverage(n, tile.size, x, y,
        (i, j) => cls[j * n + i] === LC.ROCK ? 1 : cls[j * n + i] === LC.FOREST_MIXED ? 2 : 0);
      const h = shade(x, y);
      const grade = Math.hypot(shade(x + 2, y) - shade(x - 2, y), shade(x, y + 2) - shade(x, y - 2)) / 4;
      const slope = 1 - 1 / Math.hypot(1, grade);
      const sample = sampleOutcrop({ e: tile.originX + x, n: tile.originY + y, h, slope,
        alpineProtected, coverage: rock, forest, footprint: 2 });
      if (alpineProtected) {
        openCount++;
        unchanged += Number(sample.weight === 0);
      } else lumas.push(luma(sample.color));
    }
    if (alpineProtected) {
      assert.ok(openCount > 15_000, openCount);
      assert.equal(unchanged, openCount);
      t.diagnostic(`${name}: ${unchanged} open-cover probes retain the original granite and scrub finish`);
      continue;
    }
    assert.ok(lumas.length > 100, lumas.length);
    assert.ok(deviation(lumas) > 0.012, deviation(lumas));
    t.diagnostic(`${name}: ${lumas.length} probes, linear luma sigma ${deviation(lumas).toFixed(4)}`);
  }
});

function angleHistogram(field, side) {
  const bins = new Float64Array(12);
  for (let j = 1; j < side - 1; j++) for (let i = 1; i < side - 1; i++) {
    const k = j * side + i;
    // Sobel integrates both sides of the sub-metre crack before taking its angle.
    const dx = (field[k - side + 1] - field[k - side - 1]) + 2 * (field[k + 1] - field[k - 1]) +
      field[k + side + 1] - field[k + side - 1];
    const dy = (field[k + side - 1] - field[k - side - 1]) + 2 * (field[k + side] - field[k - side]) +
      field[k + side + 1] - field[k - side + 1];
    const angle = Math.atan2(dy, dx);
    const bin = (Math.round(angle / Math.PI * bins.length) + bins.length) % bins.length;
    bins[bin] += Math.hypot(dx, dy);
  }
  const total = bins.reduce((sum, value) => sum + value, 0);
  return Math.max(...bins) / total;
}

function strongestRepeat(field, side) {
  const mean = average(field);
  let peak = 0;
  for (const [u, v] of [[1, 0], [0, 1], [1, 1], [-1, 1], [2, 1], [-1, 2]]) {
    for (let lag = Math.ceil(12 / Math.hypot(u, v)); lag <= 54 / Math.hypot(u, v); lag++) {
      let sum = 0, sumA2 = 0, sumB2 = 0;
      const x = lag * u, y = lag * v;
      for (let j = 0; j < side - y; j += 2) {
        for (let i = Math.max(0, -x); i < Math.min(side - x, side); i += 2) {
          const a = field[j * side + i] - mean, b = field[(j + y) * side + i + x] - mean;
          sum += a * b;
          sumA2 += a * a;
          sumB2 += b * b;
        }
      }
      peak = Math.max(peak, sum / Math.sqrt(sumA2 * sumB2));
    }
  }
  return peak;
}

test('fractures pass the 512 m orientation and repeat guards that reject a periodic grid', t => {
  const side = 512;
  const [e, n] = project(0, -7.6114, 40.3217);
  const joints = Float32Array.from({ length: side * side }, (_, k) =>
    sampleOutcropJoints(e + k % side, n + Math.floor(k / side), 1_980, 0.35));
  const grid = Float32Array.from({ length: joints.length }, (_, k) =>
    Number((k % side) % 24 < 2 || Math.floor(k / side) % 24 < 2));
  const orientation = angleHistogram(joints, side), repeat = strongestRepeat(joints, side);
  const controlOrientation = angleHistogram(grid, side), controlRepeat = strongestRepeat(grid, side);
  assert.ok(controlOrientation > 0.22 || controlRepeat > 0.19, [controlOrientation, controlRepeat]);
  assert.ok(orientation < 0.22, orientation);
  assert.ok(repeat < 0.19, repeat);
  t.diagnostic(`Strongest orientation bin ${orientation.toFixed(3)}, peak correlation at lags 12–54 m ${repeat.toFixed(3)}; grid control ${controlOrientation.toFixed(3)}, ${controlRepeat.toFixed(3)}`);
});

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const srgb = value => 255 * (value < 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);

// The ACES fitted display transform uses the same input/output matrices and
// rational RRT/ODT fit as three.js. The fixture fixes exposure at EV 0.
function displayACES(color) {
  const fitted = [[0.59719, 0.35458, 0.04823], [0.07600, 0.90834, 0.01566], [0.02840, 0.13383, 0.83777]]
    .map(row => {
      const x = dot(row, color) / 0.6;
      return (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
    });
  return [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]]
    .map(row => srgb(Math.max(0, Math.min(1, dot(row, fitted)))));
}

test('midday sun puts mapped rock in warm mid-grey under ACES and below daylight bloom', t => {
  for (const [name, lon, lat, h] of [['Gerês', -8.13, 41.80, 800], ['Marvão', -7.377, 39.394, 760]]) {
    const [e, n] = project(0, lon, lat);
    const sun = solarLightAt(h, 70, 70, 0.6, 0.15);
    const sky = diffuseSkyLight(70, 0.15, 0, 0, true);
    const light = sun.color.map((v, i) => (v * sun.intensity * Math.sin(70 * Math.PI / 180) +
      sky.ambient[i] * sky.hemisphereIntensity) / Math.PI);
    const rendered = [], preBloom = [], near = [], far = [];
    for (let y = 0; y < 512; y += 7) for (let x = 0; x < 512; x += 7) {
      const point = { e: e + x, n: n + y, h, slope: 0.16 };
      const local = sampleOutcrop({ ...point, footprint: 0.45 }).color;
      const distant = sampleOutcrop({ ...point, footprint: 72 }).color;
      const lit = local.map((channel, i) => channel * light[i]);
      rendered.push(displayACES(lit));
      preBloom.push(Math.max(...lit));
      near.push(luma(local));
      far.push(luma(distant));
    }
    const mean = [0, 1, 2].map(channel => average(rendered.map(color => color[channel])));
    const peak = Math.max(...preBloom), shift = Math.abs(average(near) - average(far));
    assert.ok(luma(mean) >= 120 && luma(mean) <= 160, mean);
    assert.ok(mean[0] > mean[1] && mean[1] > mean[2] && mean[0] - mean[2] < 30, mean);
    assert.ok(peak < 0.65, peak);
    assert.ok(shift < 0.025, shift);
    t.diagnostic(`${name}: mean display RGB ${mean.map(value => value.toFixed(1))}; maximum HDR channel ${peak.toFixed(3)}; near/far linear pigment shift ${shift.toFixed(4)}`);
  }
});

test('the v10 Marvão horizon patch is mapped L1/L2 rock and coarse ground does not spread its paint', t => {
  for (const [level, x, y, e, n] of [[1, 29, -13, 1697, 548], [2, 6, -3, 7661, 3373]]) {
    const tile = readAddress(level, x, y);
    if (!tile) return t.skip('v10 Marvão horizon tiles are unavailable');
    const { n: side, cls } = tile.landcover;
    const i = Math.floor(e * side / tile.size), j = Math.floor(n * side / tile.size);
    assert.equal(cls[j * side + i], LC.ROCK);
    const boundary = 0.5 * tile.size;
    const coverAt = offset => sampleOutcropCoverage(side, tile.size, boundary + offset, n,
      i => Number(i >= side / 2), 8).rock;
    assert.equal(coverAt(-9.01), 0);
    assert.ok(Math.abs(coverAt(0) - 0.5) < 1e-12);
    assert.ok(Math.abs(coverAt(9.01) - 1) < 1e-12);
    t.diagnostic(`0/${level}/${x}/${y}: native rock, ${tile.size / side} m cells, ${Math.min(18, tile.size / side)} m feather`);
  }
});

test('terrain outcrop injection composes with the production cover, snow and normal patches', () => {
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: `void main() {
    #include <color_fragment>
    #include <roughnessmap_fragment>
    #include <normal_fragment_maps>
  }` };
  patchLandscapeTerrain(shader, landscapeTerrainUniforms());
  const uniforms = Object.keys(shader.uniforms);
  const countSamplers = source => (source.match(/uniform sampler2D/g) ?? []).length;
  const samplers = countSamplers(shader.fragmentShader);
  patchOutcropTerrain(shader);
  const source = shader.fragmentShader;
  const integrated = standardShader();
  createTerrainMaterial({ THREE: auditThree }, { width: 512, height: 512 }).onBeforeCompile(integrated);
  assert.match(integrated.fragmentShader, /groundShadeOutcrops\(diffuseColor\.rgb, lsBump, lsDetailCover\.x, lsGraniteWeight\);/);
  assert.ok(source.indexOf('vec4 lsCoverTexel(') < source.indexOf('vec2 groundOutcropCoverage('));
  assert.ok(source.lastIndexOf('lsShadeGranite(diffuseColor') < source.lastIndexOf('groundShadeOutcrops(diffuseColor'));
  assert.ok(source.lastIndexOf('groundShadeOutcrops(diffuseColor') < source.lastIndexOf('lsGradient'));
  assert.equal(countSamplers(source), samplers);
  assert.deepEqual(Object.keys(shader.uniforms), uniforms);
});

test('Berlenga v10 void traces to the padded survey beach and disappears when its false influence is removed', t => {
  const tile = readTile(-9.50703, 39.41499);
  if (!tile) return t.skip('v10 Berlenga tile is unavailable');
  const shards = coastalShards(tile);
  if (!shards?.length) return t.skip('Berlenga regional cliff survey is unavailable');
  const [base] = buildTerrain(tile).meshes;
  const { data } = buildOcean(tile, { quality: 'high' });
  const live = { ...base, positions: lowerSeaFloor(base.positions, data, tile.size) };
  const x = 464, y = 428, slot = 3 * (107 * 129 + 116) + 1;
  assert.equal(live.positions[slot], base.positions[slot]);
  const e = tile.originX + x, n = tile.originY + y;
  const covers = beach => coastalFeatures(tile, [{ sand: [beach], formations: [] }]).beachAt;
  const candidates = shards.flatMap(shard => shard.sand).filter(beach => covers(beach)(e, n, 4 * Math.SQRT2 + 0.08));
  assert.equal(candidates.length, 1);
  assert.equal(covers(candidates[0])(e, n, 0), false);
  const beach = tile.areas.find(area => area.cls === AREA.BEACH && area.id === 410266749);
  assert.equal(beach.name, 'Praia do Carreiro do Mosteiro');
  assert.ok(Math.abs(candidates[0].bounds[2] - (tile.originX + Math.max(...beach.rings[0].filter((_, i) => i % 2 === 0)))) < 0.10);
  const current = buildCliffPatch(live, tile, 'high', undefined, shards);
  const filtered = shards.map(shard => ({ ...shard, sand: shard.sand.filter(beach => !candidates.includes(beach)) }));
  const repaired = buildCliffPatch(live, tile, 'high', undefined, filtered);
  assert.ok(Math.abs(repaired.ground.positions[slot] - live.positions[slot]) < 0.10);
  assert.ok(repaired.faces.length > 0, 'unrelated coastal cliffs remain');
  t.diagnostic(`Ground ${live.positions[slot].toFixed(2)} m, streamed cliff patch ${current.ground.positions[slot].toFixed(2)} m, with the suspect beach excluded ${repaired.ground.positions[slot].toFixed(2)} m`);
});
