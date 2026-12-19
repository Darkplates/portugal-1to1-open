import { smoothstep } from '../ground/noise.js';

const SHEET = { bend: 0.026, x: 0.12, z: 0.07, offset: 1.8, spacing: 3.2 };
const FRACTURE = { x: 0.76, z: 0.65, tilt: 0.17, offset: 0.39, spacing: 4.6 };

/** Unfiltered phase reference for the two metres-based joint families. */
export function torJointPhases([x, y, z], seed) {
  const sheet = y + SHEET.bend * (x * x + z * z) + SHEET.x * x - SHEET.z * z - SHEET.offset - seed;
  const fracture = FRACTURE.x * x + FRACTURE.z * z - FRACTURE.offset + FRACTURE.tilt * y + 2 * seed;
  return [sheet, fracture].map((phase, i) => {
    const spacing = i ? FRACTURE.spacing : SHEET.spacing;
    return phase - spacing * Math.floor(phase / spacing + 0.5);
  });
}

/** CPU reference for the joint displacement in the fragment finish. */
export function torJointDepth(position, seed, weather, islands, pixelWidth) {
  const [sheet, fracture] = torJointPhases(position, seed);
  const groove = (phase, width) => (1 - smoothstep(width, width + 0.014 + pixelWidth, Math.abs(phase))) *
    (1 - smoothstep(0.05, 0.23, pixelWidth));
  return 0.023 * Math.max(groove(sheet, 0.018 + 0.066 * islands),
    groove(fracture, 0.014 + 0.056 * weather) * smoothstep(0.10, 0.58, weather));
}

