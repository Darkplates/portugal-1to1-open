// Headless coastal visibility replay. The real worker supplies render buffers
// and its ground paint. Use the same Ocean depth and occupancy inputs as the
// mount path, then rasterise opaque surfaces at a fixed tide and camera pose.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { LC, TILE_SIZE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { lowerSeaFloor, seatLegacyMarineWater } from '../../client/ocean/build.js';
import { visualTide } from '../../client/ocean/waves.js';
import { coastBox, coastForTile, prepareCoast } from '../../client/ground/coast-source.js';
import { COAST_SEA } from '../../client/ground/coastline.js';
import { prepareCliffMount } from '../../client/landscape/cliff-job.js';
import { coastalShards } from '../../client/landscape/coastal-survey.js';
import { intersectsSagresRock } from '../../client/landscape/sagres-shore.js';
import { GroundBitmapCanvas } from './ground-bitmap-canvas.mjs';
import { clientReader } from './w354-r10-client.mjs';

export const cameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r13.json'));
const palette = {
  land: [143, 143, 125], platform: [182, 170, 147], sand: [218, 187, 131], rock: [119, 112, 106],
  sea: [64, 117, 129], water: [64, 103, 116], road: [136, 129, 115], building: [209, 195, 176],
  roof: [160, 89, 62], grass: [142, 152, 101], sky: [166, 199, 222],
};
const colours = { terrainSand: [239, 133, 34], sand: [255, 91, 157], platformSand: [235, 230, 114],
  land: [134, 136, 132], platform: [115, 107, 124], rock: [87, 94, 103], sea: [33, 99, 145], water: [49, 117, 132],
  road: [174, 96, 63], building: [185, 186, 190], roof: [152, 104, 98], grass: [108, 135, 105], sky: [166, 199, 222] };
const surfaceKeys = Object.keys(colours);
const kindId = kind => surfaceKeys.indexOf(kind);

function meshKind(mesh) {
  const { key } = mesh;
  if (key === 'gnd.terrain') return 'land';
  if (key === 'gnd.platform') return 'platform';
  if (key === 'gnd.sand') return 'sand';
  if (key.startsWith('cliff.') || key === 'gnd.rock') return 'rock';
  if (key === 'gnd.water' || key === 'ocean.lake') return 'water';
  if (key.includes('roof')) return 'roof';
  if (key.startsWith('bld.') || key.startsWith('arch.')) return 'building';
  if (key === 'gnd.grass') return 'grass';
  return 'road';
}

