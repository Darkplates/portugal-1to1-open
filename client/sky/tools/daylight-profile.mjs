import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ATMOSPHERE_GLSL, diffuseSkyLight, solarLightAt } from '../atmosphere.js';
import { CLOUD_LIGHT_GLSL, SCREEN_VERTEX } from '../clouds.js';
import { SKY_FRAGMENT } from '../display.js';
import { localTimeToUtc, solarPosition } from '../../engine/solar.js';
import { createWeather } from '../weather.js';
import { BLOOM_DOWN, BLOOM_UP, DISPLAY, EXPOSURE, FILMIC_GLSL, FULLSCREEN_VERTEX, METER, METER_REDUCE } from '../../render/shaders.js';
import { skySite } from './horizon-profile.mjs';

const width = 512;
const probeRay = /* glsl */ `
vec3 daylightProbeRay(vec2 uv) {
  vec3 forward = normalize(vec3(uSunDir.x,0.0,uSunDir.z));
  vec3 side = vec3(-forward.z,0.0,forward.x);
  int row = int(gl_FragCoord.y)/2;
  if (row == 0) {
    float angle = radians(12.0)*uv.x;
    return uSunDir*cos(angle)+side*sin(angle);
  }
  if (row == 1) return vec3(0.0,1.0,0.0);
  float elevation = radians(row == 2 ? 1.0 : row == 3 ? 0.8 : row == 4 ? 12.0 : row == 5 ? 32.0 : 12.0);
  vec3 direction = row == 2 ? side : row == 4 || row == 5 ? -forward : forward;
  return direction*cos(elevation)+vec3(0.0,sin(elevation),0.0);
}
`;

export function daylightSky(source = SKY_FRAGMENT) {
  return source.replace('void main() {', `${probeRay}\nvoid main() {`)
    .replace('vec3 ray = skyWorldRay(vUV);', 'vec3 ray = daylightProbeRay(vUV);');
}

export const daylightPairs = {
  daylightSky: [SCREEN_VERTEX, daylightSky()],
  daylightCloud: [SCREEN_VERTEX, /* glsl */ `
    ${ATMOSPHERE_GLSL}
    ${CLOUD_LIGHT_GLSL}
    uniform sampler2D tTransmittance;
    uniform vec3 uSunDir, skyCloudAmbient;
    void main() {
      int column = int(gl_FragCoord.x);
      bool top = column == 0;
      float height = top ? 2.4 : 1.1;
      float lightDepth = column < 2 ? 0.32 : 3.6;
      float wet = column == 3 ? 1.0 : 0.0;
      vec3 sunlight = skySunTrans(tTransmittance,vec3(0.0,SKY_EARTH+height,0.0),uSunDir)*3.2;
      gl_FragColor = vec4(cloudLighting(skyCloudAmbient,sunlight,0.68,lightDepth,
        top ? 0.15 : 2.30,0.18,0.0,wet),1.0);
    }
  `],
  lookInput: [FULLSCREEN_VERTEX, /* glsl */ `
    in vec2 vUv;
    out vec4 fragColor;
    uniform vec2 uSize;
    void main() {
      vec2 pixel = (vUv-0.5)*uSize;
      float radius = 0.0035*uSize.y;
      float disc = 1.0-smoothstep(radius-1.0,radius+1.0,length(pixel));
      fragColor = vec4(vec3(0.16,0.20,0.33)+vec3(47.0,22.0,6.0)*disc,1.0);
    }
  `],
  lookBloomDown: [FULLSCREEN_VERTEX, BLOOM_DOWN],
  lookBloomUp: [FULLSCREEN_VERTEX, BLOOM_UP],
  lookMeter: [FULLSCREEN_VERTEX, METER],
  lookReduce: [FULLSCREEN_VERTEX, METER_REDUCE],
  lookCurve: [FULLSCREEN_VERTEX, /* glsl */ `
    out vec4 fragColor;
    const vec3 luma = vec3(0.2126,0.7152,0.0722);
    ${FILMIC_GLSL}
    void main() {
      const float neutral[6] = float[6](0.0,0.09,0.18,0.36,2.0,16.0);
      int swatch = int(gl_FragCoord.x);
      vec3 color = swatch < 6 ? vec3(neutral[swatch]) : vec3(8.0,2.0,0.4);
      fragColor = vec4(portugalFilmic(color),1.0);
    }
  `],
  lookExposure: [FULLSCREEN_VERTEX, EXPOSURE],
  // The standalone harness exercises tone code 3 at daytime. These paths
  // normally come from Three and are outside the isolated GLSL test.
  lookPost: [FULLSCREEN_VERTEX, DISPLAY.replace('#include <tonemapping_pars_fragment>', `
    vec3 AgXToneMapping(vec3 color) { return color; }
    vec3 ACESFilmicToneMapping(vec3 color) { return color; }
  `)],
};