// All frequencies use metres in the instance's local frame, so neither the
// floating origin nor different block scales stretch the mineral grains.
export const TOR_FRAGMENT = /* glsl */ `
float lsTorHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1137, 0.1379));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float lsTorNoise(vec3 p) {
  vec3 i = floor(p), t = fract(p);
  t *= t * (3.0 - 2.0 * t);
  vec4 a = vec4(lsTorHash(i), lsTorHash(i + vec3(1,0,0)),
    lsTorHash(i + vec3(0,1,0)), lsTorHash(i + vec3(1,1,0)));
  vec4 b = vec4(lsTorHash(i + vec3(0,0,1)), lsTorHash(i + vec3(1,0,1)),
    lsTorHash(i + vec3(0,1,1)), lsTorHash(i + vec3(1,1,1)));
  vec4 h = mix(a, b, t.z);
  return mix(mix(h.x, h.y, t.x), mix(h.z, h.w, t.x), t.y);
}
vec4 lsMonsantoTorFinish(vec3 p, float y, float seed, float footprint, float jointFace, float detail) {
  vec3 site = p + seed * vec3(19.2, 32.8, 41.7);
  float blotches = lsTorNoise(site * 0.56);
  float weather = mix(blotches, 0.50, smoothstep(0.65, 2.5, footprint));
  float streak = lsTorNoise(site * vec3(1.05, 0.18, 1.05));
  streak = smoothstep(0.52, 0.82, streak) * (1.0 - smoothstep(0.30, 1.25, footprint));
  float growths = lsTorNoise(site * 1.65 + vec3(3.0, 7.0, 15.0));
  float lichen = smoothstep(0.46, 0.71, growths * 0.72 + blotches * 0.28);
  lichen = mix(lichen, 0.31, smoothstep(0.22, 0.92, footprint));
  vec3 rock = mix(vec3(0.218, 0.199, 0.168), vec3(0.442, 0.401, 0.319), weather);
  rock = mix(rock, mix(vec3(0.205, 0.225, 0.133), vec3(0.363, 0.298, 0.166), weather), lichen * 0.84);
  rock *= 1.0 - 0.27 * streak - 0.15 * (1.0 - smoothstep(0.27, 0.59, y));

  // Broad weathered seams remain visible in the air; the fine grooves
  // and grains enter only once the projected surface resolves them.
  float sheet = abs(y - (0.50 + 0.11 * seed) + 0.024 * p.x - 0.020 * p.z);
  float seam = (1.0 - smoothstep(0.013, 0.060, sheet)) * smoothstep(0.29, 0.67, blotches);
  float fracture = abs(0.68 * p.x + 0.73 * p.z + 0.16 * p.y - 0.96 + 2.2 * seed + 0.14 * blotches);
  float crack = (1.0 - smoothstep(0.034, 0.23 + footprint * 0.32, fracture)) *
    smoothstep(0.31, 0.75, blotches) * (1.0 - smoothstep(0.33, 1.2, footprint));
  float joints = max(jointFace, max(0.39 * seam, 0.49 * crack));
  float fine = 0.0;
  if (footprint < 0.14) {
    fine = (lsTorNoise(site * 14.0) - 0.5) * (1.0 - smoothstep(0.025, 0.14, footprint));
    rock *= 1.0 + 0.34 * fine;
  }
  return vec4(rock * (1.0 - 0.75 * joints), (0.016 * fine - 0.038 * joints) * detail);
}
vec4 lsCorestoneFinish(vec3 p, float seed, float footprint, float joint) {
  vec3 site = p + seed * vec3(19.2, 32.8, 41.7);
  float weather = lsTorNoise(site * 0.75);
  vec3 mineral = mix(vec3(0.38, 0.346, 0.298), vec3(0.65, 0.603, 0.535), weather);
  float relief = 0.0;
  if (footprint < 0.28) {
    // Mineral clusters and lichen survive after individual grains filter out.
    float flecks = lsTorNoise(site * 6.2 + vec3(2.0, 9.0, 3.0));
    float filtered = 1.0 - smoothstep(0.065, 0.28, footprint);
    float darkGrain = (1.0 - smoothstep(0.22, 0.42, flecks)) * filtered;
    float feldspar = smoothstep(0.60, 0.83, flecks) * filtered;
    mineral = mix(mineral, vec3(0.19, 0.174, 0.152), 0.64 * darkGrain);
    mineral = mix(mineral, vec3(0.74, 0.704, 0.635), 0.68 * feldspar);
    float colony = lsTorNoise(site * 2.6);
    float lichen = smoothstep(0.47, 0.67, colony * 0.65 + weather * 0.35);
    mineral = mix(mineral, vec3(0.28, 0.294, 0.151), lichen * (0.25 + 0.50 * filtered * flecks));
    relief = 0.013 * (feldspar - darkGrain);
  }
  return vec4(mineral * (1.0 - joint * (0.75 + 0.17 * weather)), relief);
}
float lsTorGroove(float phase, float halfWidth, float pixelWidth) {
  return (1.0 - smoothstep(halfWidth, halfWidth + 0.014 + pixelWidth, abs(phase))) *
    (1.0 - smoothstep(0.05, 0.23, pixelWidth));
}
vec4 lsTorFinish(vec3 p, float y, float seed, float pixelWidth, bool tor, float detail) {
  vec3 shifted = p + seed * vec3(19.2, 32.8, 41.7);
  float drift = 0.5 + 0.5 * sin(0.87 * shifted.x - 0.65 * shifted.z) * cos(0.60 * shifted.y + 0.36 * shifted.z);
  float seam = abs(y - (0.22 + 0.52 * seed) + 0.032 * p.x - 0.025 * p.z);
  float bed = tor ? (1.0 - smoothstep(0.009, 0.042, seam)) * smoothstep(0.35, 0.90, drift) * 0.16 : 0.0;
  vec3 granite = mix(vec3(0.40, 0.375, 0.325), vec3(0.60, 0.545, 0.469), 0.25 + 0.55 * drift);
  if (pixelWidth >= 0.38) return vec4(granite * (1.0 - bed), 0.0);
  float weather = lsTorNoise(shifted * 0.45);
  float islands = mix(lsTorNoise(shifted * 2.2), 0.5, smoothstep(0.10, 0.38, pixelWidth));
  float resolved = 1.0 - smoothstep(0.14, 0.38, pixelWidth);
  granite = mix(granite, mix(vec3(0.365, 0.332, 0.283), vec3(0.626, 0.581, 0.522), weather), resolved * 0.76);
  float relief = 0.005 * (islands - 0.5);
  if (pixelWidth < 0.085) {
    vec3 grain = shifted * 19.0;
    float mineral = lsTorHash(floor(grain));
    vec3 crystal = fract(grain) - 0.5;
    crystal.x += 0.34 * crystal.y;
    crystal.z -= 0.21 * crystal.x;
    float extent = max(abs(crystal.x), max(abs(crystal.y) * 0.76, abs(crystal.z))) +
      0.21 * abs(crystal.x + crystal.y + crystal.z);
    float crystalFace = 1.0 - smoothstep(0.20, 0.40, extent);
    float grainVisibility = 1.0 - smoothstep(0.018, 0.085, pixelWidth);
    vec3 inclusion = mineral < 0.20 ? vec3(0.15, 0.14, 0.12) :
      mix(vec3(0.60, 0.46, 0.33), vec3(0.78, 0.76, 0.69), smoothstep(0.45, 0.88, mineral));
    granite = mix(granite, inclusion, crystalFace * grainVisibility * 0.83);
    relief += (mineral - 0.29) * crystalFace * grainVisibility * 0.017;
  }
  // Sheeting bows around the crown; a separate vertical fracture set meets it.
  float bowl = ${SHEET.bend} * dot(p.xz, p.xz) + ${SHEET.x} * p.x - ${SHEET.z} * p.z;
  float sheet = p.y + bowl - ${SHEET.offset} - seed;
  sheet -= ${SHEET.spacing} * floor(sheet / ${SHEET.spacing} + 0.5);
  float upright = dot(p.xz, vec2(${FRACTURE.x}, ${FRACTURE.z})) - ${FRACTURE.offset} + ${FRACTURE.tilt} * p.y + 2.0 * seed;
  upright -= ${FRACTURE.spacing} * floor(upright / ${FRACTURE.spacing} + 0.5);
  float joints = max(lsTorGroove(sheet, 0.018 + 0.066 * islands, pixelWidth),
    lsTorGroove(upright, 0.014 + 0.056 * weather, pixelWidth) * smoothstep(0.10, 0.58, weather));
  float lichen = smoothstep(0.50, 0.71, weather * 0.54 + islands * 0.46) * resolved;
  float streak = detail > 0.0 ? smoothstep(0.60, 0.84, lsTorNoise(shifted * vec3(1.7, 0.17, 1.7))) *
    smoothstep(0.32, 0.63, weather) * detail * resolved : 0.0;
  float base = (1.0 - smoothstep(0.36, 0.63, y)) * smoothstep(0.48, 0.69, islands * 0.55 + weather * 0.45);
  granite = mix(granite, vec3(0.28, 0.30, 0.174), lichen * 0.64);
  granite = mix(granite, vec3(0.20, 0.23, 0.12), base * resolved * (0.29 + 0.32 * joints));
  granite *= (1.0 - max(bed, 0.49 * joints)) * (1.0 - 0.24 * streak);
  return vec4(granite, (relief - joints * 0.023) * detail);
}
`;
