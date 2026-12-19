import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { localTimeToUtc, solarPosition } from '../../engine/solar.js';
import { goldenExposure, twilightExposure } from '../../render/pipeline.js';
import { FULLSCREEN_VERTEX } from '../../render/shaders.js';
import { AERIAL_GLSL, diffuseSkyLight, solarLightAt } from '../atmosphere.js';
import { createWeather } from '../weather.js';
import { skySite } from './horizon-profile.mjs';

const facadeShot = ['Lisbon facades at 8°', 0, 38.7104, -9.1310, 110, -1.2, -0.18,
  20 + 14 / 60, 6, 21, 'clear_nortada'];

export function facadeSite(baseline) {
  const site = skySite(facadeShot);
  const [, , lat, lon, height, , , hour] = facadeShot;
  const { elevation, geometricElevation } = solarPosition(lat, lon, localTimeToUtc('2026-06-21', hour, 'Europe/Lisbon'));
  const sunUp = Math.sin(elevation * Math.PI / 180);
  const { cloudCover, storm } = createWeather({ initial: site.preset }).getState();
  const { skyHaze } = site.uniforms;
  for (const [suffix, direct, diffuse] of [
    ['', solarLightAt, diffuseSkyLight],
    ...(baseline ? [['Before', baseline.solarLightAt, baseline.diffuseSkyLight]] : []),
  ]) {
    const beam = direct(height, geometricElevation, elevation, skyHaze, cloudCover);
    const fill = diffuse(elevation, cloudCover, storm, 0, true);
    const ground = fill.groundBounce ?? [0.159, 0.098, 0.068];
    Object.assign(site.uniforms, {
      ['facadeBeam' + suffix]: beam.color.map(channel => channel * beam.intensity),
      ['facadeHemi' + suffix]: fill.ambient.map((channel, i) => (channel + ground[i]) * fill.hemisphereIntensity / 2),
      ['facadeEnvironment' + suffix]: fill.environmentIntensity,
    });
  }
  site.uniforms.facadeTwilight = twilightExposure(sunUp, cloudCover);
  site.uniforms.facadeGolden = goldenExposure(sunUp, cloudCover);
  site.uniforms.facadeElevation = elevation;
  return site;
}

export const facadePairs = {
  facadeSurface: [FULLSCREEN_VERTEX, /* glsl */ `
    out vec4 fragColor;
    ${AERIAL_GLSL}
    uniform sampler2D tSkyView, tAerialPerspective;
    uniform vec3 uSunDir, facadeBeam, facadeHemi;
    uniform float facadeEnvironment;
    void main() {
      vec3 forward = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
      vec3 n = gl_FragCoord.x < 1.0 ? forward : -forward;
      vec3 right = vec3(n.z, 0.0, -n.x);
      // Cosine-weighted hemisphere quadrature approximates the PMREM diffuse mip.
      vec3 irradiance = vec3(0.0);
      for (int i = 0; i < 64; i++) {
        float radial = sqrt((float(i) + 0.5) / 64.0);
        float azimuth = float(i) * 2.39996323;
        vec3 direction = n * sqrt(1.0 - radial * radial) +
          radial * (right * cos(azimuth) + vec3(0.0, sin(azimuth), 0.0));
        irradiance += portugalSkyDecode(texture(tSkyView, portugalSkyAngles(direction, uSunDir)).rgb);
      }
      const float pi = 3.14159265359;
      vec3 key = facadeBeam * max(dot(n, uSunDir), 0.0);
      vec3 diffuse = vec3(0.58 / pi) * (key + facadeHemi + irradiance * (pi / 64.0) * facadeEnvironment);
      vec4 air = portugalSampleAerial(tAerialPerspective, -forward, uSunDir, 80.0);
      fragColor = vec4(diffuse * air.a + air.rgb, 1.0);
    }
  `],
  facadeScene: [FULLSCREEN_VERTEX, /* glsl */ `
    in vec2 vUv;
    out vec4 fragColor;
    uniform sampler2D tSurfaces;
    uniform bool uShadowFrame;
    void main() {
      vec3 lit = texelFetch(tSurfaces, ivec2(0, 0), 0).rgb;
      vec3 shade = texelFetch(tSurfaces, ivec2(1, 0), 0).rgb;
      // Keep swatch centres at x=.25 and .75 in both metering compositions.
      bool key = abs(vUv.x - 0.25) < (uShadowFrame ? 0.025 : 0.14);
      vec3 background = uShadowFrame ? shade * 0.55 : vec3(0.23, 0.29, 0.38);
      vec3 color = key ? lit : vUv.x > 0.60 && vUv.x < 0.90 ? shade : background;
      fragColor = vec4(color, 1.0);
    }
  `],
};

function swatch(file, index) {
  return [0, 4, 8].map(channel => file.readFloatLE(index * 16 + channel));
}

function colour([r, g, b]) {
  const X = 0.4124564*r + 0.3575761*g + 0.1804375*b;
  const Y = 0.2126729*r + 0.7151522*g + 0.0721750*b;
  const Z = 0.0193339*r + 0.1191920*g + 0.9503041*b;
  const n = (X/(X+Y+Z) - 0.3320) / (0.1858 - Y/(X+Y+Z));
  return { cct: Math.round(449*n**3 + 3525*n**2 + 6823.3*n + 5520.33), luminance: Number(Y.toFixed(5)) };
}

export function reportFacades(directory, site, baseline) {
  assert.ok(Math.abs(site.uniforms.facadeElevation - 8) < 0.1);
  const variants = baseline ? ['Before', ''] : [''];
  for (const suffix of variants) {
    const surface = readFileSync(join(directory, `facadeSurface${suffix}.bin`));
    const hdr = [0, 1].map(pixel => colour(swatch(surface, pixel)));
    console.log(`Neutral plaster, sun at ${site.uniforms.facadeElevation.toFixed(2)}° (${suffix || 'after'}); linear HDR`, hdr);
    for (const framing of ['balanced', 'shadow']) {
      const frame = readFileSync(join(directory, `facade-${framing}${suffix}.bin`));
      const [sun, shade] = [40, 120].map(pixel => colour(swatch(frame, pixel)));
      console.log(`${framing}: sun and shade, linear display`, sun, shade);
      if (suffix) continue;
      assert.ok(sun.cct >= 2900 && sun.cct <= 4350, JSON.stringify(sun));
      assert.ok(shade.cct >= 7300 && shade.cct <= 15_000, JSON.stringify(shade));
      assert.ok(sun.luminance >= 0.24 && sun.luminance <= 0.72, JSON.stringify(sun));
      assert.ok(shade.luminance >= 0.015 && shade.luminance <= 0.13, JSON.stringify(shade));
      assert.ok(sun.luminance / shade.luminance > 4);
    }
  }
  console.log('Facade colour and luminance checks passed');
}
