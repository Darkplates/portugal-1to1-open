import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD, RF, SURF } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import * as ground from '../../client/ground/build.js';
import { indexArray } from '../../client/ground/buffers.js';
import { lateralX, lateralY, offsetPolyline } from '../../client/ground/lines.js';
import { triangulateRings } from '../../client/ground/polygons.js';
import { makePreviewTile } from '../../client/ground/preview-tile.js';
import { groundPaintLayers, paintGroundTexture, rasterGroundColors } from '../../client/ground/texture.js';
import { createGroundMaterials, createTerrainMaterial } from '../../client/ground/materials.js';
import { filteredBand, PAVING_MOTIF } from '../../client/ground/paving.js';
import { calcadaPattern, KERB, PAVING, pavingRegion, roadKind } from '../../client/ground/styles.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import './water-shader.js';
import './water-colours.js';

function triangleArea(a, b, c) {
  return ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
}

function triangulatedArea(rings) {
  const { points, indices } = triangulateRings(rings);
  let total = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const area = triangleArea(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]);
    assert.ok(area > 0, 'triangles are nondegenerate and CCW');
    total += area;
  }
  return total;
}

test('ear clipping handles concavity, multiple holes, closure, winding, and degeneracy', () => {
  const outer = [0, 0, 18, 0, 18, 12, 12, 12, 12, 8, 8, 8, 8, 12, 0, 12, 0, 0];
  const holeA = [2, 2, 6, 2, 6, 4, 2, 4];
  const holeB = [12, 2, 12, 6, 15, 6, 15, 2];
  assert.equal(triangulatedArea([outer, holeA, holeB, [4, 5, 5, 5, 6, 5]]), 180);
  assert.equal(triangulatedArea([[0, 0, 0, 10, 10, 10, 10, 0]]), 100);
  assert.deepEqual(triangulateRings([[0, 0, 1, 0, 2, 0, 0, 0]]), { points: [], indices: [] });
  assert.equal(triangulatedArea([[0, 0, 4, 5, NaN, 0]]), 0);
});

test('ear clipping preserves clipped holes at tile edges and splits disconnected faces', () => {
  const outer = [0, 0, 10, 0, 10, 10, 0, 10];
  assert.equal(triangulatedArea([outer, [0, 2, 0, 8, 6, 8, 6, 2]]), 64);
  assert.equal(triangulatedArea([outer, [0, 0, 0, 5, 5, 5, 5, 0]]), 75);
  assert.equal(triangulatedArea([outer, [0, 4, 0, 6, 10, 6, 10, 4]]), 80);
});

function properCross(a, b, c, d) {
  return triangleArea(a, b, c) * triangleArea(a, b, d) < -1e-8
    && triangleArea(c, d, a) * triangleArea(c, d, b) < -1e-8;
}

test('road and sidewalk offset joins keep winding through short, sharp bends', () => {
  const wide = 4.1;
  for (const length of [0.2, 4, 8, 24]) {
    for (const degrees of [-176, -154, -122, -63, 23, 89, 106, 152, 174]) {
      const angle = degrees * Math.PI / 180;
      const pts = [0, 0, length, 0, length + length * Math.cos(angle), length * Math.sin(angle)];
      const { sections } = offsetPolyline(pts, [0, 2, 3], wide);
      if (Math.abs(degrees) >= 135) assert.equal(sections.length, 4);
      for (const [right, left] of [[-wide, -2.5], [-2.5, 2.5], [2.5, wide]]) {
        const corner = (section, d) => [lateralX(section, d), lateralY(section, d)];
        for (let i = 1; i < sections.length; i++) {
          const a = corner(sections[i - 1], right), b = corner(sections[i], right);
          const c = corner(sections[i], left), d = corner(sections[i - 1], left);
          assert.ok(!properCross(a, b, c, d) && !properCross(b, c, d, a), `crossing at ${degrees}°, ${length} m`);
          assert.ok(triangleArea(a, b, c) >= -1e-8 && triangleArea(a, c, d) >= -1e-8,
            `inverted triangles at ${degrees}°, ${length} m`);
        }
      }
    }
  }
  const { sections } = offsetPolyline([0, 0, 30, 0, 55, 12], [0, 0, 0], wide);
  assert.equal(sections.length, 3);
  assert.equal(offsetPolyline([1, 1, 1, 1, NaN, 3], [], 1).length, 0);
});

