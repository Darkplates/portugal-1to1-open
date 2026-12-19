import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { localTimeToUtc, timeZoneFor } from '../../engine/solar.js';
import { zoneForLonLat } from '../../../shared/geo.js';

export const SMALL_WATER_BASELINE = 'a8e1a79';
export const opticsVertex = /* glsl */ `
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export function opticsFragment({ waterOpticsGLSL, riverSurfaceGLSL }, before) {
  return /* glsl */ `
${waterOpticsGLSL}
${riverSurfaceGLSL}
float lum(vec3 color) { return dot(color, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  const vec3 N = vec3(0.0, 1.0, 0.0), L = normalize(vec3(0.34, 0.91, -0.23));
  const vec3 A = vec3(0.32, 0.46, 0.61), F = vec3(0.48, 0.59, 0.68), S = vec3(1.0, 0.92, 0.81);
  const float inv = 1.0 / 1024.0;
  float band = floor(gl_FragCoord.y * inv * 8.0);
  float angle = 7.0 + 30.0 * (floor(gl_FragCoord.x * inv * 4.0) / 3.0);
  vec3 V = vec3(0.0, sin(radians(angle)), cos(radians(angle)));
  if (band < 6.0) {
    float profile = band < 1.0 ? 3.0 : band < 3.0 ? 1.0 : 2.0;
    float depth = band == 2.0 ? 8.0 : 2.4;
    float skyExposure = band == 4.0 ? 0.8 : 0.0;
    if (band == 0.0 || band == 1.0 || band == 2.0 || band == 3.0) {
      RiverLight light = urbanRiverLight(profile, depth, vec3(0.0, 18.0, 0.0), N, V, L,
        S, A, F, 1.8, 1.0, 0.1, 0.6, 225.0, 0.0);
      float body = lum(light.body), reflected = lum(light.sky + light.planar);
      gl_FragColor = vec4(body, reflected, reflected / max(0.00001, body + reflected + lum(light.glitter)), 1.0);
    } else {
      vec3 color = waterRadiance(profile, depth, N, V, L, S, A, F, 1.8, 1.0, 0.1, 0.6, skyExposure, 0.02);
      gl_FragColor = vec4(color, 1.0);
    }
  } else {
    if (band > 6.0) V = vec3(0.0, 1.0, 0.0);
    vec3 color = waterRadiance(${before ? '0.0' : '17.0'}, ${before ? '2.4' : '0.18'},
      N, V, L, S, A, F, 1.8, 1.0, 0.1, 0.6, 0.0, 0.0);
    gl_FragColor = vec4(color, 1.0);
  }
}
`;
}

export function harbourSites() {
  const cameras = [
    { name: 'horta-marina-13h', lat: 38.529, lon: -28.628, h: 150, yaw: -1.45, pitch: -0.25, time: 13 },
    { name: 'funchal-harbour', lat: 32.6398, lon: -16.9100, h: 145, yaw: -0.18, pitch: -0.24, time: 13 },
    { name: 'ponta-delgada-harbour', lat: 37.7356, lon: -25.6635, h: 145, yaw: -0.56, pitch: -0.24, time: 13 },
    { name: 'angra-harbour', lat: 38.6515, lon: -27.2150, h: 95, yaw: 0.58, pitch: -0.16, time: 13 },
    { name: 'cascais-harbour', lat: 38.6884, lon: -9.419, h: 95, yaw: -0.49, pitch: -0.28, time: 13 },
    { name: 'sines-harbour', lat: 37.9450, lon: -8.878, h: 160, yaw: -0.77, pitch: -0.12, time: 13 },
    { name: 'nazare-harbour', lat: 39.5816, lon: -9.0756, h: 110, yaw: -0.3, pitch: -0.22, time: 13 },
    { name: 'nazare-north-beach', lat: 39.6046, lon: -9.0850, h: 20.675, yaw: 0.785, pitch: -0.08,
      time: 15, date: '2026-12-21', weather: 'storm' },
    { name: 'guincho', lat: 38.7330, lon: -9.478, h: 90, yaw: -0.03, pitch: -0.19, time: 13 },
  ];
  return Object.fromEntries(cameras.map(shot => {
    const zone = zoneForLonLat(shot.lon, shot.lat);
    return [shot.name, { ...shot, zone, height: shot.h,
      date: localTimeToUtc(shot.date ?? '2026-06-21', shot.time, timeZoneFor(zone)),
      weather: shot.weather ?? 'clear_nortada', shoreLightProbe: true, preciseCoast: true, stormProbe: true }];
  }));
}

export const harbourFragment = shader => shader.replace('gl_FragColor = vec4(color, 1.0);',
  'gl_FragColor = vec4(surfLace, foam, shelter, 1.0);');

export function reportSmallWaters(directory, sites) {
  const opticsFrames = ['before', 'after'].map(version =>
    readFileSync(join(directory, 'small-water-optics-' + version + '.rgba')));
  const optics = opticsFrames.map(rgba => {
    return Array.from({ length: 8 }, (_, band) => {
      const start = ((band * 128 + 64) * 1024 + 128) * 4;
      return [...rgba.subarray(start, start + 3)];
    });
  });
  const [before, after] = optics;
  const rows = ['Coimbra', 'Ribeira', 'Régua', 'Santarém', 'Tagus estuary', 'Tagus inland', 'Cubo 7°', 'Cubo overhead'];
  rows.forEach((name, i) => console.log(name, 'optics RGB8:', before[i], '->', after[i]));
  assert.ok(after[0][2] / 255 >= 0.30 && after[0][0] < before[0][0], 'Coimbra reflected share and body target');
  assert.ok(opticsFrames[0].subarray(128 * 1024 * 4, 768 * 1024 * 4)
    .equals(opticsFrames[1].subarray(128 * 1024 * 4, 768 * 1024 * 4)), 'other reaches remain byte-identical');
  assert.ok(after[7][0] < before[7][0] && after[7][1] < before[7][1] && after[7][2] < before[7][2],
    'Cubo at normal incidence has a darker granite body');
  for (const name of Object.keys(sites)) {
    const frames = ['before', 'after'].map(version => readFileSync(join(directory, name + '-' + version + '.bin.16.rgba')));
    let sheltered = 0, newlySheltered = 0, whiteBefore = 0, whiteAfter = 0, sumBefore = 0, sumAfter = 0;
    let wet = 0, exposedFoam = 0, changed = 0;
    for (let i = 0; i < frames[1].length; i += 4) {
      const [a, b] = frames;
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) changed++;
      if (!a[i + 3] || !b[i + 3]) continue;
      wet++;
      if (b[i + 2] < 128) {
        exposedFoam += Number(b[i] > 31);
        continue;
      }
      sheltered++;
      newlySheltered += Number(a[i + 2] < 128);
      sumBefore += a[i]; sumAfter += b[i];
      whiteBefore += Number(a[i] > 31); whiteAfter += Number(b[i] > 31);
    }
    console.log(name, JSON.stringify({ wet, sheltered, newlySheltered, whiteBefore, whiteAfter, exposedFoam, changed,
      meanBefore: sumBefore / (255 * sheltered), meanAfter: sumAfter / (255 * sheltered) }));
    if (name === 'horta-marina-13h') assert.ok(whiteBefore > 0 && whiteAfter === 0, 'Horta harbour surf is removed');
    if (name === 'nazare-north-beach' || name === 'guincho') {
      assert.equal(changed, 0, name + ' foam mask changed');
      assert.ok(exposedFoam > 0, name + ' must have exposed surf in the control');
    }
  }
}
