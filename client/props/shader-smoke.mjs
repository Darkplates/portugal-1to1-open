import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { floweringMaterial } from '../events/plugin.js';
import { patchMaterial } from '../sky/chunks.js';
import { createCrownMaterial, patchCrownGeometry } from './crown-material.js';
import { FIELD_MODELS } from './field-layout.js';
import { hydrangeaBloom, registerIslandFieldModels } from './field-models.js';
import { Mesh } from './mesh.js';
import { crownSeasonPatch } from './seasonal-crown.js';
import { createVehicleMaterial } from './vehicle-material.js';

const angle = resolve(process.argv[2] ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox'));
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: pass an installed Windows ANGLE DLL directory');
  process.exit(0);
}

class MeshStandardMaterial {
  isMeshStandardMaterial = true;
  clone() { return new MeshStandardMaterial(); }
  customProgramCacheKey() { return this.onBeforeCompile.toString(); }
}

const THREE = { MeshStandardMaterial, Material: MeshStandardMaterial };
const dormant = patchMaterial(createCrownMaterial(THREE), { THREE });
const inBloom = floweringMaterial(dormant, true);
const patchSeason = crownSeasonPatch({});
const seasonal = patchMaterial(createCrownMaterial(THREE, patchSeason), { THREE });
const seasonalBloom = floweringMaterial(seasonal, true);
const seasonalDepth = { onBeforeCompile(shader) {
  patchSeason(shader, false);
  patchCrownGeometry(shader, false, { value: [0, 0, 0] });
} };
let fieldStrip, compileField;
const fieldMesh = new Mesh(), fieldFarMesh = new Mesh();
registerIslandFieldModels(THREE, { date: new Date('2026-07-12T12:00:00Z') }, (name, build, material) => {
  if (name !== FIELD_MODELS.STRIP) return;
  build(fieldMesh, false);
  build(fieldFarMesh, true);
  compileField = material.onBeforeCompile;
  fieldStrip = patchMaterial(material, { THREE });
});
const makeShader = () => ({
  uniforms: {},
  vertexShader: `
    #include <common>
    in vec3 position;
    in vec3 color;
    in vec3 instanceColor;
    uniform vec3 cameraPosition;
    out vec4 vColor;
    out vec3 vViewPosition;
    void main() {
      #include <beginnormal_vertex>
      #include <color_vertex>
      #include <begin_vertex>
      #include <project_vertex>
      #include <worldpos_vertex>
      vViewPosition = vec3(0.0, 0.0, 1.0) - transformed;
      gl_Position = vec4(transformed, 1.0);
    }
  `,
  fragmentShader: `
    #include <common>
    #define saturate(v) clamp(v, 0.0, 1.0)
    in vec4 vColor;
    in vec3 vViewPosition;
    out vec4 fragmentColor;
    uniform vec3 cameraPosition;
    uniform mat4 viewMatrix;
    uniform bool isOrthographic;
    vec3 inverseTransformDirection(vec3 dir, mat4 matrix) {
      return normalize((vec4(dir, 0.0) * matrix).xyz);
    }
    struct ReflectedLight { vec3 directDiffuse; vec3 directSpecular; };
    void main() {
      vec4 diffuseColor = vColor;
      vec3 normal = vec3(0.0, 1.0, 0.0);
      float roughnessFactor = 0.9;
      float metalnessFactor = 0.0;
      vec3 totalEmissiveRadiance = vec3(0.0);
      #include <color_fragment>
      #include <roughnessmap_fragment>
      #include <normal_fragment_maps>
      #include <emissivemap_fragment>
      ReflectedLight reflectedLight = ReflectedLight(diffuseColor.rgb, vec3(0.0));
      #include <lights_fragment_end>
      vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.directSpecular + totalEmissiveRadiance;
      #include <opaque_fragment>
      #include <fog_fragment>
      fragmentColor = vec4(outgoingLight, 1.0);
    }
  `,
});

const here = fileURLToPath(new URL('.', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'portugal-crown-shaders-'));
const harness = ['../sky/tools/AngleSmoke.cs', '../sky/tools/AngleDaylight.cs', '../render/AngleOcclusion.cs', 'AngleField.cs']
  .map(file => resolve(here, file));
