import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, TILE_SIZE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile, decodeTile } from '../../shared/tilecodec.js';
import { createWeather } from '../../client/sky/weather.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { build, DRY, FIELD, SEA, SHELTERED, TIDAL, MAX_SHORE, filterLegacyWater, lowerSeaFloor } from '../../client/ocean/build.js';
import { makeGrid, QUALITY } from '../../client/ocean/grid.js';
import { MARINE_FLOOR_Z } from '../../client/ocean/marine-floor.js';
import { foamPattern } from '../../client/ocean/pattern.js';
import plugin, { createOcean } from '../../client/ocean/plugin.js';
import { estuaryWeight, ellipseWeight, NAZARE, seaWeights } from '../../client/ocean/regions.js';
import { WATER_PROFILE } from '../../client/ocean/water-optics.js';
import { surfExposure } from '../../client/ocean/surf-exposure.js';
import { fozHorizonPoint, fozSeaTerms } from '../../client/ocean/tools/foz-probe.mjs';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { localSwell, seaWeather, shorePhase, shoreWave, SPECTRUM, swellSnapshot, syntheticDepth, verticalWave,
  visualTide, waveTable } from '../../client/ocean/waves.js';

class Texture {
  constructor(data) { this.data = data; this.layers = new Set(); }
  addLayerUpdate(i) { this.layers.add(i); }
  dispose() { this.disposed = true; }
}
class Vector2 {
  constructor(x, y) { this.set(x, y); }
  set(x, y) { this.x = x; this.y = y; return this; }
}
const atlasTypes = { DataTexture: Texture, DataArrayTexture: Texture, Vector2, LinearFilter: 1006 };

function fixture(n, classAt, tileOverrides = {}) {
  const { zone = 0, level = 0, x = -2, y = -1 } = tileOverrides;
  const size = TILE_SIZE[level];
  const cls = Uint8Array.from({ length: n * n }, (_, i) => classAt(i % n, Math.floor(i / n)));
  return { zone, level, x, y, originX: x * size, originY: y * size, size,
    landcover: { n, cls }, terrain: { n: 2, heights: new Float32Array(4) }, areas: [], ...tileOverrides };
}
const distance = (cells, i) => (cells[i * 4 + 1] / 255) ** 2 * MAX_SHORE;
const path = 'data/tiles-lisbon-flat/0/0/-178/-210.bin.gz';

test('open sea and dry tiles are compact, malformed input is safe', () => {
  assert.deepEqual(build(emptyTile(0, 0, -4, 2)), { data: { kind: SEA } });
  assert.deepEqual(build(fixture(8, () => LC.WATER)), { data: { kind: DRY } });
  assert.deepEqual(build(fixture(8, () => LC.GRASS)), { data: { kind: DRY } });
  assert.deepEqual(build(null), {});
  assert.deepEqual(build({ landcover: { n: 99, cls: new Uint8Array(8) } }), {});
  assert.equal(plugin.id, 'ocean');
  assert.equal(plugin.order, 20);
});

test('packed shore distances agree with exhaustive Euclidean search', () => {
  const n = 21;
  const tile = fixture(n, (x, y) => ((x * 53 + y * 137 + x * y * 11) % 17 < 12 ? LC.SEA : LC.GRASS));
  const { cells, kind } = build(tile).data;
  assert.equal(kind, FIELD);
  const step = tile.size / n;
  for (let i = 0; i < n ** 2; i++) {
    const wet = tile.landcover.cls[i] === LC.SEA;
    assert.equal(cells[i * 4], wet ? 255 : 0);
    let best = Infinity;
    for (let j = 0; j < n ** 2; j++) {
      if (wet === (tile.landcover.cls[j] === LC.SEA)) continue;
      best = Math.min(best, Math.hypot(i % n - j % n, Math.floor(i / n) - Math.floor(j / n)));
    }
    const expected = (best - 0.5) * step;
    assert.ok(Math.abs(distance(cells, i) - expected) < 0.65);
  }
});

test('beach polygons respect holes and the slope distinguishes cliffs', () => {
  const shell = new Float32Array([0, 0, 256, 0, 256, 512, 0, 512]);
  const hole = new Float32Array([192, 192, 192, 320, 256, 320, 256, 192]);
  const mixed = (x, y) => x >= 4 ? LC.SEA : y === 6 ? LC.SAND : LC.ROCK;
  const tile = fixture(8, mixed, {
    areas: [{ cls: AREA.BEACH, rings: [shell, hole] }],
    terrain: { n: 3, heights: new Float32Array([250, 0, 0, 250, NaN, 0, 250, 0, 0]) },
  });
  const { cells } = build(tile).data;
  assert.equal(cells[(1 * 8 + 4) * 4 + 3], 255);
  assert.equal(cells[(3 * 8 + 4) * 4 + 3], 0);
  assert.equal(cells[(6 * 8 + 4) * 4 + 3], 255);
  assert.ok(cells[(3 * 8 + 4) * 4 + 2] > 45);
  assert.ok(syntheticDepth(26, 0.6, 0) > syntheticDepth(26, 0.1, 1) * 2);
  assert.equal(syntheticDepth(0, 0, 1), 0.04);
});

