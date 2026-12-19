import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { meshRay } from '../../client/ground/audit-pavement.mjs';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { roadWidth } from '../../client/ground/styles.js';
import { groundPaintLayers, rasterGroundColors } from '../../client/ground/texture.js';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';
import { buildSmallRiver, smallRiverPlan } from '../../client/ocean/small-rivers.js';
import { adjustLakeTerrain, prepare } from '../../client/ocean/build.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { visibleTerrain } from './small-river-view.mjs';

const root = new URL('../../data/tiles-v10/', import.meta.url);
const options = { skip: !existsSync(new URL('manifest.json', root)) && 'needs the local v10 tile bake' };
const load = (x, y) => decodeTile(gunzipSync(readFileSync(new URL(`0/0/${x}/${y}.bin.gz`, root))));
const seda = [[58, -99], [58, -98], [58, -100], [59, -100]];

function decimate(tile, step) {
  const raw = terrainSampler(tile), n = tile.size / step + 1;
  const heights = Float32Array.from({ length: n * n }, (_, i) => raw(i % n * step, Math.floor(i / n) * step));
  return { ...tile, terrain: { n, heights } };
}

// Reconstruct each visible water triangle and probe its actual interpolated
// height. The water material discards fragments where signed bank <= 0.
function wetSamples(mesh, visit, stride = 0.5) {
  const { indices, positions: p, attrs: { aWater: { array: bank } } } = mesh;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    const ax = p[a], ay = -p[a + 2], bx = p[b], by = -p[b + 2], cx = p[c], cy = -p[c + 2];
    const dx = bx - ax, dy = by - ay, ex = cx - ax, ey = cy - ay;
    const den = dx * ey - dy * ex;
    function probe(x, y, u, v) {
      const w = 1 - u - v;
      const distance = w * bank[a] + u * bank[b] + v * bank[c];
      if (distance > 0) visit(x, y, w * p[a + 1] + u * p[b + 1] + v * p[c + 1], distance);
    }
    probe((ax + bx + cx) / 3, (ay + by + cy) / 3, 1 / 3, 1 / 3);
    for (let y = Math.floor(Math.min(ay, by, cy) / stride) * stride + 0.231; y < Math.max(ay, by, cy); y += stride) {
      for (let x = Math.floor(Math.min(ax, bx, cx) / stride) * stride + 0.118; x < Math.max(ax, bx, cx); x += stride) {
        const u = ((x - ax) * ey - (y - ay) * ex) / den;
        const v = (dx * (y - ay) - dy * (x - ax)) / den;
        if (u > 0 && v > 0 && u + v < 1) probe(x, y, u, v);
      }
    }
  }
}

function wetDistance({ indices, positions, attrs }) {
  const { array: bank } = attrs.aWater;
  const bins = new Map(), side = 8;
  const key = (x, y) => Math.floor(x / side) + Math.floor(y / side) * 128;
  for (let i = 0; i < indices.length; i += 3) {
    const wet = [];
    for (let j = 0; j < 3; j++) {
      const a = 3 * indices[i + j], b = 3 * indices[i + (j + 1) % 3];
      if (bank[a] >= 0) wet.push([positions[a], -positions[a + 2]]);
      if ((bank[a] < 0) === (bank[b] < 0)) continue;
      const t = bank[a] / (bank[a] - bank[b]);
      wet.push([positions[a] + (positions[b] - positions[a]) * t,
        -positions[a + 2] - (positions[b + 2] - positions[a + 2]) * t]);
    }
    if (wet.length < 3) continue;
    const east = wet.map(p => p[0]), north = wet.map(p => p[1]);
    for (let y = Math.floor((Math.min(...north) - 4) / side); y <= Math.floor((Math.max(...north) + 4) / side); y++) {
      for (let x = Math.floor((Math.min(...east) - 4) / side); x <= Math.floor((Math.max(...east) + 4) / side); x++) {
        const index = x + y * 128;
        if (!bins.has(index)) bins.set(index, []);
        bins.get(index).push(wet);
      }
    }
  }
  return (x, y) => {
    let nearest = Infinity;
    for (const wet of bins.get(key(x, y)) ?? []) {
      let inside = true;
      for (let i = 0, j = wet.length - 1; i < wet.length; j = i++) {
        const [ax, ay] = wet[j], [bx, by] = wet[i], dx = bx - ax, dy = by - ay;
        const squared = dx * dx + dy * dy;
        if (!squared) continue;
        if (dx * (y - ay) - dy * (x - ax) < 0) inside = false;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / squared));
        nearest = Math.min(nearest, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2);
      }
      if (inside) return 0;
    }
    return Math.sqrt(nearest);
  };
}

