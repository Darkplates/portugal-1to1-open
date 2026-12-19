import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { LC } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { gridConvergence, rotateToGrid } from '../../client/sky/astronomy.js';
import { diffuseSkyLight, solarLightAt } from '../../client/sky/atmosphere.js';
import { createWeather } from '../../client/sky/weather.js';
import { weatherLight } from '../../client/sky/weather-light.js';
import { CLOSED_CANOPY, COVER } from '../../client/landscape/biomes.js';
import { AERIAL_MODELS, build, MODEL, STRIDE } from '../../client/landscape/build.js';
import { crownColor } from '../../client/landscape/canopy.js';
import { modelData } from '../../client/landscape/models.js';
import { isMaquisCanopy, maquisCrownWeight, planScatter, scatterShaderModel, speciesFor } from '../../client/landscape/plugin.js';
import * as materials from '../../client/landscape/materials.js';
import { terrainGrid } from '../../client/ground/terrain.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { percentile, withArchivedRevision } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const width = 1280, height = 720, aspect = width / height;
const focal = 1 / Math.tan(67 * Math.PI / 360);
const date = new Date('2026-06-21T12:00:00Z');
const season = (date - Date.UTC(2026, 0, 1)) / (365 * 86400000);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const radians = degrees => degrees * Math.PI / 180;
const readJson = path => JSON.parse(readFileSync(new URL(path, root)));

function stand(name, lat, lon) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const [col, row] = tileOf(0, e, n);
  // Nine standard tiles give a 1536 × 1536 m stand. Place the observer
  // towards its southern edge, to keep the 300–600 m band inside the forest.
  const tiles = Array.from({ length: 9 }, (_, i) => {
    const tile = emptyTile(zone, 0, col + i % 3 - 1, row + Math.floor(i / 3) - 1);
    tile.landcover.cls.fill(LC.FOREST_BROADLEAF);
    return tile;
  });
  const pose = { name, lat, lon, zone, e: col * 512 + 256, n: row * 512 - 200, h: 230, yaw: 0, pitch: -0.16, tiles };
  return [pose, ...[110, 120].map(h => ({ ...pose, name: `${name}-lod-${h}`, pitch: -1.18, h }))];
}

function realPose(camera) {
  const { lat, lon } = camera;
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const tiles = [];
  for (let x = Math.floor((e - 800) / 512); x <= Math.floor((e + 800) / 512); x++) {
    for (let y = Math.floor((n - 800) / 512); y <= Math.floor((n + 800) / 512); y++) {
      const file = new URL(`data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`, root);
      if (existsSync(file)) tiles.push(decodeTile(gunzipSync(readFileSync(file))));
    }
  }
  assert.ok(tiles.length, camera.name + ': v10 terrain tiles are required');
  return { ...camera, zone, e, n, tiles };
}

function probeLights(pose, solar, sun) {
  if (pose.name !== 'arrabida') return [];
  const air = createWeather({ initial: 'clear_nortada' }).getState();
  const horizontal = [sun[0], sun[2]].map(value => value / Math.hypot(sun[0], sun[2]));
  const cases = [{ name: '1957', elevation: solar.elevation, geometric: solar.geometricElevation, direction: sun }];
  for (const elevation of [3, 8, 20]) for (const side of ['back', 'front']) {
    const angle = radians(elevation), sign = side === 'back' ? 1 : -1;
    cases.push({ name: elevation + '-' + side, elevation, geometric: elevation,
      direction: [sign * horizontal[0] * Math.cos(angle), Math.sin(angle), sign * horizontal[1] * Math.cos(angle)] });
  }
  return cases.map(({ name, direction, elevation, geometric }) => {
    const { color, intensity } = solarLightAt(pose.h, geometric, elevation, air.haze, air.cloudCover);
    const weather = weatherLight(air, elevation, pose.h);
    const fill = diffuseSkyLight(elevation, air.cloudCover, air.storm, 0, true);
    return { name, direction, beam: color.map(value => value * intensity * weather.beam),
      sky: fill.ambient.map(value => value * fill.hemisphereIntensity * weather.diffuse),
      bounce: fill.groundBounce.map(value => value * fill.hemisphereIntensity * weather.diffuse) };
  });
}

