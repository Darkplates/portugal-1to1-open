import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync,
  writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zoneForLonLat } from '../../../shared/geo.js';
import { localTimeToUtc, timeZoneFor } from '../../engine/solar.js';
import { patchMaterial, aerialPerspectiveGLSL, cloudShadowGLSL, fogGLSL } from '../../sky/chunks.js';
import { AERIAL_FRAGMENT, MULTISCATTER_FRAGMENT, SKY_VIEW_FRAGMENT, TRANSMITTANCE_FRAGMENT } from '../../sky/atmosphere.js';
import { SKY_FRAGMENT } from '../../sky/display.js';
import { createCoastalPlatformMaterial, createTerrainMaterial } from '../../ground/materials.js';
import { WATER_FRAGMENT, WATER_VERTEX } from '../../ground/water-material.js';
import { createLandscapeMaterial } from '../../landscape/materials.js';
import { makeGrid, QUALITY } from '../grid.js';
import { seaHorizonColourGLSL, seaHorizonGLSL } from '../horizon.js';
import { marineFloorFragment, marineFloorGrid, marineFloorVertex, MARINE_FLOOR_Z } from '../marine-floor.js';
import * as shaders from '../shaders.js';
import { surfFoamGLSL } from '../surf-foam.js';
import { createSwashMaterial } from '../swash.js';
import { measureSurface } from './surface-artefacts.mjs';
import { baselineOpenSeaFragment, checkOpenSeaFoam, checkOpenSeaGuards, checkOpenSeaSurface, OPEN_SEA_BASELINE,
  openSeaFoamProbeFragment, openSeaProbeFragment } from './open-sea-probe.mjs';
import { checkDuskWater, checkShoreLight, duskWaterSites, readDuskWater, readShoreLight, shoreLightFragment,
  shoreLightSites } from './shore-light-probe.mjs';
import { reportSeaEdge, seaEdgeFoamFragment, seaEdgeReadback, seaEdgeSites } from './sea-edge-probe.mjs';
import { harbourFragment, harbourSites, opticsFragment, opticsVertex, reportSmallWaters,
  SMALL_WATER_BASELINE } from './small-water-probe.mjs';
import { MARINA_BASELINE, marinaProbeFragment, marinaSites, reportMarinas } from './marina-probe.mjs';
import { harbourWeatherFragment, harbourWeatherSites, reportHarbourWeather } from './harbour-weather-probe.mjs';
import { foamPattern } from '../pattern.js';
import { foamReplayFragment, foamReplaySites, reportFoamMasks, reportFoamReplay, writeFoamMasks } from './swash-foam-probe.mjs';
import { eyeMarinaSites, reportMarinaColumns } from './marina-eye-probe.mjs';
import { marinaLightsGLSL } from '../marina-lights.js';
import { reportW295, w295Fragment, w295Sites } from './w295-probe.mjs';
import { SMALL_RIVER_FRAGMENT, SMALL_RIVER_VERTEX } from '../small-river-material.js';
import { checkWhitecaps, checkWindStreaks, whitecapFragment, WHITECAP_LEVELS, windStreakFragment } from './wind-streak-probe.mjs';
import { COAST_FIXTURE_FOV, depthBenchmarkSites, fozBenchmarkSites, oceanModules, surfaceProbeSites,
  wave8Sites, wave9Sites, wave11Sites, wave12Sites, wave14Sites, wave19Sites, wave20Sites,
  writeFixtures, stormSites, spraySites, measureStormUpdate } from './benchmark-fixture.mjs';

const wave7 = process.argv.includes('--wave7');
const depthBenchmark = process.argv.includes('--depth-benchmark');
const floorBenchmark = process.argv.includes('--marine-floor-benchmark');
const wave8 = process.argv.find(arg => arg === '--wave8' || arg.startsWith('--wave8='));
const wave9 = process.argv.find(arg => arg === '--wave9' || arg.startsWith('--wave9='));
const wave11 = process.argv.find(arg => arg === '--wave11' || arg.startsWith('--wave11='));
const wave12 = process.argv.find(arg => arg === '--wave12' || arg.startsWith('--wave12='));
const wave14 = process.argv.includes('--wave14');
const wave19 = process.argv.includes('--wave19');
const wave20 = process.argv.includes('--wave20');
const wave30Spray = process.argv.includes('--wave30-w194');
const wave30ShoreLight = process.argv.includes('--wave30-w199');
const duskWater = process.argv.find(arg => arg === '--wave30-w212' || arg.startsWith('--wave30-w212='));
const duskFilter = duskWater?.split('=')[1];
const wave30SeaEdge = process.argv.includes('--wave30-w203');
const smallWaters = process.argv.includes('--wave30-w227');
const marinaProbe = process.argv.find(arg => arg === '--wave30-w254' || arg.startsWith('--wave30-w254='));
const marinaFilter = marinaProbe?.split('=')[1];
const marinaColumns = process.argv.find(arg => arg === '--wave30-w281' || arg.startsWith('--wave30-w281='));
const columnFilter = marinaColumns?.split('=')[1]?.split(',');
const enclosedProbe = process.argv.find(arg => arg === '--wave30-w280' || arg.startsWith('--wave30-w280='));
const enclosedFilter = enclosedProbe?.split('=')[1]?.split(',');
const openSeaProbe = process.argv.find(arg => arg === '--wave30-w282' || arg.startsWith('--wave30-w282='));
const openSeaFilter = openSeaProbe?.split('=')[1]?.split(',');
const w295 = process.argv.includes('--wave30-w295');
const w299 = process.argv.includes('--wave30-w299');
const harbourWeather = process.argv.find(arg => arg === '--wave30-w314' || arg.startsWith('--wave30-w314='));
const waterWeather = process.argv.includes('--wave40-w338');
const rockWash = process.argv.includes('--wave40-w328');
const swashFoam = rockWash || process.argv.includes('--wave30-w315');
const swashFoamMasks = swashFoam || process.argv.includes('--swash-foam-masks');
const wave30 = waterWeather || wave30Spray || wave30ShoreLight || duskWater || wave30SeaEdge || smallWaters || marinaProbe || enclosedProbe ||
  openSeaProbe || marinaColumns || w295 || w299 || harbourWeather || swashFoam || process.argv.includes('--wave30');
const windStreaksOnly = process.argv.includes('--wind-streaks-only') || (swashFoamMasks && !swashFoam);
const artefactsOnly = wave20 && !process.argv.includes('--smoke');
const stormOnly = wave30 && !process.argv.includes('--smoke');
const coverage = process.argv.includes('--coverage');
const surf = process.argv.includes('--surf');
const surfOnly = process.argv.includes('--surf-only');
const estuaryProbe = wave11 || wave9 || wave8;
const surfaceProbe = wave20 || wave19 || wave14 || wave12 || estuaryProbe || process.argv.includes('--surface-probe');
const benchmark = wave7 || depthBenchmark || floorBenchmark || surfaceProbe || wave30 || process.argv.includes('--benchmark');
const angle = process.argv.slice(2).find(arg => !arg.startsWith('--')) ??
  join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const sprayCameras = process.argv.includes('--wave30-w194-cameras');
