import test from 'node:test';
import assert from 'node:assert/strict';
import { ARCH, BF, ROAD, STYLE } from '../../shared/enums.js';
import { build, findFacade, PRESETS } from '../../client/heritage/build.js';
import { demoTile } from '../../client/heritage/demo.js';
import { paletteAt, roadIndex } from '../../client/heritage/site.js';
import { inPolygon, sampleTerrain } from '../../client/engine/collision.js';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { church } from '../../client/heritage/churches.js';
import { Batch, shade } from '../../client/heritage/geometry.js';

const fixture = (style, changes = {}) => ({
  zone: 0, level: 0, size: 512, buildings: [{ ...demoTile().buildings[0], style, ...changes }],
});
const highest = mesh => Math.max(...mesh.positions.filter((_, i) => i % 3 === 1));

// Inspect the generated faces, including every base vertex, rather than only
// the planner's centre. Each five-sided finial ends in a fan of five triangles.
function checkPinnacles(tile, b, level = 0) {
  const f = findFacade(b.ring, roadIndex(tile.roads ?? []));
  const p = paletteAt(tile, f.x, f.y, b.seed, b.style);
  const faces = [];
  const batch = new Batch();
  batch.face = (color, vertices) => faces.push({ color, vertices });
  church(batch, b, f, p, PRESETS.high, level, b.seed);
  let count = 0;
  for (let i = 10; i + 4 < faces.length; i++) {
    if (faces[i].vertices.length !== 3 || faces[i].color !== shade(p.barra, 0.96)) continue;
    const fan = faces.slice(i, i + 5);
    if (!fan.every(({ vertices }, j) => vertices.length === 3 &&
        vertices[1][1] === fan[0].vertices[1][1] && faces[i + j].color === shade(p.barra, 0.96 + j * 0.017))) continue;
    const vertices = faces.slice(i - 10, i + 5).flatMap(face => face.vertices);
    for (const [x, , z] of vertices) assert.ok(inPolygon(b.ring, b.holes ?? [], x, -z), String(b.id));
    const heights = vertices.map(v => v[1]);
    const height = Math.max(...heights) - Math.min(...heights);
    assert.ok(height <= 1.50001 && height <= b.height * 0.221);
    if (b.height >= 3) assert.ok(height >= 0.6);
    count++;
  }
  return count;
}

test('southern finials remain inside their own polygon at both levels and respect nave scale', () => {
  for (const style of [STYLE.ALENTEJO_WHITE, STYLE.ALGARVE]) {
    const tile = fixture(style, { archetype: ARCH.CHAPEL, height: 5, roofHeight: 1.2,
      ring: Float32Array.of(0, 0, 6, 0, 6, 12, 0, 12) });
    const [b] = tile.buildings;
    assert.equal(checkPinnacles(tile, b), 6);
    assert.equal(checkPinnacles(tile, b, 1), 2);
    const holes = [Float32Array.of(0.1, 0.1, 0.1, 11.9, 5.9, 11.9, 5.9, 0.1)];
    assert.equal(checkPinnacles(tile, { ...b, holes }), 0);
  }
});

const lagos = 'data/tiles-v10/0/0/-94/-556.bin.gz';
test('Lagos keeps the chapel finials and suppresses false nave buttresses on the adjacent church', {
  skip: !existsSync(lagos) && 'v10 Lagos tile unavailable',
}, () => {
  const tile = decodeTile(gunzipSync(readFileSync(lagos)));
  const church = tile.buildings.find(b => b.id === 92690498);
  const chapel = tile.buildings.find(b => b.id === 1564511525);
  assert.equal(checkPinnacles(tile, church), 2);
  assert.ok(checkPinnacles(tile, chapel) >= 2);
});

test('a High curtain has full-height crenellations above the parapet, through two budget retries', () => {
  const wall = { id: 8, cls: ROAD.CITY_WALL, pts: [10, 20, 38, 20], z: [0, 0], width: 2 };
  for (const copies of [1, 115, 135]) {
    const roads = Array.from({ length: copies }, (_, i) => ({ ...wall, id: i + 8,
      pts: [10, 20 + i * 3, 38, 20 + i * 3] }));
    const result = build({ zone: 0, level: 0, size: 512, roads });
    const { positions, normals } = result.meshes[0];
    const blocks = new Map();
    const parapet = 4 + 2 * 0.83 - 0.42 + (copies === 135 ? 0 : 0.32);
    for (let i = 0; i < positions.length; i += 3) {
      const [x, h, z] = positions.subarray(i, i + 3);
      if (normals[i + 1] < 0.99 || h < parapet + 0.01 || Math.abs(z + 18.98) > 0.001) continue;
      assert.ok(h - parapet >= 1 && h - parapet <= 1.6);
      if (x > 10 && x < 38) blocks.set(x, h);
    }
    const xs = [...blocks.keys()].sort((a, b) => a - b);
    assert.ok(xs.length >= 37);
    assert.ok(new Set(blocks.values()).size >= 3);
    for (let i = 1; i < xs.length; i++) {
      const distance = xs[i] - xs[i - 1];
      assert.ok(Math.abs(distance - 0.8) < 0.001 || Math.abs(distance - 0.6) < 0.001);
    }
    assert.equal(result.data.omitted, 0);
    assert.equal(result.data.coarseWalls, copies > 1);
    assert.ok(result.data.triangles.cityWall <= PRESETS.high.limit);
  }
});