test('terrain sampling agrees with every grid node and the rendered triangle interior', () => {
  const tile = makePreviewTile();
  const { meshes, heightAt } = ground.buildTerrain(tile);
  for (let y = 0; y < 129; y++) {
    for (let x = 0; x < 129; x++) assert.equal(heightAt(x * 4, y * 4), tile.terrain.heights[y * 129 + x]);
  }
  const [a, b, c] = meshes[0].indices;
  const h = index => meshes[0].positions[index * 3 + 1];
  assert.ok(Math.abs(heightAt(1, 1) - (h(a) * 0.5 + h(b) * 0.25 + h(c) * 0.25)) < 1e-9);
  assert.equal(heightAt(-8, -8), heightAt(0, 0));
});

test('skirts share every top-edge sample with neighbour tiles and scale with LOD', () => {
  for (const level of [0, 1, 2, 3]) {
    const n = 5;
    const side = 512 * 4 ** level;
    const tiles = [-1, 0].map(x => ({
      level, x, y: -2, size: side, originX: x * side, originY: -2 * side,
      terrain: { n, heights: Float32Array.from({ length: n * n }, (_, i) => (x === -1 ? i - 4 : i) * 0.25) },
    }));
    const meshes = tiles.map(tile => ground.buildTerrain(tile).meshes[0]);
    for (let y = 0; y < n; y++) {
      const east = n * n + 2 * (n + y);
      const west = n * n + 2 * (4 * n - 1 - y);
      const position = (i, vertex) => {
        const p = meshes[i].positions;
        return [p[vertex * 3] + tiles[i].originX, p[vertex * 3 + 1], p[vertex * 3 + 2]];
      };
      assert.deepEqual(position(0, east), position(1, west));
      assert.deepEqual(position(0, east), position(0, y * n + n - 1));
      assert.equal(position(0, east + 1)[1], position(0, east)[1] - 20 * 4 ** level);
    }
  }
});

function checkMesh(mesh) {
  const { positions, normals, uvs, indices, attrs } = mesh;
  const count = positions.length / 3;
  assert.ok(count > 0);
  assert.equal(normals.length, positions.length);
  const coords = uvs ?? attrs?.aGroundOrigin?.array ?? attrs?.aGroundUv?.array;
  assert.equal(coords?.length, count * 2);
  assert.equal(indices.length % 3, 0);
  assert.ok(indices.every(index => index < count));
  for (const { array, itemSize } of Object.values(attrs ?? {})) {
    assert.equal(array.length, count * itemSize);
    assert.ok(array.every(Number.isFinite));
  }
  for (const stream of [positions, normals, coords]) assert.ok(stream.every(Number.isFinite), mesh.key);
  return count;
}

