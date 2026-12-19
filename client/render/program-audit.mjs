import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { selectTiles, spawnRefinement } from '../engine/lod.js';
import * as groundBuild from '../ground/build.js';
import * as landscapeBuild from '../landscape/build.js';
import * as oceanBuild from '../ocean/build.js';
import { buildTilePayload } from '../workers/tile-worker.js';
import { createPropModels } from '../props/models.js';
import { patchMaterial, aerialPerspectiveGLSL, fogGLSL, cloudShadowGLSL } from '../sky/chunks.js';
import { surfaceVertex, surfaceFragment, sprayVertex, sprayFragment } from '../ocean/shaders.js';
import { marineFloorVertex, marineFloorFragment } from '../ocean/marine-floor.js';
import { LAKE_MESH_KEY } from '../ocean/lake-mesh.js';
import { QUALITY } from '../ocean/grid.js';
import { createWaterMaterial } from '../ground/water-material.js';
import { buildCliffPatch, hasCliffMaterial } from '../landscape/cliffs.js';
import { CascadedShadows } from './shadows.js';

class Values {
  constructor(...values) { this.values = values; }
  set(...values) { this.values = values; return this; }
  setHex() { return this; }
  multiplyScalar() { return this; }
}
class Texture {
  constructor(image, width, height) { Object.assign(this, { image, width, height }); }
  dispose() {}
}
class Material {
  constructor(options) { Object.assign(this, options); }
  onBeforeCompile() {}
  customProgramCacheKey() { return this.onBeforeCompile.toString(); }
  clone() { return new this.constructor().copy(this); }
  copy(source) {
    for (const key of ['name', 'color', 'map', 'roughness', 'vertexColors', 'side', 'transparent']) this[key] = source[key];
    return this;
  }
  addEventListener() {}
  removeEventListener() {}
  dispose() {}
}
class MeshStandardMaterial extends Material { type = 'MeshStandardMaterial'; isMeshStandardMaterial = true; color = new Values(); }
class MeshLambertMaterial extends Material { type = 'MeshLambertMaterial'; isMeshLambertMaterial = true; }
class ShaderMaterial extends Material { type = 'ShaderMaterial'; isShaderMaterial = true; }
class Geometry {
  setAttribute() {}
  computeBoundingBox() {}
  computeBoundingSphere() {}
}
export const auditThree = {
  Material, MeshStandardMaterial, MeshLambertMaterial, ShaderMaterial, Texture, DataTexture: Texture, DataArrayTexture: Texture,
  BufferGeometry: Geometry, Float32BufferAttribute: Values,
  Color: Values, Vector2: Values, Vector3: Values, Vector4: Values, Matrix4: Values, DirectionalLight: Values,
  ShaderChunk: { lights_fragment_begin: 'getDirectionalLightInfo( directionalLight, directLight );' },
  FrontSide: 0, DoubleSide: 2,
};

export function standardShader() {
  return {
    uniforms: {},
    vertexShader: `#include <common>
in vec3 position, normal;
in vec2 uv;
out vec3 vViewPosition;
out vec2 vMapUv;
uniform mat4 modelMatrix;
uniform mat3 mapTransform;
void main() {
  vMapUv = uv;
  vec3 transformed = vec3(position.x * 240.0 + 300.0, 4.0 + position.y * 10.0, -position.y * 210.0 - 312.0);
  #include <beginnormal_vertex>
  #include <uv_vertex>
  #include <begin_vertex>
  #include <worldpos_vertex>
  vViewPosition = -transformed;
  gl_Position = vec4(position, 1.0);
}`,
    fragmentShader: `#include <common>
#include <packing>
#include <lights_pars_begin>
in vec3 vViewPosition;
in vec2 vMapUv;
uniform sampler2D map;
uniform vec3 cameraPosition;
uniform mat4 viewMatrix;
vec3 inverseTransformDirection(vec3 v, mat4 m) { return normalize((vec4(v, 0.0) * m).xyz); }
struct Diffuse { vec3 directDiffuse; vec3 directSpecular; };
out vec4 colour;
void main() {
  vec4 diffuseColor = vec4(1.0);
  #include <map_fragment>
  #include <color_fragment>
  float roughnessFactor = 0.98;
  #include <roughnessmap_fragment>
  float metalnessFactor = 0.0;
  float faceDirection = 1.0;
  vec3 normal = normalize(vec3(0.1, 0.98, 0.08));
  #include <normal_fragment_maps>
  #include <emissivemap_fragment>
  Diffuse reflectedLight = Diffuse(vec3(1.0), vec3(0.5));
  #include <lights_fragment_begin>
  #include <lights_fragment_end>
  vec3 outgoingLight = diffuseColor.rgb * reflectedLight.directDiffuse;
  #include <opaque_fragment>
  #include <fog_fragment>
  colour = vec4(outgoingLight * normal.y, roughnessFactor);
}`,
  };
}