export function writeShaders(directory, name, api, { terrain = name === 'ground', cliff, scrub = name === 'scrub',
  maquisReadback = false, cliffRock = api.CLIFF_ROCK?.BASALT, woodland = false } = {}) {
  const ground = terrain || cliff;
  const cliffColors = cliff && cliffRock !== api.CLIFF_ROCK.BASALT;
  const shader = {
    uniforms: {},
    vertexShader: `
      layout(location = 0) in vec3 position;
      layout(location = 1) in vec3 normal;
      ${cliff ? 'uniform vec2 testZoneOrigin;' : ''}
      ${cliffColors ? 'layout(location = 2) in vec3 cliffColor; out vec3 testCliffColor;' : ''}
      #include <common>
      const mat4 modelMatrix = mat4(1.0);
      ${ground ? 'uniform vec3 testOffset;' : `
        layout(location = 2) in vec3 color;
        layout(location = 4) in mat4 instanceMatrix;
        in float testScrub;
        uniform vec3 cameraPosition;
        out vec3 vColor, testBase;
        flat out vec3 testModel;
        flat out int testIsCrown;`}
      uniform mat4 viewMatrix, projectionMatrix;
      ${woodland ? '#define modelViewMatrix viewMatrix' : ''}
      out vec3 vViewPosition, testNormal;
      void main() {
        vec3 objectNormal = normal;
        vec3 transformed = position;
        ${cliff ? 'vec2 uv = position.xz + testZoneOrigin;' : ''}
        ${cliffColors ? 'testCliffColor = cliffColor;' : ''}
        ${ground ? '' : 'vColor = color;'}
        #include <color_vertex>
        #include <beginnormal_vertex>
        #include <begin_vertex>
        ${ground ? '' : `
          testIsCrown = int(lsCrownFoliage(aLandscapeInstance.x, aLandscapePart));
          testModel = vec3(aLandscapeInstance.xy, testScrub);
          testBase = aLandscapeCrownColor.rgb;`}
        #include <project_vertex>
        ${ground ? `
          vec4 view = viewMatrix * vec4(transformed + testOffset, 1.0);
          testNormal = mat3(viewMatrix) * objectNormal;` : `
          vec4 view = viewMatrix * instanceMatrix * vec4(transformed, 1.0);
          mat3 basis = mat3(instanceMatrix);
          vec3 invSquaredScale = vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]));
          testNormal = mat3(viewMatrix) * basis * (objectNormal / invSquaredScale);`}
        vViewPosition = -view.xyz;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform mat4 viewMatrix;
      uniform vec3 testSun, testBeam, testSky, testBounce, cameraPosition;
      uniform int testMode;
      #include <common>
      in vec3 vViewPosition, testNormal;
      ${cliffColors ? 'in vec3 testCliffColor;' : ''}
      ${ground ? '' : 'in vec3 vColor, testBase; flat in vec3 testModel; flat in int testIsCrown;'}
      out vec4 colour;
      struct CanopyLight { vec3 directDiffuse, indirectDiffuse, directSpecular, indirectSpecular; };
      void main() {
        float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
        vec3 normal = normalize(testNormal) * faceDirection;
        vec4 diffuseColor = vec4(${cliffColors ? `testCliffColor * vec3(${api.coastalRockPigment(cliffRock).join(', ')})` :
          ground ? '0.12, 0.17, 0.07' : '1.0, 1.0, 1.0'}, 1.0);
        float roughnessFactor = 0.91;
        ${woodland ? '#include <alphatest_fragment>' : ''}
        #include <color_fragment>
        ${ground ? '' : 'diffuseColor.rgb *= vColor;'}
        #include <roughnessmap_fragment>
        #include <normal_fragment_maps>
        #include <lights_physical_fragment>
        float facing = dot(normal, testSun);
        float direct = max(0.0, facing);
        float depth = ${ground ? '-vViewPosition.z' : 'testIsCrown == 1 ? vViewPosition.z : -vViewPosition.z'};
        if (testMode == 8) { colour = vec4(diffuseColor.rgb, depth); return; }
        ${maquisReadback && terrain || cliff ? `if (testMode == 5) {
          float up = abs(dot(normalize(testNormal), viewMatrix[1].xyz));
          ${terrain ? `
            int side = textureSize(lsMask, 0).x;
            ivec2 cell = clamp(ivec2(lsGround.xy / lsTile.z * float(side)), ivec2(0), ivec2(side - 1));
            float landcover = lsMaskEnabled > 0.5 ? round(texelFetch(lsMask, cell, 0).r * 255.0) : 0.0;
            colour = vec4(landcover, up, lsCliffWeight, depth);` : 'colour = vec4(-1.0, up, 1.0, depth);'}
          return;
        }` : ''}
        ${ground ? '' : `if (testMode == 6) {
          colour = vec4(dot(normal, viewMatrix[1].xyz), facing, lsPart, depth);
          return;
        }`}
        if (testMode == 3) {
          ${terrain ? `
            float kind = floor(texture2D(lsMask, clamp(lsGround.xy / lsTile.z, 0.0, 1.0)).g * 255.0 + 0.5);
            colour = vec4(lsMaskEnabled > 0.5 && (${Object.entries(COVER)
              .filter(([, value]) => CLOSED_CANOPY.has(value)).map(([key]) => 'kind == C_' + key).join(' || ')})
              ? 1.0 : 0.0, 0.0, 0.0, depth);` :
            cliff ? 'colour = vec4(0.0, 0.0, 0.0, depth);' : 'colour = vec4(testModel, depth);'}
          return;
        }
        if (testMode == 0) {
          vec3 lit = diffuseColor.rgb * (0.32 + 0.68 * direct);
          colour = vec4(pow(max(vec3(0.0), lit), vec3(1.0 / 2.2)), depth);
          return;
        }
        if (testMode == 2) {
          colour = ${ground ? 'vec4(0.0)' : 'vec4(testBase, facing)'};
          return;
        }
        float pi = 3.14159265359;
        float up = 0.5 + 0.5 * dot(normal, viewMatrix[1].xyz);
        vec3 viewDir = normalize(vViewPosition);
        vec3 halfDir = normalize(viewDir + testSun);
        float nv = max(0.0, dot(normal, viewDir));
        float nh = max(0.0, dot(normal, halfDir));
        float vh = max(0.0, dot(viewDir, halfDir));
        float a2 = pow(roughnessFactor, 4.0);
        float d = 1.0 + (a2 - 1.0) * nh * nh;
        float ggx = a2 / (pi * d * d);
        float visibility = 0.5 / max(1e-6,
          direct * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * direct * direct));
        float fresnel = 0.04 + 0.96 * exp2((-5.55473 * vh - 6.98316) * vh);
        vec3 irradiance = testBeam * direct;
        CanopyLight reflectedLight = CanopyLight(irradiance * diffuseColor.rgb / pi,
          mix(testBounce, testSky, up) * diffuseColor.rgb / pi,
          irradiance * ggx * visibility * fresnel, vec3(0.0));
        #include <aomap_fragment>
        vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse +
          reflectedLight.directSpecular + reflectedLight.indirectSpecular;
        #include <opaque_fragment>
        colour = testMode == 4 ? vec4(pow(max(vec3(0.0), outgoingLight), vec3(1.0 / 2.2)), 1.0) :
          vec4(outgoingLight, depth);
      }`,
  };
  if (cliff) {
    class MeshStandardMaterial { constructor(options) { Object.assign(this, options); } }
    api.createCliffMaterial({ THREE: { MeshStandardMaterial } }, cliffRock).onBeforeCompile(shader);
  } else if (terrain) {
    api.patchLandscapeTerrain(shader, api.landscapeTerrainUniforms({}));
    if (api.patchVolcanicTerrain) api.patchVolcanicTerrain(shader, api.volcanicTerrainUniforms());
    if (maquisReadback && shader.fragmentShader.includes('vec2 lsMaquisClump')) {
      shader.fragmentShader = shader.fragmentShader.replace('lsCliffWeight, depth);',
        'max(lsMaquisClump.y, lsCliffWeight), depth);')
        .replace('if (testMode == 3) {', `if (testMode == 3 && lsMaquisTerrain > 0.0) {
        colour = vec4(1.0 - lsMaquisClump.y, lsMaquisClump.x, 0.0, depth);
        return;
      }
      if (testMode == 3) {`);
    }
  }
  else {
    class MeshStandardMaterial {}
    api.createScatterMaterial({ THREE: { MeshStandardMaterial } }, !scrub).onBeforeCompile(shader);
  }
  const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const strip = source => source.replace(/#include <\w+>/g, '');
  writeFileSync(join(directory, `${name}.vert.glsl`), prefix + '#define varying out\n#define attribute in\n' +
    (ground ? '' : '#define USE_INSTANCING\n#define USE_COLOR\n') + strip(shader.vertexShader));
  writeFileSync(join(directory, `${name}.frag.glsl`),
    prefix + '#define varying in\n#define texture2D texture\n' + strip(shader.fragmentShader));
  return [shader.vertexShader, shader.fragmentShader].map(source => source.replace(/\s+/g, ' '));
}

