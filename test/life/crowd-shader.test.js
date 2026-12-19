import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { VenueCrowdModels } from '../../client/characters/venue-crowd.js';
import { LifeModels } from '../../client/life/models.js';
import { patchMaterial } from '../../client/sky/chunks.js';
import { THREE as baseThree } from './three.mjs';

const lods = ['walkerNear', 'walkerMid', 'walkerFar'];
export const crowdTestThree = {
  ...baseThree,
  MeshStandardMaterial: class extends baseThree.MeshStandardMaterial {
    constructor(options) {
      super();
      Object.assign(this, options, { isMeshStandardMaterial: true });
    }
  },
  MeshDepthMaterial: baseThree.MeshStandardMaterial,
  MeshDistanceMaterial: baseThree.MeshStandardMaterial,
  ShaderChunk: { color_vertex: 'vColor = color;\n' + baseThree.ShaderChunk.color_vertex },
};
const THREE = crowdTestThree;

const es = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
// Three.js r170's active vertex prefix declarations for these untextured,
// coloured InstancedMeshes. Count the unconditional uv even without a UV map.
const vertexPrefix = es + `
#define attribute in
#define varying out
#define USE_INSTANCING
#define USE_INSTANCING_COLOR
#define USE_COLOR
uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix;
attribute mat4 instanceMatrix;
attribute vec3 instanceColor;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
attribute vec3 color;
`;

// Keep the StandardMaterial hook order and feed every input into the linked
// program. The UV probe prevents optimisation from hiding a budget overrun.
function materialDefines(material) {
  return Object.entries(material.defines ?? {}).map(([name, value]) => '#define ' + name + ' ' + value).join('\n') + '\n';
}

export const fixtureLighting = `
  uniform vec3 fixtureSun;
  uniform sampler2D fixtureShadow;
  uniform mat4 fixtureLightMatrix;
  uniform bool fixtureShadows;
  float fixtureVisibility(vec3 world) {
    if (!fixtureShadows) return 1.0;
    vec3 uvw = (fixtureLightMatrix * vec4(world, 1.0)).xyz * 0.5 + 0.5;
    if (any(lessThan(uvw, vec3(0.0))) || any(greaterThan(uvw, vec3(1.0)))) return 1.0;
    float visibility = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      float blocker = texture(fixtureShadow, uvw.xy + vec2(x, y) / 1024.0).r;
      visibility += float(uvw.z - 0.0015 <= blocker);
    }
    return visibility / 9.0;
  }
  vec3 fixtureDisplay(vec3 light) {
    return pow(max(light, vec3(0.0)), vec3(1.0 / 2.2));
  }
`;

export function patchedProgram({ material, instanceMatrix, instanceColor }, capture = false) {
  assert.ok(material.isMeshStandardMaterial && material.vertexColors && instanceMatrix && instanceColor);
  const shader = {
    uniforms: {},
    vertexShader: `
      #include <common>
      varying vec3 vColor, vProbeNormal, vFixtureWorld;
      varying vec2 vProbeUv;
      void main() {
        #include <color_vertex>
        #include <beginnormal_vertex>
        #include <begin_vertex>
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
        #include <worldpos_vertex>
        vProbeNormal = ${capture ? 'mat3(instanceMatrix) * objectNormal' : 'objectNormal'};
        vFixtureWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        vProbeUv = uv;
      }
    `,
    fragmentShader: `
      #include <common>
      uniform mat4 viewMatrix;
      uniform vec3 cameraPosition;
      varying vec3 vColor, vProbeNormal, vFixtureWorld;
      varying vec2 vProbeUv;
      out vec4 testColor;
      ${capture ? fixtureLighting : ''}
      void main() {
        vec4 diffuseColor = vec4(1.0);
        #include <color_fragment>
        float roughnessFactor = 0.78;
        #include <roughnessmap_fragment>
        vec3 totalEmissiveRadiance = vec3(0.0);
        #include <emissivemap_fragment>
        vec3 normal = normalize(vProbeNormal);
        float metalnessFactor = 0.0;
        #include <normal_fragment_maps>
        struct TestLight { vec3 directDiffuse; vec3 directSpecular; } reflectedLight;
        ${capture ? `
          float sun = max(0.0, dot(normal, fixtureSun)) * fixtureVisibility(vFixtureWorld);
          reflectedLight.directDiffuse = diffuseColor.rgb * (0.32 + 0.72 * sun);
          reflectedLight.directSpecular = vec3(0.0);
        ` : `
          reflectedLight.directDiffuse = diffuseColor.rgb * abs(normal);
          reflectedLight.directSpecular = vec3(roughnessFactor);
        `}
        #include <lights_fragment_end>
        vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.directSpecular + totalEmissiveRadiance;
        #include <opaque_fragment>
        #include <fog_fragment>
      }
    `,
  };
  material.onBeforeCompile(shader);
  const chunks = {
    common: 'vec3 inverseTransformDirection(vec3 dir, mat4 matrix) { return normalize((vec4(dir, 0.0) * matrix).xyz); }',
    color_vertex: THREE.ShaderChunk.color_vertex,
    beginnormal_vertex: 'vec3 objectNormal = vec3(normal);',
    begin_vertex: 'vec3 transformed = vec3(position);',
    color_fragment: 'diffuseColor.rgb *= vColor;',
    opaque_fragment: capture ? 'testColor = vec4(fixtureDisplay(outgoingLight), 1.0);'
      : 'testColor = vec4(outgoingLight + vec3(vProbeUv, 0.0) * 0.01, diffuseColor.a);',
    worldpos_vertex: '', roughnessmap_fragment: '', emissivemap_fragment: '', normal_fragment_maps: '',
    lights_fragment_end: '', fog_fragment: '',
  };
  const expand = source => source.replace(/#include <(\w+)>/g, (_, name) => {
    assert.ok(Object.hasOwn(chunks, name), `Missing shader chunk ${name}`);
    return chunks[name];
  });
  return {
    vert: vertexPrefix + materialDefines(material) + expand(shader.vertexShader),
    frag: es + '#define varying in\n#define texture2D texture\n' + expand(shader.fragmentShader),
  };
}

