import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { buildBuildings } from '../../client/buildings/build.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import * as ground from '../../client/ground/build.js';
import { createGroundMaterials, createTerrainMaterial } from '../../client/ground/materials.js';
import { patchIslandPaving } from '../../client/ground/paving.js';
import { SETTLED_GUTTER, SETTLED_MASK_SIDE } from '../../client/ground/settled-surface.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { TERRAIN_DETAIL_SIDE, terrainDetailPhases, terrainDetailPixels } from '../../client/landscape/terrain-detail.js';

const root = new URL('../../', import.meta.url);
const w318 = process.argv.includes('--w318');
const courtTones = process.argv.includes('--court-tones');
const handCut = process.argv.includes('--hand-cut');
const pavingLawn = handCut || process.argv.includes('--paving-lawn');
const workerProof = courtTones || pavingLawn;
const w320 = process.argv.includes('--w320') || workerProof;
const [width, height] = workerProof ? [960, 540] :
  (w318 || w320) && process.argv.includes('--1440p') ? [2560, 1440] : [1280, 720];
const focal = 1 / Math.tan(67 * Math.PI / 360);
const readCameras = name => {
  const document = JSON.parse(readFileSync(new URL(`tools/qa/cameras/${name}.json`, root)));
  return document.cameras ?? document;
};
const controls = [
  readCameras('tour-national').find(camera => camera.name === 'rossio-eye'),
  { name: 'comercio-eye', lat: 38.7080, lon: -9.1365, h: 4.74, yaw: 0, pitch: -0.18,
    time: 17, wait: 45, mode: 'fly', date: '2026-05-15', weather: 'clear_nortada' },
  readCameras('wave27-W164').find(camera => camera.name === 'gloria-yard-eye'),
];

function readTile(zone, x, y) {
  const file = new URL(`data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`, root);
  return existsSync(file) && decodeTile(gunzipSync(readFileSync(file)));
}

function pose(camera) {
  const zone = zoneForLonLat(camera.lon, camera.lat);
  const [e, n] = project(zone, camera.lon, camera.lat), [x, y] = tileOf(0, e, n);
  const tile = readTile(zone, x, y);
  if (!tile) throw new Error(`Missing v10 camera tile for ${camera.name}`);
  const h = camera.h ?? Math.max(ground.terrainSampler(tile)(e - tile.originX, n - tile.originY) + (camera.eye ?? 1.7),
    (camera.clear ?? 0) + (camera.clearMargin ?? 0));
  return { ...camera, e, n, h, x, y, tile, zone };
}

async function baseline(revision) {
  const suffix = '?frontage-baseline';
  const files = new Set(['client/ground/materials.js', 'client/ground/paving.js',
    'client/ground/settled-surface.js', 'client/ground/texture.js']);
  if (w320) for (const path of ['client/landscape/build.js', 'client/landscape/materials.js',
    'client/landscape/terrain-detail.js', 'client/landscape/cover-filter.js', 'client/ground/terrain-shader.js']) files.add(path);
  const archive = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.endsWith(suffix) && specifier.startsWith('.')) {
        const url = new URL(specifier, context.parentURL).href;
        if (files.has(url.slice(root.href.length))) return { url: url + suffix, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.endsWith(suffix)) return next(url, context);
      const path = url.slice(root.href.length, -suffix.length);
      const source = execFileSync('git', ['show', `${revision}:${path}`], { cwd: root, encoding: 'utf8' });
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    const [materials, texture, landscape] = await Promise.all([
      import(new URL(`client/ground/materials.js${suffix}`, root).href),
      import(new URL(`client/ground/texture.js${suffix}`, root).href),
      w320 ? import(new URL(`client/landscape/build.js${suffix}`, root).href) : undefined,
    ]);
    return { ...materials, ...texture, buildLandscape: landscape?.build };
  } finally { archive.deregister(); }
}