test('preview and malformed input produce finite indexed buffers; empty tiles stay empty', () => {
  const tile = makePreviewTile();
  const original = tile.terrain.heights[0];
  tile.terrain.heights[0] = NaN;
  tile.roads.push({ cls: ROAD.PATH, width: NaN, pts: [0, 0, 0, 0, 1, 1, NaN, 2], z: [NaN, 1, Infinity] });
  tile.areas.push({ cls: AREA.PLAZA, rings: [[4, 1, 4, 1, 4, 1]] });
  const terrain = ground.buildTerrain(tile).meshes;
  const roads = ground.buildRoads(tile);
  const areas = ground.buildAreas(tile);
  const water = ground.buildWater(tile);
  assert.deepEqual(new Set(roads.map(mesh => mesh.key)), new Set(['gnd.sett', 'gnd.calcada', 'gnd.kerb', 'gnd.asphalt', 'gnd.rail', 'gnd.dirt']));
  assert.deepEqual(new Set(areas.map(mesh => mesh.key)), new Set(['gnd.calcada', 'gnd.asphalt', 'gnd.grass', 'gnd.sand', 'gnd.water', 'gnd.kerb']));
  assert.equal(water[0].key, 'gnd.water');
  for (const mesh of [...terrain, ...roads, ...areas, ...water]) checkMesh(mesh);
  tile.terrain.heights[0] = original;
  assert.deepEqual(ground.buildRoads(tile, { level: 1 }), []);
  assert.deepEqual(ground.buildAreas(tile, { level: 1 }), []);
  assert.deepEqual(ground.buildRoads({}), []);
  assert.deepEqual(ground.buildAreas({}), []);
  assert.deepEqual(ground.buildWater({}), []);
  checkMesh(ground.buildTerrain({}).meshes[0]);
});

test('roads encode lane widths, runway spans, stair risers, inset bridge piers and skip tunnels', () => {
  const tile = {
    level: 0, size: 512, terrain: { n: 2, heights: new Float32Array(4) },
    roads: [
      { cls: ROAD.TERTIARY, pts: [20, 100, 200, 100], z: [10, 10], width: 8, surface: SURF.ASPHALT, flags: RF.BRIDGE, lanes: 2 },
      { cls: ROAD.RUNWAY, pts: [10, 220, 320, 220], z: [1, 1], width: 40, surface: SURF.ASPHALT },
      { cls: ROAD.STEPS, pts: [30, 320, 60, 320], z: [2, 12], width: 3, surface: SURF.SETT },
      { cls: ROAD.TERTIARY, pts: [10, 400, 110, 400], z: [-8, -8], width: 8, flags: RF.TUNNEL },
    ],
  };
  const meshes = Object.fromEntries(ground.buildRoads(tile).map(mesh => [mesh.key, mesh]));
  const { array } = meshes['gnd.asphalt'].attrs.aGroundPacked;
  const unpack = start => [...array.subarray(start, start + 4)].map((value, i) => value / [16, 128, 8, 128][i]);
  assert.deepEqual(unpack(0), [0, -4, 2, 4]);
  assert.deepEqual(unpack(16), [0, -20, -312, 20]);
  const kerb = meshes['gnd.kerb'].positions;
  assert.ok(kerb.some((height, i) => i % 3 === 1 && height < 0));
  const stairs = meshes['gnd.sett'];
  assert.ok(stairs.normals.some((value, i) => i % 3 === 1 && value === 0));
  assert.ok(stairs.normals.some((value, i) => i % 3 === 1 && value === 127));
  for (const mesh of Object.values(meshes)) assert.ok(mesh.positions.every((value, i) => i % 3 !== 2 || value > -390));
});

test('sea footprint exactly covers SEA cells, with shore distances and level lake surfaces', () => {
  const tile = {
    size: 40, level: 0,
    landcover: { n: 4, cls: Uint8Array.from({ length: 16 }, (_, i) => i % 4 < 2 ? LC.SEA : LC.GRASS) },
    areas: [{ cls: AREA.WATER, z: 12, rings: [[25, 0, 35, 0, 35, 10, 25, 10]] }],
  };
  const [water] = ground.buildWater(tile);
  const { array } = water.attrs.aWater;
  let seaArea = 0;
  for (let i = 0; i < water.indices.length; i += 3) {
    const [a, b, c] = water.indices.subarray(i, i + 3);
    if (array[a * 3 + 1] !== 0) continue;
    seaArea += triangleArea(...[a, b, c].map(index => [water.positions[index * 3], -water.positions[index * 3 + 2]]));
  }
  assert.equal(seaArea, 800);
  assert.ok(array.some((value, i) => i % 3 === 0 && value === 0));
  assert.ok(array.some((value, i) => i % 3 === 0 && value >= 20));
  for (let i = 0; i < water.positions.length; i += 3) {
    const x = water.positions[i];
    const y = -water.positions[i + 2];
    if (array[i + 1] === 0 && (x === 0 || y === 0 || y === 40)) assert.equal(array[i + 2], 0);
  }
  assert.ok(water.positions.some((value, i) => i % 3 === 1 && value === 12));
});

