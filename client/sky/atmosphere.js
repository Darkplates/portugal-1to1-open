import { RAIN_HAZE, RAIN_HAZE_GLSL } from './rain-streaks.js';

export const EARTH_RADIUS_KM = 6360;
export const AIR_TOP_KM = 6460;
export const AERIAL_RANGE_METRES = 96_000;
export const SUN_IRRADIANCE = 3.35;
const SKY_SOLAR_RADIANCE = 16;
const AERIAL_INTERVALS = 15;
const AERIAL_SLICE_WIDTH = 256;
const AERIAL_SLICE_HEIGHT = 32;
export const SKY_VIEW_SIZE = Object.freeze([192, 108]);
export const AERIAL_ATLAS_SIZE = Object.freeze([AERIAL_SLICE_WIDTH, AERIAL_SLICE_HEIGHT + SKY_VIEW_SIZE[1]]);
const RAIN_ATLAS_ALPHA_RANGE = 0.95;

// Effective linear RGB coefficients per kilometre. Ozone's Chappuis band
// absorbs the most green along the long paths of the twilight sky.
const rayleigh = [0.00567, 0.01352, 0.03372];
const ozone = [0.00061, 0.00195, 0.000085];
const mieExtinction = 0.00398;
const mieScattering = 0.00358;
const groundReflectance = [0x6f, 0x58, 0x4a].map(byte => ((byte / 255 + 0.055) / 1.055) ** 2.4);
const glslRGB = channels => `vec3(${channels.join(', ')})`;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function smooth(a, b, x) {
  const t = clamp((x-a)/(b-a), 0, 1);
  return t*t*(3-2*t);
}

const twilightEdges = [-13, -12, 5, 6].map(degrees => Math.sin(degrees * Math.PI / 180));

export function twilightAirWeight(sunY) {
  return smooth(twilightEdges[0], twilightEdges[1], sunY) * (1 - smooth(twilightEdges[2], twilightEdges[3], sunY));
}

export function fogLightScale(diffuse, night, twilight) {
  return lerp(1, diffuse, 0.65 + 0.35 * night * twilight);
}

export function goldenSurfaceLight(elevation, cloudCover) {
  return smooth(4, 6, elevation) * (1 - smooth(12, 24, elevation)) * (1 - smooth(0.32, 0.70, cloudCover));
}

export function daylightFill(elevation, cloudCover) {
  const day = smooth(0, 4, elevation);
  const highSun = smooth(5, 40, elevation);
  const clear = 1 - smooth(0.30, 0.82, cloudCover);
  const diffuseEnvironment = SUN_IRRADIANCE / SKY_SOLAR_RADIANCE;
  return {
    hemisphereScale: 1 - day*(0.39 + 0.22*clear*(1-highSun)),
    environmentIntensity: 0.42 + day*(diffuseEnvironment*(1-0.30*clear*(1-highSun))-0.42),
  };
}

export function solarLightAt(altitude, geometricElevation, elevation, haze, cloudCover) {
  const cosine = Math.sin(geometricElevation * Math.PI / 180);
  // Use the tangent column for the refracted limb before the geometric centre rises.
  const atmosphere = transmittanceAt(altitude, elevation > -0.88 ? Math.max(cosine, 0) : cosine, haze);
  const limbVisibility = smooth(-0.88, 0.12, elevation);
  const peak = Math.max(0.0001, ...atmosphere);
  const cloudDim = 1 - 0.48 * smooth(0.42, 0.94, cloudCover);
  const clear = 1 - smooth(0.32, 0.78, cloudCover);
  const lowSun = smooth(-0.5, 2.5, elevation) * (1 - smooth(9, 28, elevation));
  const golden = goldenSurfaceLight(elevation, cloudCover);
  const irradiance = peak + (0.46 * lowSun * clear + 0.32 * golden) * (1 - peak);
  const color = atmosphere.map(value => value / peak);
  // Extend the effective optical path of the low-angle key. The sky and its
  // solar disc still use the transmittance of the actual atmospheric column.
  return {
    transmission: atmosphere.map(value => value * limbVisibility),
    color: color.map(channel => channel ** (1 + 0.32 * golden)),
    intensity: irradiance * SUN_IRRADIANCE * cloudDim * smooth(-0.40, 0.85, elevation) *
      (1 + 0.30 * golden),
  };
}

