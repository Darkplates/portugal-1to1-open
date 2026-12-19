import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { localTimeToUtc, solarPosition } from '../../client/engine/solar.js';
import { auditThree, describeProgram } from '../../client/render/program-audit.mjs';
import { FILMIC_GLSL } from '../../client/render/shaders.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const root = new URL('../../', import.meta.url);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const baseline = process.argv[2] ?? 'adc4936';
const materialURL = new URL('client/buildings/materials.js', root);
const baselineURL = materialURL.href + '?shop-baseline';
const sourceFile = fileURLToPath(new URL('FacadeCapture.cs', import.meta.url));
const [pose] = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave30-W183.json', root), 'utf8'));
const [east, north] = project(0, pose.lon, pose.lat);
const [minX, minY] = tileOf(0, east - 145, north - 145);
const [maxX, maxY] = tileOf(0, east + 145, north + 145);
const tileFile = (x, y) => new URL(`data/tiles-v8/0/0/${x}/${y}.bin.gz`, root);
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll')) ||
    !existsSync(tileFile(...tileOf(0, east, north)))) {
  console.log('SKIP: the readback needs local Windows ANGLE DLLs and Rua Augusta v8 tiles');
  process.exit(0);
}

const hooks = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'three' ? { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true } : next(specifier, context);
  },
  load(url, context, next) {
    if (url !== baselineURL) return next(url, context);
    return { format: 'module', source: execFileSync('git', ['show', `${baseline}:client/buildings/materials.js`],
      { cwd: root, encoding: 'utf8' }), shortCircuit: true };
  },
});
const [before, after] = await Promise.all([import(baselineURL), import(materialURL.href)]).finally(() => hooks.deregister());

const width = 1280, height = 720;
const clipScale = 1 / Math.tan(67 * Math.PI / 360);
const sinYaw = Math.sin(pose.yaw), cosYaw = Math.cos(pose.yaw);
const sinPitch = Math.sin(pose.pitch), cosPitch = Math.cos(pose.pitch);
const instant = localTimeToUtc(pose.date, pose.time, 'Europe/Lisbon');
const { elevation } = solarPosition(pose.lat, pose.lon, instant);
const sun = Math.min(1, Math.max(0, (elevation + 8) / 11));
const night = 1 - sun * sun * (3 - 2 * sun);
const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const standardVertex = `in vec4 clip;
in vec2 uv;
void main() {
  #include <begin_vertex>
  gl_Position = clip;
  #include <project_vertex>
}`;
const standardFragment = `out vec4 colour;
const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
${FILMIC_GLSL}
vec3 toSRGB(vec3 c) {
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
void main() {
  vec4 diffuseColor = vec4(1.0);
  float roughnessFactor = 0.89;
  vec3 totalEmissiveRadiance = vec3(0.0);
  #include <color_fragment>
  #include <roughnessmap_fragment>
  #include <emissivemap_fragment>
  vec3 lit = diffuseColor.rgb * (0.23 + 0.02 * roughnessFactor) + totalEmissiveRadiance;
  colour = vec4(toSRGB(clamp(portugalFilmic(lit * 1.85), 0.0, 1.0)), glazingID);
}`;