test('regional fronts retain a consistent skyline, reduced L1 and deterministic High geometry', () => {
  for (const [style, flag] of [
    [STYLE.MINHO_GRANITE, 'north'], [STYLE.TRAS_OS_MONTES, 'north'], [STYLE.BEIRA_SCHIST, 'schist'],
    [STYLE.OESTE_RIBATEJO, 'oeste'], [STYLE.ALENTEJO_WHITE, 'alentejo'], [STYLE.ALGARVE, 'south'],
    [STYLE.MADEIRA, 'island'], [STYLE.AZORES, 'azores'],
  ]) {
    const t = fixture(style);
    const p = paletteAt(t, 0, 0, 1, style);
    assert.ok(p[flag]);
    const near = build(t), far = build(t, { level: 1 });
    assert.deepEqual(near, build(t));
    assert.deepEqual(near.data.counts, far.data.counts);
    assert.ok(near.data.triangles.church > far.data.triangles.church);
    const h = highest(near.meshes[0]);
    assert.ok(Math.abs(h - highest(far.meshes[0])) < 0.75);
    if (!p.azores) assert.ok(h >= 9 * 1.3 && h <= 9 * 1.6);
    else {
      const { positions } = near.meshes[0];
      // The central cross is over the nave axis, not over a corner tower.
      for (let i = 0; i < positions.length; i += 3)
        if (positions[i + 1] === h) assert.ok(Math.abs(positions[i] - 216) < 0.1);
    }
    const stone = near.meshes[0].attrs.aHeritageStone.array;
    assert.equal(stone.some(Boolean), p.north || p.schist);
  }
});

test('excluded sources stay absent and dense regional tiles obey all limits', () => {
  for (const flags of [BF.LANDMARK, BF.OUTLINE_HAS_PARTS, BF.UNDERGROUND])
    assert.deepEqual(build(fixture(STYLE.AZORES, { flags })), {});
  assert.deepEqual(build(fixture(STYLE.ALENTEJO_WHITE, { id: 135069843 })), {});
  const t = fixture(STYLE.ALENTEJO_WHITE);
  t.buildings = Array.from({ length: 60 }, (_, i) => ({ ...t.buildings[0], id: i + 1, seed: i }));
  for (const [quality, level, limit] of [...Object.entries(PRESETS).map(([q, p]) => [q, 0, p.limit]),
    ['high', 1, 10000]]) {
    const { meshes, data } = build(t, { quality, level });
    assert.ok(data.omitted > 0);
    assert.ok(meshes[0].indices.length / 3 <= limit);
    assert.equal(data.counts.church + data.omitted, 60);
  }
});

test('Oeste and Alentejo pots travel on the rotor and L1 keeps the stationary silhouette', () => {
  const mill = style => fixture(style, { archetype: ARCH.WINDMILL });
  const rotor = style => build(mill(style)).meshes[1];
  const plain = rotor(STYLE.ALGARVE);
  for (const style of [STYLE.OESTE_RIBATEJO, STYLE.ALENTEJO_WHITE]) {
    const mesh = rotor(style);
    assert.ok(mesh.indices.length > plain.indices.length);
    assert.equal(mesh.attrs.aHeritagePivot.array.length, mesh.positions.length / 3 * 4);
    assert.equal(build(mill(style), { level: 1 }).meshes.length, 1);
  }
});

test('a stale city wall profile follows sampled terrain at intermediate stations', () => {
  const terrain = { n: 9, heights: Float32Array.from({ length: 81 }, (_, i) => Math.abs(i % 9 - 4)) };
  const t = { zone: 0, size: 32, terrain, roads: [
    { id: 12, cls: ROAD.CITY_WALL, pts: [0, 16, 32, 16], z: [80, 80], width: 2 },
  ] };
  const { positions } = build(t).meshes[0];
  for (let x = 0; x <= 32; x += 4) {
    const ground = sampleTerrain(terrain, 32, x, 16);
    const at = [];
    for (let i = 0; i < positions.length; i += 3)
      if (positions[i] === x && positions[i + 2] === -15) at.push(positions[i + 1]);
    assert.ok(Math.abs(Math.min(...at) - ground + 0.42) < 1e-5);
    assert.ok(Math.max(...at) > ground + 4);
  }
});
