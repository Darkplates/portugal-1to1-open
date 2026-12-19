import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAreas } from '../../client/ground/areas.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { groundPaintLayers, rasterGroundColors } from '../../client/ground/texture.js';
import { renderedTerrainInput } from '../../client/ground/terrain-breaks.js';
import { WATER_FRAGMENT, WATER_VERTEX } from '../../client/ground/water-material.js';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';
import { solarPosition } from '../../client/engine/solar.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { percentile, withArchivedRevision } from '../shared/paired-timing.mjs';
import { cases, readTile, tiles } from './pool-audit.mjs';
import { cyan, poolBitmap } from './pool-bitmap.mjs';

const root = new URL('../../', import.meta.url);
const width = 1280, height = 720;
const focal = 1 / Math.tan(67 * Math.PI / 360), aspect = width / height;
const near = 0.1, far = 3000;
const modelMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const projectionMatrix = [
  focal / aspect, 0, 0, 0, 0, focal, 0, 0, 0, 0, -(far + near) / (far - near), -1,
  0, 0, -2 * far * near / (far - near), 0,
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function camera(shot, tile, area) {
  const bounds = ringBounds(area.rings);
  const centerX = (bounds.west + bounds.east) * 0.5, centerY = (bounds.south + bounds.north) * 0.5;
  const date = '2026-08-10', time = 11;
  let lat, lon, h, x, y, yaw, pitch;
  if (shot.name === 'algarve-levante') {
    const poses = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave30-sky-crowd.json', root), 'utf8'));
    const pose = poses.find(pose => pose.name === shot.name);
    ({ lat, lon, yaw, pitch } = pose);
    const [east, north] = project(0, lon, lat);
    [x, y] = [east - tile.originX, north - tile.originY];
    const [u, v] = tileOf(0, east, north);
    const ground = readTile(`0/0/${u}/${v}`);
    h = terrainSampler(ground)(east - ground.originX, north - ground.originY) + pose.eye;
  } else {
    x = centerX - 56;
    y = centerY - 38;
    h = area.z + 24;
    [lon, lat] = unproject(0, tile.originX + x, tile.originY + y);
    yaw = Math.atan2(x - centerX, centerY - y);
    pitch = Math.atan2(area.z - h, Math.hypot(centerX - x, centerY - y));
  }
  const eye = [x, h, -y], c = Math.cos(pitch), s = Math.sin(pitch);
  const a = Math.sin(yaw), b = Math.cos(yaw);
  const right = [b, 0, -a], up = [a * s, c, b * s], back = [a * c, -s, b * c];
  const viewMatrix = [
    right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0,
    -dot(right, eye), -dot(up, eye), -dot(back, eye), 1,
  ];
  return { lat, lon, h, yaw, pitch, date, time, eye, right, up, back, viewMatrix };
}

function writeShaders(directory) {
  const preamble = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const xyz = 'uniform mat4 projectionMatrix, viewMatrix;\nin vec3 position;\nin vec2 uv;\n';
  writeFileSync(join(directory, 'poolGround.vert.glsl'), preamble + xyz + `
out vec2 coords;
void main() {
  coords = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`);
  writeFileSync(join(directory, 'poolGround.frag.glsl'), preamble + `
uniform sampler2D poolBitmap;
uniform float poolWall;
in vec2 coords;
out vec4 outColor;
void main() {
  vec3 ground = texture(poolBitmap, coords).rgb;
  outColor = vec4(mix(ground, vec3(0.69, 0.66, 0.59), poolWall), 1.0);
}`);
  const common = '#define PI 3.141592653589793\n#define saturate(a) clamp(a, 0.0, 1.0)\n';
  const vertex = WATER_VERTEX.replaceAll(/^\s*#include <[^>]+>\s*$/gm, '').replaceAll('attribute ', 'in ')
    .replaceAll('varying ', 'out ');
  const fragment = WATER_FRAGMENT.replace('#include <colorspace_fragment>',
    'outColor.rgb = mix(12.92 * outColor.rgb, 1.055 * pow(max(outColor.rgb, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, outColor.rgb));')
    .replaceAll(/^\s*#include <[^>]+>\s*$/gm, '').replaceAll('varying ', 'in ')
    .replaceAll('gl_FragColor', 'outColor').replaceAll('texture2D', 'texture');
  writeFileSync(join(directory, 'poolWater.vert.glsl'), preamble + common + xyz + 'uniform mat4 modelMatrix;\n' + vertex);
  writeFileSync(join(directory, 'poolWater.frag.glsl'), preamble + common + 'uniform vec3 cameraPosition;\nout vec4 outColor;\n' + fragment);
}

function packMesh(mesh, size) {
  const count = Buffer.alloc(4);
  count.writeInt32LE(mesh?.indices.length ?? 0);
  if (!mesh) return count;
  const values = new Float32Array(mesh.indices.length * 8);
  const water = mesh.attrs?.aWater?.array;
  for (let i = 0; i < mesh.indices.length; i++) {
    const index = mesh.indices[i], p = index * 3, q = i * 8;
    const x = mesh.positions[p], h = mesh.positions[p + 1], z = mesh.positions[p + 2];
    values.set([x, h, z, water ? mesh.uvs[index * 2] : x / size,
      water ? mesh.uvs[index * 2 + 1] : 1 + z / size,
      water?.[p] ?? 0, water?.[p + 1] ?? 0, water?.[p + 2] ?? 0], q);
  }
  return Buffer.concat([count, Buffer.from(values.buffer)]);
}

function writeCase(directory, name, pose, tile, area, api) {
  const opts = { level: 0, quality: 'high', detail: 1 };
  const terrain = api.buildTerrain(tile, opts).meshes[0];
  const meshes = api.buildAreas(tile, opts);
  const water = meshes.find(mesh => mesh.key === 'gnd.water');
  const wall = meshes.find(mesh => mesh.key === 'gnd.kerb');
  const sun = solarPosition(pose.lat, pose.lon, Date.parse(pose.date + 'T10:00:00Z')).direction;
  const uniforms = {
    modelMatrix, projectionMatrix, viewMatrix: pose.viewMatrix, cameraPosition: pose.eye,
    uSunDir: sun, uSunColor: [1, 0.9, 0.77], uSkyAmbient: [0.39, 0.49, 0.58], uSunIntensity: [2.4],
    uFogColor: [0.69, 0.76, 0.8], uFogDensity: [pose.weather === 'levante' ? 0.0009 : 0.00055],
    uGroundFogHeight: [420], uWindDir: [-1, 0], uWindSpeed: [4], uTime: [13],
  };
  writeFileSync(join(directory, name + '.txt'), Object.entries(uniforms).map(([key, value]) => `${key} ${value.join(' ')}`).join('\n'));
  writeFileSync(join(directory, name + '.geom'), Buffer.concat([terrain, wall, water].map(mesh => packMesh(mesh, tile.size))));
  writeFileSync(join(directory, name + '.bitmap'), poolBitmap(tile, 512, api));
  return api.renderedTerrainInput?.(tile, opts).pools?.get(area)?.level ?? area.z;
}

function withinPool(shape, x, y) {
  if (x < shape.west - 3 || y < shape.south - 3 || x > shape.east + 3 || y > shape.north + 3) return false;
  if (contains(shape, x, y)) return true;
  for (const ring of shape.rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const dx = ring[i] - ring[j], dy = ring[i + 1] - ring[j + 1], px = x - ring[j], py = y - ring[j + 1];
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
      if ((px - t * dx) ** 2 + (py - t * dy) ** 2 <= 9) return true;
    }
  }
  return false;
}

function measurePixels(directory, shot) {
  const names = ['before-ground', 'after-ground', 'before-composite', 'after-composite'];
  const images = names.map(name => readFileSync(join(directory, shot.name + '-' + name + '.rgba')));
  const counts = Array(images.length).fill(0);
  let coverage = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const s = ((x + 0.5) * 2 / width - 1) * aspect / focal;
    const t = ((y + 0.5) * 2 / height - 1) / focal;
    const ray = shot.pose.right.map((v, i) => s * v + t * shot.pose.up[i] - shot.pose.back[i]);
    if (!shot.levels.some(level => {
      const k = (level - shot.pose.eye[1]) / ray[1];
      return k > 0 && withinPool(shot.shape, shot.pose.eye[0] + k * ray[0], -shot.pose.eye[2] - k * ray[2]);
    })) continue;
    coverage++;
    const i = (y * width + x) * 4;
    for (const [j, rgba] of images.entries()) counts[j] += Number(cyan(rgba[i], rgba[i + 1], rgba[i + 2], 0.45));
  }
  return { coverage, ...Object.fromEntries(names.map((name, i) => [name, counts[i]])) };
}

function benchmark(tile, before, after) {
  const samples = [[], []];
  function run(api) {
    const opts = { detail: 1, level: 0, quality: 'high' };
    const terrain = api.buildTerrain(tile, opts);
    return [...terrain.meshes, ...api.buildAreas(tile, opts)].reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
  }
  const triangles = [run(before), run(after)];
  for (let i = 0; i < 96; i++) {
    for (const j of i % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now(), cpu = process.threadCpuUsage();
      run(j === 0 ? before : after);
      const used = process.threadCpuUsage(cpu);
      if (i >= 16) samples[j].push({ ms: performance.now() - start, cpu: (used.user + used.system) / 1000 });
    }
  }
  return Object.fromEntries(samples.map((runs, i) => [i ? 'after' : 'before', {
    triangles: triangles[i], wallP50: percentile(runs.map(run => run.ms), 0.5),
    wallP95: percentile(runs.map(run => run.ms), 0.95),
    cpuP50: percentile(runs.map(run => run.cpu), 0.5), cpuP95: percentile(runs.map(run => run.cpu), 0.95),
  }]));
}

async function main() {
  const angle = resolve(process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox'));
  if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll')) ||
      !existsSync(join(tiles, 'manifest.json'))) {
    console.log('SKIP: an installed ANGLE runtime and v10 tiles are required');
    return;
  }
  const directory = mkdtempSync(join(tmpdir(), 'portugal-pools-'));
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const current = { buildTerrain, buildAreas, groundPaintLayers, rasterGroundColors, renderedTerrainInput };
  try {
    writeShaders(directory);
    const shots = await withArchivedRevision(process.argv[2] ?? 'f53bcdf', 'portugal-pool-ground-', async baseline => {
      const before = Object.assign({}, ...await Promise.all(['terrain', 'areas', 'texture'].map(
        name => import(new URL(`client/ground/${name}.js`, baseline)))));
      const fixtures = cases.map(shot => {
        const tile = readTile(shot.tile), area = tile.areas.find(area => area.id === shot.id);
        const pose = { ...camera(shot, tile, area), weather: shot.name === 'algarve-levante' ? 'levante' : 'clear_nortada' };
        const levels = [before, current].map((api, i) => writeCase(directory,
          shot.name + (i ? '-after' : '-before'), pose, tile, area, api));
        return { ...shot, tile, pose, levels, shape: { ...ringBounds(area.rings), rings: area.rings } };
      });
      console.log('Paired build timing', JSON.stringify(benchmark(fixtures[0].tile, before, current)));
      return fixtures;
    });
    const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
      'client/render/AngleOcclusion.cs', 'test/ground/AnglePools.cs'].map(path => quote(fileURLToPath(new URL(path, root))));
    const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') +
      ')\n[SkyAngleSmoke]::RunPools(' + [quote(angle), quote(directory)].join(', ') + ')';
    console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim());
    for (const shot of shots) {
      const { lat, lon, h, yaw, pitch, time, date, weather } = shot.pose;
      console.log(shot.name, JSON.stringify({ lat, lon, h, yaw, pitch, time, date, weather,
        levels: shot.levels, ...measurePixels(directory, shot) }));
    }
  } finally {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  }
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) await main();