// Use the worker's exact raster and weights. Vector meshes supply depth
// occlusion; their separately drawn colours are outside these metrics.
class TestCanvas {
  constructor(width, height) {
    Object.assign(this, { width, height, pixels: new Uint8ClampedArray(width * height * 4) });
  }
  getContext() { return this; }
  createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), w, h }; }
  putImageData({ data, w, h }, x, y) {
    for (let j = 0; j < h; j++) this.pixels.set(data.subarray(j * w * 4, (j + 1) * w * 4), ((y + j) * this.width + x) * 4);
  }
  drawImage(canvas, x, sourceRow, width, height, dx, row, dw, count) {
    const stride = this.width * 4;
    for (let j = 0; j < count; j++) this.pixels.copyWithin((row + j) * stride, sourceRow * stride, (sourceRow + 1) * stride);
  }
  save() {}
  restore() {}
  setTransform() {}
  beginPath() {}
  moveTo() {}
  lineTo() {}
  rect() {}
  clip() {}
  closePath() {}
  fill() {}
  transferToImageBitmap() { return this; }
}

async function writePose(directory, camera, before) {
  const { tile, e, n, h, x, y, zone, yaw, pitch } = camera;
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const back = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const up = [Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)];
  const view = right.flatMap((_, i) => [right[i], up[i], back[i], 0]).concat([0, 0, 0, 1]);
  const near = 0.1, far = 3000;
  const projection = [focal * height / width, 0, 0, 0, 0, focal, 0, 0, 0, 0,
    (near + far) / (near - far), -1, 0, 0, 2 * near * far / (near - far), 0];
  const season = (Date.parse(camera.date ?? '2026-06-21') - Date.UTC(2026, 0, 1)) / (365 * 86400000);
  const tiles = [];
  const [west, south] = tileOf(0, e - 160, n - 160), [east, north] = tileOf(0, e + 160, n + 160);
  for (let j = south; j <= north; j++) for (let i = west; i <= east; i++) {
    const local = i === x && j === y ? tile : readTile(zone, i, j);
    if (local) tiles.push(local);
  }
  const chunks = [];
  const put = array => chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
  const floats = values => put(Float32Array.from(values));
  const ints = values => put(Int32Array.from(values));
  function meshes(items, stride = 3) {
    ints([items.reduce((sum, mesh) => sum + mesh.positions.length / 3, 0),
      items.reduce((sum, mesh) => sum + mesh.indices.length, 0)]);
    for (const mesh of items) {
      if (stride === 3) {
        put(mesh.positions);
        continue;
      }
      const vertices = new Float32Array(mesh.positions.length / 3 * stride);
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const corner = i / 3, at = corner * stride;
        vertices.set(mesh.positions.subarray(i, i + 3), at);
        vertices.set(mesh.normals.subarray(i, i + 3), at + 3);
        if (stride === 10) {
          vertices[at + 6] = mesh.attrs.aGroundStyle?.array[corner] ?? 0;
          vertices[at + 7] = mesh.attrs.aPavingEdges?.array[corner * 2] ?? 0;
          vertices[at + 8] = mesh.attrs.aPavingEdges?.array[corner * 2 + 1] ?? 0;
          vertices[at + 9] = mesh.attrs.aPavingFan?.array[corner] ?? 0;
        }
      }
      put(vertices);
    }
    let offset = 0;
    for (const mesh of items) {
      put(Uint32Array.from(mesh.indices, index => index + offset));
      offset += mesh.positions.length / 3;
    }
  }
  ints([tiles.length]);
  floats([...view, ...projection, season]);
  for (const local of tiles) {
    await ground.prepareWaterfront(local);
    const options = { quality: 'high', detail: 1 };
    const worker = workerProof && await buildTilePayload({
      zone: local.zone, x: local.x, y: local.y, level: 0, quality: 'high', time: camera.time,
      key: local.key, baseOnly: true, facadeEye: [e, n], distance: Math.hypot(e - local.originX, n - local.originY),
    }, local, { ground, buildings: { buildBuildings }, plugins: {} });
    const terrain = worker ? worker.meshes.filter(mesh => mesh.key === 'gnd.terrain') :
      ground.buildTerrain(local, options).meshes;
    const occluders = worker ? worker.meshes.filter(mesh => mesh.key !== 'gnd.terrain') : [
      ...terrain.slice(1), ...ground.buildRoads(local, options), ...ground.buildAreas(local, options),
      ...buildBuildings(local, { ...options, infillPlan: [] }),
    ];
    const landscape = buildLandscape(local, options).data;
    floats([local.originX - e, -h, n - local.originY, local.originX, local.originY, local.size,
      local.zone, ...terrainDetailPhases(local.originX, local.originY), Number(Boolean(landscape?.mask?.length))]);
    meshes(terrain.slice(0, 1), 6);
    meshes(occluders);
    if (pavingLawn) meshes(occluders.filter(mesh => mesh.key === 'gnd.calcada'), 10);
    for (const paint of [before.paintGroundTexture, ground.paintGroundTexture]) {
      const map = worker ? worker.bitmap :
        paint({ ...local, landcover: { ...local.landcover, cls: new Uint8Array(local.landcover.cls) } }, 512);
      const extra = Math.max(0, map.height - map.width - SETTLED_GUTTER - SETTLED_MASK_SIDE);
      ints([map.width, map.height, workerProof && extra % 2 ? extra - 257 : extra]);
      put(map.pixels);
    }
    if (w320) {
      for (const data of [before.buildLandscape(local, options).data, landscape]) {
        ints([data?.mask?.length ? data.side : 0, data?.detailOnly ? -1 : Number(Boolean(data?.mask?.length)),
          data?.biome ?? 0]);
        if (data?.mask?.length) put(data.mask);
      }
    }
  }
  writeFileSync(join(directory, `${camera.name}.pose`), Buffer.concat(chunks));
}

