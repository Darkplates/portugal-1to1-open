import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_THREE } from './headless-three.js';
import { linearRGB } from '../../client/props/catalog.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const regional = process.argv.includes('--regional');
const baseline = regional ? '0f82e2e' : 'c87b005';
const sourceURL = new URL('../../client/landmarks/', import.meta.url);
const baselineFiles = new Set(['materials.js', 'geometry.js']);
if (regional) {
  for (const region of ['centro', 'ilhas', 'lisboa', 'norte', 'sul']) baselineFiles.add(`${region}/materials.js`);
}
const query = '?floodlight-baseline';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true };
    const resolved = next(specifier, context);
    if (context.parentURL?.endsWith(query) && resolved.url.startsWith(sourceURL.href)) resolved.url += query;
    return resolved;
  },
  load(url, context, next) {
    if (url.startsWith(sourceURL.href) && url.endsWith(query)) {
      const file = url.slice(sourceURL.href.length, -query.length);
      if (baselineFiles.has(file)) return {
        format: 'module', shortCircuit: true,
        source: execFileSync('git', ['show', `${baseline}:client/landmarks/${file}`], { encoding: 'utf8' }),
      };
    }
    return next(url, context);
  },
});

const { auditThree, describeProgram } = await import('../../client/render/program-audit.mjs');
const { CascadedShadows } = await import('../../client/render/shadows.js');
const { patchMaterial } = await import('../../client/sky/chunks.js');
const { finishLandmarkMasonry } = await import('../../client/heritage/masonry.js');
const THREE = {
  ...auditThree, ...HEADLESS_THREE, BufferAttribute: HEADLESS_THREE.Float32BufferAttribute,
  MeshStandardMaterial: class extends HEADLESS_THREE.MeshStandardMaterial {
    isMeshStandardMaterial = true;
    type = 'MeshStandardMaterial';
    customProgramCacheKey() { return this.onBeforeCompile.toString(); }
    addEventListener() {}
    removeEventListener() {}
  },
  CanvasTexture: class { dispose() {} },
};
globalThis.OffscreenCanvas = class {
  getContext() {
    return {
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {}, fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }),
      scale() {}, save() {}, restore() {}, translate() {}, rotate() {}, strokeRect() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, ellipse() {}, quadraticCurveTo() {},
      arc() {}, stroke() {}, fill() {},
    };
  }
};

const controls = regional ? [
  ['centro/index.js', 'santuario-da-nazare'],
  ['centro/index.js', 'se-de-aveiro'],
  ['sul/index.js', 'igreja-matriz-de-cacela-velha'],
  ['ilhas/index.js', 'se-de-angra'],
  ['lisboa/index.js', 'campo-pequeno'],
  ['norte/index.js', 'sao-bento'],
] : [
  ['sul/index.js', 'igreja-matriz-de-cacela-velha'],
  ['sul/index.js', 'forte-de-cacela-velha'],
  ['centro/index.js', 'castelo-e-muralhas-de-obidos'],
  ['lisboa/index.js', 'castelo-de-sao-jorge'],
  ['models.js', 'templo-romano-de-evora'],
];

