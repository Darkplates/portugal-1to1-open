import assert from 'node:assert/strict';
import { project } from '../../../shared/geo.js';
import { solarPosition } from '../../engine/solar.js';
import { equatorialToGrid, gridConvergence, lunarPosition, rotateToGrid, transformDirection } from '../astronomy.js';
import { cityLights, GALACTIC_CENTRE, GALACTIC_POLE } from '../night.js';
import { automaticWeather, coastalHumidity, weatherRegion, WEATHER_PRESETS } from '../weather.js';

const deg = Math.PI / 180;
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function galaxySites() {
  const sites = [
    { name: 'Belem-auto', lat: 38.6908, lon: -9.2146, hour: 21.5, height: 15, yaw: 0.93, pitch: 0.05, line: 0.88 },
    { name: 'Belem-clear', lat: 38.6908, lon: -9.2146, hour: 21.5, height: 15, yaw: 0.93, pitch: 0.05, line: 0.88, preset: 'clear_nortada' },
    { name: 'Alqueva-clear', lat: 38.32, lon: -7.38, hour: 23, height: 175, yaw: 0.62, pitch: 0.93, line: 0.5, preset: 'clear_nortada' },
  ];
  const profiles = sites.map(site => {
    const { lat, lon, hour, height, yaw, pitch } = site;
    const instant = Date.UTC(2026, 11, 4, 0, hour * 60);
    const convergence = gridConvergence(0, lon, lat);
    const rows = equatorialToGrid(lat, lon, instant, convergence);
    const sun = rotateToGrid(solarPosition(lat, lon, instant).direction, convergence);
    const moon = lunarPosition(lat, lon, instant, height, convergence);
    const pole = transformDirection(rows, GALACTIC_POLE);
    const centre = transformDirection(rows, GALACTIC_CENTRE);
    const celestialPole = transformDirection(rows, [0, 0, 1]);
    const [e, n] = project(0, lon, lat);
    const lights = cityLights(0, e, n);
    const preset = site.preset ?? automaticWeather(instant, weatherRegion(0, lat, lon), 0, hour);
    const weather = WEATHER_PRESETS[preset];
    const s = Math.sin(yaw), c = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const matrix = [c, 0, -s, 0, s * sp, cp, c * sp, 0, s * cp, -sp, c * cp, 0, 0, 0, 0, 1];
    const fov = Math.tan(67 * deg / 2);
    const projection = [...identity];
    projection[0] = fov * 16 / 9;
    projection[5] = fov;
    projection[14] = -1;
    return {
      ...site, instant, convergence, preset, pole, centre, sun, moon, lights, matrix, projection,
      uniforms: {
        uSunDir: sun, uMoonDir: moon.direction, skyMoonIlluminated: moon.illuminated,
        skyMoonLight: moon.lightDirection, skyMoonRadius: moon.angularRadius, skyCelestialPole: celestialPole,
        skyGalaxyPole: pole, skyGalaxyCentre: centre,
        skyCities: lights.map(({ east, south, strength, distance }) => [east, south, strength, distance / 1000]),
        skyGalaxyCityGlow: lights.reduce((sum, { strength }) => sum + strength, 0),
        skyNight: 1, skyCloudsEnabled: 1, skyObserver: height / 1000, skyCameraAltitude: height / 1000,
        skyHaze: weather.haze * (0.90 + 0.32 * coastalHumidity(0, lat, lon)),
        uFogColor: [0.016, 0.026, 0.051].map(channel => channel * (1 - 0.26 * weather.storm)),
        uFogDensity: weather.fog, uSkyFogHeight: weather.ceiling,
        skyLayerCover: [weather.stratocumulus, weather.cumulus, weather.altostratus, weather.cirrus],
        skyWeatherRain: weather.rain, skyCloudAnchor: [e / 1000, -n / 1000],
        skyCloudAmbient: [0.013, 0.022, 0.047].map(channel => channel * (1.16 - 0.46 * weather.storm)),
        skyWindDir: [-Math.sin(weather.heading * deg), Math.cos(weather.heading * deg)],
        skyLine: site.line, skyCameraMatrix: matrix, skyProjectionInverse: projection,
      },
    };
  });
  const dark = profiles[2];
  return [...profiles, {
    ...dark, name: 'Alqueva-moon-control', uniforms: {
      ...dark.uniforms, uMoonDir: [0, 1, 0], skyMoonIlluminated: 1,
    },
  }, {
    ...dark, name: 'Alqueva-twilight-control', uniforms: {
      ...dark.uniforms, uSunDir: [0, Math.sin(-12 * deg), -Math.cos(-12 * deg)],
    },
  }];
}

