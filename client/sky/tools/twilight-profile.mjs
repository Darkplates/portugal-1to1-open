import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zoneForLonLat } from '../../../shared/geo.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../engine/solar.js';
import { seaHorizonColourGLSL, seaViewGLSL } from '../../ocean/horizon.js';
import { waterAtmosphereGLSL } from '../../ocean/water-optics.js';
import {
  AERIAL_ATLAS_SIZE, AERIAL_FRAGMENT, AERIAL_GLSL, MULTISCATTER_FRAGMENT, SKY_VIEW_FRAGMENT, SKY_VIEW_SIZE,
  TRANSMITTANCE_FRAGMENT,
  SKY_BACKGROUND_GLSL, diffuseSkyLight, fogLightScale, twilightAirWeight,
} from '../atmosphere.js';
import { fogGLSL, patchMaterial } from '../chunks.js';
import { gridConvergence, lunarPosition, rotateToGrid } from '../astronomy.js';
import { coastalHumidity, createWeather } from '../weather.js';
import { weatherLight } from '../weather-light.js';

const angle = process.argv[2] ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: the twilight readback requires installed Windows ANGLE DLLs');
  process.exit(0);
}

const radians = Math.PI / 180;
const smooth = (lo, hi, x) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const cameras = path => JSON.parse(readFileSync(new URL(`../../../tools/qa/cameras/${path}.json`, import.meta.url), 'utf8'));
const tour = cameras('tour-national');
const nightTour = cameras('wave30-night-sky');
function fixture(name, distance, rayY, fogBase = 0) {
  const camera = [...tour, ...nightTour].find(item => item.name === name);
  assert.ok(camera, name);
  return { ...camera, distance, rayY, fogBase };
}
const sites = [
  ...Array.from({ length: 18 }, (_, i) => ({
    name: `sun ${5 - i}°`, lat: 38.71, lon: -9.13, h: 150, date: '2026-06-21', time: 21,
    elevation: 5 - i, yaw: Math.PI / 2, azimuthStep: Math.PI / 4, distance: 18_000, rayY: 0.012,
  })),
  fixture('faro', 22_000, 0.011),
  fixture('horta', 14_000, 0.072),
  fixture('angra', 9_000, 0.020),
  // Fog bases sampled from the v10 ground underneath the tour cameras.
  fixture('sintra-overcast', 9_000, -0.05, 484.81),
  { ...fixture('pinhao', 9_000, -0.05, 75.29), name: 'douro-mist', weather: 'morning_mist_douro' },
  fixture('cabo-da-roca', 12_000, 0.005),
  fixture('baixa-noon', 14_000, 0.008),
  fixture('alfama-night', 12_000, 0.01),
  { ...fixture('douro-south-sagittarius', 12_000, 0.01), h: 204.02 },
];

function inputs(site) {
  const { lat, lon, date, time, h, yaw, distance, rayY, azimuthStep = 0.14, fogBase } = site;
  const zone = zoneForLonLat(lon, lat);
  const instant = localTimeToUtc(date, time, timeZoneFor(zone));
  const solar = solarPosition(lat, lon, instant);
  const convergence = gridConvergence(zone, lon, lat);
  const elevation = site.elevation ?? solar.elevation;
  const sunY = Math.sin(elevation * radians);
  const sun = site.elevation === undefined ? rotateToGrid(solar.direction, convergence) :
    [-Math.cos(elevation * radians), sunY, 0];
  const moon = lunarPosition(lat, lon, instant, h, convergence);
  const night = 1 - smooth(-13, -3, elevation);
  const lunarFill = moon.illuminated * smooth(0, 0.4, moon.direction[1]) * night;
  const air = createWeather({ initial: site.weather ?? 'clear_nortada' }).getState();
  const { diffuse } = weatherLight(air, elevation, h);
  const dusk = twilightAirWeight(sunY);
  const fog = diffuseSkyLight(elevation, air.cloudCover, air.storm, lunarFill, true).fogColor
    .map(channel => channel * fogLightScale(diffuse, 1 - smooth(-8, 3, elevation), dusk));
  const daylight = smooth(-13, 15, elevation);
  const warm = smooth(-9, 0, elevation) * (1 - smooth(5, 27, elevation));
  const oldFog = [0.016 + 0.494 * daylight + 0.31 * warm + 0.027 * lunarFill,
    0.026 + 0.574 * daylight + 0.115 * warm + 0.035 * lunarFill,
    0.051 + 0.659 * daylight + 0.029 * warm + 0.054 * lunarFill]
    .map(channel => channel * (1 - 0.26 * air.storm) * (0.35 + 0.65 * diffuse));
  return {
    uSunDir: sun, portugalSun: sun, cameraPosition: [0, h, 0], skyObserver: h / 1000,
    skyHaze: air.haze * (0.9 + 0.32 * coastalHumidity(zone, lat, lon)),
    skyDeckDarkening: 1 - diffuse, portugalSkyDeck: 1 - diffuse, portugalSkyNight: night,
    portugalTwilight: dusk, portugalSkyEnabled: 1, uWaterSkyView: 1, uNight: 1 - smooth(-8, 3, elevation),
    uFogColor: fog, portugalFogColor: fog, uOldFog: oldFog, oFogBase: fogBase ?? 0,
    uFogDensity: air.fog, portugalFogDensity: air.fog, oFogHeight: air.ceiling,
    portugalFogBase: fogBase ?? 0, portugalFogHeight: air.ceiling,
    uProbe: [yaw, azimuthStep, rayY, distance],
  };
}