async function census(suffix) {
  const ctx = { THREE, uniforms: { uNight: { value: 0 } }, settings: { quality: 'high' }, services: {} };
  ctx.services.sky = { patchMaterial: material => patchMaterial(material, ctx) };
  const shadows = new CascadedShadows(ctx);
  const signatures = new Set();
  const drawBuffers = createHash('sha256');
  const sites = [];
  for (const [file, id] of controls) {
    const { createLandmark, disposeLandmark } = await import(new URL(file + suffix, sourceURL));
    const model = createLandmark(id, ctx), masonry = new WeakSet(), programs = new Set();
    finishLandmarkMasonry(model, THREE, masonry);
    model.updateMatrixWorld(true);
    let draws = 0, triangles = 0, lowerVertices = 0;
    model.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      ctx.services.sky.patchMaterial(mesh.material);
      shadows.addMaterial(mesh.material);
      const { signature } = describeProgram(mesh.material, { USE_INSTANCING: Boolean(mesh.isInstancedMesh) });
      programs.add(signature);
      signatures.add(signature);
      draws++;
      const vertices = mesh.geometry.attributes.position.count;
      triangles += (mesh.geometry.index?.count ?? vertices) / 3 * (mesh.count ?? 1);
      drawBuffers.update(new Float32Array(mesh.matrixWorld.elements));
      for (const name of ['position', 'normal', 'uv', 'color']) {
        const attribute = mesh.geometry.attributes[name];
        if (attribute) drawBuffers.update(attribute.array);
      }
      if (mesh.geometry.index?.array) drawBuffers.update(mesh.geometry.index.array);
      if (mesh.instanceMatrix) drawBuffers.update(mesh.instanceMatrix.array);
      for (const value of mesh.geometry.attributes.aLandmarkFooting?.array ?? []) if (value < 0) lowerVertices++;
    });
    disposeLandmark(model);
    sites.push({ id, draws, triangles, programs: programs.size, lowerVertices });
  }
  return { programs: signatures.size, drawBuffers: drawBuffers.digest('hex'), sites };
}

async function pairedBuilds() {
  const duration = (samples, fraction) => samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * fraction) - 1];
  const rows = [];
  for (const [index, [file, id]] of (regional ? controls : controls.slice(0, 3)).entries()) {
    const repetitions = regional || index !== 2 ? 24 : 6;
    const apis = await Promise.all([query, ''].map(suffix => import(new URL(file + suffix, sourceURL))));
    const ctx = { THREE, settings: { quality: 'high' } };
    const wall = [[], []], cpu = [[], []];
    for (let trial = -3; trial < 24; trial++) {
      for (const version of trial % 2 === 0 ? [0, 1] : [1, 0]) {
        const { createLandmark, disposeLandmark } = apis[version];
        const start = performance.now(), thread = process.threadCpuUsage();
        for (let build = 0; build < repetitions; build++) disposeLandmark(createLandmark(id, ctx));
        const used = process.threadCpuUsage(thread), elapsed = performance.now() - start;
        if (trial >= 0) {
          wall[version].push(elapsed / repetitions);
          cpu[version].push((used.user + used.system) / (1000 * repetitions));
        }
      }
    }
    function percentiles(samples) {
      return Object.fromEntries([0.5, 0.95].map(fraction => {
        const [before, after] = samples.map(values => duration(values, fraction));
        return [`p${fraction * 100}`, { before, after, ratio: after / before }];
      }));
    }
    rows.push({ id, repetitions, wallMs: percentiles(wall), cpuMs: percentiles(cpu) });
  }
  return rows;
}

