import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AERIAL_FRAGMENT, AERIAL_GLSL, MULTISCATTER_FRAGMENT, SKY_VIEW_FRAGMENT, TRANSMITTANCE_FRAGMENT } from '../atmosphere.js';
import { fogGLSL, patchMaterial } from '../chunks.js';
import { CLOUD_FRAGMENT, SCREEN_VERTEX, SHADOW_FRAGMENT, SKY_QUALITY } from '../clouds.js';
import { INVERSION_VERTEX, INVERSION_FRAGMENT } from '../inversion.js';
import { RAIN_FRAGMENT, RAIN_VERTEX, SHAFTS_FRAGMENT, SKY_FRAGMENT, STARS_FRAGMENT, STARS_VERTEX } from '../display.js';
import { makeNoiseVolume, makeWeatherMap } from '../noise.js';
import { RAIN_STREAK_FRAGMENT, RAIN_STREAK_VERTEX } from '../rain-streaks.js';
import { CascadedShadows } from '../../render/shadows.js';
import { createLisbonLut } from '../../render/grade.js';
import { flatOcclusionCases, occlusionPairs, occlusionUniforms, reportOcclusion } from '../../render/occlusion-profile.mjs';
import { PRESETS } from '../../render/settings.js';
import { QUALITY } from '../../engine/settings.js';
import { daylightPairs, daylightReport, daylightSites, daylightSky } from './daylight-profile.mjs';
import { facadePairs, facadeSite, reportFacades } from './facade-profile.mjs';
import { checkGalaxyProfiles, describeProfile, galaxySites, profileFragment } from './galaxy-profile.mjs';
import { horizonSites, reportHorizon, stippleSite, reportStipple } from './horizon-profile.mjs';
import { darkSkyPairs, reportDarkSky, writeDarkSkyInputs } from './night-profile.mjs';

const benchmark = process.argv.includes('--benchmark');
const galaxy = process.argv.includes('--galaxy');
const darkSky = process.argv.includes('--dark-sky');
const horizon = process.argv.includes('--horizon');
const stipple = process.argv.includes('--stipple');
const facades = process.argv.includes('--facades');
const facadeBaseline = facades && process.argv.includes('--facade-baseline');
const daylight = process.argv.includes('--daylight') || facades;
const daylightBaseline = daylight && process.argv.includes('--daylight-baseline');
const occlusion = process.argv.includes('--occlusion');
const occlusionBaseline = occlusion && process.argv.includes('--occlusion-baseline');
const angle = process.argv.slice(2).find(arg => !arg.startsWith('--')) ??
  join(process.env.ProgramFiles ?? 'C:/Program Files','Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle,'libEGL.dll'))) {
  console.log('SKIP: pass an installed Windows ANGLE DLL directory to run the native shader smoke test');
  process.exit(0);
}

const vertexPrefix = `#version 300 es
precision highp float;
#define varying out
#define attribute in
#define texture2D texture
in vec3 position;
in vec2 uv;
in vec3 normal;
uniform mat4 projectionMatrix, modelMatrix, modelViewMatrix, viewMatrix;
uniform vec3 cameraPosition;
`;
const fragmentPrefix = `#version 300 es
precision highp float;
precision highp int;
#define varying in
#define texture2D texture
out vec4 testOutput;
#define gl_FragColor testOutput
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
`;

