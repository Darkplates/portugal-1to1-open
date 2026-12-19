// Assemble the patched sources without a browser. Use the same installed Three
// revision as the client when it is present. The offline fixture retains every
// patch anchor and the first #define, including the boundary that failed in r11.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { patchStreetPools, isStreetSurface } from '../../client/render/night-lighting.js';
import { CascadedShadows } from '../../client/render/shadows.js';
import { patchMaterial } from '../../client/sky/chunks.js';
import { createGroundMaterials, createTerrainMaterial } from '../../client/ground/materials.js';

const root = new URL('../../', import.meta.url);
const fixtureChunks = {
  ...auditThree.ShaderChunk,
  packing: 'float unpackRGBAToDepth(vec4 sampleValue) { return sampleValue.r; }',
  beginnormal_vertex: 'vec3 objectNormal = normal;',
  emissivemap_fragment: 'vec3 totalEmissiveRadiance = vec3(0.0);',
  tonemapping_fragment: '', colorspace_fragment: '',
  common: '', lights_pars_begin: '', uv_vertex: '', begin_vertex: '', worldpos_vertex: '', map_fragment: '',
  color_fragment: '', roughnessmap_fragment: '', normal_fragment_maps: '', lights_fragment_end: '',
  opaque_fragment: '', fog_fragment: '', logdepthbuf_pars_vertex: '', logdepthbuf_pars_fragment: '',
  logdepthbuf_vertex: '', logdepthbuf_fragment: '',
};

export async function localThree() {
  let module;
  if (process.env.PT1TO1_TEST_THREE) module = await import(pathToFileURL(resolve(process.env.PT1TO1_TEST_THREE)).href);
  else {
    let source;
    try { source = import.meta.resolve('three'); }
    catch (error) { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error; }
    if (source) module = await import(source);
  }
  if (module) {
    const revision = readFileSync(new URL('client/index.html', root), 'utf8').match(/three@0\.(\d+)\.0\/build/)[1];
    assert.equal(String(module.REVISION), revision, 'Test Three revision must match the client import map');
    assert.ok(module.ShaderLib.standard && module.ShaderChunk);
  }
  return module;
}

export function assertDirectiveBoundaries(source, label) {
  const clean = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, match => match.replace(/[^\r\n]/g, ' '));
  for (const [index, line] of clean.split(/\r?\n/).entries()) {
    if (!line.includes('#')) continue;
    assert.match(line, /^[ \t]*#[ \t]*(?:define|undef|if|ifdef|ifndef|elif|else|endif|include|extension|version|line|pragma|error)\b/,
      label + ' has a directive joined to GLSL on line ' + (index + 1));
    assert.doesNotMatch(line.slice(line.indexOf('#') + 1).replaceAll('##', ''), /#/,
      label + ' has two GLSL directives joined on line ' + (index + 1));
  }
}

const includePattern = /^[ \t]*#include[ \t]+<([\w.]+)>[ \t]*$/gm;

function resolveIncludes(source, chunks, parents = []) {
  return source.replace(includePattern, (_, name) => {
    assert.ok(Object.hasOwn(chunks, name), 'Unknown Three shader chunk ' + name);
    assert.ok(!parents.includes(name), 'Cyclic Three shader chunk ' + name);
    return resolveIncludes(chunks[name], chunks, [...parents, name]);
  });
}

// WebGLProgram expands integer light counters and marked loops before handing
// the source to WebGL. Use one directional light to exercise the shadow hook.
function expandWebGLConstants(source) {
  const counts = /\b(?:NUM_(?:DIR|POINT|SPOT|RECT_AREA|HEMI|LIGHT_PROBE)[A-Z_]*|NUM_CLIPPING_PLANES|UNION_CLIPPING_PLANES)\b/g;
  return source.replace(counts, word => word === 'NUM_DIR_LIGHTS' ? '1' : '0')
    .replace(/#pragma unroll_loop_start\s*for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s*#pragma unroll_loop_end/g,
      (_, first, last, content) => Array.from({ length: Math.max(0, last - first) }, (_, index) => {
        const i = Number(first) + index;
        return content.replace(/\[\s*i\s*\]/g, '[ '+i+' ]').replace(/\bUNROLLED_LOOP_INDEX\b/g, String(i));
      }).join(''));
}

const glsl = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DArray;\n';
const vertexAliases = '#define attribute in\n#define varying out\n#define texture2D texture\n';
const fragmentAliases = [
  '#define varying in', 'out highp vec4 pc_fragColor;', '#define gl_FragColor pc_fragColor',
  '#define gl_FragDepthEXT gl_FragDepth', '#define texture2D texture', '#define textureCube texture',
  '#define texture2DProj textureProj', '#define texture2DLodEXT textureLod',
  '#define texture2DProjLodEXT textureProjLod', '#define textureCubeLodEXT textureLod',
  '#define texture2DGradEXT textureGrad', '#define texture2DProjGradEXT textureProjGrad',
  '#define textureCubeGradEXT textureGrad',
].join('\n') + '\n';
const vertexInputs = [
  'uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, viewMatrix;',
  'uniform mat3 normalMatrix;', 'uniform vec3 cameraPosition;', 'uniform bool isOrthographic;',
  'attribute vec3 position, normal;', 'attribute vec2 uv;',
].join('\n') + '\n';
const fragmentInputs = [
  'uniform mat4 viewMatrix;', 'uniform vec3 cameraPosition;', 'uniform bool isOrthographic;',
].join('\n') + '\n';

