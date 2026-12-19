import { lookPavingGLSL, patchStreetIrradiance, poolReach, STREET_POOL_HALF_RADIUS, STREET_POOL_RADIUS } from '../props/street-light-profile.js';

const PATCHED = new WeakSet();
const NIGHT_START = 0.52;
const NIGHT_FULL = 0.97;
const HALF_RADIUS_SQUARED = STREET_POOL_HALF_RADIUS ** 2;
const POOL_RADIUS_SQUARED = STREET_POOL_RADIUS ** 2;
const PAVING_TINT = [1, 0.49, 0.20];
const PAVING_GAIN = 1.10;
const PAVING_BIAS = 0.014;
const LUMINANCE = [0.2126, 0.7152, 0.0722];
const AREA_SOFT_KNEE = 0.11;
const AREA_SHOULDER = 0.03;
export const AREA_SURFACES = new Set(['gnd.asphalt', 'gnd.calcada', 'gnd.sett']);
const STREET_SURFACES = new Set([...AREA_SURFACES, 'gnd.dirt', 'gnd.grass', 'gnd.sand']);
export const PAVING_LIGHTS_CHANGED = 'pavinglightschanged';

function poolFalloff(distanceSquared) {
  return 2 ** (-distanceSquared / HALF_RADIUS_SQUARED) *
    (1 - smooth(HALF_RADIUS_SQUARED, POOL_RADIUS_SQUARED, distanceSquared));
}

