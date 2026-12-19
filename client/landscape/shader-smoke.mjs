import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLandscapeMaterial, createScatterMaterial } from './materials.js';
import { applyVolcanicTerrainFinish, CLIFF_ROCK, createCliffMaterial } from './cliff-lithology.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const angle = resolve(process.argv[2] ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox'));
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: pass an installed Windows ANGLE DLL directory');
  process.exit(0);
}

class StandardMaterial {
  isMeshStandardMaterial = true;
  onBeforeCompile() {}
  customProgramCacheKey() { return 'standard'; }
}

const THREE = { MeshStandardMaterial: StandardMaterial, Vector4: class {}, DataTexture: class {} };
const terrain = new StandardMaterial();
const volcanicTerrain = new StandardMaterial();
const volcanicStartup = new StandardMaterial();
const landscape = createLandscapeMaterial({ THREE }, { value: 2 });
const tile = {
  side: 1, mask: Uint8Array.of(0, 0, 0, 0), originX: 0, originY: 0, size: 512, biome: 0,
};
landscape.apply(terrain, tile);
landscape.apply(volcanicTerrain, tile);
applyVolcanicTerrainFinish(volcanicTerrain, tile, { texture: {}, side: 64 });
applyVolcanicTerrainFinish(volcanicStartup, tile);
const scatter = createScatterMaterial({ THREE });
const shader = () => ({
  uniforms: {},
  vertexShader: `in vec3 position;
in vec3 normal;
in vec2 uv;
in mat4 instanceMatrix;
uniform mat4 modelMatrix;
uniform vec3 cameraPosition;
out vec3 vViewPosition;
out vec3 vColor;
#include <common>
void main() {
  vec3 transformed = position;
  vec3 objectNormal = normal;
  vColor = vec3(1.0);
  #include <color_vertex>
  #include <beginnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  vViewPosition = transformed;
  gl_Position = vec4(transformed, 1.0);
}`,
  fragmentShader: `in vec3 vViewPosition;
in vec3 vColor;
out vec4 colour;
uniform vec3 cameraPosition;
uniform mat4 viewMatrix;
#include <common>
void main() {
  vec4 diffuseColor = vec4(0.5 * vColor, 1.0);
  float roughnessFactor = 0.9;
  vec3 normal = vec3(0.0, 1.0, 0.0);
  float faceDirection = 1.0;
  #include <color_fragment>
  #include <roughnessmap_fragment>
  #include <normal_fragment_maps>
  #include <lights_physical_fragment>
  struct SnowSmokeLight { vec3 directDiffuse; vec3 indirectDiffuse; vec3 directSpecular; } reflectedLight;
  reflectedLight.directDiffuse = diffuseColor.rgb * (0.5 + 0.5 * normal.y);
  reflectedLight.indirectDiffuse = diffuseColor.rgb * 0.2;
  reflectedLight.directSpecular = vec3(0.0);
  #include <aomap_fragment>
  vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  #include <opaque_fragment>
  colour = vec4(outgoingLight, roughnessFactor);
}`,
});

const quote = value => "'" + value.replaceAll("'", "''") + "'";
const folder = mkdtempSync(join(here, '.landscape-shader-'));
const files = [];
try {
  const cliffs = Object.entries(CLIFF_ROCK).map(([name, rock]) =>
    [name.toLowerCase(), createCliffMaterial({ THREE }, rock), false]);
  for (const [name, material, instanced] of [
    ['terrain', terrain, false], ['terrain-basalt', volcanicTerrain, false], ['terrain-startup', volcanicStartup, false],
    ['scatter', scatter, true], ...cliffs,
  ]) {
    const source = shader();
    const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
    const vertex = '#define attribute in\n#define varying out\n' + (instanced ? '#define USE_INSTANCING\n#define USE_COLOR\n' : '');
    const fragment = '#define varying in\n#define texture2D texture\n';
    material.onBeforeCompile(source);
    for (const [stage, glsl] of [['vert', vertex + source.vertexShader], ['frag', fragment + source.fragmentShader]]) {
      const file = join(folder, name + '.' + stage + '.glsl');
      files.push(file);
      writeFileSync(file, prefix + glsl.replace(/#include <\w+>/g, ''));
    }
  }
  const harness = ['../sky/tools/AngleSmoke.cs', '../sky/tools/AngleDaylight.cs', '../render/AngleOcclusion.cs']
    .map(file => quote(resolve(here, file))).join(', ');
  const command = '$ErrorActionPreference = "Stop"; Add-Type -Path @(' + harness + ')' +
    '; $run = [SkyAngleSmoke].GetMethod("Run"); $smokeArgs = @(' + quote(angle) + ', ' + quote(folder) + ', $false, 0)' +
    '; foreach ($parameter in $run.GetParameters() | Select-Object -Skip $smokeArgs.Length) ' +
    '{ if ($parameter.ParameterType -eq [bool]) { $smokeArgs += $false } else { $smokeArgs += 0 } }; ' +
    '$run.Invoke($null, $smokeArgs)';
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  for (const file of files) if (existsSync(file)) unlinkSync(file);
  rmdirSync(folder);
}
