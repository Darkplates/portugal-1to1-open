import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildTerrain, prepareWaterfront } from '../../client/ground/build.js';
import { groundSurface } from '../../client/ground/ground-surface.js';
import { rasterGroundColors } from '../../client/ground/texture.js';
import { SETTLED_GUTTER, SETTLED_MASK_SIDE } from '../../client/ground/settled-surface.js';
import { build as buildLandscape, prepare as prepareLandscape } from '../../client/landscape/build.js';
import { createLandscapeMaterial } from '../../client/landscape/materials.js';
import { applyVolcanicTerrainFinish } from '../../client/landscape/cliff-lithology.js';
import { build as buildOcean, lowerSeaFloor, prepare as prepareOcean } from '../../client/ocean/build.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { foamPattern } from '../../client/ocean/pattern.js';
import { REGIONS } from '../../client/ocean/regions.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';

const root = new URL('../../', import.meta.url);
const sites = [
  ['belem', 38.6908, -9.2146, 0],
  ['rocha', 37.09584517, -8.38493884, 1],
  ['vf-air-close', 39.2165, -7.785, 0],
  ['culatra', 36.99381, -7.83664, 0],
  ['arieiro', 32.7353, -16.9286, 0],
];

class FixtureArrayTexture extends auditThree.DataTexture {
  constructor(pixels, width, height, depth) {
    super(pixels, width, height);
    this.depth = depth;
  }
  addLayerUpdate() {}
}

const THREE = { ...auditThree, RedFormat: 'red', NearestFilter: 'nearest', LinearFilter: 'linear',
  LinearMipmapLinearFilter: 'mipmap', DataArrayTexture: FixtureArrayTexture };
const quality = { value: 2 };
const builtOptions = { quality: 'high', detail: 1 };
const southFirst = (positions, size) => Array.from({ length: positions.length / 3 }, (_, i) =>
  [positions[3 * i] / size, -positions[3 * i + 2] / size]);

function bitmap(tile, width) {
  const { surface } = groundSurface(tile, true);
  const frontage = surface?.paving;
  const height = width + (surface ? SETTLED_GUTTER + SETTLED_MASK_SIDE + (frontage?.side ?? 0) : 0);
  const base = rasterGroundColors(tile, width);
  const pixels = new Uint8Array(width * height * 4);
  pixels.fill(255);
  pixels.set(base);
  if (surface) {
    for (let y = width; y < height; y++) pixels.set(base.subarray(base.length - width * 4), y * width * 4);
    for (let y = 0; y < SETTLED_MASK_SIDE; y++) {
      pixels.set(surface.mask.subarray(y * SETTLED_MASK_SIDE * 4, (y + 1) * SETTLED_MASK_SIDE * 4),
        (width + SETTLED_GUTTER + y) * width * 4);
    }
    if (frontage) for (let y = 0; y < frontage.side; y++) {
      pixels.set(frontage.pixels.subarray(y * frontage.side * 4, (y + 1) * frontage.side * 4),
        (height - frontage.side + y) * width * 4);
    }
  }
  return { width, height, pixels };
}

