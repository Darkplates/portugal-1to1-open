import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { LC, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { sampleAlpineGround } from '../../client/ground/alpine.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { createTerrainMaterial } from '../../client/ground/materials.js';

const zone = ZONE.MAINLAND;
const base = [0.20, 0.28, 0.09];
const [x, y] = project(zone, -7.608, 40.323);

test('Estrela alpine pigment gains granite on steep convex ground and leaves control regions intact', () => {
  const location = { zone, x, y, h: 1810, slope: 0, base };
  const gentle = sampleAlpineGround(location);
  const rocky = sampleAlpineGround({ ...location, slope: 0.38, convexity: 0.65 });
  assert.ok(gentle.weight === 1 && gentle.color[2] > base[2] + 0.04);
  assert.ok(rocky.rock > 0.95 && rocky.rock >= gentle.rock);
  assert.equal(sampleAlpineGround({ ...location, h: 1550 }).color, base);
  assert.equal(sampleAlpineGround({ ...location, coverage: 0 }).color, base);
  for (const [lon, lat, h] of [[-7.115, 40.039, 765], [-7.546, 41.19, 350]]) {
    const [e, n] = project(zone, lon, lat);
    assert.equal(sampleAlpineGround({ ...location, x: e, y: n, h }).color, base);
  }
});

test('terrain material consumes alpine attributes after Landscape colour with a zero default', () => {
  class MeshStandardMaterial { constructor(parameters) { Object.assign(this, parameters); } }
  const material = createTerrainMaterial({ THREE: { MeshStandardMaterial } });
  const shader = {
    uniforms: {}, vertexShader: '#include <begin_vertex>',
    fragmentShader: '#include <color_fragment>\n#include <roughnessmap_fragment>',
  };
  material.onBeforeCompile(shader);
  assert.deepEqual(material.defaultAttributeValues.aGroundAlpine, [0, 0, 0, 0]);
  assert.match(shader.vertexShader, /aGroundAlpine.xy \+ position.xz/);
  assert.match(shader.fragmentShader, /<color_fragment>[\s\S]*groundAlpine\(diffuseColor.rgb\)/);
});

test('alpine coverage excludes mapped liquid and pavement, including on high tiles', () => {
  const tile = emptyTile(zone, 0, ...tileOf(0, x, y));
  tile.terrain.heights.fill(1780);
  tile.landcover.cls.fill(LC.GRASS);
  tile.landcover.cls[0] = LC.WATER;
  tile.landcover.cls[1] = LC.ROAD_SURFACE;
  const { aGroundAlpine: { array } } = buildTerrain(tile).meshes[0].attrs;
  assert.deepEqual([...array.slice(0, 12)], [tile.originX, tile.originY, 0, 0,
    tile.originX, tile.originY, 0, 0, tile.originX, tile.originY, 0, 1]);
});

test('v8 Estrela carries continuous alpine coverage at L0, L1 and L2', {
  skip: !existsSync('data/tiles-v8/manifest.json') && 'The v8 bake is unavailable',
}, t => {
  for (const level of [0, 1, 2]) {
    const [tx, ty] = tileOf(level, x, y);
    const tile = decodeTile(gunzipSync(readFileSync(`data/tiles-v8/0/${level}/${tx}/${ty}.bin.gz`)));
    const mesh = buildTerrain(tile).meshes[0];
    const data = mesh.attrs.aGroundAlpine.array;
    let active = 0, granite = 0, difference = 0;
    for (let i = 0; i < data.length / 4; i++) {
      const h = mesh.positions[i * 3 + 1];
      if (h < 1700 || !data[i * 4 + 3]) continue;
      const probe = sampleAlpineGround({ zone, x: data[i * 4] + mesh.positions[i * 3],
        y: data[i * 4 + 1] - mesh.positions[i * 3 + 2], h, slope: 1 - mesh.normals[i * 3 + 1],
        convexity: data[i * 4 + 2], base });
      granite += Number(probe.rock > 0.7);
      difference += probe.color.reduce((sum, value, j) => sum + Math.abs(value - base[j]), 0);
      active++;
    }
    assert.ok(active > 50 && granite > 10 && difference / active > 0.15);
    t.diagnostic(`L${level}: ${active} high open-cover samples, ${granite} granite-dominant, mean RGB shift ${(difference / active).toFixed(3)}`);
  }
});
