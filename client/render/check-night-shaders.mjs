import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeMaterials } from '../landmarks/materials.js';
import { createPropModels } from '../props/models.js';
import { patchStreetPools } from './night-lighting.js';
import { BLOOM_DOWN, DISPLAY, EXPOSURE, FULLSCREEN_VERTEX } from './shaders.js';

const angle = process.argv[2] ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: pass the directory of a local Windows ANGLE installation');
  process.exit(0);
}

const THREE = {
  MeshStandardMaterial: class { constructor(values) { Object.assign(this, values); } onBeforeCompile() {} },
  BufferGeometry: class { setAttribute() {} computeBoundingBox() {} computeBoundingSphere() {} },
  Float32BufferAttribute: class {},
};
const night = { value: 1 };
const road = { onBeforeCompile() {}, customProgramCacheKey: () => 'road' };
patchStreetPools(road, night);
const monument = makeMaterials(THREE, ['white'], night).white;
const lamp = createPropModels({ THREE, uniforms: { uNight: night } })['lamp-wall'].material;
const es = '#version 300 es\nprecision highp float; precision highp int;\n';
const vertex = es + `
  #define attribute in
  #define varying out
  in vec3 position;
  uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix;
  #ifdef USE_INSTANCING
    in mat4 instanceMatrix;
  #endif
`;
const fragment = es + '#define varying in\nuniform mat4 viewMatrix; out vec4 testColor;\n';
const programs = new Map([
  ['exposure', [vertex + FULLSCREEN_VERTEX, es + EXPOSURE]],
  ['bloom', [vertex + FULLSCREEN_VERTEX, es + BLOOM_DOWN]],
  ['display', [vertex + FULLSCREEN_VERTEX, es + DISPLAY.replace('#include <common>', '')
    .replace('#include <tonemapping_pars_fragment>',
      'vec3 AgXToneMapping(vec3 c) { return c; } vec3 ACESFilmicToneMapping(vec3 c) { return c; }')]],
]);

for (const [name, material, instanced] of [['road', road, false], ['lamp', lamp, true],
  ['monument', monument, false], ['instanced-monument', monument, true]]) {
  const shader = {
    uniforms: {},
    vertexShader: `void main() {
      #include <begin_vertex>
      #include <project_vertex>
    }`,
    fragmentShader: `void main() {
      vec3 normal = vec3(0.0, 0.0, 1.0);
      vec4 diffuseColor = vec4(0.62, 0.58, 0.49, 1.0);
      vec3 totalEmissiveRadiance = vec3(0.0);
      #include <emissivemap_fragment>
      testColor = vec4(totalEmissiveRadiance, 1.0);
    }`,
  };
  material.onBeforeCompile(shader);
  programs.set(name, [
    vertex.replace('#define attribute', (instanced ? '#define USE_INSTANCING\n' : '') + '#define attribute') +
      shader.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position;')
        .replace('#include <project_vertex>', 'gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);'),
    fragment + shader.fragmentShader.replace('#include <emissivemap_fragment>', ''),
  ]);
}

const harness = ['../sky/tools/AngleSmoke.cs', '../sky/tools/AngleDaylight.cs', './AngleOcclusion.cs']
  .map(file => fileURLToPath(new URL(file, import.meta.url)));
const directory = mkdtempSync(join(tmpdir(), 'portugal-night-glsl-'));
const paths = [];
const escape = input => `'${input.replaceAll("'", "''")}'`;
try {
  for (const [name, [vert, frag]] of programs) for (const [stage, source] of [['vert', vert], ['frag', frag]]) {
    const path = join(directory, `${name}.${stage}.glsl`);
    writeFileSync(path, source, 'utf8');
    paths.push(path);
  }
  const command = `$ErrorActionPreference = 'Stop'
    Add-Type -Path @(${harness.map(escape).join(', ')})
    [SkyAngleSmoke]::Run(${escape(angle)}, ${escape(directory)}, $false, 0, 0, $false, 0, $false, $false, $false)`;
  const run = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
} finally {
  for (const path of paths) unlinkSync(path);
  rmdirSync(directory);
}
