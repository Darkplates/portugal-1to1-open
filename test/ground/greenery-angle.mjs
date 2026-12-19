import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { LC } from '../../shared/enums.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build } from '../../client/landscape/build.js';
import * as current from '../../client/landscape/materials.js';
import { TERRAIN_DETAIL_SIDE, terrainDetailPhases, terrainDetailPixels } from '../../client/landscape/terrain-detail.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { patchTerrainTurf } from '../../client/ground/turf.js';

const root = new URL('../../', import.meta.url);
const readCameras = name => JSON.parse(readFileSync(new URL(`tools/qa/cameras/${name}.json`, root), 'utf8'));
const greenery = readCameras('greenery-r1');
const meadow = greenery.find(camera => camera.name === 'geres-meadow');
const cameras = [...greenery, readCameras('buildings-sample-r37')
  .find(camera => camera.name === 'janeiro-de-baixo-schist'),
  // The roadside camera's foreground is paved. These repeat mapped
  // meadow 282361132 under identical light, isolating the season uniform.
  ...['june', 'april'].map((month, i) => ({
    name: `algarve-pasture-${month}`, lon: -8.5449980173, lat: 37.1308582378,
    yaw: 0.9, time: 11, season: i ? 0.27 : 0.47,
  })),
  // The earlier witness is a mapped landuse=grass lawn, not a meadow.
  { name: 'algarve-managed-june', lon: -8.5411862623, lat: 37.1296855033, yaw: 0.9, time: 11, season: 0.47 },
  // OSM 183332357 is the mapped meadow near the Leonte trail start.
  ...[['early-august', 0.59], ['late-august', 0.66]].map(([month, season]) => ({
    ...meadow, name: `geres-meadow-${month}`, season,
  }))];
const width = 1280, height = 720, rows = height / 3;
const focal = 1 / Math.tan(67 * Math.PI / 360);
const aspect = width / height;
const date = new Date('2026-06-21T12:00:00Z');
const season = (date - Date.UTC(2026, 0, 1)) / (365 * 86400000);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function readTile(zone, x, y, level = 0) {
  const file = new URL(`data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`, root);
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : null;
}

function readPose(camera) {
  const { lat, lon, yaw, pitch = -0.12, time } = camera;
  const zone = camera.calibration ? 0 : zoneForLonLat(lon, lat);
  const [e, n] = camera.calibration ?? project(zone, lon, lat);
  function getTile(x, y) {
    if (!camera.calibration) return readTile(zone, x, y);
    const flat = emptyTile(zone, 0, x, y);
    flat.landcover.cls.fill(LC.GRASS);
    flat.terrain.heights.fill(70);
    return flat;
  }
  const tile = getTile(...tileOf(0, e, n));
  if (!tile) throw new Error(`Missing v10 L0 tile at ${camera.name}`);
  const ground = tile ? terrainSampler(tile)(e - tile.originX, n - tile.originY) : 0;
  let h = camera.h ?? ground + (camera.eye ?? 1.65);
  if (camera.clear > 0) {
    const cache = new Map([[tile.x + '/' + tile.y, { tile, sample: terrainSampler(tile) }]]);
    for (let dy = -camera.clear; dy <= camera.clear; dy += 2) {
      for (let dx = -camera.clear; dx <= camera.clear; dx += 2) {
        if (dx * dx + dy * dy > camera.clear ** 2) continue;
        const [x, y] = tileOf(0, e + dx, n + dy);
        const key = x + '/' + y;
        if (!cache.has(key)) {
          const neighbour = readTile(zone, x, y);
          cache.set(key, neighbour ? { tile: neighbour, sample: terrainSampler(neighbour) } : null);
        }
        const surface = cache.get(key);
        if (surface) h = Math.max(h, surface.sample(e + dx - surface.tile.originX, n + dy - surface.tile.originY) +
          (camera.clearMargin ?? 0));
      }
    }
  }
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const back = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const up = [Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)];
  const axes = [right, up, back];
  const sun = solarPosition(lat, lon, localTimeToUtc(date, time, timeZoneFor(zone))).direction;
  const level = 0, reach = camera.h ? 600 : 300;
  const [west, south] = tileOf(level, e - reach, n - reach), [east, north] = tileOf(level, e + reach, n + reach);
  const tiles = [];
  for (let y = south; y <= north; y++) for (let x = west; x <= east; x++) {
    const candidate = x === tile.x && y === tile.y ? tile : getTile(x, y);
    if (candidate) tiles.push(candidate);
  }
  return { ...camera, e, n, h, zone, axes, sun: axes.map(axis => dot(axis, sun)), tiles };
}