const rays = /* glsl */ `
uniform vec4 uProbe;
uniform vec3 uOldFog;
vec3 probeRay(float y) {
  float yaw = uProbe.x + (floor(gl_FragCoord.x)-3.5)*uProbe.y;
  float horizontal = sqrt(1.0-y*y);
  return vec3(-sin(yaw)*horizontal,y,-cos(yaw)*horizontal);
}
vec3 displayRGB(vec3 linear) {
  vec3 c = max(vec3(0.0),linear);
  return mix(12.92*c,1.055*pow(c,vec3(1.0/2.4))-0.055,step(vec3(0.0031308),c));
}
`;
const material = { isMeshStandardMaterial: true };
patchMaterial(material, { uniforms: {} });
const shader = {
  uniforms: {}, vertexShader: '',
  fragmentShader: /* glsl */ `
#include <common>
uniform sampler2D portugalSkyView;
${rays}
void main() {
  vec3 ray = probeRay(uProbe.z);
  vec3 vPortugalPosition = cameraPosition + ray*uProbe.w;
  int row = int(gl_FragCoord.y);
  vec3 surface = row == 2 ? vec3(0.0) : vec3(0.09,0.10,0.08);
  vec3 outgoingLight = surface;
  #include <opaque_fragment>
  float h = cameraPosition.y;
  float dip = -portugalHorizonDistance(h)/(PORTUGAL_FOG_RADIUS+h);
  vec3 skyRay = portugalSkylineRay(ray,dip);
  vec3 sky = portugalSkyDecode(texture2D(portugalSkyView,portugalSkyAngles(skyRay,portugalSun)).rgb);
  sky = portugalSkyBackground(sky,skyRay.y,1.0-portugalSkyDeck,portugalSkyNight);
  float skyFog = portugalSkyFog(skyRay,h,portugalFogBase,portugalFogDensity,portugalFogHeight,portugalSkyNight);
  if (row == 1) {
    vec4 air = portugalSampleAerial(portugalAerial,ray,portugalSun,uProbe.w);
    vec3 base = vec3(0.0,portugalFogBase,0.0);
    float fog = portugalLocalFog(cameraPosition-base,vPortugalPosition-base,portugalFogDensity,portugalFogHeight);
    outgoingLight = mix(surface*air.a+air.rgb,uOldFog,fog);
  }
  if (row == 3) outgoingLight = mix(sky,portugalFogColor,skyFog);
  gl_FragColor = vec4(displayRGB(outgoingLight),1.0);
}
`,
};
material.onBeforeCompile(shader);