const pairs = {
  inversionLogDepth: [INVERSION_VERTEX, INVERSION_FRAGMENT],
  transmittance: [SCREEN_VERTEX,TRANSMITTANCE_FRAGMENT], multiscatter: [SCREEN_VERTEX,MULTISCATTER_FRAGMENT],
  skyView: [SCREEN_VERTEX,SKY_VIEW_FRAGMENT], aerial: [SCREEN_VERTEX,AERIAL_FRAGMENT],
  clouds: [SCREEN_VERTEX,CLOUD_FRAGMENT], cloudShadow: [SCREEN_VERTEX,SHADOW_FRAGMENT],
  display: [SCREEN_VERTEX,SKY_FRAGMENT], shafts: [SCREEN_VERTEX,SHAFTS_FRAGMENT],
  stars: [STARS_VERTEX,STARS_FRAGMENT], rain: [RAIN_VERTEX,RAIN_FRAGMENT],
};
if (occlusion) Object.assign(pairs, occlusionPairs);
if (occlusionBaseline) {
  const source = execFileSync('git', ['show', '1df821a:client/render/shaders.js'], { encoding: 'utf8' });
  const old = await import('data:text/javascript,' + encodeURIComponent(source));
  pairs.occlusionBefore = [old.FULLSCREEN_VERTEX, old.OCCLUSION];
  pairs.applyOcclusionBefore = [old.FULLSCREEN_VERTEX, old.APPLY_OCCLUSION];
}
const sites = galaxy ? galaxySites() : [];
const horizons = horizon ? horizonSites() : [];
const cloudSite = stipple ? stippleSite() : null;
async function baselineModule(file, revision) {
  const url = new URL(`../${file}?${revision}`, import.meta.url).href;
  const source = execFileSync('git', ['show', `${revision}:client/sky/${file}`], { encoding: 'utf8' });
  const hook = registerHooks({ load(target, context, next) {
    return target === url ? { format: 'module', source, shortCircuit: true } : next(target, context);
  } });
  try { return await import(url); }
  finally { hook.deregister(); }
}
const option = name => process.argv.find(arg => arg.startsWith('--' + name + '='))?.split('=').slice(1).join('=');
const nightPost = darkSky ? darkSkyPairs(await baselineModule('display.js', 'HEAD'), option('three'), option('smaa')) : null;
const nightBaseline = darkSky ? await baselineModule('night.js', 'HEAD') : null;
if (nightPost) Object.assign(pairs, nightPost.pairs);
let lookSites = [];
let facadeFixture;
if (daylight) {
  Object.assign(pairs, daylightPairs);
  let baselineTransmission;
  if (daylightBaseline) {
    const revision = '8ba763f';
    const atmosphere = await baselineModule('atmosphere.js', revision);
    const clouds = await baselineModule('clouds.js', revision);
    const display = await baselineModule('display.js', revision);
    baselineTransmission = atmosphere.transmittanceAt;
    for (const [name, shader] of Object.entries({
      transmittance: atmosphere.TRANSMITTANCE_FRAGMENT, multiscatter: atmosphere.MULTISCATTER_FRAGMENT,
      skyView: atmosphere.SKY_VIEW_FRAGMENT, aerial: atmosphere.AERIAL_FRAGMENT,
      clouds: clouds.CLOUD_FRAGMENT, display: display.SKY_FRAGMENT,
      daylightSky: daylightSky(display.SKY_FRAGMENT),
    })) pairs[name + 'LookBefore'] = [SCREEN_VERTEX, shader];
  }
  lookSites = daylightSites(baselineTransmission);
}
if (facades) {
  Object.assign(pairs, facadePairs);
  facadeFixture = facadeSite(facadeBaseline ? await baselineModule('atmosphere.js', '1df821a') : null);
}
if (horizon) {
  const revision = '6416ea1';
  const atmosphere = await baselineModule('atmosphere.js', revision);
  const clouds = await baselineModule('clouds.js', revision);
  const display = await baselineModule('display.js', revision);
  Object.assign(pairs, {
    skyViewBefore: [SCREEN_VERTEX, atmosphere.SKY_VIEW_FRAGMENT],
    aerialBefore: [SCREEN_VERTEX, atmosphere.AERIAL_FRAGMENT],
    cloudsBefore: [SCREEN_VERTEX, clouds.CLOUD_FRAGMENT],
    displayBefore: [SCREEN_VERTEX, display.SKY_FRAGMENT],
  });
}
if (stipple) {
  const filtered = 'skyFilteredCloud(skyCloudBuffer,vUV,ray.y)';
  const bilinear = 'texture2D(skyCloudBuffer,vUV)';
  if (!SKY_FRAGMENT.includes(`vec4 cloud = ${filtered};`)) throw new Error('Sky display is missing its cloud filter');
  pairs.cloudsJitter = [SCREEN_VERTEX, CLOUD_FRAGMENT.replace('float(i)+samplePhase', 'float(i)+jitter')];
  pairs.displayBilinear = [SCREEN_VERTEX, SKY_FRAGMENT.replace(filtered, bilinear)];
  for (const [mode, source] of [['Bilinear', pairs.displayBilinear[1]], ['Filtered', SKY_FRAGMENT]]) {
    // Read the premultiplied RGBA from the production display before adding sky radiance.
    const sample = mode === 'Bilinear' ? bilinear : filtered;
    const declaration = `vec4 cloud = ${sample};`;
    pairs[`stipple${mode}`] = [SCREEN_VERTEX,
      source.replace(declaration, `${declaration} gl_FragColor = cloud; return;`)];
  }
}
if (galaxy) {
  const baseline = new URL('../display.js?wave9', import.meta.url).href;
  const source = execFileSync('git', ['show', '625edc9:client/sky/display.js'], { encoding: 'utf8' });
  const hooks = registerHooks({ load(url, context, next) {
    return url === baseline ? { format: 'module', source, shortCircuit: true } : next(url, context);
  } });
  try {
    const old = (await import(baseline)).SKY_FRAGMENT;
    pairs.displayWave9 = [SCREEN_VERTEX, old];
    pairs.galaxyWave9 = [SCREEN_VERTEX, profileFragment(old)];
  } finally {
    hooks.deregister();
  }
  pairs.galaxyProfile = [SCREEN_VERTEX, profileFragment(SKY_FRAGMENT)];
}
// The left pixel uses Wave 3's square-root weight with the same atlas.
pairs.aerialProbe = [SCREEN_VERTEX, /* glsl */ `
varying vec2 vUV;
uniform sampler2D tProbe;
uniform vec3 uSunDir;
uniform float uProbeDistance;
uniform vec4 uProbeFog;
${AERIAL_GLSL}
${fogGLSL}
void main() {
  vec3 ray = vec3(1.0,0.0,0.0);
  vec4 air = portugalSampleAerial(tProbe,ray,uSunDir,uProbeDistance);
  bool baseline = vUV.x < 0.5;
  if (baseline) {
    float slice = sqrt(clamp(uProbeDistance/96000.0,0.0,1.0))*15.0;
    vec2 angles = portugalSkyAngles(ray,uSunDir);
    vec2 atlasSize = vec2(textureSize(tProbe,0));
    vec4 a = texture2D(tProbe,portugalAerialPixel(angles,floor(slice))/atlasSize);
    vec4 b = texture2D(tProbe,portugalAerialPixel(angles,min(15.0,floor(slice)+1.0))/atlasSize);
    air = mix(vec4(portugalSkyDecode(a.rgb),a.a),vec4(portugalSkyDecode(b.rgb),b.a),fract(slice));
  }
  vec2 fog = baseline ? uProbeFog.xy : uProbeFog.zw;
  vec3 eye = vec3(0.0,82.0,0.0);
  float visibility = 1.0-portugalLocalFog(eye,eye+ray*uProbeDistance,fog.x,fog.y);
  float gain = uProbeDistance < 100.0 ? 64.0 : 4.0;
  gl_FragColor = vec4((1.0-air.a)*gain,dot(air.rgb,vec3(0.2126,0.7152,0.0722))*gain,visibility,1.0);
}
`];

