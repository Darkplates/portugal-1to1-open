import { lampHeadReach, poolReach } from '../props/street-light-profile.js';

export const NIGHT_RAIN_LAMPS = 12;
// Centres of the emissive glass in props/furniture.js.
const lampHeights = { 'lamp-ornate': 3.50, 'lamp-wall': 3.13, 'lamp-modern': 5.68 };
export const LAMP_RAIN_POINTS = 640;
export const LAMP_RAIN_HEIGHT = 8;
const cone = { spread: 0.94, core: 0.52, minRadius: 0.42, top: -0.18, headFade: 0.46,
  floorStart: 0.64, floorEnd: 0.15, distance: 0.18 };
const lampStreak = { seconds: 1 / 30, fallClass: 4, windDrift: 0.10, sampleSpan: 5.2,
  minLengthAt720: 10, corePixels: 0.22 };
const lampTint = 'vec3(1.0, 0.58, 0.25)';
const sceneLamps = new WeakMap();

export function nightLampUniforms(uniforms) {
  let state = sceneLamps.get(uniforms);
  if (!state) {
    state = {
      nightLampCount: { value: 0 },
      nightLampHeads: { value: new Float32Array(NIGHT_RAIN_LAMPS * 4) },
      nightLampBeams: { value: new Float32Array(NIGHT_RAIN_LAMPS * 3) },
    };
    if (uniforms) sceneLamps.set(uniforms, state);
  }
  return state;
}

/** Tile-local model matrices map the lantern lens and beam to zone X / south Z. */
export function streetRainLamps(instances, originX, originY, objects) {
  const lamps = [];
  for (const { model, matrices } of instances ?? []) {
    const name = model.replace(/^prop\./, '').replace(/@far$/, '');
    const height = lampHeights[name];
    if (!Number.isFinite(height)) continue;
    const object = objects?.get(matrices);
    if (objects && !object?.geometry.getAttribute('aLampGlass')) continue;
    const reach = lampHeadReach(name);
    for (let i = 0; i + 15 < matrices.length; i += 16) {
      const e = originX + matrices[i + 12] + height * matrices[i + 4] - reach * matrices[i + 8];
      const s = -originY + matrices[i + 14] + height * matrices[i + 6] - reach * matrices[i + 10];
      const h = matrices[i + 13] + height * matrices[i + 5] - reach * matrices[i + 9];
      const drop = h - matrices[i + 13];
      const tilt = (poolReach(name) - reach) / drop;
      if (Number.isFinite(e + s + h + tilt) && drop > 0) {
        lamps.push({ e, s, h, drop, object, tiltX: -matrices[i + 8] * tilt, tiltZ: -matrices[i + 10] * tilt });
      }
    }
  }
  return lamps;
}