function writeShaders(directory, before) {
  const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const vert = `
    #include <common>
    in vec3 position, normal;
    uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
    uniform vec3 testOffset;
    out vec3 vViewPosition;
    out vec2 vMapUv;
    ${w320 ? 'out vec3 testNormal;' : ''}
    void main() {
      vec3 transformed = position;
      vec3 view = (viewMatrix * vec4(position + testOffset, 1.0)).xyz;
      gl_Position = projectionMatrix * vec4(view, 1.0);
      vViewPosition = -view;
      vMapUv = vec2(position.x, -position.z) / 512.0;
      ${w320 ? 'testNormal = mat3(viewMatrix) * normal;' : ''}
      #include <begin_vertex>
    }`;
  const frag = `
    #include <common>
    uniform sampler2D map;
    uniform mat4 viewMatrix;
    uniform vec3 cameraPosition;
    in vec3 vViewPosition;
    in vec2 vMapUv;
    ${w320 ? 'in vec3 testNormal;' : ''}
    out vec4 colour;
    vec3 inverseTransformDirection(vec3 v, mat4 m) { return normalize((vec4(v, 0.0) * m).xyz); }
    void main() {
      vec4 diffuseColor = vec4(1.0);
      float earth = 0.0, roughnessFactor = 0.98;
      vec3 normal = ${w320 ? 'normalize(testNormal)' : 'vec3(0, 1, 0)'};
      float faceDirection = 1.0;
      #include <map_fragment>
      #include <color_fragment>
      #include <roughnessmap_fragment>
      #include <normal_fragment_maps>
      ${pavingLawn ? '#include <emissivemap_fragment>' : ''}
      float depth = clamp(vViewPosition.z, 0.0, 1023.0);
      float metric = 1.0 + floor(earth * 1024.0 + 0.5) + depth / 1024.0;
      ${w320 ? 'diffuseColor.rgb *= 0.52 + 0.48 * max(0.0, dot(normal, mat3(viewMatrix) * vec3(0.6, 0.8, 0.0)));' : ''}
      colour = vec4(pow(max(vec3(0.0), diffuseColor.rgb), vec3(1.0 / 2.2)), metric);
    }`;
  const strip = source => source.replace(/#include <\w+>/g, '');
  for (const [name, create] of [['before', before.createTerrainMaterial], ['after', createTerrainMaterial]]) {
    for (const layout of w320 ? ['settled', 'plain'] : ['settled']) {
      const shader = { uniforms: {}, vertexShader: vert, fragmentShader: frag };
      const atlas = layout === 'settled' ? SETTLED_GUTTER + SETTLED_MASK_SIDE : 0;
      create({ THREE: auditThree }, { width: 512, height: 512 + atlas }).onBeforeCompile(shader);
      shader.fragmentShader = shader.fragmentShader.replace('vec3 cover = textureLod(map, maskUv, 0.0).rgb;',
        `vec3 cover = textureLod(map, maskUv, 0.0).rgb;
        earth = cover.r * smoothstep(0.20, 0.97, cover.g / max(cover.r, 0.001))${w320 || name === 'after' ? ' * (1.0 - groundFrontage)' : ''};`);
      if (courtTones && layout === 'settled') {
        shader.fragmentShader = shader.fragmentShader
          .replace('uGroundCourtDetail > 0.5', name === 'after' ? 'true' : 'false')
          .replace('float depth = clamp', 'earth = groundCourt; float depth = clamp');
      }
      if (pavingLawn && !handCut) {
        shader.fragmentShader = shader.fragmentShader.replace('float depth = clamp',
          'earth = float(lsDetailCover.x == -1.0); float depth = clamp');
        if (name === 'before') shader.fragmentShader = shader.fragmentShader
          .replace('if (lawn > 0.99)', 'if (false)')
          .replace('if (lawn) return 0.0;', '');
      }
      const program = layout === 'settled' ? name : `${name}-plain`;
      writeFileSync(join(directory, `${program}.vert.glsl`), prefix + '#define attribute in\n#define varying out\n' + strip(shader.vertexShader));
      writeFileSync(join(directory, `${program}.frag.glsl`), prefix + '#define varying in\n#define texture2D texture\n#define USE_MAP\n' +
        strip(shader.fragmentShader));
    }
  }
  if (pavingLawn) {
    const material = patchIslandPaving(createGroundMaterials({ THREE: auditThree })['gnd.calcada'], { zone: 0 });
    const shader = { uniforms: {}, vertexShader: `
      in vec3 position, normal;
      uniform vec3 testOffset;
      uniform mat4 viewMatrix, projectionMatrix;
      out vec3 vViewPosition;
      out vec3 testNormal;
      void main() {
        vec2 uv = position.xz * vec2(1.0, -1.0);
        vec3 objectNormal = normal;
        #include <begin_vertex>
        vec3 view = (viewMatrix * vec4(position + testOffset, 1.0)).xyz;
        gl_Position = projectionMatrix * vec4(view, 1.0);
        vViewPosition = -view;
        testNormal = mat3(viewMatrix) * normalize(normal);
        #include <project_vertex>
      }`, fragmentShader: `
      in vec3 vViewPosition;
      in vec3 testNormal;
      uniform mat4 viewMatrix;
      out vec4 colour;
      vec3 inverseTransformDirection(vec3 v, mat4 m) { return normalize((vec4(v, 0.0) * m).xyz); }
      void main() {
        vec4 diffuseColor = vec4(0.701102, 0.679542, 0.590619, 1.0);
        #include <color_fragment>
        ${handCut ? `
        vec3 normal = normalize(testNormal);
        float faceDirection = 1.0, roughnessFactor = 0.87;
        #include <roughnessmap_fragment>
        #include <normal_fragment_maps>
        vec3 light = normalize(mat3(viewMatrix) * vec3(0.35, 0.65, 0.55));
        float ndl = max(0.0, dot(normal, light));
        float sheen = pow(max(0.0, dot(normal, normalize(light + normalize(vViewPosition)))),
          mix(34.0, 7.0, roughnessFactor));
        diffuseColor.rgb = diffuseColor.rgb * (0.53 + 0.47 * ndl) +
          vec3(min(0.06, sheen * 0.17 * (1.0 - roughnessFactor)));` : ''}
        colour = vec4(pow(max(vec3(0.0), diffuseColor.rgb), vec3(1.0 / 2.2)),
          2048.0 + clamp(length(vViewPosition), 0.0, 1023.0) / 1024.0);
      }` };
    material.onBeforeCompile(shader);
    const vertex = shader.vertexShader
      .replace('attribute vec2 aGroundOrigin;', 'uniform vec2 aGroundOrigin;')
      .replace('attribute vec4 aGround, aGroundPacked;', 'const vec4 aGround = vec4(0.0), aGroundPacked = vec4(0.0, 0.0, 0.0, -1.0);');
    const previous = shader.fragmentShader.replace(/bool handCut = [^;]+;/, 'bool handCut = false;');
    assert.notEqual(previous, shader.fragmentShader, 'hand-cut A/B must disable the new branch');
    const legacy = previous
      .replace(/float detail = pebble \?[\s\S]*?\n  vec3 basalt =/, `float detail = pebble ?
        pavingPebbleDetail(stones, madeira ? vec2(0.04, 0.05) : vec2(0.05, 0.0625), stoneDx, stoneDy, madeira ? 0.95 : 0.68) :
        pavingMainlandCubes(stoneFrame, stoneOffset, stonePixel);
        vec3 basalt =`)
      .replace('0.142, footprint', '0.115, footprint').replace('0.142, 0.158', '0.115, 0.14')
      .replace('0.73, 0.686, 0.585', '0.64, 0.60, 0.51')
      .replace(/  if \(!pebble && motif == 0\.0\)\n    mineral = mix\(0\.995, mineral, 0\.45\)[^\n]+\n/, '');
    for (const [name, fragment] of [['paving-before', handCut ? previous : legacy],
      ['paving-after', handCut ? shader.fragmentShader : previous]]) {
      writeFileSync(join(directory, `${name}.vert.glsl`), prefix + '#define attribute in\n#define varying out\n' + strip(vertex));
      writeFileSync(join(directory, `${name}.frag.glsl`), prefix + '#define varying in\n' + strip(fragment));
    }
  }
  if (w318) {
    const materials = createGroundMaterials({ THREE: auditThree });
    for (const name of ['dirt', 'sand']) {
      const shader = standardShader();
      materials[`gnd.${name}`].onBeforeCompile(shader);
      shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>',
        'vec3 objectNormal = normal;');
      writeFileSync(join(directory, `${name}.vert.glsl`), prefix + '#define attribute in\n#define varying out\n' +
        strip(shader.vertexShader));
      writeFileSync(join(directory, `${name}.frag.glsl`), prefix + '#define varying in\n#define texture2D texture\n' +
        strip(shader.fragmentShader));
    }
  }
  writeFileSync(join(directory, 'depth.vert.glsl'), prefix + strip(vert));
  writeFileSync(join(directory, 'depth.frag.glsl'), prefix + 'out vec4 colour; void main() { colour = vec4(0.0); }');
}