const bytesOf = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function scrubBuffers(data, zone) {
  const hash = createHash('sha256');
  let count = 0;
  for (const tile of data.filter(Boolean)) for (const { model, values } of tile.groups) {
    if (model !== MODEL.SCRUB && model !== MODEL.CANOPY) continue;
    for (let i = 0; i < values.length; i += STRIDE) {
      if (model === MODEL.CANOPY && !isMaquisCanopy(values[i + 7], zone,
        tile.originX + values[i], tile.originY - values[i + 2])) continue;
      hash.update(bytesOf(values.subarray(i, i + STRIDE)));
      count++;
    }
  }
  return { count, bytes: count * STRIDE * 4, sha256: hash.digest('hex') };
}

function scrubGeometry(catalogue, legacy) {
  return Object.fromEntries([
    ['SCRUB', MODEL.SCRUB],
    ['CANOPY', legacy ? MODEL.CANOPY : MODEL.MAQUIS_CANOPY],
    ['CANOPY_DETAIL', legacy ? MODEL.CANOPY_DETAIL : MODEL.MAQUIS_CANOPY_DETAIL],
  ].map(([label, model]) => {
    const { positions, normals, colors, parts } = catalogue[model];
    const buffer = Buffer.concat([positions, normals, colors, parts].filter(Boolean).map(bytesOf));
    return [label, { bytes: buffer.length, sha256: sha256(buffer) }];
  }));
}

