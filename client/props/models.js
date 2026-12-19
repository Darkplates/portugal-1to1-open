import { beachMaterial,COASTAL_MODELS } from './coastal-furniture.js';
import { fountainLandmarkIds, pointPropModel } from '../heritage/point-claims.js';
import { jacarandaCrownPatch } from './jacaranda-bloom.js';
import { CAR_MODELS, LAMP_MODELS } from './catalog.js';
import { markCrownFoliage, padCrownFoliageBounds, UPPER_TIER_LEAF_MODELS, WOODLAND_CARDS } from './crown-foliage.js';
import { createCrownLeafTexture } from './crown-leaf-atlas.js';
import { createCrownMaterial } from './crown-material.js';
import { crownClumpUniform, leafyCrownsEnabled, withCrownClumps } from './crown-clumps.js';
import { FIELD_HULL_HEIGHT } from './field-canopies.js';
import { FIELD_MODELS } from './field-layout.js';
import { registerIslandFieldModels } from './field-models.js';
import { FURNITURE, STREET_FURNITURE_DETAIL } from './furniture.js';
import { HERITAGE_MODELS, storkMaterial } from './heritage-models.js';
import { HORTA_MODELS, hortaMesh } from './hortas.js';
import { Mesh } from './mesh.js';
import { MONTADO_FAR, MONTADO_MODELS } from './montado.js';
import { bindCrownShadows, crownSeasonPatch } from './seasonal-crown.js';
import { TREE_LEAF_OUT } from './tree-season.js';
import { MONTADO_TREES, TREES, montadoCanopy } from './trees.js';
import { createVehicleGeometry } from './vehicle-geometry.js';
import { createVehicleMaterial } from './vehicle-material.js';

const PROP_MATERIAL = { vertexColors: true, roughness: 0.86 };
const STREET_TREE_DETAIL = {
  jacaranda: TREES.jacaranda,
  plane: TREES.plane,
  palm: TREES.palm,
  oak: (mesh, far, detail) => TREES.oak(mesh, far, false, detail),
};

// Upper tiers add leaf cards to more street species; the lobes themselves are unchanged.
function streetTreeDetail(name) {
  if (STREET_TREE_DETAIL[name]) return STREET_TREE_DETAIL[name];
  if (UPPER_TIER_LEAF_MODELS.includes(name) && leafyCrownsEnabled()) return (mesh, far) => TREES[name](mesh, far);
  return undefined;
}

export function createWoodlandCrownMaterial(THREE, time, atlas) {
  const material = createCrownMaterial(THREE, undefined, time, atlas);
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = shader => {
    compile(shader);
    shader.fragmentShader = shader.fragmentShader.replace('if (type < -1.5) {', /* glsl */ `
      if (type < -2.5) {
        bool peeling = type < -3.5;
        vec3 frequency = peeling ? vec3(9.0, 0.84, 9.0) : vec3(13.0, 4.1, 13.0);
        float patches = propTreeNoise(p * frequency);
        float grain = propTreeNoise(p * frequency * 2.37 + 13.7);
        float resolved = 1.0 - smoothstep(0.018, 0.065, width);
        vec3 bark;
        if (peeling) {
          float shed = smoothstep(0.49, 0.64, patches + 0.13 * (grain - 0.5));
          bark = mix(base * (0.86 + 0.35 * patches), vec3(0.32, 0.23, 0.161), shed);
          bark *= mix(0.63 + 0.29 * patches, 1.0, smoothstep(0.08, 1.02, p.y));
        } else {
          float fissure = smoothstep(0.22, 0.45, patches + 0.14 * grain * resolved);
          bark = mix(base * 0.34, base * vec3(1.48, 1.05, 0.86), fissure);
        }
        return mix(base, bark, detail) * baseShade;
      }
      if (type < -1.5) {
    `);
  };
  material.customProgramCacheKey = () => 'prop.woodland-crown';
  return material;
}