function terrainDiff(beforePath, afterPath) {
  const read = path => {
    const bytes = readFileSync(path);
    return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  };
  const before = read(beforePath), after = read(afterPath);
  const near = { pixels: 0, changed: 0, significant: 0, max: 0 };
  const far = { pixels: 0, changed: 0, significant: 0, max: 0 };
  assert.equal(before.length, after.length);
  for (let i = 0; i < before.length; i += 4) {
    if (before[i + 3] < 1 || after[i + 3] < 1) continue;
    const depth = (before[i + 3] % 1) * 1024;
    const x = ((i / 4) % width + 0.5 - width / 2) * 2 / (focal * height);
    const y = (Math.floor(i / 4 / width) + 0.5 - height / 2) * 2 / (focal * height);
    const stats = depth * Math.hypot(x, y, 1) < 30.1 ? near : far;
    const delta = Math.max(Math.abs(before[i] - after[i]), Math.abs(before[i + 1] - after[i + 1]),
      Math.abs(before[i + 2] - after[i + 2]));
    stats.pixels++;
    stats.changed += delta > 0;
    stats.significant += delta >= 0.5 / 255;
    stats.max = Math.max(stats.max, delta);
  }
  return { near, far };
}

function courtToneMetrics(beforePath, afterPath) {
  const frames = [beforePath, afterPath].map(path => {
    const bytes = readFileSync(path);
    return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  });
  const output = new URL('test/ground/urban-open-proof/r4/', root);
  mkdirSync(output, { recursive: true });
  const samples = frames.map((frame, variant) => {
    const rgba = new Uint8ClampedArray(frame.length);
    const wide = [], near = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const source = ((height - 1 - y) * width + x) * 4, target = (y * width + x) * 4;
      rgba.set([frame[source] * 255, frame[source + 1] * 255, frame[source + 2] * 255, 255], target);
      if (frame[source + 3] < 1024) continue;
      const depth = (frame[source + 3] % 1) * 1024;
      const luma = 255 * (0.2126 * frame[source] + 0.7152 * frame[source + 1] + 0.0722 * frame[source + 2]);
      if (depth > 60 && x >= 482 && x <= 535 && y >= 359 && y <= 409) wide.push(luma);
      if (depth < 40) near.push(luma);
    }
    const file = (variant ? afterPath : beforePath).split(/[\\/]/).at(-1).replace('.rgba', '.png');
    writeFileSync(new URL(file, output), encodePng({ width, height, rgba }));
    wide.sort((a, b) => a - b);
    return { wideCount: wide.length, lumaP90MinusP10: wide.length ?
      +(wide[Math.floor(wide.length * 0.9)] - wide[Math.floor(wide.length * 0.1)]).toFixed(2) : null,
    nearCount: near.length };
  });
  return samples;
}

