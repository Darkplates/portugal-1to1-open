import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { drawdownWeight } from '../../client/ground/drawdown-material.js';
import { drawdownShore, isInlandLake } from '../../client/ground/inland-shore.js';
import { createGroundMaterials } from '../../client/ground/materials.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { groundPaintLayers, rasterGroundColors } from '../../client/ground/texture.js';
import { AREA, LC, ROAD } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';

const teal = ([r, g, b]) => r < g && g < b;
const tileAt = (key, version = 8) => new URL(`../../data/tiles-v${version}/${key}.bin.gz`, import.meta.url);
const readTile = path => decodeTile(gunzipSync(readFileSync(path)));

function lakeTile() {
  return {
    zone: 0, level: 0, size: 32, originX: 0, originY: 0,
    terrain: { n: 9, heights: new Float32Array(81).fill(127) },
    landcover: { n: 4, cls: new Uint8Array(16).fill(LC.WATER) },
    areas: [{ cls: AREA.WATER, name: 'Albufeira de Teste', z: 125,
      rings: [Float32Array.of(0, 0, 30, 0, 30, 12, 0, 20)] }],
  };
}

test('a reservoir has earth pigment above its plane and inside the mapped lake extent', () => {
  const tile = lakeTile(), size = 64;
  const bitmap = rasterGroundColors(tile, size);
  const fallback = rasterGroundColors({ ...tile, areas: [] }, size);
  const [mesh] = buildTerrain(tile).meshes;
  const [mask, level, height] = mesh.attrs.aGroundShore.array.subarray(3 * (2 * 9 + 4));
  assert.equal(mask, 1);
  assert.equal(drawdownWeight(127 - level, height), 1);
  assert.equal(drawdownWeight(124 - level, height), 0);
  for (let i = 0; i < bitmap.length; i += 4) {
    assert.ok(!teal(bitmap.subarray(i, i + 3)) && !teal(fallback.subarray(i, i + 3)));
  }
  assert.deepEqual(groundPaintLayers(tile), []);
  assert.equal(groundPaintLayers({ ...tile, areas: [{ ...tile.areas[0], name: 'Rio de Teste' }] }).length, 1);
  assert.ok(tile.landcover.cls.every(value => value === LC.WATER));
});

function contourTile(landcoverOffset, n) {
  const size = 128, step = size / (n - 1), cells = 16;
  const waterline = x => 18 + 0.43 * x;
  const tile = lakeTile();
  tile.size = size;
  tile.terrain = { n, heights: Float32Array.from({ length: n * n }, (_, i) =>
    125 + (Math.floor(i / n) * step - waterline((i % n) * step)) * 0.45) };
  tile.landcover = { n: cells, cls: Uint8Array.from({ length: cells ** 2 }, (_, i) => {
    const x = (i % cells + 0.5) * 8, y = (Math.floor(i / cells) + 0.5) * 8;
    return y <= waterline(x) + landcoverOffset ? LC.WATER : LC.SCRUB;
  }) };
  tile.areas[0].rings = [Float32Array.of(0, 0, 128, 0, 128, 128, 0, 128)];
  return { tile, waterline };
}

function terrainDrawdown(tile) {
  const [mesh] = buildTerrain(tile).meshes;
  const { n } = tile.terrain;
  const stream = mesh.attrs.aGroundShore;
  const sample = offset => terrainSampler({
    size: tile.size, terrain: { n, heights: Float32Array.from({ length: n ** 2 }, (_, i) => stream.array[i * 3 + offset]) },
  });
  const maskAt = sample(0), levelAt = sample(1), heightAt = sample(2), elevation = terrainSampler(tile);
  return (x, y) => {
    const mask = maskAt(x, y);
    if (!mask) return 0;
    return mask * drawdownWeight(elevation(x, y) - levelAt(x, y) / mask, Math.abs(heightAt(x, y) / mask));
  };
}

for (const n of [33, 9]) test(`drawdown follows the oblique height contour on a ${n}-node grid`, t => {
  const { tile, waterline } = contourTile(9, n);
  const shifted = contourTile(-4, n).tile;
  const drawdown = terrainDrawdown(tile), shiftedDrawdown = terrainDrawdown(shifted);
  let last, longestStep = 0, sum = 0, squared = 0, count = 0;
  for (let x = 20; x <= 107; x += 0.25) {
    let low = waterline(x) + 7, high = low + 22;
    for (let i = 0; i < 17; i++) {
      const y = (low + high) / 2;
      assert.equal(drawdown(x, y), shiftedDrawdown(x, y));
      if (drawdown(x, y) > 0.5) low = y;
      else high = y;
    }
    const y = (low + high) / 2, freeboard = (y - waterline(x)) * 0.45;
    sum += freeboard;
    squared += freeboard ** 2;
    count++;
    if (last !== undefined) longestStep = Math.max(longestStep, Math.abs(y - last - 0.43 * 0.25));
    last = y;
    assert.ok(drawdown(x, waterline(x) - 1) < 0.01);
    assert.ok(drawdown(x, waterline(x) + 0.5) > 0.99);
  }
  const deviation = Math.sqrt(Math.max(0, squared / count - (sum / count) ** 2));
  assert.ok(Math.abs(sum / count - 7.95) < 0.002);
  assert.ok(deviation < 0.002 && longestStep < 0.002);
  t.diagnostic(`${count} probes; elevation SD ${deviation.toFixed(5)} m; max residual step ${longestStep.toFixed(5)} m`);
});

