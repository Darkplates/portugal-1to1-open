import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import { createGroundMaterials } from '../../client/ground/materials.js';
import { createNightSurfaceLights, projectNightSource } from '../../client/ground/wet-surface.js';
import { STREET_IRRADIANCE_RANGE, streetPavingRadiance } from '../../client/props/street-light-profile.js';
import * as props from '../../client/props/build.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { patchStreetPools, pavingAreaLuminance } from '../../client/render/night-lighting.js';
import { patchMaterial } from '../../client/sky/chunks.js';
import { createWeather } from '../../client/sky/weather.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { ARCH, BF } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { reflectionLengths } from '../sky/night-rain-capture-metrics.mjs';

const root = new URL('../../', import.meta.url);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const native = process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll'));
const paving = ['asphalt', 'sett', 'calcada'];
const porous = ['grass', 'sand', 'dirt', 'terrain'];

function cameraAt(eye, pitch = 0, yaw = 0) {
  const [cosP, sinP, cosY, sinY] = [Math.cos(pitch), Math.sin(pitch), Math.cos(yaw), Math.sin(yaw)];
  const right = [cosY, sinP * sinY, -cosP * sinY], up = [0, cosP, sinP];
  const back = [sinY, -sinP * cosY, cosP * cosY];
  const angular = 1 / Math.tan(67 * Math.PI / 360);
  const offset = axis => -axis.reduce((sum, v, i) => sum + v * eye[i], 0);
  const rows = [[...right, offset(right)].map(v => v * angular * 720 / 1280),
    [...up, offset(up)].map(v => v * angular), [...back, offset(back) + 0.2].map(v => -v),
    [...back, offset(back)].map(v => -v)];
  return {
    viewProjection: Float64Array.from({ length: 16 }, (_, i) => rows[i % 4][i >> 2]),
    right, up, back,
  };
}

function viewAt(pose, pitch = 0, yaw = 0) {
  const eye = [pose.e - pose.originE, pose.h, pose.s + pose.originN];
  return { ...pose, ...cameraAt(eye, pitch, yaw), eye };
}

function addPavingEmissiveOverride(material) {
  material.userData = { streetSurface: true };
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>',
      'totalEmissiveRadiance = vec3(0.0);\n#include <lights_fragment_begin>');
  };
}