export function patchedShadowProgram(material) {
  const shader = {
    uniforms: {},
    vertexShader: `
      #include <common>
      void main() {
        #include <begin_vertex>
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
      }
    `,
  };
  material.onBeforeCompile(shader);
  return {
    vert: vertexPrefix + materialDefines(material) + shader.vertexShader.replace('#include <common>', '')
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position);'),
    frag: es + 'out vec4 testColor; void main() { testColor = vec4(vec3(gl_FragCoord.z), 1.0); }',
  };
}

function attributeLocations(vertexShader) {
  const source = vertexShader.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  return [...source.matchAll(/\b(?:attribute|in)\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+(\w+)\s*(?:\[\s*(\d+)\s*\])?\s*;/g)]
    .map(([, type, name, size]) => [name, Number(/^mat([234])/.exec(type)?.[1] ?? 1) * Number(size ?? 1)]);
}

function crowdPrograms() {
  const ctx = { THREE, scene: new THREE.Group(), player: { e: 0, n: 0, h: .9 },
    origin: { local: (e, n, h) => [e, h, -n] } };
  ctx.services = { sky: { patchMaterial: material => patchMaterial(material, ctx) } };
  const life = new LifeModels(ctx), shopping = new VenueCrowdModels(ctx);
  try {
    const programs = new Map();
    shopping.begin();
    for (const [i, lod] of lods.entries()) {
      shopping.putEncounter({ pose: { e: [12, 45, 99][i], n: 0, h: 0, yaw: 0, activityTime: 0 }, seed: i, mode: 3 });
      for (const [path, models] of [['life', life], ['shopping-venue', shopping]]) {
        const { mesh } = models.batch(lod);
        programs.set(`${path}-${lod}`, { mesh, ...patchedProgram(mesh) });
      }
    }
    return programs;
  } finally {
    life.dispose();
    shopping.dispose();
  }
}

const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const hasAngle = process.platform === 'win32' && ['libEGL.dll', 'libGLESv2.dll'].every(name => existsSync(join(angle, name)));

if (process.env.NODE_TEST_CONTEXT) test('Life and Shopping walker shaders fit the WebGL2 vertex attribute budget at each LOD', t => {
  for (const [name, { mesh, vert }] of crowdPrograms()) {
    const inputs = attributeLocations(vert);
    const count = inputs.reduce((total, [, slots]) => total + slots, 0);
    assert.ok(count <= 15, `${name}: ${count} locations (${inputs.map(([input, slots]) => `${input}=${slots}`).join(', ')})`);
    for (const attr of Object.keys(mesh.geometry.attributes)) {
      assert.ok(inputs.some(([input]) => input === attr), `${name}: ${attr} is missing from the shader`);
    }
    t.diagnostic(`${name}: ${count} vertex attribute locations`);
  }
});

if (process.env.NODE_TEST_CONTEXT) test('ANGLE links each Life and Shopping walker LOD and their shadow variants',
  { skip: !hasAngle && 'Windows ANGLE DLLs are unavailable' }, t => {
  const harness = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs', 'client/render/AngleOcclusion.cs']
    .map(path => fileURLToPath(new URL(`../../${path}`, import.meta.url)));
  const directory = mkdtempSync(join(tmpdir(), 'portugal-crowd-glsl-'));
  const files = [];
  const quote = value => `'${value.replaceAll("'", "''")}'`;
  try {
    const programs = crowdPrograms();
    const sources = [...programs].map(([name, { vert, frag }]) => [name, { vert, frag }]);
    for (const population of ['life', 'shopping-venue']) {
      const { mesh } = programs.get(population + '-walkerNear');
      sources.push([population + '-depth', patchedShadowProgram(mesh.customDepthMaterial)]);
      sources.push([population + '-distance', patchedShadowProgram(mesh.customDistanceMaterial)]);
    }
    for (const [name, stages] of sources) {
      for (const [stage, source] of Object.entries(stages)) {
        const file = join(directory, `${name}.${stage}.glsl`);
        files.push(file);
        writeFileSync(file, source);
      }
    }
    const command = `$ErrorActionPreference = 'Stop'
      Add-Type -Path @(${harness.map(quote).join(', ')})
      [SkyAngleSmoke]::Run(${quote(angle)}, ${quote(directory)}, $false, 0, 0, $false, 0, $false, $false, $false)`;
    const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stdout + result.stderr);
    t.diagnostic(result.stdout.trim());
  } finally {
    for (const file of files) if (existsSync(file)) unlinkSync(file);
    rmdirSync(directory);
  }
});