export function profileFragment(source) {
  const galaxy = source.match(/^    color \+= (skyGalaxy\(ray.*);$/m);
  if (!galaxy) throw new Error('Sky display no longer has a separate galaxy contribution');
  const main = source.indexOf('void main() {');
  const output = source.indexOf('  gl_FragColor =', main);
  if (main < 0 || output < 0) throw new Error('Sky display no longer has a fragment output');
  const oldStructure = source.match(/^  float structure = (.*);$/m);
  const structure = source.includes('float skyGalaxyStructure(') ? 'skyGalaxyStructure(skyGalaxyClouds(galactic))' : oldStructure?.[1];
  if (!structure) throw new Error('Sky display no longer has a measurable galaxy texture');
  return source.slice(0, main) + /* glsl */ `
uniform float skyLine;
float skyProbeY(vec3 rgb) { return dot(rgb,vec3(0.2126,0.7152,0.0722)); }
float skyProbeStructure(vec3 galactic) { return ${structure}; }
vec4 skyProbeGradient(float x) {
  float longitude = 6.283185307*x;
  float latitude = 0.21*(fract(x*271.0)-0.5);
  vec3 ray = vec3(cos(longitude)*cos(latitude),sin(longitude)*cos(latitude),sin(latitude));
  vec3 east = vec3(-sin(longitude),cos(longitude),0.0);
  vec3 north = cross(ray,east);
  float delta = 0.001;
  float dx = skyProbeStructure(normalize(ray+east*delta))-skyProbeStructure(normalize(ray-east*delta));
  float dy = skyProbeStructure(normalize(ray+north*delta))-skyProbeStructure(normalize(ray-north*delta));
  return vec4(vec2(dx,dy)/(2.0*delta),x,1.0);
}
` + source.slice(main, output)
    .replaceAll('vUV', 'probeUV')
    .replace('void main() {', /* glsl */ `void main() {
  if (vUV.y >= 0.75) {
    gl_FragColor = skyProbeGradient(vUV.x);
    return;
  }
  vec2 probeUV = vec2(vUV.x,skyLine);`)
    .replace('  float city =', '  vec3 base = color-air.rgb;\n  vec3 gal = vec3(0.0);\n  float city =')
    .replace('  if (skyReflection', '  vec3 noGalaxy = color;\n  if (skyReflection')
    .replace(galaxy[0], `    gal = ${galaxy[1]};\n    color += gal;`)
    .replace('    color += (skySunDisk(refinedRay) + skyMoonDisk(ray)*air.a)*above;',
      '    vec3 discs = (skySunDisk(refinedRay) + skyMoonDisk(ray)*air.a)*above;\n    color += discs; noGalaxy += discs;')
    .replace('  }\n  if (skyCloudsEnabled', '    noGalaxy = color;\n  }\n  if (skyCloudsEnabled')
    .replace('  if (skyCloudsEnabled', `  vec3 cityLight = vec3(0.115,0.043,0.013)*city;
  vec3 lunarAndSolar = color-air.rgb-base-cityLight-gal;
  vec3 cloudLight = vec3(0.0), other = vec3(0.0);
  float cloudT = 1.0;
  if (skyCloudsEnabled`)
    .replace('    color = color*(1.0-cloud.a) + cloud.rgb;',
      '    cloudLight = cloud.rgb; cloudT = 1.0-cloud.a;\n    color = color*cloudT + cloudLight;\n    noGalaxy = noGalaxy*cloudT + cloudLight;\n    vec3 withCloud = color;')
    .replace('  }\n  vec3 eye =', '    other = color-withCloud; noGalaxy += other;\n  }\n  vec3 eye =')
    .replace('  color = mix(color,uFogColor,haze*(0.86-0.48*smoothstep(0.0,0.35,ray.y)));', /* glsl */ `
  float fogMix = haze*(0.86-0.48*smoothstep(0.0,0.35,ray.y));
  float fogT = 1.0-fogMix;
  float clear = cloudT*fogT;
  color = mix(color,uFogColor,fogMix);
  noGalaxy = mix(noGalaxy,uFogColor,fogMix);
  if (vUV.y < 0.25) {
    gl_FragColor = vec4(skyProbeY(base),skyProbeY(air.rgb),skyProbeY(cityLight),skyProbeY(lunarAndSolar))*clear;
  } else if (vUV.y < 0.5) {
    gl_FragColor = vec4(skyProbeY(gal)*clear,skyProbeY(cloudLight)*fogT,skyProbeY(other)*fogT,skyProbeY(uFogColor)*fogMix);
  } else {
    gl_FragColor = vec4(skyProbeY(color),skyProbeY(noGalaxy),dot(ray,skyGalaxyPole),ray.y);
  }
}`);
}

export const profileWidth = 1024;
const channelNames = ['night', 'air', 'city', 'discs+moon', 'galaxy', 'clouds', 'shafts+rainbow', 'fog', 'total', 'noGalaxy'];
const rms = values => Math.sqrt(dot(values, values) / values.length);

// Zero means equal gradient energy in every direction. One means a single preferred direction.
function anisotropy(gradients) {
  let xx = 0, yy = 0, xy = 0;
  for (const [x, y] of gradients) {
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  return Math.hypot(xx - yy, 2 * xy) / (xx + yy);
}

export function describeProfile(data, printTable) {
  const channel = (x, i) => data[(Math.floor(i / 4) * profileWidth + x) * 4 + i % 4];
  const columns = Array.from({ length: profileWidth }, (_, x) => x);
  const inBand = x => Math.abs(channel(x, 10)) < 0.105;
  const crosses = columns.filter(x => x >= 4 && x < profileWidth - 4 && inBand(x));
  const samples = crosses.filter((_, i) => i % 20 === 0);
  const decimals = x => +x.toExponential(3);
  if (printTable) console.table(samples.map(x => ({
    x: decimals((x + 0.5) / profileWidth),
    ...Object.fromEntries(channelNames.map((name, i) => [name, decimals(channel(x, i))])),
  })));
  const roughness = channelNames.map((_, i) =>
    rms(crosses.map(x => channel(x - 4, i) - 2 * channel(x, i) + channel(x + 4, i))));
  const peak = Math.max(...crosses.map(x => channel(x, 4)));
  const contrast = Math.max(...crosses.map(x => channel(x, 4) / channel(x, 9)));
  assert.ok(crosses.length, 'The measurement line crosses the Milky Way');
  for (const x of crosses) {
    const terms = channelNames.slice(0, 8).reduce((sum, _, i) => sum + channel(x, i), 0);
    const total = channel(x, 8), withoutGalaxy = channel(x, 9), galaxy = channel(x, 4);
    assert.ok(Math.abs(total - terms) <= 1e-6, 'The terms sum to the final luminance');
    assert.ok(Math.abs(total - withoutGalaxy - galaxy) <= 1e-6, 'The ablation removes only the Milky Way');
  }
  const gradients = columns.map(x => [channel(x, 12), channel(x, 13)]);
  const worstSector = Math.max(...Array.from({ length: 8 }, (_, i) =>
    anisotropy(gradients.slice(i * profileWidth / 8, (i + 1) * profileWidth / 8))));
  return {
    peak, contrast, anisotropy: anisotropy(gradients), worstSector,
    roughness: Object.fromEntries(channelNames.map((name, i) => [name, roughness[i]])),
  };
}

export function checkGalaxyProfiles(results) {
  const [before, after] = results.get('Belem-auto');
  const [, city] = results.get('Belem-clear');
  const [, dark] = results.get('Alqueva-clear');
  const [, moon] = results.get('Alqueva-moon-control');
  const [, twilight] = results.get('Alqueva-twilight-control');
  assert.ok(before.roughness.noGalaxy < before.roughness.total / 100, 'Ablation isolates the old streaks');
  assert.ok(after.roughness.total < before.roughness.total / 100, 'Belém loses its rapid luminance variation');
  assert.ok(after.anisotropy < 0.20 && after.worstSector < 0.55, 'Galactic texture gradient is near isotropic');
  assert.ok(dark.roughness.galaxy / dark.peak < 0.025, 'Dark sky has no fine-scale streaks');
  assert.ok(city.contrast < 0.05 && after.contrast < 0.01, 'The band is faint over Belém');
  assert.ok(dark.contrast > 0.4 && city.peak < dark.peak * 0.05, 'The dark-site band is distinctly brighter');
  assert.ok(moon.peak < dark.peak * 0.15 && twilight.peak < dark.peak * 0.25, 'Moonlight and twilight wash out the band');
}