export function daylightSites(legacyTransmission) {
  return [
    ['Marinha noon', 0, 37.088, -8.411, 70, -1.2, 0.20, 13, 6, 21, 'levante'],
    ['Lisbon golden hour', 0, 38.7104, -9.1310, 110, 1.08, 0.04, 20.725],
    ['Lisbon sunset', 0, 38.7104, -9.1310, 110, 1.01, 0.02, 21.20],
    ['Lisbon blue hour', 0, 38.7104, -9.1310, 110, 1, -0.04, 21.50],
    ['Lisbon Atlantic front', 0, 38.7104, -9.1310, 110, 1.08, 0.04, 20.725, 6, 21, 'atlantic_front'],
  ].map(spec => {
    const site = skySite(spec);
    const solar = solarPosition(spec[2], spec[3], localTimeToUtc('2026-06-21', spec[7], 'Europe/Lisbon'));
    const weather = createWeather({ initial: site.preset }).getState();
    const { geometricElevation, elevation } = solar;
    const { skyHaze } = site.uniforms;
    site.uniforms.uCloudCover = weather.cloudCover;
    site.uniforms.skySolarTransmission = solarLightAt(spec[4], geometricElevation, elevation,
      skyHaze, weather.cloudCover).transmission;
    if (legacyTransmission) {
      site.uniforms.oldCloudAmbient = site.uniforms.skyCloudAmbient;
      site.uniforms.oldFogColor = site.uniforms.uFogColor;
      site.uniforms.oldLayerCover = site.uniforms.skyLayerCover;
      const cosine = Math.sin(geometricElevation * Math.PI / 180);
      const t = Math.max(0, Math.min(1, elevation + 0.88));
      site.uniforms.oldSolarTransmission = legacyTransmission(spec[4], elevation > -0.88 ? Math.max(0, cosine) : cosine,
        skyHaze).map(value => value * t * t * (3 - 2 * t));
    }
    const moonUp = Math.min(1, Math.max(0, site.uniforms.uMoonDir[1] / 0.4));
    const lunarFill = site.uniforms.skyMoonIlluminated * moonUp**2 * (3 - 2*moonUp) * site.uniforms.skyNight;
    const fill = diffuseSkyLight(elevation, weather.cloudCover, weather.storm, lunarFill, true);
    site.uniforms.skyCloudAmbient = fill.cloudAmbient;
    site.uniforms.uFogColor = fill.fogColor;
    site.uniforms.skyLayerCover = [weather.stratocumulus, weather.cumulus + fill.fairCumulus,
      weather.altostratus, weather.cirrus];
    return site;
  });
}

const luminance = ([r, g, b]) => 0.2126*r + 0.7152*g + 0.0722*b;

