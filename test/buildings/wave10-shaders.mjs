import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { patchStreetPools } from '../../client/render/night-lighting.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: installed Windows ANGLE libraries are required');
  process.exit(0);
}
const mock = `
  class Material {
    constructor(options) { Object.assign(this, options); }
    dispose() {}
  }
  export class MeshStandardMaterial extends Material {}
  export class ShaderMaterial extends Material {}
  export class DataTexture {}
  export class DataArrayTexture {}
  export class Vector2 {}
  export class Vector3 {}
  export class Color { r = 1; g = 1; b = 1; multiplyScalar() { return this; } }
`;
const hooks = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'three' ? { url: 'data:text/javascript,' + encodeURIComponent(mock), shortCircuit: true } :
    next(specifier, context);
} });
const { createBuildingMaterials } = await import('../../client/buildings/materials.js');
hooks.deregister();
const night = { value: 1 };
const materials = createBuildingMaterials({ player: { zone: 1 }, uniforms: { uNight: night } });
patchStreetPools(materials['gnd.calcada'], night);

const root = fileURLToPath(new URL('.', import.meta.url));
const smoke = fileURLToPath(new URL('../../client/sky/tools/AngleSmoke.cs', import.meta.url));
const dir = mkdtempSync(join(root, '.wave10-angle-'));
const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const vertex = `
in vec3 position;
in vec2 uv;
void main() {
  #include <begin_vertex>
  #include <project_vertex>
}
`;
const fragment = `
out vec4 fragmentColor;
void main() {
  vec4 diffuseColor = vec4(vec3(0.7), 1.0);
  vec3 totalEmissiveRadiance = vec3(0.0);
  float roughnessFactor = 0.9;
  #include <color_fragment>
  #include <roughnessmap_fragment>
  #include <emissivemap_fragment>
  fragmentColor = vec4(diffuseColor.rgb + totalEmissiveRadiance + roughnessFactor * 0.01, 1.0);
}
`;
try {
  for (const key of ['bld.facade', 'bld.glass', 'gnd.calcada']) {
    const shader = { uniforms: {}, vertexShader: vertex, fragmentShader: fragment };
    materials[key].onBeforeCompile(shader);
    writeFileSync(join(dir, key + '.vert.glsl'), prefix + '#define varying out\n#define attribute in\n' +
      shader.vertexShader.replace('#include <project_vertex>', 'gl_Position = vec4(position, 1.0);')
        .replace(/^\s*#include <[^>]+>\s*$/gm, ''));
    writeFileSync(join(dir, key + '.frag.glsl'), prefix + '#define varying in\n' +
      shader.fragmentShader.replace(/^\s*#include <[^>]+>\s*$/gm, ''));
  }
  const ps = value => "'" + value.replaceAll("'", "''") + "'";
  const run = spawnSync('powershell.exe', ['-NoProfile', '-Command',
    "$ErrorActionPreference = 'Stop'\nAdd-Type -Path " + ps(smoke) +
    '\n[SkyAngleSmoke]::Run(' + ps(angle) + ', ' + ps(dir) + ', $false, 0, 0, $false)'], { stdio: 'inherit' });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
} finally {
  for (const name of readdirSync(dir)) unlinkSync(join(dir, name));
  rmdirSync(dir);
}
