import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../buildings/build.js';
import { buildAreas, buildRoads } from '../ground/build.js';
import { buildTerrain, terrainSampler } from '../ground/terrain.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../engine/solar.js';
import { crowdGeometry, SHOE_SIDE, SOLE_HEIGHT, SOLE_OFFSET } from '../life/crowd-geometry.js';
import { gridConvergence, rotateToGrid } from '../sky/astronomy.js';
import { removeStaleRuns } from './stale-runs.mjs';
import { AERIAL_FRAGMENT, AERIAL_GLSL, diffuseSkyLight, goldenSurfaceLight, solarLightAt, SKY_VIEW_FRAGMENT, TRANSMITTANCE_FRAGMENT,
  MULTISCATTER_FRAGMENT } from '../sky/atmosphere.js';
import { SHADOW_FRAGMENT, SKY_QUALITY } from '../sky/clouds.js';
import { fogGLSL } from '../sky/chunks.js';
import { SKY_FRAGMENT } from '../sky/display.js';
import { makeNoiseVolume, makeWeatherMap } from '../sky/noise.js';
import { coastalHumidity, createWeather } from '../sky/weather.js';
import { daylightPairs } from '../sky/tools/daylight-profile.mjs';
import { skySite } from '../sky/tools/horizon-profile.mjs';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { THREE as meshFixture } from '../../test/life/three.mjs';
import { linearLuminance, lowerFrameLighting } from '../../tools/qa/lighting-metrics.mjs';
import { createLisbonLut } from './grade.js';
import { goldenExposure, twilightExposure } from './pipeline.js';
import { cascadeDepthPadding, cascadeFootprint, cascadeSlices, distantShadowFade, PRESETS, snapDelta } from './settings.js';
import { CascadedShadows } from './shadows.js';
import { fitStreetShadow, isStreetShadowHeight, streetShadowSlices } from './street-shadows.js';

const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: native Windows ANGLE DLLs unavailable');
  process.exit(0);
}

const city = process.argv.includes('--city');
const baseline = process.argv.includes('--baseline');
const golden = process.argv.includes('--golden');
const street = process.argv.includes('--street');
const includeTour = process.argv.includes('--tour');
const here = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const radians = Math.PI / 180;
const width = 640, height = 360;
const halfY = Math.tan(67 * radians / 2);
const halfX = halfY * width / height;
const near = 0.1, far = 125000;
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = a => a.map(x => x / Math.hypot(...a));
const add = (a, b, scale = 1) => a.map((x, i) => x + scale * b[i]);
const affine = rows => [0, 1, 2, 3].flatMap(c => rows.map(row => row[c]).concat(c === 3 ? 1 : 0));
const luma = rgb => dot(rgb, [0.2126, 0.7152, 0.0722]);
const shadedSurface = 'fragColor = vec4(albedo * (fill + beam * (facing * visibleSun)) / 3.14159265, visibleSun);';

function cameraRig(shot, origin, sun, preset = PRESETS.high, groundHeight = null) {
  const { h, yaw, pitch } = shot;
  const eye = [0, h, 0];
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const forward = [-Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw)*Math.cos(pitch)];
  const up = cross(right, forward);
  const back = forward.map(x => -x);
  const view = v => [dot(v, right), dot(v, up), dot(v, back)];
  const viewFromWorld = affine([right, up, back].map(axis => [...axis, -dot(axis, eye)]));
  const lightRight = unit(cross(Math.abs(sun[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0], sun));
  const lightUp = cross(sun, lightRight);
  const halfDiagonal = Math.hypot(halfX, halfY);
  const sizes = cascadeSlices(near, far, preset.splits);
  const original = sizes.map((slice, i) => ({
    ...slice,
    resolution: preset.maps[i],
    ...cascadeFootprint(sizes[i - 1]?.fade ?? slice.start, slice.end, halfDiagonal, preset.maps[i]),
  }));
  const slices = isStreetShadowHeight(h, groundHeight) ? streetShadowSlices(original, halfDiagonal) : original;
  const uniforms = {
    viewFromWorld, lens: [halfX, halfY, (far + near)/(near - far), 2*far*near/(near - far)],
    w13SunView: view(sun), w13ShadowRightView: view(lightRight), w13ShadowUpView: view(lightUp),
    viewUp: view([0, 1, 0]), w13StreetShadow: Number(slices !== original),
    w13DistantShadowFade: distantShadowFade(sun[1]),
    w13SliceEnds: [...slices.map(s => s.end), 0], w13SliceFades: [...slices.map(s => s.fade), 0],
  };
  for (const [i, slice] of slices.entries()) {
    const { radius: depthRadius, resolution, offset } = original[i];
    let { radius, texel } = slice;
    let centre = add(eye, forward, offset);
    if (i === 0 && slices !== original) {
      const axis = ([x, y, z]) => ({ x, y, z });
      const fit = fitStreetShadow(slice, halfX, halfY, axis(view(lightRight)), axis(view(lightUp)));
      ({ radius, texel } = fit);
      centre = add(centre, lightRight, fit.rightOffset - offset * dot(forward, lightRight));
      centre = add(centre, lightUp, fit.upOffset - offset * dot(forward, lightUp));
    }
    for (const axis of [lightRight, lightUp]) {
      centre = add(centre, axis, snapDelta(dot(centre, axis), dot(origin, axis), texel));
    }
    const padding = cascadeDepthPadding(depthRadius, sun[1]);
    const span = 2*depthRadius + padding + 4 - 0.5;
    const weights = [1/(2*radius), 1/(2*radius), -1/span];
    const offsets = [0.5, 0.5, (depthRadius + padding - 0.5)/span];
    const axes = [lightRight, lightUp, sun];
    const matrix = (localAxes, relativeCentre) => affine(localAxes.map((axis, k) =>
      [...axis.map(x => x * weights[k]), offsets[k] - dot(axes[k], relativeCentre) * weights[k]]));
    uniforms[`mapFromWorld[${i}]`] = matrix(axes, centre);
    uniforms[`w13ShadowFromView[${i}]`] = matrix(axes.map(view), add(centre, eye, -1));
    uniforms[`w13ShadowParams[${i}]`] = [1/resolution, texel/span, 1/span];
  }
  return uniforms;
}