export function daylightReport(directory, sites, baseline) {
  const sample = (file, length, x, y = 0) => {
    const offset = (y * length + x) * 16;
    return [0, 4, 8].map(channel => file.readFloatLE(offset + channel));
  };
  const results = [];
  for (const [i, site] of sites.entries()) {
    for (const variant of baseline ? ['Before', ''] : ['']) {
      const file = readFileSync(join(directory, `daylight${variant}-${i}.bin`));
      const values = {};
      for (const [label, row, x = 0] of [
        ['disc', 0], ['aureole', 0, 170], ['farAureole', 0, 510], ['zenith', 1], ['horizon', 2],
        ['solarHorizon', 3], ['antiSolar', 4], ['upperOpposite', 5], ['aboveSun', 6],
      ]) values[label] = sample(file, width, x, row*2);
      console.log(site.name, variant || 'Current', JSON.stringify(values, (_key, value) =>
        typeof value === 'number' ? Number(value.toFixed(5)) : value));
      if (!variant) results.push(values);
    }
  }
  const [day, gold, sunset, blue, rain] = results;
  const clouds = [0, 1].map(i => {
    const file = readFileSync(join(directory, `daylightCloud-${i}.bin`));
    return [0, 1, 2, 3].map(x => sample(file, 4, x));
  });
  console.log('Cloud top, lit base, shadow base, wet shadow base:', JSON.stringify(clouds));
  const post = readFileSync(join(directory, 'lookPost.bin'));
  const centre = 1280;
  const delta = x => luminance(sample(post, 2560, centre+x, 1)) - luminance(sample(post, 2560, centre+x, 0));
  const differences = Array.from({ length: 128 }, (_, x) => delta(x));
  const radius = differences.findLastIndex(value => value >= 0.01);
  const edge = delta(200);
  const tone = readFileSync(join(directory, 'lookCurve.bin'));
  const ramp = Array.from({ length: 6 }, (_, x) => sample(tone, 7, x)[0]);
  const highlight = sample(tone, 7, 6);
  console.log(`Filmic display bloom radius above 1% delta: ${radius} px, far-field delta ${edge.toFixed(4)}`);
  console.log('Filmic neutral ramp and warm HDR shoulder:', ramp, highlight);
  assert.ok(day.zenith[2] > day.zenith[0]*2 && day.zenith[2] > day.zenith[1]*1.3, 'blue noon zenith');
  assert.ok(luminance(day.horizon)/luminance(day.zenith) > 1.4, 'day horizon brighter than zenith');
  assert.ok(gold.disc[0] > 28 && gold.aureole[0] > gold.farAureole[0]*1.4, 'HDR sun with a broad warm aureole');
  assert.ok(gold.solarHorizon[0] > gold.solarHorizon[2]*2, 'warm gold-hour horizon');
  assert.ok(sunset.solarHorizon[0] > sunset.solarHorizon[2]*1.3, 'warm sunset horizon');
  assert.ok(sunset.upperOpposite[0] > sunset.upperOpposite[1]*1.4 &&
    sunset.upperOpposite[2] > sunset.upperOpposite[1]*1.4, 'violet above the antisolar horizon at sunset');
  assert.ok(blue.upperOpposite[2] > blue.upperOpposite[0]*1.4, 'blue hour above the opposite horizon');
  assert.ok(rain.disc[0] < gold.disc[0]*0.85, 'wet air attenuates the direct solar disc');
  assert.ok(luminance(clouds[0][0])/luminance(clouds[0][2]) > 1.8, 'day cloud top-to-base contrast');
  assert.ok(clouds[1][1][0] > clouds[1][1][2], 'low sunlight warms a lit cloud underside');
  assert.ok(luminance(clouds[0][3]) < luminance(clouds[0][2]), 'rain reduces cloud interior fill');
  assert.ok(radius >= 10 && radius <= 65 && Math.abs(edge) < 0.015, 'localized extended bloom');
  assert.ok(ramp[0] === 0 && ramp.every((value, i) => i === 0 || value > ramp[i-1]) && ramp[5] < 0.98,
    'monotonic neutral scale with highlight headroom');
  assert.ok((ramp[3] - ramp[1]) / (0.36 - 0.09) > 0.9, 'strong midtone contrast');
  assert.ok(highlight[0] < 1 && highlight[0] > highlight[1] && highlight[1] > highlight[2],
    'highlight shoulder retains warm hue');
  console.log('Daylight and filmic checks passed');
}
