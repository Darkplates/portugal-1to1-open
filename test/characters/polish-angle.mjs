// Offline ANGLE comparison using the existing High crowd timer and shadow targets.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seededAppearance } from '../../client/characters/appearance.js';
import { buildHumanoid } from '../../client/characters/geometry.js';
import { bakeImpostor } from '../../client/characters/impostor.js';

const dir = fileURLToPath(new URL('.', import.meta.url));
const reference = process.argv[2] ?? 'fc5bb30';
if (!/^[0-9a-f]{7,40}$/.test(reference)) throw Error('Expected a commit hash');
const url = new URL('../../client/characters/geometry.js?baseline', import.meta.url).href;
const hook = registerHooks({
  load(name, context, next) {
    if (name !== url) return next(name, context);
    const source = execFileSync('git', ['show', reference + ':client/characters/geometry.js'], { cwd: dir, encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
const baseline = (await import(url)).buildHumanoid;
hook.deregister();

// CrowdCapture packs 13 floats per vertex. Reuse its last four slots for the
// two active bone indices and weights. Apply bone-dependent bends around a common pivot.
const vertex = `#version 300 es
in vec3 position, color;
in vec4 lifePartData;
in mat4 instanceMatrix;
uniform float lifeCrowdTime;
out vec3 pigment;
vec3 bend(float id) {
  float angle = sin(id + lifeCrowdTime) * 0.045;
  float c = cos(angle), s = sin(angle);
  vec2 pivot = vec2(0.9, 0.);
  return vec3(position.x, mat2(c,s,-s,c)*(position.yz-pivot)+pivot);
}
void main() {
  vec3 p = bend(lifePartData.x)*lifePartData.z + bend(lifePartData.y)*lifePartData.w;
  gl_Position = instanceMatrix * vec4(p,1.);
  pigment = color;
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 pigment;
out vec4 result;
void main() { result = vec4(pigment, 1.); }`;

const actors = Array.from({ length: 20 }, (_, i) => seededAppearance(100 + i, i % 11));
const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
function scene(build) {
  const chunks = [];
  const append = array => chunks.push(Buffer.from(array.buffer));
  append(new Int32Array([1920, 1080, 1]));
  append(new Float32Array([...identity, ...identity, 0, 1, 0]));
  append(new Int32Array([0, 0, 1920, 1080, 0, actors.length]));
  append(new Float32Array(identity));
  let triangles = 0, vertices = 0;
  actors.forEach((a, i) => {
    const mesh = build(a);
    const { positions, colors, skinWeight, skinIndex, indices } = mesh;
    const data = new Float32Array(positions.length / 3 * 13);
    triangles += indices.length / 3;
    vertices += data.length / 13;
    for (let j = 0; j < data.length / 13; j++) {
      data.set(positions.subarray(j * 3, j * 3 + 3), j * 13);
      data.set(colors.subarray(j * 3, j * 3 + 3), j * 13 + 6);
      data.set(skinIndex.subarray(j * 4, j * 4 + 2), j * 13 + 9);
      data.set(skinWeight.subarray(j * 4, j * 4 + 2), j * 13 + 11);
    }
    const instance = new Float32Array(38);
    instance.set([-0.13,0,0,0, 0,0.23,0,0, 0,0,0.25,0, (i % 5 - 2) * 0.4, Math.floor(i / 5) * 0.5 - 0.99,0,1]);
    append(new Int32Array([data.length, indices.length, 1, 1]));
    append(data);
    append(indices);
    append(instance);
  });
  console.log(build === baseline ? reference : 'current', { vertices, triangles });
  return Buffer.concat(chunks);
}

const temp = mkdtempSync(join(dir, '.angle-'));
const files = [];
function emit(name, data) {
  const file = join(temp, name);
  writeFileSync(file, data);
  files.push(file);
}
try {
  for (const program of ['crowd', 'depth', 'floor']) {
    emit(program + '.vert', vertex);
    emit(program + '.frag', fragment);
  }
  emit('gpu-profile-before.bin', scene(baseline));
  emit('gpu-profile-after.bin', scene(buildHumanoid));
  const image = (builder, a) => Buffer.from(bakeImpostor(builder(a, 'mid'), a.height / 100).pixels);
  console.log('Changed impostor atlases:', actors.filter(a => !image(baseline, a).equals(image(buildHumanoid, a))).length);
  const command = `$ErrorActionPreference = 'Stop'
    Add-Type -Path './CrowdCapture.cs'
    [CrowdCapture]::Run((Join-Path $env:ProgramFiles 'Mozilla Firefox'), $env:CHARACTER_TEMP,
      @('gpu-profile-before','gpu-profile-after','gpu-profile-after','gpu-profile-before'))`;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', command],
    { cwd: dir, env: { ...process.env, CHARACTER_TEMP: temp }, stdio: 'inherit' });
} finally {
  for (const file of files) unlinkSync(file);
  rmdirSync(temp);
}