function paddedRiver(plan) {
  const areas = [...plan.areas].map(({ rings }) => ({ ...ringBounds(rings), rings }));
  const segments = [];
  function add(points, start, padding) {
    for (let i = start, j = (i + points.length - 2) % points.length; i < points.length; j = i, i += 2) {
      const x = points[j], y = points[j + 1], dx = points[i] - x, dy = points[i + 1] - y;
      const length = dx * dx + dy * dy;
      if (length) segments.push({ x, y, dx, dy, length, padding });
    }
  }
  for (const { rings } of areas) for (const ring of rings) add(ring, 0, 3);
  for (const road of plan.roads) add(road.pts, 2, 3 + roadWidth(road, 'water') / 2);
  return (east, north) => areas.some(area => contains(area, east, north)) ||
    segments.some(({ x, y, dx, dy, length, padding }) => {
      const a = east - x, b = north - y;
      const t = Math.max(0, Math.min(1, (a * dx + b * dy) / length));
      return (a - t * dx) ** 2 + (b - t * dy) ** 2 <= padding ** 2;
    });
}

for (const [site, keys] of [
  ['Ribeira de Seda', seda],
  ['Ribeira Grande', [[78, -131], [79, -131], [80, -130]]],
  ['Ribeira de Odivelas', [[-5, -325], [-4, -325]]],
]) {
  test(`${site} terrain leaves a clear bed under the rendered small river`, options, () => {
    for (const [x, y] of keys) {
      const tile = load(x, y), plan = smallRiverPlan(tile);
      assert.ok(plan);
      const [water] = buildSmallRiver(tile, plan);
      const terrain = buildTerrain(tile);
      const ground = meshRay(terrain.meshes.slice(0, 1), tile.size);
      const raw = terrainSampler(tile);
      let minimum = Infinity, at, wet = 0, emergent = 0, shallow = 0, gaps = 0, reach = 0;
      wetSamples(water, (x, y, h) => {
        const bed = ground(x, y);
        if (!Number.isFinite(bed)) gaps++;
        const depth = h - bed;
        if (depth < minimum) { minimum = depth; at = [x, y]; }
        if (depth < 0) emergent++;
        if (depth < 0.30 - 0.0001) shallow++;
        wet++;
      });
      const distance = wetDistance(water);
      for (let y = 0.751; y < tile.size; y += 1) for (let x = 0.283; x < tile.size; x += 1) {
        if (raw(x, y) - ground(x, y) > 0.001) reach = Math.max(reach, distance(x, y));
      }
      assert.ok(wet > 1000 && Number.isFinite(minimum));
      console.log(`${site} ${x}/${y}: ${wet} wet, ${emergent} emergent, ${shallow} below 0.30m clearance; minimum ${minimum.toFixed(5)}m at ${at}; bank reach ${reach.toFixed(5)}m`);
      assert.equal(emergent, 0);
      assert.equal(shallow, 0);
      assert.equal(gaps, 0, 'the refined bed covers every wet probe');
      assert.ok(reach <= 3);
      assert.equal(terrain.heightAt(at[0], at[1]), raw(at[0], at[1]), 'collision keeps the uncarved ground');
    }
  });
}

