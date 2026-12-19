import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { project } from '../../shared/geo.js';
import * as current from '../../client/landscape/materials.js';
import { baselineAPIs, cameras } from './granite-fixture.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: the native Windows ANGLE DLLs are unavailable');
  process.exit(0);
}
const baseline = (await baselineAPIs(process.argv[2] ?? '5bcecc6')).materials;
const root = new URL('../../', import.meta.url);
const directory = mkdtempSync(join(tmpdir(), 'portugal-granite-'));
const quote = value => "'" + value.replaceAll("'", "''") + "'";
try {
  for (const [name, api] of [['baseline', baseline], ['granite', current]]) {
    const shader = {
      uniforms: {},
      vertexShader: `
        in vec3 position;
        in vec2 uv;
        uniform float testSpan;
        out vec3 vViewPosition;
        void main() {
          gl_Position = vec4(position, 1.0);
          vec2 offset = uv * testSpan;
          vec3 position = vec3(offset.x, 1978.0 + offset.y * 0.06, -offset.y);
          vec3 normal = normalize(vec3(0.0, 1.0, 0.06));
          vViewPosition = vec3(-offset.x, 31.0 - offset.y * 0.06, offset.y);
          #include <begin_vertex>
        }
      `,
      fragmentShader: `
        in vec3 vViewPosition;
        out vec4 colour;
        void main() {
          mat4 viewMatrix = mat4(1.0);
          vec4 diffuseColor = vec4(0.28, 0.25, 0.20, 1.0);
          vec3 normal = normalize(vec3(0.0, 1.0, 0.06));
          float faceDirection = 1.0;
          #include <color_fragment>
          #include <normal_fragment_maps>
          colour = vec4(diffuseColor.rgb * (0.25 + 0.75 * dot(normal, normalize(vec3(0.58, 0.79, 0.20)))), 1.0);
        }
      `,
    };
    api.patchLandscapeTerrain(shader, api.landscapeTerrainUniforms({}));
    const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
    const strip = source => source.replace(/#include <\w+>/g, '');
    writeFileSync(join(directory, name + '.vert.glsl'), prefix + '#define varying out\n' + strip(shader.vertexShader));
    writeFileSync(join(directory, name + '.frag.glsl'),
      prefix + '#define varying in\n#define texture2D texture\n' + strip(shader.fragmentShader));
  }
  const pose = cameras.find(shot => shot.name === 'torre-summit-30m');
  const [e, n] = project(0, pose.lon, pose.lat);
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landscape/AngleSnow.cs', 'test/landscape/AngleGranite.cs']
    .map(path => quote(fileURLToPath(new URL(path, root))));
  const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') + ')\n' +
    '[SkyAngleSmoke]::RunGranite(' + [quote(angle), quote(directory), e.toFixed(5), n.toFixed(5)].join(', ') + ')';
  console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim());
} finally {
  for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
  rmdirSync(directory);
}
