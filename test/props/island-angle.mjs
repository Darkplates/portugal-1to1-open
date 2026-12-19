// Native geometry replay. Run from the repository root with Node 24.
import { readFileSync, writeFileSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { registerHooks } from 'node:module';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { buildProps } from '../../client/props/build.js';
import { Mesh } from '../../client/props/mesh.js';
import { registerIslandFieldModels } from '../../client/props/field-models.js';
import { createLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { ctx } from '../landmarks-ilhas/w289-fixture.mjs';
import { partsFor } from '../landmarks/elevations.mjs';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    const result = next(specifier, context);
    if (context.parentURL?.endsWith('?before') &&
        /\/(island-fields|sites-geometry)\.js$/.test(result.url)) result.url += '?before';
    return result;
  },
  load(url, context, next) {
    if (!url.endsWith('?before')) return next(url, context);
    const path = url.slice(url.lastIndexOf('/client/') + 1, -7);
    const source = execFileSync('git', ['show', '6a357f7:' + path], { encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
const beforeLandmark = (await import('../../client/landmarks/ilhas/index.js?before')).createLandmark;
const beforeProps = (await import('../../client/props/build.js?before')).buildProps;
hooks.deregister();

const models = new Map();
registerIslandFieldModels({ MeshStandardMaterial: class {} }, {}, (name, make) => {
  for (const far of [false, true]) {
    const mesh = new Mesh();
    make(mesh, far);
    models.set(name + (far ? '@far' : ''), mesh.positions);
  }
});
const folder = mkdtempSync('test/props/island-timing-');
const files = [];
function save(name, data) {
  files.push(join(folder, name));
  writeFileSync(files.at(-1), data);
}
function tileAt(zone, x, y) {
  return decodeTile(gunzipSync(readFileSync('data/tiles-v10/' + zone + '/0/' + x + '/' + y + '.bin.gz')));
}

function prepare({ name, lat, lon, yaw, pitch, eye }) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const tile = tileAt(zone, ...tileOf(0, e, n));
  const h = terrainSampler(tile)(e - tile.originX, n - tile.originY) + eye;
  const data = [Float32Array.of(Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch))];
  for (const before of [true, false]) {
    const batches = [];
    if (zone === 1) {
      const id = 'casas-de-santana';
      const entry = LANDMARKS.find(row => row.id === id);
      const [x, y] = project(zone, entry.lon, entry.lat);
      const root = (before ? beforeLandmark : createLandmark)(id, ctx);
      const transform = [1,0,0,0, 0,1,0,0, 0,0,1,0, x-e,entry.groundM-h,n-y,1];
      // The fixture expands instance transforms. Keep each original
      // InstancedMesh in one draw so the baseline pays no extra calls.
      for (const part of partsFor(root)) {
        if (!part.instance) batches.push([[], transform]);
        batches.at(-1)[0].push(...part.triangles.flat(2));
      }
    } else {
      for (const [tx, ty] of [[-2, 57], [-1, 57], [-1, 56], [-1, 58]]) {
        const field = tileAt(zone, tx, ty);
        const dx = field.originX - e, dy = field.originY - n;
        const distance = Math.hypot(Math.max(dx, -512 - dx, 0), Math.max(dy, -512 - dy, 0));
        const props = (before ? beforeProps : buildProps)(field, { detail: distance > 170 ? 0 : 2, quality: 'high' });
        for (const { model, matrices } of props.instances) {
          if (!models.has(model)) continue;
          for (let i = 0; i < matrices.length; i += 16) {
            matrices[i + 12] += dx;
            matrices[i + 13] -= h;
            matrices[i + 14] -= dy;
          }
          batches.push([models.get(model), matrices]);
        }
      }
    }
    let tris = 0;
    data.push(Int32Array.of(batches.length));
    for (const [positions, matrices] of batches) {
      tris += positions.length / 9 * matrices.length / 16;
      data.push(Int32Array.of(positions.length / 3, matrices.length / 16),
        Float32Array.from(positions), Float32Array.from(matrices));
    }
    console.log(name, before ? 'before' : 'after', batches.length, tris);
  }
  save(name + '.bin', Buffer.concat(data.map(item => Buffer.from(item.buffer))));
}

try {
  save('islands.vert.glsl', `#version 300 es
    precision highp float;
    layout(location=0) in vec3 position;
    layout(location=1) in mat4 instanceMatrix;
    uniform vec4 aim;
    out vec3 world;
    void main() {
      world = (instanceMatrix * vec4(position,1.0)).xyz;
      float forward = -dot(world.xz, aim.xy);
      float depth = forward * aim.w + world.y * aim.z;
      gl_Position = vec4(vec2(dot(world.xz, aim.yx * vec2(1,-1)), world.y * aim.w - forward * aim.z)
        / tan(radians(33.5)) * vec2(0.5625, 1.0), depth - 0.2, depth);
    }`);
  save('islands.frag.glsl', `#version 300 es
    precision highp float;
    in vec3 world;
    out vec4 result;
    void main() {
      vec3 normal = normalize(cross(dFdx(world), dFdy(world)));
      result = vec4(vec3(0.12,0.28,0.07) * (0.6 + 0.4 * normal.y),1.0);
    }`);
  for (const file of ['santana-gorreana-w75', 'tour-w74-islands']) {
    for (const pose of JSON.parse(readFileSync('tools/qa/cameras/' + file + '.json'))) {
      if (['k-santana-eye', 'k-santana-air', 'k-gorreana-rows', 'i-gorreana-tea'].includes(pose.name)) prepare(pose);
    }
  }
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/props/IslandTiming.cs'];
  const quote = path => "'" + resolve(path).replaceAll("'", "''") + "'";
  const dll = process.argv[2] ?? 'C:/Program Files/Mozilla Firefox';
  const command = '$ErrorActionPreference="Stop"\nAdd-Type -Path @(' + sources.map(quote).join(',') +
    ')\n[SkyAngleSmoke]::TimeIslands(' + quote(dll) + ',' + quote(folder) + ')';
  execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit', windowsHide: true });
} finally {
  for (const file of files) unlinkSync(file);
  rmdirSync(folder);
}