function writePose(directory, pose, variants) {
  const { name, lat, lon, zone, e, n, h, yaw, pitch, tiles } = pose;
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const back = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const up = [Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)];
  const axes = [right, up, back];
  const instant = localTimeToUtc(pose.date ?? '2026-06-21', pose.time ?? 15, timeZoneFor(zone));
  const solar = solarPosition(lat, lon, instant);
  const sun = rotateToGrid(solar.direction, gridConvergence(zone, lon, lat));
  const probes = probeLights(pose, solar, sun);
  const view = right.flatMap((_, i) => [right[i], up[i], back[i], 0]).concat([0, 0, 0, 1]);
  const near = 0.1, far = 3000;
  const projection = [focal / aspect, 0, 0, 0, 0, focal, 0, 0, 0, 0,
    (near + far) / (near - far), -1, 0, 0, 2 * near * far / (near - far), 0];
  const chunks = [];
  const put = array => chunks.push(bytesOf(array));
  const floats = values => put(Float32Array.from(values));
  const ints = values => put(Int32Array.from(values));
  const dataFor = api => tiles.map(tile => api.build(tile).data);
  const landscape = dataFor(variants[1]);
  // The original stand metrics use ambient fill to isolate lobe and saddle shading.
  floats([...view, ...projection, ...(pose.date ? axes.map(axis => dot(axis, sun)) : [0, 0, 0]),
    pose.date ? (instant - Date.UTC(Number(pose.date.slice(0, 4)), 0, 1)) / (365 * 86400000) : season]);
  ints([probes.length]);
  for (const { direction, beam, sky, bounce } of probes) {
    floats([...axes.map(axis => dot(axis, direction)), ...direction, ...beam, ...sky, ...bounce]);
  }
  ints([tiles.length]);
  for (const [i, tile] of tiles.entries()) {
    const data = landscape[i];
    const step = 8, side = 65, vertices = new Float32Array(side ** 2 * 6), indices = [];
    const grid = terrainGrid(tile), sample = grid.heights;
    const at = (col, row) => sample[Math.min(grid.n - 1, Math.max(0, row * 2)) * grid.n +
      Math.min(grid.n - 1, Math.max(0, col * 2))];
    for (let row = 0; row < side; row++) for (let col = 0; col < side; col++) {
      const vertex = row * side + col;
      const x = at(col - 1, row) - at(col + 1, row), z = at(col, row + 1) - at(col, row - 1);
      const len = Math.hypot(x, 2 * step, z);
      vertices.set([col * step, at(col, row), -row * step, x / len, 2 * step / len, z / len], vertex * 6);
      if (col + 1 < side && row + 1 < side) {
        indices.push(vertex, vertex + 1, vertex + side, vertex + 1, vertex + side + 1, vertex + side);
      }
    }
    floats([tile.originX - e, -h, n - tile.originY, tile.originX, tile.originY, tile.size, data?.biome ?? 0, zone, 0, 0, 0, 0]);
    ints([side ** 2, indices.length, data?.mask.length ? data.side : 0, 0, 1]);
    put(vertices);
    put(Uint32Array.from(indices));
    if (data?.mask.length) put(data.mask);
    put(Uint8Array.of(0, 0, 0, 255));
  }
  ints([variants.length]);
  const scrub = [];
  for (const [version, api] of variants.entries()) {
    const data = version === 1 ? landscape : dataFor(api);
    const catalogue = api.modelData();
    const plan = api.planScatter(data.filter(Boolean), { zone, e, n, h }, 'high', catalogue);
    const scrubInstances = new Map();
    ints([plan.draws]);
    for (const [model, instances] of plan.groups.entries()) {
      if (!instances.length) continue;
      const shaderModel = scatterShaderModel(model);
      const scrubProgram = version === 1 && (shaderModel !== model || model === MODEL.SCRUB);
      const legacy = version === 0 || scrubProgram;
      const { positions, normals, parts, colors, tris, crown } = catalogue[model];
      const vertexCount = tris * 3;
      ints([vertexCount, instances.length, legacy ? 24 : 25, Number(scrubProgram)]);
      for (let i = 0; i < vertexCount; i++) {
        const p = i * 3;
        floats([...positions.subarray(p, p + 3), ...(normals?.subarray(p, p + 3) ?? [0, 1, 0]),
          ...colors.subarray(p, p + 3), parts[i]]);
      }
      for (const { values, i, x, h: base, n: north } of instances) {
        const [yaw, sx, sy, sz, variant, variation, grade] = values.subarray(i + 3, i + 10);
        const a = Math.cos(yaw), b = Math.sin(yaw), aerial = api.AERIAL_MODELS.has(shaderModel);
        const pigment = crown ? api.crownColor(api.speciesFor(shaderModel, variant), variation, [0, 0, 0]) : [0, 0, 0];
        const marked = model === MODEL.SCRUB || shaderModel !== model || version === 0 &&
          (model === MODEL.CANOPY || model === MODEL.CANOPY_DETAIL) && isMaquisCanopy(variant, zone, x, north);
        const info = legacy ? [] : [maquisCrownWeight(model, variant, zone, x, north)];
        const submitted = Float32Array.of(a * sx, aerial ? 0 : grade * sx, -b * sx, 0, 0, sy, 0, 0, b * sz, 0, a * sz, 0,
          x - e, base - h, n - north, 1, shaderModel, variant, variation, ...info, ...pigment, aerial ? grade : 0);
        put(submitted);
        floats([Number(marked)]);
        if (marked) {
          if (!scrubInstances.has(shaderModel)) scrubInstances.set(shaderModel, []);
          scrubInstances.get(shaderModel).push(bytesOf(submitted));
        }
      }
    }
    const bytes = Buffer.concat([...scrubInstances].sort(([a], [b]) => a - b).flatMap(([, records]) => records));
    scrub.push({ baked: scrubBuffers(data, zone), submitted: { bytes: bytes.length, sha256: sha256(bytes),
      counts: Object.fromEntries([...scrubInstances].map(([model, records]) => [model, records.length])) } });
    console.log(`${name} ${['before', 'after'][version]}: ${plan.triangles} scatter triangles, ${plan.draws} scatter draws`);
  }
  writeFileSync(join(directory, name + '.canopy'), Buffer.concat(chunks));
  return { probes: probes.map(probe => probe.name), scrub };
}