function pavingLawnMetrics(paths) {
  const output = new URL(handCut ? 'test/ground/hand-cut-proof/' : 'test/ground/paving-lawn-proof/', root);
  mkdirSync(output, { recursive: true });
  return paths.map(path => {
    const bytes = readFileSync(path), frame = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
    const rgba = new Uint8ClampedArray(frame.length);
    let lawnCount = 0, lawnSum = 0, lawnEnergy = 0, pavingNear = 0, pavingFar = 0, near = 0, far = 0;
    let closeCount = 0, closeEnergy = 0, closeSaturation = 0;
    const luma = i => 255 * (0.2126 * frame[i] + 0.7152 * frame[i + 1] + 0.0722 * frame[i + 2]);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = ((height - 1 - y) * width + x) * 4;
      rgba.set([frame[i] * 255, frame[i + 1] * 255, frame[i + 2] * 255, 255], (y * width + x) * 4);
      if (x < 2 || x >= width - 2) continue;
      const kind = Math.floor(frame[i + 3]);
      if (kind !== Math.floor(frame[i - 8 + 3]) || kind !== Math.floor(frame[i + 8 + 3])) continue;
      const depth = (frame[i + 3] % 1) * 1024;
      if (Math.abs(depth - (frame[i - 8 + 3] % 1) * 1024) > 0.5 ||
          Math.abs(depth - (frame[i + 8 + 3] % 1) * 1024) > 0.5) continue;
      const residual = luma(i) - (luma(i - 8) + luma(i + 8)) / 2;
      if (kind === 1025 && depth > 3 && depth < 25) {
        lawnCount++;
        lawnSum += luma(i);
        lawnEnergy += residual ** 2;
      }
      if (kind === 2048 && depth >= 5 && depth < 15) {
        pavingNear++;
        near += residual ** 2;
      }
      if (kind === 2048 && depth >= 25) {
        pavingFar++;
        far += residual ** 2;
      }
      if (kind === 2048 && depth > 0.2 && depth < 5 && x > 120 && x < 640 && y > 390) {
        closeCount++;
        closeEnergy += residual ** 2;
        closeSaturation += frame[i] - frame[i + 2];
      }
    }
    writeFileSync(new URL(path.split(/[\\/]/).at(-1).replace('.rgba', '.png'), output),
      encodePng({ width, height, rgba }));
    return { lawnCount, lawnMean: lawnSum / lawnCount, lawnFineRms: Math.sqrt(lawnEnergy / lawnCount),
      pavingNear, nearFineRms: Math.sqrt(near / pavingNear), pavingFar, farFineRms: Math.sqrt(far / pavingFar),
      ...(handCut && { closeCount, closeFineRms: Math.sqrt(closeEnergy / closeCount),
        closeMeanRedMinusBlue: 255 * closeSaturation / closeCount }) };
  });
}