const readRaw = (level, x, y) => {
  try {
    return decodeTile(gunzipSync(readFileSync(`data/tiles-v10/0/${level}/${x}/${y}.bin.gz`)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
};

class Texture {
  addLayerUpdate() {}
  dispose() {}
}

export function makeCoastalReader(read = clientReader()) {
  const cache = new Map();
  return async (x, y, level) => {
    const key = `0/${level}/${x}/${y}`;
    if (cache.has(key)) return cache.get(key);
    const original = globalThis.OffscreenCanvas;
    let payload;
    try {
      globalThis.OffscreenCanvas = GroundBitmapCanvas;
      payload = await read(x, y, level);
    } finally {
      globalThis.OffscreenCanvas = original;
    }
    const raw = readRaw(level, x, y);
    const data = payload.plugins.ocean ?? {};
    if (payload.sea) {
      const implicit = data.implicitPlatform;
      const result = { payload, raw, meshes: implicit ? [implicit] : [] };
      cache.set(key, result);
      return result;
    }
    await prepareCoast(payload);
    const marine = data.kind === 2 || data.marine || data.shore;
    let ground;
    const meshes = payload.meshes.filter(mesh => !mesh.seaSurface && mesh.key !== 'fallback.sea').map(mesh => {
      if (mesh.key === 'gnd.terrain') {
        ground = marine ? { ...mesh, positions: lowerSeaFloor(mesh.positions, data, payload.size) } : mesh;
        return ground;
      }
      if (mesh.key === 'gnd.water' && marine && mesh.attrs?.aWater) return {
        ...mesh, positions: seatLegacyMarineWater(mesh.positions, mesh.attrs.aWater),
      };
      return mesh;
    });
    const shards = coastalShards(payload);
    if (ground && shards?.length) {
      const overlays = meshes.filter(m => m.key === 'gnd.sand' ||
        m.key === 'gnd.platform' && intersectsSagresRock(payload));
      const cliff = prepareCliffMount({ tile: payload, quality: 'high', terrain: [ground], overlays }, shards);
      const patch = cliff.patches?.[0];
      if (patch) {
        meshes[meshes.indexOf(ground)] = { ...ground, ...patch.ground, key: 'gnd.terrain' };
        for (const face of patch.faces ?? []) meshes.push({ ...face, key: 'cliff.' + face.rock });
      }
      for (let i = 0; i < overlays.length; i++) {
        const update = cliff.overlays?.[i];
        if (!update) continue;
        const mesh = overlays[i];
        meshes[meshes.indexOf(mesh)] = { ...mesh, positions: update.positions ?? mesh.positions,
          indices: update.indices ?? mesh.indices, normals: update.normals ?? mesh.normals };
      }
    }
    const result = { payload, raw, meshes, coast: coastForTile(payload, { raw: true }) };
    cache.set(key, result);
    return result;
  };
}

function texel(bitmap, x, y, size) {
  if (!bitmap) return palette.land;
  const n = bitmap.width, i = Math.max(0, Math.min(n - 1, Math.floor(x * n / size)));
  const j = Math.max(0, Math.min(n - 1, Math.floor((1 - y / size) * n)));
  const p = (j * n + i) * 4;
  return [bitmap.data[p], bitmap.data[p + 1], bitmap.data[p + 2]];
}

function paleSand([r, g, b]) {
  return r >= 163 && r - g >= 12 && g - b >= 20 && r - b >= 48;
}

const area2 = (ax, ay, bx, by) => ax * by - ay * bx;
const clipNear = (a, b, c) => {
  const vertices = [];
  let previous = c;
  for (const next of [a, b, c]) {
    const outside = next[2] < 0.3, wasOutside = previous[2] < 0.3;
    if (outside !== wasOutside) {
      const t = (0.3 - previous[2]) / (next[2] - previous[2]);
      vertices.push(next.map((v, j) => previous[j] + (v - previous[j]) * t));
    }
    if (!outside) vertices.push(next);
    previous = next;
  }
  return vertices;
};

export async function renderCoastalView(camera, read, options = {}) {
  const { width = 640, height = 360, level = 0, zoom = 67, overlays = [], hideMesh } = options;
  const length = width * height, rgba = new Uint8Array(length * 4), debug = new Uint8Array(rgba.length);
  const hits = new Uint8Array(length).fill(kindId('sky'));
  const minimum = new Float32Array(length).fill(Infinity);
  const seaRejected = new Uint8Array(length);
  const heights = new Float32Array(length).fill(NaN);
  const eastAt = new Float32Array(length), northAt = new Float32Array(length);
  const [e, n] = project(0, camera.lon, camera.lat);
  const [southWestX, southWestY] = tileOf(level, e - 1150, n - 1150);
  const [northEastX, northEastY] = tileOf(level, e + 1150, n + 1150);
  const atlas = createCoastAtlas({ DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } });
  const tiles = new Map();
  for (let y = southWestY; y <= northEastY; y++) for (let x = southWestX; x <= northEastX; x++) {
    const value = await read(x, y, level);
    tiles.set(x + '/' + y, value);
    atlas.set(value.payload.key, value.payload);
  }
  atlas.update(0, e, n);
  const focal = height / (2 * Math.tan(zoom * Math.PI / 360));
  const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw), cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
  const tide = visualTide(new Date(Date.parse(camera.date + 'T00:00:00Z') + camera.time * 3_600_000));
  const tileSize = TILE_SIZE[level];
  const meters = ray => {
    const right = ray[0], up = ray[1];
    const along = cp - up * sp;
    return [-sy * along + right * cy, sp + up * cp, cy * along + right * sy];
  };
  const lookup = (easting, northing) => tiles.get(Math.floor(easting / tileSize) + '/' + Math.floor(northing / tileSize));
  const overMarineCover = (entry, x, y) => {
    if (!entry || entry.payload.sea) return true;
    const { raw } = entry;
    const { cls, n } = raw.landcover;
    const i = Math.max(0, Math.min(n - 1, Math.floor((x - raw.originX) * n / raw.size)));
    const j = Math.max(0, Math.min(n - 1, Math.floor((y - raw.originY) * n / raw.size)));
    return cls[j * n + i] === LC.SEA;
  };
  function pixel(index, kind, color, depth, h, east, north) {
    hits[index] = kindId(kind);
    minimum[index] = depth;
    heights[index] = h;
    eastAt[index] = east;
    northAt[index] = north;
    rgba.set([...color, 255], index * 4);
    debug.set([...colours[kind], 255], index * 4);
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = y * width + x;
    const ray = meters([(x + 0.5 - width / 2) / focal, (height / 2 - y - 0.5) / focal]);
    const depth = (tide - camera.h) / ray[1];
    if (ray[1] >= 0 || depth < 0.3) {
      pixel(index, 'sky', palette.sky, Infinity, NaN, NaN, NaN);
      continue;
    }
    const a = e + ray[0] * depth, b = n + ray[2] * depth;
    const field = atlas.sample(a, b, false);
    seaRejected[index] = Number(!field.wet);
    pixel(index, field.wet ? 'sea' : 'sky', field.wet ? palette.sea : palette.sky, field.wet ? depth : Infinity, tide, a, b);
  }

  for (const entry of [...tiles.values(), ...overlays]) {
    const { payload, meshes } = entry;
    const dx = payload.originX - e, dy = payload.originY - n;
    const data = payload.plugins.ocean ?? {};
    for (const mesh of meshes) {
      if (hideMesh?.(mesh)) continue;
      const { positions, indices, attrs } = mesh;
      const kind = meshKind(mesh), style = attrs?.aGroundStyle?.array;
      const projected = new Float32Array(positions.length);
      const flags = new Uint8Array(positions.length / 3);
      for (let j = 0; j < positions.length; j += 3) {
        const east = positions[j] + dx, north = -positions[j + 2] + dy, h = positions[j + 1] - camera.h;
        const forward = cy * north - sy * east;
        const right = projected[j] = cy * east + sy * north;
        const up = projected[j + 1] = h * cp - forward * sp;
        const depth = projected[j + 2] = forward * cp + h * sp;
        flags[j / 3] = (right * focal < -width / 2 * depth ? 1 : 0) | (right * focal > width / 2 * depth ? 2 : 0) |
          (up * focal < -height / 2 * depth ? 4 : 0) | (up * focal > height / 2 * depth ? 8 : 0) |
          (depth < 0.3 ? 16 : 0) | (depth > 1800 ? 32 : 0);
      }
      function textureAt(x, y) { return texel(payload.bitmap, x, y, payload.size); }
      const vertex = i => [projected[3 * i], projected[3 * i + 1], projected[3 * i + 2],
        positions[3 * i], -positions[3 * i + 2], positions[3 * i + 1]];
      const screen = v => [width / 2 + focal * v[0] / v[2], height / 2 - focal * v[1] / v[2],
        1 / v[2], v[3] / v[2], v[4] / v[2], v[5] / v[2]];
      function triangle(a, b, c, faceKind) {
        const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1];
        const area = area2(bx, by, cx, cy);
        if (area >= -1e-8) return;
        const left = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5));
        const top = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5));
        const right = Math.min(width - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5));
        const bottom = Math.min(height - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
        for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
          const index = j * width + i, px = i + 0.5 - a[0], py = j + 0.5 - a[1];
          const u = area2(px, py, cx, cy) / area, v = area2(bx, by, px, py) / area, w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const depth = 1 / (w * a[2] + u * b[2] + v * c[2]);
          if (depth >= minimum[index] || depth > 1800) continue;
          const x = (w * a[3] + u * b[3] + v * c[3]) * depth;
          const y = (w * a[4] + u * b[4] + v * c[4]) * depth;
          const h = (w * a[5] + u * b[5] + v * c[5]) * depth;
          const east = payload.originX + x, north = payload.originY + y;
          const field = data.enclosed && faceKind === 'land' && h > -10 && atlas.sample(east, north, false);
          if (field && (field.shelter || field.tidal) && (!field.lagoon || h > 0 && field.slab)) continue;
          const color = mesh.proofColour ?? (faceKind === 'land' ? textureAt(x, y) :
            faceKind === 'platformSand' ? palette.sand : palette[faceKind]);
          const tag = faceKind === 'land' && paleSand(color) ? 'terrainSand' : faceKind;
          pixel(index, tag, color, depth, h, east, north);
        }
      }
      for (let j = 0; j < (indices?.length ?? positions.length / 3); j += 3) {
        const a = indices?.[j] ?? j, b = indices?.[j + 1] ?? j + 1, c = indices?.[j + 2] ?? j + 2;
        if (flags[a] & flags[b] & flags[c]) continue;
        const faceKind = kind === 'platform' && style?.[a] === 1 ? 'platformSand' : kind;
        const corners = flags[a] & 16 || flags[b] & 16 || flags[c] & 16 ?
          clipNear(vertex(a), vertex(b), vertex(c)) : [vertex(a), vertex(b), vertex(c)];
        if (corners.length < 3) continue;
        const first = screen(corners[0]);
        for (let i = 2; i < corners.length; i++) triangle(first, screen(corners[i - 1]), screen(corners[i]), faceKind);
      }
    }
  }
  const metrics = {}, examples = {};
  for (let i = 0; i < length; i++) {
    const kind = surfaceKeys[hits[i]];
    if (!['sand', 'platformSand', 'terrainSand'].includes(kind)) continue;
    const x = eastAt[i], y = northAt[i], entry = lookup(x, y), h = heights[i];
    const coast = entry?.coast, origin = entry?.payload;
    const side = coast?.index.side(x - origin.originX + coast.ox, y - origin.originY + coast.oy);
    const marineCover = overMarineCover(entry, x, y);
    const wet = side === COAST_SEA || marineCover;
    const prefix = wet ? seaRejected[i] ? 'uncovered' : 'overWater' : 'dry';
    const key = prefix + '.' + kind;
    metrics[key] = (metrics[key] ?? 0) + 1;
    if (!examples[key] || h > examples[key].h) {
      const [lon, lat] = unproject(0, x, y);
      examples[key] = { px: i % width, py: Math.floor(i / width), lon, lat, h, side, marineCover, key: origin?.key };
    }
  }
  atlas.dispose();
  return { width, height, rgba, debug, metrics, examples, heights, eastAt, northAt, hits, surfaceKeys, seaRejected, tide };
}