function compiledFilter(Shadows) {
  const shader = { uniforms: {}, fragmentShader: `
    #include <packing>
    #include <lights_pars_begin>
    void main() {
      vec3 geometryPosition = viewPosition;
      vec3 geometryNormal = normalize(cross(dFdx(viewPosition), dFdy(viewPosition)));
      Light directLight = Light(w13SunView, vec3(1));
      #include <lights_fragment_begin>
      float facing = max(0.0, dot(geometryNormal, w13SunView));
      float visibleSun = directLight.color.r;
      ${shadedSurface}
    }
  ` };
  const material = { isMeshStandardMaterial: true, onBeforeCompile() {}, addEventListener() {} };
  const Stub = class {};
  new Shadows({ THREE: { Vector2: Stub, Vector3: Stub, DirectionalLight: Stub, Matrix4: Stub, Material: Stub,
    ShaderChunk: { lights_fragment_begin: 'getDirectionalLightInfo( directionalLight, directLight );' } } })
    .addMaterial(material);
  material.onBeforeCompile(shader);
  return shader.fragmentShader.replace('#include <packing>', packing)
    .replace('#include <lights_pars_begin>', '')
    .replace('getDirectionalLightInfo( directionalLight, directLight );', '');
}

// RGBA8 orthographic depth with the same byte weights as Three.js r170.
const packing = /* glsl */ `
  float unpackRGBAToDepth(vec4 bytes) {
    return dot(bytes, vec4(255.0/256.0, 255.0/65536.0, 255.0/16777216.0, 1.0/16777216.0));
  }
  vec4 packDepth(float d) {
    vec3 digits = floor(fract(d * vec3(1.0, 256.0, 65536.0)) * 256.0);
    return vec4(digits / 255.0, fract(d * 16777216.0));
  }
`;

const geometryVertex = /* glsl */ `
  in vec3 position, color;
  uniform vec4 lens;
  uniform mat4 viewFromWorld, lightMatrix;
  uniform bool depthPass;
  out vec3 viewPosition, albedo, localPoint;
  void main() {
    vec4 point = vec4(position, 1.0);
    viewPosition = (viewFromWorld * point).xyz;
    localPoint = position;
    albedo = color;
    if (depthPass) {
      gl_Position = vec4((lightMatrix * point).xyz * 2.0 - 1.0, 1.0);
    } else {
      gl_Position = vec4(viewPosition.xy / lens.xy, viewPosition.z * lens.z + lens.w, -viewPosition.z);
    }
  }
`;
const header = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
#define texture2D texture
`;
const output = 'out vec4 fragColor;\n';
const sceneFragment = `
  in vec3 viewPosition, albedo;
  uniform vec3 beam, fill;
  uniform bool receiveShadow;
  struct Light { vec3 direction; vec3 color; };
`;
const shadowDistance = /* glsl */ `
  float blockerDistance(sampler2D map, mat4 matrix, vec3 position) {
    vec3 uvz = (matrix * vec4(position, 1)).xyz;
    if (any(lessThan(uvz, vec3(0))) || any(greaterThan(uvz, vec3(1)))) return 0.0;
    float span = 1.0 / length(vec3(matrix[0].z, matrix[1].z, matrix[2].z));
    return max(0.0, uvz.z - unpackRGBAToDepth(texture(map, uvz.xy))) * span;
  }
  float blockerDistance(vec3 position) {
    float d = -position.z;
    if (d < w13SliceEnds.x) return blockerDistance(w13ShadowMaps[0], w13ShadowFromView[0], position);
    if (d < w13SliceEnds.y) return blockerDistance(w13ShadowMaps[1], w13ShadowFromView[1], position);
    if (d < w13SliceEnds.z) return blockerDistance(w13ShadowMaps[2], w13ShadowFromView[2], position);
    return 0.0;
  }