test('Tagus and Douro classify tidal water, keeping pools and high lakes', () => {
  const tagus = [-171, -209], douro = [-86, 319];
  for (const [x, y] of [tagus, douro]) {
    const pool = new Float32Array([64, 64, 128, 64, 128, 128, 64, 128]);
    const tile = fixture(8, () => LC.WATER, { x, y, areas: [{ cls: AREA.SWIMMING_POOL, rings: [pool] }] });
    const { data } = build(tile);
    assert.equal(data.kind, FIELD);
    assert.equal(data.cells[(1 * 8 + 1) * 4], 0);
    assert.ok(data.cells.filter((v, i) => v === TIDAL && i % 4 === 0).length > 20);
    tile.terrain.heights.fill(19);
    assert.equal(build(tile).data.marine, false);
  }
  assert.ok(estuaryWeight(0, -87603, -108123) > 0.7);
  assert.equal(estuaryWeight(2, -87603, -108123), 0);
  assert.equal(ellipseWeight(NAZARE, NAZARE[0], NAZARE[1]), 1);
});

test('a marina outside an estuary keeps only its wet cells and the atlas reports shelter', () => {
  const shell = new Float32Array([0, 0, 512, 0, 512, 512, 0, 512]);
  const hole = new Float32Array([64, 64, 64, 128, 128, 128, 128, 64]);
  const tile = fixture(8, x => x === 7 ? LC.ROCK : LC.WATER, { zone: 2,
    areas: [{ cls: AREA.MARINA, rings: [shell, hole] }] });
  const { data } = build(tile);
  assert.equal(data.kind, FIELD);
  assert.equal(data.cells[0], SHELTERED);
  assert.equal(data.cells[(8 + 1) * 4], 0);
  assert.equal(data.cells[7 * 4], 0);
  const atlas = createCoastAtlas(atlasTypes);
  atlas.set('marina', { ...tile, plugins: { ocean: data } });
  atlas.update(2, tile.originX, tile.originY);
  const basin = atlas.sample(tile.originX + 30, tile.originY + 30);
  assert.equal(basin.wet, true);
  assert.equal(basin.shelter, 1);
  assert.equal(basin.tidal, 0);
  assert.equal(atlas.sample(tile.originX + 90, tile.originY + 90).wet, false);
  atlas.dispose();
});

test('breaking foam needs exposed fetch on wet and dry sides of the shoreline', () => {
  const water = new Float32Array([256, 0, 512, 0, 512, 512, 256, 512]);
  const cases = [
    { name: 'open coast', cls: x => x >= 64 ? LC.SEA : LC.SAND, wet: true, exposure: 1 },
    { name: 'river bank', cls: x => x >= 64 && x < 80 ? LC.SEA : LC.SAND, wet: true, exposure: 0 },
    { name: 'estuary', cls: x => x >= 64 ? LC.SEA : LC.SAND, id: -21295642, wet: true, exposure: 0 },
    { name: 'lagoon', cls: x => x >= 64 ? LC.SEA : LC.SAND, id: -17744685, wet: true, exposure: 0 },
    { name: 'reservoir', cls: x => x >= 64 ? LC.WATER : LC.SAND, id: -8988700, wet: false, exposure: 0 },
  ];
  const atlas = createCoastAtlas(atlasTypes);
  for (const { name, cls, id, wet, exposure } of cases) {
    const tile = fixture(128, cls, { areas: id ? [{ id, cls: AREA.WATER, rings: [water] }] : [] });
    const e = tile.originX + 260, n = tile.originY + 245;
    atlas.set('shore', { ...tile, plugins: { ocean: build(tile).data } });
    atlas.update(tile.zone, e, n);
    const field = atlas.sample(e, n), beach = atlas.sample(e - 8, n);
    assert.equal(field.wet, wet, name);
    assert.equal(beach.wet, false, name);
    assert.equal(surfExposure(e, n, field, atlas.sample), exposure, name);
    assert.equal(surfExposure(e - 8, n, beach, atlas.sample), exposure, name);
  }
  atlas.dispose();
});

