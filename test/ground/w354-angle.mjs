// Run from the repository root on Windows with the local ANGLE DLLs.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, unlinkSync, rmdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildRoads } from '../../client/ground/roads.js';
import { FILTER_GLSL } from '../../client/ground/paving.js';

const root = mkdtempSync(resolve('test/ground/paint-'));
const save = (name, data) => writeFileSync(join(root, name), data);
const angles = process.env.ANGLE_DIR ?? 'C:/Program Files/Mozilla Firefox';
const cameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w354.json'));
const names = [];

function shaders() {
  const path = 'client/ground/materials.js';
  for (const side of ['before', 'after']) {
    const source = side === 'before' ? execFileSync('git', ['show', 'd885414:' + path], { encoding: 'utf8' }) :
      readFileSync(path, 'utf8');
    const noise = source.match(/const NOISE = `([^\x60]+)`;/)[1];
    const paint = source.match(/const MARKINGS = `([^\x60]+)`;/)[1].replace('${ZONE.AZORES_W}', '2');
    save(side + '.vert.glsl', `#version 300 es
      layout(location=0) in vec3 position;
      layout(location=1) in vec4 data;
      out vec4 road;
      void main() {
        gl_Position = vec4(position.xy, position.z - 0.1, position.z);
        road = data;
        ${side === 'before' ? 'if (data.z >= 64.0) road.z = 1.0 + mod(floor((data.z - 64.0) / 240.0), 4.0); else if (data.z >= 16.0) road.z = mod(data.z, 16.0);' : ''}
      }`);
    save(side + '.frag.glsl', `#version 300 es
      precision highp float;
      in vec4 road;
      out vec4 result;
      ${noise}${FILTER_GLSL}${paint}
      void main() {
        vec3 base = vec3(0.098,0.091,0.098) * (0.90 + 0.19 * groundFilteredNoise(road.xy * 10.0));
        result = vec4(roadMarkings(base, road), 1.0);
      }`);
  }
}

// Camera coordinates, 60 degree vertical field of view, no building occlusion.
function render(name, vertices) {
  names.push(name);
  save(name + '.mesh', new Float32Array(vertices));
}
function view(out, yaw, pitch, x, y, h, ...data) {
  const f = -Math.sin(yaw) * x + Math.cos(yaw) * y;
  out.push((Math.cos(yaw) * x + Math.sin(yaw) * y) * Math.sqrt(3) * 9 / 16,
    (h * Math.cos(pitch) - f * Math.sin(pitch)) * Math.sqrt(3),
    f * Math.cos(pitch) + h * Math.sin(pitch), ...data);
}
function scene({ name, lon, lat, h, yaw, pitch }) {
  const zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  const [tx, ty] = tileOf(0, e, n);
  const out = [], crossings = new Set(), stops = new Set();
  for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
    const file = ['data/tiles-v10', zone, 0, x, y + '.bin.gz'].join('/');
    if (!existsSync(file)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    for (const mesh of buildRoads(tile, { detail: 2, quality: 'high' })) {
      if (mesh.key !== 'gnd.asphalt') continue;
      const { positions: p, attrs } = mesh;
      const a = (attrs.aGroundPacked ?? attrs.aGround).array;
      const scale = attrs.aGroundPacked ? [16, 128, 8, 128] : [1, 1, 1, 1];
      for (const i of mesh.indices) {
        const mode = a[4*i+2] / scale[2];
        if (mode >= 64) (mode >= 1984 ? stops : crossings).add([x,y,mode].join('/'));
        view(out, yaw, pitch, tile.originX + p[3*i] - e, tile.originY - p[3*i+2] - n, p[3*i+1] - h,
          a[4*i] / scale[0], a[4*i+1] / scale[1], mode, a[4*i+3] / scale[3]);
      }
    }
  }
  console.log(name, out.length / 21, 'triangles, distinct crossing/stop codes', crossings.size, stops.size);
  render(name, out);
}

function compare(name) {
  const read = i => new Float32Array(readFileSync(join(root, name + i + '.bin')).buffer);
  const a = read(0), b = read(1);
  let changed = 0, covered = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (!a[i+3]) continue;
    covered++;
    if (Math.max(Math.abs(a[i]-b[i]), Math.abs(a[i+1]-b[i+1]), Math.abs(a[i+2]-b[i+2])) >= 2/255) changed++;
  }
  console.log(name, { changed, covered, fraction: changed / (640 * 360) });
}

try {
  shaders();
  for (const distance of [10, 50, 200]) {
    for (const [label, mode] of [['zebra',314], ['bus',2234], ['motorway',18]]) {
      const out = [];
      const half = mode === 18 ? 4.5 : 3.5;
      for (const [x, y] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
        view(out, 0, -Math.PI / 4, x * half, distance / Math.SQRT2 + y * 18, -distance / Math.SQRT2,
          20 + y * 18, -x * half, mode, half);
      }
      render('probe-' + label + distance, out);
    }
  }
  cameras.forEach(scene);
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landscape/AngleTerrainDetail.cs', 'test/ground/AnglePaint.cs'];
  const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.map(s => quote(resolve(s))).join(',') +
    ')\n[SkyAngleSmoke]::RunPaint(' + quote(angles) + ',' + quote(root) + ')';
  console.log(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8' }));
  names.forEach(compare);
} finally {
  for (const file of readdirSync(root)) unlinkSync(join(root, file));
  rmdirSync(root);
}
