import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { zoneForLonLat } from '../../../shared/geo.js';
import { localTimeToUtc, timeZoneFor } from '../../engine/solar.js';
import { WEATHER_NAMES } from '../../sky/weather.js';
import { shoreReflectionFixture } from './w295-probe.mjs';

const GROUP = 'wx-clear-cascais-ref';
const HEIGHTS = {
  'wx-atlantic-cascais': 40,
  'wx-storm-cascais-marina': 25,
  'wx-atl-alcantara-doca': 34,
  'wx-atl-vilamoura': 60,
  [GROUP]: 40,
};

function clearSkyMirror(camera) {
  const fixture = shoreReflectionFixture(camera);
  fixture.texture.fill(Buffer.from([105, 160, 246, 255]));
  return fixture;
}

/** Fixed heights reproduce the evidence HUD, including the dock camera clearance. */
export function harbourWeatherSites(filter) {
  const { cameras } = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/weather-w51.json', import.meta.url), 'utf8'));
  const batch39 = [
    { name: 'cascais-marina-air', lat: 38.688805, lon: -9.415123, h: 90, yaw: 0.695, pitch: -0.25 },
    { name: 'cascais-marina-low', lat: 38.69126, lon: -9.41644, h: 12, yaw: 0, pitch: -0.05 },
    { name: 'horta-marina-air', lat: 38.529305, lon: -28.622555, h: 102, yaw: 0.785, pitch: -0.25 },
    { name: 'vilamoura-marina-air', lat: 37.0738, lon: -8.119, h: 93, yaw: 0.52, pitch: -0.29 },
  ];
  const sites = [
    ...cameras.filter(({ name }) => name in HEIGHTS).map(camera => ({ ...camera, h: HEIGHTS[camera.name] })),
    ...batch39,
  ];
  const reference = sites.find(({ name }) => name === GROUP);
  const matched = WEATHER_NAMES.map(weather => ({ ...reference, name: 'matched-' + weather, weather, matched: true }));
  return Object.fromEntries([...sites, ...matched].filter(({ name }) => !filter || name.includes(filter)).map(shot => {
    const zone = zoneForLonLat(shot.lon, shot.lat);
    return [shot.name, {
      ...shot, zone, height: shot.h, date: localTimeToUtc('2026-06-21', shot.time ?? 15, timeZoneFor(zone)),
      weather: shot.weather ?? 'clear_nortada', preciseCoast: true, stormProbe: true,
      sprayProbe: true, shoreLightProbe: true, harbourWeatherProbe: true,
      shoreReflectionFixture: clearSkyMirror,
    }];
  }));
}

export function harbourWeatherFragment(shader) {
  const anchor = 'float stormFetch = stormExposure';
  const normal = 'vec3 N = normalize(vNormalOcean';
  const color = 'gl_FragColor = vec4(color, 1.0);';
  assert.ok([anchor, normal, color].every(marker => shader.includes(marker)));
  const candidate = shader.includes('float basinDeck =');
  // Matches the incidence, position, weather, sky and exposure. The
  // two diagnostic draws differ only in the water class and its filter.
  return 'uniform int oProbeTerm;\n' + shader
    .replace(anchor, `
  float probeBasin = max(0.0, coastProfile(rasterOccupancy));
  if (oProbeTerm == 18) {
    calm = shelter = coast.w = region.x = 0.0;
    ${candidate ? 'profile = 0.0;' : ''}
  }
  ${anchor}`)
    .replace(/vec3 N = (normalize\(vNormalOcean[^;]+);/, 'vec3 N = oProbeTerm >= 17 ? vec3(0.0, 1.0, 0.0) : $1;')
    .replace(color, `${color}
  if (oProbeTerm == 16) gl_FragColor.rgb = vec3(probeBasin,
    ${candidate ? 'basinDeck' : 'overcast'}, foam);
  if (oProbeTerm >= 17) {
    float luminance = dot(skyReflection, STORM_LUMINANCE);
    gl_FragColor.rgb = vec3(sqrt(clamp(luminance, 0.0, 1.0)), probeBasin, 0.0);
  }`);
}

const luma = (rgba, offset) => (0.2126 * rgba[offset] + 0.7152 * rgba[offset + 1] + 0.0722 * rgba[offset + 2]) / 255;
const blue = (rgba, offset) => (rgba[offset + 2] - rgba[offset]) / 255;
const rounded = value => Number(value.toFixed(5));

export function reportHarbourWeather(directory, sites) {
  for (const [id, { weather, matched }] of Object.entries(sites)) {
    const fixture = variant => join(directory, `${id}-${variant}.bin`);
    const read = (variant, term) => readFileSync(fixture(variant) + `.${term}.rgba`);
    assert.ok(readFileSync(fixture('before')).equals(readFileSync(fixture('after'))),
      id + ' changed the draw inputs or uniforms');
    const before = read('before', 0), after = read('after', 0);
    const classified = read('after', 16);
    const oldMask = read('before', 16);
    const shelteredSky = matched ? read('after', 17) : null;
    const openSky = matched ? read('after', 18) : null;
    let pixels = 0, lit = 0, foam = 0, changed = 0, outside = 0;
    let beforeLuma = 0, afterLuma = 0, beforeBlue = 0, afterBlue = 0, oldDeck = 0;
    let basinMean = 0, openMean = 0;
    for (let i = 0; i < classified.length; i += 4) {
      const changedPixel = before.readUInt32LE(i) !== after.readUInt32LE(i);
      if (!classified[i + 3] || classified[i] < 128) {
        outside += Number(changedPixel);
        continue;
      }
      pixels++;
      changed += Number(changedPixel);
      lit += Number(classified[i + 1] >= 243);
      oldDeck += Number(oldMask[i + 1] >= 243);
      foam += Number(classified[i + 2] > 31);
      beforeLuma += luma(before, i);
      afterLuma += luma(after, i);
      beforeBlue += blue(before, i);
      afterBlue += blue(after, i);
      if (matched) {
        basinMean += (shelteredSky[i] / 255) ** 2;
        openMean += (openSky[i] / 255) ** 2;
      }
    }
    const ratio = basinMean / openMean;
    const result = {
      pixels, changed, outside, oldDeck, lit, foam,
      luma: [beforeLuma, afterLuma].map(sum => rounded(sum / pixels)),
      blueMinusRed: [beforeBlue, afterBlue].map(sum => rounded(sum / pixels)),
      matchedLuma: matched ? [basinMean, openMean].map(sum => rounded(sum / pixels)) : undefined,
      ratio: matched ? rounded(ratio) : undefined,
    };
    console.log(id, JSON.stringify(result));
    assert.ok(pixels > 1000, id + ' needs enough sheltered surface in view');
    if (weather === 'storm' || weather === 'atlantic_front') {
      assert.ok(lit > 0.9 * pixels && oldDeck === 0, id + ' should light the basin with the live deck');
      assert.ok(afterLuma <= 0.85 * beforeLuma, id + ' should dim the basin under the deck');
      assert.ok(afterBlue <= 0.5 * beforeBlue, id + ' should remove the clear-sky blue cast');
      assert.ok(foam < 0.01 * pixels, id + ' should suppress basin whitecaps');
    } else {
      assert.ok(before.equals(after), id + ' must be byte-identical with weather optics inactive');
    }
    if (matched) assert.ok(Math.abs(ratio - 1) <= 0.15, id + ' reflected sky luma should match open sea');
  }
}
