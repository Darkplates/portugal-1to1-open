// Legacy wet glints and the compact road-pair lookup use these bounds.
export const STREET_POOL_HALF_RADIUS = 5;
export const STREET_POOL_RADIUS = 12;

const headReach = { 'lamp-mast':1.68, 'lamp-wall': 0.48, 'lamp-ornate': 0, 'lamp-modern': 0.8 };

// The modern head aims its beam inward from the verge. The shaft and head
// remain at the mapped position. Historic lanterns cast a symmetric pool.
export function poolReach(model) {
  if(model==='lamp-mast')return 6.4;
  return lampHeadReach(model) + (model === 'lamp-modern' ? 3.2 : 0);
}

export function lampHeadReach(model) {
  return headReach[model==='lamp-porto'||model==='lamp-colonnade'?'lamp-ornate':model];
}

const profiles = new Map([
  ['lamp-mast', { id: 4, height: 12.12, power: 1.24, tint: [1, 0.72, 0.48] }],
  ['lamp-wall',   { id: 1, height: 3.13, power: 0.82, tint: [1, 0.58, 0.28] }],
  ['lamp-ornate', { id: 2, height: 3.50, power: 1.00, tint: [1, 0.60, 0.30] }],
  // 4000 K Planckian white, converted to linear sRGB and normalized by red.
  ['lamp-modern', { id: 3, height: 5.68, power: 1.10, tint: [1, 0.654, 0.377] }],
]);
for (const profile of profiles.values()) {
  Object.freeze(profile.tint);
  Object.freeze(profile);
}

// A look can raise the exposure and the gain of emitted light at night (nightExposure and nightLights in
// client/render/looks.js), which suits lit windows, shopfronts and lanterns. Paving under a lamp is a lit surface,
// not a source: with both raised, pale calçada under street lamps reaches white and a lit square reads as snow.
// The lamp light on paving therefore gives back this share of itself at full night-lights weight (uLookNightLights,
// declared by client/render/gloss.js with LOOK_GLOSS). Exact no-op for a look without night lights.
export const LOOK_PAVING_HOLD = 0.68;
export const lookPavingGLSL = power => `
    #ifdef LOOK_GLOSS
      ${power} *= 1.0 - ${LOOK_PAVING_HOLD.toFixed(2)} * min(uLookNightLights, 1.0);
    #endif`;

const DIRECT_REACH = 4.2;
const DIRECT_FADE = 2.2;
const BOUNCE_REACH = 36;
const BOUNCE_GAIN = 0.047;
const MAX_GRADE_DIFFERENCE = 4;
const CELL_SIZE = 16;
export const STREET_IRRADIANCE_RANGE = 2;
const SURFACE_GAIN = 0.32;
const SATURATION = 0.5;

/** Fixture photometry. ID zero is reserved for an absent lamp. */
export function streetLampProfile(model) {
  return profiles.get(model==='lamp-porto'||model==='lamp-colonnade'?'lamp-ornate':model);
}

/** Irradiance on a horizontal receiver, relative to the fixture's nadir. */
export function streetLampDirect(distanceSquared, height, power) {
  const radius = distanceSquared / (height * height);
  if (!(radius >= 0 && radius < DIRECT_REACH ** 2)) return 0;
  const fade = Math.max(0, (radius - DIRECT_FADE ** 2) / (DIRECT_REACH ** 2 - DIRECT_FADE ** 2));
  const cosine = 1 / Math.sqrt(1 + radius);
  return power * cosine ** 3 * (1 - fade) ** 2 * (1 + 2 * fade);
}

function encodeIrradiance(value) {
  return Math.min(255, Math.round(value * (255 / STREET_IRRADIANCE_RANGE)));
}

/**
 * Index fixture batches once per tile. The sampler returns normalized RGB
 * bytes with STREET_IRRADIANCE_RANGE as the decoded maximum. Road ribbons can ask for
 * bounce alone because their direct light is evaluated at the fragment.
 */