test('a natural lake keeps its inland classification and emits no drawdown payload', () => {
  const tile = lakeTile();
  tile.areas[0].name = 'Lagoa Azul';
  assert.equal(isInlandLake(tile.areas[0]), true);
  assert.equal(drawdownShore(tile, tile.size, 4), undefined);
  assert.equal(buildTerrain(tile).meshes[0].attrs.aGroundShore, undefined);
  assert.deepEqual(groundPaintLayers(tile), []);
});

test('Alqueva stops at the full-supply elevation, outline and islands', () => {
  const tile = lakeTile();
  Object.assign(tile.areas[0], {
    id: -8988700, name: 'Albufeira de Alqueva', z: 145.7,
    rings: [Float32Array.of(0, 0, 28, 0, 28, 28, 0, 28), Float32Array.of(18, 8, 18, 12, 22, 12, 22, 8)],
  });
  const shore = drawdownShore(tile, tile.size, 4);
  const out = new Float32Array(3);
  assert.ok(shore(8, 8, out, 0));
  const [mask, level, height] = out;
  assert.equal(mask, 1);
  assert.ok(height < 0);
  assert.equal(drawdownWeight(150 - level, -height), 1);
  assert.equal(drawdownWeight(152 - level + 0.0001, -height), 0);
  assert.equal(drawdownWeight(145.69 - level, -height), 0);
  assert.equal(shore(29, 8, out, 0), false);
  assert.equal(shore(20, 10, out, 0), false);
  assert.equal(shore(0, 8, out, 0), true);
});

test('the run-of-river band is shallow and gives paved and developed cells a buffer', () => {
  const tile = lakeTile();
  tile.areas[0].id = -18334925;
  tile.areas[0].rings = [Float32Array.of(0, 0, 32, 0, 32, 32, 0, 32)];
  tile.landcover = { n: 8, cls: new Uint8Array(64).fill(LC.WATER) };
  for (const [row, cover] of [[2, LC.RESIDENTIAL], [3, LC.ROAD_SURFACE], [4, LC.INDUSTRIAL]]) {
    tile.landcover.cls[row * 8 + 5] = cover;
  }
  const shore = drawdownShore(tile, tile.size, 4);
  const out = new Float32Array(3);
  assert.equal(shore(20, 13, out, 0), false);
  assert.equal(shore(16, 13, out, 0), false);
  assert.equal(shore(4, 13, out, 0), true);
  assert.equal(out[2], 1.5);
  assert.equal(drawdownWeight(1.5, 1.5), 0);
});

test('water cells inpaint from nearby vegetation without retaining the coarse shore edge', () => {
  const { tile } = contourTile(9, 33);
  const dry = { ...tile, landcover: { ...tile.landcover, cls: new Uint8Array(16 ** 2).fill(LC.SCRUB) } };
  const pixels = rasterGroundColors(tile, 128), reference = rasterGroundColors(dry, 128);
  for (let x = 20; x < 108; x++) {
    const shore = 18 + 0.43 * x + 9;
    for (let y = Math.floor(shore - 4); y < shore + 8; y++) {
      const i = ((127 - y) * 128 + x) * 4;
      assert.deepEqual(pixels.subarray(i, i + 4), reference.subarray(i, i + 4));
    }
  }
});

test('terrain material shades drawdown from the live vertex elevation after the landscape albedo', () => {
  class Material { constructor(options) { Object.assign(this, options); } }
  class Value {}
  const THREE = {
    MeshStandardMaterial: Material, ShaderMaterial: Material, Color: Value,
    Vector2: Value, Vector3: Value, Vector4: Value, Matrix4: Value,
  };
  const material = createGroundMaterials({ THREE, uniforms: {} })['gnd.terrain'];
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>',
    fragmentShader: '#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>' };
  material.onBeforeCompile(shader);
  assert.deepEqual(material.defaultAttributeValues.aGroundShore, [0, 0, 0]);
  assert.match(shader.vertexShader, /vGroundElevation = position.y;/);
  const fragment = shader.fragmentShader;
  const albedo = fragment.indexOf('lsShadeTerrain(diffuseColor.rgb');
  const alpine = fragment.indexOf('groundAlpine(diffuseColor.rgb)');
  const drawdown = fragment.indexOf('groundDrawdown(diffuseColor.rgb)');
  assert.ok(albedo > fragment.indexOf('#include <color_fragment>'));
  assert.ok(alpine > albedo && drawdown > alpine);
});