test('Seda lowering matches the exact bank footprint at 4 m, 8 m and 16 m terrain spacing', options, () => {
  for (const [x, y] of seda) {
    const tile = load(x, y), plan = smallRiverPlan(tile);
    const [water] = buildSmallRiver(tile, plan);
    const distance = wetDistance(water), inside = paddedRiver(plan);
    // Interleave fine and coarse grids for every origin. The underlying
    // decoded source remains constant across the three builds.
    for (const step of [16, 4, 8]) {
      const renderTile = decimate(tile, step), { n } = renderTile.terrain;
      const baseline = buildTerrain({ ...renderTile,
        areas: tile.areas.filter(area => !plan.areas.has(area)),
        roads: tile.roads.filter(road => !plan.roads.has(road)) }).meshes[0];
      const [bed] = buildTerrain(renderTile).meshes;
      const dry = meshRay([baseline], tile.size + 1);
      const exact = new Uint8Array(n * n), raster = new Uint8Array(n * n);
      const label = `${x}/${y} at ${step} m`;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const east = i * step, north = j * step, id = j * n + i;
        const { bank, height } = plan.bankAt(east, north);
        const raw = baseline.positions[3 * id + 1];
        // The slow Round 1 exact profile at its native vertices.
        const t = Math.max(0, Math.min(1, 1 + bank / 2));
        exact[id] = Math.max(0, raw - height + 0.36) * t * t * (3 - 2 * t) > 0.001;
        raster[id] = raw - bed.positions[3 * id + 1] > 0.001;
      }
      for (const [actual, reference] of [[raster, exact], [exact, raster]]) {
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const id = j * n + i;
          if (!actual[id] || reference[id]) continue;
          let found = false;
          for (let v = Math.max(0, j - 1); v <= Math.min(n - 1, j + 1); v++) {
            for (let u = Math.max(0, i - 1); u <= Math.min(n - 1, i + 1); u++) found ||= Boolean(reference[v * n + u]);
          }
          assert.ok(found, `${label}: lowering disagrees beyond one terrain cell at ${i * step},${j * step}`);
        }
      }
      // Check every indexed, upward face vertex, including the refined
      // bank points and vertices exactly on the east/north tile boundary.
      const { positions: p, indices } = bed;
      const seen = new Uint8Array(p.length / 3);
      for (let k = 0; k < indices.length; k += 3) {
        const a = 3 * indices[k], b = 3 * indices[k + 1], c = 3 * indices[k + 2];
        if ((p[b] - p[a]) * (p[a + 2] - p[c + 2]) <= (p[c] - p[a]) * (p[a + 2] - p[b + 2])) continue;
        for (let q = k; q < k + 3; q++) {
          const id = indices[q];
          if (seen[id]) continue;
          seen[id] = 1;
          const east = p[3 * id], north = -p[3 * id + 2];
          assert.ok(Number.isFinite(dry(east, north)), `${label}: missing reference surface at ${east},${north}`);
          if (Math.abs(dry(east, north) - p[3 * id + 1]) <= 0.001) continue;
          assert.ok(inside(east, north) && distance(east, north) <= 3,
            `${label}: vertex ${east},${north} moved outside the padded water polygon`);
        }
      }
      const ground = meshRay([bed], tile.size + 1);
      wetSamples(water, (east, north, h) => {
        assert.ok(h - ground(east, north) >= 0.30,
          `${label}: shallow terrain at ${east},${north}`);
      });
    }
  }
});

test('vf-air-close dry ground occludes the next tile’s skirt after worker transfer', options, async () => {
  const modules = { ground: { buildTerrain }, adjustLakeTerrain };
  const entries = [];
  for (const y of [-98, -99]) {
    const tile = load(58, y);
    await prepare(tile);
    const key = `0/0/58/${y}`;
    const payload = await buildTilePayload({ key, zone: 0, level: 0, x: 58, y, time: 15,
      quality: 'high', baseOnly: true }, tile, modules);
    entries.push(structuredClone(payload, { transfer: transferables(payload) }));
  }
  const foreground = entries[0].key;
  for (const [px, py, height] of [[100, 600, 139.76], [900, 465, 137.26], [1100, 408, 140.38],
    [1260, 328, 143.36], [1150, 575, 139.14]]) {
    const hit = visibleTerrain(entries, [px, py]);
    assert.equal(hit?.key, foreground, `missing foreground terrain at ${px},${py}`);
    assert.equal(hit.skirt, false);
    assert.ok(Math.abs(hit.height - height) < 0.05, `wrong terrain height at ${px},${py}`);
  }
  for (const pixel of [[100, 600], [900, 465], [1100, 408], [1260, 328]]) {
    const hit = visibleTerrain(entries, pixel, foreground);
    assert.equal(hit?.key, entries[1].key);
    assert.equal(hit.skirt, true, `removing the foreground exposes the skirt at ${pixel}`);
  }
});