async function writePose(directory, pose, { buildTerrain, rasterGroundColors }) {
  const { name, e, n, h, zone, axes: [right, up, back], sun, tiles } = pose;
  const view = right.map((_, i) => [right[i], up[i], back[i], 0]).flat().concat([0, 0, 0, 1]);
  const near = 0.1, far = 3000;
  const projection = [focal / aspect, 0, 0, 0, 0, focal, 0, 0, 0, 0,
    (near + far) / (near - far), -1, 0, 0, 2 * near * far / (near - far), 0];
  const chunks = [];
  const put = array => chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
  const floats = values => put(Float32Array.from(values));
  const ints = values => put(Int32Array.from(values));
  ints([tiles.length]);
  floats([...view, ...projection, ...sun, ...right, pose.season ?? season]);
  for (const tile of tiles) {
    const terrain = buildTerrain(tile, { quality: 'high' }).meshes[0];
    const data = pose.calibration ? {
      side: 2, biome: BIOME.MINHO,
      mask: new Uint8Array([LC.GRASS, COVER.GRASS, 0, 0, LC.GRASS, COVER.GRASS, 0, 0,
        LC.GRASS, COVER.GRASS, 0, 0, LC.GRASS, COVER.GRASS, 0, 0]),
    } : build(tile).data;
    const side = data?.mask.length ? data.side : 0, graniteSide = data?.graniteCover?.side ?? 0;
    const bitmapSide = 512;
    floats([tile.originX - e, -h, n - tile.originY, tile.originX, tile.originY, tile.size, data?.biome ?? 0,
      zone, ...terrainDetailPhases(tile.originX, tile.originY)]);
    const vertexCount = terrain.positions.length / 3;
    ints([vertexCount, terrain.indices.length, side, graniteSide, bitmapSide]);
    const vertices = new Float32Array(vertexCount * 6);
    const managedTurf = terrain.attrs?.aGroundManagedTurf?.array;
    for (let i = 0; i < vertexCount; i++) {
      vertices.set(terrain.positions.subarray(i * 3, i * 3 + 3), i * 6);
      vertices.set(terrain.normals.subarray(i * 3, i * 3 + 3), i * 6 + 3);
      // Reuse the native probe's normal slot. Both shader variants recover
      // the original direction, while the managed attribute uses its length.
      if (managedTurf?.[i]) for (let c = 3; c < 6; c++) vertices[i * 6 + c] *= 2;
    }
    put(vertices);
    put(Uint32Array.from(terrain.indices));
    if (side) put(data.mask);
    if (graniteSide) put(data.graniteCover.pixels);
    put(rasterGroundColors(tile, bitmapSide));
  }
  writeFileSync(join(directory, `${name}.pose`), Buffer.concat(chunks));
}

