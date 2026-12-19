// Paired High heritage-only replay. Reuse the W344 native 1080p EGL harness.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { project, tileOf } from '../../shared/geo.js';
import { build } from '../../client/heritage/build.js';
import { patchWallMasonry } from '../../client/heritage/masonry.js';
import cameras from '../../tools/qa/cameras/polish-w349.json' with { type: 'json' };

const camera = cameras.find(c => c.name === 'w349-monsaraz-walls');
const [ce, cn] = project(0, camera.lon, camera.lat);
const [tx, ty] = tileOf(0, ...project(0, camera.target.lon, camera.target.lat));
const hook = registerHooks({
  resolve(specifier, ctx, next) {
    const result = next(specifier, ctx);
    if (ctx.parentURL?.endsWith('?baseline') && result.url.includes('/client/heritage/'))
      return { ...result, url: result.url + '?baseline' };
    return result;
  },
  load(url, ctx, next) {
    if (!url.endsWith('?baseline')) return next(url, ctx);
    const file = 'client/heritage/' + new URL(url).pathname.split('/').pop();
    const source = execFileSync('git', ['show', 'b148f2b:' + file], { encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
let baseline;
try { baseline = (await import('../../client/heritage/build.js?baseline')).build; }
finally { hook.deregister(); }

const tiles = [];
for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++)
  tiles.push(decodeTile(gunzipSync(readFileSync(`data/tiles-v10/0/0/${x}/${y}.bin.gz`))));

function stream(builder) {
  const values = [];
  for (const tile of tiles) {
    for (const mesh of builder(tile, { quality: 'high' }).meshes ?? []) {
      const { positions: p, indices, normals: n } = mesh;
      values.push(indices.length);
      for (const i of indices) {
        const k = 3 * i;
        // The fixed xyzuv layout leaves one scalar for the dominant normal axis.
        const axis = Math.abs(n[k + 1]) > 0.7 ? 1 : Math.abs(n[k]) > Math.abs(n[k + 2]) ? 0 : 2;
        values.push(tile.originX + p[k] - ce, p[k + 1] - camera.h, tile.originY - p[k + 2] - cn,
          mesh.attrs?.aHeritageStone?.array[k] ?? 0, axis);
      }
    }
  }
  return new Float32Array(values);
}

const shader = {
  vertexShader: '',
  fragmentShader: `#version 300 es
precision highp float;
#define varying in
#include <common>
out vec4 color;
void main(){
  vec4 diffuseColor = vec4(0.8,0.7,0.6,1.);
  #include <color_fragment>
  color = diffuseColor;
}`,
};
const material = {};
patchWallMasonry(material);
material.onBeforeCompile(shader);
const vertex = `#version 300 es
in vec3 position;
in vec2 uv;
out vec3 vHeritageStonePosition;
out vec3 vHeritageStoneNormal;
out float vHeritageStoneType;
void main(){
  vHeritageStonePosition=position;
  vHeritageStoneNormal=uv.y<0.5?vec3(1,0,0):uv.y<1.5?vec3(0,1,0):vec3(0,0,1);
  vHeritageStoneType=uv.x;
  float yaw=${camera.yaw}, pitch=${camera.pitch};
  float f=position.z*cos(yaw)-position.x*sin(yaw);
  float d=f*cos(pitch)+position.y*sin(pitch);
  float scale=1./tan(radians(33.5));
  gl_Position=vec4((position.x*cos(yaw)+position.z*sin(yaw))*scale*9./16.,
    (position.y*cos(pitch)-f*sin(pitch))*scale,d-2.,d);
}`;

const dir = mkdtempSync(join(tmpdir(), 'w349-'));
const files = [];
function save(name, bytes) {
  const file = join(dir, name);
  writeFileSync(file, bytes, { flag: 'wx' });
  files.push(file);
}
try {
  const before = stream(baseline);
  const control = process.argv.includes('--control');
  if (control) console.log('A/A control: both buffers contain the baseline geometry.');
  save('before.bin', before);
  save('after.bin', control ? before : stream(build));
  save('mill.vert.glsl', vertex);
  save('mill.frag.glsl', shader.fragmentShader.replaceAll(/#include <\w+>/g, ''));
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landmarks-centro/AngleMill.cs'].map(s => quote(resolve(s)));
  const angleDir = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles, 'Mozilla Firefox');
  const command = "$ErrorActionPreference='Stop'\nAdd-Type -Path @(" + sources.join(',') +
    ")\n[SkyAngleSmoke]::RunMill(" + quote(angleDir) + "," + quote(dir) + ")";
  execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
} finally {
  for (const file of files) unlinkSync(file);
  rmdirSync(dir);
}