`;
const sampleFragment = `
  in vec2 vUv;
  uniform mat4 viewFromWorld;
  uniform float blockHeight, sampleReach;
  out vec4 fragColor;
  void main() {
    float row = vUv.y * 12.0;
    // Sample open ground behind the block, its roof, and its sunward wall.
    vec3 p = row < 4.0 ? vec3(0, 0, -6.0 - sampleReach * vUv.x) :
      row < 8.0 ? vec3((vUv.x - 0.5) * 10.0, blockHeight, -6.0 + row - 4.0) :
      vec3((vUv.x - 0.5) * 10.0, blockHeight * (row - 8.0) / 4.0, 6.0);
    if (row < 4.0) p.x = (row - 2.0) * 0.1;
    vec3 viewPosition = (viewFromWorld * vec4(p, 1)).xyz;
`;

function blockFixture(h) {
  const quad = (a, b, c, d) => [a, b, c, a, c, d];
  const roof = quad([-6, h, 6], [6, h, 6], [6, h, -6], [-6, h, -6]);
  const sunward = quad([-6, 0, 6], [6, 0, 6], [6, h, 6], [-6, h, 6]);
  const coordinates = points => new Float32Array(points.flatMap(p => [...p, 0.58, 0.58, 0.58]));
  return Buffer.from(coordinates([...roof, ...sunward]).buffer);
}

function cityGeometry(shot) {
  const zone = zoneForLonLat(shot.lon, shot.lat);
  const [e, n] = project(zone, shot.lon, shot.lat);
  const [tx, ty] = tileOf(0, e, n);
  const casters = [], receivers = [];
  let tiles = 0;
  for (let x = tx - 2; x <= tx + 2; x++) {
    for (let y = ty - 2; y <= ty + 2; y++) {
      const path = join(root, 'data/tiles-v8', String(zone), '0', String(x), `${y}.bin.gz`);
      if (!existsSync(path)) continue;
      const tile = decodeTile(gunzipSync(readFileSync(path)));
      tiles++;
      for (const mesh of [...buildBuildings(tile, { detail: 1 }), buildTerrain(tile, { level: 1 }).meshes[0]]) {
        const terrain = mesh.key === 'gnd.terrain';
        const colors = mesh.colors ?? mesh.attrs?.aColor?.array;
        const positions = mesh.positions;
        const output = new Float32Array(mesh.indices.length * 6);
        for (const [j, index] of mesh.indices.entries()) {
          const i = index * 3, at = j * 6;
          output[at] = positions[i] + tile.originX - e;
          output[at + 1] = positions[i + 1];
          output[at + 2] = positions[i + 2] - tile.originY + n;
          for (let k = 0; k < 3; k++) {
            output[at + 3 + k] = colors ? colors[i + k] / 255 : (terrain ? [0.29, 0.25, 0.20][k] : 0.58);
          }
        }
        (terrain ? receivers : casters).push(Buffer.from(output.buffer));
      }
    }
  }
  assert.ok(tiles > 0, 'No v8 tiles for the city profile');
  console.log(`${shot.name}: ${tiles} tiles, ${casters.reduce((n, b) => n + b.length/72, 0)} casting triangles`);
  return { zone, origin: [e, 0, -n], casters: Buffer.concat(casters), ground: Buffer.concat(receivers) };
}

const streetCameras = ['moura-eye', 'castelo-de-vide-eye', 'marvao-eye'];
const streetWidth = 1280, streetHeight = 720;
const streetBaseline = '9bd21f8';
// Fixed traced segments on the 720p receiver mask. Coordinates start at the top left.
const streetEdges = {
  'moura-eye': { first: 420, last: 567, cross: 870, slope: 2.47, direction: 1 },
  'castelo-de-vide-eye': { first: 421, last: 705, cross: 644, slope: 0.75, direction: -1 },
  'marvao-eye': { first: 637, last: 747, cross: 393, slope: 0.134, direction: 1, horizontal: true },
};

function streetGeometry(shot) {
  const zone = zoneForLonLat(shot.lon, shot.lat);
  const [e, n] = project(zone, shot.lon, shot.lat);
  const [tx, ty] = tileOf(0, e, n);
  const casters = [], receivers = [];
  let groundHeight;
  for (let x = tx - 2; x <= tx + 2; x++) {
    for (let y = ty - 2; y <= ty + 2; y++) {
      const path = join(root, 'data/tiles-v10', String(zone), '0', String(x), `${y}.bin.gz`);
      if (!existsSync(path)) continue;
      const tile = decodeTile(gunzipSync(readFileSync(path)));
      const terrain = buildTerrain(tile, { level: 1 });
      if (x === tx && y === ty) groundHeight = terrainSampler(tile)(e - tile.originX, n - tile.originY);
      const append = (buffers, target) => {
        for (const { positions, indices } of buffers) {
          const output = new Float32Array(indices.length * 6);
          for (let j = 0; j < indices.length; j++) {
            const i = indices[j] * 3, at = j * 6;
            output[at] = positions[i] + tile.originX - e;
            output[at + 1] = positions[i + 1];
            output[at + 2] = positions[i + 2] - tile.originY + n;
          }
          target.push(Buffer.from(output.buffer));
        }
      };
      append(buildBuildings(tile, { detail: 1 }), casters);
      append(terrain.meshes, receivers);
      // Distant control coverage needs only the continuous receiver mesh.
      if (Math.abs(x - tx) <= 1 && Math.abs(y - ty) <= 1 && shot.h === undefined) {
        append(buildRoads(tile), receivers);
        append(buildAreas(tile), receivers);
      }
    }
  }
  assert.ok(Number.isFinite(groundHeight), `Missing v10 centre tile for ${shot.name}`);
  const sun = rotateToGrid(solarPosition(shot.lat, shot.lon,
    localTimeToUtc(shot.date, shot.time, timeZoneFor(zone))).direction, gridConvergence(zone, shot.lon, shot.lat));
  return { origin: [e, 0, -n], groundHeight, sun, casters: Buffer.concat(casters), ground: Buffer.concat(receivers) };
}

function visibilityStats(rgba) {
  let ground = 0, shadow = 0, coverage = 0;
  for (let p = 0; p < rgba.length; p += 4) {
    if (rgba[p + 3] !== 255) continue;
    ground++;
    shadow += Number(rgba[p] < 128);
    coverage += 1 - rgba[p] / 255;
  }
  return { ground, shadow, coverage: Math.round(coverage) };
}

function walkerContactFixture(groundHeight) {
  const { attributes, index } = crowdGeometry(meshFixture, 'walkerNear');
  const pack = vertices => Buffer.from(Float32Array.from(vertices.flatMap(point => [...point, 0, 0, 0])).buffer);
  const a = [-10, groundHeight, 2], b = [10, groundHeight, 2];
  const c = [10, groundHeight, -20], d = [-10, groundHeight, -20];
  return {
    casters: pack(Array.from(index.array, vertex => {
      const [x, y, z] = attributes.position.array.subarray(vertex * 3, vertex * 3 + 3);
      return [x, y + groundHeight - SOLE_HEIGHT, z - 4];
    })),
    ground: pack([a, b, c, a, c, d]),
  };
}

function walkerContactStats(rgba, rig, groundHeight, sun) {
  const m = rig.viewFromWorld;
  const step = 0.002;
  let first = null;
  for (let distance = 0; distance <= 0.18; distance += step) {
    const point = [SHOE_SIDE - distance * sun[0], groundHeight, -4 + SOLE_OFFSET - distance * sun[2], 1];
    const [x, y, z] = [0, 1, 2].map(j => point.reduce((sum, p, k) => sum + p * m[k * 4 + j], 0));
    const px = Math.floor(streetWidth / 2 * (1 - x / (z * rig.lens[0])));
    const py = Math.floor(streetHeight / 2 * (1 - y / (z * rig.lens[1])));
    const p = (py * streetWidth + px) * 4;
    if (rgba[p + 3] !== 255) continue;
    first ??= { distance, visibility: rgba[p] / 255 };
    if (rgba[p] < 128) return { ...first, firstShadow: distance };
  }
  return first;
}

function edgeStats(rgba, edge) {
  const { first, last, cross, slope, direction, horizontal } = edge;
  const scale = Math.hypot(slope, 1);
  const points = [];
  for (let scan = first; scan <= last; scan++) {
    const expected = cross + slope * (scan - first);
    const pixel = across => {
      const x = horizontal ? scan : across, y = horizontal ? across : scan;
      return ((streetHeight - 1 - y) * streetWidth + x) * 4;
    };
    const crossings = (level, start, end) => {
      const hits = [];
      for (let across = Math.max(0, start); across < Math.min(horizontal ? streetHeight - 1 : streetWidth - 1, end); across++) {
        const a = pixel(across), b = pixel(across + 1);
        if (rgba[a + 3] !== 255 || rgba[b + 3] !== 255) continue;
        const dark = rgba[a], light = rgba[b];
        if (direction * (light - dark) <= 0 || (dark < level) === (light < level)) continue;
        hits.push({ across: across + (level - dark) / (light - dark), depth: rgba[a + 1] * 40 / 255 });
      }
      return hits;
    };
    const centre = Math.round(expected);
    const hit = crossings(127.5, centre - 25, centre + 25)
      .sort((a, b) => Math.abs(a.across - expected) - Math.abs(b.across - expected))[0];
    if (!hit) continue;
    const [leftLevel, rightLevel] = direction === 1 ? [25.5, 229.5] : [229.5, 25.5];
    const left = crossings(leftLevel, Math.floor(hit.across) - 15, Math.ceil(hit.across)).at(-1);
    const right = crossings(rightLevel, Math.floor(hit.across), Math.ceil(hit.across) + 15)[0];
    const width = left && right ? (right.across - left.across) / scale : NaN;
    points.push({ scan, ...hit, width });
  }
  const residuals = [];
  for (let i = 8; i < points.length - 8; i++) {
    const window = points.slice(i - 8, i + 9);
    if (window.at(-1).scan - window[0].scan !== 16) continue;
    const line = window.reduce((sum, p) => sum + p.across, 0) / window.length;
    residuals.push({ depth: points[i].depth, px: Math.abs(points[i].across - line) / scale });
  }
  assert.ok(residuals.length >= 70, 'The same shadow edge must be visible across the measured crop');
  const quantile = (values, q) => values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * q)];
  const errors = residuals.map(p => p.px);
  return {
    rows: residuals.length,
    depths: [points[0].depth, points.at(-1).depth],
    p95: quantile(errors, 0.95),
    max: Math.max(...errors),
    maxAt4to7m: quantile(residuals.filter(p => p.depth >= 4 && p.depth < 7).map(p => p.px), 1),
    widthNear2m: quantile(points.filter(p => p.depth >= 1.8 && p.depth <= 2.4 && Number.isFinite(p.width))
      .map(p => p.width), 0.5),
  };
}

function streetFitSummary(rig) {
  const cascades = rig.w13SliceEnds.filter(end => end > 0);
  return cascades.map((end, i) => {
    const [inverseResolution, depthPerTexel, depthPerMetre] = rig[`w13ShadowParams[${i}]`];
    const texel = depthPerTexel / depthPerMetre;
    return { end, fade: rig.w13SliceFades[i], texel, width: texel / inverseResolution, depth: 1 / depthPerMetre };
  });
}

function measureWalls(rgba, mask) {
  const palettes = new Map();
  for (let p = 0; p < width * Math.floor(height * 0.6) * 4; p += 4) {
    const side = mask[p + 3];
    if (side !== 1 && side !== 2) continue;
    const colour = mask.readUIntBE(p, 3);
    if (!palettes.has(colour)) palettes.set(colour, { lit: [], shade: [] });
    const { lit, shade } = palettes.get(colour);
    (side === 2 ? lit : shade).push(linearLuminance(rgba, p));
  }
  const commonCount = group => Math.min(group.lit.length, group.shade.length);
  const pair = [...palettes.entries()].sort((a, b) => commonCount(b[1]) - commonCount(a[1]))[0];
  assert.ok(pair && commonCount(pair[1]) >= 30, 'No well-sampled wall colour in both sun and shadow');
  const [colour, { lit, shade }] = pair;
  const median = samples => samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)];
  return { colour: colour.toString(16).padStart(6, '0'), litPixels: lit.length, shadePixels: shade.length,
    lit: median(lit), shade: median(shade) };
}

function cityLighting(shot, zone, atmosphere) {
  const { lat, lon, date, time, h, weather } = shot;
  const solar = solarPosition(lat, lon, localTimeToUtc(date, Math.round(time * 60) / 60, timeZoneFor(zone)));
  const sun = rotateToGrid(solar.direction, gridConvergence(zone, lon, lat));
  const { cloudCover, haze, storm } = createWeather({ initial: weather }).getState();
  const sunlight = atmosphere.solarLightAt(h, solar.geometricElevation, solar.elevation,
    haze * (0.90 + 0.32*coastalHumidity(zone, lat, lon)), cloudCover);
  const sky = atmosphere.diffuseSkyLight(solar.elevation, cloudCover, storm, 0, true);
  const nightFraction = Math.max(0, Math.min(1, (solar.elevation + 8) / 11));
  return {
    sun, elevation: solar.elevation, night: 1 - nightFraction**2 * (3 - 2*nightFraction),
    beam: sunlight.color.map(c => c * sunlight.intensity),
    fill: sky.ambient.map((c, channel) =>
      (c + sky.groundBounce[channel]) * sky.hemisphereIntensity/2 + c*sky.environmentIntensity),
    skyColor: sky.ambient,
    twilight: twilightExposure(sun[1], cloudCover), golden: goldenExposure(sun[1], cloudCover),
  };
}

async function loadW136(path) {
  const source = execFileSync('git', ['show', `0ec2b81:${path}`], { cwd: root, encoding: 'utf8' });
  return import('data:text/javascript,' + encodeURIComponent(source));
}

removeStaleRuns(here, '.shadow-profile-');
const directory = mkdtempSync(join(here, '.shadow-profile-'));
const write = (name, value) => writeFileSync(join(directory, name), value);
const read = name => readFileSync(join(directory, name));
const config = (name, values) => write(name, Object.entries(values)
  .map(([key, value]) => `${key} ${[].concat(value).join(' ')}`).join('\n'));
try {
  const filters = [['Current', compiledFilter(CascadedShadows)]];
  if (baseline) {
    const previous = execFileSync('git', ['show', 'a346537:client/render/shadows.js'], { cwd: root, encoding: 'utf8' })
      .replace("'./settings.js'", JSON.stringify(new URL('./settings.js', import.meta.url).href));
    const old = await import('data:text/javascript,' + encodeURIComponent(previous));
    filters.unshift(['Before', compiledFilter(old.CascadedShadows)]);
  }
  const pairs = {
    depth: [geometryVertex, output + packing + 'void main() { fragColor = packDepth(gl_FragCoord.z); }'],
    ...Object.fromEntries(['lookMeter', 'lookReduce', 'lookExposure', 'lookPost']
      .map(name => [name, daylightPairs[name]])),
  };
  for (const [label, filter] of filters) {
    pairs['city' + label] = [geometryVertex, output + sceneFragment + filter];
    pairs['block' + label] = [daylightPairs.lookPost[0],
      'uniform bool receiveShadow;\n' + packing + filter.slice(filter.indexOf('uniform int w13CascadeCount;'), filter.indexOf('void main()')) +
      sampleFragment + `
        vec3 geometryNormal = normalize(cross(dFdx(viewPosition), dFdy(viewPosition)));
        float visibility = ${label === 'Before' ? 'w13SunVisibility(viewPosition, geometryNormal)' : 'w13SunVisibility(viewPosition)'};
        fragColor = vec4(visibility);
      }`];
  }
  if (street) {
    const source = execFileSync('git', ['show', `${streetBaseline}:client/render/shadows.js`],
      { cwd: root, encoding: 'utf8' })
      .replace("'./settings.js'", JSON.stringify(new URL('./settings.js', import.meta.url).href));
    const { CascadedShadows: Before } = await import('data:text/javascript,' + encodeURIComponent(source));
    for (const [label, Shadows] of [['Before', Before], ['Current', CascadedShadows]]) {
      pairs['street' + label] = [geometryVertex,
        output + sceneFragment + 'uniform bool streetReceiver;\n' + compiledFilter(Shadows)
          .replace(shadedSurface, `fragColor = vec4(visibleSun,
            min(1.0, -viewPosition.z / 40.0), facing, streetReceiver ? 1.0 : 0.5);`)];
    }
  }
  if (city) {
    pairs.cityProbe = [geometryVertex, output + sceneFragment + filters.at(-1)[1]
      .replace('void main()', shadowDistance + 'void main()')
      .replace(shadedSurface,
        'fragColor = vec4(blockerDistance(viewPosition) / 510.0, facing, visibleSun, 1.0);')];
  }
  if (golden) {
    const { DISPLAY, EXPOSURE } = await loadW136('client/render/shaders.js');
    pairs.lookExposureW136 = [daylightPairs.lookPost[0], EXPOSURE];
    pairs.lookGoldenMeter = [daylightPairs.lookMeter[0], daylightPairs.lookMeter[1]
      .replace('texture(tDepth, uv).r < 1.0', 'texture(tColor, uv).a < 0.5')];
    pairs.lookPostW136 = [daylightPairs.lookPost[0], DISPLAY
      .replace('#include <tonemapping_pars_fragment>', `
        vec3 AgXToneMapping(vec3 color) { return color; }
        vec3 ACESFilmicToneMapping(vec3 color) { return color; }
      `)
      .replace('texture(tDepth, vUv).r < 1.0', 'texture(tColor, vUv).a < 0.5')];
    const filter = filters.at(-1)[1];
    pairs.goldenScene = [geometryVertex, output + sceneFragment + `
      in vec3 localPoint;
      uniform vec2 cloudCentreOffset;
      uniform vec3 uSunDir, fogColor;
      uniform float eyeHeight, uFogDensity, uSkyFogHeight, skyShadowExtent;
      uniform sampler2D cloudShadow, aerial;
      ${AERIAL_GLSL}
      ${fogGLSL}
    ` + filter.replace(shadedSurface, `
      vec2 cloudUv = 0.5 + (localPoint.xz / 1000.0 + cloudCentreOffset) / skyShadowExtent;
      float cloud = texture(cloudShadow, cloudUv).r;
      vec3 color = albedo * (fill + beam * (facing * visibleSun * cloud)) / 3.14159265;
      vec3 eye = vec3(0, eyeHeight, 0);
      vec3 ray = localPoint - eye;
      float depth = length(ray);
      vec4 air = portugalSampleAerial(aerial, ray / max(depth, 0.001), uSunDir, depth);
      color = color * air.a + air.rgb;
      color = mix(color, fogColor, portugalLocalFog(eye, localPoint, uFogDensity, uSkyFogHeight));
      fragColor = vec4(color, 0.0);
    `)];
    pairs.goldenWalls = [geometryVertex, output + sceneFragment + 'uniform vec3 viewUp; uniform bool classifyWall;\n' +
      filter.replace(shadedSurface, `
        float side = 0.0;
        if (classifyWall && abs(dot(geometryNormal, viewUp)) < 0.12 && facing >= 0.35) {
          side = visibleSun >= 0.9 ? 2.0 : visibleSun <= 0.1 ? 1.0 : 0.0;
        }
        fragColor = vec4(albedo, side / 255.0);
      `)];
    for (const [name, fragment] of Object.entries({
      goldenTransmittance: TRANSMITTANCE_FRAGMENT, goldenMultiscatter: MULTISCATTER_FRAGMENT,
      goldenSkyView: SKY_VIEW_FRAGMENT, goldenCloud: SHADOW_FRAGMENT, goldenAerial: AERIAL_FRAGMENT,
      goldenBackdrop: SKY_FRAGMENT
        .replace('gl_FragColor = vec4(max(color,vec3(0.0)),1.0);', `
          // Beyond the supplied terrain, use a smooth water reflection below the horizon.
          float water = 1.0 - above;
          vec3 reflected = skyView(vec3(ray.x, abs(ray.y), ray.z)).rgb;
          float fresnel = 0.02 + 0.98 * pow(1.0 - clamp(abs(ray.y), 0.0, 1.0), 5.0);
          color = mix(color, mix(vec3(0.015, 0.029, 0.036), reflected, fresnel), water);
          gl_FragColor = vec4(max(color, vec3(0.0)), 1.0 - water);
        `).replace(/#include <(?:tonemapping|colorspace)_fragment>/g, ''),
    })) {
      pairs[name] = [daylightPairs.lookPost[0].replaceAll('vUv', 'vUV'),
        '#define varying in\n' + output + '#define gl_FragColor fragColor\n' + fragment
          .replace('out vec4 skyOutput;', '').replaceAll('skyOutput', 'fragColor')];
    }
  }
  for (const [name, [vertex, fragment]] of Object.entries(pairs)) {
    write(name + '.vert.glsl', header + (vertex === geometryVertex ? '' : 'in vec3 position;\n') + vertex);
    write(name + '.frag.glsl', header + fragment.replace('#include <common>', ''));
  }
  const probes = street ? [] : [
    { degrees: 8, h: 12, reach: 120 }, { degrees: 8, h: 32, reach: 300 },
    ...[24, 42, 70].map(degrees => ({ degrees, h: 12, reach: 120 })),
  ];
  for (const [i, { degrees, h, reach }] of probes.entries()) {
    const sun = [0, Math.sin(degrees * radians), Math.cos(degrees * radians)];
    write(`block-${i}.geometry.bin`, blockFixture(h));
    config('block-' + i + '.txt', {
      ...cameraRig({ h: 16, yaw: 0, pitch: 0 }, [0, 0, 0], sun), blockHeight: h, sampleReach: reach,
    });
  }
  const loadCameras = name => JSON.parse(readFileSync(join(root, 'tools/qa/cameras', name)));
  const streetShots = street ? [
    ...loadCameras('wave30-street.json').filter(shot => streetCameras.includes(shot.name)),
    loadCameras('wave30-characters.json').find(shot => shot.name === 'rossio-crowd-close-shadows'),
    ...loadCameras('tour-national.json').filter(shot => ['baixa-noon', 'ribeira-bridge'].includes(shot.name)),
  ] : [];
  const rossio = streetShots.find(shot => shot.name === 'rossio-crowd-close-shadows');
  if (rossio) streetShots.push({ ...rossio, name: 'rossio-walker-contact', walkerFixture: true });
  let contact;
  for (const [i, shot] of streetShots.entries()) {
    const { origin, groundHeight, sun, casters, ground } = streetGeometry(shot);
    const pose = { ...shot, h: shot.h ?? groundHeight + (shot.eye ?? 1.7) };
    const name = `street-${i}`;
    const geometry = shot.walkerFixture ? walkerContactFixture(groundHeight) : { casters, ground };
    write(name + '-casters.bin', geometry.casters);
    write(name + '-ground.bin', geometry.ground);
    console.log(`${shot.name}: h ${pose.h.toFixed(3)}, ground ${groundHeight.toFixed(3)}, ` +
      `solar elevation ${(Math.asin(sun[1]) / radians).toFixed(2)}°, ${geometry.casters.length / 72} caster triangles`);
    const before = cameraRig(pose, origin, sun);
    const current = cameraRig(pose, origin, sun, PRESETS.high, groundHeight);
    config(name + '-Before.txt', before);
    config(name + '-Current.txt', current);
    console.log(JSON.stringify({ before: streetFitSummary(before), current: streetFitSummary(current) }));
    if (shot.walkerFixture) contact = { before, current, groundHeight, sun };
  }
  let cityShots = [];
  if (city) {
    cityShots = JSON.parse(readFileSync(join(root, 'tools/qa/cameras/wave18-W130.json')))
      .filter(shot => shot.name.startsWith('lisbon-'));
    const geometry = cityGeometry(cityShots[0]);
    write('city-casters.bin', geometry.casters);
    write('city-ground.bin', geometry.ground);
    write('look-lut.rgba', createLisbonLut().data);
    for (const [i, shot] of cityShots.entries()) {
      const { sun, elevation, ...lighting } = cityLighting(shot, geometry.zone, { solarLightAt, diffuseSkyLight });
      console.log(`${shot.name}: elevation ${elevation.toFixed(2)}°`);
      config('city-' + i + '.txt', {
        ...cameraRig(shot, geometry.origin, sun),
        ...lighting,
      });
    }
  }
  let goldenShots = [];
  if (golden) {
    const w136 = await loadW136('client/sky/atmosphere.js');
    goldenShots = JSON.parse(readFileSync(join(root, 'tools/qa/cameras/wave20-W140.json')));
    if (!includeTour) goldenShots = goldenShots.slice(0, 6);
    write('look-lut.rgba', createLisbonLut().data);
    write('shape.rgba', makeNoiseVolume(40, 0x5102));
    write('detail.rgba', makeNoiseVolume(28, 0x1207, true));
    write('weather.rgba', makeWeatherMap());
    const views = new Map();
    for (const [i, shot] of goldenShots.entries()) {
      const name = `golden-${i}`;
      const key = `${shot.lat}/${shot.lon}`;
      if (!views.has(key)) {
        const { casters, ground, ...view } = cityGeometry(shot);
        write(name + '-casters.bin', casters);
        write(name + '-ground.bin', ground);
        views.set(key, { ...view, id: i });
      }
      const { zone, origin, id } = views.get(key);
      const { sun, elevation, ...lighting } = cityLighting(shot, zone, { solarLightAt, diffuseSkyLight });
      const before = cityLighting(shot, zone, w136);
      const { lat, lon, h, yaw, pitch, time, date, weather } = shot;
      const [, month, day] = date.split('-').map(Number);
      const { uniforms: air } = skySite([shot.name, zone, lat, lon, h, yaw, pitch, time, month, day, weather]);
      const { skyCities, ...skyUniforms } = air;
      const skyShadowExtent = 36;
      const texel = skyShadowExtent / SKY_QUALITY.high.shadow;
      const anchor = air.skyCloudAnchor.map(c => Math.round(c / texel) * texel);
      const weatherController = createWeather({ initial: weather });
      const skyCloudTime = 13 + 8 / 30 + 1 / 60;
      const { windOffset } = weatherController.update(skyCloudTime, {});
      config(name + '.txt', {
        ...cameraRig(shot, origin, sun), ...lighting, geometryId: id,
        beforeBeam: before.beam, beforeFill: before.fill,
        probeWall: Number(i < 2), ...skyUniforms,
        eyeHeight: h, fogColor: air.uFogColor, skyCloudAnchor: anchor, skyShadowExtent, skyCloudTime,
        skyGoldenCloud: goldenSurfaceLight(elevation, weatherController.getState().cloudCover),
        cloudCentreOffset: air.skyCloudAnchor.map((c, i) => c - anchor[i]),
        skyCloudWind: windOffset.map(c => c / 1000),
        ...Object.fromEntries(skyCities.map((city, index) => [`skyCities[${index}]`, city])),
      });
      console.log(`${shot.name}: elevation ${elevation.toFixed(2)}°`);
    }
  }
  const ps = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['../sky/tools/AngleSmoke.cs', '../sky/tools/AngleDaylight.cs', 'AngleOcclusion.cs', 'AngleShadows.cs']
    .map(name => ps(join(here, name))).join(', ');
  const command = `$ErrorActionPreference = 'Stop'; Add-Type -Path @(${sources}); [SkyAngleSmoke]::RunShadows(${ps(angle)}, ${ps(directory)})`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
  assert.ifError(result.error);
  assert.equal(result.status, 0);

  for (const [i, shot] of streetShots.entries()) {
    const name = `street-${i}`;
    const [before, current] = ['Before', 'Current'].map(label => read(name + '-' + label + '.bin'));
    assert.equal(before.length, streetWidth * streetHeight * 4);
    console.log(`${shot.name}: ${JSON.stringify(visibilityStats(before))} → ${JSON.stringify(visibilityStats(current))}`);
    if (shot.h !== undefined) assert.ok(current.equals(before), `${shot.name}: aerial cascade visibility changed`);
    if (shot.walkerFixture) {
      const old = walkerContactStats(before, contact.before, contact.groundHeight, contact.sun);
      const result = walkerContactStats(current, contact.current, contact.groundHeight, contact.sun);
      console.log(`Rossio walker shoe contact: ${JSON.stringify(old)} → ${JSON.stringify(result)}`);
      assert.ok(Number.isFinite(old?.firstShadow) && Number.isFinite(result?.firstShadow));
      assert.ok(result.firstShadow - result.distance <= 0.02, 'Detached walker shadow');
    }
    const edge = streetEdges[shot.name];
    if (edge) {
      const old = edgeStats(before, edge);
      const result = edgeStats(current, edge);
      console.log(`${shot.name} edge: ${JSON.stringify(old)} → ${JSON.stringify(result)}`);
      if (shot.name === 'moura-eye') assert.ok(result.max < 1 && result.max < old.max);
      if (shot.name === 'castelo-de-vide-eye') assert.ok(result.maxAt4to7m < 1 && result.widthNear2m < old.widthNear2m);
    }
  }

  for (const [i, { degrees, h, reach }] of probes.entries()) {
    const expected = h / Math.tan(degrees * radians);
    const step = reach / 480;
    for (const [label] of filters) {
      const rgba = read(`block-${i}-${label}.bin`);
      const row = y => Array.from({ length: 480 }, (_, x) => rgba[(y*480 + x)*4] / 255);
      const ground = row(1), roof = row(5), wall = row(9);
      const length = (ground.findIndex(value => value > 0.5) + 0.5) * step;
      const open = ground.filter((_, x) => x * step > expected + 12);
      const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length;
      console.log(`${degrees}° ${h} m block ${label}: shadow ${length.toFixed(2)}/${expected.toFixed(2)} m, ` +
        `roof ${mean(roof).toFixed(3)}, wall ${mean(wall).toFixed(3)}, open ground ${mean(open).toFixed(3)}`);
      if (label === 'Before') continue;
      assert.ok(Math.abs(length - expected) <= Math.max(expected * 0.1, 0.5));
      assert.ok(Math.min(...roof, ...wall, ...open) >= 0.98);
      assert.ok(Math.max(...ground.slice(3, Math.floor(Math.min(140, expected * 0.8) / step))) <= 0.02);
    }
  }
  for (const [i, shot] of cityShots.entries()) {
    for (const label of [...filters.map(([name]) => name), 'Plane', 'Off', 'Relaxed']) {
      const rgba = read(`city-${i}-${label}.bin`);
      const pixels = Array.from({ length: width*height/2 }, (_, p) => {
        const rgb = [...rgba.subarray(p*4, p*4 + 3)];
        return { rgb, y: luma(rgb) };
      }).sort((a, b) => a.y - b.y);
      const percentiles = [0.5, 0.9, 0.99].map(q => pixels[Math.floor(q*pixels.length)].rgb);
      console.log(`${shot.name} ${label}: p50/p90/p99 ` + percentiles.map(rgb => rgb.join('/')).join(' '));
      if (i === 0 && label === 'Current') {
        const [r, g, b] = percentiles[1];
        assert.ok(r >= 170 && r > g && g > b, `Unlit golden-hour p90: ${r}/${g}/${b}`);
      }
    }
    for (const label of ['ProbePlane', 'Probe']) {
      const probe = read(`city-${i}-${label}.bin`);
      const distances = [];
      let direct = 0, count = 0;
      for (let p = 0; p < probe.length; p += 4) {
        if (probe[p + 3] !== 255 || probe[p + 1] < 20) continue;
        count++;
        direct += Number(probe[p + 2] >= 128);
        if (probe[p + 2] < 128) distances.push(2 * probe[p]);
      }
      distances.sort((a, b) => a - b);
      console.log(`${label}: at least half the direct beam on ${direct}/${count} sun-facing pixels; blocker distances p10/p50/p90: ` +
        [0.1, 0.5, 0.9].map(q => distances[Math.floor(q*distances.length)]).join('/') + ' m');
    }
  }
  const goldenFailures = [];
  for (const [i, shot] of goldenShots.entries()) {
    const before = read(`golden-${i}-W136.bin`);
    const after = read(`golden-${i}-current.bin`);
    const stats = rgba => lowerFrameLighting({ width, height, rgba }, { bottomUp: true });
    const baseline = stats(before), candidate = stats(after);
    const spread = candidate.spread / baseline.spread;
    const ev = version => read(`golden-${i}-${version}-ev.bin`).readFloatLE().toFixed(3);
    const row = value => [value.p10, value.p50, value.p90].map(p => p.rgb.join('/')).join(' ');
    console.log(`${shot.name}: p10/p50/p90 ${row(baseline)} → ${row(candidate)}. ` +
      `Linear spread ${baseline.spread.toFixed(4)} → ${candidate.spread.toFixed(4)} (${spread.toFixed(3)}×), ` +
      `EV ${ev('W136')} → ${ev('current')}`);
    if (i >= 2 && i < 6) assert.ok(after.equals(before), `${shot.name}: control pixel mismatch`);
    if (i >= 2) continue;
    const mask = read(`golden-${i}-walls.bin`);
    const oldWall = measureWalls(before, mask);
    const wall = measureWalls(after, mask);
    console.log(`Matched walls #${wall.colour}: lit/shade ${wall.litPixels}/${wall.shadePixels} pixels. ` +
      `Ratio ${(oldWall.lit / oldWall.shade).toFixed(3)} → ${(wall.lit / wall.shade).toFixed(3)}×`);
    const [red, , blue] = candidate.p90.rgb;
    if (red < 170 || red - blue < 50) goldenFailures.push(`${shot.name}: p90 ${candidate.p90.rgb}`);
    if (candidate.p50.rgb[0] < 70) goldenFailures.push(`${shot.name}: p50 ${candidate.p50.rgb}`);
    if (wall.lit / wall.shade < 2.5) goldenFailures.push(`${shot.name}: matched-wall ratio ${wall.lit / wall.shade}`);
    if (spread < 1.3) goldenFailures.push(`${shot.name}: spread ratio ${spread}`);
  }
  assert.deepEqual(goldenFailures, []);
  console.log('Shadow profile checks passed');
} finally {
  for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
  rmdirSync(directory);
}
