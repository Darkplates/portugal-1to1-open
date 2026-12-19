import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { propDetail } from '../../client/engine/prop-lod.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import * as materials from '../../client/landscape/materials.js';
import { createLandscapePlugin, forestPropFilter, QUALITY, WOODLAND_LOD } from '../../client/landscape/plugin.js';
import { terrainDetailPhases, terrainDetailPixels, TERRAIN_DETAIL_SIDE } from '../../client/landscape/terrain-detail.js';
import { buildProps } from '../../client/props/build.js';
import { TREE_MODELS } from '../../client/props/catalog.js';
import { buildCrownLeafAtlas, CROWN_ATLAS_SIDE, WOODLAND_ATLAS_SIDE } from '../../client/props/crown-leaf-atlas.js';
import { createWoodlandCrownMaterial, createPropModels } from '../../client/props/models.js';
import { createCrownMaterial } from '../../client/props/crown-material.js';
import { MONTADO_MODELS, MONTADO_FAR } from '../../client/props/montado.js';
import { crownSeasonPatch } from '../../client/props/seasonal-crown.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { withArchivedRevision } from '../shared/paired-timing.mjs';
import { writeShaders } from './canopy-angle.mjs';
import { Group, THREE } from './scatter-scene.mjs';
import { patchWoodlandHandoff } from '../../client/landscape/models.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const root = new URL('../../', import.meta.url);
const readCameras = name => JSON.parse(readFileSync(new URL(`tools/qa/cameras/${name}.json`, root), 'utf8')).cameras;
const pathFor = key => new URL(`data/tiles-v10/${key}.bin.gz`, root);
const readTile = key => existsSync(pathFor(key)) ? decodeTile(gunzipSync(readFileSync(pathFor(key)))) : null;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const propTrees = new Set([...Object.values(TREE_MODELS), ...MONTADO_MODELS, MONTADO_FAR]);
const attributes = [
  'position', 'normal', 'color', 'aLandscapePart', 'aLandscapeInstance', 'aLandscapeCrownColor',
  'aLandscapeTorBase', 'aLandscapeTorNormal', 'aWoodlandEnd',
  'aCrownLight', 'aTreeSurface', 'aTreeSeasonPart', 'aTreeWinterPart',
  'aCrownPositionDelta', 'aCrownNormalDelta', 'aCrownLeaf', 'instanceMatrix',
];
const programs = ['scatter', 'scrub', 'legacy', 'woodland', 'deciduous', 'props', 'props-deciduous'];
const groves = process.argv.includes('--groves');
const summit = process.argv.includes('--summit');
const baseline = summit ? '7fa190c' : groves ? 'b862266' : 'ee4b05a';
const targets = new Set(['ru-alentejo-wheat', 'is-laurisilva-caldeirao', 'ru-geres-valley']);
const width = 2560, height = 1440;
const angleThree = { ...THREE, Matrix4: class {
  set(...rows) {
    // THREE.Matrix4.set takes rows, but stores columns for the GPU.
    this.values = rows.map((_, i) => rows[(i % 4) * 4 + Math.floor(i / 4)]);
  }
} };

function readPose(camera, build = buildLandscape) {
  const { lat, lon, yaw, pitch, time } = camera;
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const terrain = new Map(), scatter = new Map();
  function getTile(key) {
    if (!terrain.has(key)) terrain.set(key, readTile(key));
    return terrain.get(key);
  }
  function ground(east, north) {
    const tile = getTile([zone, 0, ...tileOf(0, east, north)].join('/'));
    return tile ? terrainSampler(tile)(east - tile.originX, north - tile.originY) : -Infinity;
  }
  const surface = ground(e, n), clear = camera.clear ?? 0;
  let h = camera.h ?? surface + camera.eye;
  for (let dy = -clear; dy <= clear && clear > 0; dy += 2) for (let dx = -clear; dx <= clear; dx += 2) {
    if (dx * dx + dy * dy <= clear ** 2) h = Math.max(h, ground(e + dx, n + dy) + (camera.clearMargin ?? 0));
  }
  assert.ok(Number.isFinite(h), camera.name + ' must have decoded terrain');
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const back = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const up = [Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)];
  const axes = [right, up, back];
  const sun = solarPosition(lat, lon, localTimeToUtc('2026-06-21', time, timeZoneFor(zone))).direction;
  const view = right.flatMap((_, i) => [right[i], up[i], back[i], 0])
    .concat([0, -h * up[1], -h * back[1], 1]);
  function getScatter(key, quality) {
    const cacheKey = key + '/' + quality;
    if (!scatter.has(cacheKey)) {
      const tile = getTile(key);
      scatter.set(cacheKey, tile ? build(tile, { quality }).data : undefined);
    }
    return scatter.get(cacheKey);
  }
  return { ...camera, zone, e, n, h, sun, view, viewSun: axes.map(axis => dot(axis, sun)), getTile, getScatter };
}