export function diffuseSkyLight(elevation, cloudCover, storm, lunarFill, hdr) {
  const daylight = smooth(-13,15,elevation);
  const warm = smooth(-9,0,elevation)*(1-smooth(5,27,elevation));
  const clear = 1-smooth(0.32,0.78,cloudCover);
  const lowSun = clear * smooth(-6,1,elevation)*(1-smooth(7,25,elevation));
  const golden = goldenSurfaceLight(elevation, cloudCover);
  const fill = daylightFill(elevation,cloudCover);
  const ambient = [
    lerp(0.013,0.33,daylight)+warm*0.095-lowSun*0.075+lunarFill*0.026,
    lerp(0.022,0.48,daylight)+warm*0.041-lowSun*0.045+lunarFill*0.035,
    lerp(0.047,0.69,daylight)+lunarFill*0.053,
  ];
  const hazeLight = lerp(1,0.74,storm);
  // The sunset lobe comes from the view LUT during twilight. Keep this
  // undirected term for the daylight approximation.
  const fogWarm = warm * (1 - twilightAirWeight(Math.sin(elevation * Math.PI / 180)));
  // The ground contributes a diffuse bounce. At low sun the horizontal
  // surface sees mostly sky, while the wall can receive the full solar beam.
  const groundBounce = ambient.map((channel, i) => lerp(groundReflectance[i], channel * 0.42, golden));
  return {
    ambient,
    groundBounce,
    cloudAmbient: ambient.map(channel => channel*lerp(1.16,0.70,storm)),
    fogColor: [
      (lerp(0.016,0.51,daylight)+fogWarm*0.31+lunarFill*0.027)*hazeLight,
      (lerp(0.026,0.60,daylight)+fogWarm*0.115+lunarFill*0.035)*hazeLight,
      (lerp(0.051,0.71,daylight)+fogWarm*0.029+lunarFill*0.054)*hazeLight,
    ],
    hemisphereIntensity: lerp(0.44,1.15,daylight)*(hdr ? fill.hemisphereScale : 1)*(1-0.18*lowSun),
    environmentIntensity: fill.environmentIntensity * (1 - 0.38 * golden),
    fairCumulus: (0.14*smooth(0,4,elevation)+0.10*lowSun)*(1-smooth(0.16,0.42,cloudCover)),
  };
}

export function transmittanceAt(altitudeMetres, cosine, haze = 1) {
  if (!Number.isFinite(altitudeMetres) || !Number.isFinite(cosine)) return [0,0,0];
  const aerosols = Number.isFinite(haze) ? Math.max(0,haze) : 1;
  const r = EARTH_RADIUS_KM + clamp(altitudeMetres * 0.001, 0.005, 99.9);
  const b = r * clamp(cosine, -1, 1);
  const ground = b * b - r * r + EARTH_RADIUS_KM ** 2;
  if (b < 0 && ground >= 0) return [0, 0, 0];
  const end = -b + Math.sqrt(Math.max(0, b * b - r * r + AIR_TOP_KM ** 2));
  let ray = 0, mie = 0, o3 = 0;
  for (let i = 0; i < 80; i++) {
    const a = i / 80, next = (i + 1) / 80;
    const step = (next ** 2 - a ** 2) * end;
    const d = (next ** 2 + a ** 2) * end / 2;
    const h = Math.sqrt(r * r + 2 * d * b + d * d) - EARTH_RADIUS_KM;
    ray += Math.exp(-h / 8) * step;
    mie += Math.exp(-h / 1.2) * step;
    o3 += Math.max(0, 1 - Math.abs(h - 25) / 15) * step;
  }
  return rayleigh.map((coefficient, i) =>
    Math.exp(-coefficient * ray - mieExtinction * aerosols * mie - ozone[i] * o3));
}