function metrics(path, pitch, crop = [0, width, 0, height]) {
  const bytes = readFileSync(path), pixels = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const horizon = Math.min(height, Math.ceil(height * (1 - Math.tan(pitch) * focal) / 2));
  const metres = 2 / (focal * height);
  const decoded = i => {
    const value = pixels[4 * i + 3];
    return { weight: Math.max(0, Math.floor(value) - 1) / 1024, depth: (value % 1) * 1024 };
  };
  const luma = i => 255 * (0.2126 * pixels[4 * i] + 0.7152 * pixels[4 * i + 1] + 0.0722 * pixels[4 * i + 2]);
  let earth = 0, dominant = 0, energy = 0, residualSum = 0, count = 0, terrain = 0;
  const [left, right, top, bottom] = crop;
  for (let y = height - bottom; y < Math.min(horizon, height - top); y++) for (let x = left; x < right; x++) {
    const i = y * width + x;
    const { weight, depth } = decoded(i);
    if (pixels[4 * i + 3] < 1) continue;
    terrain++;
    earth += weight;
    if (weight > 0.5) dominant++;
    if (depth < 2 || depth > 15) continue;
    const span = Math.max(1, Math.round(0.12 / (metres * depth)));
    if (x < span || x + span >= width) continue;
    if (Math.abs(decoded(i - span).depth - depth) > 0.4 || Math.abs(decoded(i + span).depth - depth) > 0.4) continue;
    const residual = luma(i) - (luma(i - span) + luma(i + span)) / 2;
    energy += residual ** 2;
    residualSum += residual;
    count++;
  }
  return { earth: 100 * earth / (horizon * width), dominant: 100 * dominant / (horizon * width),
    band: count ? energy / count : null, ...(crop[0] !== 0 || crop[1] !== width ?
      { localDeviation: count ? Math.sqrt(Math.max(0, energy / count - (residualSum / count) ** 2)) : null } : {}), count, terrain };
}