const smooth = (lo, hi, value) => {
  const t = clamp01((value - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

/** Irradiance at one drop, with horizontal coordinates relative to the lens. */
export function rainLampWeight(x, down, z, drop, tiltX = 0, tiltZ = 0) {
  const depth = Math.max(0, down);
  const radius = cone.minRadius + depth * cone.spread;
  const offset = Math.hypot(x - depth * tiltX, z - depth * tiltZ) / radius;
  const distance = Math.hypot(x, down, z);
  return (1 - smooth(cone.core, 1, offset)) * smooth(cone.top, cone.headFade, down) *
    (1 - smooth(drop * cone.floorStart, drop + cone.floorEnd, down)) * (1 - smooth(36, 64, distance * distance)) /
    (1 + cone.distance * distance * distance);
}

const LAMP_RAIN_GLSL = /* glsl */ `
uniform int nightLampCount;
uniform vec4 nightLampHeads[${NIGHT_RAIN_LAMPS}];
uniform vec3 nightLampBeams[${NIGHT_RAIN_LAMPS}];
varying float vRainLamp;
float localRainLamp(vec3 delta, vec3 beam) {
  float down = -delta.y;
  if (down <= ${cone.top} || down >= beam.z + ${cone.floorEnd}) return 0.0;
  float depth = max(0.0, down);
  float radius = ${cone.minRadius} + depth * ${cone.spread};
  vec2 shift = delta.xz - depth * beam.xy;
  float offset2 = dot(shift, shift) / (radius * radius);
  if (offset2 >= 1.0) return 0.0;
  float distance2 = dot(delta, delta);
  float shape = (1.0 - smoothstep(${cone.core}, 1.0, sqrt(offset2))) * smoothstep(${cone.top}, ${cone.headFade}, down) *
    (1.0 - smoothstep(beam.z * ${cone.floorStart}, beam.z + ${cone.floorEnd}, down)) *
    (1.0 - smoothstep(36.0, 64.0, distance2));
  return shape / (1.0 + ${cone.distance} * distance2);
}
`;

// Render a finite exposure of a moving drop. The stroke footprint is in
// framebuffer pixels, but its length and diameter are authored in metres.
export const RAIN_STREAK = Object.freeze({
  span: 58,
  height: 42,
  fallStep: 2.35,
  windDrift: 0.36,
  swayRadius: 0.90,
  exposure: 1 / 34,
  minDiameter: 0.0018,
  maxDiameter: 0.0048,
  cloudBaseFill: 0.80,
  pointBudgetScale: 12,
});

const clamp01 = value => Math.max(0, Math.min(1, value));
export const RAIN_HAZE = Object.freeze({ start: 150, ramp: 750, maximumExtinction: 0.0048 });

export function daylightRainBlend(rate, night) {
  // Keep the original trace drizzle in the fog presets and the night draw.
  const t = clamp01((rate - 0.08) / 0.14);
  return t * t * (3 - 2 * t) * (1 - clamp01(night));
}

/** Extinction in inverse metres. The unitless rain control is calibrated to visibility. */
export function rainHazeDensity(liquidRate, blend) {
  return RAIN_HAZE.maximumExtinction * clamp01(liquidRate) ** 4 * clamp01(blend);
}

export function rainHazeColor(r, g, b) {
  const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r, g, b].map(channel => (0.85 * grey + 0.15 * channel) * 0.26);
}

export const RAIN_HAZE_GLSL = /* glsl */ `
float portugalRainTransmission(float distanceMetres, float density) {
  float path = max(0.0, distanceMetres - ${RAIN_HAZE.start.toFixed(1)});
  // Ease in the rain column outside the foreground, then tend to Beer-Lambert extinction.
  return exp(-density * path * (path / (path + ${RAIN_HAZE.ramp.toFixed(1)})));
}
`;

const { span, height, fallStep, windDrift, swayRadius, exposure, minDiameter, maxDiameter, cloudBaseFill } = RAIN_STREAK;

function streakVertex(lampLit) {
  return /* glsl */ `
attribute float aDrop;
uniform float skyStreakFall, skyStreakRate, skyRainFloor, skyRainViewportHeight, skyStreakMaxSize;
uniform float skyTime;
uniform vec2 skyStreakWind, skyWindVelocity;
uniform vec3 skyStreakAnchor;
varying vec2 vRainAxis;
varying vec3 vRainShape;
varying float vRainOpacity, vRainFill;
${lampLit ? LAMP_RAIN_GLSL : ''}
#include <logdepthbuf_pars_vertex>
void main() {
  const vec3 volume = vec3(${span.toFixed(1)}, ${height.toFixed(1)}, ${span.toFixed(1)});
  gl_Position = vec4(3.0, 3.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  vRainOpacity = 0.0;
  vRainFill = 0.0;
  vRainAxis = vec2(0.0);
  vRainShape = vec3(1.0);
  ${lampLit ? 'vRainLamp = 0.0;' : ''}
  if (aDrop <= skyStreakRate) {
    float dropSize = fract(position.x * 37.27 + position.z * 19.17);
    ${lampLit ? `
    const float fallClass = ${lampStreak.fallClass.toFixed(1)};
    vec2 drift = skyWindVelocity * ${lampStreak.windDrift};
    int lamp = gl_VertexID / ${LAMP_RAIN_POINTS};
    if (lamp >= nightLampCount) return;
    vec3 beam = nightLampBeams[lamp];
    float fall = mod(position.y * ${LAMP_RAIN_HEIGHT}.0 + skyStreakFall * fallClass, ${LAMP_RAIN_HEIGHT}.0);
    float down = fall + (${cone.top});
    // A fixed sample volume surrounds the beam. The particles follow the wind through it.
    vec2 lateral = (position.xz - 0.5) * ${lampStreak.sampleSpan} + 0.5 * beam.z * beam.xy
      + (down - 0.5 * beam.z) * drift / (${fallStep} * fallClass);
    vec3 delta = vec3(lateral.x, -down, lateral.y);
    vRainLamp = localRainLamp(delta, beam);
    if (vRainLamp < 0.018) return;
    vec3 point = nightLampHeads[lamp].xyz + delta;
    ` : `
    float fallClass = 2.0 + floor(dropSize * 3.0);
    // Crosswind turbulence supplies some slant when the prevailing wind points into the view.
    float windSpeed = length(skyWindVelocity);
    vec2 crosswind = vec2(-skyWindVelocity.y, skyWindVelocity.x) / max(0.01, windSpeed);
    vec2 sway = crosswind * (${swayRadius} * smoothstep(0.0, 8.0, windSpeed));
    float gustPhase = 3.14159265 * mod(skyTime + position.y * 11.0, 2.0);
    vec2 travelXZ = skyStreakWind + sway * sin(gustPhase);
    vec3 travel = vec3(travelXZ.x, -skyStreakFall * fallClass, travelXZ.y);
    vec3 local = mod(position * volume + travel - skyStreakAnchor + volume * 0.5, volume) - volume * 0.5;
    `}
    vec4 view = viewMatrix * vec4(${lampLit ? 'point' : 'cameraPosition + local'}, 1.0);
    float depth = -view.z;
    if (depth > 1.6) {
      ${lampLit ? '' : `vec2 drift = skyWindVelocity * ${windDrift} + sway * (3.14159265 * cos(gustPhase));`}
      vec3 velocity = mat3(viewMatrix) * vec3(drift.x, -${fallStep} * fallClass, drift.y);
      vec3 halfTravel = velocity * (${lampLit ? lampStreak.seconds : exposure} * 0.5);
      vec3 start = view.xyz - halfTravel;
      vec3 end = view.xyz + halfTravel;
      // Project both ends. Looking along the fall direction foreshortens the stroke.
      vec2 from = start.xy / -start.z;
      vec2 to = end.xy / -end.z;
      float focalPixels = 0.5 * skyRainViewportHeight * projectionMatrix[1][1];
      vec2 stroke = (to - from) * focalPixels;
      float lengthPx = length(stroke);
      float widthPx = ${lampLit
        ? `max(${lampStreak.corePixels}, focalPixels * mix(${minDiameter}, ${maxDiameter}, dropSize) / depth)`
        : `focalPixels * mix(${minDiameter}, ${maxDiameter}, dropSize) / depth`};
      ${lampLit ? `
      // Keep distant traces legible. Widening a subpixel core makes the rain read as dots.
      if (lengthPx > 0.0) {
        float readableLength = max(8.0 * widthPx, skyRainViewportHeight * (${lampStreak.minLengthAt720.toFixed(1)} / 720.0));
        float scale = max(1.0, readableLength / lengthPx);
        stroke *= scale;
        lengthPx *= scale;
      }` : ''}
      float size = max(abs(stroke.x), abs(stroke.y)) + widthPx + 2.0;
      if (lengthPx > 0.85 && size <= skyStreakMaxSize) {
        ${lampLit ? `
        // Forward scattering is stronger with the lens behind the drop as seen by the eye.
        float scatter = dot(delta * inversesqrt(max(0.01, dot(delta, delta))), normalize(cameraPosition - point));
        vRainLamp *= mix(0.48, 1.0, smoothstep(-0.65, 0.80, scatter));
        ` : `
        vec3 edge = volume * 0.5 - abs(local);
        float volumeFade = smoothstep(0.0, 4.0, min(min(edge.x, edge.y), edge.z));
        float floorFade = smoothstep(0.0, 1.1, cameraPosition.y + local.y - skyRainFloor);
        `}
        vRainAxis = stroke / lengthPx;
        vRainShape = vec3(size, 0.5 * lengthPx, 0.5 * widthPx);
        // Looking down through the drops reveals more of the shaded ground
        // through refraction. Above the horizon the cloud deck dominates.
        ${lampLit ? '' : 'vRainFill = mix(0.10, 1.0, smoothstep(-0.31, 0.02, local.y / length(local)));'}
        vRainOpacity = ${lampLit ? '' : 'volumeFade * floorFade * '}smoothstep(1.6, 3.6, depth)
          * smoothstep(0.85, ${lampLit ? '1.9' : '2.8'}, lengthPx) * (1.0 - smoothstep(skyStreakMaxSize * 0.75, skyStreakMaxSize, size))
          * mix(0.65, 1.0, dropSize);
        gl_PointSize = size;
        gl_Position = projectionMatrix * view;
        gl_Position.xy += ((from + to) * 0.5 - view.xy / depth)
          * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * gl_Position.w;
      }
    }
  }
  #include <logdepthbuf_vertex>
}
`;
}

function streakFragment(lampLit) {
  return /* glsl */ `
uniform vec3 skyCloudAmbient;
uniform float skyRainStreakBlend;
varying vec2 vRainAxis;
varying vec3 vRainShape;
varying float vRainOpacity, vRainFill;
${lampLit ? 'varying float vRainLamp; uniform float skyLampRainBlend;' : ''}
#include <logdepthbuf_pars_fragment>
void main() {
  vec2 pixel = (gl_PointCoord - 0.5) * vec2(1.0, -1.0) * vRainShape.x;
  float across = dot(pixel, vec2(-vRainAxis.y, vRainAxis.x));
  float along = dot(pixel, vRainAxis);
  // Integrate the narrow core across a pixel. A sub-pixel drop loses opacity
  // with distance without acquiring a wide, fully luminous minimum footprint.
  float coverage = max(0.0, min(across + 0.5, vRainShape.z) - max(across - 0.5, -vRainShape.z));
  float tips = 1.0 - smoothstep(vRainShape.y * ${lampLit ? '0.62' : '0.28'}, vRainShape.y + 0.5, abs(along));
  // Give sub-pixel highlights more weight without widening the projected core.
  float alpha = min(0.64, ${lampLit ? 'sqrt(coverage)' : 'pow(coverage, 0.39)'} * tips * vRainOpacity) * ${lampLit
    ? '0.13 * skyLampRainBlend * smoothstep(0.018, 0.25, vRainLamp)' : 'skyRainStreakBlend'};
  if (alpha <= 0.002) discard;
  #include <logdepthbuf_fragment>
  // The deck already attenuates this fill. Bound the refracted highlight by
  // the illuminated cloud underside before blending it with the scene.
  ${lampLit ? `gl_FragColor = vec4(${lampTint} * (2.35 * vRainLamp), alpha);` : `
  vec3 limit = max(skyCloudAmbient, vec3(0.0)) * ${cloudBaseFill};
  float grey = dot(limit, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor = vec4(mix(vec3(min(grey, limit.r)), limit, 0.65) * vRainFill, alpha);`}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
}

export const RAIN_STREAK_VERTEX = streakVertex(false);
export const RAIN_STREAK_FRAGMENT = streakFragment(false);
export const LAMP_RAIN_VERTEX = streakVertex(true);
export const LAMP_RAIN_FRAGMENT = streakFragment(true);