const definitions = material => [
  ...Object.entries(material.defines ?? {}).filter(([, value]) => value !== false)
    .map(([name, value]) => '#define ' + name + ' ' + value),
  ...(material.map ? ['#define USE_MAP', '#define MAP_UV uv'] : []),
  ...(material.side === auditThree.DoubleSide ? ['#define DOUBLE_SIDED'] : []),
  ...(material.transparent ? [] : ['#define OPAQUE']),
].join('\n') + '\n';

function assemble(material, THREE) {
  const stock = THREE?.ShaderLib.standard;
  const shader = material.isShaderMaterial ? {
    vertexShader: material.vertexShader, fragmentShader: material.fragmentShader, uniforms: { ...material.uniforms },
  } : stock ? { vertexShader: stock.vertexShader, fragmentShader: stock.fragmentShader, uniforms: {} } : standardShader();
  if (!stock && !material.isShaderMaterial) {
    shader.vertexShader = '#define STANDARD\n' + shader.vertexShader;
    shader.fragmentShader = '#define STANDARD\n' + shader.fragmentShader;
  }
  material.onBeforeCompile(shader);
  const defs = definitions(material);
  const fallbackStandard = !stock && !material.isShaderMaterial;
  function compile(stage, source) {
    const label = material.name + ' ' + stage;
    assertDirectiveBoundaries(source, label);
    if (!material.isShaderMaterial && stage === 'fragment') {
      assert.match(source, /^[ \t]*#define STANDARD\b/m, label + ' lost the opening Three directive');
    }
    const chunks = THREE?.ShaderChunk ?? fixtureChunks;
    let expanded = resolveIncludes(source, chunks);
    assert.doesNotMatch(expanded, /^[ \t]*#include\b/m, label + ' has an unresolved Three include');
    if (fallbackStandard && stage === 'fragment') {
      expanded = expanded.replace('getDirectionalLightInfo( directionalLight, directLight );', [
        'bool receiveShadow = true;',
        'vec3 geometryPosition = -vViewPosition;',
        'struct Light { vec3 direction; vec3 color; };',
        'Light directLight = Light(vec3(0.0, 1.0, 0.0), vec3(1.0));',
      ].join('\n'));
    }
    expanded = expandWebGLConstants(expanded);
    assertDirectiveBoundaries(expanded, label);
    const prefix = stage === 'vertex' ? vertexAliases : fallbackStandard ?
      fragmentAliases.replace('out highp vec4 pc_fragColor;\n', '') : fragmentAliases;
    const inputs = stage === 'vertex' ? vertexInputs : fragmentInputs;
    const output = stage === 'fragment' && stock ?
      chunks.colorspace_pars_fragment + '\nvec4 linearToOutputTexel(vec4 value) { return LinearTransferOETF(value); }\n' : '';
    return glsl + prefix + defs + (fallbackStandard ? '' : inputs) + output + expanded;
  }
  return { vert: compile('vertex', shader.vertexShader), frag: compile('fragment', shader.fragmentShader) };
}

export async function groundPrograms() {
  const THREE = await localThree();
  const ctx = { THREE: THREE ?? auditThree, origin: { e: 0, n: 0 }, player: { zone: 0 },
    uniforms: {}, services: {}, settings: { quality: 'high' } };
  ctx.services.sky = { patchMaterial: material => patchMaterial(material, ctx) };
  const shadows = new CascadedShadows(ctx);
  const materials = {
    ...createGroundMaterials(ctx),
    'gnd.terrain.map': createTerrainMaterial(ctx, { width: 256, height: 256 }),
    'gnd.terrain.atlas': createTerrainMaterial(ctx, { width: 256, height: 336 }),
  };
  return { revision: THREE?.REVISION, programs: Object.entries(materials).map(([name, material]) => {
    if (material.isMeshStandardMaterial) {
      ctx.services.sky.patchMaterial(material);
      if (isStreetSurface(material)) patchStreetPools(material, { value: 0 });
      shadows.addMaterial(material);
    }
    return { name, ...assemble(material, THREE) };
  }) };
}

export const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
export const nativeAngle = process.platform === 'win32' &&
  ['libEGL.dll', 'libGLESv2.dll'].every(name => existsSync(join(angle, name)));

export function compileGroundPrograms(programs, { link = false } = {}) {
  const directory = mkdtempSync(fileURLToPath(new URL('./ground-shaders-', import.meta.url)));
  try {
    for (const { name, vert, frag } of programs) {
      writeFileSync(join(directory, name + (link ? '.vert.glsl' : '.vs.glsl')), vert);
      writeFileSync(join(directory, name + (link ? '.frag.glsl' : '.fs.glsl')), frag);
    }
    const quote = value => "'" + value.replaceAll("'", "''") + "'";
    const files = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs', 'client/render/AngleOcclusion.cs',
      'test/ground/AngleGroundPrograms.cs']
      .map(file => quote(resolve(file)));
    const dirs = quote(angle) + ',' + quote(directory);
    const operation = link ? 'Run(' + dirs + ',$false,0,0,$false,0,$false,$false,$false)' :
      'CompileGroundPrograms(' + dirs + ')';
    const command = "$ErrorActionPreference='Stop'\nAdd-Type -Path @(" + files.join(',') + ')\n' +
      '[SkyAngleSmoke]::' + operation;
    return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command],
      { cwd: root, encoding: 'utf8', timeout: link ? 360_000 : 60_000, windowsHide: true });
  } finally {
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  }
}