test('one decoded Seda source produces independent water buffers at two terrain resolutions', options, () => {
  const tile = load(58, -99), plan = smallRiverPlan(tile);
  const [expected] = buildSmallRiver(tile, plan);
  const native = buildTerrain(tile).meshes;
  adjustLakeTerrain(tile, native);
  const water = native.find(mesh => mesh.key === expected.key);
  assert.deepEqual(water, expected);
  const transferred = [water.positions, water.normals, water.indices, water.uvs, water.attrs.aWater.array];
  structuredClone(water, { transfer: transferred.map(array => array.buffer) });
  assert.ok(transferred.every(array => array.byteLength === 0));

  const coarse = buildTerrain(decimate(tile, 8)).meshes;
  const bed = coarse[0].positions;
  adjustLakeTerrain(tile, coarse);
  assert.equal(coarse[0].positions, bed, 'no second terrain scan is needed');
  assert.deepEqual(coarse.find(mesh => mesh.key === expected.key), expected);
  const ground = meshRay(coarse.slice(0, 1), tile.size);
  let minimum = Infinity, gaps = 0;
  wetSamples(expected, (x, y, h) => {
    const bed = ground(x, y);
    if (!Number.isFinite(bed)) gaps++;
    minimum = Math.min(minimum, h - bed);
  });
  assert.equal(gaps, 0);
  assert.ok(minimum >= 0.30, `coarse-bed clearance ${minimum}`);
});

test('Seda bitmap layers paint mud for the admitted polygon and stream', options, () => {
  for (const y of [-98, -99]) {
    const tile = load(58, y), plan = smallRiverPlan(tile);
    const paint = groundPaintLayers(tile);
    for (const { rings } of plan.areas) {
      const layer = paint.find(command => command.rings?.[0] === rings[0]);
      assert.equal(layer?.color, '#746852');
    }
    assert.ok(paint.some(layer => layer.quads && layer.color === '#746852'));
    assert.ok(!paint.some(layer => layer.color === '#386e73' || layer.color === '#3d787d'));
    const pixels = rasterGroundColors(tile, 512);
    for (let i = 0; i < pixels.length; i += 4) {
      assert.ok(pixels[i + 2] <= Math.max(pixels[i], pixels[i + 1]), 'no cool water pigment in the base texels');
    }
  }
});

for (const [site, x, y, baseline, unchanged] of [
  // The R12 marine mask removed 290 sand faces at Belém. The pre-R12
  // meshes outside that platform batch and both paint inputs still match.
  ['Tagus at Belém', -185, -211, '9a0feb8c34029b0671d0878e0b0213dbb0e15a58eec725cbc6bc22d6121af147',
    'ae15effd3153acc50fac3785fd970a816d8db7b267713de9ea6079788efb1bde'],
  ['Douro at the Ribeira', -79, 319, '25b05bd5e0aba2682d1fda8e4c76c7fe85af30daf638d50adb9d3590f0b22eed'],
  ['Alqueva', 116, -308, '93bf4deecfef7a8bc7e0cf979afc839497466b92da2563fb99d3dd9d42e237d8'],
]) {
  test(`${site} retains its terrain and paint outside the small river treatment`, options, async () => {
    const tile = load(x, y);
    await prepare(tile);
    assert.equal(smallRiverPlan(tile), undefined);
    const { meshes } = buildTerrain(tile, { level: 0, quality: 'high', waterfrontCollision: true });
    const pixels = rasterGroundColors(tile, 128), paint = JSON.stringify(groundPaintLayers(tile));
    function fingerprint(input) {
      const hash = createHash('sha256');
      for (const mesh of input) {
        hash.update(mesh.key);
        for (const array of [mesh.positions, mesh.normals, mesh.indices]) hash.update(Buffer.from(array.buffer));
      }
      return hash.update(pixels).update(paint).digest('hex');
    }
    assert.equal(fingerprint(meshes), baseline);
    if (unchanged) assert.equal(fingerprint(meshes.filter(mesh => mesh.key !== 'gnd.platform')), unchanged);
  });
}