function landscapeScene(create, pose, quality) {
  const { zone, e, n, h, getScatter } = pose;
  const scene = new Group();
  const ctx = { THREE: angleThree, scene, settings: { quality }, uniforms: {}, services: {},
    player: { zone, e, n, h }, camera: { position: { x: 0, y: h, z: 0 } }, origin: new FloatingOrigin(e, n) };
  const landscape = create();
  landscape.init(ctx);
  for (const { key, distance, level } of tileLeaves(selectTiles(zone, e, n, quality))) {
    if (distance > 940 * QUALITY[quality].distance || level > 1) continue;
    const data = getScatter(key, quality);
    if (data) landscape.onTileAdded(key, new Group(), { ...data, plugins: { landscape: data } });
  }
  landscape.update(0, ctx);
  return { stats: landscape.selftest(), dispose: () => landscape.dispose(),
    meshes: scene.children[0].children.filter(mesh => mesh.visible && mesh.count) };
}

function propsScene(models, pose) {
  const { zone, e, n, getTile, getScatter } = pose;
  const meshes = [];
  for (const { key, level, distance } of tileLeaves(selectTiles(zone, e, n, 'high'))) {
    if (distance > 600 || level > 1) continue;
    const tile = getTile(key);
    if (!tile) continue;
    const filter = forestPropFilter(getScatter(key, 'high'));
    const far = level === 0 && propDetail('high', distance).far;
    for (const { model, matrices } of buildProps(tile, { quality: 'high' }).instances) {
      const name = model.replace(/@far$/, '');
      if (!propTrees.has(name) || name === 'palm') continue;
      const { material, geometry } = models[far ? model + '@far' : model];
      const array = (Object.values(TREE_MODELS).includes(name) && filter?.(matrices)) || matrices;
      if (!array.length) continue;
      const placed = array.slice();
      for (let i = 12; i < placed.length; i += 16) {
        placed[i] += tile.originX - e;
        placed[i + 2] += n - tile.originY;
      }
      meshes.push({ geometry, material, count: array.length / 16, instanceMatrix: { array: placed } });
    }
  }
  return meshes;
}

