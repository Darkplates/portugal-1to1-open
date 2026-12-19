// Headless field pass for the two v10 High camera tiles. Run from the repository root.
import { readFileSync, writeFileSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { registerHooks } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { createPicoWall, createPicoPlants, createLajidoMaterial } from '../../client/landmarks/ilhas/pico-materials.js';
import { terrainSampler, buildTerrain } from '../../client/ground/terrain.js';
import { buildProps } from '../../client/props/build.js';
import { Mesh } from '../../client/props/mesh.js';
import { FIELD_MODELS } from '../../client/props/field-layout.js';
import { registerIslandFieldModels } from '../../client/props/field-models.js';
import { build } from '../../client/landmarks/ilhas/build.js';

const folder = mkdtempSync('test/props/field-timing-');
const files = [];
function save(name, data) {
  files.push(join(folder, name));
  writeFileSync(files.at(-1), data);
}
// Load only the original field modules and their callers from the local
// W323 parent. All other imports are shared with the current tree.
const baseline = '6cfcb2ca7852a9f1c4154cd93ee4a9880c88c89b';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const result = next(specifier, context);
    if (context.parentURL?.endsWith('?before') &&
        /\/(island-fields|field-canopies)\.js$/.test(result.url)) result.url += '?before';
    return result;
  },
  load(url, context, next) {
    if (!url.endsWith('?before')) return next(url, context);
    const path = url.slice(url.lastIndexOf('/client/') + 1, -7);
    const source = execFileSync('git', ['show', baseline + ':' + path], { encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});

function prepare(label, register, props, islands) {
  const mesh = new Mesh();
  const shader = {
    uniforms: {},
    vertexShader: `
      in vec3 position;
      uniform mat4 instanceMatrix, modelMatrix;
      uniform vec3 cameraPosition;
      uniform vec4 aim;
      void main() {
        #include <begin_vertex>
        vec3 p = (instanceMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;
        float forward = -dot(p.xz, aim.xy);
        float depth = forward * aim.w + p.y * aim.z;
        gl_Position = vec4(vec2(dot(p.xz, aim.yx * vec2(1,-1)), p.y * aim.w - forward * aim.z)
          / tan(radians(33.5)) * vec2(0.5625, 1.0), depth - 0.2, depth);
      }`,
    fragmentShader: `
      out vec4 result;
      const mat4 viewMatrix = mat4(1.0);
      void main() {
        vec4 diffuseColor = vec4(1.0);
        #include <color_fragment>
        result = vec4(diffuseColor.rgb * (0.8 + fieldNormal.y * 0.2), 1.0);
      }`,
  };
  const source = shader.vertexShader;
  const header = '#version 300 es\nprecision highp float;\n';
  if (label === 'after') {
    const three = { MeshStandardMaterial: class {} };
    for (const [kind, mat] of Object.entries({
      wall: createPicoWall(three), vine: createPicoPlants(three), ground: createLajidoMaterial(three, true),
    })) {
      const patch = {
        uniforms: {},
        vertexShader: source.replace('in vec3 position;', 'layout(location=0) in vec3 position; layout(location=1) in vec2 uv;')
          .replace('(instanceMatrix * vec4(transformed, 1.0)).xyz', 'transformed'),
        fragmentShader: 'out vec4 result; void main() { vec4 diffuseColor = vec4(1.0);\n#include <color_fragment>\nresult = diffuseColor; }',
      };
      mat.onBeforeCompile(patch);
      save(kind + '.vert.glsl', header + '#define varying out\n#define attribute in\n' +
        patch.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position;'));
      save(kind + '.frag.glsl', header + '#define varying in\n#define texture2D texture\n' +
        patch.fragmentShader.replace('#include <color_fragment>', ''));
    }
  }
  register({ MeshStandardMaterial: class {} }, {}, (name, make, material) => {
    if (name !== FIELD_MODELS.STRIP) return;
    make(mesh, false);
    material.onBeforeCompile(shader);
  });
  save(label + '.vert.glsl', header + '#define varying out\n#define USE_INSTANCING\n' +
    shader.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position;'));
  save(label + '.frag.glsl', header + '#define varying in\n' + shader.fragmentShader.replace('#include <color_fragment>', ''));
  if (label === 'after') save('mesh.bin', Float32Array.from(mesh.positions));
  for (const { name, lat, lon, yaw, pitch, eye } of JSON.parse(readFileSync('tools/qa/cameras/tour-w61.json'))) {
    if (!['is-furnas-village', 'is-pico-vineyards'].includes(name)) continue;
    const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
    const key = [zone, 0, ...tileOf(0, e, n)].join('/');
    const tile = decodeTile(gunzipSync(readFileSync('data/tiles-v10/' + key + '.bin.gz')));
    const x = e - tile.originX, y = n - tile.originY;
    const opts = { quality: 'high' };
    const { matrices } = props(tile, opts).instances.find(row => row.model === FIELD_MODELS.STRIP);
    const { meshes = [], data } = islands(tile, opts);
    if (data?.pico) {
      const { mask, side } = data.pico;
      const rgba = new Uint8Array(side * side * 4);
      for (let k = 0; k < mask.length; k++) rgba[4 * (k >> 1) + (k & 1)] = mask[k];
      save(label + 'mask.bin', rgba);
      meshes.push(buildTerrain(tile, { ...opts, detail: 2 }).meshes.find(m => m.key === 'gnd.terrain'));
      for (const [index, m] of meshes.entries()) {
        const vertices = new Float32Array(m.indices.length * 5);
        let cursor = 0;
        for (const vertex of m.indices) {
          for (let k = 0; k < 3; k++) vertices[cursor++] = m.positions[3 * vertex + k];
          for (let k = 0; k < 2; k++) vertices[cursor++] = m.uvs?.[2 * vertex + k] ?? 0;
        }
        save(label + ['wall', 'vine', 'ground'][index] + '.bin', vertices);
      }
    }
    console.log(label, name, 'strip triangles', matrices.length, 'Pico triangles', meshes.map(m => m.indices.length / 3));
    save(label + name + '.bin', Float32Array.of(x, terrainSampler(tile)(x, y) + eye, -y,
      Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch), ...matrices));
  }
}

try {
  prepare('before', (await import('../../client/props/field-models.js?before')).registerIslandFieldModels,
    (await import('../../client/props/build.js?before')).buildProps,
    (await import('../../client/landmarks/ilhas/build.js?before')).build);
  hooks.deregister();
  prepare('after', registerIslandFieldModels, buildProps, build);
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/props/FieldTiming.cs'];
  const quote = path => "'" + resolve(path).replaceAll("'", "''") + "'";
  const dll = process.argv[2] ?? 'C:/Program Files/Mozilla Firefox';
  const command = '$ErrorActionPreference="Stop"\nAdd-Type -Path @(' + sources.map(quote).join(',') +
    ')\n[SkyAngleSmoke]::TimeFields(' + quote(dll) + ',' + quote(folder) + ')';
  const run = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit', windowsHide: true });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
} finally {
  for (const file of files) unlinkSync(file);
  rmdirSync(folder);
}
