import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build } from '../../client/landscape/build.js';
import { writeNativeCover } from '../../client/landscape/cover-filter.js';
import { bindUplandFrame } from '../../client/landscape/azores-uplands.js';
import * as current from '../../client/landscape/materials.js';
import { TERRAIN_DETAIL_SIDE, terrainDetailPhases, terrainDetailPixels } from '../../client/landscape/terrain-detail.js';
import { withArchivedRevision } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const woodland = process.argv.includes('--woodland');
const readCameras = name => JSON.parse(readFileSync(new URL(`tools/qa/cameras/${name}.json`, root), 'utf8'));
const forestCameras = woodland ? readCameras('forest-w59').cameras : [];
const azores = process.argv.includes('--azores');
const cameras = azores ? readCameras('azores-uplands-w88').filter(c =>
  !['a-pico-vineyards', 'a-furnas-lake'].includes(c.name)) : woodland ? [
  ...forestCameras.map(shot => shot.name.startsWith('f-bu') ? { ...shot, name: 'f-bucaco-eye' } : shot),
  { ...forestCameras.find(shot => shot.name === 'f-eucalyptus-eye'), name: 'f-eucalyptus-cover-eye',
    lat: 40.03023988923536, lon: -8.20619032917339 },
  ...readCameras('landmarks-w53').cameras.filter(({ name }) => ['lm-batalha', 'lm-guimaraes-castelo'].includes(name)),
  ...readCameras('islands-villages-w55').cameras.filter(({ name }) => name === 'i-furnas'),
] : readCameras('wave30-terrain-eye');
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
  const { lat, lon, yaw, pitch, time } = camera;
  const zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  const tile = readTile(zone, ...tileOf(0, e, n));
  if (!tile && !azores) throw new Error(`Missing v10 L0 tile at ${camera.name}`);
  const ground = tile ? terrainSampler(tile)(e - tile.originX, n - tile.originY) : 0;
  let h = camera.h ?? ground + camera.eye;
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
  const level = azores ? camera.level ?? 2 : 0, reach = azores ? 12500 : 180;
  const [west, south] = tileOf(level, e - reach, n - reach), [east, north] = tileOf(level, e + reach, n + reach);
  const tiles = [];
  for (let y = south; y <= north; y++) for (let x = west; x <= east; x++) {
    const candidate = !level && x === tile.x && y === tile.y ? tile : readTile(zone, x, y, level);
    if (candidate) tiles.push(candidate);
  }
  return { ...camera, e, n, h, zone, axes, sun: axes.map(axis => dot(axis, sun)), tiles };
}