function writePropShader(folder, name, material) {
  const shader = {
    uniforms: {},
    vertexShader: `
      in vec3 position, normal, color;
      out vec3 vNormal, vViewPosition, vColor;
      void main() {
        vec3 objectNormal = normal;
        vec3 transformed = position;
        #include <beginnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        mat3 basis = mat3(instanceMatrix);
        vec3 scale2 = vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]));
        vNormal = mat3(viewMatrix) * basis * (objectNormal / scale2);
        vViewPosition = -mvPosition.xyz;
        vColor = color;
      }`,
    fragmentShader: `
      in vec3 vNormal, vViewPosition, vColor;
      uniform vec3 testSun;
      uniform mat4 viewMatrix;
      uniform bool isOrthographic;
      out vec4 colour;
      void main() {
        vec3 normal = normalize(vNormal);
        vec4 diffuseColor = vec4(vColor, 1.0);
        #include <alphatest_fragment>
        #include <normal_fragment_maps>
        float beam = max(dot(normal, testSun), 0.0);
        colour = vec4(pow(max(vec3(0.0), diffuseColor.rgb * (0.32 + 0.68 * beam)), vec3(1.0 / 2.2)), 1.0);
      }`,
  };
  material.onBeforeCompile(shader);
  const header = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const strip = source => source.replace(/#include <\w+>/g, '');
  const vertex = shader.vertexShader.replace('#include <project_vertex>',
    'vec4 mvPosition = viewMatrix * instanceMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;');
  writeFileSync(join(folder, name + '.vert.glsl'), header +
    '#define attribute in\n#define varying out\n#define USE_INSTANCING\n#define modelViewMatrix viewMatrix\n' +
    'in mat4 instanceMatrix; uniform mat4 viewMatrix, projectionMatrix; const mat4 modelMatrix = mat4(1.0);\n' + strip(vertex));
  writeFileSync(join(folder, name + '.frag.glsl'), header + '#define varying in\n' + strip(shader.fragmentShader));
}

function faceNormals(position) {
  const result = new Float32Array(position.length);
  for (let i = 0; i < position.length; i += 9) {
    const a = position[i + 3] - position[i], b = position[i + 4] - position[i + 1], c = position[i + 5] - position[i + 2];
    const x = position[i + 6] - position[i], y = position[i + 7] - position[i + 1], z = position[i + 8] - position[i + 2];
    const shape = [b * z - c * y, c * x - a * z, a * y - b * x];
    const length = Math.hypot(...shape) || 1;
    const normal = shape.map(v => v / length);
    for (let j = 0; j < 9; j += 3) result.set(normal, i + j);
  }
  return result;
}

function writePose(folder, pose, allMeshes, previousOverlap, prior) {
  const { name, e, n, zone, h, view, viewSun, sun, getTile, getScatter } = pose;
  const f = 1 / Math.tan(67 * Math.PI / 360);
  const projection = [f * height / width, 0, 0, 0, 0, f, 0, 0, 0, 0, -1.00002, -1, 0, 0, -0.2, 0];
  const chunks = [];
  const put = array => chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
  const floats = values => put(Float32Array.from(values));
  const ints = values => put(Int32Array.from(values));
  floats([...view, ...projection, ...viewSun, ...sun, h, zone, previousOverlap, WOODLAND_LOD.high.overlap]);
  const tiles = tileLeaves(selectTiles(zone, e, n, 'high')).filter(({ distance }) => distance <= 940)
    .map(({ key }) => ({ key, tile: getTile(key), data: getScatter(key, 'high') })).filter(({ tile }) => tile);
  ints([tiles.length]);
  for (const { key, tile, data } of tiles) {
    const geometry = buildTerrain(tile, { quality: 'high' }).meshes[0];
    const side = data?.mask.length ? data.side : 0;
    const count = geometry.positions.length / 3;
    floats([tile.originX - e, 0, n - tile.originY, tile.originX, tile.originY, tile.size, data?.biome ?? 0,
      zone, ...terrainDetailPhases(tile.originX, tile.originY)]);
    const granite = summit && data?.graniteCover;
    ints([count, geometry.indices.length, side, granite?.side ?? 0, 1]);
    const vertices = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      vertices.set(geometry.positions.subarray(i * 3, i * 3 + 3), i * 6);
      vertices.set(geometry.normals.subarray(i * 3, i * 3 + 3), i * 6 + 3);
    }
    put(vertices);
    put(Uint32Array.from(geometry.indices));
    if (summit) ints([data?.drainage?.side ?? 0]);
    if (side) put(data.mask);
    if (summit && data?.drainage) {
      const old = prior.getScatter(key, 'high').drainage;
      assert.equal(old.side, data.drainage.side);
      for (const field of [old, data.drainage]) {
        const rows = new Uint8Array(Math.ceil(field.pixels.length / (4 * side)) * 4 * side);
        rows.set(field.pixels);
        put(rows);
      }
    }
    if (granite) put(granite.pixels);
    put(Uint8Array.of(0, 0, 0, 255));
  }
  for (const meshes of allMeshes) {
    ints([meshes.length]);
    for (const { geometry, material, count, instanceMatrix } of meshes) {
      const attrs = geometry.attributes, index = Uint16Array.from(geometry.index?.array ?? geometry.index ?? []);
      const shaderKey = material.customProgramCacheKey();
      const landscape = Boolean(attrs.aLandscapePart), deciduous = Boolean(attrs.aTreeSeasonPart);
      const shader = landscape ? (shaderKey.includes('woodland-legacy') ? 'legacy' :
        material.name.endsWith('scrub') ? 'scrub' : 'scatter') : attrs.aWoodlandEnd ?
        (deciduous ? 'deciduous' : 'woodland') : deciduous ? 'props-deciduous' : 'props';
      const state = { uniforms: {}, vertexShader: '', fragmentShader: '' };
      if (!landscape) material.onBeforeCompile(state);
      const atlas = state.uniforms.tPropLeafClusters?.value?.width === WOODLAND_ATLAS_SIDE ? 5 : 4;
      const info = Object.entries(attrs).map(([key, attr]) => [key, attr.array, attr.itemSize,
        Number(['aWoodlandEnd', 'aLandscapeInstance', 'aLandscapeCrownColor'].includes(key))]);
      if (!attrs.normal) info.push(['normal', faceNormals(attrs.position.array), 3, 0]);
      info.push(['instanceMatrix', instanceMatrix.array, 16, 1]);
      ints([programs.indexOf(shader), atlas, attrs.position.array.length / 3, index.length, count, info.length]);
      for (const [key, array, size, instance] of info) {
        const attribute = attributes.indexOf(key);
        assert.ok(attribute >= 0, 'Unknown attribute ' + key);
        ints([attribute, size, instance]);
        floats(array.slice(0, (instance ? count : attrs.position.array.length / 3) * size));
      }
      put(index);
    }
  }
  writeFileSync(join(folder, name + '.woodland'), Buffer.concat(chunks));
}

