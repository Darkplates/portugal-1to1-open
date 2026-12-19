import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { auditThree } from '../../client/render/program-audit.mjs';
import { ARCH } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const root = new URL('../../', import.meta.url);
const baseline = 'eef27dc';
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const readTile = (zone, level, x, y) => {
  const file = new URL(`data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`, root);
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : null;
};
const plazaTiles = [readTile(1, 0, -21, -44), readTile(1, 1, -6, -11)];
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll')) || plazaTiles.includes(null)) {
  console.log('SKIP: Plaza Madeira readback needs local Windows ANGLE DLLs and the v10 tiles');
  process.exit(0);
}
const tour = JSON.parse(readFileSync(new URL('tools/qa/cameras/tour-national.json', root)));
const street = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave30-street.json', root)));
const pose = tour.find(p => p.name === 'funchal');
const [e, n] = project(1, pose.lon, pose.lat);
const kinds = ['bld.roof.flat', 'bld.facade', 'bld.glass', 'bld.facade.far'];
const names = ['flat', 'facade', 'glass', 'block'];
const paths = ['build.js', 'materials.js'].map(file => new URL(`client/buildings/${file}`, root).href);
const hook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'three' ? { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true } : next(specifier, context);
  },
  load(url, context, next) {
    if (!paths.some(path => url === path + '?w255-baseline')) return next(url, context);
    const file = new URL(url).pathname.split('/').at(-1);
    const source = execFileSync('git', ['show', `${baseline}:client/buildings/${file}`], { cwd: root, encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
const builds = [];
try {
  for (const suffix of ['?w255-baseline', '']) {
    const { buildBuildings } = await import(paths[0] + suffix);
    const { createBuildingMaterials } = await import(paths[1] + suffix);
    builds.push({ buildBuildings, createBuildingMaterials });
  }
} finally {
  hook.deregister();
}

const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const vertex = `in vec4 clip;
in vec2 uv;
in vec3 linearColor;
out vec3 vPaint;
out vec3 vViewPosition;
void main() {
  vec3 transformed = vec3(0);
  #include <begin_vertex>
  gl_Position = clip;
  #include <project_vertex>
  vPaint = linearColor;
  vViewPosition = vec3(0, 0, clip.w);
}`;
const frag = `in vec3 vPaint;
in vec3 vViewPosition;
out vec4 colour;
void main() {
  vec4 diffuseColor = vec4(vPaint, 1);
  float roughnessFactor = 0.89;
  float metalnessFactor = 0.23;
  vec3 totalEmissiveRadiance = vec3(0);
  #include <color_fragment>
  #include <roughnessmap_fragment>
  #include <metalnessmap_fragment>
  #include <emissivemap_fragment>
  #include <normal_fragment_maps>
  vec3 linear = clamp(diffuseColor.rgb * 0.46 + totalEmissiveRadiance, 0.0, 1.0);
  colour = vec4(1.055 * pow(linear, vec3(1.0 / 2.4)) - 0.055, wall);
}`;
const strip = glsl => glsl.replace(/^\s*#include <[^>]+>\s*$/gm, '');

function prepare(directory, createMaterials) {
  class Color extends auditThree.Color {
    constructor(hex) {
      super(hex);
      [this.r, this.g, this.b] = [16, 8, 0].map(shift => {
        const c = ((hex >> shift) & 255) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
    }
  }
  const materials = createMaterials({ THREE: { ...auditThree, Color } });
  const layouts = kinds.map((key, index) => {
    const shader = { vertexShader: vertex, fragmentShader: frag, uniforms: {} };
    materials[key].onBeforeCompile(shader);
    writeFileSync(join(directory, names[index] + '.vert'),
      prefix + '#define varying out\n#define attribute in\n' + strip(shader.vertexShader.replaceAll('flat varying', 'flat out')));
    writeFileSync(join(directory, names[index] + '.frag'), prefix + '#define varying in\n' +
      `const float wall = ${index > 1 ? '0.5' : '1.0'};\n` + strip(shader.fragmentShader));
    if (key === 'bld.facade') {
      const { image: data, width } = shader.uniforms.uBldProfiles.value;
      writeFileSync(join(directory, 'width.txt'), String(width));
      writeFileSync(join(directory, 'profile.bin'), Buffer.from(data.buffer));
    }
    return ['4clip', '2uv', '3linearColor', ...Array.from(shader.vertexShader.matchAll(/attribute (float|vec[234]) (\w+);/g),
      ([, type, name]) => (type === 'float' ? '1' : type.at(-1)) + name)];
  });
  writeFileSync(join(directory, 'layouts.txt'), layouts.map(row => row.join(' ')).join('\n'));
  return layouts;
}

function rasterInput(tile, meshes, layouts) {
  const count = Buffer.alloc(4);
  count.writeIntLE(meshes.length, 0, 4);
  const h = Math.tan(67 * Math.PI / 360);
  const sp = Math.sin(pose.pitch), cp = Math.cos(pose.pitch);
  const bytes = [count];
  for (const mesh of meshes) {
    const kind = kinds.indexOf(mesh.key);
    assert.ok(kind >= 0);
    const layout = layouts[kind];
    const stride = layout.reduce((sum, column) => sum + Number(column[0]), 0);
    const vertices = new Float32Array(stride * mesh.indices.length);
    let offset = 0;
    for (const i of mesh.indices) {
      const [x, y, z] = [mesh.positions[i * 3] + tile.originX - e, mesh.positions[i * 3 + 1] - pose.h,
        mesh.positions[i * 3 + 2] + n - tile.originY];
      const depth = -cp * z + sp * y;
      vertices.set([x / h * 720 / 1280, (cp * y + sp * z) / h, depth - 0.2, depth], offset);
      if (mesh.uvs) vertices.set(mesh.uvs.subarray(i * 2, i * 2 + 2), offset + 4);
      for (let c = 0; c < 3; c++) vertices[offset + 6 + c] = mesh.colors ? mesh.colors[i * 3 + c] / 255 : 1;
      offset += 9;
      for (const column of layout.slice(3)) {
        const { array, itemSize } = mesh.attrs[column.slice(1)];
        vertices.set(array.subarray(i * itemSize, (i + 1) * itemSize), offset);
        offset += itemSize;
      }
    }
    const header = Buffer.alloc(8);
    header.writeInt32LE(kind);
    header.writeInt32LE(mesh.indices.length, 4);
    bytes.push(header, Buffer.from(vertices.buffer));
  }
  return Buffer.concat(bytes);
}

const quote = value => "'" + value.replaceAll("'", "''") + "'";
const dirs = [];
const readback = [];
try {
  for (const { buildBuildings, createBuildingMaterials } of builds) {
    const dir = mkdtempSync(join(tmpdir(), 'w255-retail-'));
    dirs.push(dir);
    const layout = prepare(dir, createBuildingMaterials);
    const results = plazaTiles.map(tile => {
      const target = tile.buildings.find(b => b.id === -5715069);
      assert.ok(target, 'Missing the Plaza Madeira relation');
      const meshes = buildBuildings({ ...tile, buildings: [target] }, { detail: tile.level ? 0 : 1, infillPlan: [] });
      writeFileSync(join(dir, `plaza-l${tile.level}.triangles`), rasterInput(tile, meshes, layout));
      return { draws: meshes.length, triangles: meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0) };
    });
    readback.push(results);
  }
  assert.deepEqual(readback[0], readback[1]);
  const cs = fileURLToPath(new URL('FacadeCapture.cs', import.meta.url));
  const script = ["$ErrorActionPreference = 'Stop'", `Add-Type -Path ${quote(cs)} -ReferencedAssemblies System.Drawing`,
    ...dirs.map(dir => `[FacadeCapture]::RunPixels(${quote(angle)}, ${quote(dir)}, ${quote(dir)}, 1280, 720)`)];
  console.log(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script.join('\n')], { encoding: 'utf8' }));
  for (const [level, budget] of readback[0].entries()) {
    const images = dirs.map(dir => readFileSync(join(dir, `plaza-l${level}.rgba`)));
    const luma = (image, i) => 0.2126 * image[i] + 0.7152 * image[i + 1] + 0.0722 * image[i + 2];
    const contrast = images.map(image => {
      const values = [];
      for (let y = 410; y < 470; y++) for (let x = 275; x < 395; x++) {
        const i = 4 * (x + (719 - y) * 1280);
        if (image[i + 3] === 127 || image[i + 3] === 128) values.push(luma(image, i));
      }
      values.sort((a, b) => a - b);
      return { samples: values.length,
        p90p10: values[Math.floor(values.length * 0.9)] - values[Math.floor(values.length * 0.1)] };
    });
    assert.ok(contrast[1].samples >= 500 && contrast[1].p90p10 > 35);
    console.log(JSON.stringify({ camera: pose.name, level, ...budget, contrast }));
  }
} finally {
  for (const dir of dirs) {
    for (const file of readdirSync(dir)) unlinkSync(join(dir, file));
    rmdirSync(dir);
  }
}

for (const camera of ['baixa-noon', 'funchal', 'serpa-eye', 'alfama-golden', 'boavista']) {
  const shot = [...tour, ...street].find(p => p.name === camera);
  const zone = zoneForLonLat(shot.lon, shot.lat);
  const [tx, ty] = tileOf(0, ...project(zone, shot.lon, shot.lat));
  const results = [0, 1].map(() => ({ draws: 0, triangles: 0 }));
  const glassRetailIds = new Set();
  for (let x = tx - 2; x <= tx + 2; x++) for (let y = ty - 2; y <= ty + 2; y++) {
    const tile = readTile(zone, 0, x, y);
    if (!tile) continue;
    for (const [i, { buildBuildings }] of builds.entries()) {
      const meshes = buildBuildings(tile, { detail: 1, quality: 'high', onGeometry:
        i === 1 ? (record, key) => {
          if (key === 'bld.glass' && record.archetype === ARCH.RETAIL_BOX) glassRetailIds.add(record.id);
        } : undefined });
      results[i].draws += meshes.length;
      results[i].triangles += meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
    }
  }
  assert.deepEqual(results[0], results[1]);
  console.log(JSON.stringify({ camera, radiusInTiles: 2, ...results[0], glassRetailIds: [...glassRetailIds] }));
}
