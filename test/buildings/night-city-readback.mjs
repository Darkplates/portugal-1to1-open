import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBuildings } from '../../client/buildings/build.js';
import { createBlockMaterial } from '../../client/buildings/block-material.js';
import { auditThree, describeProgram } from '../../client/render/program-audit.mjs';
import { FILMIC_GLSL } from '../../client/render/shaders.js';
import { ARCH, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { building } from './fixture.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const root = new URL('../../', import.meta.url);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: local Windows ANGLE DLLs are unavailable');
  process.exit(0);
}
const baseline = process.argv[2] ?? '03dcf9e';
const materialURL = new URL('client/buildings/materials.js', root);
const baselineURL = materialURL.href + '?night-city-baseline';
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
const distances = [300, 450, 600, 800, 2000];
const focal = 1 / Math.tan(67 * Math.PI / 360);
const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const kinds = ['bld.facade.far', 'bld.facade', 'bld.glass', 'bld.roof.tile.far'];
const names = ['flat', 'facade', 'glass', 'roof'];
const standardVertex = `in vec4 clip;
in vec3 linearColor;
in vec3 viewPosition;
in vec2 uv;
out vec3 vPaint, vViewPosition;
void main() {
  #include <begin_vertex>
  vPaint = linearColor;
  vViewPosition = viewPosition;
  gl_Position = clip;
  #include <project_vertex>
}`;
const standardFragment = `in vec3 vPaint, vViewPosition;
out vec4 colour;
uniform float uNight;
const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
${FILMIC_GLSL}
vec3 toSRGB(vec3 c) {
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
void main() {
  vec4 diffuseColor = vec4(vPaint, 1.0);
  vec3 totalEmissiveRadiance = vec3(0.0);
  float roughnessFactor = 0.89;
  #include <color_fragment>
  #include <roughnessmap_fragment>
  #include <emissivemap_fragment>
  vec3 incident = mix(vec3(0.66), vec3(0.091, 0.100, 0.125), uNight);
  vec3 radiance = diffuseColor.rgb * incident + totalEmissiveRadiance;
  vec3 outgoingLight = radiance;
  #include <opaque_fragment>
  colour = vec4(toSRGB(clamp(portugalFilmic(outgoingLight * 1.85), 0.0, 1.0)), surfaceID);
  if (energyProbe) colour.rgb = clamp(totalEmissiveRadiance * 0.5, 0.0, 1.0);
}`;