export function describeProgram(material, flags = {}) {
  const shader = material.isShaderMaterial ? {
    uniforms: { ...material.uniforms }, vertexShader: material.vertexShader ?? '', fragmentShader: material.fragmentShader ?? '',
  } : standardShader();
  material.onBeforeCompile(shader);
  const defines = { ...material.defines, ...flags,
    USE_MAP: Boolean(material.map), USE_COLOR: Boolean(material.vertexColors), SIDE: material.side ?? 0,
  };
  const signature = JSON.stringify([material.type, material.customProgramCacheKey(), Object.entries(defines).sort(),
    shader.vertexShader, shader.fragmentShader]);
  return { signature: createHash('sha256').update(signature).digest('hex'),
    key: material.customProgramCacheKey(), chars: shader.vertexShader.length + shader.fragmentShader.length, shader };
}

const root = new URL('../../', import.meta.url);
const compared = new Set([
  'client/ground/materials.js', 'client/ocean/swash.js', 'client/landscape/materials.js',
  'client/landscape/cliff-lithology.js',
]);

export async function materialAPIs(baseline) {
  const query = '?programAuditBaseline=' + encodeURIComponent(baseline ?? '');
  const paths = [...compared];
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'three') return { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true };
      if (context.parentURL?.endsWith(query) && specifier.startsWith('.')) {
        const url = new URL(specifier, context.parentURL);
        if (url.href.startsWith(root.href) && compared.has(url.href.slice(root.href.length))) {
          return { url: url.href + query, shortCircuit: true };
        }
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.startsWith(root.href) || !url.endsWith(query)) return next(url, context);
      const path = url.slice(root.href.length, -query.length);
      const source = execFileSync('git', ['show', `${baseline}:${path}`],
        { cwd: root, encoding: 'utf8' });
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    const [ground, ocean, landscape, volcanic] = await Promise.all(paths.map(path =>
      import(new URL(path + (baseline ? query : ''), root).href)));
    const buildings = await import('../buildings/materials.js');
    return { ground, ocean, landscape, volcanic, buildings };
  } finally { hooks.deregister(); }
}

export function programAudit(apis) {
  const { ground, ocean, landscape, volcanic, buildings } = apis;
  const ctx = { THREE: auditThree, services: {}, player: { zone: 0 }, settings: { quality: 'high' },
    uniforms: { uWetness: { value: 0 } } };
  const csm = new CascadedShadows(ctx);
  ctx.services.sky = { patchMaterial: material => patchMaterial(material, ctx) };
  const standard = material => {
    ctx.services.sky.patchMaterial(material);
    csm.addMaterial(material);
    return material;
  };
  const materials = { ...ground.createGroundMaterials(ctx), ...buildings.createBuildingMaterials(ctx) };
  materials[LAKE_MESH_KEY] = createWaterMaterial(ctx, { strictDepth: true });
  for (const [key, material] of Object.entries(materials)) if (key !== 'gnd.terrain') standard(material);
  const land = landscape.createLandscapeMaterial(ctx, { value: 2 });
  const seen = new Map();
  const models = createPropModels(ctx);
  for (const material of new Set(Object.values(models).map(model => model.material))) standard(material);
  const scatter = landscape.createScatterMaterial(ctx);
  ctx.services.sky.patchMaterial(scatter);
  function record(name, material, flags) {
    if (!seen.has(name)) seen.set(name, new Map());
    const variant = describeProgram(material, flags);
    seen.get(name).set(variant.signature, { key: variant.key, chars: variant.chars });
  }
  const oceanDefines = { O_WAVE_COUNT: QUALITY.high.waves, O_DETAIL: QUALITY.high.detail,
    O_PLANAR: Number(QUALITY.high.reflection > 0), O_SKY_CHUNKS: 1 };
  for (const [name, vertexShader, fragmentShader, defines] of [
    ['ocean.surface', surfaceVertex, surfaceFragment.replace('/* OCEAN_SKY_CHUNKS */',
      [aerialPerspectiveGLSL, fogGLSL, cloudShadowGLSL].join('\n')), oceanDefines],
    ['ocean.spray', sprayVertex, sprayFragment], ['ocean.seabed', marineFloorVertex, marineFloorFragment],
  ]) record(name, new ShaderMaterial({ name, vertexShader, fragmentShader, defines }));
  return {
    tile(payload, phase, data, cover, cliffRocks = []) {
      const coast = payload.plugins.ocean;
      const swash = Boolean(coast?.beach && payload.level === 0);
      const seabed = Boolean(coast?.marine || coast?.kind === oceanBuild.SEA || coast?.shore);
      for (const { key, colors } of payload.meshes) {
        if (key === 'gnd.terrain') {
          let material = standard(ground.createTerrainMaterial(ctx, payload.bitmap));
          if (material.terrainEffects) {
            material.coastalEffects.oSwashEnabled.value = Number(swash);
            material.coastalEffects.oSeabedEnabled.value = Number(seabed);
          } else if (swash || seabed) {
            material = ocean.createSwashMaterial(material, {}, { swash, seabed });
          }
          const release = land.apply(material, data);
          if (volcanic.hasVolcanicTerrainFinish(payload)) volcanic.applyVolcanicTerrainFinish(material, payload, cover);
          record(key, material);
          release();
          csm.removeMaterial(material);
        } else if ((key === 'gnd.platform' || key === 'gnd.sand') && swash && !coast.pumice) {
          record(key, ocean.createSwashMaterial(materials[key], {}, { swash: true }));
        } else if (materials[key]) {
          record(key, materials[key]);
        } else if (key.startsWith('fallback.') && key !== 'fallback.sea') {
          record(key, standard(new MeshLambertMaterial({ vertexColors: Boolean(colors) })));
        }
      }
      for (const rock of cliffRocks) {
        const material = volcanic.createCliffMaterial(ctx, rock);
        record(material.name, material);
      }
      if (phase === 'base') return;
      for (const { model, colors } of payload.instances ?? []) {
        const material = models[model]?.material;
        if (material) record(material.name || 'prop.mesh', material,
          { USE_INSTANCING: true, USE_INSTANCING_COLOR: Boolean(colors) });
      }
      if (data?.groups.length) record('landscape.scatter', scatter, { USE_INSTANCING: true });
    },
    summary() {
      return Object.fromEntries([...seen].map(([key, variants]) => [key, {
        count: variants.size, largest: Math.max(...[...variants.values()].map(({ chars }) => chars)),
        variants: [...variants.values()],
      }]).sort(([a], [b]) => a.localeCompare(b)));
    },
  };
}