test('area triangles remain above the terrain through sharp elevation changes', () => {
  const tile = {
    level: 0, size: 12, terrain: { n: 4, heights: Float32Array.of(0, 0, 6, 8, 0, 8, 1, 0, 9, 0, 5, 0, 3, 5, 5, 0) },
    areas: [{ cls: AREA.PLAZA, rings: [[0, 0, 12, 0, 12, 12, 0, 12], [4, 4, 4, 8, 8, 8, 8, 4]] }],
  };
  const [mesh] = ground.buildAreas(tile);
  const sample = ground.terrainSampler(tile);
  let total = 0;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const triangle = [];
    for (let j = 0; j < 3; j++) {
      const p = mesh.indices[i + j] * 3;
      triangle.push([mesh.positions[p], -mesh.positions[p + 2], mesh.positions[p + 1]]);
    }
    const [a, b, c] = triangle;
    total += triangleArea(a, b, c);
    const height = sample((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3);
    assert.ok(Math.abs((a[2] + b[2] + c[2]) / 3 - height - 0.035) < 1e-5);
  }
  assert.ok(Math.abs(total - 128) < 1e-5);
});

const tile = {
  level: 0, zone: 0, size: 512, originX: -512, originY: -1024,
  landcover: { n: 2, cls: Uint8Array.of(LC.SEA, LC.SEA, LC.SAND, LC.SAND) },
  roads: [
    { cls: ROAD.SERVICE, flags: RF.SIDEWALK_LEFT, surface: SURF.ASPHALT, width: 8, pts: [12, 32, 96, 32] },
    { cls: ROAD.RIVER, flags: 0, width: 4, pts: [0, 6, 32, 6] },
    { cls: ROAD.SERVICE, flags: RF.TUNNEL, width: 8, pts: [10, 34, 96, 34] },
    { cls: ROAD.SERVICE, flags: RF.BRIDGE, width: 8, pts: [10, 36, 96, 36] },
  ],
  areas: [{ cls: AREA.PLAZA, rings: [[3, 5, 15, 5, 15, 22, 3, 22], [8, 8, 11, 8, 11, 11, 8, 11]] }],
};

test('landcover paint is deterministic, north-first and smoothly blended', () => {
  const size = 32;
  const pixels = rasterGroundColors(tile, size);
  assert.deepEqual(pixels, rasterGroundColors(tile, size));
  assert.notDeepEqual(pixels, rasterGroundColors({ ...tile, originX: 0 }, size));
  const red = j => pixels[j * size * 4];
  assert.ok(red(0) > red(15) && red(15) > red(21) && red(21) > red(31));
  assert.ok(pixels.every((value, i) => i % 4 !== 3 || value === 255));
});

test('texture layers preserve area rings, widths, one-sided sidewalks, and draw order', () => {
  const [plaza, river, sidewalk, road, ...extras] = groundPaintLayers(tile);
  assert.equal(plaza.rings.length, 2);
  assert.equal(river.quads[7] - river.quads[1], 4);
  assert.equal(sidewalk.quads[1], 36);
  assert.ok(Math.abs(sidewalk.quads[7] - 37.6) < 1e-5);
  assert.equal(road.quads[7] - road.quads[1], 8);
  assert.equal(extras.length, 0);
  assert.equal(groundPaintLayers({ ...tile, level: 1 }).length, 5);
});