test('a natural reservoir shore keeps its gradient while a mapped quay keeps its cut', () => {
  const tile = lakeTile();
  for (let j = 0; j < tile.terrain.n; j++) tile.terrain.heights.fill(123 + j, 9 * j, 9 * (j + 1));
  const { meshes, heightAt } = buildTerrain(tile);
  assert.deepEqual(meshes.map(mesh => mesh.key), ['gnd.terrain']);
  assert.equal(heightAt(16, 16), terrainSampler(tile)(16, 16));
  tile.roads = [{ cls: ROAD.WALL, name: 'Quay', pts: Float32Array.of(1, 21, 28, 14) }];
  const bank = buildTerrain(tile).meshes.find(mesh => mesh.key === 'gnd.bank');
  assert.ok(bank?.indices.length > 0);
  assert.ok(bank.attrs.aGroundStyle.array.every(style => style === 1));
  for (let i = 0; i < bank.indices.length; i += 3) {
    const [a, b, c] = Array.from(bank.indices.subarray(i, i + 3), index => 3 * index);
    const p = bank.positions, n = bank.normals;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    assert.ok((uy * vz - uz * vy) * n[a] + (ux * vy - uy * vx) * n[a + 2] > 0);
  }
});

test('bank shading supplies positive earth luminance even without a direct sun dot product', t => {
  class Material { constructor(options) { Object.assign(this, options); } }
  class Value {}
  const THREE = {
    MeshStandardMaterial: Material, ShaderMaterial: Material, Color: Value,
    Vector2: Value, Vector3: Value, Vector4: Value, Matrix4: Value,
  };
  const uNight = { value: 0 }, bank = createGroundMaterials({ THREE, uniforms: { uNight } })['gnd.bank'];
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>',
    fragmentShader: '#include <color_fragment>\n#include <emissivemap_fragment>' };
  bank.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uGroundBankNight, uNight);
  const bounce = Number(shader.fragmentShader.match(/totalEmissiveRadiance \+= diffuseColor\.rgb \* \(([\d.]+)/)?.[1]);
  const earth = Number(shader.fragmentShader.match(/vec3 earth = diffuseColor\.rgb \* \(([\d.]+)/)?.[1]);
  const palette = [16, 8, 0].map(shift => (((bank.color >> shift & 255) / 255 + 0.055) / 1.055) ** 2.4);
  const floor = bounce * earth * (palette[0] * 0.2126 + palette[1] * 0.7152 + palette[2] * 0.0722);
  assert.ok(floor >= 0.02);
  assert.match(shader.fragmentShader, /1\.0 - clamp\(uGroundBankNight, 0\.0, 1\.0\)/);
  t.diagnostic(`Daylight earth luminance floor from sky bounce: ${floor.toFixed(5)} linear`);
});

for (const [site, key] of [['Alqueva', '0/0/116/-308'], ['Castelo do Bode', '0/0/-30/-27'],
  ['Furnas', '4/0/10/45'], ['Alqueva L2', '0/2/7/-20'], ['Alqueva L3', '0/3/1/-5']]) {
  const path = tileAt(key);
  test(`v8 ${site} keeps reservoir water out of the paint and natural lake walls out of terrain`, {
    skip: !existsSync(path) && 'v8 tiles are absent',
  }, () => {
    const tile = readTile(path), bitmap = rasterGroundColors(tile, 128);
    assert.ok(tile.landcover.cls.includes(LC.WATER));
    for (let i = 0; i < bitmap.length; i += 4) assert.ok(!teal(bitmap.subarray(i, i + 3)));
    assert.ok(groundPaintLayers(tile).every(layer => layer.color !== '#386e73'));
    assert.ok(!buildTerrain(tile).meshes.some(mesh => mesh.key === 'gnd.bank'));
  });
}

for (const [site, key] of [['Ria Formosa', '0/0/34/-576'], ['Tagus', '0/0/-172/-208'], ['Douro', '0/0/-79/319']]) {
  const path = tileAt(key);
  test(`v8 ${site} retains marine or river pigmentation and quay geometry`, {
    skip: !existsSync(path) && 'v8 tiles are absent',
  }, () => {
    const tile = readTile(path), bitmap = rasterGroundColors(tile, 128);
    let water = 0;
    for (let i = 0; i < bitmap.length; i += 4) water += Number(teal(bitmap.subarray(i, i + 3)));
    assert.ok(water > 1_000);
    assert.ok(groundPaintLayers(tile).some(layer => layer.color === '#386e73'));
    assert.ok(buildTerrain(tile).meshes.some(mesh => mesh.key === 'gnd.bank'));
  });
}