async function cameraAudit(camera, baseline) {
  const zone = zoneForLonLat(camera.lon, camera.lat), [e, n] = project(zone, camera.lon, camera.lat);
  const audits = [programAudit(await materialAPIs(baseline)), programAudit(await materialAPIs())];
  const { buildBuildings } = await import('../buildings/build.js');
  const { buildProps } = await import('../props/build.js');
  const { volcanicCoverMask } = await import('../landscape/volcanic-cover.js');
  // Use real worker geometry and material selectors. Bitmap pixel content does
  // not affect the program key, so stand in for the worker canvas allocation.
  globalThis.OffscreenCanvas = class {};
  const ground = { ...groundBuild, paintGroundTexture: () => ({ width: 64, height: 64 }) };
  const modules = { ground, buildings: { buildBuildings }, props: { buildProps },
    plugins: { ocean: oceanBuild.build, landscape: landscapeBuild.build } };
  const roots = selectTiles(zone, e, n, 'high');
  const spawn = spawnRefinement(roots);
  let tiles = 0;
  async function visit(node) {
    if (node.distance > 4200 && node.level < 2) return;
    let bytes;
    const { level, x, y } = node;
    try { bytes = readFileSync(new URL(`data/tiles-v8/${zone}/${level}/${x}/${y}.bin.gz`, root)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (bytes) {
      const tile = decodeTile(gunzipSync(bytes));
      await Promise.all([oceanBuild.prepare(tile), landscapeBuild.prepare(tile)]);
      const payload = await buildTilePayload({ ...node, quality: 'high', time: camera.time }, tile, modules);
      const data = payload.plugins.landscape;
      const terrain = payload.meshes.find(mesh => mesh.key === 'gnd.terrain');
      const cliff = terrain && hasCliffMaterial(payload) && buildCliffPatch({
        ...terrain, positions: oceanBuild.lowerSeaFloor(terrain.positions, payload.plugins.ocean ?? {}, payload.size),
      }, payload, 'high');
      const rocks = [...new Set((cliff?.faces ?? []).map(face => face.rock))];
      const mask = data?.volcanicCover ?? (level === 0 ? volcanicCoverMask(payload.landcover) : undefined);
      const cover = mask && { side: mask.side, texture: {} };
      for (const audit of audits) {
        if (level <= 1 && (spawn.bases.has(node.key) || spawn.scaffold.has(node.key))) {
          audit.tile(payload, 'base', undefined, level === 0 ? cover : undefined, rocks);
        }
        audit.tile(payload, 'full', data, cover, rocks);
      }
      tiles++;
    }
    for (const child of node.children) await visit(child);
  }
  for (const node of roots) await visit(node);
  return { camera: camera.name, tiles, before: audits[0].summary(), after: audits[1].summary() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [baseline = 'f8e6103', ...names] = process.argv.slice(2);
  const cameras = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave22-W147.json', root), 'utf8'));
  const controls = names.length ? names : ['cabo-girao', 'madeira-calheta-poios-near', 'baixa-noon', 'ribeira-quay'];
  for (const camera of cameras.filter(camera => controls.includes(camera.name))) {
    console.log(JSON.stringify(await cameraAudit(camera, baseline)));
  }
}