const files = [];
const quote = value => "'" + value.replaceAll("'", "''") + "'";
const save = (name, content) => {
  const file = join(folder, name);
  files.push(file);
  writeFileSync(file, content);
};
try {
  for (const [name, material, instanced, tinted] of [
    ['standalone', createCrownMaterial(THREE), false], ['dormant', dormant, true], ['bloom', inBloom, true],
    ['seasonal', seasonal, true], ['seasonal-bloom', seasonalBloom, true],
    ['seasonal-depth', seasonalDepth, true],
    ['field-strip', fieldStrip, true],
    ['vehicle-props', createVehicleMaterial(THREE), true, true],
    ['vehicle-fleet', patchMaterial(createVehicleMaterial(THREE, {}, true), { THREE }), true, true],
  ]) {
    const shader = makeShader();
    material.onBeforeCompile(shader);
    const prefix = '#version 300 es\nprecision highp float;\n';
    const vertex = '#define attribute in\n#define varying out\n#define USE_COLOR\n' +
      (instanced ? '#define USE_INSTANCING\n' : '') + (tinted ? '#define USE_INSTANCING_COLOR\n' : '') +
      'in mat4 instanceMatrix; uniform mat4 modelMatrix, modelViewMatrix;\n';
    const fragment = '#define varying in\n#define texture2D texture\n';
    const source = shader.vertexShader
      .replace('#include <color_vertex>', tinted ? 'vColor = vec4(color * instanceColor, 1.0);' : 'vColor = vec4(color, 1.0);')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = position;')
      .replace('#include <begin_vertex>', 'vec3 transformed = position;')
      .replace('#include <project_vertex>', 'vec4 mvPosition = vec4(transformed, 1.0);');
    for (const [stage, glsl] of [['vert', vertex + source], ['frag', fragment + shader.fragmentShader]]) {
      save(name + '.' + stage + '.glsl', prefix + glsl.replace(/#include <\w+>/g, ''));
    }
  }
  const profile = {
    uniforms: {},
    vertexShader: `
      in vec3 position;
      uniform mat4 instanceMatrix;
      uniform float uPitch;
      uniform float uDistance;
      uniform float uTargetX;
      uniform float uZoom;
      uniform vec3 cameraPosition;
      uniform mat4 modelMatrix;
      void main() {
        #include <begin_vertex>
        vec3 p = (instanceMatrix * vec4(transformed, 0.0)).xyz;
        p.y -= 0.8;
        float depth = uDistance + p.z * cos(uPitch) - p.y * sin(uPitch);
        vec2 screen = vec2(uTargetX - p.x, p.y * cos(uPitch) + p.z * sin(uPitch));
        gl_Position = vec4(screen * (uZoom * 360.0 / tan(radians(33.5))) / vec2(128.0, 96.0), 0.0, depth);
      }
    `,
    fragmentShader: `
      out vec4 fragmentColor;
      uniform mat4 viewMatrix;
      uniform int uFieldProfile;
      void main() {
        vec4 diffuseColor = vec4(1.0);
        #include <color_fragment>
        if (uFieldProfile < 2 && vFieldCrown.x < 0.0) discard;
        fragmentColor = diffuseColor;
      }
    `,
  };
  compileField(profile);
  const prefix = '#version 300 es\nprecision highp float;\n';
  save('field-palette.vert.glsl', prefix + '#define varying out\n#define USE_INSTANCING\n' +
    profile.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position;'));
  save('field-palette.frag.glsl', prefix + '#define varying in\n' +
    'uniform int uFieldProfile;\n' + profile.fragmentShader
      .replace('      uniform int uFieldProfile;', '')
      .replace('#include <color_fragment>', '')
      .replace('if (nearDetail <= 0.0)', 'if (nearDetail <= 0.0 || uFieldProfile == 3)')
      .replace('fieldShrub(hit, start', 'if (uFieldProfile >= 2 && first + float(neighbor) != 0.0) continue;\n            fieldShrub(hit, start')
      .replace('if (hit.depth >= fieldMiss) {', `if (uFieldProfile == 1 && hit.depth < fieldMiss) {
            float code = floor(clamp(hit.depth, 0.0, 4.0) * 16383.0);
            fragmentColor = vec4(floor(code / 256.0), mod(code, 256.0), hit.head * 255.0, 255.0) / 255.0;
            return;
          }
          if (hit.depth >= fieldMiss) {`));
  save('hedge.bin', Buffer.from(Float32Array.from(fieldMesh.positions).buffer));
  save('hedge-far.bin', Buffer.from(Float32Array.from(fieldFarMesh.positions).buffer));
  const dates = ['06-01', '06-21', '07-12', '09-15', '12-04'];
  save('hedge-season.txt', dates.map(day => `${day} ${hydrangeaBloom(new Date(`2026-${day}T12:00:00Z`))}`).join('\n'));
  const command = '$ErrorActionPreference = "Stop"\nAdd-Type -Path @(' + harness.map(quote).join(', ') +
    ')\n[SkyAngleSmoke]::RunField(' + quote(angle) + ', ' + quote(folder) + ')';
  const run = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
} finally {
  for (const file of files) if (existsSync(file)) unlinkSync(file);
  rmdirSync(folder);
}