for (const [site, lat, lon, expected] of [
  ['Foz', 41.149, -8.6770, 1],
  ['Douro mouth', 41.1429, -8.6705, 0],
  ['Ribeira by the Cubo', 41.14027, -8.61302, 0],
  ['Tagus at Belém', 38.69145, -9.21000, 0],
  ['Aveiro lagoon', 40.6511, -8.7342, 0],
  ['Ria Formosa', 37.00841, -7.93533, 0],
  ['Cascais open coast', 38.6895, -9.4283177, 1],
]) {
  const [e, n] = project(0, lon, lat), [tx, ty] = tileOf(0, e, n);
  test(`v4 coastal fetch at ${site}`, { skip: !existsSync('data/tiles-v4/manifest.json') && 'The v4 bake is unavailable' }, () => {
    const atlas = createCoastAtlas(atlasTypes);
    for (let x = tx - 2; x <= tx + 2; x++) for (let y = ty - 2; y <= ty + 2; y++) {
      const key = `0/0/${x}/${y}`, path = `data/tiles-v4/${key}.bin.gz`;
      if (!existsSync(path)) atlas.set(key, { zone: 0, level: 0, x, y, sea: true });
      else {
        const tile = decodeTile(gunzipSync(readFileSync(path)));
        atlas.set(key, { ...tile, plugins: { ocean: build(tile).data } });
      }
    }
    atlas.update(0, e, n);
    const field = atlas.sample(e, n);
    assert.equal(field.wet, true);
    assert.ok(field.shore < 145);
    assert.equal(surfExposure(e, n, field, atlas.sample), expected);
    atlas.dispose();
  });
}

test('regional water profiles keep open Atlantic, Algarve and island character distinct', () => {
  const weights = (zone, lon, lat) => seaWeights(zone, ...project(zone, lon, lat));
  assert.ok(weights(0, -9.17, 38.687).estuary > 0.8);
  assert.ok(weights(0, -8.65, 41.141).estuary > 0.35);
  assert.ok(weights(0, -8.91, 38.48).estuary > 0.8);
  assert.ok(weights(0, -7.937, 37.016).estuary > 0.5);
  assert.ok(weights(0, -7.97, 36.976).estuary < 0.01);
  assert.equal(weights(0, -8.6691, 37.0795).algarve, 1);
  assert.ok(weights(0, -9.03, 37.21).algarve < 0.05);
  for (const [zone, lon, lat] of [[1, -17, 32.7], [2, -31.15, 39.55], [3, -28, 38.65], [4, -25.4, 37.55]]) {
    assert.deepEqual(weights(zone, lon, lat), { estuary: 0, nazare: 0, islands: 1, algarve: 0 });
  }
});

test('interpolated W12 regimes and season drive the Nazaré winter focus', () => {
  const january = new Date('2026-01-16T13:30:00Z'), july = new Date('2026-07-16T13:30:00Z');
  const air = createWeather();
  const fair = seaWeather(air.getState(), 0, january);
  air.setPreset('storm', { seconds: 12 });
  assert.deepEqual(seaWeather(air.getState(), 0, january), fair);
  air.update(6, {});
  const building = seaWeather(air.getState(), 0, january);
  air.update(6, {});
  const storm = seaWeather(air.getState(), 0, january);
  assert.ok(fair.swell < building.swell && building.swell < storm.swell);
  assert.equal(fair.focus, 0);
  assert.ok(building.focus > 0 && building.focus < storm.focus);
  assert.equal(seaWeather(air.getState(), 0, july).focus, 0);
  const focused = localSwell(storm.swell, storm.focus, 1, 0, 0);
  assert.ok(focused > 2 * storm.swell);
  assert.equal(localSwell(storm.swell, storm.focus, 0, 0, 0), storm.swell);
  assert.ok(localSwell(storm.swell, storm.focus, 0, 1, 0) < storm.swell * 0.4);
  assert.ok(localSwell(storm.swell, storm.focus, 0, 0, 1) < storm.swell * 0.03);
  assert.equal(seaWeather(null, 10, july, 0).swell, 0);
});

test('shore crests travel landward, follow shore contours and remain bounded by depth', () => {
  const time = 3.9;
  assert.ok(shorePhase(0, 0, 20, time) < shorePhase(0, 0, 28, time));
  assert.ok(shorePhase(0, 0, 20, time) < shorePhase(0, 0, 20, time + 0.5));
  assert.ok(Math.abs(shorePhase(0, 0, 20, time) - shorePhase(0, 40, 20, time)) < 0.11);
  for (let d = 0; d < 145; d += 2) {
    const depth = syntheticDepth(d, 0.05, 1);
    for (let t = 0; t < 12.4; t += 0.25) {
      assert.ok(Math.abs(shoreWave(0, 0, d, 0.05, 1, t, 14, 12.4, 0)) <= 0.53 * depth);
    }
  }
  assert.equal(shoreWave(0, 0, -1, 0.05, 1, time, 4, 12.4, 0), 0);
  assert.equal(shoreWave(0, 0, 145, 0.05, 1, time, 4, 12.4, 0), 0);
  const high = new Date(12.4206 * 3_600_000 / 4);
  const low = new Date(12.4206 * 3_600_000 * 3 / 4);
  assert.ok(visualTide(high) > 0.89 && visualTide(low) < -0.89);
  assert.equal(visualTide(new Date(NaN)), 0);
});

test('the sea-state snapshot reports significant height from swell and shoaling, independent of tide', () => {
  assert.deepEqual(swellSnapshot(2.4, 0), { height: 2.4, period: 12.4 });
  assert.ok(swellSnapshot(2.4, 1).height < 0.42);
  assert.ok(swellSnapshot(2.4, 0, 0.1).height < swellSnapshot(2.4, 0, 30).height);
  assert.equal(swellSnapshot(0, 0, 20).height, 0);
});

