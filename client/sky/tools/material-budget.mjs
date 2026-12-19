import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCharacterMaterial } from '../../characters/model.js';
import { createDecorPlugin } from '../../decor/plugin.js';
import { patchTextMaterial } from '../../decor/text.js';
import { createUniforms } from '../../engine/plugins.js';
import { createGroundMaterials, createTerrainMaterial } from '../../ground/materials.js';
import { createHeritagePlugin } from '../../heritage/plugin.js';
import { makeMaterials } from '../../landmarks/materials.js';
import { createLajidoMaterial, createPicoPlants, createPicoWall } from '../../landmarks/ilhas/pico-materials.js';
import { createCliffMaterial, CLIFF_ROCK } from '../../landscape/cliff-lithology.js';
import { createScatterMaterial } from '../../landscape/materials.js';
import { LifeModels } from '../../life/models.js';
import { createOcean } from '../../ocean/plugin.js';
import { createSwashMaterial } from '../../ocean/swash.js';
import { createPropModels } from '../../props/models.js';
import { isStreetSurface, patchStreetPools } from '../../render/night-lighting.js';
import { CascadedShadows } from '../../render/shadows.js';
import { AERIAL_FRAGMENT } from '../atmosphere.js';
import * as skyChunks from '../chunks.js';
import { SCREEN_VERTEX } from '../clouds.js';
import { SHAFTS_FRAGMENT } from '../display.js';
import { FROZEN_FRAGMENT_SHADER, FROZEN_VERTEX } from '../frozen-precipitation.js';
import { createSkyRuntime } from '../plugin.js';

const angle = process.env.PORTUGAL_ANGLE ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const three = process.argv[2] ?? process.env.PORTUGAL_THREE_R170;
assert.ok(three, 'Pass the local Three r170 module path or set PORTUGAL_THREE_R170');
const THREE = await import(pathToFileURL(resolve(three)));
assert.equal(THREE.REVISION, '170', 'Use the same Three revision as the production client');
const loader = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: pathToFileURL(resolve(three)).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const { createBuildingMaterials } = await import('../../buildings/materials.js');
loader.deregister();

// Three generates its real GLSL, including the active map/light/geometry defines.
// The context records submissions; only the native ANGLE harness links them.
function sourceRecorder() {
  const noop = () => {};
  const canvas = { width: 16, height: 16, style: {}, addEventListener: noop, removeEventListener: noop };
  const programs = [];
  const limits = new Map([
    [0x1F02, 'WebGL 2.0'], [0x8872, 16], [0x8B4C, 16], [0x8B4D, 32], [0x0D33, 4096],
    [0x851C, 4096], [0x8869, 16], [0x8DFB, 256], [0x8DFC, 15], [0x8DFD, 224],
    [0x846D, [1, 64]], [0x846E, [1, 1]], [0x821F, 4], [0x8824, 4],
  ]);
  const methods = {
    canvas,
    VERSION: 0x1F02, MAX_TEXTURE_IMAGE_UNITS: 0x8872, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8B4C,
    MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8B4D, MAX_TEXTURE_SIZE: 0x0D33, MAX_CUBE_MAP_TEXTURE_SIZE: 0x851C,
    MAX_VERTEX_ATTRIBS: 0x8869, MAX_VERTEX_UNIFORM_VECTORS: 0x8DFB, MAX_VARYING_VECTORS: 0x8DFC,
    MAX_FRAGMENT_UNIFORM_VECTORS: 0x8DFD, ALIASED_POINT_SIZE_RANGE: 0x846D,
    ALIASED_LINE_WIDTH_RANGE: 0x846E, MAX_DRAW_BUFFERS: 0x8824,
    VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30,
    getParameter: key => limits.get(key) ?? 0,
    getContextAttributes: () => ({ alpha: true, antialias: false }),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getSupportedExtensions: () => [],
    getExtension: () => null,
    createShader: type => ({ type }),
    shaderSource: (shader, source) => { shader.source = source; },
    createProgram: () => new Map(),
    attachShader: (program, shader) => program.set(shader.type, shader.source),
    linkProgram: program => programs.push(program),
  };
  const context = new Proxy(methods, {
    get(target, key) {
      if (key in target) return target[key];
      if (/^[A-Z_0-9]+$/.test(key)) return key;
      return key.startsWith('create') ? () => ({}) : noop;
    },
  });
  return { renderer: new THREE.WebGLRenderer({ canvas, context }), programs };
}

const { renderer, programs } = sourceRecorder();
renderer.debug.checkShaderErrors = false;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(67, 1, 0.1, 125000);
scene.fog = new THREE.FogExp2();
scene.environment = new THREE.Texture();
scene.environment.mapping = THREE.CubeUVReflectionMapping;
scene.environment.image = { width: 768, height: 1024 };
scene.add(new THREE.DirectionalLight(), new THREE.HemisphereLight());

const registered = new Map();
const ctx = {
  THREE, renderer, scene, camera, uniforms: createUniforms(THREE), origin: { e: 0, n: 0 },
  player: { zone: 0 }, settings: { quality: 'high' },
  services: { materials: { register: (name, material) => registered.set(name, material) } },
};
ctx.services.sky = { patchMaterial: material => skyChunks.patchMaterial(material, ctx) };
const shadows = new CascadedShadows(ctx);
const cases = new Map();
function add(name, material, instanced = false, geometry) {
  ctx.services.sky.patchMaterial(material);
  if (isStreetSurface(material)) patchStreetPools(material, ctx.uniforms.uNight);
  shadows.addMaterial(material);
  cases.set(name, { material, instanced, geometry });
}

