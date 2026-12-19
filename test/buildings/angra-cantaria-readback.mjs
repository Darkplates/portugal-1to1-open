import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditThree } from '../../client/render/program-audit.mjs';
import { buildBuildings } from '../../client/buildings/build.js';
import { survey, townWindow } from './town-centre-audit.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const window = townWindow(survey.find(shot => shot.name === 'angra-praca-velha-eye2'));
const tile = window.tiles.find(tile => tile.x === 132 && tile.y === 1);
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll')) || !tile) {
  console.log('SKIP: the Angra v10 owner tile and local Windows ANGLE libraries are required');
  process.exit(0);
}
const house = tile.buildings.find(b => b.id === 864657083);
const mesh = buildBuildings({ ...tile, buildings: [house] }, { infillPlan: [] }).find(mesh => mesh.key === 'bld.facade');
const attrs = mesh.attrs;
const cameraX = window.e - tile.originX, cameraZ = tile.originY - window.n;
const wall = attrs.aWallW.array.findIndex((length, i) => i % 4 === 0 && length > 10 &&
  (cameraX - mesh.positions[i * 3]) * mesh.normals[i * 3] +
  (cameraZ - mesh.positions[i * 3 + 2]) * mesh.normals[i * 3 + 2] > 0);
assert.ok(wall >= 0);
const wallWidth = attrs.aWallW.array[wall];
const ground = attrs.aGroundFloorH.array[wall];
const [left, right] = Array.from(attrs.aSeedGrade.array.subarray(wall * 3 + 1, wall * 3 + 3),
  value => (value - 32768) / 100);
const width = 960, height = 220;
const minY = Math.min(left, right) - .01, maxY = ground;
const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const vertex = `in vec4 clip;
in vec2 uv;
out vec3 vViewPosition;
void main() {
  #include <begin_vertex>
  gl_Position = clip;
  vViewPosition = vec3(0, 0, 5);
  #include <project_vertex>
}`;
const fragment = `in vec3 vViewPosition;
out vec4 colour;
void main() {
  vec4 diffuseColor = vec4(1.0);
  vec3 totalEmissiveRadiance = vec3(0.0);
  float roughnessFactor = 0.9;
  float metalnessFactor = 0.0;
  #include <color_fragment>
  #include <roughnessmap_fragment>
  #include <metalnessmap_fragment>
  #include <emissivemap_fragment>
  colour = vec4(diffuseColor.rgb, 1.0);
}`;
const strip = glsl => glsl.replace(/^\s*#include <[^>]+>\s*$/gm, '');

class Color extends auditThree.Color {
  constructor(rgb) {
    super(rgb);
    [this.r, this.g, this.b] = [16, 8, 0].map(shift => {
      const channel = ((rgb >> shift) & 255) / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
  }
}

const materialsURL = new URL('../../client/buildings/materials.js', import.meta.url);
const stub = 'data:text/javascript,export%20%7B%7D';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'three' ? { url: stub, shortCircuit: true } : next(specifier, context);
  },
  load(url, context, next) {
    if (url !== materialsURL.href + '?baseline') return next(url, context);
    const source = execFileSync('git', ['show', '56a5f8a:client/buildings/materials.js'], { encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
let baseline, candidate;
try {
  baseline = (await import(materialsURL.href + '?baseline')).createBuildingMaterials;
  candidate = (await import(materialsURL)).createBuildingMaterials;
} finally {
  hooks.deregister();
}

function measure(createMaterials) {
  const dir = mkdtempSync(join(tmpdir(), 'w261-cantaria-'));
  const write = (name, data) => writeFileSync(join(dir, name), data);
  try {
    const materials = createMaterials({ THREE: { ...auditThree, Color } });
    const layouts = ['flat', 'facade', 'glass'].map(name => {
      const shader = { vertexShader: vertex, fragmentShader: fragment, uniforms: {} };
      if (name !== 'flat') materials[name === 'facade' ? 'bld.facade' : 'bld.glass'].onBeforeCompile(shader);
      write(name + '.vert', prefix + '#define varying out\n#define attribute in\n' +
        strip(shader.vertexShader.replaceAll('flat varying', 'flat out')));
      write(name + '.frag', prefix + '#define varying in\n' + strip(shader.fragmentShader));
      if (name === 'facade') {
        const { image, width } = shader.uniforms.uBldProfiles.value;
        write('width.txt', String(width));
        write('profile.bin', Buffer.from(image.buffer));
      }
      return Array.from(shader.vertexShader.matchAll(/attribute (float|vec[234]) (\w+);/g),
        ([, type, name]) => [type === 'float' ? 1 : Number(type.at(-1)), name]);
    });
    write('layouts.txt', layouts.map(layout => ['4clip', '2uv', ...layout.map(([size, name]) => size + name)].join(' ')).join('\n'));
    const layout = layouts[1];
    const points = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    const vertices = new Float32Array(points.flatMap(([x, y]) => [x, y, .5, 1, (x + 1) * wallWidth / 2,
      minY + (y + 1) * (maxY - minY) / 2,
      ...layout.flatMap(([size, name]) => [...attrs[name].array.subarray(wall * size, (wall + 1) * size)])]));
    const header = Buffer.alloc(12);
    header.writeInt32LE(1); header.writeInt32LE(1, 4); header.writeInt32LE(points.length, 8);
    write('angra.triangles', Buffer.concat([header, Buffer.from(vertices.buffer)]));
    const quote = value => "'" + value.replaceAll("'", "''") + "'";
    const source = fileURLToPath(new URL('FacadeCapture.cs', import.meta.url));
    const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -ReferencedAssemblies 'System.Drawing' -Path " + quote(source) +
      '\n[FacadeCapture]::RunPixels(' + [quote(angle), quote(dir), quote(dir), width, height].join(', ') + ')';
    const device = execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim();
    const pixels = readFileSync(join(dir, 'angra.rgba'));
    let samples = 0, plaster = 0;
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      const v = minY + (j + .5) * (maxY - minY) / height;
      if (v < left + (right - left) * (i + .5) / width) continue;
      const offset = (j * width + i) * 4;
      if (!pixels[offset + 3]) continue;
      samples++;
      const [r, g, b] = pixels.subarray(offset, offset + 3);
      // The audited wall is ochre plaster. Its fascia, glazing, frame and
      // basalt all have lower warm chroma than the measured wall colour.
      if (r >= 100 && r - b >= 28 && g - b >= 13) plaster++;
    }
    return { device, samples, plaster, share: plaster / samples };
  } finally {
    for (const name of readdirSync(dir)) unlinkSync(join(dir, name));
    rmdirSync(dir);
  }
}
const before = measure(baseline), after = measure(candidate);
console.log(JSON.stringify({ building: house.id, wallWidth, ground, before, after }));
assert.ok(after.samples > 10000);
assert.ok(after.share >= .70, `Angra ground floor has ${after.share.toFixed(3)} plaster`);