async function timeGround(before, camera) {
  const { zone, x, y } = camera;
  const bytes = gunzipSync(readFileSync(new URL(`data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`, root)));
  const variants = [before.paintGroundTexture, ground.paintGroundTexture];
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  const options = { quality: 'high', detail: 1 };
  const batchSize = 6, pairs = 14;
  for (let pair = -4; pair < pairs; pair++) for (let order = 0; order < variants.length; order++) {
    const side = (pair + order) & 1;
    const tiles = Array.from({ length: batchSize }, () => decodeTile(Buffer.from(bytes)));
    for (const tile of tiles) await ground.prepareWaterfront(tile);
    const cpu = process.threadCpuUsage(), wall = performance.now();
    for (const tile of tiles) {
      ground.buildTerrain(tile, options);
      ground.buildRoads(tile, options);
      ground.buildAreas(tile, options);
      variants[side](tile, 512);
    }
    if (pair < 0) continue;
    samples[side].wall.push((performance.now() - wall) / batchSize);
    const { user, system } = process.threadCpuUsage(cpu);
    samples[side].cpu.push((user + system) / (1000 * batchSize));
  }
  const summary = samples.map(({ cpu, wall }) => {
    const wallSorted = wall.toSorted((a, b) => a - b);
    return { cpuMean: cpu.reduce((sum, value) => sum + value, 0) / pairs,
      wallP50: wallSorted[Math.ceil(pairs * 0.5) - 1], wallP95: wallSorted[Math.ceil(pairs * 0.95) - 1] };
  });
  console.log(camera.name, JSON.stringify({ builds: batchSize * pairs, summary,
    cpuRatio: summary[1].cpuMean / summary[0].cpuMean }));
}