export async function writeTerrainFixtures(directory, create) {
  const layouts = new Set();
  for (const [name, lat, lon, level] of sites) {
    const zone = zoneForLonLat(lon, lat), [east, north] = project(zone, lon, lat);
    const [x, y] = tileOf(level, east, north);
    const key = `${zone}/${level}/${x}/${y}`;
    const path = new URL(`data/tiles-v10/${key}.bin.gz`, root);
    if (!existsSync(path)) throw new Error(`Missing ${path.pathname}`);
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    await Promise.all([prepareLandscape(tile), prepareOcean(tile), prepareWaterfront(tile)]);
    const ocean = buildOcean(tile, builtOptions).data;
    const landscape = buildLandscape(tile, builtOptions).data;
    const [mesh] = buildTerrain(tile, builtOptions).meshes;
    const positions = lowerSeaFloor(mesh.positions, ocean, tile.size);
    const atlas = createCoastAtlas(THREE);
    atlas.set(key, { ...tile, plugins: { ocean } });
    atlas.update(zone, tile.originX, tile.originY);
    const ctx = { THREE, player: { zone }, origin: { e: tile.originX, n: tile.originY },
      services: { ocean: { coastalUniforms: atlas.uniforms } }, uniforms: { uSeason: { value: 0.47 } } };
    const map = bitmap(tile, level === 0 ? 512 : 256);
    const material = create(ctx, map);
    material.coastalEffects.oSwashEnabled.value = Number(level === 0 && Boolean(ocean?.beach));
    material.coastalEffects.oSeabedEnabled.value = ocean?.marine ? ocean.enclosed ? 2 : 1 : 0;
    const landscapeMaterial = createLandscapeMaterial(ctx, quality);
    landscapeMaterial.apply(material, landscape);
    if (zone === 1) applyVolcanicTerrainFinish(material, tile, null);
    const shader = standardShader();
    material.onBeforeCompile(shader);
    const layout = material.settledAtlas.value[1] > 0 ? 'settled' : 'plain';
    layouts.add(layout);

    const uv = southFirst(positions, tile.size);
    const vertices = new Float32Array(positions.length / 3 * 8);
    for (let i = 0; i < uv.length; i++) {
      vertices.set(positions.subarray(i * 3, i * 3 + 3), i * 8);
      vertices.set(mesh.normals.subarray(i * 3, i * 3 + 3), i * 8 + 3);
      vertices.set(uv[i], i * 8 + 6);
    }
    const chunks = [];
    const put = array => chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
    const int = n => put(Int32Array.of(n));
    const string = s => { const bytes = Buffer.from(s); int(bytes.length); chunks.push(bytes); };
    string(layout);
    int(vertices.length / 8);
    int(mesh.indices.length);
    put(vertices);
    put(Uint32Array.from(mesh.indices));

    const uniforms = Object.entries(shader.uniforms).filter(([, u]) => u.value != null);
    const values = uniforms.filter(([, u]) => typeof u.value === 'number' || ArrayBuffer.isView(u.value) || Array.isArray(u.value));
    const fixtureUniforms = [...values.map(([id, u]) => [id, u.value]), ['testSize', tile.size],
      ['oOrigin', [tile.originX, -tile.originY]], ['oPreset', -1], ['oTime', 3.7], ['oSwell', 2], ['oTide', 0.9], ['oZone', zone],
      ['oRegionA', REGIONS.flatMap(([e, n, rx, ry]) => [e - tile.originX, tile.originY - n, rx, ry])],
      ['oRegionB', REGIONS.flatMap(([, , , , a, b, inner]) => [a, b, inner, 0])]];
    int(fixtureUniforms.length);
    for (const [id, value] of fixtureUniforms) {
      string(id);
      const elements = typeof value === 'number' ? [value] : value.flatMap?.(v => v?.values ?? v) ?? Array.from(value);
      int(elements.length);
      put(Float32Array.from(elements));
    }

    const pattern = foamPattern();
    const textures = [['map', { image: map.pixels, width: map.width, height: map.height }],
      ['oFoamPattern', { image: pattern, width: 128, height: 128, generateMipmaps: true }],
      ...uniforms.filter(([, u]) => u.value instanceof THREE.DataTexture).map(([id, u]) => [id, u.value])];
    int(textures.length);
    for (const [id, texture] of textures) {
      const { width, height, image, depth = 1 } = texture;
      const red = texture.format === THREE.RedFormat;
      const layers = depth === 1 ? 1 : 8;
      string(id);
      [width, height, layers, Number(red), Number(depth > 1),
        Number(id === 'map' || texture.generateMipmaps), Number(id === 'map' || texture.minFilter !== THREE.NearestFilter)]
        .forEach(int);
      put(image.subarray(0, width * height * layers * (red ? 1 : 4)));
    }
    writeFileSync(join(directory, `${name}.tile`), Buffer.concat(chunks));
    landscapeMaterial.dispose();
    atlas.dispose();
    console.log(name, key, `bitmap ${map.width}x${map.height}`, `${mesh.indices.length / 3} triangles`,
      `swash ${material.coastalEffects.oSwashEnabled.value}, seabed ${material.coastalEffects.oSeabedEnabled.value}`);
  }
  return layouts;
}