function luminance(frame, i) {
  return 0.2126 * frame[4 * i] + 0.7152 * frame[4 * i + 1] + 0.0722 * frame[4 * i + 2];
}

function bandMetrics(frame, pitch, filter = 0) {
  const count = width * height, stride = width + 1;
  const band = new Uint8Array(count), lit = new Uint8Array(count);
  const integral = new Float64Array(stride * (height + 1));
  const values = Float32Array.from({ length: count }, (_, i) => luminance(frame, i));
  const box = (data, x, y, radius) => {
    const x0 = Math.max(0, x - radius), x1 = Math.min(width, x + radius + 1);
    const y0 = Math.max(0, y - radius), y1 = Math.min(height, y + radius + 1);
    return (data[y1 * stride + x1] - data[y1 * stride + x0] - data[y0 * stride + x1] + data[y0 * stride + x0]) /
      ((x1 - x0) * (y1 - y0));
  };
  const accumulate = array => {
    for (let y = 0; y < height; y++) {
      let sum = 0;
      for (let x = 0; x < width; x++) {
        sum += array[y * width + x];
        integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + sum;
      }
    }
  };
  if (filter) {
    accumulate(values);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      values[y * width + x] = box(integral, x, y, filter);
    }
  }
  accumulate(values);
  const ray = new Float64Array(height), step = 2 / (height * focal);
  for (let y = 0; y < height; y++) {
    const vertical = (y + 0.5 - height / 2) * step;
    ray[y] = Math.sin(pitch) + vertical * Math.cos(pitch);
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const depth = Math.abs(frame[4 * i + 3]);
      const range = depth * Math.hypot(1, vertical, (x + 0.5 - width / 2) * step);
      if (range >= 300 && range <= 600) band[i] = 1;
    }
  }
  const samples = [], litCrowns = [];
  for (let y = 15; y < height - 15; y++) for (let x = 15; x < width - 15; x++) {
    const i = y * width + x;
    if (!band[i]) continue;
    const value = values[i], mean = box(integral, x, y, 15);
    samples.push(value);
    if (value > mean) {
      lit[i] = 1;
      if (frame[4 * i + 3] > 0) litCrowns.push(value);
    }
  }
  const threshold = 0.75 * percentile(litCrowns, 0.50);
  const diameters = [], queue = [];
  for (let i = 0; i < count; i++) {
    if (!lit[i]) continue;
    lit[i] = 0;
    queue.length = 0;
    queue.push(i);
    let area = 0, hasCrown = false;
    for (let j = 0; j < queue.length; j++) {
      const p = queue[j], depth = frame[4 * p + 3];
      // Intersect the pixel ray with a horizontal plane at the sampled depth.
      area += (depth * step) ** 2 / Math.max(0.025, Math.abs(ray[Math.floor(p / width)]));
      hasCrown ||= depth > 0;
      for (const next of [p - 1, p + 1, p - width, p + width]) {
        if (lit[next]) { lit[next] = 0; queue.push(next); }
      }
    }
    if (queue.length >= 4 && hasCrown) diameters.push(2 * Math.sqrt(area / Math.PI));
  }
  return { blobMetres: [0.1, 0.5, 0.9].map(p => percentile(diameters, p)), components: diameters.length,
    gapFraction: samples.filter(value => value <= threshold).length / samples.length, bandPixels: samples.length };
}

function histogram(frame) {
  const bins = new Float64Array(32);
  let samples = 0;
  for (let y = height / 4; y < 3 * height / 4; y++) for (let x = width / 4; x < 3 * width / 4; x++) {
    const i = y * width + x;
    if (!frame[4 * i + 3]) continue;
    bins[Math.min(31, Math.floor(32 * luminance(frame, i)))]++;
    samples++;
  }
  return bins.map(count => count / samples);
}