function compare(folder, pose, images) {
  const raster = version => readFileSync(join(folder, `${pose.name}-${version}.rgba`));
  const before = raster(0), after = raster(1);
  let pixels = 0, peak = 0;
  for (let i = 0; i < before.length; i += 4) {
    pixels += Number(before[i] !== after[i] || before[i + 1] !== after[i + 1] || before[i + 2] !== after[i + 2]);
    for (let j = i; j < i + 3; j++) peak = Math.max(peak, Math.abs(before[j] - after[j]));
  }
  const ratio = pixels / (before.length / 4);
  console.log(pose.name, { changedPixels: pixels, ratio, peak });
  if (summit || groves && targets.has(pose.name)) assert.ok(pixels > 0, pose.name);
  else if (groves && pose.name.startsWith('f-')) assert.equal(pixels, 0, pose.name);
  else if (!pose.name.startsWith('f-')) assert.ok(ratio <= 0.02, pose.name + ' aerial control');
  else if (pose.name !== 'f-montado-eye') assert.ok(pixels > 0, pose.name + ' has visible woodland detail');
  if (images) {
    const side = width / 2, rows = height / 2;
    const rgba = new Uint8Array(before.length + after.length);
    for (const [x, raster] of [before, after].entries()) for (let y = 0; y < rows; y++) {
      const i = (rows - 1 - y) * side * 4;
      rgba.set(raster.subarray(i, i + side * 4), (y * 2 + x) * side * 4);
    }
    writeFileSync(join(images, pose.name + '.png'), encodePng({ width, height: rows, rgba }));
  }
}