const standard = {
  uniforms: {},
  vertexShader: `#include <common>
  #ifdef USE_INSTANCING
    in mat4 instanceMatrix;
  #endif
  void main() {
    vec3 transformed = position;
    #include <worldpos_vertex>
    gl_Position = projectionMatrix*modelViewMatrix*vec4(transformed,1.0);
  }`,
  fragmentShader: `struct Lighting { vec3 directDiffuse; vec3 directSpecular; };
  struct IncidentLight { vec3 direction; vec3 color; };
  void getDirectionalLightInfo(vec3 direction, out IncidentLight hit) {
    hit = IncidentLight(direction, vec3(1.0));
  }
  float unpackRGBAToDepth(vec4 depthBytes) { return dot(depthBytes, vec4(1.0, 0.0039, 0.000015, 0.00000006)); }
  uniform bool receiveShadow;
  #include <packing>
  #include <common>
  #include <lights_pars_begin>
  void main() {
    vec4 diffuseColor = vec4(1.0);
    float roughnessFactor = 0.4, metalnessFactor = 0.0;
    vec3 normal = vec3(0.0,1.0,0.0);
    #include <normal_fragment_begin>
    #include <normal_fragment_maps>
    vec3 geometryPosition = vPortugalPosition-cameraPosition;
    vec3 directionalLight = vec3(0.0,1.0,0.0);
    IncidentLight directLight;
    #include <lights_fragment_begin>
    Lighting reflectedLight = Lighting(directLight.color, vec3(0.05));
    #include <lights_fragment_end>
    vec3 outgoingLight = reflectedLight.directDiffuse*diffuseColor.rgb + reflectedLight.directSpecular*roughnessFactor;
    #include <opaque_fragment>
    #include <fog_fragment>
  }`,
};
const material = {
  isMeshStandardMaterial: true, onBeforeCompile() {}, addEventListener() {},
};
patchMaterial(material, { uniforms: {} });
new CascadedShadows({ THREE: {
  DirectionalLight: class {}, Vector2: class {}, Vector3: class {}, Matrix4: class {}, Material: class {},
  ShaderChunk: { lights_fragment_begin: 'getDirectionalLightInfo( directionalLight, directLight );' },
} }).addMaterial(material);
material.onBeforeCompile(standard);
pairs.materialPatch = [
  standard.vertexShader.replace('#include <common>', '#define USE_INSTANCING\n#include <common>'),
  standard.fragmentShader,
];
pairs.starsLogDepth = [STARS_VERTEX,STARS_FRAGMENT];
pairs.rainLogDepth = [RAIN_VERTEX,RAIN_FRAGMENT];
pairs.rainStreakLogDepth = [RAIN_STREAK_VERTEX,RAIN_STREAK_FRAGMENT];