class Color extends auditThree.Color {
  constructor(hex) {
    super(hex);
    [this.r, this.g, this.b] = [16, 8, 0].map(shift => {
      const channel = ((hex >> shift) & 255) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
  }
}

function prepareShaders(directory, api, hour, energyProbe) {
  const materials = api.createBuildingMaterials({ THREE: { ...auditThree, Color } });
  const layouts = kinds.map((key, index) => {
    const vertexShader = index === 1 || index === 2 ? standardVertex
      .replace('in vec3 linearColor;\nin vec3 viewPosition;\n', '')
      .replace('vPaint = linearColor;', 'vPaint = vec3(1.0);')
      .replace('vViewPosition = viewPosition;', 'vViewPosition = vec3(0.0);') : standardVertex;
    const shader = { vertexShader, fragmentShader: standardFragment, uniforms: {} };
    materials[key].onBeforeCompile(shader);
    const stripIncludes = glsl => glsl.replace(/^\s*#include <[^>]+>\s*$/gm, '');
    const fragment = shader.fragmentShader.replaceAll('uniform float uNight;', '')
      .replace('uniform float uBldHour;', `const float uBldHour = ${hour.toFixed(1)};`)
      .replace('uniform float uBldRoofNight;', '#define uBldRoofNight uNight')
      .replace(/\buNight\b/g, '(nightSample * (1.0 / 0.7))');
    writeFileSync(join(directory, `${names[index]}.vert`), prefix + '#define varying out\n#define attribute in\n' +
      stripIncludes(shader.vertexShader));
    const surface = index === 3 ? 64 : 128;
    // The existing harness writes a raw night value of 0.7.
    writeFileSync(join(directory, `${names[index]}.frag`), prefix + '#define varying in\nuniform float uNight;\n' +
      `#define nightSample uNight\nconst float surfaceID = ${surface}.0 / 255.0;\nconst bool energyProbe = ${energyProbe};\n` +
      stripIncludes(fragment));
    if (key === 'bld.facade') {
      const { data, width: profileWidth, image } = shader.uniforms.uBldProfiles.value;
      writeFileSync(join(directory, 'width.txt'), String(profileWidth));
      writeFileSync(join(directory, 'profile.bin'), Buffer.from((data ?? image).buffer));
    }
    return ['4clip', '3linearColor', '3viewPosition', '2uv',
      ...Array.from(shader.vertexShader.matchAll(/attribute (float|vec[234]) (\w+);/g),
        ([, type, name]) => (type === 'float' ? '1' : type.at(-1)) + name)];
  });
  if (api === after && hour === 22 && !energyProbe) {
    const shader = { uniforms: {},
      vertexShader: `in vec3 position, normal;
      const mat4 modelMatrix = mat4(1.0);
      #include <common>
      void main() {
        vec3 transformed = position;
        #include <worldpos_vertex>
        gl_Position = vec4(position, 1.0);
      }`,
      fragmentShader: `out vec4 colour;
      const vec3 cameraPosition = vec3(0.0);
      #include <common>
      void main() {
        vec3 outgoingLight = vec3(0.5);
        #include <opaque_fragment>
        colour = vec4(outgoingLight, 1.0);
      }` };
    createBlockMaterial(auditThree, {}).onBeforeCompile(shader);
    const source = glsl => prefix + '#define texture2D texture\n#define varying ' +
      glsl.replace(/^\s*#include <[^>]+>\s*$/gm, '');
    writeFileSync(join(directory, 'block.vert'), source('out\n' + shader.vertexShader));
    writeFileSync(join(directory, 'block.frag'), source('in\n' + shader.fragmentShader));
  }
  writeFileSync(join(directory, 'layouts.txt'), layouts.map(row => row.join(' ')).join('\n'));
  return { layouts, programs: new Set(Object.values(materials).map(material => describeProgram(material).signature)).size };
}

const strip = Array.from({ length: 270 }, (_, i) => {
  const x = (i - 135) * 21, w = 17 + (i % 5) * 0.45;
  const levels = 3 + i % 4;
  return building({ id: 700 + i, style: STYLE.MADEIRA, archetype: ARCH.DETACHED_HOUSE, material: MAT.PLASTER,
    groundZ: 0, baseZ: 0, levels, height: 3 * levels + 1.4, roofHeight: 1.4, roofShape: ROOF.GABLED,
    ring: Float32Array.of(x, 0, x + w, 0, x + w, 10, x, 10), flags: 0, facadeColor: 0xe7d2ab, roofColor: 0xaa694b });
});
const tile = { buildings: strip };
const detailed = buildBuildings(tile, { detail: 1, quality: 'high' }).filter(mesh => mesh.key === 'bld.facade');
const compact = buildBuildings(tile, { detail: 0, quality: 'high' });

function meshData(meshes, layouts, distance, phase) {
  const chunks = [Buffer.alloc(4)];
  for (const mesh of meshes) {
    const kind = kinds.indexOf(mesh.key), layout = layouts[kind];
    const stride = layout.reduce((sum, name) => sum + Number(name[0]), 0);
    const vertices = new Float32Array(stride * mesh.indices.length);
    let output = 0;
    for (const i of mesh.indices) {
      const at = i * 3;
      const w = distance - mesh.positions[at + 2];
      const x = mesh.positions[at], y = mesh.positions[at + 1] - 8;
      vertices.set([x * focal * height / width + phase * w * 2 / width, y * focal, w - 1, w], output);
      vertices.set(mesh.colors ? mesh.colors.subarray(at, at + 3) : [255, 255, 255], output + 4);
      for (let channel = 4; channel < 7; channel++) {
        vertices[output + channel] *= (kind === 0 ? 1.04 : kind === 3 ? 0.98 : 1) / 255;
      }
      vertices.set([-x, -y, w], output + 7);
      if (mesh.uvs) vertices.set(mesh.uvs.subarray(i * 2, i * 2 + 2), output + 10);
      output += 12;
      for (const name of layout.slice(4)) {
        const { itemSize, array } = mesh.attrs[name.slice(1)];
        vertices.set(array.subarray(i * itemSize, (i + 1) * itemSize), output);
        output += itemSize;
      }
    }
    const header = Buffer.alloc(8);
    header.writeInt32LE(kind);
    header.writeInt32LE(mesh.indices.length, 4);
    chunks.push(header, Buffer.from(vertices.buffer));
  }
  chunks[0].writeInt32LE(meshes.length);
  return Buffer.concat(chunks);
}

function measure(frames, alpha = 128) {
  const values = [];
  let lit = 0;
  for (const frame of frames) {
    for (let i = 0; i < frame.length; i += 4) {
      if (frame[i + 3] !== alpha) continue;
      const value = 0.2126 * frame[i] + 0.7152 * frame[i + 1] + 0.0722 * frame[i + 2];
      values.push(value);
      lit += Number(value > 115);
    }
  }
  values.sort((a, b) => a - b);
  if (values.length <= (alpha === 64 ? 100 : 1000)) {
    const alphas = new Map();
    for (let i = 3; i < frames[0].length; i += 4) {
      const channel = frames[0][i];
      alphas.set(channel, (alphas.get(channel) ?? 0) + 1);
    }
    assert.fail(`The fixture needs visible pixels on the strip for alpha ${alpha}. Got ${JSON.stringify([...alphas])}`);
  }
  const rounded = number => Math.round(number * 1000) / 1000;
  return { pixels: values.length, mean: rounded(values.reduce((sum, value) => sum + value, 0) / values.length),
    p99: rounded(values[Math.ceil(values.length * 0.99) - 1]), litPercent: rounded(100 * lit / values.length) };
}

const quote = value => "'" + value.replaceAll("'", "''") + "'";
const directories = Array.from({ length: 5 }, () => mkdtempSync(join(tmpdir(), 'w202-night-strip-')));
try {
  const variants = [[before, 22, false], [after, 22, false], [after, 3, false],
    [before, 22, true], [after, 22, true]];
  const layouts = directories.map((dir, index) => prepareShaders(dir, ...variants[index]));
  assert.equal(layouts[0].programs, layouts[1].programs);
  for (const dir of directories.slice(0, 2)) writeFileSync(join(dir, 'profile-draws.txt'), '');
  const phases = [0, 0.5];
  const name = (lod, distance, phase, time) => `${lod}-${distance}-${phase}-${time}`;
  for (const [index, dir] of directories.entries()) {
    for (const [lod, meshes] of [['L0', detailed], ['L1', compact]]) {
      if (index >= 3 && lod === 'L1') continue;
      for (const distance of distances) {
        for (const phase of phases) {
          const bytes = meshData(meshes, layouts[index].layouts, distance, phase);
          writeFileSync(join(dir, name(lod, distance, phase, 'dusk') + '.triangles'), bytes);
          if (index <= 1 && phase === 0) writeFileSync(join(dir, name(lod, distance, phase, 'day') + '.triangles'), bytes);
        }
      }
    }
  }
  const source = fileURLToPath(new URL('FacadeCapture.cs', import.meta.url));
  const calls = directories.map(dir => `[FacadeCapture]::RunPixels(${quote(angle)}, ${quote(dir)}, ${quote(dir)}, ${width}, ${height})`);
  const command = ["$ErrorActionPreference = 'Stop'", `Add-Type -Path ${quote(source)} -ReferencedAssemblies System.Drawing`, ...calls];
  console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', command.join('\n')], { encoding: 'utf8' }).trim());
  const frames = (index, lod, distance, time, samples = phases) => samples.map(phase =>
    readFileSync(join(directories[index], name(lod, distance, phase, time) + '.rgba')));
  for (const lod of ['L0', 'L1']) {
    for (const distance of distances) {
      const [old, candidate, late] = [0, 1, 2].map(index => measure(frames(index, lod, distance, 'dusk')));
      const [dayBefore] = frames(0, lod, distance, 'day', [0]);
      const [dayAfter] = frames(1, lod, distance, 'day', [0]);
      assert.deepEqual(dayAfter, dayBefore, `${lod}, ${distance} m daytime framebuffer`);
      const energy = lod === 'L0' ? [3, 4].map(index => measure(frames(index, lod, distance, 'dusk')).mean) : undefined;
      const roof = lod === 'L1' && distance >= 600 ?
        [0, 1].map(index => measure(frames(index, lod, distance, 'dusk'), 64).mean) : undefined;
      console.log(JSON.stringify({ lod, distance, old, candidate, late, energy, roof }));
      assert.ok(late.litPercent < candidate.litPercent * 0.65, `${lod}, ${distance} m occupancy after midnight`);
      if (roof) assert.ok(roof[1] < roof[0] * 0.83, `${distance} m roofs should be darker`);
      if (distance >= 800) {
        assert.ok(candidate.mean < old.mean * 0.83, `${lod}, ${distance} m walls should be darker`);
        assert.ok(candidate.p99 > 115 && candidate.litPercent < 20, `${lod}, ${distance} m points should be bright and sparse`);
      }
      if (energy) assert.ok(Math.abs(energy[1] / energy[0] - 1) < 0.20, `${distance} m emitted energy`);
    }
  }
  console.log(JSON.stringify({ width, height, phases, materials: layouts[1].programs, draws: [detailed.length, compact.length] }));
} finally {
  for (const dir of directories) {
    // Remove only the directories returned by mkdtemp above.
    rmSync(dir, { recursive: true, force: true });
  }
}