export function createStreetLightGrid(instances) {
  const cells = new Map();
  for (const { model, matrices } of instances) {
    const name = model.endsWith('@far') ? model.slice(0, -4) : model;
    const profile = streetLampProfile(name);
    if (!profile) continue;
    const reach = poolReach(name);
    for (let i = 0; i + 15 < matrices.length; i += 16) {
      const x = matrices[i + 12] - matrices[i + 8] * reach;
      const y = -matrices[i + 14] + matrices[i + 10] * reach;
      const z = matrices[i + 13];
      const scale = matrices[i + 5];
      // Fixtures belong to a 512 m L0 tile. Allow the beam to overhang it.
      if (!(Math.abs(x) < 1024 && Math.abs(y) < 1024 && Number.isFinite(z) && scale > 0 && scale <= 4)) continue;
      const height = profile.height * scale;
      const radius = Math.max(BOUNCE_REACH, DIRECT_REACH * height);
      const lamp = { x, y, z, height, power: profile.power, tint: profile.tint };
      for (let j = Math.floor((y - radius) / CELL_SIZE); j <= Math.floor((y + radius) / CELL_SIZE); j++) {
        for (let k = Math.floor((x - radius) / CELL_SIZE); k <= Math.floor((x + radius) / CELL_SIZE); k++) {
          const key = k + j * 128;
          let cell = cells.get(key);
          if (!cell) cells.set(key, cell = []);
          cell.push(lamp);
        }
      }
    }
  }
  if (!cells.size) return () => undefined;
  return (positions, bounceOnly = false) => {
    let weights;
    for (let i = 0; i + 2 < positions.length; i += 3) {
      const x = positions[i], y = -positions[i + 2], z = positions[i + 1];
      const cell = cells.get(Math.floor(x / CELL_SIZE) + Math.floor(y / CELL_SIZE) * 128);
      if (!cell) continue;
      let red = 0, green = 0, blue = 0;
      for (const lamp of cell) {
        if (!(Math.abs(lamp.z - z) <= MAX_GRADE_DIFFERENCE)) continue;
        const distanceSquared = (lamp.x - x) ** 2 + (lamp.y - y) ** 2;
        const density = Math.max(0, 1 - distanceSquared / BOUNCE_REACH ** 2);
        const bounce = BOUNCE_GAIN * lamp.power * density * density;
        const direct = bounceOnly ? 0 : streetLampDirect(distanceSquared, lamp.height, lamp.power);
        const weight = bounce + direct;
        red += weight;
        green += weight * lamp.tint[1];
        blue += weight * lamp.tint[2];
      }
      const value = encodeIrradiance(red);
      if (!value) continue;
      weights ??= new Uint8Array(positions.length);
      weights[i] = value;
      weights[i + 1] = encodeIrradiance(green);
      weights[i + 2] = encodeIrradiance(blue);
    }
    return weights;
  };
}

/** Reference for the soft shoulder on the summed scene-linear irradiance. */
export function streetPavingRadiance(albedo, irradiance, night) {
  const t = Number.isFinite(night) ? Math.max(0, Math.min(1, (night - 0.52) / (0.97 - 0.52))) : 0;
  const intensity = SURFACE_GAIN * t * t * (3 - 2 * t) / (1 + SATURATION * irradiance[0]);
  return irradiance.map((value, i) => value * albedo[i] * intensity);
}

const glslNumber = value => Number.isInteger(value) ? `${value}.0` : String(value);
const directCases = [...profiles.values()].map(({ id, height, power, tint }) =>
  `case ${id}: tint = vec3(${tint.map(glslNumber).join(', ')}); height = ${glslNumber(height)}; power = ${glslNumber(power)}; break;`
).join('\n    ');

/**
 * Install the paved surface term after the existing street varying declarations.
 * The legacy wet-finish varyings and uniforms are declared by the renderer.
 */
export function patchStreetIrradiance(shader, anchor) {
  shader.vertexShader = `attribute vec2 aStreetProfiles;
attribute vec3 aStreetIrradiance;
varying vec2 vStreetProfiles;
varying vec3 vStreetIrradiance;
${shader.vertexShader}`.replace('#include <begin_vertex>', `
  #include <begin_vertex>
  vStreetProfiles = aStreetProfiles;
  vStreetIrradiance = aStreetIrradiance;
`);
  shader.fragmentShader = `varying vec2 vStreetProfiles;
varying vec3 vStreetIrradiance;
float streetDirect(float distance2, float height, float power) {
  float radius = distance2 / (height * height);
  float cosine = inversesqrt(1.0 + radius);
  return power * cosine * cosine * cosine *
    (1.0 - smoothstep(${glslNumber(DIRECT_FADE ** 2)}, ${glslNumber(DIRECT_REACH ** 2)}, radius));
}
vec3 streetFixtureDirect(vec2 offset, float profile) {
  vec3 tint;
  float height, power;
  switch (int(profile + 0.5)) {
    ${directCases}
    default: return vec3(0.0);
  }
  return tint * streetDirect(dot(offset, offset), height, power);
}
${shader.fragmentShader}`.replace(anchor, `
  ${anchor}
  if (uStreetPoolNight > 0.52) {
    vec3 streetIrradiance = vStreetIrradiance * ${glslNumber(STREET_IRRADIANCE_RANGE)};
    if (vStreetProfiles.x > 0.5) {
      streetIrradiance += streetFixtureDirect(vStreetPosition - vStreetPools.xy, vStreetProfiles.x);
      streetIrradiance += streetFixtureDirect(vStreetPosition - vStreetPools.zw, vStreetProfiles.y);
    }
    float streetResponse = smoothstep(0.52, 0.97, uStreetPoolNight) *
      (${SURFACE_GAIN} / (1.0 + ${SATURATION} * streetIrradiance.r));${lookPavingGLSL('streetResponse')}
    totalEmissiveRadiance += diffuseColor.rgb * streetIrradiance * streetResponse;
  }
`);
}