test('Render registers the area pool after the paving material and its emissive hook are ready', async t => {
  const loader = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'three/addons/postprocessing/SMAAPass.js') {
        return { url: 'data:text/javascript,export class SMAAPass {}', shortCircuit: true };
      }
      return next(specifier, context);
    },
  });
  let createRenderPlugin;
  try { ({ createRenderPlugin } = await import('../../client/render/plugin.js')); } finally { loader.deregister(); }
  const render = createRenderPlugin();
  const ctx = {
    THREE: { ...auditThree, BufferAttribute: class {
      constructor(array, itemSize, normalized) { Object.assign(this, { array, itemSize, normalized }); }
    } },
    uniforms: { uWetness: { value: 0 }, uNight: { value: 1 } }, services: {},
    renderer: { extensions: { has: () => false }, getContext: () => ({ getExtension: () => null }) },
  };
  const materials = createGroundMaterials(ctx);
  await render.init(ctx);
  t.after(() => render.dispose());

  for (const [material, flagged] of [[materials['gnd.calcada'], false], [materials['gnd.sett'], true]]) {
    if (flagged) addPavingEmissiveOverride(material);
    patchMaterial(material, ctx);
    const standalone = standardShader();
    material.onBeforeCompile(standalone);
    assert.equal(standalone.uniforms.uStreetPoolNight, undefined);
    assert.doesNotMatch(standalone.fragmentShader, /#define GROUND_WET_LAMPS/);
    const geometry = {
      attributes: { position: { array: Float32Array.of(10, 2, -10, 15, 2, -10, 23, 2, -10) } },
      setAttribute(name, attribute) { this.attributes[name] = attribute; },
    };
    const mesh = { material, geometry, userData: { meshKey: material.name } };
    const lamp = { isInstancedMesh: true, boundingBox: {}, userData: { meshKey: 'prop.lamp-ornate' } };
    const group = { traverse(visit) { visit(mesh); visit(lamp); } };
    ctx.services.render.prepareTile(group);
    render.onTileAdded(material.name, group, { instances: [{ model: 'lamp-ornate',
      matrices: Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 2, -10, 1) }] });

    assert.deepEqual(geometry.attributes.aPavingPool.array, Uint8Array.of(255, 128, 0));
    assert.equal(geometry.attributes.aPavingPool.normalized, true);
    const shader = standardShader();
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uStreetPoolNight, ctx.uniforms.uNight);
    assert.equal(shader.uniforms.uGroundWetness.value, 0);
    assert.match(shader.vertexShader, /vPavingPool = aPavingPool/);
    assert.match(shader.fragmentShader, /#define GROUND_WET_LAMPS/);
    if (flagged) {
      assert.match(shader.fragmentShader, /float pool = vPavingPool;/);
      assert.match(material.customProgramCacheKey(), /street-pools-v2-after-emissive/);
      assert.match(shader.fragmentShader, /totalEmissiveRadiance = vec3\(0\.0\);[\s\S]*totalEmissiveRadiance \+= pavingLight \* power/);
    } else {
      assert.match(material.customProgramCacheKey(), /street-pools-v2:w317/);
      assert.match(shader.fragmentShader, /totalEmissiveRadiance \+= diffuseColor\.rgb \* streetIrradiance/);
    }
  }
});

test('ground finishes share the live wetness uniform and allocate one street-light hook', () => {
  const uWetness = { value: 0 }, uNight = { value: 0 };
  const ctx = { THREE: auditThree, uniforms: { uWetness, uNight } };
  const materials = createGroundMaterials(ctx);
  for (const key of [...paving, ...porous]) {
    const material = materials[`gnd.${key}`];
    if (paving.includes(key)) patchStreetPools(material, uNight);
    patchMaterial(material, ctx);
    const shader = standardShader();
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uGroundWetness, uWetness);
    assert.match(shader.fragmentShader, /#define GROUND_WEATHER_WETNESS/);
    assert.match(shader.fragmentShader, /#ifndef GROUND_WEATHER_WETNESS/);
    if (paving.includes(key)) {
      assert.equal(shader.uniforms.uStreetPoolNight, uNight);
      assert.equal(shader.vertexShader.match(/attribute vec4 aStreetPools/g).length, 1);
      assert.match(shader.fragmentShader, /roughnessFactor, 0\.07, wetGroundPuddle/);
    } else {
      assert.doesNotMatch(shader.fragmentShader, /wetGroundPuddle|groundLampGlint/);
    }
  }
  const weather = createWeather({ initial: 'atlantic_front' });
  weather.setPreset('atlantic_front');
  weather.update(30, {});
  weather.setPreset('clear_nortada');
  const material = materials['gnd.calcada'];
  const shader = standardShader(), key = material.customProgramCacheKey();
  material.onBeforeCompile(shader);
  uWetness.value = weather.update(12, {}).wetness;
  const initialWetness = shader.uniforms.uGroundWetness.value;
  uWetness.value = weather.update(115, {}).wetness;
  assert.ok(initialWetness > 0.4 && shader.uniforms.uGroundWetness.value < initialWetness * 0.38);
  assert.equal(material.customProgramCacheKey(), key);
});

test('visible tile lamps stay under the same paving after an origin shift and disappear on removal', () => {
  const uniforms = { uNight: { value: 1 } };
  const light = createNightSurfaceLights(uniforms);
  const shader = standardShader();
  createGroundMaterials({ THREE: auditThree, uniforms })['gnd.calcada'].onBeforeCompile(shader);
  const matrix = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 15, 20, -35, 1);
  light.add('3/0/-10/7', { level: 0, zone: 3, size: 512, originX: -5120, originY: 3584,
    instances: [{ model: 'lamp-modern', matrices: matrix }] });
  const eye = { zone: 3, e: -5106, s: -3610, h: 22, originE: -5106, originN: 3610,
    hour: 21.5, active: true };
  const { nightLampCount, nightLampHeads } = shader.uniforms;
  light.update(viewAt(eye));
  assert.equal(nightLampCount.value, 1);
  assert.ok(Math.abs(nightLampHeads.value[0] - 1) < 1e-5);
  assert.ok(Math.abs(nightLampHeads.value[1] - 25.68) < 1e-5);
  assert.ok(Math.abs(nightLampHeads.value[2] + 9.8) < 1e-5);
  light.update(viewAt({ ...eye, originE: eye.originE - 2048, originN: eye.originN + 2048 }));
  assert.equal(nightLampHeads.value[0], 2049);
  assert.ok(Math.abs(nightLampHeads.value[2] - 2038.2) < 1e-4);
  light.update(viewAt({ ...eye, zone: 0 }));
  assert.equal(nightLampCount.value, 0);
  light.update(viewAt(eye));
  assert.equal(nightLampCount.value, 1);
  light.remove('3/0/-10/7');
  light.update(viewAt(eye));
  assert.equal(nightLampCount.value, 0);
});