test('canvas adapter draws north-first tile geometry and the ultra worker uses the L0 bitmap cap', async () => {
  const calls = [];
  class Canvas {
    constructor(width, height) { this.width = width; this.height = height; }
    getContext() {
      return {
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: image => calls.push(image.data.length),
        setTransform: (...values) => calls.push(values),
        fill: mode => calls.push(mode),
        beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, save() {}, restore() {}, drawImage() {},
      };
    }
    transferToImageBitmap() { return { width: this.width, height: this.height }; }
  }
  const previous = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = Canvas;
  try {
    assert.deepEqual(paintGroundTexture(tile, 32), { width: 32, height: 32 });
    assert.deepEqual(calls.slice(0, 3), [4096, [0.0625, 0, 0, -0.0625, 0, 32], 'evenodd']);
    assert.deepEqual(paintGroundTexture(tile), { width: 512, height: 512 });
    assert.deepEqual(paintGroundTexture(tile, 1024), { width: 512, height: 512 });
    assert.deepEqual(paintGroundTexture({ ...tile, level: 1 }), { width: 512, height: 512 });
    assert.throws(() => paintGroundTexture(tile, -1), RangeError);
    const preview = makePreviewTile();
    const payload = await buildTilePayload({ ...preview, key: '0/0/-172/-207', quality: 'ultra' }, preview, { ground });
    assert.equal(payload.bitmap.width, 512);
    const packed = payload.meshes.find(mesh => mesh.key === 'gnd.terrain').attrs.aGroundUv.array;
    assert.ok(transferables(payload).includes(packed.buffer));
  } finally {
    if (previous === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = previous;
  }
});

test('materials use each mesh key, preserve shared water uniforms, and support per-tile terrain clones', () => {
  class Material {
    constructor(parameters) { Object.assign(this, parameters); }
    clone() { return new this.constructor().copy(this); }
    copy(other) { Object.assign(this, other); return this; }
  }
  class Texture {
    constructor(image) { this.image = image; }
  }
  const THREE = {
    Color: class {}, Vector2: class {}, Vector3: class {}, Vector4: class {}, Matrix4: class {},
    MeshStandardMaterial: Material,
    ShaderMaterial: Material, Texture, SRGBColorSpace: 'srgb', DoubleSide: 2,
  };
  const uTime = { value: 15 };
  const uWindDir = { value: new THREE.Vector2() };
  const materials = createGroundMaterials({ THREE, uniforms: { uTime, uWindDir } });
  assert.deepEqual(Object.keys(materials).sort(), [
    'gnd.asphalt', 'gnd.bank', 'gnd.calcada', 'gnd.dirt', 'gnd.grass', 'gnd.kerb',
    'gnd.platform', 'gnd.rail', 'gnd.sand', 'gnd.sett', 'gnd.solar', 'gnd.terrain', 'gnd.water',
  ]);
  assert.equal(materials['gnd.water'].uniforms.uTime, uTime);
  assert.equal(materials['gnd.water'].uniforms.uWindDir, uWindDir);
  const shader = { vertexShader: '#include <begin_vertex>', fragmentShader: '#include <map_fragment>' };
  materials['gnd.terrain'].clone().onBeforeCompile(shader);
  assert.match(shader.vertexShader, /position\.xz/);
  assert.match(shader.fragmentShader, /1\.0 - vMapUv\.y/);
  const bitmap = { width: 32, height: 32 };
  const material = createTerrainMaterial({ THREE }, bitmap);
  assert.equal(material.map.image, bitmap);
  assert.equal(material.map.colorSpace, 'srgb');
  assert.equal(material.map.flipY, false);
});

function denseTile() {
  const tile = makePreviewTile();
  const height = ground.buildTerrain(tile).heightAt;
  for (let row = 0; row < 12; row++) {
    for (let column = 0; column < 14; column++) {
      const x = 25 + column * 31;
      const y = 16 + row * 40;
      const pts = new Float32Array(24);
      const z = new Float32Array(12);
      for (let i = 0; i < 12; i++) {
        pts[i * 2] = x + 7 * i;
        pts[i * 2 + 1] = y + 3.5 * Math.sin(i / 2 + row);
        z[i] = height(pts[i * 2], pts[i * 2 + 1]);
      }
      tile.roads.push({
        id: 700 + tile.roads.length, cls: row % 3 === 0 ? ROAD.TERTIARY : ROAD.RESIDENTIAL, pts, z,
        width: 6.7, surface: column % 3 === 0 ? SURF.SETT : SURF.ASPHALT, flags: 0, lanes: 2,
      });
    }
  }
  for (let i = 0; i < 48; i++) {
    const x = 25 + i % 8 * 58;
    const y = 35 + Math.floor(i / 8) * 70;
    tile.areas.push({
      id: 1200 + i, cls: i % 2 === 0 ? AREA.PLAZA : AREA.PARKING, z: 0,
      rings: [Float32Array.of(x, y, x + 27, y + 2, x + 30, y + 28, x + 14, y + 25, x, y + 31)],
    });
  }
  return tile;
}

test('terrain, roads and areas meet the 30 ms dense L0 budget', t => {
  const tile = denseTile();
  const opts = { detail: 1, level: 0 };
  function run() {
    const start = performance.now();
    const meshes = [...ground.buildTerrain(tile, opts).meshes, ...ground.buildRoads(tile, opts), ...ground.buildAreas(tile, opts)];
    return { meshes, duration: performance.now() - start };
  }
  const cold = run().duration;
  for (let i = 0; i < 12; i++) run();
  // Wall-clock p95 of single builds failed under load (wave 28: 30.9-35.2 ms in
  // the suite, 19-24 ms alone). Like the waterfront budget, assert thread CPU
  // time, which excludes preemption, amortised over batches for the coarse
  // Windows clock. Wall quantiles stay as diagnostics.
  const timings = [], cpu = [];
  let meshes;
  for (let batch = 0; batch < 12; batch++) {
    const start = process.threadCpuUsage();
    for (let i = 0; i < 4; i++) {
      const result = run();
      timings.push(result.duration);
      meshes = result.meshes;
    }
    const { user, system } = process.threadCpuUsage(start);
    cpu.push((user + system) / 1000 / 4);
  }
  timings.sort((a, b) => a - b);
  cpu.sort((a, b) => a - b);
  const p50 = timings[Math.floor(timings.length / 2)];
  const wallP95 = timings[Math.ceil(timings.length * 0.95) - 1];
  const p95 = cpu[Math.ceil(cpu.length * 0.95) - 1];
  const fmt = number => number.toFixed(2);
  const triangles = meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
  const vertices = meshes.reduce((sum, mesh) => sum + mesh.positions.length / 3, 0);
  const lineVertices = tile.roads.reduce((sum, road) => sum + road.z.length, 0);
  const bytes = meshes.reduce((sum, mesh) => sum + meshBytes(mesh), 0);
  t.diagnostic(`${process.version}; ${tile.roads.length} lines, ${lineVertices} line vertices, ${tile.areas.length} areas`);
  t.diagnostic(`${meshes.length} meshes, ${vertices} vertices, ${triangles} triangles, ${bytes} mesh bytes`);
  t.diagnostic(`cold ${fmt(cold)} ms; 48 warmed runs, wall p50 ${fmt(p50)} ms, wall p95 ${fmt(wallP95)} ms, max ${fmt(timings.at(-1))} ms; CPU batch p95 ${fmt(p95)} ms/build`);
  assert.ok(p95 <= 30, `CPU batch p95 ground build time ${fmt(p95)} ms exceeds 30 ms`);
});

function meshBytes(mesh) {
  return mesh.positions.byteLength + mesh.normals.byteLength + (mesh.uvs?.byteLength ?? 0) + mesh.indices.byteLength
    + Object.values(mesh.attrs ?? {}).reduce((total, { array }) => total + array.byteLength, 0);
}

test('compact ground streams preserve signed origins, hard wall corners and wide roadway data', () => {
  const tile = {
    level: 0, zone: 0, size: 512, originX: -88064, originY: -105984,
    roads: [{ cls: ROAD.RESIDENTIAL, width: 8, pts: [1, 10, 10, 10, 30, 10, 40, 10], lanes: 2 }],
  };
  const meshes = Object.fromEntries(ground.buildRoads(tile).map(mesh => [mesh.key, mesh]));
  const kerb = meshes['gnd.kerb'];
  assert.equal(kerb.positions.length / 3, 32, 'four walls share two vertices per straight joint');
  assert.equal(kerb.indices.length / 3, 24);
  assert.ok([...kerb.attrs.aGroundStyle.array].every(value => value === KERB.LIMESTONE));
  assert.deepEqual([...kerb.attrs.aGroundOrigin.array.subarray(0, 2)], [-172, -207]);
  assert.ok(kerb.normals instanceof Int8Array);
  assert.ok(kerb.indices instanceof Uint16Array);
  assert.ok(indexArray(65536, 3) instanceof Uint16Array);
  assert.ok(indexArray(65537, 3) instanceof Uint32Array);
  const [bent] = ground.buildRoads({ ...tile, roads: [{ ...tile.roads[0], pts: [1, 10, 20, 10, 20, 30] }] })
    .filter(mesh => mesh.key === 'gnd.kerb');
  assert.equal(bent.positions.length / 3, 32, 'three sections split vertices at a right-angle crease');
  const [runway] = ground.buildRoads({ ...tile, originX: 3.125, roads: [{ cls: ROAD.RUNWAY, width: 600, pts: [1, 1, 500, 1] }] });
  assert.ok(runway.uvs instanceof Float32Array, 'noncanonical origins retain metre UVs');
  assert.deepEqual([...runway.attrs.aGround.array.subarray(0, 4)], [0, -300, -501, 300]);
  const [{ attrs: { aGroundUv } }] = ground.buildTerrain(tile).meshes;
  assert.ok(aGroundUv.array instanceof Uint16Array);
  assert.deepEqual([...aGroundUv.array.subarray(0, 8)], [1, 1, 65535, 1, 1, 65535, 65535, 65535]);
});

test('named Lisbon pavements, Porto granite and Madeiran pebble mosaics reach mesh attributes', () => {
  const tileAt = (zone, lon, lat) => {
    const [x, y] = tileOf(0, ...project(zone, lon, lat));
    return { zone, originX: x * 512, originY: y * 512, size: 512, level: 0 };
  };
  const lisbon = tileAt(0, -9.1414, 38.714);
  const porto = tileAt(0, -8.611, 41.1456);
  const funchal = tileAt(1, -16.908, 32.649);
  const plaza = { cls: AREA.PLAZA, rings: [[2, 2, 40, 2, 40, 40, 2, 40]] };
  const named = [
    ['Praça Dom Pedro IV', PAVING.ROSSIO], ['PRAÇA LUÍS DE CAMÕES', PAVING.CAMOES], ['Rua Garrett', PAVING.CHIADO],
    ['Avenida da Liberdade', PAVING.LIBERDADE], ['Praça dos Restauradores', PAVING.RESTAURADORES],
    ['Largo desconhecido', PAVING_MOTIF.WAVES],
  ];
  for (const [name, pattern] of named) {
    const [mesh] = ground.buildAreas({ ...lisbon, areas: [{ ...plaza, name }] });
    assert.equal(mesh.key, 'gnd.calcada');
    assert.ok(mesh.attrs.aGroundStyle.array.every(value => value === pattern), name);
  }
  const [northernPlaza] = ground.buildAreas({ ...porto, areas: [{ ...plaza, name: 'Praça do Rossio' }] });
  assert.equal(northernPlaza.key, 'gnd.sett');
  assert.equal(northernPlaza.attrs.aGroundStyle.array[0], PAVING.GRANITE);
  assert.equal(pavingRegion(porto).kerb, KERB.GRANITE);
  const [islandPlaza] = ground.buildAreas({ ...funchal, areas: [{ ...plaza, name: 'Praça do Município' }] });
  assert.equal(islandPlaza.key, 'gnd.calcada');
  assert.equal(islandPlaza.attrs.aGroundStyle.array[0], PAVING_MOTIF.CHEQUER);
  assert.equal(pavingRegion(funchal).kerb, KERB.BASALT);
  const road = { cls: ROAD.PEDESTRIAN, name: 'Rua Garrett', pts: [1, 1, 30, 1], surface: SURF.SETT };
  const [pedestrian] = ground.buildRoads({ ...lisbon, roads: [road] });
  assert.equal(pedestrian.key, 'gnd.calcada');
  assert.equal(pedestrian.attrs.aGroundStyle.array[0], PAVING.CHIADO);
  assert.equal(calcadaPattern({ name: 'Praça dos Restauradores' }, pavingRegion(porto)), PAVING.GRANITE);
});

test('box-filtered periodic paving converges to the duty cycle as the pixel footprint grows', () => {
  const duty = 0.24;
  for (const size of [0.002, 0.09, 0.35, 0.65, 1, 2]) {
    const samples = Float64Array.from({ length: 1024 }, (_, i) => filteredBand(-8 + (i + 0.5) / 1024, duty, size));
    const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
    assert.ok(Math.abs(mean - duty) < 0.001);
  }
  const variance = size => Array.from({ length: 1024 }, (_, i) => filteredBand((i + 0.5) / 1024, duty, size))
    .reduce((sum, value) => sum + (value - duty) ** 2, 0) / 1024;
  const samples = [0.002, 0.09, 0.35, 0.65, 1].map(variance);
  assert.ok(samples.every((value, i) => i === 0 || value < samples[i - 1]));
  assert.equal(samples.at(-1), 0);
});

test('baked Camões tile stays below 60% of the Wave 2 mesh allocation', t => {
  const file = 'data/tiles-lisbon-flat/0/0/-172/-207.bin.gz';
  if (!existsSync(file)) return t.skip('baked Lisbon tiles are unavailable');
  const zipped = readFileSync(file);
  const baselineHash = '5a49e85b315ef403c33187f0d997f9b8ac534fc869a929f9ee2efccda1413e47';
  if (createHash('sha256').update(zipped).digest('hex') !== baselineHash) return t.skip('baked Lisbon tile differs from the measured Wave 2 fixture');
  const tile = decodeTile(gunzipSync(zipped));
  const meshes = [...ground.buildTerrain(tile).meshes, ...ground.buildRoads(tile), ...ground.buildAreas(tile), ...ground.buildWater(tile)];
  // Measured with the Wave 2 builders and this baked Lisbon flat-slice tile.
  const compact = meshes.reduce((sum, mesh) => sum + meshBytes(mesh), 0);
  const before = 3_557_748;
  t.diagnostic(`${compact} current bytes, ${before} Wave 2 reference bytes`);
  assert.ok(compact <= before * 0.60);
});

test('surface and elevated metro renders as rail; tunnels stay hidden by roads.js', () => {
  assert.equal(roadKind({ cls: ROAD.SUBWAY, flags: 0 }), 'rail');
  assert.equal(roadKind({ cls: ROAD.FUNICULAR, flags: 0 }), 'rail');
  assert.equal(roadKind({ cls: ROAD.TRAM, flags: 0 }), 'tram');
});