export const ATMOSPHERE_GLSL = /* glsl */ `
const float SKY_PI = 3.14159265359;
const float SKY_EARTH = 6360.0;
const float SKY_TOP = 6460.0;
const float SKY_SOLAR = ${SKY_SOLAR_RADIANCE.toFixed(1)};
const vec3 SKY_RAYLEIGH = ${glslRGB(rayleigh)};
const vec3 SKY_OZONE = ${glslRGB(ozone)};
const float SKY_MIE_EXTINCTION = ${mieExtinction};
const float SKY_MIE_SCATTERING = ${mieScattering};
uniform float skyHaze;

float skyFar(float r, float mu, float radius) {
  float b = r * mu;
  return -b + sqrt(max(0.0, b*b - (r - radius)*(r + radius)));
}
float skyGround(float r, float mu) {
  float b = r * mu;
  float disc = b*b - (r - SKY_EARTH)*(r + SKY_EARTH);
  return b < 0.0 && disc >= 0.0 ? max(0.0, -b - sqrt(max(disc, 0.0))) : 1e6;
}
float skyHorizon(float r) {
  return -sqrt(max(0.0, (r-SKY_EARTH)*(r+SKY_EARTH))) / r;
}
float skyHeight(vec3 p) {
  // Avoid subtracting two nearly equal planetary radii at low altitude.
  return (dot(p.xz, p.xz) + (p.y-SKY_EARTH)*(p.y+SKY_EARTH)) / (length(p) + SKY_EARTH);
}
vec3 skyDensities(float height) {
  float h = max(0.0, height);
  return vec3(exp(-h / 8.0), exp(-h / 1.2), max(1.0 - abs(h - 25.0) / 15.0, 0.0));
}
vec3 skyExtinction(vec3 density) {
  return SKY_RAYLEIGH * density.x + vec3(SKY_MIE_EXTINCTION * skyHaze) * density.y + SKY_OZONE * density.z;
}
vec3 skyScatter(vec3 density) {
  return SKY_RAYLEIGH * density.x + vec3(SKY_MIE_SCATTERING * skyHaze) * density.y;
}
float skyHG(float mu, float g) {
  return (1.0 - g*g) / (4.0 * SKY_PI * pow(max(1.0 + g*g - 2.0*g*mu, 0.001), 1.5));
}
vec2 skyTransUV(float r, float mu) {
  float horizon = sqrt((SKY_TOP-SKY_EARTH)*(SKY_TOP+SKY_EARTH));
  float rho = sqrt(max(0.0, (r-SKY_EARTH)*(r+SKY_EARTH)));
  float nearD = SKY_TOP - r;
  float d = skyFar(r, mu, SKY_TOP);
  return clamp(vec2((d - nearD) / max(0.001, rho + horizon - nearD), rho / horizon), 0.0, 1.0);
}
vec3 skySunTrans(sampler2D lut, vec3 p, vec3 sun) {
  float r = clamp(length(p), SKY_EARTH + 0.005, SKY_TOP - 0.001);
  float mu = dot(normalize(p), sun);
  if (skyGround(r, mu) < 1e5) return vec3(0.0);
  return texture2D(lut, skyTransUV(r, mu)).rgb;
}
`;

export const AERIAL_GLSL = /* glsl */ `
vec2 portugalSkyAngles(vec3 direction, vec3 sun) {
  float y = clamp(direction.y, -1.0, 1.0);
  vec2 flatSun = length(sun.xz) < 0.00001 ? vec2(0.0, -1.0) : normalize(sun.xz);
  vec2 flatRay = length(direction.xz) < 0.00001 ? flatSun : normalize(direction.xz);
  float azimuth = acos(clamp(dot(flatSun, flatRay), -1.0, 1.0)) / 3.14159265;
  return vec2(azimuth, 0.5 + 0.5 * sign(y) * sqrt(abs(y)));
}
vec3 portugalSkyDecode(vec3 packedRadiance) {
  return exp2(packedRadiance * 5.0) - 1.0;
}
vec2 portugalAerialPixel(vec2 angles, float slice) {
  vec2 cell = vec2(mod(slice, 8.0), floor(slice / 8.0));
  // Address interior texel centres so hardware filtering cannot bleed between slices.
  return cell * vec2(32.0, 16.0) + 0.5 + angles * vec2(31.0, 15.0);
}
vec4 portugalSampleClearAerial(sampler2D lut, vec3 direction, vec3 sun, float distanceMetres) {
  vec2 angles = portugalSkyAngles(direction, sun);
  float intervals = ${AERIAL_INTERVALS.toFixed(1)};
  float distanceUnits = clamp(distanceMetres / ${AERIAL_RANGE_METRES.toFixed(1)}, 0.0, 1.0) * (intervals * intervals);
  float lower = floor(sqrt(distanceUnits));
  // Zero metres always transmit fully, independent of angle.
  vec2 atlasSize = vec2(textureSize(lut, 0));
  vec4 a = lower < 1.0 ? vec4(0.0, 0.0, 0.0, 1.0) : texture2D(lut, portugalAerialPixel(angles, lower) / atlasSize);
  vec4 b = texture2D(lut, portugalAerialPixel(angles, min(intervals, lower + 1.0)) / atlasSize);
  // The atlas uses quadratic spacing, but the air column starts linearly at the eye.
  float fraction = (distanceUnits - lower * lower) / (2.0 * lower + 1.0);
  return mix(vec4(portugalSkyDecode(a.rgb), a.a), vec4(portugalSkyDecode(b.rgb), b.a), fraction);
}
${RAIN_HAZE_GLSL}
vec4 portugalSampleAerial(sampler2D lut, vec3 direction, vec3 sun, float distanceMetres) {
  vec4 air = portugalSampleClearAerial(lut, direction, sun, distanceMetres);
  if (distanceMetres > ${RAIN_HAZE.start.toFixed(1)}) {
    // The first texel of the constant zero-distance slice carries rain data.
    // Unit alpha is also the zero-extinction value in the original atlas.
    vec4 rain = texelFetch(lut, ivec2(0), 0);
    if (rain.a > 0.0 && rain.a < 1.0) {
      float density = (1.0 - rain.a) * (${RAIN_HAZE.maximumExtinction} / ${RAIN_ATLAS_ALPHA_RANGE});
      float transmission = portugalRainTransmission(distanceMetres, density);
      return vec4(mix(rain.rgb, air.rgb, transmission), air.a * transmission);
    }
  }
  return air;
}
`;