const testDirectory = fileURLToPath(new URL('.',import.meta.url));
const directory = mkdtempSync(join(testDirectory,'.shader-smoke-'));
const paths = [];
const escape = input => `'${input.replaceAll("'", "''")}'`;
try {
  for (const [name,[vertex,fragment]] of Object.entries(pairs)) {
    const vertexSource = vertexPrefix + vertex
      .replace('#include <logdepthbuf_pars_vertex>', name.endsWith('LogDepth') ? 'out float testDepth;' : '')
      .replace('#include <logdepthbuf_vertex>', name.endsWith('LogDepth') ? 'testDepth = 1.0+gl_Position.w;' : '')
      .replace(/#include <\w+>/g,'');
    let prefix = fragmentPrefix;
    if (/out vec4 (skyOutput|fragColor)/.test(fragment)) prefix = fragmentPrefix.replace('out vec4 testOutput;','');
    const fragmentSource = prefix + fragment
      .replace('#include <common>', 'vec3 inverseTransformDirection(vec3 v, mat4 m) { return normalize((vec4(v,0.0)*m).xyz); }')
      .replace('#include <normal_fragment_begin>', 'vec3 nonPerturbedNormal = normal;')
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight,1.0);')
      .replace('#include <logdepthbuf_pars_fragment>', name.endsWith('LogDepth') ? 'in float testDepth;' : '')
      .replace('#include <logdepthbuf_fragment>', name.endsWith('LogDepth') ? 'gl_FragDepth = log2(testDepth)*0.041;' : '')
      .replace(/#include <\w+>/g,'');
    for (const [stage,source] of [['vert',vertexSource],['frag',fragmentSource]]) {
      const path = join(directory,`${name}.${stage}.glsl`);
      paths.push(path);
      writeFileSync(path,source,'utf8');
    }
  }
  if (benchmark || galaxy || horizon || stipple || daylight || darkSky) {
    for (const [file,data] of [
      ['shape.rgba',makeNoiseVolume(40,0x5102)], ['detail.rgba',makeNoiseVolume(28,0x1207,true)],
      ['weather.rgba',makeWeatherMap()],
    ]) {
      const path = join(directory,file);
      paths.push(path);
      writeFileSync(path,data);
    }
  }
  if (darkSky) writeDarkSkyInputs(directory, paths, nightBaseline, nightPost.images, process.argv.includes('--time'));
  if (daylight) {
    for (const [name, data] of Object.entries({
      'look-lut.rgba': createLisbonLut().data,
      'look-quality.txt': Object.entries(SKY_QUALITY).map(([name, sky]) => [
        name, QUALITY[name], sky.scale, sky.steps, sky.lightSteps, Number(sky.temporal), Number(Boolean(sky.interleave)),
        PRESETS[name].bloomLevels, PRESETS[name].meterSize, PRESETS[name].sharpen,
      ].join(' ')).join('\n'),
    })) {
      const path = join(directory, name);
      paths.push(path);
      writeFileSync(path, data);
    }
    paths.push(join(directory, 'lookPost.bin'), join(directory, 'lookCurve.bin'));
  }
  for (const [prefix, fixtures] of [
    ['galaxy', sites], ['horizon', horizons], ['stipple', stipple ? [cloudSite] : []],
    ['daylight', facadeFixture ? [...lookSites, facadeFixture] : lookSites],
  ]) {
    for (const [i, site] of fixtures.entries()) {
      const path = join(directory, `${prefix}-${i}.txt`);
      paths.push(path);
      if (prefix === 'galaxy') paths.push(join(directory, `galaxyWave9-${i}.bin`), join(directory, `galaxyProfile-${i}.bin`));
      else if (prefix === 'horizon') {
        paths.push(join(directory, `cloudsUnfiltered-${i}.bin`));
        for (const suffix of ['Before', '']) for (const pass of ['sky', 'clouds', 'display']) {
          paths.push(join(directory, `${pass}${suffix}-${i}.bin`));
        }
      } else if (site === facadeFixture) {
        for (const suffix of facadeBaseline ? ['Before', ''] : ['']) {
          paths.push(join(directory, `facadeSurface${suffix}.bin`),
            join(directory, `facade-balanced${suffix}.bin`), join(directory, `facade-shadow${suffix}.bin`));
        }
      } else if (prefix === 'daylight') {
        paths.push(join(directory, `daylight-${i}.bin`), join(directory, `daylightCloud-${i}.bin`));
        if (daylightBaseline) paths.push(join(directory, `daylightBefore-${i}.bin`));
      } else {
        for (const quality of ['high', 'ultra']) for (const frame of ['fresh', 'unresolved0', 'unresolved17', 'warm0', 'warm1']) {
          for (const filter of ['Bilinear', 'Filtered']) paths.push(join(directory, `stipple-${quality}-${frame}-${filter}.bin`));
        }
      }
      const lines = Object.entries(site.uniforms).flatMap(([name, value]) => {
        if (name === 'skyCities') return value.map((light, j) => `skyCities[${j}] ${light.join(' ')}`);
        return `${name} ${[].concat(value).join(' ')}`;
      });
      writeFileSync(path, lines.join('\n'), 'utf8');
    }
  }
  if (occlusion) {
    const path = join(directory, 'occlusion.txt');
    paths.push(path);
    writeFileSync(path, occlusionUniforms, 'utf8');
    for (const suffix of occlusionBaseline ? ['Before', ''] : ['']) {
      for (let index = 0; index < flatOcclusionCases; index++) {
        paths.push(join(directory, `occlusion${suffix}-${index}.txt`), join(directory, `resolve${suffix}-${index}.txt`));
      }
      paths.push(join(directory, `resolve${suffix}-${flatOcclusionCases}.bin`));
    }
  }
  const nativeSources = ['AngleSmoke.cs', 'AngleDaylight.cs', 'AngleNight.cs', 'AngleInversion.cs', '../../render/AngleOcclusion.cs']
    .map(file => escape(join(testDirectory, file))).join(', ');
  const entryPoint = darkSky ? 'RunWithDarkSky' : 'Run';
  const command = `$ErrorActionPreference = 'Stop'; Add-Type -Path @(${nativeSources}) -ReferencedAssemblies 'System.Drawing.dll'; [SkyAngleSmoke]::${entryPoint}(${escape(angle)}, ${escape(directory)}, ${benchmark ? '$true' : '$false'}, ${sites.length}, ${horizons.length}, ${stipple ? '$true' : '$false'}, ${lookSites.length + Number(facades)}, ${daylightBaseline ? '$true' : '$false'}, ${occlusion ? '$true' : '$false'}, ${occlusionBaseline ? '$true' : '$false'})`;
  const result = spawnSync('powershell.exe',['-NoProfile','-Command',command],{ stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
  const profiles = new Map();
  for (const [i, site] of sites.entries()) {
    console.log(`\n${site.name} ${site.preset} 2026-12-04 ${site.hour} WET`);
    const samples = [];
    for (const name of ['galaxyWave9', 'galaxyProfile']) {
      if (process.exitCode !== 0) continue;
      const path = join(directory, `${name}-${i}.bin`);
      const values = readFileSync(path);
      const metrics = describeProfile(new Float32Array(values.buffer, values.byteOffset, values.byteLength / 4), i === 0);
      samples.push(metrics);
      console.log(name, metrics);
    }
    profiles.set(site.name, samples);
  }
  if (galaxy && process.exitCode === 0) {
    checkGalaxyProfiles(profiles);
    console.log('Galaxy profile checks passed');
  }
  if (horizon && process.exitCode === 0) reportHorizon(directory, horizons);
  if (stipple && process.exitCode === 0) reportStipple(directory, cloudSite);
  if (daylight && process.exitCode === 0) daylightReport(directory, lookSites, daylightBaseline);
  if (facades && process.exitCode === 0) reportFacades(directory, facadeFixture, facadeBaseline);
  if (occlusion && process.exitCode === 0) reportOcclusion(directory, occlusionBaseline);
  if (darkSky && process.exitCode === 0) reportDarkSky(directory, nightBaseline);
} finally {
  for (const path of paths) {
    if (existsSync(path)) unlinkSync(path);
  }
  rmdirSync(directory);
}