function prepareShaders(directory, api) {
  class Color extends auditThree.Color {
    constructor(hex) {
      super(hex);
      [this.r, this.g, this.b] = [16, 8, 0].map(shift => {
        const c = ((hex >> shift) & 255) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
    }
  }
  const materials = api.createBuildingMaterials({ THREE: { ...auditThree, Color } });
  const signatures = Object.values(materials).map(material => describeProgram(material));
  const programs = [['flat', null], ['facade', 'bld.facade'], ['glass', 'bld.glass']];
  const layouts = [];
  for (const [file, key] of programs) {
    const shader = { vertexShader: standardVertex, fragmentShader: standardFragment, uniforms: {} };
    if (key) {
      materials[key].onBeforeCompile(shader);
      shader.fragmentShader = shader.fragmentShader
        .replace('uniform float uNight;', `uniform float uNight;\n#define uNight (uNight * ${night / 0.7})`)
        .replace('uniform float uBldHour;', `const float uBldHour = ${pose.time};`)
        .replace('  return BldSurface(mix(mean.color', `  if (shop && uNight > 0.0 && result.glazing > 0.68) {
    glazingID = (1.0 + mod(floor(seed * 65536.0 + 0.5) + 37.0 * column + floor(wallWidth * 73.0), 253.0)) / 255.0;
  } else if (row > 0.0 && uNight > 0.0 && visibility >= 1.0 && result.glazing > 0.68) {
    glazingID = 254.0 / 255.0;
  }
  return BldSurface(mix(mean.color`);
    }
    const stripIncludes = glsl => glsl.replace(/^\s*#include <[^>]+>\s*$/gm, '');
    writeFileSync(join(directory, `${file}.vert`), prefix + '#define varying out\n#define attribute in\n' +
      stripIncludes(shader.vertexShader));
    writeFileSync(join(directory, `${file}.frag`), prefix + '#define varying in\nfloat glazingID = 1.0;\n' +
      stripIncludes(shader.fragmentShader));
    layouts.push(['4clip', '2uv', ...Array.from(shader.vertexShader.matchAll(/attribute (float|vec[234]) (\w+);/g),
      ([, type, name]) => (type === 'float' ? '1' : type.at(-1)) + name)]);
    if (file === 'facade') {
      const { data, width: profileWidth } = shader.uniforms.uBldProfiles.value;
      const pixels = data ?? shader.uniforms.uBldProfiles.value.image;
      assert.ok(pixels.every(Number.isFinite));
      writeFileSync(join(directory, 'width.txt'), String(profileWidth));
      writeFileSync(join(directory, 'profile.bin'), Buffer.from(pixels.buffer));
    }
  }
  writeFileSync(join(directory, 'layouts.txt'), layouts.map(row => row.join(' ')).join('\n'));
  return { layouts, keys: signatures.map(program => program.key), programs: new Set(signatures.map(p => p.signature)).size };
}

function projection(x, y, z) {
  const along = -sinYaw * x - cosYaw * z;
  const w = cosPitch * along + sinPitch * y;
  const near = 0.1, far = 300;
  return [(cosYaw * x - sinYaw * z) * clipScale * height / width,
    (cosPitch * y - sinPitch * along) * clipScale, (w * (far + near) - 2 * far * near) / (far - near), w];
}

function meshInput(layouts) {
  const chunks = [Buffer.alloc(4)];
  let draws = 0, tiles = 0;
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
    const file = tileFile(x, y);
    if (!existsSync(file)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    tiles++;
    for (const mesh of buildBuildings(tile, { detail: 1, quality: 'high' })) {
      const kind = mesh.key === 'bld.facade' ? 1 : mesh.key === 'bld.glass' ? 2 : 0;
      const layout = layouts[kind];
      const stride = layout.reduce((sum, name) => sum + Number(name[0]), 0);
      const vertices = new Float32Array(stride * mesh.indices.length);
      let output = 0;
      for (const i of mesh.indices) {
        vertices.set(projection(mesh.positions[i * 3] + tile.originX - east,
          mesh.positions[i * 3 + 1] - pose.h, mesh.positions[i * 3 + 2] + north - tile.originY), output);
        output += 4;
        if (kind) vertices.set(mesh.uvs.subarray(i * 2, i * 2 + 2), output);
        output += 2;
        for (const name of layout.slice(2)) {
          const { itemSize, array } = mesh.attrs[name.slice(1)];
          vertices.set(array.subarray(i * itemSize, (i + 1) * itemSize), output);
          output += itemSize;
        }
      }
      const header = Buffer.alloc(8);
      header.writeInt32LE(kind);
      header.writeInt32LE(mesh.indices.length, 4);
      chunks.push(header, Buffer.from(vertices.buffer));
      draws++;
    }
  }
  chunks[0].writeInt32LE(draws);
  return { triangles: Buffer.concat(chunks), draws, tiles };
}

const quote = value => "'" + value.replaceAll("'", "''") + "'";
const input = mkdtempSync(join(tmpdir(), 'w183-shop-before-'));
const output = mkdtempSync(join(tmpdir(), 'w183-shop-after-'));
try {
  const old = prepareShaders(input, before), next = prepareShaders(output, after);
  assert.deepEqual(next.layouts, old.layouts);
  assert.deepEqual(next.keys, old.keys);
  assert.equal(next.programs, old.programs);
  const { triangles, draws, tiles } = meshInput(next.layouts);
  writeFileSync(join(input, 'day.triangles'), triangles);
  copyFileSync(join(input, 'day.triangles'), join(input, 'dusk.triangles'));
  copyFileSync(join(input, 'day.triangles'), join(output, 'day.triangles'));
  copyFileSync(join(input, 'day.triangles'), join(output, 'dusk.triangles'));
  const calls = [input, output].map(dir => `[FacadeCapture]::RunPixels(${quote(angle)}, ${quote(dir)}, ${quote(dir)}, ${width}, ${height})`);
  const command = ["$ErrorActionPreference = 'Stop'", `Add-Type -Path ${quote(sourceFile)} -ReferencedAssemblies System.Drawing`, ...calls];
  console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', command.join('\n')], { encoding: 'utf8' }).trim());
  const day = [input, output].map(dir => readFileSync(join(dir, 'day.rgba')));
  assert.ok(day[0].equals(day[1]), 'Daytime framebuffer changed');
  const daytimeSHA256 = createHash('sha256').update(day[0]).digest('hex');
  assert.equal(daytimeSHA256, '7e0f2e0807fc043ecc9b748289bc496918b48f6e718f37429de3cbac1ec85bd5',
    'Rua Augusta no longer matches the W183 daytime control');
  console.log(JSON.stringify({ tiles, draws, programs: next.programs, linkedPrograms: 3, night,
    daytimeSHA256 }));

  const [legacy, candidate] = [input, output].map(dir => readFileSync(join(dir, 'dusk.rgba')));
  const bays = new Map();
  let upperPixels = 0;
  for (let i = 0; i < legacy.length; i += 4) {
    const id = legacy[i + 3];
    if (id === 255) continue;
    if (id === 254) {
      assert.equal(legacy.readUInt32LE(i), candidate.readUInt32LE(i), `Upper window changed at pixel ${i / 4}`);
      upperPixels++;
      continue;
    }
    if (!bays.has(id)) bays.set(id, { before: [], after: [], kept: 0, clipped: 0, minX: width, maxX: 0 });
    const bay = bays.get(id);
    const luma = data => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    bay.before.push(luma(legacy));
    bay.after.push(luma(candidate));
    bay.kept += Number(candidate[i + 3] === id);
    bay.clipped += Number(candidate[i] === 255 || candidate[i + 1] === 255 || candidate[i + 2] === 255);
    const x = (i / 4) % width;
    bay.minX = Math.min(bay.minX, x);
    bay.maxX = Math.max(bay.maxX, x);
  }
  const stats = values => {
    const mean = values.reduce((sum, sample) => sum + sample, 0) / values.length;
    return { mean, sd: Math.sqrt(values.reduce((sum, sample) => sum + (sample - mean) ** 2, 0) / values.length) };
  };
  const measured = Array.from(bays, ([id, bay]) => ({ id, pixels: bay.before.length, kept: bay.kept, clipped: bay.clipped,
    x: [bay.minX, bay.maxX], before: stats(bay.before), after: stats(bay.after) }))
    .filter(bay => bay.pixels >= 64 && bay.kept === bay.pixels).sort((a, b) => b.after.mean - a.after.mean);
  assert.ok(upperPixels > 1_000);
  console.log(JSON.stringify({ view: pose.name, display: 'fixed 1.85 gain, Filmic + sRGB', upperPixels,
    bays: measured.slice(0, 6) }));
  const lit = measured[0];
  assert.ok(lit && lit.after.mean >= 55 && lit.after.mean < 155 && lit.after.mean < lit.before.mean - 25);
  assert.ok(lit.after.sd > 8 && lit.clipped === 0);
} finally {
  for (const dir of [input, output]) {
    for (const file of ['flat.vert', 'flat.frag', 'facade.vert', 'facade.frag', 'glass.vert', 'glass.frag',
      'width.txt', 'profile.bin', 'layouts.txt', 'day.triangles', 'dusk.triangles', 'day.rgba', 'dusk.rgba']) {
      const path = join(dir, file);
      if (existsSync(path)) unlinkSync(path);
    }
    rmdirSync(dir);
  }
}