function createMaterials(THREE, night) {
  const props = new THREE.MeshStandardMaterial(PROP_MATERIAL);
  const lamp = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  lamp.onBeforeCompile = shader => {
    shader.uniforms.uStreetLampNight = night;
    shader.vertexShader = 'attribute float aLampGlass; varying float vLampGlass;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLampGlass = aLampGlass;');
    shader.fragmentShader = 'uniform float uStreetLampNight; varying float vLampGlass;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.58, 0.25) * vLampGlass
          * smoothstep(0.52, 0.97, uStreetLampNight) * 3.6;
      `);
  };
  return { props, lamp };
}

export function createPropModels(ctx) {
  const { THREE, uniforms, settings } = ctx;
  const { props, lamp } = createMaterials(THREE, uniforms?.uNight ?? { value: 0 });
  const atlas = createCrownLeafTexture(THREE);
  const crowns = createWoodlandCrownMaterial(THREE, uniforms?.uTime, atlas);
  const seasonPatch = crownSeasonPatch(ctx);
  const deciduous = createCrownMaterial(THREE, seasonPatch, uniforms?.uTime, atlas);
  const jacarandaPatch = jacarandaCrownPatch(seasonPatch, settings, uniforms?.uSeason);
  const jacaranda = createCrownMaterial(THREE, jacarandaPatch, uniforms?.uTime, atlas);
  jacaranda.customProgramCacheKey = () => 'prop.jacaranda-crown';
  const woodlandAtlas = createCrownLeafTexture(THREE, true);
  // The atlas is a per-material uniform. Both evergreen materials share the
  // colour program and retain their own uniform in the depth and distance passes.
  const woodland = createWoodlandCrownMaterial(THREE, uniforms?.uTime, woodlandAtlas);
  crowns.addEventListener?.('dispose', () => atlas?.dispose());
  woodland.addEventListener?.('dispose', () => woodlandAtlas?.dispose());
  const clumps = crownClumpUniform(settings);
  for (const material of [crowns, deciduous, jacaranda, woodland]) withCrownClumps(material, clumps);
  bindCrownShadows(ctx, crowns, undefined, atlas);
  bindCrownShadows(ctx, deciduous, seasonPatch, atlas);
  bindCrownShadows(ctx, jacaranda, jacarandaPatch, atlas);
  bindCrownShadows(ctx, woodland, undefined, woodlandAtlas);
  const models = {};
  function register(name, build, material, tint, leafOut, detailBuild) {
    function geometryFor(far, detail = 0) {
      const mesh = new Mesh();
      if (detail) detailBuild(mesh, false, detail);
      else build(mesh, far);
      const leafy = tint === 'aCrownLight' && markCrownFoliage(name, far, mesh, detail);
      const geometry = mesh.toGeometry(THREE, tint, leafOut, name === 'jacaranda');
      if (leafy) padCrownFoliageBounds(geometry, name);
      if (name === FIELD_MODELS.STRIP && geometry.boundingBox && geometry.boundingSphere) {
        geometry.boundingBox.max.y = FIELD_HULL_HEIGHT;
        geometry.boundingBox.getBoundingSphere(geometry.boundingSphere);
      }
      return geometry;
    }
    const base = geometryFor(false);
    models[name] = { geometry: base, material };
    models[name + '@far'] = { geometry: geometryFor(true), material };
    if (!detailBuild || !settings) {
      return;
    }
    const geometries = [base];
    const selected = () => settings.quality === 'ultra' ? 2 : settings.quality === 'high' ? 1 : 0;
    // A tile captures its near geometry when mounted. Quality changes
    // replace tiles through the world streamer and keep the same keys.
    models[name] = { material, get geometry() {
      const tier = selected();
      return geometries[tier] ??= geometryFor(false, tier);
    } };
    material.addEventListener?.('dispose', () => {
      const active = selected();
      geometries.forEach((geometry, index) => {
        if (index !== active) geometry.dispose();
      });
    });
  }

  for (const [name, build] of Object.entries(TREES)) {
    const leafOut = TREE_LEAF_OUT[name];
    const detail = streetTreeDetail(name);
    if (name === 'jacaranda') register(name, build, jacaranda, 'aCrownLight', leafOut, detail);
    else if (name === 'palm') register(name, build, props, undefined, undefined, detail);
    else if (WOODLAND_CARDS[name]?.atlas !== undefined) register(name, build, woodland, 'aCrownLight', leafOut, detail);
    else register(name, build, leafOut ? deciduous : crowns, 'aCrownLight', leafOut, detail);
  }
  const proxy = new Mesh();
  montadoCanopy(proxy);
  models[MONTADO_FAR + '@far'] = { geometry: proxy.toGeometry(THREE, 'aCrownLight'), material: crowns };
  const midDistance = new Mesh();
  montadoCanopy(midDistance, true);
  const mid = { geometry: midDistance.toGeometry(THREE, 'aCrownLight'), material: crowns };
  for (const [index, name] of MONTADO_MODELS.entries()) {
    const mesh = new Mesh();
    MONTADO_TREES[index](mesh);
    const leafy = markCrownFoliage(name, false, mesh);
    const geometry = mesh.toGeometry(THREE, 'aCrownLight');
    if (leafy) padCrownFoliageBounds(geometry, name);
    models[name] = { geometry, material: crowns };
    models[name + '@far'] = mid;
  }
  const beach = settings || uniforms?.uSeason
    ? beachMaterial(new THREE.MeshStandardMaterial(PROP_MATERIAL), settings, uniforms?.uSeason) : props;
  for (const [name, build] of Object.entries(FURNITURE)) {
    const detail = STREET_FURNITURE_DETAIL[name];
    if (LAMP_MODELS.includes(name)) register(name, build, lamp, 'aLampGlass', undefined, detail);
    else register(name, build, COASTAL_MODELS[name] && name.startsWith('beach-') ? beach : props,
      undefined, undefined, detail);
  }
  const bird = storkMaterial(new THREE.MeshStandardMaterial(PROP_MATERIAL), settings, uniforms?.uSeason);
  for (const [name, build] of Object.entries(HERITAGE_MODELS)) {
    register(name, build, name === 'stork' ? bird : props);
  }
  for (const owner of fountainLandmarkIds) {
    for (const name of ['fountain', 'fountain-wall', 'fountain-wall-limestone']) {
      models[pointPropModel(owner, name)] = models[name];
      models[pointPropModel(owner, name + '@far')] = models[name + '@far'];
    }
  }
  for (const [region, [open, framed]] of Object.entries(HORTA_MODELS)) {
    register(open, (mesh, far) => hortaMesh(mesh, far, region, false), props);
    register(framed, (mesh, far) => hortaMesh(mesh, far, region, true), props);
  }
  const vehicles = createVehicleMaterial(THREE, uniforms);
  for (const name of CAR_MODELS) {
    models[name] = { geometry: createVehicleGeometry(THREE, name), material: vehicles };
    models[name + '@far'] = { geometry: createVehicleGeometry(THREE, name, 2), material: vehicles };
  }
  registerIslandFieldModels(THREE, settings, register, props);
  return models;
}
