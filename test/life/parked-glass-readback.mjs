import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { localTimeToUtc, solarPosition } from '../../client/engine/solar.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { createLifeVehicleMaterial, PARKED_FADE_OFFSET } from '../../client/life/parked-vehicles.js';
import { buildProps } from '../../client/props/build.js';
import { isCarBody } from '../../client/props/vehicle-fleet.js';
import { createVehicleGeometry } from '../../client/props/vehicle-geometry.js';
import { createVehicleMaterial } from '../../client/props/vehicle-material.js';
import { FILMIC_GLSL } from '../../client/render/shaders.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { THREE } from './three.mjs';

const root = new URL('../../', import.meta.url);
const width = 1280, height = 720;
const quote = value => "'" + value.replaceAll("'", "''") + "'";
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const version = '#version 300 es\nprecision highp float;\n';
const strip = source => source.replace(/^\s*#include <[^>]+>\s*$/gm, '');

function prepareProgram(directory, name, material, sun, aligned) {
  const shader = { uniforms: {}, vertexShader: `
    in vec4 clip;
    in vec3 point, normal, paint;
    in float rear;
    out vec3 vPoint, vNormal, vPaint;
    out float vRear;
    void main() {
      #include <color_vertex>
      gl_Position = clip;
      vPoint = point;
      vNormal = normal;
      vPaint = paint;
      vRear = rear;
    }
  `, fragmentShader: `
    in vec3 vPoint, vNormal, vPaint;
    in float vRear;
    out vec4 outputColor;
    struct ReflectedLight { vec3 directSpecular; vec3 indirectSpecular; };
    const vec3 luma = vec3(.2126, .7152, .0722);
    ${FILMIC_GLSL}
    void main() {
      vec4 diffuseColor = vec4(vPaint, 1.0);
      float roughnessFactor = .48;
      vec3 totalEmissiveRadiance = vec3(0.0);
      #include <color_fragment>
      #include <roughnessmap_fragment>
      #include <emissivemap_fragment>
      vec3 n = normalize(vNormal), v = normalize(-vPoint);
      vec3 sun = ${aligned ? 'reflect(-v, n)' : `vec3(${sun.join(', ')})`};
      vec3 h = normalize(sun + v);
      float nl = max(dot(n, sun), 0.0), nv = max(dot(n, v), 0.0), nh = max(dot(n, h), 0.0);
      float a2 = pow(roughnessFactor, 4.0);
      float d = a2 / (3.14159265 * pow(1.0 + (a2 - 1.0) * nh * nh, 2.0));
      float visibility = .5 / max(1e-5, nl * sqrt(a2 + (1.0 - a2) * nv * nv) +
        nv * sqrt(a2 + (1.0 - a2) * nl * nl));
      float fresnel = .04 + .96 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
      ReflectedLight reflectedLight = ReflectedLight(vec3(3.3 * nl * d * visibility * fresnel), vec3(.05));
      #include <aomap_fragment>
      vec3 hdr = diffuseColor.rgb * (.35 + 3.3 * nl / 3.14159265) + totalEmissiveRadiance +
        reflectedLight.directSpecular + reflectedLight.indirectSpecular;
      vec3 linear = clamp(portugalFilmic(hdr * exp2(2.4)), 0.0, 1.0);
      vec3 srgb = mix(12.92 * linear, 1.055 * pow(linear, vec3(1.0 / 2.4)) - .055,
        step(vec3(.0031308), linear));
      outputColor = vec4(srgb, vRear > .5 && vVehicleSurface > .5 && vVehicleSurface < 1.5 ? .5 : 1.0);
    }
  ` };
  material.onBeforeCompile(shader);
  writeFileSync(join(directory, name + '.vert'), version + '#define varying out\n#define attribute in\n' + strip(shader.vertexShader));
  writeFileSync(join(directory, name + '.frag'), version + '#define varying in\n' + strip(shader.fragmentShader));
}

function cameraInputs(tile, pose, e, n) {
  const eye = pose.h ?? terrainSampler(tile)(e - tile.originX, n - tile.originY) + 1.7;
  const right = [Math.cos(pose.yaw), 0, -Math.sin(pose.yaw)];
  const up = [Math.sin(pose.yaw) * Math.sin(pose.pitch), Math.cos(pose.pitch), Math.cos(pose.yaw) * Math.sin(pose.pitch)];
  const back = [Math.sin(pose.yaw) * Math.cos(pose.pitch), -Math.sin(pose.pitch), Math.cos(pose.yaw) * Math.cos(pose.pitch)];
  const focal = 1 / Math.tan(67 * Math.PI / 360);
  const cars = [];
  for (const { model, matrices, colors } of buildProps(tile, { detail: 2, quality: 'high' }).instances) {
    if (!isCarBody(model)) continue;
    for (let i = 0; i < matrices.length; i += 16) {
      const m = matrices.subarray(i, i + 16);
      const point = [m[12] + tile.originX - e, m[13] - eye, m[14] - tile.originY + n];
      cars.push({ model, m, point, paint: colors.subarray(i / 16 * 3, i / 16 * 3 + 3) });
    }
  }
  cars.sort((a, b) => dot(a.point, a.point) - dot(b.point, b.point));
  const { model, m, point, paint } = cars[0];
  const { position, normal, color, aPaint, aVehicleSurface } = createVehicleGeometry(THREE, model).attributes;
  const vertices = new Float32Array(position.count * 16);
  const rotate = (array, i, j) => m[j] * array[i] + m[j + 4] * array[i + 1] + m[j + 8] * array[i + 2];
  for (let index = 0; index < position.count; index++) {
    const i = index * 3;
    const p = point.map((offset, j) => offset + rotate(position.array, i, j));
    const normalWorld = point.map((_, j) => rotate(normal.array, i, j));
    const z = -dot(back, p);
    const rgb = aPaint.array[index] ? paint : color.array.subarray(i, i + 3);
    const clip = [focal * height / width * dot(right, p), focal * dot(up, p), z - .2, z];
    vertices.set([...clip, ...p, ...normalWorld, ...rgb, Number(position.array[i + 2] > 0),
      aVehicleSurface.array[index], 0], index * 16);
  }
  return { model, distance: Math.hypot(point[0], point[2]), eye, vertices };
}

function measure(bytes) {
  let samples = 0, max = 0, above245 = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    if (bytes[i + 3] !== 128 && bytes[i + 3] !== 127) continue;
    const luma = .2126 * bytes[i] + .7152 * bytes[i + 1] + .0722 * bytes[i + 2];
    samples++;
    max = Math.max(max, luma);
    above245 += Number(luma > 245);
  }
  return { samples, max, above245 };
}

