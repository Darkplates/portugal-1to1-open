import { BF, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';

const weatherOffset = 256;
export const COURSE_SPACING = .40;
const courseLimit = .50;
const fadeStart = 28;
const fadeEnd = 55;
const trimStart = .40;
const trimEnd = .95;
const patinaSize = 64;

export function roofPatinaTexture(three) {
  const knots = 8;
  const field = Float32Array.from({ length: knots ** 2 }, (_, i) =>
    hash32(i, 0x74696c65) / 4294967296);
  const read = (x, y) => field[(y % knots) * knots + x % knots];
  const data = new Uint8Array(patinaSize ** 2 * 2);
  for (let i = 0; i < patinaSize ** 2; i++) {
    const x = (i % patinaSize) * knots / patinaSize;
    const y = Math.floor(i / patinaSize) * knots / patinaSize;
    const j = Math.floor(x), k = Math.floor(y);
    const u = smooth(0, 1, x - j), v = smooth(0, 1, y - k);
    const a = read(j, k) * (1 - u) + read(j + 1, k) * u;
    const b = read(j, k + 1) * (1 - u) + read(j + 1, k + 1) * u;
    const grain = a + (b - a) * v;
    data[i * 2] = Math.round(255 * smooth(.53, .86, grain));
    data[i * 2 + 1] = Math.round(255 * (1 - smooth(.16, .43, grain)));
  }
  const texture = new three.DataTexture(data, patinaSize, patinaSize, three.RGFormat, three.UnsignedByteType);
  texture.wrapS = texture.wrapT = three.RepeatWrapping;
  texture.magFilter = three.LinearFilter;
  texture.minFilter = three.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function smooth(start, end, value) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export function roofTrimFade(distance, pixelMetres, thicknessMetres) {
  return thicknessMetres > 0
    ? smooth(fadeStart ** 2, fadeEnd ** 2, distance ** 2) * smooth(trimStart, trimEnd, pixelMetres / thicknessMetres) : 0;
}

export function roofCourseVisibility(pixelMetres) {
  return 1 - smooth(.7 * courseLimit, courseLimit, pixelMetres / COURSE_SPACING);
}

// 1–255 denote trim thickness in centimetres. Weathering uses two profile
// bits, two slope aspect bits and eleven seed bits.
export function roofWeatherCode(id, seed, style, color, slate, flags = 0, era) {
  if (slate || style === STYLE.MINHO_GRANITE || style === STYLE.TRAS_OS_MONTES) return 0;
  const r = color >> 16, g = (color >> 8) & 255, b = color & 255;
  const chroma = r - b;
  if (chroma < 20 || g - b < .12 * chroma || g - b > .70 * chroma || chroma < r * .24) return 0;
  const historic = style === STYLE.LISBOA_BAIXA_CHIADO || style === STYLE.LISBOA_ALFAMA_MOURARIA ||
    style === STYLE.LISBOA_BAIRRO_ALTO || style === STYLE.PORTO_HISTORIC;
  const older = (flags & BF.HISTORIC) || era === 'pre-1755' || era === '1755-1880' || era === '1880-1930';
  const profile = historic ? 1 : style === STYLE.ALGARVE ? 2 : older ? 3 : 0;
  return weatherOffset + ((hash32(id ?? seed, 0x726f6f66) & 2047) << 4) + profile;
}

export function roofSlopeCode(code, nx, nz) {
  const aspect = nz < -.12 ? 2 : nz > .12 ? 1 : nx < -.12 ? 3 : 0;
  return code + (aspect << 2);
}

// The same transform is used for the analytic guard tests and the shader.
// Weathering removes chroma and shades towards a neutral pigment.
export function weatheredRoofColor(base, amount, age, soot, lichen, course = 0) {
  const luma = base[0] * .2126 + base[1] * .7152 + base[2] * .0722;
  const gray = Math.max(age * .16, soot * .25 + lichen * .38);
  const shade = 1 - age * .22 - soot * .32 + lichen * .08 - course * .11;
  return base.map(channel => channel + amount * ((channel + gray * (luma - channel)) * shade - channel));
}

export const roofFinishVertex = `
attribute float aRoofFinish;
flat varying float vBldRoofFinish;
`;

export const roofFinishGLSL = `
flat varying float vBldRoofFinish;
float bldRoofTrimFade(float thickness, vec3 viewPosition) {
  vec3 footprint = fwidth(viewPosition);
  float pixelMetres = max(footprint.x, max(footprint.y, footprint.z));
  return smoothstep(${fadeStart ** 2}.0, ${fadeEnd ** 2}.0, dot(viewPosition, viewPosition))
    * smoothstep(${trimStart}, ${trimEnd}, pixelMetres / thickness);
}
vec3 bldTrimTone(vec3 base, vec3 viewPosition) {
  if (vBldRoofFinish <= 0.0 || vBldRoofFinish >= ${weatherOffset}.0) return base;
  // Keep the depth and the dark edge at distance, with no dither or blending.
  return base * mix(1.0, 0.29, bldRoofTrimFade(vBldRoofFinish * 0.01, viewPosition));
}
`;

export const roofWeatherVertex = `
varying vec4 vBldRoofPatina;
vec4 bldRoofWeatherCoords(vec2 uv, bool pitched) {
  int packedFinish = int(aRoofFinish) - ${weatherOffset};
  if (packedFinish < 0) return vec4(0.0);
  int profile = packedFinish & 3;
  int aspect = (packedFinish >> 2) & 3;
  float seed = float(packedFinish >> 4);
  float age = fract(seed * 0.618034);
  age = profile == 1 ? 0.23 + age * 0.77 : profile == 2 ? age * 0.28 : profile == 3 ? 0.44 + age * 0.52 : age * 0.64;
  vec2 grainScale = pitched ? vec2(0.059, 0.086) : vec2(0.048, 0.055);
  vec2 uvSeed = fract(vec2(seed * 0.25131, seed * 0.1937) + float(aspect) * vec2(0.29, 0.13));
  return vec4(uv * grainScale + uvSeed, age, 0.28 + age * 0.62 + (aspect == 2 ? 0.10 : 0.0));
}
`;

export const roofWeatherGLSL = `
uniform sampler2D uBldRoofPatina;
varying vec4 vBldRoofPatina;

float bldCourseTone(float slope, float footprint, float fineVisibility) {
  // The full tile pattern filters on both axes. Courses can stay legible
  // when the tile width is subpixel but the separation along slope is not.
  return 0.38 * cos(6.2831853 * slope / ${COURSE_SPACING})
    * bldVisibility(footprint / ${COURSE_SPACING}, ${courseLimit}) * (1.0 - fineVisibility);
}

vec3 bldRoofWeather(vec3 base, vec3 viewPosition, float course, bool damp) {
  if (vBldRoofFinish < ${weatherOffset}.0) return base;
  vec4 paint = vBldRoofPatina;
  vec2 patina = texture(uBldRoofPatina, paint.xy).rg * paint.w;
  if (damp) {
    float moss = smoothstep(.07,.38,patina.y+.16*patina.x);
    base = mix(base,vec3(.096,.107,.041),moss*(.28+.41*paint.z));
  }
  float gray = max(paint.z * 0.16, dot(patina, vec2(0.25, 0.38)));
  float shade = 1.0 - paint.z * 0.22 + dot(patina, vec2(-0.32, 0.08)) - course * 0.11;
  float range2 = dot(viewPosition, viewPosition);
  vec3 neutral = vec3(dot(base, vec3(0.2126, 0.7152, 0.0722)));
  float amount = smoothstep(${fadeStart ** 2}.0, ${fadeEnd ** 2}.0, range2) * (1.0 - smoothstep(270400.0, 722500.0, range2));
  return mix(base, mix(base, neutral, gray) * shade, amount);
}
vec3 bldRoofWeather(vec3 base, vec3 viewPosition, float course) {
  return bldRoofWeather(base,viewPosition,course,false);
}
`;