test('paving samples the lit side of a facade and follows storefront closing time', () => {
  const uniforms = { uNight: { value: 1 } }, light = createNightSurfaceLights(uniforms);
  const shader = standardShader();
  createGroundMaterials({ THREE: auditThree, uniforms })['gnd.asphalt'].onBeforeCompile(shader);
  const attribute = (...values) => ({ array: Float32Array.from(values) });
  const facade = {
    key: 'bld.facade',
    positions: Float32Array.of(12, 9.5, -12, 20, 9.5, -12, 20, 20, -12, 12, 20, -12),
    normals: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1),
    uvs: Float32Array.of(0, -0.5, 8, -0.5, 8, 10, 0, 10),
    attrs: {
      aArch: attribute(ARCH.RETAIL_BOX), aWallW: attribute(8), aGroundFloorH: attribute(3.2),
      aFloorH: attribute(3), aBayW: attribute(2.5), aFlags: attribute(BF.HAS_SHOPS),
      aAppearance: attribute(0, 0, 0, 0), aSeedGrade: attribute(16003, 32768, 32768),
      aRoofline: attribute(16384 + 500),
    },
  };
  light.add('0/0/0/0', { zone: 0, level: 0, size: 512, originX: 0, originY: 0, meshes: [facade] });
  const eye = { zone: 0, e: 16, s: -1, h: 11.6, originE: 0, originN: 0, active: true };
  const { nightWindowCount, nightWindowSources } = shader.uniforms;
  const shops = () => nightWindowSources.value.filter((v, i) => i % 4 === 3 && i < nightWindowCount.value * 4 && v < 0);
  light.update(viewAt({ ...eye, hour: 18.5 }));
  const open = shops();
  assert.ok(open.some(value => value <= -0.5));
  light.update(viewAt({ ...eye, hour: 3 }));
  assert.ok(shops().every(value => value >= -0.13));
  light.update(viewAt({ ...eye, s: -24, hour: 18.5 }, 0, Math.PI));
  assert.equal(nightWindowCount.value, 0);
});