function maxDelta(before, after) {
  let max = 0;
  for (let i = 0; i < before.length; i++) {
    max = Math.max(max, Math.abs(before[i] - after[i]));
  }
  return max;
}

function main() {
  const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
  const pose = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave30-street.json', root)))
    .find(view => view.name === 'vila-vicosa-eye');
  const [e, n] = project(0, pose.lon, pose.lat), [x, y] = tileOf(0, e, n);
  const file = new URL(`data/tiles-v10/0/0/${x}/${y}.bin.gz`, root);
  if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll')) || !existsSync(file)) {
    console.log('SKIP: Vila Viçosa glass readback needs local Windows ANGLE DLLs and the v10 tile');
    return;
  }
  const tile = decodeTile(gunzipSync(readFileSync(file)));
  const { vertices, ...info } = cameraInputs(tile, pose, e, n);
  const sun = solarPosition(pose.lat, pose.lon, localTimeToUtc(pose.date, pose.time, 'Europe/Lisbon')).direction;
  const directory = mkdtempSync(join(tmpdir(), 'pt-w259-glass-'));
  try {
    const variants = ['before', 'parked', 'moving'];
    const layouts = [];
    for (const aligned of [false, true]) for (const [index, name] of variants.entries()) {
      const material = index === 0 ? createVehicleMaterial(THREE, {}, true) : createLifeVehicleMaterial(THREE);
      const program = (aligned ? 'paired-' : '') + ['flat', 'facade', 'glass'][index];
      prepareProgram(directory, program, material, sun, aligned);
      for (let i = 15; i < vertices.length; i += 16) vertices[i] = index === 1 ? PARKED_FADE_OFFSET : 0;
      writeFileSync(join(directory, `${aligned ? 'glint' : 'solar'}-${name}.triangles`), Buffer.concat([
        Buffer.from(Int32Array.of(1, index + (aligned ? 3 : 0), vertices.length / 16).buffer), Buffer.from(vertices.buffer),
      ]));
      layouts.push('4clip 3point 3normal 3paint 1rear 1aVehicleSurface 1aVehicleFade');
    }
    writeFileSync(join(directory, 'layouts.txt'), layouts.join('\n'));
    writeFileSync(join(directory, 'width.txt'), '1');
    writeFileSync(join(directory, 'profile.bin'), Buffer.alloc(16));
    const cs = fileURLToPath(new URL('../buildings/FacadeCapture.cs', import.meta.url));
    const script = ["$ErrorActionPreference = 'Stop'", `Add-Type -Path ${quote(cs)} -ReferencedAssemblies System.Drawing`,
      `[FacadeCapture]::RunPixels(${quote(angle)}, ${quote(directory)}, ${quote(directory)}, ${width}, ${height})`];
    console.log(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script.join('\n')], { encoding: 'utf8' }).trim());
    for (const light of ['solar', 'glint']) {
      const images = variants.map(name => readFileSync(join(directory, `${light}-${name}.rgba`)));
      const [before, parked, moving] = images;
      const results = Object.fromEntries(variants.map((name, i) => [name, measure(images[i])]));
      const movingDelta = maxDelta(before, moving);
      console.log(JSON.stringify({ camera: pose.name, light, ...info, ...results, movingDelta }));
      assert.ok(movingDelta <= 1, 'Moving fleet shading must match the original material within RGBA8 precision');
      assert.ok(results.before.samples > 500 && results.parked.samples === results.before.samples);
      assert.equal(results.parked.above245, 0);
      if (light === 'glint') assert.ok(results.before.above245 > 0);
    }
  } finally {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  }
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) main();