const ground = createGroundMaterials(ctx);
const coastGround = createGroundMaterials(ctx);
for (const [name, material] of Object.entries(ground)) add(name, material);
add('gnd.terrain.painted', createTerrainMaterial(ctx, { width: 512, height: 512 }));
for (const [name, material] of Object.entries(createBuildingMaterials(ctx))) add(name, material);
for (const [name, material] of Object.entries(makeMaterials(THREE, ['lioz', 'white']))) add('landmark.' + name, material);
add('landmark.pico.wall', createPicoWall(THREE));
add('landmark.pico.plants', createPicoPlants(THREE));
add('landmark.lajido', createLajidoMaterial(THREE, new THREE.Texture()));
add('landscape.canopy', createScatterMaterial(ctx), true);
add('landscape.grass-scrub', createScatterMaterial(ctx, false), true);
add('landscape.cliff', createCliffMaterial(ctx, CLIFF_ROCK.BASALT));
for (const [name, model] of Object.entries(createPropModels(ctx))) add('props.' + name, model.material, true, model.geometry);
const life = new LifeModels(ctx, { walkerCapacity: 1 });
for (const name of ['walkerNear', 'saloon', 'tram']) {
  const { mesh } = life.batch(name);
  add('life.' + name, mesh.material, true, mesh.geometry);
}
add('characters', createCharacterMaterial(THREE), true);

const decor = createDecorPlugin({ canvasFactory: (width, height) => ({
  width, height, getContext: () => new Proxy({}, { get: () => () => {} }),
}) });
await decor.init(ctx);
const heritage = createHeritagePlugin();
heritage.init(ctx);
const sign = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
patchTextMaterial(sign);
add('decor.text', sign, true);
const ocean = createOcean(ctx, skyChunks);
for (const [name, material] of registered) add(name, material, name.startsWith('decor.'));
for (const { material } of scene.children) if (material?.name.startsWith('ocean.')) add(material.name, material);
add('ocean.sand.swash', createSwashMaterial(coastGround['gnd.sand'], ctx.services.ocean.coastalUniforms));
add('ocean.platform.swash', createSwashMaterial(coastGround['gnd.platform'], ctx.services.ocean.coastalUniforms));

const skyScene = new THREE.Scene();
createSkyRuntime({ ...ctx, scene: skyScene, services: {} });
const displayNames = ['display', 'stars', 'legacy-stars', 'rain', 'rain-streaks', 'lamp-rain'];
const skyMeshes = skyScene.children.filter(object => object.material);
assert.equal(skyMeshes.length, displayNames.length);
skyMeshes.forEach(({ material }, i) => add('sky.' + displayNames[i], material));
add('sky.aerial', new THREE.ShaderMaterial({ vertexShader: SCREEN_VERTEX, fragmentShader: AERIAL_FRAGMENT }));
add('sky.shafts', new THREE.ShaderMaterial({ vertexShader: SCREEN_VERTEX, fragmentShader: SHAFTS_FRAGMENT }));
add('sky.frozen', new THREE.ShaderMaterial({ vertexShader: FROZEN_VERTEX, fragmentShader: FROZEN_FRAGMENT_SHADER }));

const gallery = new THREE.Scene();
const geometry = new THREE.PlaneGeometry(1, 1);
geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(1), 3));
const directory = mkdtempSync(join(tmpdir(), 'portugal-material-budget-'));
const quote = value => "'" + value.replaceAll("'", "''") + "'";
try {
  const records = new Map();
  for (const [name, fixture] of cases) {
    const { material } = fixture;
    const mesh = fixture.instanced ? new THREE.InstancedMesh(fixture.geometry ?? geometry, material, 1) :
      new THREE.Mesh(fixture.geometry ?? geometry, material);
    if (fixture.instanced) mesh.setColorAt(0, new THREE.Color(0xffffff));
    mesh.receiveShadow = true;
    gallery.add(mesh);
    renderer.compile(gallery, camera, scene);
    gallery.remove(mesh);
    const sources = [...renderer.properties.get(material).programs.values()].at(-1)?.program;
    assert.ok(programs.includes(sources), name + ' did not submit a shader');
    if (!records.has(sources)) records.set(sources, []);
    records.get(sources).push(name);
  }
  for (const [i, [sources, names]] of [...records].entries()) {
    writeFileSync(join(directory, i + '.vert.glsl'), sources.get(0x8B31));
    writeFileSync(join(directory, i + '.frag.glsl'), sources.get(0x8B30));
    writeFileSync(join(directory, i + '.name.txt'), names.join(', '));
  }
  const root = fileURLToPath(new URL('.', import.meta.url));
  const sources = ['AngleSmoke.cs', 'AngleDaylight.cs', 'AngleMaterialBudget.cs', '../../render/AngleOcclusion.cs']
    .map(name => quote(join(root, name))).join(', ');
  execFileSync('powershell.exe', ['-NoProfile', '-Command', "$ErrorActionPreference='Stop';" +
    `Add-Type -Path @(${sources}) -ReferencedAssemblies 'System.Drawing.dll';` +
    `[SkyAngleSmoke]::RunMaterialBudget(${quote(angle)},${quote(directory)})`], { stdio: 'inherit' });
} finally {
  for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
  rmdirSync(directory);
}