export const SKY_BACKGROUND_GLSL = /* glsl */ `
vec3 portugalSkyBackground(vec3 air, float elevation, float diffuse, float night) {
  return air * diffuse + mix(vec3(0.006,0.008,0.013),vec3(0.0015,0.003,0.009),max(0.0,elevation)) * night;
}
`;

export const TWILIGHT_AIR_GLSL = /* glsl */ `
${SKY_BACKGROUND_GLSL}
vec3 portugalAerialSkyView(sampler2D lut, vec3 ray, vec3 sun) {
  const vec2 viewSize = vec2(${SKY_VIEW_SIZE.map(size => size.toFixed(1)).join(', ')});
  vec2 pixel = clamp(portugalSkyAngles(ray,sun)*viewSize,vec2(0.5),viewSize-0.5);
  pixel.y += ${AERIAL_SLICE_HEIGHT.toFixed(1)};
  return portugalSkyDecode(texture2D(lut,pixel/vec2(textureSize(lut,0))).rgb);
}
vec3 portugalSkylineRay(vec3 ray, float dip) {
  // Lift the comparison above both the geometric limb and the visible ridge.
  float elevation = min(0.9999,max(ray.y,dip)+0.0015);
  vec2 azimuth = dot(ray.xz,ray.xz) > 0.00000001 ? normalize(ray.xz) : vec2(0.0,-1.0);
  azimuth *= sqrt(1.0-elevation*elevation);
  return vec3(azimuth.x,elevation,azimuth.y);
}
vec3 portugalTwilightTerrain(vec3 surface, vec4 air, float fog, vec3 reference, float bank) {
  float transmission = air.a * (1.0-fog);
  vec3 limit = reference * mix(0.84,1.0,bank);
  vec3 scatter = min(mix(air.rgb,limit,fog), limit * (1.0-transmission));
  // Compress the remaining reflected light as it approaches the skyline.
  vec3 headroom = limit - scatter;
  vec3 lit = max(vec3(0.0),surface*transmission);
  return scatter + headroom*lit/max(vec3(0.000001),headroom+lit);
}
`;