const realProbes = [
  ['Cascais marina', 0, -9.41769, 38.69282, SHELTERED],
  ['Cascais bay', 0, -9.4145, 38.6911, 255],
  ['Leixões harbour', 0, -8.699, 41.181, SHELTERED],
  ['Douro', 0, -8.659, 41.144, TIDAL],
  ['Sado', 0, -8.87, 38.49, TIDAL],
  ['Ria Formosa', 0, -7.863, 36.996, TIDAL],
  ['Funchal harbour', 1, -16.914, 32.642, SHELTERED],
];
for (const version of ['v3', 'v4']) for (const [name, zone, lon, lat, classification] of realProbes) {
  const [e, n] = project(zone, lon, lat), [x, y] = tileOf(0, e, n);
  const filename = `data/tiles-${version}/${zone}/0/${x}/${y}.bin.gz`;
  test(`${version} national L0 mask at ${name}`, {
    skip: !existsSync(filename) && 'The national coastal tile is unavailable',
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(filename)));
    const { data } = build(tile);
    const i = Math.floor((e - tile.originX) / 4), j = Math.floor((n - tile.originY) / 4);
    assert.equal(data.cells[(j * 128 + i) * 4], classification);
  });
}

test('atlas refreshes pages, bridges negative tile edges and rejects other zones', () => {
  const atlas = createCoastAtlas(atlasTypes);
  const sand = fixture(128, () => LC.SAND, { x: -1, y: -1 });
  const water = fixture(128, () => LC.SEA, { x: -2, y: -1 });
  const entry = (key, tile) => atlas.set(key, { ...tile, plugins: { ocean: build(tile).data } });
  entry('sand', sand);
  entry('sea', water);
  atlas.update(0, -511, -250);
  assert.equal(atlas.uniforms.oCoastPages.value.layers.size, 1);
  assert.equal(atlas.sample(-511, -250).wet, false);
  const wave = atlas.sample(-518, -250);
  assert.equal(wave.wet, true);
  assert.ok(Math.abs(wave.shore - 6) < 0.01);
  assert.equal(wave.beach, 1);
  atlas.update(1, -511, -250);
  assert.equal(atlas.sample(-511, -250).shore, MAX_SHORE);
  atlas.update(0, -511, -250);
  atlas.delete('sand');
  atlas.update(0, -511, -250);
  assert.equal(atlas.sample(-518, -250).shore, MAX_SHORE);
  atlas.dispose();
  assert.ok(atlas.uniforms.oCoastPages.value.disposed);
});

test('fine dry cells override parent water and parent mask returns on removal', () => {
  const atlas = createCoastAtlas(atlasTypes);
  const parent = fixture(128, () => LC.SEA, { x: -1, y: -1, level: 1 });
  const fine = fixture(128, () => LC.GRASS, { x: -1, y: -1 });
  atlas.set('parent', { ...parent, sea: true });
  atlas.set('fine', { ...fine, plugins: { ocean: build(fine).data } });
  atlas.update(0, -220, -100);
  assert.equal(atlas.sample(-220, -100).wet, false);
  assert.equal(atlas.sample(-620, -100).wet, true);
  atlas.delete('fine');
  atlas.update(0, -220, -100);
  assert.equal(atlas.sample(-220, -100).wet, true);
  atlas.dispose();
});

test('legacy water keeps lake and pool triangles, changing submerged render heights only', () => {
  const cls = x => x >= 4 ? LC.SEA : LC.ROCK;
  const { data } = build(fixture(8, cls));
  const triangle = x => [x, 0, -40, x + 1, 0, -40, x, 0, -41];
  const positions = new Float32Array([...triangle(300), ...triangle(320), ...triangle(160), ...triangle(340), ...triangle(350)]);
  const water = { key: 'gnd.water', positions, attrs: { aWater: { itemSize: 3,
    array: new Float32Array([0, 1, 1, 2, 1].flatMap(kind => Array(3).fill([0, kind, 0]).flat())) } },
    indices: Uint32Array.from({ length: 15 }, (_, i) => i) };
  positions[13 * 3 + 1] = 4;
  const [clean] = filterLegacyWater([water], data, 512);
  assert.deepEqual([...clean.indices], [6, 7, 8, 9, 10, 11, 12, 13, 14]);
  assert.equal(water.indices.length, 15);
  const floor = new Float32Array([160, 0, -128, 384, 0, -128, 256, 0, -128, 384, -65, -128]);
  const revised = lowerSeaFloor(floor, data, 512);
  assert.equal(revised[1], 0);
  assert.ok(revised[4] < -7);
  assert.equal(revised[7], 0);
  assert.equal(revised[10], -65);
  assert.equal(floor[4], 0);
});