function coverage(frame) {
  const depths = new Float32Array(frame.length / 4);
  let crowns = 0;
  for (let i = 0; i < depths.length; i++) {
    depths[i] = frame[4 * i + 3];
    if (depths[i] > 0) crowns++;
  }
  const digest = array => createHash('sha256').update(Buffer.from(array.buffer, array.byteOffset, array.byteLength))
    .digest('hex').slice(0, 16);
  return { crowns, depth: digest(depths), frame: digest(frame) };
}

function scrubPixelDelta(before, after, beforeMask, afterMask) {
  let max = 0;
  let pixels = 0, changedMask = 0;
  for (let i = 0; i < before.length; i += 4) {
    const a = beforeMask[i + 2] === 1, b = afterMask[i + 2] === 1;
    if (a !== b) changedMask++;
    if (!a && !b) continue;
    pixels++;
    for (let channel = 0; channel < 3; channel++) {
      max = Math.max(max, Math.abs(after[i + channel] - before[i + channel]));
    }
  }
  return { pixels, changedMask, max };
}

function viewRange(depth, i) {
  const step = 2 / (height * focal);
  const dx = (i % width + 0.5 - width / 2) * step;
  const dy = (Math.floor(i / width) + 0.5 - height / 2) * step;
  return depth * Math.hypot(1, dx, dy);
}

const arrabidaCrop = { x: 200, y: 220, width: 700, height: 300 };

function inArrabidaCrop(i) {
  const { x, y, width: w, height: h } = arrabidaCrop;
  const col = i % width, row = height - 1 - Math.floor(i / width);
  return col >= x && col < x + w && row >= y && row < y + h;
}

function standCover(models, vegetation, inRegion) {
  let crownPixels = 0, vegetationPixels = 0;
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    if (!inRegion(i) || vegetation[p] !== 1) continue;
    vegetationPixels++;
    if (models[p + 3] > 0) crownPixels++;
  }
  assert.ok(vegetationPixels > 0, 'The stand must intersect the terrain vegetation mask');
  return { crownPixels, vegetationPixels, fraction: crownPixels / vegetationPixels };
}

function lodMetrics(frame, models, inRegion) {
  const names = Object.fromEntries(Object.entries(MODEL).map(([name, model]) => [model, name]));
  const groups = new Map();
  for (let i = 0; i < width * height; i++) {
    const p = i * 4, depth = models[p + 3];
    if (depth <= 0 || !inRegion(i)) continue;
    const name = names[models[p]];
    if (!groups.has(name)) groups.set(name, { chroma: [], y: [], ranges: [], warm: 0, variants: {} });
    const group = groups.get(name);
    const [r, g, b] = frame.subarray(p, p + 3);
    group.chroma.push(Math.max(r, g, b) - Math.min(r, g, b));
    group.y.push(luminance(frame, i));
    group.ranges.push(viewRange(depth, i));
    group.warm += Number(r > g && r - b > 0.06);
    group.variants[models[p + 1]] = 1 + (group.variants[models[p + 1]] ?? 0);
  }
  return Object.fromEntries([...groups.entries()].map(([name, { chroma, y, ranges, warm, variants }]) => [
    name, { pixels: y.length, chroma50: percentile(chroma, 0.5), chroma95: percentile(chroma, 0.95),
      luminance95: percentile(y, 0.95), warm, variants, range10: percentile(ranges, 0.1),
      range50: percentile(ranges, 0.5), range90: percentile(ranges, 0.9) },
  ]));
}

function writeArrabidaCrop(directory, preview, versions) {
  const { x, y, width: w, height: h } = arrabidaCrop;
  const stride = w * versions.length;
  const rgba = new Uint8Array(stride * h * 4);
  for (const [col, version] of versions.entries()) {
    const src = readFileSync(join(directory, 'arrabida-msaa-' + version + '.rgba8'));
    for (let row = 0; row < h; row++) {
      const start = ((height - 1 - y - row) * width + x) * 4;
      rgba.set(src.subarray(start, start + w * 4), (row * stride + col * w) * 4);
    }
  }
  const label = versions.map(v => ['head', 'round4'][v]).join('-');
  writeFileSync(join(preview, 'arrabida-msaa-' + label + '.png'), encodePng({ width: stride, height: h, rgba }));
}

function colourMetrics(frame, base) {
  const values = [], highlights = [];
  let chroma = 0;
  for (let i = 0; i < base.length / 4; i++) {
    const p = i * 4;
    if (frame[p + 3] <= 0) continue;
    const rgb = frame.subarray(p, p + 3);
    const y = luminance(frame, i);
    chroma += Math.max(...rgb) - Math.min(...rgb);
    values.push(y);
    // Sample sunlit tops in the foreground, before the distant shading transition.
    if (base[p + 3] > 0 && viewRange(frame[p + 3], i) <= 580 && luminance(base, i) > 0) {
      highlights.push({ y, rgb, ratio: y / luminance(base, i) });
    }
  }
  const p95 = percentile(values, 0.95);
  const highlightFloor = percentile(highlights.map(({ y }) => y), 0.9);
  const bright = highlights.filter(({ y }) => y >= highlightFloor);
  assert.ok(values.length && bright.length, 'Lower third must include sunlit crown pixels');
  const mean = c => bright.reduce((sum, { rgb }) => sum + rgb[c], 0) / bright.length;
  return { crowns: values.length, highlightPixels: bright.length, meanChroma: chroma / values.length, p95,
    highlightRGB: [0, 1, 2].map(mean), maxYBase: highlights.reduce((peak, { ratio }) => Math.max(peak, ratio), 0) };
}

