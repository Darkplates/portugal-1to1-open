import { ESTRELA_GRANITE } from '../ground/rock-surface.js';
import { groundNoise, smoothstep } from '../ground/noise.js';

const [E, N, WIDTH, DEPTH] = ESTRELA_GRANITE;
const LOWER = 1660, UPPER = 1750;
const mix = (a, b, t) => a + (b - a) * t;
const lichenColor = [0.287, 0.284, 0.210];
const grusColor = [0.322, 0.280, 0.208];
const grassColor = [0.260, 0.272, 0.153];
const graniteColor = [0.401, 0.376, 0.308];

export function alpineGraniteWeight(e, n, h) {
  const radius = Math.hypot((e - E) / WIDTH, (n - N) / DEPTH);
  return (1 - smoothstep(0.76, 1, radius)) * smoothstep(LOWER, UPPER, h);
}

export function alpineGraniteClump(e, n) {
  return groundNoise((e - E) / 24, (n - N) / 24);
}

// These fields use the same metre coordinates and filters in the CPU fixture
// and the terrain shader. Neutral values carry through a coarse footprint.
function grain(x, y, z, scale, footprint) {
  if (scale * footprint >= 0.96) return 0.5;
  const layer = Math.floor(z * scale);
  const slice = l => groundNoise(x * scale + 19.19 * l, y * scale + 37.73 * l);
  const volume = mix(slice(layer), slice(layer + 1), smoothstep(0, 1, z * scale - layer));
  return mix(volume, 0.5, smoothstep(0.32, 0.96, scale * footprint));
}

export function alpineGranitePattern(e, n, h, footprint = 0) {
  const x = e - E, y = n - N, z = h - UPPER;
  return [
    grain(x, y, z, 0.21, footprint),
    grain(0.8 * x + 0.6 * y + 71, 0.8 * y - 0.6 * x - 37, z + 24, 0.63, footprint),
    grain(0.6 * x - 0.8 * y + 15, 0.6 * y + 0.8 * x + 69, z - 31, 1.8, footprint),
  ];
}

/** Unlit linear RGB and relief reference for a natural Estrela pixel. */
export function sampleAlpineGranite({ e, n, h, slope, cover, footprint = 0 }) {
  const [open, mappedRock, protectedCover, retention = 0] = cover;
  const [patch, tuft, grit] = alpineGranitePattern(e, n, h, footprint);
  const grains = smoothstep(0.22, 0.78, grit) - 0.5;
  const rock = smoothstep(0.25, 0.73, 0.65 * patch + 0.26 * tuft + 0.22 * mappedRock +
    0.18 * slope - 0.045 * open - 0.13 * retention);
  const grass = smoothstep(0.31, 0.65, 0.69 * tuft + 0.31 * (1 - patch) + 0.12 * retention - 0.15 * mappedRock);
  const lichen = 0.65 * smoothstep(0.49, 0.76, 0.24 * patch + 0.25 * tuft + 0.51 * grit);
  const color = graniteColor.map((mineral, i) => {
    const stone = mix(mineral * (0.89 + 0.22 * patch + 0.49 * grains), lichenColor[i], lichen);
    const soil = mix(grusColor[i] * (1 + 0.54 * grains), grassColor[i] * (0.94 + 0.50 * grains + 0.27 * tuft), grass);
    return mix(soil, stone, rock);
  });
  const weight = alpineGraniteWeight(e, n, h) * (1 - smoothstep(0.06, 0.90, protectedCover));
  return { color, weight, rock, grass, bump: (tuft - 0.5) * 0.068 + grains * 0.047 - 0.019 * grass };
}

const rgb = channels => `vec3(${channels.join(', ')})`;
export const ALPINE_GRANITE_GLSL = /* glsl */ `
const vec2 lsAlpineCentre = vec2(${E}.0, ${N}.0);
float lsAlpineGraniteWeight(vec2 p, float h) {
  return (1.0 - smoothstep(0.76, 1.0, length((p - lsAlpineCentre) / vec2(${WIDTH}.0, ${DEPTH}.0)))) *
    smoothstep(${LOWER}.0, ${UPPER}.0, h);
}
float lsAlpineGrain(vec3 p, float scale, float footprint) {
  if (scale * footprint >= 0.96) return 0.5;
  p *= scale;
  vec2 slice = vec2(19.19, 37.73);
  vec2 q = p.xy + floor(p.z) * slice;
  float volume = mix(lsNoise(q), lsNoise(q + slice), smoothstep(0.0, 1.0, fract(p.z)));
  return mix(volume, 0.5, smoothstep(0.32, 0.96, scale * footprint));
}
vec4 lsAlpineGranite(vec2 p, float h, float slope, vec4 cover, float footprint) {
  vec2 q = p - lsAlpineCentre;
  float z = h - ${UPPER}.0;
  float slabPatch = lsAlpineGrain(vec3(q, z), 0.21, footprint);
  float tuft = lsAlpineGrain(vec3(0.8*q.x + 0.6*q.y + 71.0, 0.8*q.y - 0.6*q.x - 37.0, z + 24.0), 0.63, footprint);
  float grit = lsAlpineGrain(vec3(0.6*q.x - 0.8*q.y + 15.0, 0.6*q.y + 0.8*q.x + 69.0, z - 31.0), 1.8, footprint);
  float grains = smoothstep(0.22, 0.78, grit) - 0.5;
  float retention = 1.0 - cover.a;
  float rock = smoothstep(0.25, 0.73, 0.65 * slabPatch + 0.26 * tuft + 0.22 * cover.g +
    0.18 * slope - 0.045 * cover.r - 0.13 * retention);
  float grass = smoothstep(0.31, 0.65, 0.69 * tuft + 0.31 * (1.0 - slabPatch) + 0.12 * retention - 0.15 * cover.g);
  float lichen = 0.65 * smoothstep(0.49, 0.76, 0.24 * slabPatch + 0.25 * tuft + 0.51 * grit);
  vec3 stone = mix(${rgb(graniteColor)} * (0.89 + 0.22 * slabPatch + 0.49 * grains), ${rgb(lichenColor)}, lichen);
  vec3 soil = mix(${rgb(grusColor)} * (1.0 + 0.54 * grains),
    ${rgb(grassColor)} * (0.94 + 0.50 * grains + 0.27 * tuft), grass);
  return vec4(mix(soil, stone, rock), (tuft - 0.5) * 0.068 + grains * 0.047 - 0.019 * grass);
}
`;