function shaders(material) {
  const legacyWhitewash = linearRGB(0xf0ebdc).map((value, i) => (value * 0.7 + linearRGB(0xffc991)[i] * 0.3) * 0.26);
  const sourceEmission = regional ? legacyWhitewash : [0, 0, 0];
  const shader = {
    uniforms: {},
    vertexShader: `in vec3 position;
    void main() {
      vec2 p = position.xy;
      vec3 transformed = vec3((p.x + 1.0) * 12.0 - 0.75, (p.y + 1.0) * 5.0 - 0.3125, 0.0);
      #include <project_vertex>
    }`,
    fragmentShader: `void main() {
      vec3 normal = mix(vec3(0.0, 0.0, 1.0), vec3(0.0, 1.0, 0.0), uFixtureHorizontal);
      vec4 diffuseColor = vec4(vec3(0.62, 0.58, 0.49) * (int(gl_FragCoord.x) % 2 == 0 ? 1.0 : 0.55), 1.0);
      vec3 totalEmissiveRadiance = vec3(${sourceEmission.map(x => x.toFixed(7)).join(', ')});
      #include <emissivemap_fragment>
      colour = vec4(diffuseColor.rgb * 0.13 + totalEmissiveRadiance, 1.0);
    }`,
  };
  material.onBeforeCompile(shader);
  const setup = Object.entries({
    uLandmarkFlood: shader.uniforms.uLandmarkFlood?.value ?? material.emissiveIntensity,
    uLandmarkMaxIncidence: shader.uniforms.uLandmarkMaxIncidence?.value ?? 1,
  }).map(([name, value]) => `#define ${name} ${value.toFixed(6)}`).join('\n');
  const version = '#version 300 es\nprecision highp float; precision highp int;\n';
  return {
    vert: version + '#define varying out\n#define attribute in\nuniform mat4 modelMatrix;\n' +
      shader.vertexShader.replace('#include <project_vertex>', 'gl_Position = vec4(p, 0.0, 1.0);'),
    frag: version + '#define varying in\nuniform mat4 viewMatrix; uniform float uFixtureHorizontal; out vec4 colour;\n' +
      setup + '\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '')
        .replace(', uLandmarkFlood, uLandmarkMaxIncidence;', ';')
        .replace(', uLandmarkFlood;', ';'),
  };
}

function runNative(angle, materials) {
  if (!angle) return;
  if (!existsSync(join(angle, 'libEGL.dll'))) throw new Error('Pass the directory of a Windows ANGLE installation.');
  const directory = mkdtempSync(join(tmpdir(), 'portugal-floodlight-'));
  const paths = [];
  const escape = path => `'${path.replaceAll("'", "''")}'`;
  try {
    for (const [name, material] of materials) {
      for (const [stage, source] of Object.entries(shaders(material))) {
        const path = join(directory, `${name}-wall.${stage}.glsl`);
        writeFileSync(path, source, 'utf8');
        paths.push(path);
      }
    }
    const harness = ['../../client/sky/tools/AngleSmoke.cs', '../../client/sky/tools/AngleDaylight.cs',
      '../../client/render/AngleOcclusion.cs', './angle-floodlight.cs']
      .map(file => escape(fileURLToPath(new URL(file, import.meta.url))));
    const command = `$ErrorActionPreference = 'Stop'
      Add-Type -Path @(${harness.join(', ')})
      [SkyAngleSmoke]::CheckLandmarkFloodlight(${escape(angle)}, ${escape(directory)})`;
    const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
    if (result.error) throw result.error;
    assert.equal(result.status, 0);
  } finally {
    for (const path of paths) unlinkSync(path);
    rmdirSync(directory);
  }
}

try {
  const before = await census(query), after = await census('');
  const layout = ({ drawBuffers, sites }) => ({
    drawBuffers, sites: sites.map(({ lowerVertices, programs, ...site }) => site),
  });
  assert.deepEqual(layout(before), layout(after), 'Landmark draw and triangle counts');
  assert.ok(after.programs <= before.programs, 'Landmark programs must not increase');
  if (!regional) assert.equal(after.programs, before.programs);
  console.log(JSON.stringify({ baseline, before, after, pairedBuilds: await pairedBuilds() }, null, 2));
  delete globalThis.OffscreenCanvas;
  const materials = [];
  for (const [name, suffix] of [['baseline', query], ['candidate', '']]) {
    if (regional) {
      const { centroMaterials } = await import(new URL('centro/materials.js' + suffix, sourceURL));
      materials.push([name, centroMaterials('santuario-da-nazare', { THREE }, 2, 'white').stone]);
    } else {
      const { makeMaterials } = await import(new URL('materials.js' + suffix, sourceURL));
      materials.push([name, makeMaterials(THREE, ['lioz']).lioz]);
    }
  }
  runNative(process.argv.slice(2).find(arg => !arg.startsWith('--')), materials);
} finally {
  hooks.deregister();
}