test('the source list rejects hidden, occluded and off-screen mounted lamps', () => {
  class Vector3 {
    set(...values) { this.values = values; return this; }
    sub(eye) { return this.set(...this.values.map((value, i) => value - eye[i])); }
    length() { return Math.hypot(...this.values); }
    normalize() { const length = this.length(); return this.set(...this.values.map(value => value / length)); }
  }
  class Raycaster {
    layers = {};
    set(eye, direction) { this.direction = direction.values; }
    intersectObject(object, recursive, hits) {
      if (object.wall && this.direction[0] > 0.1 && this.direction[2] < 0 && this.far > 8) hits.push({ distance: 8 });
    }
  }
  const uniforms = {}, lights = createNightSurfaceLights(uniforms, { Raycaster, Vector3 });
  const shader = standardShader();
  createGroundMaterials({ THREE: auditThree, uniforms })['gnd.calcada'].onBeforeCompile(shader);
  const position = (x, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 9.8, z, 1];
  const matrices = Float32Array.of(...position(-6, -20), ...position(5, -20), ...position(4, 20),
    ...position(30, -10), ...position(0, -0.02));
  const hidden = Float32Array.from(position(0, -20));
  const unmounted = Float32Array.from(position(-2, -20));
  const fixture = (array, visible) => ({
    isInstancedMesh: true, isMesh: true, visible, layers: { mask: 1 }, material: { visible: true },
    userData: { meshKey: 'prop.lamp-ornate' }, instanceMatrix: { array },
    geometry: { getAttribute: name => name === 'aLampGlass' },
  });
  const wall = { wall: true, visible: true, isMesh: true, userData: {}, material: { visible: true } };
  const children = [fixture(matrices, true), fixture(hidden, false), wall];
  lights.add('0/0/0/0', { zone: 0, level: 0, size: 512, originX: 0, originY: 0,
    instances: [matrices, hidden, unmounted].map(matrices => ({ model: 'lamp-ornate', matrices })) },
  { visible: true, children, traverseVisible(visit) { children.filter(object => object.visible).forEach(visit); } });
  const pose = { zone: 0, e: 0, s: 0, h: 11.6, originE: 0, originN: 0, hour: 21.5, active: true };
  lights.update(viewAt(pose, -0.02));
  assert.equal(shader.uniforms.nightLampCount.value, 1);
  assert.equal(shader.uniforms.nightLampHeads.value[0], -6);
  lights.update(viewAt(pose, -0.02, Math.PI));
  assert.equal(shader.uniforms.nightLampCount.value, 1);
  assert.equal(shader.uniforms.nightLampHeads.value[2], 20);
  lights.update(viewAt({ ...pose, active: false }, -0.02));
  assert.equal(shader.uniforms.nightLampCount.value, 0);
  assert.equal(shader.uniforms.nightSurfaceActive.value, 0);
});

const wave30 = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/wave30-night-rain.json', import.meta.url), 'utf8'));
const tileDirectory = new URL('../../data/tiles-v10/', import.meta.url);
const scenePoses = wave30.filter(({ name }) => ['rossio-night-storm-level', 'ribeira-quay-night-rain'].includes(name));
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);