if (sprayCameras || process.argv.includes('--wave30-cameras')) {
  const shots = Object.entries(sprayCameras ? spraySites() : stormSites()).map(
    ([name, { lat, lon, height, yaw, pitch, time, civilDate, date, weather, wait = 35 }]) =>
      ({ name, lat, lon, h: height, yaw, pitch, time, date: civilDate ?? date.toISOString().slice(0, 10), weather, wait, mode: 'fly' }));
  console.log(JSON.stringify(shots, null, 2));
  process.exit(0);
}
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: pass the path to installed Windows ANGLE DLLs');
  process.exit(0);
}
if ((wave20 && !existsSync('data/tiles-v8/manifest.json')) || (wave30 && !existsSync('data/tiles-v10/manifest.json'))) {
  console.log('SKIP: the coastal render needs its local tile bake');
  process.exit(0);
}
function enclosedSites() {
  const cameras = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/wave29-W280.json', import.meta.url), 'utf8'));
  return Object.fromEntries(cameras.filter(({ name }) => !enclosedFilter || enclosedFilter.includes(name)).map(camera => {
    const zone = zoneForLonLat(camera.lon, camera.lat);
    const date = localTimeToUtc(camera.date, camera.time, timeZoneFor(zone));
    return [camera.name, { ...camera, zone, height: camera.h, date, stormProbe: true,
      marinaProbe: camera.name.includes('-marina-') }];
  }));
}
function openSeaSites() {
  const cameras = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/wave29-W282.json', import.meta.url), 'utf8'));
  const oldDefects = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/wave30-old-defects.json', import.meta.url), 'utf8'));
  const controls = oldDefects.filter(({ name }) => ['d07-foz-dusk', 'd26-d32-sagres', 'd32-fanal'].includes(name));
  const sites = [...cameras, ...controls].map(camera => {
    const zone = zoneForLonLat(camera.lon, camera.lat);
    const date = localTimeToUtc(camera.date, camera.time, timeZoneFor(zone));
    const inspect = camera.name === 'sao-jorge-faja-santo-cristo-low';
    return [camera.name, { ...camera, zone, height: camera.h, date, weather: camera.weather ?? 'clear_nortada',
      stormProbe: true, shoreLightProbe: inspect, openSeaProbe: inspect }];
  });
  const marinas = marinaSites();
  const all = { ...stormSites(), ...marinas, ...Object.fromEntries(sites) };
  const selected = openSeaFilter ?? [...sites.map(([name]) => name), 'nazare-praia-norte-storm', 'marinha',
    ...Object.keys(marinas).filter(name => /-(marina|harbour|dock)-/.test(name))];
  return Object.fromEntries(selected.map(name => {
    assert.ok(all[name], `Unknown W282 camera: ${name}`);
    const site = all[name];
    return [name, { ...site, shoreLightProbe: true, openSeaGuard: !site.openSeaProbe }];
  }));
}
function marinaColumnSites() {
  const nightAerials = Object.entries(marinaSites()).filter(([name]) => /-(marina|harbour|dock)-night$/.test(name));
  const all = { ...eyeMarinaSites(), ...Object.fromEntries(nightAerials) };
  return Object.fromEntries((columnFilter ?? Object.keys(all)).map(id => {
    assert.ok(all[id], 'Unknown W281 camera: ' + id);
    return [id, all[id]];
  }));
}
const w299Site = { lat: 39.21639, lon: -7.78472, height: 188, yaw: 2.8, pitch: -0.45, zone: 0,
  date: localTimeToUtc('2026-06-21', 15, timeZoneFor(0)), weather: 'clear_nortada',
  inland: true, smallRiver: true, shoreLightProbe: true, stormProbe: true };
function weatherSites() {
  const cameras = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/sky-weather-w86.json', import.meta.url)));
  const sites = {};
  for (const shot of cameras) {
    if (!['p-front-14', 's-lisbon-front', 's-nazare-storm', 's-douro-mist'].includes(shot.name)) continue;
    const site = { ...shot, zone: 0, height: shot.eye, stormProbe: true,
      date: localTimeToUtc(shot.date ?? '2026-06-21', shot.time, timeZoneFor(0)) };
    if (shot.name === 's-douro-mist') {
      site.inland = true;
      site.fogBase = 75;
    }
    sites[shot.name] = site;
    if (shot.name !== 's-nazare-storm') sites[shot.name + '-clear'] = {
      ...site, weather: 'clear_nortada', fogBase: 0,
    };
  }
  assert.equal(Object.keys(sites).length, 7);
  return sites;
}
const wave30Sites = waterWeather ? weatherSites() : swashFoam ? foamReplaySites(rockWash) : harbourWeather ? harbourWeatherSites(harbourWeather.split('=')[1]) :
  w299 ? { 'vf-air-close': w299Site } : w295 ? w295Sites() : marinaColumns ? marinaColumnSites() : openSeaProbe ? openSeaSites() : enclosedProbe ? enclosedSites() : marinaProbe ? Object.fromEntries(Object.entries(marinaSites())
  .filter(([id]) => !marinaFilter || id === marinaFilter)) : duskWater ? Object.fromEntries(Object.entries(duskWaterSites())
  .filter(([id]) => !duskFilter || id === duskFilter)) : smallWaters ? harbourSites() : wave30SeaEdge ? seaEdgeSites() : wave30ShoreLight ? shoreLightSites() :
  wave30 ? (wave30Spray ? spraySites() : stormSites()) : null;
if (duskFilter && !Object.keys(wave30Sites).length) throw new Error('Unknown W212 control: ' + duskFilter);
if (marinaFilter && !Object.keys(wave30Sites).length) throw new Error('Unknown W254 control: ' + marinaFilter);
if (harbourWeather && !Object.keys(wave30Sites).length) throw new Error('No W314 cameras match ' + harbourWeather.split('=')[1]);
if (enclosedFilter && Object.keys(wave30Sites).length !== enclosedFilter.length) {
  throw new Error('Unknown W280 camera in ' + enclosedFilter.join(', '));
}