test('coarse marine terrain and its skirts ignore land-height bleed offshore', () => {
  for (const level of [1, 2, 3]) {
    const tile = fixture(128, x => x >= 64 ? LC.SEA : LC.GRASS, { level });
    const { data } = build(tile);
    const { size } = tile;
    const positions = new Float32Array([
      size * 0.25, 30, -size * 0.5,
      size * 0.501, 6, -size * 0.5,
      size * 0.75, 12, -size * 0.5,
      size, 12, -size * 0.5,
      size, -120, -size * 0.5,
    ]);
    const heights = vertices => Array.from(vertices).filter((_, i) => i % 3 === 1);
    assert.deepEqual(heights(lowerSeaFloor(positions, data, size)), [30, 6, -65, -65, -120]);
    assert.deepEqual(heights(positions), [30, 6, 12, 12, -120]);
  }
  const tile = fixture(128, x => x >= 64 ? LC.SEA : LC.GRASS);
  const positions = new Float32Array([384, 12, -256]);
  assert.equal(lowerSeaFloor(positions, build(tile).data, tile.size), positions);
});

test('each LOD grid has upward triangles and sealed ring transitions', () => {
  let prev = 0;
  for (const [name, config] of Object.entries(QUALITY)) {
    const { positions, indices, spacing } = makeGrid(config);
    assert.ok(indices.length > prev, name);
    prev = indices.length;
    const used = new Map(), reach = positions.reduce((v, x) => Math.max(v, x), 0);
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const dx = (u, v) => positions[u * 3] - positions[v * 3];
      const dz = (u, v) => positions[u * 3 + 2] - positions[v * 3 + 2];
      assert.ok(dz(b, a) * dx(c, a) - dx(b, a) * dz(c, a) > 0, name);
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const key = u < v ? `${u}/${v}` : `${v}/${u}`;
        used.set(key, (used.get(key) ?? 0) + 1);
      }
    }
    for (const [key, count] of used) {
      assert.ok(count <= 2);
      if (count === 2) continue;
      const [a, b] = key.split('/').map(Number);
      assert.ok([0, 2].some(k => positions[a * 3 + k] === positions[b * 3 + k] &&
        Math.abs(positions[a * 3 + k]) === reach), `unsealed ${name} edge ${key}`);
    }
    assert.ok(reach >= 2 * 8192);
    assert.equal(spacing.filter(value => value < 0).length, 4 * config.cells);
    for (let i = 0; i < spacing.length; i++) {
      if (spacing[i] < 0) assert.equal(Math.max(Math.abs(positions[3 * i]), Math.abs(positions[3 * i + 2])), reach);
    }
    assert.equal(spacing.length, positions.length / 3);
  }
});

test('sea-colour reference is continuous from finite grid to the horizon ring at noon and dusk', () => {
  const radius = 12800;
  for (const hour of [12, 17.5]) {
    const date = new Date(Date.UTC(2026, 11, 4, 0, 60 * hour));
    const height = visualTide(date);
    const near = fozSeaTerms(fozHorizonPoint(radius, radius - 1, height), date);
    const far = fozSeaTerms(fozHorizonPoint(radius, radius + 1, height), date);
    assert.ok(Math.max(...far.color.map((c, i) => Math.abs(c - near.color[i]))) < 0.00002);
    for (const distance of [radius + 1, 125000, 500000]) {
      const reference = fozSeaTerms([-distance, height, 0, 1], date);
      const projected = fozSeaTerms(fozHorizonPoint(radius, distance, height), date);
      assert.ok(Math.abs(projected.fresnel - reference.fresnel) < 1e-12);
      assert.ok(projected.color.every((c, i) => Math.abs(c - reference.color[i]) < 1e-9));
    }
  }
});

test('swell is deterministic, dominant NW and stable after horizontal origin rebases', () => {
  assert.ok(SPECTRUM.slice(0, 4).every(([dir, period]) => dir > 0 && dir < 90 && period >= 10 && period <= 14));
  const east = -82183.14, north = -6088.29, time = 893.12;
  const height = verticalWave(east, north, time);
  const array = () => Array.from({ length: 8 }, () => ({ set(...values) { this.values = values; } }));
  for (const [e, n] of [[0, 0], [-82000, -6000], [-82188, -6082], [50000, 175000]]) {
    const a = array(), b = array();
    waveTable(e, n, time, 8, 1, a, b);
    const rebased = a.reduce((sum, { values: [dx, dz, k] }, i) => {
      const [fraction, , phase] = b[i].values;
      return sum + 2 * fraction * Math.sin(k * (dx * (east - e) + dz * (n - north)) + phase);
    }, 0);
    assert.ok(Math.abs(height - rebased) < 1e-10);
  }
  assert.equal(verticalWave(east, north, time, { swell: 0 }), 0);
  assert.ok(Math.abs(verticalWave(east, north, time, { estuary: 1 })) < Math.abs(height) * 0.3);
  assert.ok(Math.abs(verticalWave(east, north, time, { swell: 8.5 })) > Math.abs(height) * 4);
  assert.ok(Number.isFinite(verticalWave(east, north, time, { shore: 0, beach: 1 })));
});