const sea = /* glsl */ `
#define O_SKY_CHUNKS
uniform sampler2D portugalAerial, portugalSkyView;
#define tWaterSkyView portugalSkyView
uniform float uWaterSkyView,uNight,uFogDensity,oFogHeight,oTide,portugalSkyNight,portugalSkyDeck;
uniform vec3 uSunDir,uFogColor;
${AERIAL_GLSL}
${SKY_BACKGROUND_GLSL}
${fogGLSL}
${seaViewGLSL}
${seaHorizonColourGLSL}
${waterAtmosphereGLSL}
${rays}
void main() {
  int row = int(gl_FragCoord.y);
  float h = cameraPosition.y;
  float dip = seaViewHit(h,vec3(0.0,-1.0,0.0)).y;
  vec3 ray = probeRay(dip-(row < 4 ? 0.0015 : 0.035));
  float distance = seaViewHit(h,ray).x;
  vec3 hit = cameraPosition+ray*distance;
  vec3 surface = vec3(0.025,0.055,0.09), marineFog = vec3(0.21,0.37,0.50);
  vec3 body = waterAtmosphere(surface,ray,distance,hit,cameraPosition,uSunDir,marineFog,uFogDensity,
    portugalAerial,1.0,oFogHeight);
  vec3 eye = vec3(0.0,h-oFogBase,0.0);
  float clearWeight = 1.0-smoothstep(0.0,max(0.00012,-0.5*dip),dip-ray.y);
  vec3 clearSky = portugalSkyDecode(texture2D(tWaterSkyView,portugalSkyAngles(ray,uSunDir)).rgb);
  vec3 legacySky = portugalSkyBackground(clearSky,ray.y,1.0,uNight);
  float legacyFog = portugalLocalFog(eye,eye+ray*6300.0,uFogDensity,oFogHeight);
  float lowSun = seaLowSunHaze(distance,dip-ray.y,h,uSunDir.y,0.0);
  vec3 color = mix(body,seaSkyHorizon(ray,h,uFogDensity,oFogHeight),seaHorizonAir(ray,dip));
  if (lowSun > 0.0) color = mix(color,seaSkyAboveTangent(ray,dip,h,uFogDensity,oFogHeight),lowSun);
  if (row % 4 == 1) {
    color = mix(body,mix(legacySky,uOldFog,legacyFog*0.86),clearWeight);
    if (lowSun > 0.0) color = mix(color,seaSkyAboveTangent(ray,dip,h,uFogDensity,oFogHeight),lowSun);
  }
  if (row % 4 == 2) {
    vec3 above = probeRay(dip+0.0015);
    vec3 sky = portugalSkyDecode(texture2D(tWaterSkyView,portugalSkyAngles(above,uSunDir)).rgb);
    color = mix(portugalSkyBackground(sky,above.y,1.0-portugalSkyDeck,portugalSkyNight),uFogColor,
      portugalSkyFog(above,h,oFogBase,uFogDensity,oFogHeight,portugalSkyNight));
  }
  if (row % 4 == 3) {
    vec4 air = portugalSampleAerial(portugalAerial,ray,uSunDir,distance);
    float fog = portugalLocalFog(eye,eye+ray*distance,uFogDensity,oFogHeight);
    color = mix(vec3(0.09,0.10,0.08)*air.a+air.rgb,uFogColor,fog);
  }
  gl_FragColor = vec4(displayRGB(color),1.0);
}
`;