const integration = /* glsl */ `
uniform sampler2D tTransmittance, tSkyMulti;
uniform vec3 uSunDir;
uniform float skyObserver;

vec3 skyRay(vec2 texCoord) {
  float mapped = texCoord.y * 2.0 - 1.0;
  float y = sign(mapped) * mapped * mapped;
  float azimuth = texCoord.x * SKY_PI;
  vec2 forward = length(uSunDir.xz) < 0.00001 ? vec2(0.0, -1.0) : normalize(uSunDir.xz);
  vec2 side = vec2(-forward.y, forward.x);
  vec2 xz = (cos(azimuth) * forward + sin(azimuth) * side) * sqrt(max(0.0, 1.0-y*y));
  return vec3(xz.x, y, xz.y);
}
void skyIntegratePath(vec3 ray, vec3 start, float end, out vec3 radiance, out vec3 trans) {
  float mu = dot(ray, uSunDir);
  float phaseR = 3.0 * (1.0 + mu*mu) / (16.0 * SKY_PI);
  float phaseM = mix(skyHG(mu, 0.81), skyHG(mu, -0.56), 0.20);
  trans = vec3(1.0);
  radiance = vec3(0.0);
  for (int i = 0; i < 28; i++) {
    float a = float(i) / 28.0, b = float(i + 1) / 28.0;
    float ds = (b*b - a*a) * end;
    vec3 p = start + ray * (a*a + b*b) * (0.5 * end);
    vec3 density = skyDensities(skyHeight(p));
    vec3 extinction = skyExtinction(density);
    vec3 stepTrans = exp(-extinction * ds);
    vec3 direct = skySunTrans(tTransmittance, p, uSunDir) * (
      SKY_RAYLEIGH * density.x * phaseR + SKY_MIE_SCATTERING * skyHaze * density.y * phaseM);
    vec2 uv = vec2(dot(normalize(p), uSunDir)*0.5+0.5, max(0.0, skyHeight(p))/100.0);
    vec3 multiple = texture2D(tSkyMulti, uv).rgb * skyScatter(density);
    radiance += trans * (direct + multiple) * (1.0 - stepTrans) / max(extinction, vec3(1e-6));
    trans *= stepTrans;
  }
}
vec4 skyIntegrate(vec3 ray, float cap, bool groundBounce, float illumination) {
  float r = SKY_EARTH + skyObserver;
  vec3 start = vec3(0.0, r, 0.0);
  float ground = skyGround(r, ray.y);
  float end = min(cap, min(ground, skyFar(r, ray.y, SKY_TOP)));
  vec3 radiance, trans;
  skyIntegratePath(ray, start, end, radiance, trans);
  if (groundBounce && ground < cap && ground < 1e5) {
    vec3 q = start + ray * ground;
    radiance += trans * vec3(0.10, 0.088, 0.066) * max(0.0, dot(normalize(q), uSunDir)) *
      skySunTrans(tTransmittance, q, uSunDir) / SKY_PI;
  }
  // Continue the tangent haze below the horizon, then blend into the ground ray.
  // Blending linear transport avoids turning a long, saturated path into a rim.
  float horizon = skyHorizon(r);
  float groundFade = smoothstep(0.0, groundBounce ? 0.090 : 0.035, horizon - ray.y);
  if (ground < cap && groundFade < 1.0) {
    vec2 tangent = normalize(ray.xz) * sqrt(1.0-horizon*horizon);
    vec3 hazeRay = vec3(tangent.x, horizon, tangent.y);
    float hazeEnd = min(cap, skyFar(r, hazeRay.y, SKY_TOP));
    vec3 hazeRadiance, hazeTrans;
    skyIntegratePath(hazeRay, start, hazeEnd, hazeRadiance, hazeTrans);
    radiance = mix(hazeRadiance, radiance, groundFade);
    trans = mix(hazeTrans, trans, groundFade);
  }
  vec3 encoded = log2(vec3(1.0) + SKY_SOLAR * max(radiance, vec3(0.0)) * illumination) / 5.0;
  return vec4(encoded, dot(trans, vec3(0.2126, 0.7152, 0.0722)));
}
`;

export const TRANSMITTANCE_FRAGMENT = /* glsl */ `
varying vec2 vUV;
${ATMOSPHERE_GLSL}
void main() {
  float rho = vUV.y * sqrt((SKY_TOP-SKY_EARTH)*(SKY_TOP+SKY_EARTH));
  float r = sqrt(rho*rho + SKY_EARTH*SKY_EARTH);
  float nearD = SKY_TOP-r;
  float end = mix(nearD, rho + sqrt((SKY_TOP-SKY_EARTH)*(SKY_TOP+SKY_EARTH)), vUV.x);
  float mu = clamp(((SKY_TOP-r)*(SKY_TOP+r)-end*end)/(2.0*r*max(0.001,end)), -1.0, 1.0);
  vec3 optical = vec3(0.0);
  for (int i = 0; i < 40; i++) {
    float a = float(i)/40.0, b = float(i+1)/40.0;
    float d = (a*a+b*b)*end*0.5;
    float h = ((r-SKY_EARTH)*(r+SKY_EARTH) + 2.0*r*d*mu+d*d) /
      (sqrt(max(1.0,r*r+2.0*r*d*mu+d*d))+SKY_EARTH);
    optical += skyDensities(h)*(b*b-a*a)*end;
  }
  gl_FragColor = vec4(exp(-skyExtinction(optical)), 1.0);
}
`;