test('v10 survey sources and projected mirror points share a screen column', {
  skip: !existsSync(new URL('manifest.json', tileDirectory)) && 'Baked v10 tiles unavailable',
}, async t => {
  for (const pose of scenePoses) {
    const zone = zoneForLonLat(pose.lon, pose.lat);
    const [e, n] = project(zone, pose.lon, pose.lat), [tx, ty] = tileOf(0, e, n);
    const uniforms = {}, lights = createNightSurfaceLights(uniforms), shader = standardShader();
    createGroundMaterials({ THREE: auditThree, uniforms })['gnd.calcada'].onBeforeCompile(shader);
    for (let x = tx - 1; x <= tx + 1; x++) {
      for (let y = ty - 1; y <= ty + 1; y++) {
        const key = `${zone}/0/${x}/${y}`, path = new URL(key + '.bin.gz', tileDirectory);
        if (!existsSync(path)) continue;
        const tile = decodeTile(gunzipSync(readFileSync(path)));
        const payload = await buildTilePayload({ zone, level: 0, x, y, key, quality: 'high' }, tile,
          { buildings, ground, props });
        lights.add(key, payload);
      }
    }
    const camera = viewAt({ zone, e, s: -n, h: pose.h, originE: e - 123, originN: n + 234,
      hour: pose.time, active: true }, pose.pitch, pose.yaw);
    lights.update(camera);
    const { nightLampCount, nightLampHeads, nightLampBeams, nightWindowCount, nightWindowSources,
      nightWindowBases } = shader.uniforms;
    assert.ok(nightLampCount.value > 0 && nightWindowCount.value > 0, pose.name);
    const check = (count, sources, getBase) => Array.from({ length: count }, (_, i) => {
      const source = Array.from(sources.subarray(i * 4, i * 4 + 3));
      const screen = projectNightSource(camera.viewProjection, ...source);
      assert.ok(screen, pose.name);
      const base = Math.min(getBase(i, source[1]), camera.eye[1] - 0.25);
      const virtual = [source[0], 2 * base - source[1], source[2]];
      const fraction = (camera.eye[1] - base) / (camera.eye[1] - virtual[1]);
      assert.ok(fraction > 0 && fraction < 1, pose.name);
      const mirror = virtual.map((value, j) => camera.eye[j] + fraction * (value - camera.eye[j]));
      // The glass and the optical image can lie at different depths in a
      // pitched camera. The shader centres the wet-film lobe on the glass
      // column while retaining the mirror's depth and vertical position.
      const sourceOffset = source.map((value, j) => value - camera.eye[j]);
      const mirrorOffset = mirror.map((value, j) => value - camera.eye[j]);
      const column = dot(sourceOffset, camera.right) / dot(sourceOffset, camera.back);
      const shift = column * dot(mirrorOffset, camera.back) - dot(mirrorOffset, camera.right);
      const aligned = mirror.map((value, j) => value + shift * camera.right[j]);
      const homogeneous = [...aligned, 1];
      const clipX = dot(homogeneous, [0, 4, 8, 12].map(j => camera.viewProjection[j]));
      const clipW = dot(homogeneous, [3, 7, 11, 15].map(j => camera.viewProjection[j]));
      assert.ok(clipW > 0 && Math.abs(clipX / clipW - screen[0]) * 640 < 2, pose.name);
      return Math.round((1 + screen[0]) * 640);
    });
    const lamps = check(nightLampCount.value, nightLampHeads.value,
      (i, height) => height - nightLampBeams.value[i * 3 + 2]);
    const windows = check(nightWindowCount.value, nightWindowSources.value, i => nightWindowBases.value[i]);
    t.diagnostic(`${pose.name}: lamp columns ${lamps.join(', ')}; aperture columns ${windows.join(', ')}`);
  }
});