test('procedural foam produces a repeatable, broad priority distribution', () => {
  const a = foamPattern();
  const b = foamPattern();
  assert.deepEqual(a, b);
  const priority = a.filter((v, i) => i % 4 === 0);
  const high = priority.filter(v => v > 195).length / priority.length;
  assert.ok(high > 0.21 && high < 0.26);
});

test('plugin covers a missing offshore tile beside a coastal tile and survives rebase and disposal', async () => {
  class Vector extends Vector2 {
    set(x, y, z, w) { super.set(x, y); this.z = z; this.w = w; return this; }
    copy({ x, y, z }) { return this.set(x, y, z); }
    transformDirection() { return this; }
    reflect() { this.y = -this.y; return this; }
    add(other) { return this.set(this.x + other.x, this.y + other.y, this.z + other.z); }
    applyMatrix4() { return this; }
    dot(other) { return this.x * other.x + this.y * other.y + this.z * other.z + this.w * other.w; }
    multiplyScalar(value) { return this.set(this.x * value, this.y * value, this.z * value, this.w * value); }
  }
  class Matrix4 {
    elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0.6, 0.8, 0, 0, 0, 0, 1];
    multiplyMatrices() { return this; }
    invert() { return this; }
    copy(other) { this.elements = other.elements.slice(); return this; }
  }
  class Camera {
    position = new Vector();
    up = new Vector(0, 1, 0);
    projectionMatrix = new Matrix4();
    projectionMatrixInverse = new Matrix4();
    matrixWorld = new Matrix4();
    layers = { mask: 1 };
    isPerspectiveCamera = true;
    getWorldPosition(out) { return out.copy(this.position); }
    getWorldDirection(out) { return out.set(0, -0.6, -0.8); }
    lookAt() {}
    updateMatrixWorld() {}
  }
  class BufferAttribute {
    constructor(array, itemSize) {
      this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize;
    }
  }
  class BufferGeometry {
    attributes = {};
    setAttribute(name, attribute) { this.attributes[name] = attribute; }
    getAttribute(name) { return this.attributes[name]; }
    setIndex(value) { this.index = value; }
    dispose() { this.disposed = true; }
  }
  class ShaderMaterial {
    constructor(options) { Object.assign(this, options); }
    dispose() {}
  }
  class StandardMaterial extends ShaderMaterial {
    isMeshStandardMaterial = true;
    clone() { return new StandardMaterial({}); }
    customProgramCacheKey() { return 'ground-original'; }
    onBeforeCompile(shader) { shader.uniforms.groundColour = 'base ground hook'; }
    dispose() { this.disposed = true; }
  }
  class SceneObject {
    constructor(geometry, material) {
      this.geometry = geometry; this.material = material;
      this.position = new Vector(); this.visible = true; this.userData = {};
    }
  }
  const THREE = {
    ...atlasTypes, Vector3: Vector, Vector4: Vector, Matrix4, Plane: class {
      normal = new Vector(0, 1, 0);
      constant = 1;
      setFromNormalAndCoplanarPoint() { return this; }
      applyMatrix4() { return this; }
    },
    PerspectiveCamera: Camera, ShaderMaterial, MeshStandardMaterial: StandardMaterial, Color: class {},
    WebGLRenderTarget: class { texture = {}; dispose() {} }, BufferGeometry, PlaneGeometry: BufferGeometry,
    BufferAttribute, Mesh: SceneObject, Points: SceneObject, LessDepth: 2,
  };
  const objects = new Set(), materials = new Map();
  const scene = {
    add: (...nodes) => nodes.forEach(node => objects.add(node)),
    remove: (...nodes) => nodes.forEach(node => objects.delete(node)),
  };
  const origin = { e: -1024, n: -512 };
  const camera = new Camera();
  camera.position.set(360, -2, -40);
  camera.far = 118000;
  let captures = 0;
  const renderer = {
    autoClear: true, capabilities: {}, extensions: { has: () => false }, xr: { enabled: false }, shadowMap: {},
    getDrawingBufferSize: out => out.set(2560, 1440), getCurrentViewport: out => out,
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget() {}, state: { viewport() {}, buffers: { depth: { setMask() {} } } },
    render() { captures++; assert.equal(ground.visible, false); },
  };
  const settings = { quality: 'low' };
  const services = { materials: { register(key, value) { materials.set(key, value); return () => materials.delete(key); } } };
  const ctx = { THREE, scene, camera, renderer, settings, origin, services, player: { zone: 0 },
    uniforms: { uTime: { value: 7.8 } } };
  const ocean = createOcean(ctx);
  const tile = fixture(128, x => x >= 64 ? LC.SEA : LC.SAND);
  const positions = new Float32Array([160, 0, -128, 384, 0, -128]);
  const original = new BufferAttribute(positions, 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', original);
  const base = new StandardMaterial({});
  const ground = { geometry, material: base, visible: true, userData: { meshKey: 'gnd.terrain' } };
  const group = { traverse(fn) { fn(ground); } };
  ocean.addTile('coast', group, { ...tile, meshes: [{ key: 'gnd.terrain', positions: positions.slice() }],
    plugins: { ocean: build(tile).data } });
  const missing = await buildTilePayload({ zone: 0, level: 0, x: -1, y: -1, key: '0/0/-1/-1' }, null, {});
  assert.equal(missing.meshes[0].key, 'fallback.sea');
  ocean.addTile(missing.key, null, missing);
  const recoveredTile = await buildTilePayload({ zone: 0, level: 0, x: -186, y: -271, key: '0/0/-186/-271' }, null, {});
  const recovered = new Set();
  const recoveredGroup = { add: node => recovered.add(node), remove: node => recovered.delete(node) };
  ocean.addTile(recoveredTile.key, recoveredGroup, recoveredTile);
  assert.equal(recovered.size, 1);
  const [platform] = recovered;
  assert.equal(platform.userData.meshKey, 'gnd.platform');
  ocean.removeTile(recoveredTile.key);
  assert.equal(recovered.size, 0);
  assert.equal(platform.geometry.disposed, true);
  const surface = [...objects].find(({ name }) => name === 'Atlantic surface');
  assert.equal(surface.material.transparent, false);
  assert.equal(surface.material.depthWrite, true);
  surface.visible = false;
  const floor = [...objects].find(({ name }) => name === 'Atlantic seabed');
  assert.ok(floor?.visible, 'an implicit sea tile still needs a marine underlay when the wave mesh is hidden');
  assert.equal(floor.geometry.index.count / 3, 64);
  assert.equal(floor.material.depthFunc, THREE.LessDepth);
  assert.ok(floor.renderOrder > (surface.renderOrder ?? 0));
  assert.match(floor.material.fragmentShader, /coastSurfaceOccupancy\(coastOccupancy\(tile\), coastVectorDistance\(tile\)\)/);
  ocean.update(1 / 60, ctx);
  assert.equal(floor.position.y, MARINE_FLOOR_Z);
  assert.ok(Number.isFinite(services.ocean.sampleSurface(-256, -320)));
  assert.ok(Number.isFinite(services.ocean.sampleSurface(-600, -320)));
  assert.equal(services.ocean.sampleSurface(-900, -320), null);
  surface.visible = true;
  assert.notEqual(geometry.getAttribute('position'), original);
  assert.notEqual(ground.material, base);
  const { material } = ground;
  assert.equal(material.customProgramCacheKey(), 'ground-original|ocean-coast');
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <roughnessmap_fragment>' };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.groundColour, 'base ground hook');
  assert.ok(shader.uniforms.oCoastPages.value);
  assert.match(shader.fragmentShader, /float swashWet/);
  assert.match(shader.fragmentShader, /coastSurfaceOccupancy\(raster, bank\) > 0.5/);
  assert.match(shader.fragmentShader, /clipBank && profile != 0.0 && \(!lagoon/);
  assert.match(shader.fragmentShader, /coastLagoonSlab\(tile\)\)\)\) discard/);
  ocean.update(1 / 60, ctx);
  assert.equal(services.ocean.sampleSurface(-900, -450), null);
  assert.ok(services.ocean.isUnderwater());
  assert.ok(services.ocean.addRipple(-650, -450));
  assert.equal(services.ocean.addRipple(-900, -450), false);
  const sampled = services.ocean.sampleSurface(-650, -450);
  const swell = services.ocean.getSwell(0, -650, -450);
  assert.ok(swell.height > 0 && swell.period === 12.4);
  assert.equal(services.ocean.getSwell(0, -900, -450).height, 0);
  assert.equal(services.ocean.getSwell(0, NaN, -450).height, 0);
  assert.ok(services.ocean.getSwell(1, -900, -450).height > 0, 'another zone must not use the active atlas');
  services.ocean.setTide(2);
  assert.deepEqual(services.ocean.getSwell(0, -650, -450), swell);
  services.ocean.setTide(null);
  origin.e += 512;
  origin.n -= 512;
  camera.position.x -= 512;
  camera.position.z -= 512;
  ocean.update(1 / 60, ctx);
  assert.equal(services.ocean.sampleSurface(-650, -450), sampled);
  assert.deepEqual(services.ocean.getSwell(0, -650, -450), swell);
  assert.ok(ocean.check());
  ocean.removeTile('coast');
  assert.equal(geometry.getAttribute('position'), original);
  assert.equal(ground.material, base);
  assert.equal(material.disposed, true);
  assert.equal(base.disposed, undefined);
  settings.quality = 'high';
  ctx.player.zone = 4;
  camera.position.y = 284;
  const east = origin.e + camera.position.x, north = origin.n - camera.position.z;
  const lakePlanes = [[259.5, WATER_PROFILE.AZUL, east - 10, north - 10, east + 40, north + 100]];
  ground.userData.meshKey = 'gnd.water';
  ground.material = new ShaderMaterial({ uniforms: {} });
  ctx.uniforms.uSkyFogBase = { value: 125 };
  ocean.addTile('lake', group, { ...tile, zone: 4, meshes: [{ key: 'gnd.water', positions }],
    plugins: { ocean: { kind: DRY, lakePlanes } } });
  ocean.update(1 / 60, ctx);
  assert.equal(services.ocean.groundLakeUniforms(renderer, scene, new Camera()), null);
  surface.onBeforeRender(renderer, scene, camera);
  assert.equal(surface.material.uniforms.oPlanar.value, 0);
  for (const water of [ground.material, materials.get('ocean.lake'), materials.get('ocean.small-river')]) {
    for (const name of ['oWaterFogBase', 'oRain', 'oStormOptics']) {
      assert.equal(water.uniforms[name], surface.material.uniforms[name], name);
    }
    assert.equal(water.uniforms.oWaterFogBase.value, 125);
  }
  const lake = services.ocean.groundLakeUniforms(renderer, scene, camera);
  assert.equal(lake.uLakePlane.value.z, 1);
  assert.equal(lake.uLakePlane.value.x, 259.5);
  assert.equal(ground.visible, true);
  ocean.update(1 / 60, ctx);
  services.ocean.groundLakeUniforms(renderer, scene, camera);
  services.ocean.groundLakeUniforms(renderer, scene, camera);
  assert.equal(captures, 1, 'lake and ocean share a single, throttled scene capture');
  ocean.removeTile('lake');
  ocean.update(1 / 60, ctx);
  assert.equal(services.ocean.groundLakeUniforms(renderer, scene, camera), null);
  const galeSpray = [...objects].find(({ name }) => name === 'Atlantic gale spray');
  assert.equal(galeSpray.visible, false);
  const weather = createWeather({ initial: 'storm' });
  services.weather = weather;
  const skyAmbient = new Vector().set(0.0759, 0.1104, 0.1587);
  Object.assign(ctx.uniforms, {
    uSkyAmbient: { value: skyAmbient }, uSunIntensity: { value: 0 },
    uSunColor: { value: { r: 1, g: 0.8, b: 0.55 } }, uFogColor: { value: { r: 0.20, g: 0.23, b: 0.27 } },
    uCloudCover: { value: weather.getState().cloudCover }, uWindSpeed: { value: weather.getState().wind },
  });
  ocean.update(1 / 60, ctx);
  assert.equal(galeSpray.visible, true, 'High gale spray remains active in an aerial view');
  assert.equal(galeSpray.geometry.attributes.position.count, 3_969);
  const optics = surface.material.uniforms.oStormOptics.value;
  assert.deepEqual([optics.x, optics.y], [1, 1]);
  assert.equal(surface.material.uniforms.uSkyAmbient.value, skyAmbient);
  assert.equal(surface.material.uniforms.uSunIntensity.value, 0);
  const { oSprayFill, oSprayBeam } = galeSpray.material.uniforms;
  assert.ok(oSprayFill.value.x > 0 && oSprayFill.value.x === oSprayFill.value.y &&
    oSprayFill.value.y === oSprayFill.value.z, 'gale particles use neutral, attenuated sky fill');
  assert.deepEqual([oSprayBeam.value.x, oSprayBeam.value.y, oSprayBeam.value.z], [0, 0, 0]);
  camera.position.y = 670;
  weather.setPreset('atlantic_front', { seconds: 0 });
  ctx.uniforms.uCloudCover.value = weather.getState().cloudCover;
  ctx.uniforms.uWindSpeed.value = weather.getState().wind;
  ocean.update(1 / 60, ctx);
  assert.equal(ground.material.uniforms.oRain.value, weather.getState().rain);
  assert.equal(optics.x, 1);
  assert.ok(optics.y > 0.7 && optics.y < 1);
  weather.setPreset('clear_nortada', { seconds: 0 });
  ctx.uniforms.uCloudCover.value = weather.getState().cloudCover;
  ctx.uniforms.uWindSpeed.value = weather.getState().wind;
  camera.position.y = 284;
  ocean.update(1 / 60, ctx);
  assert.equal(galeSpray.visible, false);
  assert.deepEqual([optics.x, optics.y], [0, 0]);
  assert.equal(ground.material.uniforms.oRain.value, 0);
  ocean.dispose();
  ocean.dispose();
  assert.equal(galeSpray.geometry.disposed, true);
  assert.equal(objects.size, 0);
  assert.equal(materials.size, 0);
  assert.equal(services.ocean, undefined);
});

test('real Lisbon tile decodes and passes through the W26 worker payload', {
  skip: !existsSync(path) && 'The flat Lisbon bake is unavailable',
}, async () => {
  const tile = decodeTile(gunzipSync(readFileSync(path)));
  const request = { ...tile, key: '0/0/-178/-210', time: 0 };
  const payload = await buildTilePayload(request, tile, { plugins: { ocean: build } });
  assert.equal(payload.plugins.ocean.kind, FIELD);
  assert.equal(payload.plugins.ocean.marine, true);
  const buffer = payload.plugins.ocean.cells;
  assert.equal(buffer.byteLength, 65_536);
  assert.ok(transferables(payload).includes(buffer.buffer));
});