const directory = mkdtempSync(join(tmpdir(), 'portugal-w224-'));
const quote = value => "'" + value.replaceAll("'", "''") + "'";
try {
  const header = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const vertex = header + 'in vec3 position; in vec2 uv; out vec2 vUV; void main(){vUV=uv; gl_Position=vec4(position,1.0);}';
  const fragments = {
    transmittance: TRANSMITTANCE_FRAGMENT, multiple: MULTISCATTER_FRAGMENT, view: SKY_VIEW_FRAGMENT,
    aerial: AERIAL_FRAGMENT, land: shader.fragmentShader.replace('varying vec3 vPortugalPosition;', ''),
    sea,
  };
  for (const [name, fragment] of Object.entries(fragments)) {
    writeFileSync(join(directory, name + '.vert.glsl'), vertex);
    writeFileSync(join(directory, name + '.frag.glsl'), header +
      '#define varying in\n#define texture2D texture\nout vec4 result;\n#define gl_FragColor result\nuniform vec3 cameraPosition;\n' +
      fragment.replace(/#include <\w+>/g, ''));
  }
  for (const [i, site] of sites.entries()) {
    writeFileSync(join(directory, `twilight-${i}.txt`), Object.entries(inputs(site))
      .map(([name, value]) => `${name} ${[].concat(value).join(' ')}`).join('\n'));
  }
  const base = fileURLToPath(new URL('.', import.meta.url));
  const sources = ['AngleSmoke.cs', 'AngleDaylight.cs', 'AngleTwilight.cs', '../../render/AngleOcclusion.cs']
    .map(name => quote(join(base, name))).join(', ');
  execFileSync('powershell.exe', ['-NoProfile', '-Command', "$ErrorActionPreference='Stop';" +
    `Add-Type -Path @(${sources}) -ReferencedAssemblies 'System.Drawing.dll';` +
    `[SkyAngleSmoke]::RunTwilight(${quote(angle)},${quote(directory)},${sites.length},` +
    `${[...SKY_VIEW_SIZE, ...AERIAL_ATLAS_SIZE].join(',')})`], { stdio: 'inherit' });
  const luma = rgb => rgb[0]*0.2126 + rgb[1]*0.7152 + rgb[2]*0.0722;
  const delta = (a, b) => Math.max(...a.map((value, i) => Math.abs(value-b[i])));
  const chroma = rgb => Math.max(...rgb) - Math.min(...rgb);
  const pixels = (name, i) => {
    const data = readFileSync(join(directory, `${name}-${i}.bin`));
    return (row, x) => [0, 1, 2].map(channel => data.readFloatLE((row*8+x)*16+channel*4));
  };
  const rgb8 = rgb => rgb.map(value => Math.round(255*value)).join('/');
  let maxTerrainRatio = 0, maxScatterRatio = 0;
  for (const [i, site] of sites.entries()) {
    const land = pixels('land', i), water = pixels('sea', i);
    let maxFogStep = 0;
    for (let x = 0; x < 8; x++) {
      if (i < 21) {
        const sky = land(3,x);
        for (const [row, label] of [[0, 'surface'], [2, 'scatter']]) {
          const ratio = Math.max(...land(row,x).map((value, c) => value / Math.max(1e-8,sky[c])));
          assert.ok(ratio <= 1.00001, `${site.name} ${label} exceeds sky at azimuth ${x}: ${ratio}`);
          if (row === 0) maxTerrainRatio = Math.max(ratio,maxTerrainRatio);
          else maxScatterRatio = Math.max(ratio,maxScatterRatio);
        }
      } else if (i >= 23) {
        assert.ok(delta(land(0,x),land(1,x)) <= 2/255, `${site.name} land control`);
        assert.ok(delta(water(0,x),water(1,x)) <= 2/255, `${site.name} sea control`);
      } else {
        for (const row of [0,4]) {
          const landLuma = luma(water(row+3,x));
          const step = Math.abs(luma(water(row,x))-landLuma)/landLuma;
          assert.ok(step < 0.02, `${site.name} land/sea step`);
          maxFogStep = Math.max(maxFogStep,step);
          assert.ok(delta(water(row,x),water(row+2,x)) <= 2/255, `${site.name} sky/sea step`);
        }
      }
    }
    if (site.elevation === -4) {
      const afterglow = land(2,4), opposite = land(2,7);
      assert.ok(afterglow[0] > afterglow[2], 'sunward twilight in-scatter should read warm');
      assert.ok(opposite[2] > opposite[0], 'antisolar twilight in-scatter should read cool');
      assert.ok(luma(afterglow) > luma(opposite), 'antisolar twilight should be darker');
      console.log(`−4° in-scatter afterglow/opposite: ${rgb8(afterglow)} vs ${rgb8(opposite)}`);
    }
    if (i >= 18 && i <= 20) {
      console.log(`${site.name}: terrain ${rgb8(land(1,4))} -> ${rgb8(land(0,4))}, sky ${rgb8(land(3,4))}`);
    } else if (i === 21 || i === 22) {
      if (i === 21) {
        for (let x = 0; x < 8; x++) {
          assert.ok(Math.abs(luma(water(4,x))-luma(water(6,x))) < 0.001/255, `Sintra horizon luma step at azimuth ${x}`);
          assert.ok(Math.abs(chroma(water(4,x))-chroma(water(6,x))) < 0.001/255, `Sintra horizon chroma step at azimuth ${x}`);
        }
      }
      const step = (a,b) => [Math.abs(luma(a)-luma(b)), Math.abs(chroma(a)-chroma(b))]
        .map(value => (255*value).toFixed(3)).join('/');
      console.log(`${site.name} lower band luma/chroma step vs. sky: ${step(water(5,4),water(6,4))} -> ${step(water(4,4),water(6,4))}`);
      console.log(`${site.name} worst equal-distance sea/terrain luma step: ${(100*maxFogStep).toFixed(4)}%`);
    } else if (i >= 23) {
      const comparison = Array.from({ length: 8 }, (_, x) => Math.max(delta(land(0,x),land(1,x)),delta(water(0,x),water(1,x))));
      console.log(`${site.name}: max control delta ${(255*Math.max(...comparison)).toFixed(4)}/255`);
    }
  }
  console.log(`144 twilight sweep directions plus 24 site directions: max sky ratio ${maxTerrainRatio.toFixed(4)} terrain, ${maxScatterRatio.toFixed(4)} in-scatter`);
} finally {
  for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
  rmdirSync(directory);
}