async function main() {
  const lotCrops = new Map([
    ['mertola-eye', [0, 600, 380, 720]],
    ['vila-vicosa-eye', [0, 600, 290, 700]],
    ['chaves-eye', [0, 590, 250, 720]],
  ]);
  const w258 = process.argv.includes('--w258');
  const street = readCameras('wave30-street');
  const loose = ['s-leiria-castelo', 's-braganca-cidadela', 's-castelo-branco', 's-santarem'];
  const cover = ['s-leiria-castelo', 's-castelo-branco', 's-braga-se'];
  const poses = (pavingLawn ? [...readCameras('buildings-sample-r48').filter(c => c.name === 'lisboa-graca-street'),
    ...(handCut ? [] : readCameras('buildings-sample-r54').filter(c => /^(porto-ramalde-facades-street|ramalde-exercito-libertador-cafe-street)$/.test(c.name)))]
    : courtTones ? [49, 48].flatMap(round => readCameras(`buildings-sample-r${round}`)
    .filter(camera => /^(setubal-bela-vista-estate-(street|150m)|tavira-candido-dos-reis-street)$/.test(camera.name)))
    : w320 ? [...readCameras('eye-cities-w56').filter(camera => cover.includes(camera.name)),
    { ...readCameras('coast-w57').find(camera => camera.name === 'c-costa-nova'),
      h: undefined, eye: 1.7, clear: 0, clearMargin: 0, time: 11 },
    ...readCameras('landmarks-w53').filter(camera => ['lm-mafra', 'lm-batalha'].includes(camera.name))]
    : w318 ? [...readCameras('eye-cities-w56').filter(camera => loose.includes(camera.name)),
    readCameras('landmarks-w53').find(camera => camera.name === 'lm-mafra')]
    : w258 ? [...street.filter(camera => lotCrops.has(camera.name)),
    ...readCameras('tour-national').filter(camera => ['rossio-eye', 'baixa-noon', 'alfama-golden'].includes(camera.name))]
    : [...street, ...controls]).map(pose);
  if (process.argv.includes('--cameras')) {
    console.log(JSON.stringify(poses, ['name', 'lat', 'lon', 'h', 'yaw', 'pitch', 'mode', 'date', 'time', 'weather', 'wait'], 2));
    return;
  }
  const revision = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? (w320 ? '71ca4bc' : w318 ? '530ae5a' : '9bd21f8');
  if (process.argv.includes('--cpu')) {
    globalThis.OffscreenCanvas = TestCanvas;
    try {
      const before = await baseline(revision);
      for (const camera of [
        ...poses.filter(camera => ['castelo-de-vide-eye', 'chaves-eye', 'gloria-yard-eye'].includes(camera.name)),
        { name: 'Ribeira', zone: 0, x: -79, y: 319 },
        { name: 'Cais do Sodre', zone: 0, x: -172, y: -208 },
        { name: 'Aveiro', zone: 0, x: -87, y: 211 },
      ]) await timeGround(before, camera);
    } finally { delete globalThis.OffscreenCanvas; }
    return;
  }
  const angle = resolve(process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox'));
  if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
    console.log('SKIP: ANGLE_DIR must point to an installed native ANGLE DLL pair');
    return;
  }
  const directory = mkdtempSync(join(tmpdir(), 'portugal-frontage-'));
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  globalThis.OffscreenCanvas = TestCanvas;
  try {
    const before = workerProof ? { createTerrainMaterial, paintGroundTexture: ground.paintGroundTexture,
      buildLandscape } : await baseline(revision);
    writeShaders(directory, before);
    for (const camera of poses) await writePose(directory, camera, before);
    writeFileSync(join(directory, 'detail.rgba'), terrainDetailPixels());
    const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs', 'client/render/AngleOcclusion.cs',
      'test/landscape/AngleTerrainDetail.cs', 'test/ground/AngleFrontage.cs']
      .map(path => quote(fileURLToPath(new URL(path, root))));
    const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') + ')\n' +
      '[SkyAngleSmoke]::RunFrontage(' + [quote(angle), quote(directory), TERRAIN_DETAIL_SIDE, width, height,
        w320 ? '$true' : '$false', workerProof ? '$false' : '$true', pavingLawn ? '$true' : '$false'].join(', ') + ')';
    console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim());
    for (const { name, pitch } of poses) {
      const beforePath = join(directory, `${name}-0.rgba`), afterPath = join(directory, `${name}-1.rgba`);
      if (pavingLawn) {
        console.log(name, JSON.stringify(pavingLawnMetrics([beforePath, afterPath])));
        continue;
      }
      if (courtTones) {
        console.log(name, courtToneMetrics(beforePath, afterPath));
        continue;
      }
      const crop = w258 ? lotCrops.get(name) : undefined;
      const readback = [beforePath, afterPath].map(path => metrics(path, pitch, crop));
      console.log(name, JSON.stringify(readback));
      if (w318) {
        const diff = terrainDiff(beforePath, afterPath);
        console.log(name, JSON.stringify(diff));
        if (name === 'lm-mafra') assert.ok(diff.far.pixels > 0 && diff.near.changed === 0 && diff.far.changed === 0);
        else assert.ok(diff.near.changed > 0 && diff.far.max < 0.5 / 255);
      }
      if (w320) {
        const diff = terrainDiff(beforePath, afterPath);
        console.log(name, JSON.stringify(diff));
        if (name.startsWith('lm-')) {
          assert.ok(diff.far.pixels > 0 && diff.near.changed === 0 && diff.far.significant / diff.far.pixels <= 0.005);
        } else {
          assert.ok(diff.near.significant > 100 && diff.far.significant === 0, name);
          assert.ok(readback[1].band > 1.2 * readback[0].band, `${name}: no local detail contrast gain`);
        }
      }
      if (w258 && !crop) console.log('identical:', readFileSync(beforePath).equals(readFileSync(afterPath)));
    }
  } finally {
    delete globalThis.OffscreenCanvas;
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  }
}

if (!process.env.NODE_TEST_CONTEXT) await main();
