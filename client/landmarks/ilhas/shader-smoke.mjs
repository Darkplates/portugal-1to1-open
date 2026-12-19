import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { THREE } from '../../../test/landmarks-ilhas/three-fixture.mjs';
import { createLandmark, disposeLandmark } from './index.js';
import { createLajidoMaterial, createPicoPlants, createPicoWall } from './pico-materials.js';
import { patchMaterial } from '../../sky/chunks.js';

const angle = process.argv[2] ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: pass an installed Windows ANGLE DLL directory');
  process.exit(0);
}
const folder = mkdtempSync(join(tmpdir(), 'portugal-volcanic-'));
const quote = value => "'" + value.replaceAll("'", "''") + "'";
const root = new URL('../../../', import.meta.url);
const standardVertex = `
#include <common>
in vec3 position;
in vec2 uv;
uniform mat4 modelMatrix;
void main() {
  vec3 transformed = position;
  #include <begin_vertex>
  #include <worldpos_vertex>
  gl_Position = vec4(transformed, 1.0);
}`;
const standardFragment = `
#include <common>
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
vec3 inverseTransformDirection(vec3 direction, mat4 matrix) {
  return normalize((vec4(direction, 0.0) * matrix).xyz);
}
struct ReflectedLight { vec3 directDiffuse; vec3 directSpecular; };
void main() {
  vec4 diffuseColor = vec4(1.0);
  vec3 normal = vec3(0.0, 1.0, 0.0);
  float metalnessFactor = 0.0, roughnessFactor = 0.97;
  #include <color_fragment>
  #include <normal_fragment_maps>
  ReflectedLight reflectedLight = ReflectedLight(diffuseColor.rgb, vec3(0.0));
  #include <lights_fragment_end>
  vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.directSpecular;
  #include <opaque_fragment>
  fragmentColor = vec4(outgoingLight, diffuseColor.a);
}`;
const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const strip = source => source.replace(/#include <\w+>/g, '');
const write = (name, vertex, fragment) => {
  writeFileSync(join(folder, name + '.vert.glsl'), prefix +
    '#define varying out\n#define attribute in\n' + strip(vertex));
  writeFileSync(join(folder, name + '.frag.glsl'), prefix +
    '#define varying in\n#define texture2D texture\nout vec4 fragmentColor;\n#define gl_FragColor fragmentColor\n' + strip(fragment));
};
const fumaroles = createLandmark('caldeiras-das-furnas', { THREE });
try {
  const fixtures = new Map([
    ['currais-wall', createPicoWall(THREE)],
    ['pico-plants', createPicoPlants(THREE)],
    ['lajido', createLajidoMaterial(THREE, { isTexture: true }, 512)],
  ]);
  fumaroles.traverse(({ material }) => {
    if (material?.name.endsWith('.steam')) {
      write('steam', `
        in vec3 position;
        in vec2 uv;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
      ` + material.vertexShader, material.fragmentShader);
    }
    if (material?.name.endsWith('.boiling') || material?.name.endsWith('.sinter')) {
      fixtures.set(material.name.split('.').at(-1), material);
    }
  });
  for (const [name, material] of fixtures) {
    const shader = { uniforms: {}, vertexShader: standardVertex, fragmentShader: standardFragment };
    material.isMeshStandardMaterial ??= true;
    patchMaterial(material, { THREE });
    material.onBeforeCompile(shader);
    write(name, shader.vertexShader, shader.fragmentShader);
  }
  const helpers = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs', 'client/render/AngleOcclusion.cs']
    .map(path => quote(fileURLToPath(new URL(path, root))));
  const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + helpers.join(', ') + ')\n' +
    '[SkyAngleSmoke]::Run(' + [quote(angle), quote(folder), '$false', '0', '0',
      '$false', '0', '$false', '$false', '$false'].join(', ') + ')';
  console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim());
} finally {
  disposeLandmark(fumaroles);
  for (const file of readdirSync(folder)) unlinkSync(join(folder, file));
  rmdirSync(folder);
}