export function nightFactor(value) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function smooth(lo, hi, value) {
  const t = Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

/** Reference irradiance of one street lamp at ground level. */
export function streetPoolAt(distanceSquared, night) {
  return smooth(NIGHT_START, NIGHT_FULL, nightFactor(night)) * poolFalloff(distanceSquared);
}

function pavingPeak(albedo) {
  return LUMINANCE.reduce((sum, weight, i) => sum + weight * PAVING_TINT[i] *
    (albedo[i] * PAVING_GAIN + PAVING_BIAS), 0);
}

export function streetPavingLuminance(albedo, ambientLuminance, distanceSquared, night) {
  return ambientLuminance + pavingPeak(albedo) * streetPoolAt(distanceSquared, night);
}

/** Scene-linear area reference. Weight is the interpolated, normalized aPavingPool value. */
export function pavingAreaLuminance(albedo, ambientLuminance, weight, night) {
  const peak = pavingPeak(albedo);
  const excess = Math.max(0, peak - AREA_SOFT_KNEE);
  const highlight = excess * AREA_SHOULDER / (excess + AREA_SHOULDER);
  const response = weight * (peak - excess + highlight * weight);
  return ambientLuminance + response * smooth(NIGHT_START, NIGHT_FULL, nightFactor(night));
}

export function isStreetSurface(material) {
  return Boolean(material.isMeshStandardMaterial &&
    (material.userData?.streetSurface === true || STREET_SURFACES.has(material.name)));
}

export function usesStreetIrradiance(material) {
  return Boolean(material?.isMeshStandardMaterial && material.userData?.streetSurface !== true &&
    AREA_SURFACES.has(material.name));
}

export function patchStreetPools(material, night) {
  if (PATCHED.has(material)) return;
  PATCHED.add(material);
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey;
  const flagged = material.userData?.streetSurface === true;
  const irradiance = usesStreetIrradiance(material);
  material.defaultAttributeValues = { ...material.defaultAttributeValues,
    aStreetPools: [-32768, -32768, -32768, -32768], aPavingPool: [0] };
  if (irradiance) Object.assign(material.defaultAttributeValues, { aStreetProfiles: [0, 0], aStreetIrradiance: [0, 0, 0] });
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uStreetPoolNight = night;
    shader.vertexShader = `attribute vec4 aStreetPools;
      attribute float aPavingPool;
      varying vec4 vStreetPools;
      varying vec2 vStreetPosition;
      varying float vPavingPool;
      ${shader.vertexShader}`.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vStreetPools = aStreetPools * 0.1;
      vStreetPosition = vec2(position.x, -position.z);
      vPavingPool = aPavingPool;
    `);
    // Landmark emissive hooks can replace the radiance. Add the street term after them.
    const anchor = flagged && shader.fragmentShader.includes('#include <lights_fragment_begin>')
      ? '#include <lights_fragment_begin>' : '#include <emissivemap_fragment>';
    shader.fragmentShader = `uniform float uStreetPoolNight;
      varying vec4 vStreetPools;
      varying vec2 vStreetPosition;
      varying float vPavingPool;
      ${shader.fragmentShader}`;
    if (irradiance) {
      patchStreetIrradiance(shader, anchor);
      return;
    }
    shader.fragmentShader = shader.fragmentShader.replace(anchor, `
      ${anchor}
      if (uStreetPoolNight > ${NIGHT_START}) {
        float pool = vPavingPool;
        vec3 pavingLight = vec3(${PAVING_TINT.map(channel => channel.toFixed(2)).join(', ')}) *
          (diffuseColor.rgb * ${PAVING_GAIN} + ${PAVING_BIAS});
        if (vStreetPools.x > -3000.0) {
          vec2 a = vStreetPosition - vStreetPools.xy;
          vec2 b = vStreetPosition - vStreetPools.zw;
          float distance2 = min(dot(a, a), dot(b, b));
          pool = exp2(-distance2 / ${HALF_RADIUS_SQUARED.toFixed(1)}) *
            (1.0 - smoothstep(${HALF_RADIUS_SQUARED.toFixed(1)}, ${POOL_RADIUS_SQUARED.toFixed(1)}, distance2));
        } else {
          // Tighten only the excess above the knee to preserve albedo order
          // even at the edges of a pool.
          float peak = dot(pavingLight, vec3(${LUMINANCE.join(', ')}));
          float excess = max(0.0, peak - ${AREA_SOFT_KNEE});
          float highlight = excess * ${AREA_SHOULDER} / (excess + ${AREA_SHOULDER});
          pavingLight *= 1.0 - (excess - highlight * pool) / max(0.001, peak);
        }
        float power = pool * smoothstep(${NIGHT_START}, ${NIGHT_FULL}, uStreetPoolNight);${lookPavingGLSL('power')}
        totalEmissiveRadiance += pavingLight * power;
      }
    `);
  };
  const suffix = flagged ? 'street-pools-v2-after-emissive' : 'street-pools-v2';
  material.customProgramCacheKey = function () { return `${cacheKey.call(this)}:${suffix}${irradiance ? ':w317' : ''}`; };
  material.needsUpdate = true;
}

const POLE_RANGE = { low: 125, medium: 225, high: 340, ultra: 520 };
const WALL_RANGE = { low: 110, medium: 170, high: 230, ultra: 490 };
const FIXTURE_KEYS = new Set(['prop.lamp-wall', 'prop.lamp-modern', 'prop.lamp-ornate']);
const CELL_SIZE = 16;
const CELL_STRIDE = 64;

/** Evaluates diffuse pool weights for existing plaza/pedestrian vertices. */
export function createPavingLightSampler(instances) {
  const cells = new Map();
  for (const { model, matrices } of instances) {
    const reach = poolReach(model.replace(/@far$/, ''));
    if (!Number.isFinite(reach)) continue;
    for (let i = 0; i + 15 < matrices.length; i += 16) {
      // The local -Z axis points from the mounting position into the street.
      const x = matrices[i + 12] - matrices[i + 8] * reach;
      const y = -matrices[i + 14] + matrices[i + 10] * reach;
      const z = matrices[i + 13];
      if (!Number.isFinite(x + y + z)) continue;
      const lamp = { x, y, z };
      for (let j = Math.floor((y - STREET_POOL_RADIUS) / CELL_SIZE);
        j <= Math.floor((y + STREET_POOL_RADIUS) / CELL_SIZE); j++) {
        for (let k = Math.floor((x - STREET_POOL_RADIUS) / CELL_SIZE);
          k <= Math.floor((x + STREET_POOL_RADIUS) / CELL_SIZE); k++) {
          const index = k + j * CELL_STRIDE;
          if (!cells.has(index)) cells.set(index, []);
          cells.get(index).push(lamp);
        }
      }
    }
  }
  return positions => {
    let values;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i], y = -positions[i + 2], z = positions[i + 1];
      const nearby = cells.get(Math.floor(x / CELL_SIZE) + Math.floor(y / CELL_SIZE) * CELL_STRIDE);
      if (!nearby) continue;
      let distance = POOL_RADIUS_SQUARED;
      for (const lamp of nearby) {
        if (Math.abs(lamp.z - z) <= 4) distance = Math.min(distance, (lamp.x - x) ** 2 + (lamp.y - y) ** 2);
      }
      if (distance < POOL_RADIUS_SQUARED) {
        const weight = Math.round(255 * poolFalloff(distance));
        if (!weight) continue;
        values ??= new Uint8Array(positions.length / 3);
        values[i / 3] = weight;
      }
    }
    return values;
  };
}

export function isStreetFixture(object) {
  return Boolean(object.isInstancedMesh && FIXTURE_KEYS.has(object.userData?.meshKey) && object.boundingBox);
}

export function cullStreetFixtures(tiles, camera, quality, eye, localEye) {
  camera.getWorldPosition(eye);
  const poleRange = POLE_RANGE[quality] ?? POLE_RANGE.high;
  const wallRange = WALL_RANGE[quality] ?? WALL_RANGE.high;
  for (const { group, fixtures } of tiles.values()) {
    group.worldToLocal(localEye.copy(eye));
    for (const fixture of fixtures) {
      const range = fixture.userData.meshKey === 'prop.lamp-wall' ? wallRange : poleRange;
      fixture.visible = fixture.boundingBox.distanceToPoint(localEye) <= range;
    }
  }
}