const angle = resolve(process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox'));
assert.ok(process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll')), 'An installed native ANGLE DLL pair is required');
const images = process.argv.find(arg => arg.startsWith('--images='))?.slice(9);
const poses = summit ? readCameras('tour-w41').filter(pose =>
  ['arieiro-air', 'pico-arieiro-eye', 'monsanto-air'].includes(pose.name)) : [
  ...(groves ? JSON.parse(readFileSync(new URL('tools/qa/cameras/tour-w61.json', root), 'utf8'))
    .filter(pose => targets.has(pose.name)) : []),
  ...readCameras('forest-w59').map(pose => pose.name.startsWith('f-eucalyptus') ?
    { ...pose, lat: 40.03023988923536, lon: -8.20619032917339 } :
    { ...pose, name: pose.name.startsWith('f-bu') ? 'f-bucaco-eye' : pose.name }),
  ...readCameras('landmarks-w53').filter(pose => ['lm-batalha', 'lm-guimaraes-castelo'].includes(pose.name)),
  ...readCameras('islands-villages-w55').filter(pose => pose.name === 'i-furnas'),
];
const directory = mkdtempSync(join(tmpdir(), 'portugal-woodland-angle-'));
try {
  const overlap = { value: WOODLAND_LOD.high.overlap, progress: { value: 1 } };
  const materialCtx = { THREE };
  for (const [name, scrub] of [['ground', false], ['scatter', false], ['scrub', true]]) {
    writeShaders(directory, name, materials, { scrub, woodland: true });
  }
  writeShaders(directory, 'legacy', {
    createScatterMaterial: ctx => patchWoodlandHandoff(materials.createScatterMaterial(ctx), false, overlap),
  }, { woodland: true });
  const evergreen = () => createWoodlandCrownMaterial(THREE);
  const seasonal = () => createCrownMaterial(THREE, crownSeasonPatch(materialCtx));
  for (const [name, material] of [['woodland', evergreen()], ['deciduous', seasonal()],
    ['props', evergreen()], ['props-deciduous', seasonal()]]) {
    if (name === 'woodland' || name === 'deciduous') patchWoodlandHandoff(material, true, overlap);
    writePropShader(directory, name, material);
  }
  writeFileSync(join(directory, 'detail.rgba'), terrainDetailPixels());
  for (const woodland of [false, true]) {
    const side = woodland ? WOODLAND_ATLAS_SIDE : CROWN_ATLAS_SIDE;
    writeFileSync(join(directory, `atlas-${side}.rgba`), buildCrownLeafAtlas(woodland));
  }
  const props = createPropModels(materialCtx);
  await withArchivedRevision(baseline, 'portugal-woodland-baseline-', async before => {
    const baseline = await import(new URL('client/landscape/plugin.js', before));
    const previous = await import(new URL('client/landscape/models.js', before));
    const previousMaterials = await import(new URL('client/landscape/materials.js', before));
    const oldOverlap = { value: baseline.WOODLAND_LOD.high.overlap, progress: { value: 1 } };
    writeShaders(directory, 'ground-before', previousMaterials, { terrain: true, woodland: true });
    writeShaders(directory, 'legacy-before', {
      createScatterMaterial: ctx => previous.patchWoodlandHandoff(materials.createScatterMaterial(ctx), false, oldOverlap),
    }, { woodland: true });
    const oldModels = previous.createWoodlandModels(materialCtx, oldOverlap);
    writePropShader(directory, 'woodland-before', oldModels.get('pine').material);
    writePropShader(directory, 'deciduous-before', oldModels.get('mixed').material);
    oldModels.dispose();
    const oldBuild = summit && (await import(new URL('client/landscape/build.js', before))).build;
    for (const camera of poses) {
      const pose = readPose(camera);
      const prior = summit ? readPose(camera, oldBuild) : pose;
      for (const tier of camera.name.startsWith('f-') || targets.has(camera.name) ? Object.keys(QUALITY) : ['high']) {
        const scenes = [landscapeScene(baseline.createLandscapePlugin, prior, tier),
          landscapeScene(createLandscapePlugin, pose, tier)];
        try {
          const [old, candidate] = scenes.map(scene => scene.stats);
          const near = Object.fromEntries(scenes[1].meshes.filter(mesh => mesh.name?.startsWith('landscape.woodland.'))
            .map(mesh => [mesh.name.split('.').at(-1), mesh.count]));
          console.log(pose.name, tier, JSON.stringify({ h: pose.h, before: old, after: candidate, near }));
          assert.ok(candidate.triangles <= QUALITY[tier].budget);
          if (groves && camera.name.startsWith('f-')) {
            assert.deepEqual(candidate, old);
            for (const [i, mesh] of scenes[1].meshes.entries()) {
              const prior = scenes[0].meshes[i];
              assert.equal(mesh.count, prior.count);
              for (const attr of ['aLandscapeInstance', 'aLandscapeCrownColor', 'aWoodlandEnd']) {
                assert.ok(!mesh.geometry.attributes[attr] || mesh.geometry.attributes[attr].array.every(
                  (value, j) => value === prior.geometry.attributes[attr].array[j]), camera.name + ' ' + attr);
              }
            }
          }
          if (tier === 'high') {
            const common = propsScene(props, pose);
            writePose(directory, pose, scenes.map(scene => [...scene.meshes, ...common]), oldOverlap.value, prior);
          }
        } finally { scenes.forEach(scene => scene.dispose()); }
      }
    }
  });
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs', 'client/render/AngleOcclusion.cs',
    'client/props/CrownAngle.cs', 'test/landscape/AngleTerrainDetail.cs', 'test/landscape/AngleWoodland.cs'];
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" +
    sources.map(path => quote(fileURLToPath(new URL(path, root)))).join(', ') + ')\n' +
    `[SkyAngleSmoke]::RunWoodland(${quote(angle)}, ${quote(directory)}, ${TERRAIN_DETAIL_SIDE}, $${summit})`;
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { stdio: 'inherit' });
  } finally {
    for (const pose of poses) {
      if (existsSync(join(directory, pose.name + '-1.rgba'))) compare(directory, pose, images);
    }
  }
} finally {
  for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
  rmdirSync(directory);
}
