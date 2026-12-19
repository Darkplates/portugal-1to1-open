import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { patchWallMasonry } from '../../client/heritage/masonry.js';
import { makeMaterials } from '../../client/landmarks/materials.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const angle = process.argv[2] ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: local ANGLE libraries are unavailable');
  process.exit(0);
}
const THREE = { MeshStandardMaterial: class { constructor(values) { Object.assign(this, values); } } };
const landmark = makeMaterials(THREE, ['sandstone']).sandstone;
const scratch = mkdtempSync(join(tmpdir(), 'portugal-wave27-shaders-'));
const prefix = '#version 300 es\nprecision highp float; precision highp int;\n';
const files = [];
const escape = s => "'" + s.replaceAll("'", "''") + "'";
try {
  for (const [name, material, instanced] of [['wall', {}, false], ['obidos', landmark, true]]) {
    patchWallMasonry(material);
    const shader = {
      uniforms: {},
      vertexShader: `#include <common>
        in vec3 position, normal;
        uniform mat4 modelMatrix;
        uniform mat4 instanceMatrix;
        void main() {
          #include <begin_vertex>
          #include <project_vertex>
        }`,
      fragmentShader: `#include <common>
        uniform mat4 viewMatrix;
        out vec4 testColour;
        void main() {
          vec3 normal = vec3(0.0, 0.0, 1.0), totalEmissiveRadiance = vec3(0.0);
          vec4 diffuseColor = vec4(vec3(0.7), 1.0);
          #include <color_fragment>
          #include <emissivemap_fragment>
          testColour = vec4(diffuseColor.rgb + totalEmissiveRadiance, 1.0);
        }`,
    };
    material.onBeforeCompile(shader);
    const vertex = prefix + (instanced ? '#define USE_INSTANCING\n' : '') + '#define varying out\n#define attribute in\n' +
      shader.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position;')
        .replace('#include <project_vertex>', 'gl_Position = vec4(position, 1.0);').replace('#include <common>', '');
    const fragment = prefix + '#define varying in\n' +
      shader.fragmentShader.replace(/#include <[^>]+>/g, '');
    for (const [ext, source] of [['vert', vertex], ['frag', fragment]]) {
      const path = join(scratch, name + '.' + ext + '.glsl');
      writeFileSync(path, source);
      files.push(path);
    }
  }
  const harness = ['../../client/sky/tools/AngleSmoke.cs', '../../client/sky/tools/AngleDaylight.cs',
    '../../client/render/AngleOcclusion.cs'].map(path => escape(fileURLToPath(new URL(path, import.meta.url))));
  const script = `$ErrorActionPreference = 'Stop'
    Add-Type -Path @(${harness.join(', ')})
    [SkyAngleSmoke]::Run(${escape(angle)}, ${escape(scratch)}, $false, 0, 0, $false, 0, $false, $false, $false)`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  for (const file of files) unlinkSync(file);
  rmdirSync(scratch);
}