const wave9Tiles = existsSync('data/tiles-v7/manifest.json') ? 'data/tiles-v7' : 'data/tiles-v6';
const vPrefix = `#version 300 es
precision highp float;
precision highp int;
#define varying out
#define attribute in
in vec3 position, normal;
in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform vec3 cameraPosition;
`;
const fPrefix = `#version 300 es
precision highp float;
precision highp int;
#define varying in
#define texture2D texture
out vec4 smokeOutput;
#define gl_FragColor smokeOutput
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
`;
const includes = {
  logdepthbuf_pars_vertex: '#ifdef USE_LOGDEPTHBUF\nout float vSmokeDepth;\n#endif',
  logdepthbuf_vertex: '#ifdef USE_LOGDEPTHBUF\nvSmokeDepth = 1.0 + gl_Position.w;\n#endif',
  logdepthbuf_pars_fragment: '#ifdef USE_LOGDEPTHBUF\nin float vSmokeDepth;\nconst float logDepthBufFC = 0.082;\n#endif',
  logdepthbuf_fragment: '#ifdef USE_LOGDEPTHBUF\ngl_FragDepth = log2(max(1e-6, vSmokeDepth)) * logDepthBufFC * 0.5;\n#endif',
  begin_vertex: 'vec3 transformed = position;',
  roughnessmap_fragment: 'float roughnessFactor = 0.92;',
  opaque_fragment: 'gl_FragColor = vec4(outgoingLight, 1.0);',
};
const assembled = source => source.replace(/#include <(\w+)>/g, (_, key) => includes[key] ?? '');
const atmosphere = [aerialPerspectiveGLSL, fogGLSL, cloudShadowGLSL].join('\n');

function probeFragment(shader) {
  const suppressFoam = shader.includes('float shoreLace') ? 'foam = 0.0; shoreLace = 0.0;' : 'foam = 0.0;';
  const switches = [
    ['if (occupancy < 0.5) discard;', 'if (occupancy < 0.5 && oProbeTerm != 1) discard;'],
    ['region.x = seaEstuary(region.x, coast.w);',
      'if (oProbeTerm == 2) coast.xyz = vec3(LIMIT_SHORE, 0.12, 0.0);\n' +
      '  if (oProbeTerm == 3) { coast.w = 0.0; region = vec4(0.0, 0.0, region.z, 0.0); }\n' +
      '  region.x = seaEstuary(region.x, coast.w);'],
    ['float wind = smoothstep', 'if (oProbeTerm == 4) { depth = DEEP_WATER; opticalDepth = DEEP_WATER; }\n  float wind = smoothstep'],
    ['float den = (nh * nh * (a2 - 1.0) + 1.0);', 'if (oProbeTerm == 6) a2 = 0.01;\n  float den = (nh * nh * (a2 - 1.0) + 1.0);'],
    ['detail *= 1.0 - shelter * 0.9;', 'detail *= oProbeTerm == 11 ? 0.0 : 1.0 - shelter * 0.9;'],
    ['float sunReach = cloudLight(surface);', 'float sunReach = oProbeTerm == 12 ? 1.0 : cloudLight(surface);'],
    ['vec3 color = mix(body, reflection, fresnel)', `if (oProbeTerm == 5) { ${suppressFoam} }\n` +
      '  if (oProbeTerm == 7) reflection = skyReflection = ambient * 0.62;\n' +
      '  if (oProbeTerm == 8) body = deep * (ambient * 0.85 + vec3(0.24 + 0.55 * day * sunReach));\n' +
      '  vec3 color = mix(body, reflection, fresnel)'],
    ['vec2 tidal = oPreset < 0.0', 'vec2 tidal = oProbeTerm == 3 ? vec2(0.0) : oPreset < 0.0'],
    ['#include <tonemapping_fragment>', 'if (oProbeTerm == 9) gl_FragColor.rgb = color;\n' +
      '  if (oProbeTerm == 10) gl_FragColor.rgb = below ? vec3(1.0, 0.0, 1.0) : vec3(0.1, 0.3, 0.5);\n' +
      '  if (oProbeTerm == 13) gl_FragColor.rgb = vec3(opticalDepth / DEEP_WATER, shore / LIMIT_SHORE, coast.z);\n' +
      '  #include <tonemapping_fragment>'],
  ];
  for (const [needle, replacement] of switches) {
    if (!shader.includes(needle)) throw new Error(`Stale ocean probe anchor: ${needle}`);
    shader = shader.replace(needle, replacement);
  }
  return 'uniform int oProbeTerm;\n' + shader;
}

function artefactFragment(shader) {
  const capAnchor = 'float surfCoverage = clamp(surf.x + impulse.w, 0.0, 0.97);';
  const output = 'gl_FragColor = vec4(color, 1.0);';
  assert.ok(shader.includes(capAnchor) && shader.includes(output), 'Ocean measurement anchors changed');
  return 'uniform int oProbeTerm;\n' + shader
    .replace(capAnchor, 'if (oProbeTerm == 17) capCoverage = 0.0;\n    ' + capAnchor)
    .replace(output, `${output}
  if (oProbeTerm == 16) gl_FragColor = vec4(
    float(shore >= 70.0 && dist < 1800.0),
    float(vectorBank >= 1.0 && vectorBank < 22.0 && dist < 2100.0),
    foam, 1.0);`);
}

function estuaryFragment(shader) {
  const riverReturn = 'return mix(scatter, reflection, fresnel) + glitter;';
  const bankReturn = 'return mix(body, reflection, fresnel) + sunColor * waterDirectGlitter(N, V, L, light, wind, footprint);';
  if (shader.includes(riverReturn)) shader = shader.replace(riverReturn,
    'if (oProbeTerm >= 11) probeRiver(scatter, reflection, glitter, fresnel, transmission, sky);\n    ' + riverReturn);
  const urbanRiver = 'river = mix(river, riverColor(channelLight), channel.weight);';
  shader = shader.replace(urbanRiver, `if (oProbeTerm >= 11) {
        probeLighting = mix(probeLighting, vec3(probeY(channelLight.body),
          probeY(channelLight.sky + channelLight.planar), probeY(channelLight.glitter)), channel.weight);
        probeFactors.x = mix(probeFactors.x, channelLight.fresnel, channel.weight);
        probePlanar = probeY(channelLight.planar) * channel.weight;
      }
      ${urbanRiver}`);
  const switches = [
    [bankReturn, 'if (oProbeTerm >= 11) probeRiver(body, reflection, sunColor * waterDirectGlitter(N, V, L, light, wind, footprint),\n' +
      '    fresnel, exp(-vec3(0.32, 0.24, 0.19) * depth), waterSkyRadiance(R, L, ambient, fog));\n  ' + bankReturn],
    ['#include <tonemapping_fragment>', `if (oProbeTerm >= 11) {
      vec3 terms = mix(vec3(probeY(body) * (1.0 - fresnel), probeY(reflection) * fresnel,
        probeY(uSunColor) * highlight), probeLighting, below ? 0.0 : tidal.y);
      vec2 factors = mix(vec2(fresnel, probeY(transmitted)), probeFactors, below ? 0.0 : tidal.y);
      if (oProbeTerm == 11) gl_FragColor.rgb = probeEncode(terms);
      if (oProbeTerm == 12) gl_FragColor.rgb = vec3(factors, tidal.y);
      if (oProbeTerm == 13) {
        float skyY = mix(probeY(waterSkyRadiance(R, L, ambient, ambient * 0.62)), probeSky, below ? 0.0 : tidal.y);
        gl_FragColor.rgb = probeEncode(vec3(skyY, probeY(color), probeY(gl_FragColor.rgb)));
      }
      if (oProbeTerm == 14) gl_FragColor.rgb = probeEncode(vec3(probePlanar * tidal.y,
        max(0.0, terms.y - probePlanar * tidal.y), probeY(gl_FragColor.rgb)));
    }
    #include <tonemapping_fragment>`],
  ];
  for (const [needle, insertion] of switches) {
    if (!shader.includes(needle)) throw new Error(`Stale estuary probe anchor: ${needle}`);
    shader = shader.replace(needle, insertion);
  }
  return `
uniform int oProbeTerm;
vec3 probeLighting = vec3(0.0);
vec2 probeFactors = vec2(0.0);
float probeSky = 0.0;
float probePlanar = 0.0;
float probeY(vec3 rgb) { return dot(rgb, vec3(0.2126, 0.7152, 0.0722)); }
vec3 probeEncode(vec3 value) { return log2(1.0 + 80.0 * max(vec3(0.0), value)) / 9.0; }
void probeRiver(vec3 body, vec3 reflection, vec3 glitter, float fresnel, vec3 transmission, vec3 sky) {
  probeLighting = vec3(probeY(body) * (1.0 - fresnel), probeY(reflection) * fresnel, probeY(glitter));
  probeFactors = vec2(fresnel, probeY(transmission));
  probeSky = probeY(sky);
}
` + shader;
}

class MeshStandardMaterial {
  constructor(props) { Object.assign(this, props); this.isMeshStandardMaterial = true; }
  clone() { return new this.constructor(this); }
}
const terrain = createTerrainMaterial({ THREE: { MeshStandardMaterial } });
patchMaterial(terrain, { uniforms: {} });
const land = createSwashMaterial(terrain, {}, { seabed: true });
const makeStandard = () => ({
  uniforms: {},
  vertexShader: `#include <common>
varying vec3 vViewPosition;
void main() {
  #include <begin_vertex>
  #include <worldpos_vertex>
  vViewPosition = -(viewMatrix * modelMatrix * vec4(transformed, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(transformed, 1.0);
}`,
  fragmentShader: `#include <common>
varying vec3 vViewPosition;
vec3 inverseTransformDirection(vec3 v, mat4 m) { return normalize((vec4(v, 0.0) * m).xyz); }
struct Diffuse { vec3 directDiffuse; vec3 directSpecular; };
void main() {
  vec4 diffuseColor = vec4(1.0);
  #include <map_fragment>
  #include <color_fragment>
  #include <roughnessmap_fragment>
  float metalnessFactor = 0.0;
  vec3 normal = vec3(0.0, 1.0, 0.0);
  float faceDirection = 1.0;
  #include <normal_fragment_maps>
  Diffuse reflectedLight = Diffuse(vec3(1.0), vec3(0.5));
  #include <lights_fragment_end>
  vec3 outgoingLight = diffuseColor.rgb * reflectedLight.directDiffuse + roughnessFactor * reflectedLight.directSpecular;
  #include <opaque_fragment>
  #include <fog_fragment>
}`,
});
const standard = makeStandard();
land.onBeforeCompile(standard);
const platform = createCoastalPlatformMaterial({ THREE: { MeshStandardMaterial } });
patchMaterial(platform, { uniforms: {} });
const platformShaders = makeStandard(), platformSwashShaders = makeStandard();
platform.onBeforeCompile(platformShaders);
createSwashMaterial(platform, {}, { swash: true }).onBeforeCompile(platformSwashShaders);

if (!waterWeather) mkdirSync(new URL('../../../logs/', import.meta.url), { recursive: true });
const directory = mkdtempSync(fileURLToPath(new URL(waterWeather ? '../../../test/ocean/.w338-' : '../../../logs/w147-ocean-shaders-', import.meta.url)));
const files = [];
function sprayVisibility(site, label, pitch) {
  const file = join(directory, `${site}-${label}.bin`);
  const surface = readFileSync(file + '.spray-background.rgba');
  const composite = readFileSync(file + '.spray-visible.rgba');
  const width = 1280, height = 720, alphaThreshold = 0.02, pixels = width * height;
  assert.equal(surface.length, 4 * pixels);
  assert.equal(composite.length, surface.length);
  const horizonRow = height / 2 * (1 - Math.tan(pitch) / Math.tan(COAST_FIXTURE_FOV * Math.PI / 360));
  const luma = (rgba, i) => (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;
  let affected = 0, overWater = 0, sea = 0, withSpray = 0, spray = 0, alphaOverWater = 0, peakAlpha = 0;
  let sky = 0, horizonPixels = 0, sprayAtHorizon = 0, alphaAtHorizon = 0;
  for (let i = 0; i < composite.length; i += 4) {
    const alpha = composite[i + 3] / 255;
    if (alpha <= alphaThreshold) continue;
    affected++;
    peakAlpha = Math.max(peakAlpha, alpha);
    const backgroundLuma = luma(surface, i), compositeLuma = luma(composite, i);
    if (surface[i + 3] === 0) {
      sky += backgroundLuma;
      const row = Math.floor(i / (4 * width)) + 0.5;
      if (Math.abs(row - horizonRow) <= 5) {
        horizonPixels++;
        sprayAtHorizon += compositeLuma - (1 - alpha) * backgroundLuma;
        alphaAtHorizon += alpha;
      }
      continue;
    }
    overWater++;
    sea += backgroundLuma;
    withSpray += compositeLuma;
    spray += compositeLuma - (1 - alpha) * backgroundLuma;
    alphaOverWater += alpha;
  }
  return {
    resolution: [width, height], alphaThreshold, pixels: affected, coverage: affected / pixels, peakAlpha,
    overWater, overSkyReference: affected - overWater, horizonPixels,
    meanWaterAlpha: overWater ? alphaOverWater / overWater : null,
    meanSeaLuma: overWater ? sea / overWater : null,
    meanCompositeLuma: overWater ? withSpray / overWater : null,
    meanSprayLuma: overWater ? spray / alphaOverWater : null,
    horizonSkyLuma: affected > overWater ? sky / (affected - overWater) : null,
    meanSprayLumaAtHorizon: alphaAtHorizon ? sprayAtHorizon / alphaAtHorizon : null,
  };
}
function stormReadback(site) {
  const [before, after] = ['before', 'after'].map(variant => readFileSync(join(directory, `${site}-${variant}.bin.rgba`)));
  let delta = 0, water = 0, beforeLuma = 0, afterLuma = 0;
  const surfaceOnlyPath = join(directory, `${site}-after.bin.surface.rgba`);
  const surfaceOnly = existsSync(surfaceOnlyPath) ? readFileSync(surfaceOnlyPath) : null;
  let sprayPixels = 0;
  const sprayResponse = wave30Spray ? ['before', 'after'].map((label, index) => {
    const surface = readFileSync(join(directory, `${site}-${label}.bin.surface.rgba`));
    const frame = index === 0 ? before : after;
    let skyPixels = 0, waterPixels = 0, peakSkyLuma = 0, peakSkyWarmth = 0;
    for (let i = 0; i < frame.length; i += 4) {
      const r = frame[i] - surface[i], g = frame[i + 1] - surface[i + 1], b = frame[i + 2] - surface[i + 2];
      if (Math.max(Math.abs(r), Math.abs(g), Math.abs(b)) < 2) continue;
      if (surface[i] === 8 && surface[i + 1] === 8 && surface[i + 2] === 8) {
        skyPixels++;
        peakSkyLuma = Math.max(peakSkyLuma, 0.2126 * r + 0.7152 * g + 0.0722 * b);
        peakSkyWarmth = Math.max(peakSkyWarmth, r - b);
      } else waterPixels++;
    }
    return { skyPixels, waterPixels, peakSkyLuma, peakSkyWarmth };
  }) : undefined;
  for (let i = 0; i < before.length; i += 4) {
    let b = 0, a = 0, s = 0;
    for (let j = 0; j < 3; j++) {
      delta += Math.abs(before[i + j] - after[i + j]);
      b += before[i + j];
      a += after[i + j];
      if (surfaceOnly) s += surfaceOnly[i + j];
    }
    if (surfaceOnly && a - s > 9) sprayPixels++;
    if (b === 24 || a === 24) continue; // Ignore the cleared background and coverage edge.
    water++;
    beforeLuma += b / 3;
    afterLuma += a / 3;
  }
  return {
    meanAbsoluteRgb: delta / (before.length / 4 * 3),
    meanWaterRgb: water ? [beforeLuma / water, afterLuma / water] : null,
    commonWaterPixels: water,
    sprayPixels,
    sprayResponse,
  };
}
function pair(name, vertex, fragment, defines = '') {
  for (const [type, source] of [
    ['vert', vPrefix + defines + vertex], ['frag', fPrefix + defines + fragment],
  ]) {
    const file = join(directory, `${name}.${type}.glsl`);
    files.push(file);
    writeFileSync(file, assembled(source));
  }
}
const quote = value => `'${value.replaceAll("'", "''")}'`;
try {
  if (swashFoamMasks) await writeFoamMasks(pair, directory, files);
  for (const [name, config] of surfOnly || artefactsOnly || stormOnly || windStreaksOnly ? [] : Object.entries(QUALITY)) {
    for (const sky of [false, true]) for (const logDepth of [false, true]) {
      const defines = `#define O_WAVE_COUNT ${config.waves}\n#define O_DETAIL ${config.detail}\n` +
        `#define O_PLANAR ${Number(Boolean(config.reflection))}\n` +
        (sky ? '#define O_SKY_CHUNKS\n' : '') + (logDepth ? '#define USE_LOGDEPTHBUF\n' : '');
      pair(`surface-${name}-${Number(sky)}-${Number(logDepth)}`, shaders.surfaceVertex,
        shaders.surfaceFragment.replace('/* OCEAN_SKY_CHUNKS */', sky ? atmosphere : ''), defines);
    }
  }
  for (const log of surfOnly || artefactsOnly || stormOnly || windStreaksOnly ? [] : [false, true]) {
    const defines = log ? '#define USE_LOGDEPTHBUF\n' : '';
    pair(`spray-${Number(log)}`, shaders.sprayVertex, shaders.sprayFragment, defines);
    pair(`storm-spray-${Number(log)}`, shaders.stormSprayVertex, shaders.sprayFragment,
      defines + '#define O_WAVE_COUNT 6\n');
    pair(`underwater-${Number(log)}`, shaders.underwaterVertex, shaders.underwaterFragment, defines);
    pair(`marine-floor-${Number(log)}`, marineFloorVertex, marineFloorFragment, defines);
    pair(`ground-water-${Number(log)}`, WATER_VERTEX, WATER_FRAGMENT, defines);
    pair(`small-river-${Number(log)}`, SMALL_RIVER_VERTEX, SMALL_RIVER_FRAGMENT, defines);
  }
  if (coverage) {
    const write = (name, data) => {
      const file = join(directory, name + '.raw');
      files.push(file);
      writeFileSync(file, Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    };
    for (const [name, grid] of [['surface', makeGrid(QUALITY.high)], ['floor', marineFloorGrid()]]) {
      write(name + '-positions', grid.positions);
      write(name + '-spacing', grid.spacing);
      write(name + '-indices', grid.indices);
    }
    write('floor-height', Float32Array.of(MARINE_FLOOR_Z));
    for (const log of [false, true]) {
      const defines = '#define O_WAVE_COUNT 6\n#define O_DETAIL 3\n#define O_PLANAR 0\n' +
        (log ? '#define USE_LOGDEPTHBUF\n' : '');
      pair(`coverage-surface-${Number(log)}`, shaders.surfaceVertex,
        shaders.surfaceFragment.replace('gl_FragColor = vec4(color, 1.0);', 'gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0);'), defines);
      pair(`coverage-floor-${Number(log)}`, marineFloorVertex,
        marineFloorFragment.replace(/gl_FragColor = .*;/, 'gl_FragColor = vec4(0.0, 1.0, 0.0, 1.0);'), defines);
    }
  }
  if (!surfOnly && !artefactsOnly && !windStreaksOnly) {
    pair('swash-ground-sky', standard.vertexShader, standard.fragmentShader);
    pair('rock-platform-sky', platformShaders.vertexShader, platformShaders.fragmentShader);
    pair('rock-platform-swash-sky', platformSwashShaders.vertexShader, platformSwashShaders.fragmentShader);
  }
  if (!surfOnly && !artefactsOnly && !stormOnly && !windStreaksOnly) {
    const THREE = { MeshStandardMaterial, DataTexture: class { dispose() {} } };
    const ground = createTerrainMaterial({ THREE });
    const landscape = createLandscapeMaterial({ THREE }, { value: 2 });
    const neutral = makeStandard(), dressed = makeStandard();
    ground.onBeforeCompile(neutral);
    const release = landscape.apply(ground, { side: 1, mask: Uint8Array.of(0, 0, 0, 0),
      originX: 0, originY: 0, size: 512, biome: 0 });
    ground.onBeforeCompile(dressed);
    assert.equal(dressed.uniforms.lsMaskEnabled.value, 1);
    assert.equal(neutral.fragmentShader, dressed.fragmentShader, 'Landscape keeps the terrain program family');
    pair('drawdown-terrain', neutral.vertexShader, neutral.fragmentShader);
    pair('drawdown-terrain-landscape', dressed.vertexShader, dressed.fragmentShader);
    release();
    landscape.dispose();
  }
  const horizonVertex = `varying vec2 vUV;
void main() {
  vUV = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(vUV * 2.0 - 1.0, 0.0, 1.0);
}`;
  if (wave30Spray || windStreaksOnly) {
    pair('wind-streaks', horizonVertex, windStreakFragment);
    for (const [index, level] of WHITECAP_LEVELS.entries()) {
      pair(`wind-whitecaps-${index}`, horizonVertex, whitecapFragment(level));
    }
  }
  if (openSeaProbe) pair('open-sea-foam', horizonVertex, openSeaFoamProbeFragment);
  if (surf || surfOnly) {
    // Sample the area-averaged foam at 0.25 m intervals along a straight coast.
    // The full surface variants above separately compile the bubble texture and atlas path.
    pair('straight-surf', horizonVertex, `
${shaders.commonGLSL.replace('uniform float oTime,', 'float oTime; uniform float')}
${surfFoamGLSL}
float legacyFoam(vec2 base, vec4 coast, float swell, float calm, vec4 region) {
  float shore = coast.x, depth = seaDepth(shore, coast.y, coast.z);
  float phase = shoreCarrier(base, shore);
  float breaker = (1.0 - smoothstep(0.52, 1.46, depth / max(0.3, swell))) *
    smoothstep(0.22, 1.1, depth) * (1.0 - smoothstep(84.0, SURF_REACH, shore));
  float crest = smoothstep(0.58, 0.95, sin(phase));
  float trail = smoothstep(0.47, 0.97, sin(phase - 0.88));
  float wash = (0.22 + 0.78 * smoothstep(-0.5, 0.88, sin(phase + 0.91))) *
    (1.0 - smoothstep(1.5, 4.0 + 10.0 * coast.z, shore));
  float rock = rockShore(coast) * (1.0 - smoothstep(5.5, 24.0, shore)) *
    (0.27 + 0.64 * crest) * (0.83 + region.z * 0.17);
  return (breaker * (crest * 0.90 + trail * 0.29) + wash * coast.z * 0.64 + rock) *
    smoothstep(0.08, 0.8, swell) * (1.0 - 0.95 * calm);
}
float filteredFoam(float coverage) {
  float c = clamp(coverage, 0.0, 0.97);
  return c * smoothstep(0.0, 0.06, c);
}
void main() {
  int row = int(gl_FragCoord.y);
  int profile = row / 60;
  float shore = 2.5 + float((row / 12) % 5) * 3.0;
  vec2 normal = profile == 1 ? vec2(-0.6, -0.8) : vec2(-1.0, 0.0);
  vec2 p = vec2(-94648.0, 138550.0) + normal * shore + vec2(-normal.y, normal.x) * (0.25 * gl_FragCoord.x);
  vec4 coast = vec4(shore, profile == 2 ? 0.08 : profile == 3 ? 1.2 : 0.7, profile == 2 ? 1.0 : 0.0, 0.0);
  oTime = (float(row % 12) + 0.5) * SURF_PERIOD / 12.0;
  p -= oOrigin;
  vec2 swellHeading = normalize(vec2(0.743, 0.669));
  float cliff = float(profile == 3);
  vec2 foam = shoreFoam(p, coast, 2.0, 0.0, cliff, normal, swellHeading, 0.65, cliff, 1.0);
  vec2 original = shoreFoam(p, coast, 2.0, 0.0, cliff, normal, swellHeading, 0.65, cliff, 0.0);
  vec2 sheltered = shoreFoam(p, coast, 0.20, 0.0, cliff, normal, swellHeading, 0.65, cliff, 1.0);
  gl_FragColor = vec4(filteredFoam(foam.x) * foam.y, filteredFoam(legacyFoam(p, coast, 2.0, 0.0, vec4(0.0))),
    filteredFoam(sheltered.x) * sheltered.y, profile == 3 ? filteredFoam(original.x) * original.y : 1.0);
}
`);
  }
  const horizonRay = `
uniform float probeHeight;
${seaHorizonGLSL}
vec3 probeRay(vec2 uv) {
  float dip = seaHorizonRay(max(0.25, probeHeight), -1.0).y;
  return normalize(vec3(uv.x - 0.5, (dip + (uv.y - 0.5) * 0.0002) *
    length(vec2(uv.x - 0.5, 1.0)), -1.0));
}
`;
  if (!surfOnly && !artefactsOnly && !windStreaksOnly) {
    pair('horizon-sky-reference', horizonVertex, horizonRay +
    SKY_FRAGMENT.replace('vec3 ray = skyWorldRay(vUV);', 'vec3 ray = probeRay(vUV);'));
    pair('horizon-sea-limit', horizonVertex, `
varying vec2 vUV;
uniform sampler2D tWaterSkyView;
uniform vec3 uSunDir, uFogColor;
uniform float uWaterSkyView, uNight, uFogDensity, oFogHeight;
${atmosphere}
${horizonRay}
${seaHorizonColourGLSL}
void main() {
  gl_FragColor = vec4(seaSkyHorizon(probeRay(vUV), probeHeight, uFogDensity, oFogHeight), 1.0);
}
`, '#define O_SKY_CHUNKS\n');
  }
  if (surfaceProbe || wave30) {
    const fullscreen = `varying vec2 vUV;
void main() {
  vUV = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(vUV * 2.0 - 1.0, 0.0, 1.0);
}`;
    for (const [name, fragment] of Object.entries({
      'probe-transmittance': TRANSMITTANCE_FRAGMENT, 'probe-multiple': MULTISCATTER_FRAGMENT,
      'probe-sky-view': SKY_VIEW_FRAGMENT, 'probe-aerial': AERIAL_FRAGMENT,
    })) pair(name, fullscreen, fragment);
  }
  if (wave30) {
    const config = QUALITY.high;
    const defines = `#define O_WAVE_COUNT ${config.waves}\n#define O_DETAIL ${config.detail}\n` +
      '#define O_PLANAR 1\n#define O_SKY_CHUNKS\n';
    const baseline = rockWash ? '701deb4' : swashFoam ? 'b450b9a' : harbourWeather ? 'e6de274' : enclosedProbe ? 'b07b753' : marinaProbe ? MARINA_BASELINE : smallWaters ? SMALL_WATER_BASELINE : duskWater ? '49e3ad7' : wave30SeaEdge ? '897acdc' : wave30ShoreLight ? '733b5d3' :
      wave30Spray ? '0af2406' : '4147fd7';
    if (wave30SeaEdge) pair('bench-horizon-sky', horizonVertex, seaEdgeReadback(`
uniform mat4 projectionMatrix;
uniform vec3 skyRight, skyUp, skyBack;
${SKY_FRAGMENT.replace('vec3 ray = skyWorldRay(vUV);', `
  vec3 ray = normalize(-skyBack + (2.0 * vUV.x - 1.0) * skyRight / projectionMatrix[0][0] +
    (2.0 * vUV.y - 1.0) * skyUp / projectionMatrix[1][1]);`)}
`));
    const extra = smallWaters ? ['water-optics', 'river-surface'] : [];
    let variants;
    if (waterWeather) {
      variants = [await oceanModules(true, 'cffe9f2', true), await oceanModules(false, undefined, true)];
    } else if (w299) {
      const current = await oceanModules(false);
      variants = [current, current];
    } else if (w295) {
      const current = await oceanModules(false);
      const surfaceFragment = current.surfaceFragment.replace('if (estuaryGlitter > 0.0) marinaGlitter +=',
        'if (false) marinaGlitter +=').replace('marina, estuaryGlitter);', 'marina, 0.0);')
        .replace('if (region.z > 0.5) surge =', 'if (false) surge =');
      variants = [{ ...current, surfaceFragment }, current];
    } else if (marinaColumns) {
      const current = await oceanModules(false);
      const old = await oceanModules(true, 'b3a9cf3', false, ['marina-lights']);
      const surfaceFragment = current.surfaceFragment.replace(marinaLightsGLSL, old.marinaLightsGLSL)
        .replace('marinaLampGlitter(base, ray, dx, dy, fresnel, coastProfile(rasterOccupancy) > 0.0, marina, estuaryGlitter)',
          'marina * marinaLampGlitter(base, dx, dy, fresnel)');
      variants = [{ ...current, surfaceFragment }, current];
    } else if (openSeaProbe) {
      const current = await oceanModules(false);
      const original = await oceanModules(true, OPEN_SEA_BASELINE);
      const surfaceFragment = baselineOpenSeaFragment(current.surfaceFragment, original.surfaceFragment);
      variants = [{ ...current, surfaceFragment }, current];
    } else {
      variants = [await oceanModules(true, baseline, false, extra),
        wave30ShoreLight ? await oceanModules(true, '897acdc') : await oceanModules(false, undefined, false, extra)];
    }
    for (const [i, ocean] of variants.entries()) {
      const variant = i === 0 ? 'before' : 'after';
      ocean.skyChunks = { aerialPerspectiveGLSL, fogGLSL, cloudShadowGLSL };
      const source = wave30SeaEdge ? seaEdgeReadback(ocean.surfaceFragment) : ocean.surfaceFragment;
      pair(`bench-surface-${variant}`, ocean.surfaceVertex, source.replace('/* OCEAN_SKY_CHUNKS */', atmosphere), defines);
      if (waterWeather) pair(`bench-ground-${variant}`, ocean.WATER_VERTEX, ocean.WATER_FRAGMENT);
      if (harbourWeather) pair(`bench-shore-light-${variant}`, ocean.surfaceVertex,
        harbourWeatherFragment(source).replace('/* OCEAN_SKY_CHUNKS */', atmosphere), defines);
      if (swashFoam) pair(`bench-shore-light-${variant}`, ocean.surfaceVertex,
        foamReplayFragment(source).replace('/* OCEAN_SKY_CHUNKS */', atmosphere), defines);
      if (openSeaProbe) pair(`bench-shore-light-${variant}`, ocean.surfaceVertex,
        openSeaProbeFragment(source).replace('/* OCEAN_SKY_CHUNKS */', atmosphere), defines);
      if (w295) {
        pair(`bench-shore-light-${variant}`, ocean.surfaceVertex,
          w295Fragment(source).replace('/* OCEAN_SKY_CHUNKS */', atmosphere), defines);
      }
      if (smallWaters) pair(`small-water-optics-${variant}`, opticsVertex, opticsFragment(ocean, i === 0));
      if (w299) {
        const [vertex, fragment] = i === 0 ? [WATER_VERTEX, WATER_FRAGMENT] : [SMALL_RIVER_VERTEX, SMALL_RIVER_FRAGMENT];
        pair(`bench-ground-${variant}`, vertex, fragment, '#define USE_LOGDEPTHBUF\n');
        pair(`bench-shore-light-${variant}`, vertex, fragment, '#define USE_LOGDEPTHBUF\n');
      }
      if (wave30ShoreLight || duskWater || wave30SeaEdge || smallWaters || marinaProbe || marinaColumns || enclosedProbe) {
        pair(`bench-shore-light-${variant}`, ocean.surfaceVertex,
          (marinaProbe || marinaColumns || enclosedProbe ? marinaProbeFragment(ocean.surfaceFragment) : smallWaters ? harbourFragment(ocean.surfaceFragment) : wave30SeaEdge ? seaEdgeFoamFragment(ocean.surfaceFragment) :
            shoreLightFragment(ocean.surfaceFragment, Boolean(duskWater)))
            .replace('/* OCEAN_SKY_CHUNKS */', atmosphere), defines);
      }
      pair(`bench-spray-${variant}`, ocean.sprayVertex, ocean.sprayFragment, defines);
      if (ocean.stormSprayVertex) pair(`bench-storm-spray-${variant}`, ocean.stormSprayVertex, ocean.sprayFragment, defines);
    }
    // Both sides of the weather comparison receive the same packed sampler.
    const sharedFoam = harbourWeather ? foamPattern() : undefined;
    for (const [id, fixture] of Object.entries(wave30Sites)) {
      const site = swashFoam ? { ...fixture, foamReplay: true, quayProbe: false } :
        sharedFoam ? { ...fixture, foamTexture: sharedFoam } : fixture;
      const pairedUpdate = [];
      try {
        for (const [i, ocean] of variants.entries()) {
          writeFixtures(directory, ocean, i === 0 ? 'before' : 'after', files,
            { [id]: marinaColumns && i === 0 ? { ...site, marinaLegacy: true } : site },
            'data/tiles-v10', false, Boolean(enclosedProbe), false, pairedUpdate);
        }
        if (!waterWeather && !wave30ShoreLight && !duskWater && !wave30SeaEdge && !smallWaters && !marinaProbe && !marinaColumns && !enclosedProbe && !openSeaProbe && !w295 && !harbourWeather && !swashFoam) {
          console.log(id, 'paired update:', JSON.stringify(measureStormUpdate(pairedUpdate)));
        }
      } finally {
        pairedUpdate.forEach(entry => entry.dispose());
      }
    }
  } else if (benchmark) {
    const config = QUALITY.high;
    const defines = `#define O_WAVE_COUNT ${config.waves}\n#define O_DETAIL ${config.detail}\n` +
      '#define O_PLANAR 1\n#define O_SKY_CHUNKS\n' + (wave7 || depthBenchmark || floorBenchmark || surfaceProbe ? '' : '#define USE_LOGDEPTHBUF\n');
    for (const before of [true, false]) {
      const variant = before ? 'before' : 'after';
      const ocean = await oceanModules(before && !floorBenchmark,
        wave12 ? '7607d24' : wave11 ? '2d93eae' : wave9 ? 'daff808' : wave8 ? '8102335' :
          wave20 ? '880206c' : wave19 ? '2380aea' : wave14 ? '03da837' : surfaceProbe ? 'c555db7' : depthBenchmark ? 'd458d00' : wave7 ? 'f40e941' : undefined,
        Boolean(wave12 || estuaryProbe));
      ocean.skyChunks = { aerialPerspectiveGLSL, fogGLSL, cloudShadowGLSL };
      const filter = (wave12 || estuaryProbe) ? (wave12 || estuaryProbe).split('=')[1] ?? '' : '';
      const sites = (wave12 || estuaryProbe) ? Object.fromEntries(Object.entries(
        wave12 ? wave12Sites : wave11 ? wave11Sites : wave9 ? wave9Sites : wave8Sites)
        .filter(([id]) => id.startsWith(filter))) :
        wave20 ? wave20Sites() : wave19 ? wave19Sites : wave14 ? wave14Sites : surfaceProbe ? surfaceProbeSites : depthBenchmark || floorBenchmark ? depthBenchmarkSites :
        wave7 ? fozBenchmarkSites : undefined;
      if (sites && !Object.keys(sites).length) throw new Error(`No probe sites match ${filter}`);
      writeFixtures(directory, ocean, variant, files, sites, wave20 || wave19 || wave14 ? 'data/tiles-v8' : wave12 ? 'data/tiles-v7' :
        wave11 || wave9 ? wave9Tiles : wave8 ? 'data/tiles-v6' :
        floorBenchmark || surfaceProbe ? 'data/tiles-v5' : sites ? 'data/tiles-v4' : undefined,
      floorBenchmark && !before, surfaceProbe, estuaryProbe && (process.argv.includes('--line') ? 'line' : true));
      const fragment = wave20 ? artefactFragment(ocean.surfaceFragment) : estuaryProbe ? estuaryFragment(ocean.surfaceFragment) :
        surfaceProbe ? probeFragment(ocean.surfaceFragment) : ocean.surfaceFragment;
      pair(`bench-surface-${variant}`, ocean.surfaceVertex,
        fragment.replace('/* OCEAN_SKY_CHUNKS */', atmosphere), defines);
      pair(`bench-spray-${variant}`, ocean.sprayVertex, ocean.sprayFragment, defines);
      if (wave12 || estuaryProbe) pair(`bench-ground-${variant}`, ocean.WATER_VERTEX, ocean.WATER_FRAGMENT);
    }
  }
  const harness = fileURLToPath(new URL('./AngleOcean.cs', import.meta.url));
  const invocation = `[AngleOcean]::Run(${quote(angle)}, ${quote(directory)}, ${benchmark ? '$true' : '$false'})`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command',
    `$ErrorActionPreference = 'Stop'; Add-Type -Path ${quote(harness)}; ${invocation}`,
  ], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
  if (harbourWeather && result.status === 0) reportHarbourWeather(directory, wave30Sites);
  if (swashFoamMasks && result.status === 0) reportFoamMasks(directory);
  if (swashFoam && result.status === 0) reportFoamReplay(directory, wave30Sites);
  if ((windStreaksOnly || wave30Spray) && result.status === 0) {
    const statistics = checkWindStreaks(readFileSync(join(directory, 'wind-streaks.rgba')));
    console.log('Wind streaks:', JSON.stringify(statistics));
    for (const [index, level] of WHITECAP_LEVELS.entries()) {
      const pixels = readFileSync(join(directory, `wind-whitecaps-${index}.rgba`));
      console.log('Storm whitecaps:', JSON.stringify(checkWhitecaps(pixels, level)));
    }
  }
  if (waterWeather && result.status === 0) {
    for (const [id, site] of Object.entries(wave30Sites)) {
      const read = version => readFileSync(join(directory, id + '-' + version + '.bin.rgba'));
      const before = read('before'), after = read('after');
      const reading = stormReadback(id);
      console.log(id, reading);
      assert.ok(reading.commonWaterPixels > 1000, id + ' is missing water coverage');
      if (site.weather === 'morning_mist_douro') {
        assert.ok(reading.meanWaterRgb[1] > reading.meanWaterRgb[0], 'elevated bank must brighten the Douro');
      }
      if (site.weather === 'clear_nortada') assert.ok(before.equals(after), id + ' clear RGBA changed');
    }
  } else if (w299 && result.status === 0) {
    for (const label of ['before', 'after']) {
      const rgba = readFileSync(join(directory, `vf-air-close-${label}.bin.0.rgba`));
      const rgb = [0, 0, 0];
      let wet = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        if (!rgba[i + 3]) continue;
        wet++;
        for (let channel = 0; channel < 3; channel++) rgb[channel] += rgba[i + channel];
      }
      assert.ok(wet > 10_000, 'Vila Formosa surface coverage');
      const mean = rgb.map(value => value / wet);
      if (label === 'after') assert.ok(mean[0] > mean[2] && mean[1] > mean[2], 'olive-brown rendered radiance');
      console.log(label, 'Vila Formosa covered pixels and mean RGB8:', wet, mean);
    }
  } else if (w295 && result.status === 0) {
    reportW295(directory, wave30Sites);
  } else if (marinaColumns && result.status === 0) {
    reportMarinaColumns(directory, wave30Sites);
  } else if (marinaProbe && result.status === 0) {
    reportMarinas(directory, wave30Sites);
  } else if (smallWaters && result.status === 0) {
    reportSmallWaters(directory, wave30Sites);
  } else if (wave30SeaEdge && result.status === 0) {
    reportSeaEdge(directory, wave30Sites);
  } else if ((wave30ShoreLight || duskWater) && result.status === 0) {
    const readings = Object.fromEntries(Object.keys(wave30Sites).map(id => {
      const readback = readShoreLight(directory, id);
      console.log(id, 'shore light:', JSON.stringify(readback));
      return [id, readback];
    }));
    if (duskWater) {
      const water = Object.fromEntries(Object.entries(wave30Sites).filter(([, site]) => site.duskWaterBounds).map(([id]) => {
        const readback = readDuskWater(directory, id);
        console.log(id, 'dusk water:', JSON.stringify(readback));
        return [id, readback];
      }));
      if (!duskFilter) checkDuskWater(water, readings);
    } else checkShoreLight(readings);
  } else if (openSeaProbe && result.status === 0) {
    for (const [id, site] of Object.entries(wave30Sites)) {
      const reading = stormReadback(id);
      console.log(id, 'readback:', JSON.stringify(reading));
      if (site.weather === 'storm') assert.ok(reading.meanAbsoluteRgb <= 0.01, id + ' storm surface or spray changed');
      if (site.openSeaGuard) checkOpenSeaGuards(directory, id);
    }
    for (const [id, site] of Object.entries(wave30Sites)) {
      if (site.openSeaProbe) checkOpenSeaSurface(directory, id);
    }
    checkOpenSeaFoam(readFileSync(join(directory, 'open-sea-foam.rgba')));
  } else if (wave30 && result.status === 0) {
    for (const id of Object.keys(wave30Sites)) {
      const readback = stormReadback(id);
      console.log(id, 'readback:', JSON.stringify(readback));
      assert.ok(readback.commonWaterPixels > 10_000, id + ' is missing ocean coverage');
      if (enclosedProbe && ['serra-arrabida-portinho-low', 'nazare', 'd07-foz-dusk'].includes(id)) {
        assert.ok(readback.meanAbsoluteRgb <= 0.1, id + ' exposed seascape changed');
      }
      if (enclosedProbe && id === 'culatra-village-low') {
        assert.ok(readback.meanAbsoluteRgb <= 0.01, 'Culatra lagoon optics changed');
      }
      if (['nazare-praia-norte-clear', 'marinha', 'ria-formosa', 'benagil', 'piedade'].includes(id)) {
        assert.ok(readback.meanAbsoluteRgb <= 0.1, id + ' calm ocean changed');
      }
    }
    if (wave30Spray) {
      const site = 'nazare-praia-norte-storm';
      for (const label of ['before', 'after']) {
        const visibility = sprayVisibility(site, label, wave30Sites[site].pitch);
        console.log(site, label, 'spray visibility:', JSON.stringify(visibility));
        if (label === 'after') {
          assert.ok(visibility.overWater > 0 && visibility.meanCompositeLuma > visibility.meanSeaLuma,
            'closed-deck spray must brighten the sea in the fort camera');
          assert.ok(visibility.horizonPixels > 0 && visibility.meanSprayLumaAtHorizon < visibility.horizonSkyLuma,
            'closed-deck spray must remain below the horizon sky reference');
        }
      }
    }
  }
  if (wave20 && result.status === 0) {
    const measurements = new Map();
    for (const file of files.filter(file => file.endsWith('.bin'))) {
      const name = file.split(/[\\/]/).at(-1).slice(0, -4);
      const values = measureSurface(file);
      console.log(name, JSON.stringify(values));
      measurements.set(name, values);
    }
    const before = site => measurements.get(site + '-before');
    const after = site => measurements.get(site + '-after');
    assert.ok(before('cabo-girao').count > 0, 'Cabo Girão baseline must reproduce open-sea white quads');
    for (const site of ['cabo-girao', 'cabo-girao-golden', 'flores-open-sea-noon', 'sete-cidades-open-sea-golden',
      'foz-open-sea-noon', 'foz-open-sea-golden']) {
      const { count, openPixels } = after(site);
      assert.ok(openPixels > 50_000, site + ' must cover enough open water');
      assert.equal(count, 0, site + ' contains white components larger than six pixels');
    }
    const arrabida = after('arrabida-shallows');
    assert.ok(arrabida.windows > 10_000 && before('arrabida-shallows').contrast > 0.15,
      'Arrábida baseline must reproduce a bright foreground band');
    assert.ok(arrabida.contrast <= 0.15, 'Arrábida contains a column-aligned whitewater band over 15%');
    const cabo = after('cabo-girao');
    assert.ok(cabo.cliffPixels > 1000 && cabo.cliffCoverage >= 0.08 && cabo.cliffCoverage <= 0.35,
      'Cabo Girão cliff-base foam must cover 8–35% of the wet coastal strip');
  }
} finally {
  for (const name of readdirSync(directory).filter(name => name.endsWith('.rgba'))) unlinkSync(join(directory, name));
  for (const file of files) unlinkSync(file);
  rmdirSync(directory);
}