async function writePose(directory, pose, { buildTerrain, rasterGroundColors }, baseOnly = false) {
  const { name, e, n, h, zone, axes: [right, up, back], sun, tiles } = pose;
  const view = right.map((_, i) => [right[i], up[i], back[i], 0]).flat().concat([0, 0, 0, 1]);
  const near = azores ? 1 : 0.1, far = azores ? 12500 : 3000;
  const projection = [focal / aspect, 0, 0, 0, 0, focal, 0, 0, 0, 0,
    (near + far) / (near - far), -1, 0, 0, 2 * near * far / (near - far), 0];
  const chunks = [];
  const put = array => chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
  const floats = values => put(Float32Array.from(values));
  const ints = values => put(Int32Array.from(values));
  ints([tiles.length]);
  floats([...view, ...projection, ...sun, ...right, season]);
  for (const tile of tiles) {
    let terrain, data, biome;
    if (azores) {
      const { buildTilePayload } = await import('../../client/workers/tile-worker.js');
      const { x, y, level } = tile;
      const payload = await buildTilePayload({ zone, x, y, level, quality: 'high', baseOnly }, tile,
        { ground: { buildTerrain }, plugins: { landscape: build } });
      terrain = payload.meshes.find(m => m.key === 'gnd.terrain');
      data = payload.plugins.landscape;
      assert.equal(payload.terrain.n, level === 3 ? 17 : 33);
      if (baseOnly) {
        assert.equal(data, undefined);
        const lsTile = { value: null };
        bindUplandFrame({ terrainEffects: { landscape: { lsTile } } }, payload);
        biome = lsTile.value[3];
      }
    } else {
      terrain = buildTerrain(tile, { quality: 'high' }).meshes[0];
      data = build(tile).data;
    }
    if (azores && data?.nativeCover) {
      const pixels = new Uint8Array(4 * data.nativeCover.side ** 2);
      writeNativeCover(pixels, data);
      data.mask = pixels;
      data.side = data.nativeCover.side;
    }
    const side = data?.mask.length ? data.side : 0, graniteSide = data?.graniteCover?.side ?? 0;
    const bitmapSide = azores ? 128 : 512;
    floats([tile.originX - e, -h, n - tile.originY, tile.originX, tile.originY, tile.size, data?.biome ?? biome ?? 0,
      zone, ...terrainDetailPhases(tile.originX, tile.originY)]);
    const vertexCount = terrain.positions.length / 3;
    ints([vertexCount, terrain.indices.length, side, graniteSide, bitmapSide]);
    const vertices = new Float32Array(vertexCount * 6);
    for (let i = 0; i < vertexCount; i++) {
      vertices.set(terrain.positions.subarray(i * 3, i * 3 + 3), i * 6);
      vertices.set(terrain.normals.subarray(i * 3, i * 3 + 3), i * 6 + 3);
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
        testNormal = mat3(viewMatrix) * normal;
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
        float beam = max(dot(normal, testSun), 0.0);
        colour = vec4(pow(max(vec3(0.0), diffuseColor.rgb * (0.32 + 0.68 * beam)), vec3(1.0 / 2.2)), vViewPosition.z);
      }`,
  };
  api.patchLandscapeTerrain(shader, api.landscapeTerrainUniforms({}));
  if (azores) {
    // The existing reader saves only the bottom third. Offset the second
    // readback by 280 pixels to include the skyline. Timing uses zero offset.
    shader.vertexShader = shader.vertexShader.replace('vViewPosition = -view;',
      'if (length(testMove) > 0.0) gl_Position.y -= gl_Position.w * (280.0/360.0); vViewPosition = -view;');
    shader.fragmentShader = shader.fragmentShader.replace('vViewPosition.z);', 'lsGround.z);');
  }
  const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const strip = source => source.replace(/#include <\w+>/g, '');
  writeFileSync(join(directory, `${name}.vert.glsl`), prefix + '#define varying out\n' + strip(shader.vertexShader));
  writeFileSync(join(directory, `${name}.frag.glsl`),
    prefix + '#define varying in\n#define texture2D texture\n' + strip(shader.fragmentShader));
}

function metrics(before, moved) {
  const count = width * rows;
  const channel = (frame, i, c) => frame[4 * i + c];
  const luminance = frame => Float32Array.from({ length: count }, (_, i) =>
    255 * (0.2126 * channel(frame, i, 0) + 0.7152 * channel(frame, i, 1) + 0.0722 * channel(frame, i, 2)));
  const a = luminance(before), b = luminance(moved);
  const metres = 2 * aspect / (focal * width);
  let band = 0, bandCount = 0, raw = 0, rawCount = 0, tracked = 0, trackedCount = 0;
  const sample = (field, row, x) => {
    const i = row + Math.floor(x), t = x - Math.floor(x);
    return field[i] * (1 - t) + field[i + 1] * t;
  };
  for (let y = 0; y < rows; y++) for (let x = 1; x < width - 2; x++) {
    const row = y * width, i = row + x, depth = channel(before, i, 3);
    if (depth <= 0.2 || depth > 30) continue;
    const next = x - 0.5 / (depth * metres);
    const movedDepth = channel(moved, i, 3);
    if (movedDepth > 0.2 && movedDepth <= 30) {
      raw += (a[i] - b[i]) ** 2;
      rawCount++;
    }
    if (next >= 0 && next < width - 1) {
      const j = row + Math.floor(next);
      if (Math.abs(channel(moved, j, 3) - depth) < 0.04 + depth * 0.012 &&
          Math.abs(channel(moved, j + 1, 3) - depth) < 0.04 + depth * 0.012) {
        tracked += (a[i] - sample(b, row, next)) ** 2;
        trackedCount++;
      }
    }
    const ndc = ((x + 0.5) * 2 / width - 1) * aspect / focal;
    const d = channel(before, i + 1, 3) - depth;
    const step = Math.hypot(metres * depth + (ndc + metres) * d, d * Math.hypot(1, (2 * (y + 0.5) / height - 1) / focal));
    const inner = 0.038 / step, outer = 0.24 / step;
    if (inner < 0.65 || outer * 2 >= Math.min(x, width - x - 1)) continue;
    const left = channel(before, row + Math.floor(x - 2 * outer), 3);
    const right = channel(before, row + Math.ceil(x + 2 * outer), 3);
    if (left <= 0.2 || right <= 0.2 || Math.abs(right - left) > 0.8) continue;
    const blur = r => (sample(a, row, x - 2 * r) + 4 * sample(a, row, x - r) +
      6 * a[i] + 4 * sample(a, row, x + r) + sample(a, row, x + 2 * r)) / 16;
    band += (blur(inner) - blur(outer)) ** 2;
    bandCount++;
  }
  return { band: band / bandCount, bandCount, raw: Math.sqrt(raw / rawCount),
    tracked: Math.sqrt(tracked / trackedCount), trackedCount };
}

function terrainChanges(before, after) {
  const result = { near: 0, nearChanged: 0, far: 0, farChanged: 0, foreground: 0, warm: 0, green: 0, redMinusGreen: 0 };
  for (let i = 0; i < before.length; i += 4) {
    const depth = before[i + 3];
    if (depth <= 0.2) continue;
    const delta = Math.max(Math.abs(before[i] - after[i]), Math.abs(before[i + 1] - after[i + 1]),
      Math.abs(before[i + 2] - after[i + 2]));
    const near = depth < 36;
    if (depth < 12) {
      const hue = 255 * (after[i] - after[i + 1]);
      result.foreground++;
      result.redMinusGreen += hue;
      if (hue > 4) result.warm++;
      if (hue < -4) result.green++;
    }
    result[near ? 'near' : 'far']++;
    if (delta >= 0.5 / 255) result[near ? 'nearChanged' : 'farChanged']++;
  }
  if (result.foreground) result.redMinusGreen /= result.foreground;
  return result;
}

async function main() {
  if (!existsSync(new URL('data/tiles-v10/manifest.json', root))) {
    console.log('SKIP: v10 terrain fixtures are unavailable');
    return;
  }
  const poses = cameras.map(readPose);
  if (process.argv.includes('--cameras')) {
    console.log(JSON.stringify(poses.map(({ name, lat, lon, h, yaw, pitch, time }) =>
      ({ name, lat, lon, h, yaw, pitch, time, date: '2026-06-21', weather: 'clear_nortada', wait: 25 })), null, 2));
    return;
  }
  const angle = resolve(process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox'));
  if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
    console.log('SKIP: pass an installed ANGLE DLL directory with ANGLE_DIR');
    return;
  }
  const directory = mkdtempSync(join(tmpdir(), 'portugal-terrain-detail-'));
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  try {
    const revision = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? (woodland ? 'ee4b05a' : 'f087d06');
    if (azores) {
      const { buildTerrain } = await import('../../client/ground/terrain.js');
      const { rasterGroundColors } = await import('../../client/ground/texture.js');
      writeShader(directory, 'before', {
        ...current,
        patchLandscapeTerrain(shader, uniforms) {
          current.patchLandscapeTerrain(shader, uniforms);
          shader.fragmentShader = shader.fragmentShader.replace('mix(diffuseColor.rgb, lsUpland.rgb, lsUpland.a)', 'diffuseColor.rgb');
        },
      });
      for (const pose of poses) await writePose(directory, pose, { buildTerrain, rasterGroundColors });
      const pico = poses.find(pose => pose.name === 'a-pico-mountain');
      await writePose(directory, { ...pico, name: 'pico-base' }, { buildTerrain, rasterGroundColors }, true);
      const coarse = readPose({ ...cameras.find(c => c.name === pico.name), name: 'pico-l3', level: 3 });
      await writePose(directory, coarse, { buildTerrain, rasterGroundColors });
    } else await withArchivedRevision(revision, 'portugal-terrain-ground-', async baseline => {
      const [materials, { buildTerrain }, { rasterGroundColors }, detail] = await Promise.all([
        import(new URL('client/landscape/materials.js', baseline)),
        import(new URL('client/ground/terrain.js', baseline)),
        import(new URL('client/ground/texture.js', baseline)),
        woodland ? import(new URL('client/landscape/terrain-detail.js', baseline)) : undefined,
      ]);
      writeShader(directory, 'before', materials);
      if (detail) writeFileSync(join(directory, 'detail-before.rgba'), detail.terrainDetailPixels());
      for (const pose of poses) await writePose(directory, pose, { buildTerrain, rasterGroundColors });
    });
    writeShader(directory, 'after', current);
    writeFileSync(join(directory, 'detail.rgba'), terrainDetailPixels());
    const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
      'client/render/AngleOcclusion.cs', 'test/landscape/AngleTerrainDetail.cs']
      .map(path => quote(fileURLToPath(new URL(path, root))));
    const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') + ')\n' +
      '[SkyAngleSmoke]::RunTerrainDetail(' + [quote(angle), quote(directory), TERRAIN_DETAIL_SIDE].join(', ') + ')';
    console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim());
    if (azores) {
      for (const name of ['a-pico-mountain', 'pico-base', 'pico-l3']) {
        const sample = (version, low, high) => {
          const bytes = readFileSync(join(directory, `${name}-${version}-1.rgba`));
          const pixels = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
          let count = 0;
          const rgb = [0, 0, 0];
          for (let i = 0; i < pixels.length; i += 4) {
            if (!(pixels[i + 3] >= low && pixels[i + 3] < high)) continue;
            count++;
            for (let c = 0; c < 3; c++) rgb[c] += pixels[i + c];
          }
          assert.ok(count > 50, name + ' missing elevation band ' + low);
          return { count, rgb: rgb.map(value => Math.round(value * 255 / count)) };
        };
        const pasture = sample('after', 350, 650), heath = sample('after', 1100, 1400);
        const summit = sample('after', 1900, 2352), control = sample('before', 1900, 2352);
        const delta = Math.hypot(...summit.rgb.map((v, i) => v - pasture.rgb[i]));
        console.log(name, JSON.stringify({ pasture, heath, summit, control, delta }));
        assert.ok(delta >= 45 && pasture.rgb[1] - summit.rgb[1] >= 35);
        assert.ok(control.rgb[1] - summit.rgb[1] >= 12);
        assert.ok(heath.rgb[1] > summit.rgb[1] && pasture.rgb[1] > heath.rgb[1]);
      }
      return;
    }
    for (const { name } of poses) {
      const pixels = (version, shift) => {
        const rgba = readFileSync(join(directory, `${name}-${version}-${shift}.rgba`));
        return new Float32Array(rgba.buffer, rgba.byteOffset, rgba.length / 4);
      };
      const a = metrics(pixels('before', 0), pixels('before', 1));
      const b = metrics(pixels('after', 0), pixels('after', 1));
      console.log(name, JSON.stringify({ before: a, after: b }));
      if (woodland) {
        const change = terrainChanges(pixels('before', 0), pixels('after', 0));
        console.log(name, JSON.stringify(change));
        assert.equal(change.farChanged, 0, name + ' forest floor is near only');
        if (name === 'f-pine-leiria-eye' || name === 'f-eucalyptus-cover-eye') {
          assert.ok(change.warm > change.foreground * 0.55, name + ' litter dominates at eye level');
          if (name === 'f-pine-leiria-eye') {
            assert.ok(change.green > change.foreground * 0.03, 'pine floor retains patches of understorey');
            assert.ok(change.redMinusGreen > 14, 'pine needle litter is warm brown');
          } else {
            assert.ok(change.redMinusGreen > 4 && change.redMinusGreen < 14, 'gum litter is muted grey-brown');
          }
        }
        if (name.startsWith('f-') && name !== 'f-montado-eye') {
          assert.ok(change.nearChanged > 0, name + ' has visible litter');
        } else if (!name.startsWith('f-')) {
          assert.ok(change.far > 0 && change.nearChanged + change.farChanged <= 0.02 * (change.near + change.far), name);
        }
      }
    }
  } finally {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  }
}

if (!process.env.NODE_TEST_CONTEXT) await main();