export const MULTISCATTER_FRAGMENT = /* glsl */ `
varying vec2 vUV;
uniform sampler2D tTransmittance;
${ATMOSPHERE_GLSL}
void main() {
  float r = SKY_EARTH + mix(0.005, 99.9, vUV.y);
  vec3 start = vec3(0.0, r, 0.0);
  float mu = vUV.x*2.0-1.0;
  vec3 sun = vec3(sqrt(max(0.0, 1.0-mu*mu)), mu, 0.0);
  vec3 secondOrder = vec3(0.0), feedback = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    float y = (float(i)+0.5)/8.0-1.0;
    float phi = float(i)*2.39996323;
    vec3 ray = vec3(cos(phi)*sqrt(1.0-y*y), y, sin(phi)*sqrt(1.0-y*y));
    float ground = skyGround(r, y);
    float end = min(ground, skyFar(r, y, SKY_TOP));
    vec3 trans = vec3(1.0);
    for (int j = 0; j < 14; j++) {
      float a = float(j)/14.0, b = float(j+1)/14.0;
      float ds = (b*b-a*a)*end;
      vec3 p = start + ray * (a*a+b*b)*end*0.5;
      vec3 density = skyDensities(skyHeight(p));
      vec3 extinction = skyExtinction(density);
      vec3 stepTrans = exp(-extinction*ds);
      vec3 scatter = trans * skyScatter(density) * (1.0-stepTrans) / max(extinction, vec3(1e-6));
      secondOrder += scatter * skySunTrans(tTransmittance,p,sun) / (16.0*4.0*SKY_PI);
      feedback += scatter/16.0;
      trans *= stepTrans;
    }
    if (ground < 1e5) {
      vec3 p = start + ray*ground;
      secondOrder += trans * 0.14 * max(0.0, dot(normalize(p),sun)) *
        skySunTrans(tTransmittance,p,sun) / (16.0*SKY_PI);
    }
  }
  gl_FragColor = vec4(secondOrder / max(vec3(0.18), 1.0-feedback), 1.0);
}
`;

export const SKY_VIEW_FRAGMENT = /* glsl */ `
varying vec2 vUV;
${ATMOSPHERE_GLSL}
${integration}
void main() { gl_FragColor = skyIntegrate(skyRay(vUV), 1e5, true, 1.0); }
`;

export const AERIAL_FRAGMENT = /* glsl */ `
varying vec2 vUV;
uniform float skyDeckDarkening;
uniform vec4 skyRainHaze;
uniform sampler2D tSkyView;
${ATMOSPHERE_GLSL}
${integration}
void main() {
  vec2 pixel = floor(gl_FragCoord.xy);
  if (pixel.y >= ${AERIAL_SLICE_HEIGHT.toFixed(1)}) {
    // Keep the full sky-view grid and its encoded radiance in the aerial atlas.
    // The usual aerial slices and rain texel retain their pixel coordinates.
    vec2 viewPixel = min(vec2(pixel.x,pixel.y-${AERIAL_SLICE_HEIGHT.toFixed(1)}),
      vec2(${SKY_VIEW_SIZE.map(size => (size - 1).toFixed(1)).join(', ')}));
    gl_FragColor = texelFetch(tSkyView,ivec2(viewPixel),0);
    return;
  }
  if (pixel.x == 0.0 && pixel.y == 0.0) {
    gl_FragColor = vec4(skyRainHaze.rgb * step(0.000001, skyRainHaze.a),
      1.0 - skyRainHaze.a * ${RAIN_ATLAS_ALPHA_RANGE});
    return;
  }
  vec2 cell = floor(pixel / vec2(32.0,16.0));
  vec2 uv = mod(pixel, vec2(32.0,16.0)) / vec2(31.0,15.0);
  float slice = (cell.x + 8.0*cell.y)/${AERIAL_INTERVALS.toFixed(1)};
  gl_FragColor = skyIntegrate(skyRay(uv), ${(AERIAL_RANGE_METRES / 1000).toFixed(1)}*slice*slice,
    false, 1.0-skyDeckDarkening);
}
`;