function writeShader(directory, name, api) {
  const shader = {
    uniforms: {},
    vertexShader: `
      in vec3 position;
      in vec3 normal;
      uniform vec3 testOffset;
      uniform vec3 testMove;
      uniform mat4 viewMatrix;
      uniform mat4 projectionMatrix;
      out vec3 vViewPosition;
      out vec3 testNormal;
      void main() {
        vec3 view = (viewMatrix * vec4(position + testOffset - testMove, 1.0)).xyz;
        gl_Position = projectionMatrix * vec4(view, 1.0);
        vViewPosition = -view;
        vec3 decodedNormal = length(normal) > 1.5 ? normal * 0.5 : normal;
        testNormal = mat3(viewMatrix) * decodedNormal;
        #include <begin_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D testGround;
      uniform mat4 viewMatrix;
      uniform vec3 testSun;
      in vec3 vViewPosition;
      in vec3 testNormal;
      out vec4 colour;
      void main() {
        vec4 diffuseColor = vec4(pow(texture(testGround, vec2(lsGround.x, lsTile.z - lsGround.y) / lsTile.z).rgb,
          vec3(2.2)), 1.0);
        vec3 normal = normalize(testNormal);
        float faceDirection = 1.0;
        float roughnessFactor = 0.98;
        #include <color_fragment>
        #include <roughnessmap_fragment>
        #include <normal_fragment_maps>
        #include <emissivemap_fragment>
        float beam = max(dot(normal, testSun), 0.0);
        colour = vec4(pow(max(vec3(0.0), diffuseColor.rgb * (0.32 + 0.68 * beam)), vec3(1.0 / 2.2)), vViewPosition.z);
      }`,
  };
  api.patchLandscapeTerrain(shader, api.landscapeTerrainUniforms({}));
  shader.vertexShader = shader.vertexShader.replace('clamp(normal.y,', 'clamp(decodedNormal.y,');
  if (name === 'after' && !process.argv.includes('--baseline')) {
    patchTerrainTurf(shader);
    shader.vertexShader = shader.vertexShader.replace(
      'vGroundManagedTurf = aGroundManagedTurf;', 'vGroundManagedTurf = step(1.5, length(normal));');
  }
  const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const strip = source => source.replace(/#include <\w+>/g, '');
  writeFileSync(join(directory, `${name}.vert.glsl`), prefix + '#define varying out\n#define attribute in\n' + strip(shader.vertexShader));
  writeFileSync(join(directory, `${name}.frag.glsl`),
    prefix + '#define varying in\n#define texture2D texture\n' + strip(shader.fragmentShader));
}


const angle = process.env.ANGLE_DIR ?? 'C:/Program Files/Mozilla Firefox';
const directory = mkdtempSync(join(tmpdir(), 'ground-greenery-'));
const only = process.argv[2] && !process.argv[2].startsWith('--') ? new RegExp(process.argv[2]) : undefined;
try {
  const { buildTerrain } = await import('../../client/ground/terrain.js');
  const { rasterGroundColors } = await import('../../client/ground/texture.js');
  const calibration = [-45314, -44802].map((e, i) => ({
    name: `calibration-${i}`, calibration: [e, 165950], lat: 41.16, lon: -8.67,
    yaw: 0.4, pitch: -0.23, eye: 2.0, time: 11,
  }));
  const poses = [...cameras, ...calibration].filter(c => !only || only.test(c.name)).map(readPose);
  for (const pose of poses) await writePose(directory, pose, { buildTerrain, rasterGroundColors });
  writeShader(directory, 'before', current);
  writeShader(directory, 'after', current);
  writeFileSync(join(directory, 'detail.rgba'), terrainDetailPixels());
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landscape/AngleTerrainDetail.cs'].map(f => quote(resolve(f)));
  const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') +
    ')\n[SkyAngleSmoke]::RunTerrainDetail(' + [quote(angle), quote(directory), TERRAIN_DETAIL_SIDE].join(', ') + ')';
  const timing = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8' });
  console.log(timing);

  function readPixels(name, version) {
    const data = readFileSync(join(directory, name + '-' + version + '-0.rgba'));
    return new Float32Array(data.buffer, data.byteOffset, data.length / 4);
  }
  const frames = poses.map(({name}) => {
    const before = readPixels(name, 'before'), after = readPixels(name, 'after');
    let count = 0, changed = 0, sum = 0, square = 0, orangeBefore = 0, orangeAfter = 0, redMinusGreen = 0;
    const tone = [{ light: 0, green: 0, saturation: 0 }, { light: 0, green: 0, saturation: 0 }];
    const versions = [before, after];
    for (let i = 0; i < before.length; i += 4) {
      if (!(before[i + 3] > 0)) continue;
      count++;
      for (const [j, frame] of versions.entries()) {
        const r = frame[i], g = frame[i + 1], b = frame[i + 2];
        const peak = Math.max(r, g, b);
        tone[j].light += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        tone[j].green += g - r;
        tone[j].saturation += peak > 0 ? (peak - Math.min(r, g, b)) / peak : 0;
      }
      redMinusGreen += after[i] - after[i + 1];
      const luma = 0.2126 * after[i] + 0.7152 * after[i + 1] + 0.0722 * after[i + 2];
      sum += luma;
      square += luma * luma;
      if (Math.max(Math.abs(after[i] - before[i]), Math.abs(after[i + 1] - before[i + 1]),
        Math.abs(after[i + 2] - before[i + 2])) > 2 / 255) changed++;
      if (before[i] - before[i + 1] > 0.060 && before[i + 1] - before[i + 2] > 0.075) orangeBefore++;
      if (after[i] - after[i + 1] > 0.060 && after[i + 1] - after[i + 2] > 0.075) orangeAfter++;
    }
    const target = process.argv.find(arg => arg.startsWith('--images='))?.slice(9);
    if (target) {
      const rgba = Buffer.alloc(width * rows * 8, 255);
      for (let side = 0; side < 2; side++) {
        const image = side ? after : before;
        for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) {
          const i = 4 * (y * width + x);
          const j = 4 * ((rows - y - 1) * width * 2 + side * width + x);
          for (let c = 0; c < 3; c++) rgba[j + c] = Math.round(255 * Math.max(0, Math.min(1, image[i + c])));
        }
      }
      writeFileSync(join(target, name + '.png'), encodePng({width: 2 * width, height: rows, rgba}));
    }
    return { name, count, changed, changedFraction: changed / count,
      lumaSD: Math.sqrt(square / count - (sum / count) ** 2), redMinusGreen: redMinusGreen / count,
      orangeBefore, orangeAfter, tone: tone.map(p => Object.fromEntries(
        Object.entries(p).map(([field, value]) => [field, value / count]))) };
  });
  let repeat;
  if (poses.some(pose => pose.name === 'calibration-0')) {
    const detail = calibration.map(({ name }) => {
      const before = readPixels(name, 'before'), after = readPixels(name, 'after');
      return Array.from({ length: after.length / 4 }, (_, i) => after[4 * i + 1] - before[4 * i + 1]);
    });
    const means = detail.map(a => a.reduce((sum, n) => sum + n, 0) / a.length);
    const energy = detail.map((a, i) => a.reduce((sum, n) => sum + (n - means[i]) ** 2, 0));
    const covariance = detail[0].reduce((sum, n, i) =>
      sum + (n - means[0]) * (detail[1][i] - means[1]), 0);
    repeat = { periodM: 512, correlation: covariance / Math.sqrt(energy[0] * energy[1]),
      rms: energy.map(sum => Math.sqrt(sum / detail[0].length)) };
  }
  const result = { timing, frames, repeat };
  const out = process.argv.find(arg => arg.startsWith('--report='))?.slice(9);
  if(out) writeFileSync(out, JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({ frames, repeat }));
} finally {
  for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
  rmdirSync(directory);
}