test('ANGLE readback separates paving film, flat puddles and diffuse wet soil', {
  skip: !native && 'Native Windows ANGLE DLLs unavailable',
}, t => {
  const directory = mkdtempSync(join(tmpdir(), 'portugal-wet-ground-'));
  t.after(() => {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  });
  const ctx = { THREE: auditThree, uniforms: { uWetness: { value: 0 }, uNight: { value: 0 } } };
  const materials = createGroundMaterials(ctx);
  const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const irradiance = [0.5, 0.30, 0.15];
  for (const key of [...paving, ...porous]) {
    const material = materials[`gnd.${key}`];
    patchMaterial(material, ctx);
    if (key === 'calcada') addPavingEmissiveOverride(material);
    if (paving.includes(key)) patchStreetPools(material, ctx.uniforms.uNight);
    const shader = standardShader();
    material.onBeforeCompile(shader);
    const vertex = shader.vertexShader
      .replace('vec3 transformed = vec3(position.x * 240.0 + 300.0, 4.0 + position.y * 10.0, -position.y * 210.0 - 312.0);',
        'vec3 transformed = vec3(position.x * 12.0, -1.65, -12.0 - position.y * 10.0);')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal;')
      .replace(/vGroundMetres = aGroundOrigin[^;]+;/,
        'vGroundMetres = vec2(-87400.0, -105700.0) + vec2(transformed.x, -transformed.z);')
      .replace('vStreetPools = aStreetPools * 0.1;', 'vStreetPools = probePools;')
      .replace('vStreetPosition = vec2(position.x, -position.z);', 'vStreetPosition = vec2(transformed.x, -transformed.z);')
      .replace('vPavingPool = aPavingPool;', 'vPavingPool = probeArea;')
      .replace('vStreetIrradiance = aStreetIrradiance;',
        `vStreetIrradiance = probeArea * vec3(${irradiance.join(', ')}) * ${(2 / STREET_IRRADIANCE_RANGE).toFixed(2)};`);
    const fragment = shader.fragmentShader
      .replace('float roughnessFactor = 0.98;', `float roughnessFactor = ${material.roughness.toFixed(2)};`)
      .replace('vec3 normal = normalize(vec3(0.1, 0.98, 0.08));',
        'vec3 normal = vec3(0.0, probeUp, sqrt(max(0.0, 1.0 - probeUp * probeUp)));')
      .replace('#include <emissivemap_fragment>', 'vec3 totalEmissiveRadiance = vec3(0.0);')
      // Include diffuse street lighting in the dry probe only, to isolate wet highlights in the other draws.
      .replace('vec3 outgoingLight = diffuseColor.rgb * reflectedLight.directDiffuse;',
        'vec3 outgoingLight = diffuseColor.rgb * reflectedLight.directDiffuse + probeDiffusePool * totalEmissiveRadiance;')
      .replace('outgoingLight * normal.y, roughnessFactor', 'outgoingLight, roughnessFactor');
    writeFileSync(join(directory, `${key}.vert.glsl`), prefix +
      '#define attribute in\n#define varying out\nuniform vec4 probePools;\nuniform float probeArea;\n' +
      vertex.replace(/#include <\w+>/g, ''));
    writeFileSync(join(directory, `${key}.frag.glsl`), prefix +
      '#define varying in\n#define texture2D texture\nuniform float probeUp, probeDiffusePool;\n' +
      fragment.replace(/#include <\w+>/g, ''));
    if (key === 'calcada') {
      const projection = fragment.replace('vec4 diffuseColor = vec4(1.0);', `
        vec3 ray = vec3((gl_FragCoord.xy - vec2(640.0, 360.0)) / (360.0 / tan(radians(33.5))), -1.0);
        float belowHorizon = -dot(ray, viewMatrix[1].xyz);
        if (belowHorizon <= 0.0) discard;
        vec3 vViewPosition = -ray * ((cameraPosition.y - 9.8) / belowHorizon);
        vec3 point = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
        vec2 vGroundMetres = vec2(-87522.38, -105471.31) + vec2(point.x, -point.z);
        vec4 diffuseColor = vec4(1.0);
      `).replace('vec3 normal = vec3(0.0, probeUp, sqrt(max(0.0, 1.0 - probeUp * probeUp)));',
        'vec3 normal = viewMatrix[1].xyz;');
      writeFileSync(join(directory, 'rossio-paving.vert.glsl'), readFileSync(join(directory, 'calcada.vert.glsl')));
      writeFileSync(join(directory, 'rossio-paving.frag.glsl'), prefix +
        '#define varying in\n#define texture2D texture\nuniform float probeUp, probeDiffusePool;\n' +
        projection.replace(/#include <\w+>/g, ''));
    }
  }
  const literal = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landscape/AngleSnow.cs', 'test/ground/AngleWetGround.cs']
    .map(path => literal(fileURLToPath(new URL(path, root))));
  const command = `$ErrorActionPreference = 'Stop'
    Add-Type -Path @(${sources.join(', ')})
    [SkyAngleSmoke]::RunWetGround(${literal(angle)}, ${literal(directory)})`;
  t.diagnostic(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim());

  const samples = 128 * 64;
  let asphaltStrength;
  function read(key, condition) {
    const file = readFileSync(join(directory, `${key}-${condition}.bin`));
    assert.equal(file.length, samples * 16);
    let meanRed = 0, meanRoughness = 0, pools = 0;
    for (let i = 0; i < file.length; i += 16) {
      meanRed += file.readFloatLE(i) / samples;
      const roughness = file.readFloatLE(i + 12);
      meanRoughness += roughness / samples;
      if (roughness < 0.15) pools++;
    }
    return { meanRed, meanRoughness, pools, file };
  }
  for (const key of [...paving, ...porous]) {
    const dry = read(key, 'dry'), draining = read(key, 'draining'), front = read(key, 'front');
    assert.ok(front.meanRed < draining.meanRed && draining.meanRed < dry.meanRed, key);
    const lamp = read(key, 'lamp'), plaza = read(key, 'plaza');
    if (paving.includes(key)) {
      const slope = read(key, 'slope');
      const dryPool = read(key, 'dry-pool');
      assert.deepEqual(read(key, 'dry-day-pool').file, dry.file);
      let minimumGain = Infinity, maximumError = 0;
      for (let i = 0; i < dry.file.length; i += 16) {
        const albedo = [0, 4, 8].map(channel => dry.file.readFloatLE(i + channel));
        const lit = 0.2126 * dryPool.file.readFloatLE(i) + 0.7152 * dryPool.file.readFloatLE(i + 4) +
          0.0722 * dryPool.file.readFloatLE(i + 8);
        const ambient = 0.2126 * albedo[0] + 0.7152 * albedo[1] + 0.0722 * albedo[2];
        const [r, g, b] = streetPavingRadiance(albedo, irradiance, 1);
        const expected = key === 'calcada' ? pavingAreaLuminance(albedo, ambient, 0.5, 1)
          : ambient + 0.2126 * r + 0.7152 * g + 0.0722 * b;
        minimumGain = Math.min(minimumGain, lit - ambient);
        maximumError = Math.max(maximumError, Math.abs(lit - expected));
      }
      assert.ok(minimumGain > 0 && maximumError < 1e-5,
        `${key}: minimum dry pool gain ${minimumGain}, maximum diffuse reference error ${maximumError}`);
      assert.ok(front.meanRoughness < draining.meanRoughness && draining.meanRoughness < dry.meanRoughness, key);
      assert.ok(front.pools > 50 && front.pools < samples / 2, key);
      assert.equal(slope.pools, 0);
      let peakGlint = 0;
      for (let i = 0; i < lamp.file.length; i += 16) {
        peakGlint = Math.max(peakGlint, lamp.file.readFloatLE(i) - front.file.readFloatLE(i));
      }
      const plazaSheen = plaza.meanRed - front.meanRed;
      t.diagnostic(`${key}: minimum dry pool gain ${minimumGain.toFixed(5)} luminance, maximum diffuse reference error ${maximumError.toExponential(2)}`);
      t.diagnostic(`${key}: lamp peak ${peakGlint.toFixed(3)}, plaza mean ${plazaSheen.toFixed(3)} scene-linear red`);
      assert.ok(peakGlint > 0.04 && plazaSheen > 0.01, key);
      assert.deepEqual(read(key, 'mirror-dry').file, dry.file);
      assert.deepEqual(read(key, 'mirror-day').file, front.file);
      function streak(condition, control) {
        const { file } = read(key, condition);
        let minX = 128, maxX = -1, minY = 64, maxY = -1, peak = 0, count = 0;
        for (let i = 0; i < samples; i++) {
          const gain = file.readFloatLE(i * 16) - control.file.readFloatLE(i * 16);
          peak = Math.max(peak, gain);
          if (gain <= 0.008) continue;
          const x = i % 128, y = Math.floor(i / 128);
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
          count++;
        }
        return { width: Math.max(0, maxX - minX + 1), length: Math.max(0, maxY - minY + 1),
          peak: Number(peak.toFixed(3)), count };
      }
      const measures = [streak('mirror-draining', draining), streak('mirror-wet', front),
        streak('mirror-window', front), streak('mirror-shop', front)];
      const [low, wet, window, shop] = measures;
      t.diagnostic(`${key}: reflected lamp draining/wet, window, shop: ${JSON.stringify(measures)}`);
      assert.ok(wet.length > 3 * wet.width && wet.peak > 4 * low.peak, key);
      assert.ok(window.length > window.width && window.peak > 0.018, key);
      assert.ok(shop.length > shop.width && shop.peak > 0.018, key);
      assert.ok(wet.peak < 0.288, key);
      if (key === 'asphalt') asphaltStrength = wet.peak;
      else assert.ok(wet.peak < asphaltStrength * 0.65, key);
      function groundLuma({ file }) {
        const values = Array.from({ length: samples }, (_, i) =>
          0.2126 * file.readFloatLE(i * 16) + 0.7152 * file.readFloatLE(i * 16 + 4) + 0.0722 * file.readFloatLE(i * 16 + 8));
        values.sort((a, b) => a - b);
        const mean = values.reduce((sum, value) => sum + value, 0) / samples;
        return [mean, values[Math.floor(samples * 0.95)], values[Math.floor(samples * 0.995)], values.at(-1)]
          .map(value => Number(value.toFixed(4)));
      }
      t.diagnostic(`${key}: scene-linear ground luma mean/p95/p99.5/max before → lamp: ${groundLuma(front)}
        → ${groundLuma(read(key, 'mirror-wet'))}`);
    } else {
      assert.equal(front.meanRoughness, dry.meanRoughness);
      assert.equal(lamp.meanRed, front.meanRed);
      assert.equal(plaza.meanRed, front.meanRed);
    }
    t.diagnostic(`${key}: dry/draining/front roughness ${[dry, draining, front]
      .map(value => value.meanRoughness.toFixed(3)).join('/')}, ${front.pools} pool pixels, front/dry red ${(front.meanRed / dry.meanRed).toFixed(3)}`);
  }

  const width = 1280, height = 720;
  const region = [814, 43, 1082, 366];
  const sceneLuma = name => {
    const bytes = readFileSync(join(directory, `rossio-paving-${name}.bin`));
    const rgba = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
    return Float64Array.from({ length: width * height }, (_, i) =>
      0.2126 * rgba[4 * i] + 0.7152 * rgba[4 * i + 1] + 0.0722 * rgba[4 * i + 2]);
  };
  const clear = sceneLuma('clear');
  const mean = values => {
    let sum = 0;
    for (let y = region[1]; y < region[3]; y++) {
      for (let x = region[0]; x < region[2]; x++) sum += values[y * width + x];
    }
    return sum / ((region[2] - region[0]) * (region[3] - region[1]));
  };
  for (const preset of ['rain', 'storm']) {
    const pavement = sceneLuma(preset), unlit = sceneLuma(`${preset}-unlit`);
    const lengths = reflectionLengths(unlit, pavement, width, region, 0.0075);
    const average = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
    t.diagnostic(`Rossio projected calçada ${preset}: linear ground mean ${mean(pavement).toFixed(5)} vs clear ${mean(clear).toFixed(5)}, ` +
      `mean without reflected light ${mean(unlit).toFixed(5)}. ${lengths.length} streaks ${JSON.stringify(lengths)}, mean ${average.toFixed(1)} px`);
    assert.ok(lengths.length >= 2 && lengths.length <= 3 && average >= 12 && average < 82, preset);
    assert.ok(mean(pavement) > mean(unlit), preset);
    for (let y = region[1]; y < region[3]; y++) {
      for (let x = region[0]; x < region[2]; x++) {
        const i = y * width + x;
        if (pavement[i] - unlit[i] > 0.0075) {
          assert.ok(Math.min(...[850, 869, 1050].map(column => Math.abs(x - column))) <= 4, `${preset}: x=${x}`);
        }
      }
    }
  }
});