const landscapeFiles = ['build', 'models', 'plugin', 'canopy', 'materials'];

async function loadLandscape(source) {
  const [baked, models, plugin, canopy, shader] = await Promise.all(landscapeFiles
    .map(name => import(new URL(`client/landscape/${name}.js`, source))));
  return {
    ...baked, ...models, ...plugin, ...canopy, shader, speciesFor: plugin.speciesFor ?? speciesFor,
  };
}

async function main() {
  const angle = resolve(process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox'));
  if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
    console.log('SKIP: pass an installed ANGLE DLL directory with ANGLE_DIR');
    return;
  }
  const tour = readJson('tools/qa/cameras/tour-national.json');
  const controls = ['arrabida', 'sintra-overcast', 'fanal', 'sete-cidades'].map(name => tour.find(camera => camera.name === name));
  controls.push(readJson('tools/qa/cameras/wave31-landmarks-2.json').find(camera => camera.name === 'mouros-north-60m'));
  controls.push(readJson('tools/qa/cameras/wave30-landmarks.json').find(camera => camera.name === 'tomar-convent-60m'));
  const cameraPoses = controls.map(realPose);
  const arrabida = cameraPoses[0];
  // Look straight down over the same slope, centred 400 m along the original view.
  const nadir = { ...arrabida, name: 'arrabida-nadir', pitch: -Math.PI / 2,
    e: arrabida.e - 400 * Math.sin(arrabida.yaw), n: arrabida.n + 400 * Math.cos(arrabida.yaw), h: 370 };
  const poses = [...stand('broadleaf', 40.08, -8.23), ...stand('laurel', 32.737, -16.889), ...cameraPoses, nadir];
  const directory = mkdtempSync(join(tmpdir(), 'portugal-canopy-'));
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  try {
    const current = { build, modelData, planScatter, AERIAL_MODELS, crownColor, speciesFor };
    writeShaders(directory, 'after', materials);
    const scrubShader = writeShaders(directory, 'scrub', materials);
    writeShaders(directory, 'ground', materials);
    const revision = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? 'HEAD';
    const versions = [0, 1];
    const fixtures = {};
    let geometry;
    await withArchivedRevision(revision, 'portugal-canopy-baseline-', async baseline => {
      const head = await loadLandscape(baseline);
      assert.deepEqual(scrubShader, writeShaders(directory, 'before', head.shader), 'Scrub shader differs from HEAD');
      geometry = [scrubGeometry(head.modelData(), true), scrubGeometry(modelData(), false)];
      assert.deepEqual(...geometry, 'Scrub geometry differs from HEAD');
      for (const pose of poses) fixtures[pose.name] = writePose(directory, pose, [head, current]);
    });
    const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
      'client/render/AngleOcclusion.cs', 'test/landscape/AngleTerrainDetail.cs', 'test/landscape/AngleCanopy.cs']
      .map(path => quote(fileURLToPath(new URL(path, root))));
    const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') + ')\n' +
      `[SkyAngleSmoke]::RunCanopy(${quote(angle)}, ${quote(directory)})`;
    const report = execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
    console.log(report.trim());
    if (poses.some(({ name }) => name === 'arrabida')) {
      const timing = report.match(/arrabida:.*paired delta p50\/p95 (-?[\d.]+)\/(-?[\d.]+)/);
      assert.ok(timing && Number(timing[1]) <= 0.5, 'Arrabida High paired GPU median exceeds +0.5 ms');
    }
    const read = (name, version) => {
      const bytes = readFileSync(join(directory, version === undefined ? name + '.rgba' : `${name}-${version}.rgba`));
      return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
    };
    const metrics = { scrubGeometry: geometry };
    const scrub = fixtures.arrabida.scrub;
    assert.ok(scrub[0].submitted.bytes > 0, 'Arrabida must submit scrub');
    assert.deepEqual(...scrub, 'Arrabida scrub buffers differ from HEAD');
    const scrubPixels = scrubPixelDelta(read('arrabida-0-1', 0), read('arrabida-0-1', 1),
      read('arrabida-models', 0), read('arrabida-models', 1));
    assert.ok(scrubPixels.pixels > 0 && scrubPixels.changedMask === 0 && scrubPixels.max <= 1 / 255,
      'Arrabida scrub readback differs from HEAD: ' + JSON.stringify(scrubPixels));
    metrics.arrabidaScrub = { buffers: scrub, pixels: scrubPixels };
    console.log('Arrabida scrub', JSON.stringify(metrics.arrabidaScrub));
    console.log('Scrub geometry', JSON.stringify(metrics.scrubGeometry));
    for (const name of ['broadleaf', 'laurel']) {
      const results = ['before', 'after'].map((label, version) => {
        const a = histogram(read(`${name}-lod-110`, version)), b = histogram(read(`${name}-lod-120`, version));
        const lodDistance = a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / 2;
        const frame = read(name, version);
        const raw = bandMetrics(frame, -0.16);
        // Remove foliage grain at the readback scale before measuring crowns.
        // Apply the same prefilter and 31-pixel threshold to both revisions.
        const crowns = bandMetrics(frame, -0.16, 3);
        const result = { ...raw, crownMetres: crowns.blobMetres, crownComponents: crowns.components, lodDistance };
        console.log(name, label, JSON.stringify(result));
        return result;
      });
      const [before, after] = results;
      metrics[name] = results;
      const median = after.crownMetres[1];
      assert.ok(median >= 8 && median <= 14, `${name}: resolved crown median ${median} m`);
      assert.ok(after.gapFraction >= 0.08 && after.gapFraction <= 0.25, `${name}: gap fraction ${after.gapFraction}`);
      assert.ok(after.lodDistance <= before.lodDistance, `${name}: 110–120 m LOD transition increased`);
    }
    for (const pose of controls) {
      const { name, pitch } = pose;
      metrics[name] = versions.map(version => {
        const frame = read(name, version);
        const { blobMetres, gapFraction } = bandMetrics(frame, pitch, 3);
        return { ...coverage(frame), medianLobe: blobMetres[1], gapFraction };
      });
      console.log(name, 'coverage', JSON.stringify(metrics[name]));
    }
    metrics.probes = Object.fromEntries(fixtures.arrabida.probes.map((name, i) => {
      const summary = versions.map(version => colourMetrics(read('arrabida-' + i + '-1', version),
        read('arrabida-' + i + '-2', version)));
      console.log('arrabida', name, JSON.stringify(summary));
      return [name, summary];
    }));
    const glowBand = i => inArrabidaCrop(i) && height - 1 - Math.floor(i / width) < arrabidaCrop.y + 100;
    const nearCrop = i => inArrabidaCrop(i) && height - 1 - Math.floor(i / width) >= arrabidaCrop.y + 150;
    metrics.arrabidaLods = versions.map(version => {
      const frame = read('arrabida-0-1', version), models = read('arrabida-models', version);
      return { whole: lodMetrics(frame, models, () => true), upperCrop: lodMetrics(frame, models, glowBand),
        nearCrop: lodMetrics(frame, models, nearCrop),
        from150to400m: lodMetrics(frame, models, i => {
          const range = viewRange(models[i * 4 + 3], i);
          return range >= 150 && range <= 400 && inArrabidaCrop(i);
        }) };
    });
    metrics.arrabidaCover = Object.fromEntries([arrabida, nadir].map(({ name }) => [name, versions.map(version =>
      standCover(read(name + '-models', version), read(name + '-vegetation'), name === 'arrabida' ? inArrabidaCrop : () => true))]));
    console.log('Arrabida visible LODs', JSON.stringify(metrics.arrabidaLods));
    console.log('Arrabida stand cover', JSON.stringify(metrics.arrabidaCover));
    const reference = process.argv.find(arg => arg.startsWith('--round3-report='))?.slice(16);
    if (reference) {
      const round3 = JSON.parse(readFileSync(reference));
      metrics.round3Controls = Object.fromEntries(controls.slice(1).map(({ name }) => {
        const { frame, ...after } = metrics[name][1], { frame: oldFrame, ...before } = round3[name][1];
        assert.deepEqual(after, before, name + ': Round 3 crown metrics or depth changed');
        return [name, { ...after, identicalFrame: frame === oldFrame }];
      }));
      console.log('Round 3 tree controls', JSON.stringify(metrics.round3Controls));
    }
    const reportPath = process.argv.find(arg => arg.startsWith('--report='))?.slice(9);
    if (reportPath) writeFileSync(reportPath, JSON.stringify(metrics, null, 2) + '\n');
    const preview = process.argv.find(arg => arg.startsWith('--preview='))?.slice(10);
    if (preview) {
      writeArrabidaCrop(directory, preview, versions);
      for (const { name } of poses) {
        if (name.includes('-lod-')) continue;
        for (const version of [0, 1]) {
          const frame = read(name, version), rgba = new Uint8ClampedArray(width * height * 4);
          for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
            const to = 4 * (y * width + x), from = 4 * ((height - 1 - y) * width + x);
            for (let c = 0; c < 3; c++) rgba[to + c] = Math.round(frame[from + c] * 255);
            rgba[to + 3] = 255;
          }
          writeFileSync(join(preview, `${name}-${version}.png`), encodePng({ width, height, rgba }));
        }
      }
    }
  } finally {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  }
}

if (!process.env.NODE_TEST_CONTEXT && resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) await main();
