import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { registerHooks } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { propDetail } from '../../client/engine/prop-lod.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build as buildLandscape, MODEL } from '../../client/landscape/build.js';
import { modelData } from '../../client/landscape/models.js';
import { forestPropFilter, planScatter } from '../../client/landscape/plugin.js';
import { buildProps } from '../../client/props/build.js';
import { markCrownFoliage, WOODLAND_CARDS } from '../../client/props/crown-foliage.js';
import { buildCrownLeafAtlas, CROWN_ATLAS_SIDE, WOODLAND_ATLAS_SIDE } from '../../client/props/crown-leaf-atlas.js';
import { createCrownMaterial, patchCrownGeometry } from '../../client/props/crown-material.js';
import { Mesh } from '../../client/props/mesh.js';
import { crownSeasonPatch } from '../../client/props/seasonal-crown.js';
import { TREE_LEAF_OUT } from '../../client/props/tree-season.js';
import { createWoodlandCrownMaterial } from '../../client/props/models.js';
import { MONTADO_MODELS } from '../../client/props/montado.js';
import { TREES, MONTADO_TREES, montadoCanopy } from '../../client/props/trees.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { encodePng } from '../../tools/qa/png.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const args = process.argv.slice(2);
const woodland = args.includes('--woodland');
const png = args.find(arg => arg.startsWith('--png='))?.slice(6);
const [baseline = woodland ? 'fa4c178' : '37dea2f', tiles = 'data/tiles-v10',
  angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox')] =
  args.filter(arg => !arg.startsWith('--'));
assert.ok(process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll')),
  'Pass the directory of an installed Windows ANGLE DLL pair. No browser is started.');
const root = new URL('../../', import.meta.url);
const paths = file => fileURLToPath(new URL(file, root));
async function baselineProps() {
  const suffix = '?crown-compare';
  const files = ['crown-material.js', 'crown-foliage.js', 'crown-leaf-atlas.js', 'trees.js'];
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.endsWith(suffix) && specifier.startsWith('./') && files.includes(specifier.slice(2))) {
        return { url: new URL(specifier, context.parentURL).href + suffix, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.endsWith(suffix)) return next(url, context);
      const path = url.slice(root.href.length, -suffix.length);
      const source = execFileSync('git', ['show', `${baseline}:${path}`], { encoding: 'utf8' });
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    const material = await import(new URL('client/props/crown-material.js' + suffix, root));
    if (!woodland) return { ...material, TREES };
    const trees = await import(new URL('client/props/trees.js' + suffix, root));
    const foliage = await import(new URL('client/props/crown-foliage.js' + suffix, root));
    return { ...material, ...trees, ...foliage };
  } finally { hooks.deregister(); }
}

class BufferGeometry {
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  setIndex(indices) { this.index = Uint16Array.from(indices); }
  computeBoundingBox() {}
  computeBoundingSphere() {}
}
const THREE = {
  BufferGeometry,
  Float32BufferAttribute: class {
    constructor(array, itemSize) { this.array = Float32Array.from(array); this.itemSize = itemSize; }
  },
  MeshStandardMaterial: class {},
};
// Interleaved ABI of CrownBatch in client/props/CrownAngle.cs.
const attributes = {
  position: 3, normal: 3, color: 3, aCrownLight: 1, aTreeSurface: 1, aTreeSeasonPart: 4, aTreeWinterPart: 4,
  aCrownPositionDelta: 4, aCrownNormalDelta: 4,
};
const header = '#version 300 es\nprecision highp float;\n';
const vertex = `
  in vec3 position, normal, color;
  uniform mat4 projectionMatrix;
  out vec3 vNormal, vViewPosition, vColor;
  void main() {
    #include <beginnormal_vertex>
    #include <begin_vertex>
    #include <project_vertex>
    mat3 basis = mat3(instanceMatrix);
    vec3 scale2 = vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]));
    vNormal = normalize(basis * (objectNormal / scale2));
    vViewPosition = -mvPosition.xyz;
    vColor = color;
  }`;
const fragment = `
  in vec3 vNormal, vViewPosition, vColor;
  uniform vec3 uSun;
  uniform mat4 viewMatrix;
  uniform bool isOrthographic;
  out vec4 outputColor;
  void main() {
    vec3 normal = mat3(viewMatrix) * normalize(vNormal);
    vec4 diffuseColor = vec4(vColor, 1.0);
    #include <normal_fragment_maps>
    vec3 worldNormal = transpose(mat3(viewMatrix)) * normal;
    float sky = mix(0.42, 0.72, 0.5 + 0.5 * worldNormal.y);
    float sun = 1.7 * max(0.0, dot(worldNormal, uSun));
    float region = vPropCrownLight <= 0.0 ? 0.125 :
      worldNormal.y < -0.55 ? 0.5 : worldNormal.y > 0.55 ? 1.0 : 0.75;
    outputColor = vec4(pow(diffuseColor.rgb * (sky + sun), vec3(1.0 / 2.2)), region);
  }`;
const folder = mkdtempSync(join(tmpdir(), 'portugal-crown-foliage-'));
const save = (name, value) => writeFileSync(join(folder, name), value);
const floats = (name, values) => save(name, Buffer.from(Float32Array.from(values).buffer));

function writeProgram(name, patch, shadow) {
  const shader = { uniforms: {}, vertexShader: vertex, fragmentShader: fragment };
  if (shadow) shader.fragmentShader = 'out vec4 result; void main() {\n#include <alphatest_fragment>\nresult = vec4(1.0); }';
  patch(shader);
  save(name + '.vert.glsl', header + '#define attribute in\n#define varying out\n#define USE_INSTANCING\n' +
    'in mat4 instanceMatrix; uniform mat4 viewMatrix, modelMatrix;\n#define modelViewMatrix viewMatrix\n' +
    shader.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = position;')
      .replace('#include <project_vertex>', `vec4 mvPosition = viewMatrix * instanceMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;`));
  save(name + '.frag.glsl', header + '#define varying in\n' +
    shader.fragmentShader.replace('#include <normal_fragment_maps>', '').replace('#include <alphatest_fragment>', ''));
}

function writeGeometry(id, model, far, source) {
  const mesh = new Mesh();
  const montado = MONTADO_MODELS.indexOf(model);
  if (montado >= 0 && far) source.montadoCanopy(mesh, true);
  else if (montado >= 0) source.MONTADO_TREES[montado](mesh);
  else source.TREES[model](mesh, far);
  const baselineCorners = mesh.paint.length;
  const marked = source.markCrownFoliage?.(model, far, mesh);
  const geometry = mesh.toGeometry(THREE, 'aCrownLight', TREE_LEAF_OUT[model]);
  const data = [];
  for (let i = 0; i < geometry.attributes.position.array.length / 3; i++) {
    for (const [name, size] of Object.entries(attributes)) {
      for (let k = 0; k < size; k++) data.push(geometry.attributes[name]?.array[i * size + k] ?? 0);
    }
  }
  floats(id + '.vertices', data);
  if (geometry.index) save(id + '.indices', Buffer.from(geometry.index.buffer));
  const cardData = geometry.attributes.aCrownLeaf?.array;
  if (cardData) floats(id + '.leaf', cardData);
  if (marked || woodland && !far && WOODLAND_CARDS[model]) {
    const bytes = Object.values(geometry.attributes).reduce((sum, attribute) => sum + attribute.array.byteLength,
      geometry.index?.byteLength ?? 0);
    console.log(id, { cards: (mesh.paint.length - baselineCorners) / 6, modelBytes: bytes,
      cardLayerBytes: cardData?.byteLength ?? 0 });
  }
}

function writeComparison(path) {
  const sourceWidth = 2560, sourceHeight = 1440;
  const width = 1280, height = 500;
  const rgba = new Uint8Array(4 * width * height);
  for (const [view, version] of ['before', 'after'].entries()) {
    const raw = readFileSync(join(folder, 's-braga-se-' + version + '.rgba'));
    for (let y = 0; y < height; y++) for (let x = 0; x < width / 2; x++) {
      const target = 4 * (y * width + x + view * width / 2);
      const sky = [179 + 0.021 * y, 202 + 0.021 * y, 235 + 0.015 * y];
      for (let channel = 0; channel < 3; channel++) {
        let value = 0;
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
          const sample = 4 * ((sourceHeight - 1 - 2 * y - j) * sourceWidth + 2 * x + i);
          value += raw[sample + 3] ? raw[sample + channel] : sky[channel];
        }
        rgba[target + channel] = Math.round(value / 4);
      }
      rgba[target + 3] = 255;
    }
  }
  writeFileSync(path, encodePng({ width, height, rgba }));
}

const readTile = (zone, level, x, y) => {
  const file = join(tiles, String(zone), String(level), String(x), y + '.bin.gz');
  return existsSync(file) && decodeTile(gunzipSync(readFileSync(file)));
};

function writeCamera(shot) {
  const zone = zoneForLonLat(shot.lon, shot.lat);
  const [e, n] = project(zone, shot.lon, shot.lat);
  const surfaces = new Map();
  function heightAt(east, north) {
    const [x, y] = tileOf(0, east, north);
    const key = x + '/' + y;
    if (!surfaces.has(key)) {
      const tile = readTile(zone, 0, x, y);
      surfaces.set(key, tile ? { tile, sample: terrainSampler(tile) } : null);
    }
    const surface = surfaces.get(key);
    return surface ? surface.sample(east - surface.tile.originX, north - surface.tile.originY) : -Infinity;
  }
  const ground = heightAt(e, n);
  assert.ok(Number.isFinite(ground), 'Missing camera tile for ' + shot.name);
  const radius = shot.clear ?? 0;
  let high = ground;
  for (let dy = -radius; dy <= radius; dy += 2) {
    for (let dx = -radius; dx <= radius; dx += 2) {
      if (dx * dx + dy * dy <= radius * radius) high = Math.max(high, heightAt(e + dx, n + dy));
    }
  }
  const h = shot.h ?? Math.max(ground + shot.eye, high + (shot.clearMargin ?? 0));
  const c = Math.cos(shot.yaw), s = Math.sin(shot.yaw);
  const cp = Math.cos(shot.pitch), sp = Math.sin(shot.pitch);
  const view = [c, s * sp, s * cp, 0, 0, cp, -sp, 0, -s, c * sp, c * cp, 0, 0, 0, 0, 1];
  const sun = solarPosition(shot.lat, shot.lon, localTimeToUtc('2026-06-21', shot.time, timeZoneFor(zone))).direction;
  floats(shot.name + '.view', [...view, ...sun]);
  const rows = [], counts = {};
  const landscape = [];
  let bytes = 0;
  for (const { level, x, y, distance } of tileLeaves(selectTiles(zone, e, n, 'high'))) {
    if (level !== 0 || distance > 600) continue;
    const tile = readTile(zone, level, x, y);
    if (!tile) continue;
    const data = buildLandscape(tile, { quality: 'high' }).data;
    const filter = forestPropFilter(data);
    if (woodland && data && distance <= 115) landscape.push(data);
    const { far } = propDetail('high', distance);
    for (const { model, matrices } of buildProps(tile, { quality: 'high' }).instances) {
      if (!TREES[model] && !MONTADO_MODELS.includes(model) || model === 'palm') continue;
      const a = (TREES[model] && filter?.(matrices)) || matrices;
      const instances = [];
      let touchesView = false;
      for (let i = 0; i < a.length; i += 16) {
        const x = a[i + 12] + tile.originX - e, z = a[i + 14] + n - tile.originY;
        const y = a[i + 13] - h;
        const depth = -(view[2] * x + view[6] * y + view[10] * z);
        const right = view[0] * x + view[8] * z, up = view[1] * x + view[5] * y + view[9] * z;
        if (depth >= -16 && Math.abs(right) <= 1.18 * Math.max(0, depth) + 16 &&
            Math.abs(up) <= 0.662 * Math.max(0, depth) + 16) touchesView = true;
        instances.push(...a.subarray(i, i + 12), x, y, z, 1);
      }
      if (!touchesView || !instances.length) continue;
      const id = shot.name + '-' + rows.length;
      floats(id + '.instances', instances);
      const variant = WOODLAND_CARDS[model]?.atlas !== undefined ? 2 : Number(Boolean(TREE_LEAF_OUT[model]));
      rows.push([id, far ? model + '@far' : model, variant].join(' '));
      bytes += instances.length * 4;
      counts[model] = (counts[model] ?? 0) + instances.length / 16;
    }
  }
  const stand = {};
  if (woodland) {
    const { groups } = planScatter(landscape, { zone, e, n, h }, 'high', modelData());
    for (const [model, label] of [[MODEL.PINE, 'pine'], [MODEL.EUCALYPTUS, 'eucalyptus'],
      [MODEL.TALL_TREE, 'mixed'], [MODEL.MONTADO_OAK, 'montado']]) {
      stand[label] = groups[model].filter(({ x, n: y, h: z }) => (x - e) ** 2 + (y - n) ** 2 + (z - h) ** 2 < 60 ** 2).length;
    }
    if (shot.name === 'f-pine-leiria-eye' || shot.name === 'f-eucalyptus-cover-eye') {
      const pine = shot.name === 'f-pine-leiria-eye';
      const species = pine ? 'maritime-pine' : 'eucalyptus';
      const name = shot.name + '-stand';
      const trees = groups[pine ? MODEL.PINE : MODEL.EUCALYPTUS];
      assert.ok(trees.length > 0, 'No stand instances for ' + shot.name);
      const modelHeight = pine ? 13 : 14.8, modelWidth = pine ? 5.2 : 4.2;
      const matrices = trees.flatMap(({ x, n: y, h: z, values, i }) => {
        const c = Math.cos(values[i + 3]), s = Math.sin(values[i + 3]);
        const sx = values[i + 4] / modelWidth, sy = values[i + 5] / modelHeight, sz = values[i + 6] / modelWidth;
        return [c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x - e, z - h, n - y, 1];
      });
      floats(name + '.view', [...view, ...sun]);
      floats(name + '.instances', matrices);
      save(name + '.batches', name + ' ' + species + ' 2');
      console.log(name, { trees: trees.length, instanceBytes: matrices.length * 4, draws: 1 });
    }
  }
  assert.ok(woodland || rows.length, 'Empty submissions for ' + shot.name);
  save(shot.name + '.batches', rows.join('\n'));
  console.log(shot.name, { h, batches: rows.length, instanceBytes: bytes, trees: counts, ...(woodland && { scatterWithin60m: stand }) });
}

try {
  const old = await baselineProps();
  save('leaf-atlas.rgba', buildCrownLeafAtlas());
  save('leaf-atlas.size', String(CROWN_ATLAS_SIDE));
  save('woodland-atlas.rgba', buildCrownLeafAtlas(true));
  save('woodland-atlas.size', String(WOODLAND_ATLAS_SIDE));
  if (woodland) save('woodland-run', '');
  if (png) save('braga-png', '');
  const season = crownSeasonPatch({ uniforms: { uSeason: { value: 0.47 } } });
  for (const [version, candidate, material, depth] of [
    ['before', false, old.createCrownMaterial, old.patchCrownGeometry],
    ['after', true, createCrownMaterial, patchCrownGeometry],
  ]) {
    writeProgram(version, candidate ? createWoodlandCrownMaterial(THREE).onBeforeCompile : material(THREE).onBeforeCompile);
    writeProgram(version + '-seasonal', material(THREE, season).onBeforeCompile);
    writeProgram(version + '-shadow', shader => {
      season(shader, false);
      depth(shader, false, { value: [0, 0, 0] });
    }, true);
    const source = candidate ? { TREES, markCrownFoliage, MONTADO_TREES, montadoCanopy } : old;
    for (const model of [...Object.keys(TREES), ...(woodland ? MONTADO_MODELS : [])]) {
      writeGeometry(version + '-' + model, model, false, source);
      writeGeometry(version + '-' + model + '@far', model, true, source);
    }
  }
  if (woodland) for (const model of Object.keys(WOODLAND_CARDS)) {
    for (const suffix of ['.vertices', '.indices', '.leaf']) {
      const before = join(folder, 'before-' + model + '@far' + suffix);
      const after = join(folder, 'after-' + model + '@far' + suffix);
      assert.equal(existsSync(before), existsSync(after), model + suffix);
      if (existsSync(before)) assert.ok(readFileSync(before).equals(readFileSync(after)), model + suffix);
    }
  }
  const cameras = [
    ...JSON.parse(readFileSync(paths('tools/qa/cameras/eye-cities-w56.json'), 'utf8')).cameras,
    ...JSON.parse(readFileSync(paths('tools/qa/cameras/landmarks-w53.json'), 'utf8')).cameras,
  ];
  if (woodland) {
    const readCameras = name => JSON.parse(readFileSync(paths('tools/qa/cameras/' + name + '.json'), 'utf8')).cameras;
    for (const camera of readCameras('forest-w59')) {
      const name = camera.name.startsWith('f-bu') ? 'f-bucaco-eye' : camera.name;
      writeCamera({ ...camera, name });
    }
    writeCamera({ ...readCameras('forest-w59').find(shot => shot.name === 'f-eucalyptus-eye'),
      name: 'f-eucalyptus-cover-eye', lat: 40.03023988923536, lon: -8.20619032917339 });
    [...cameras, ...readCameras('islands-villages-w55')].filter(({ name }) =>
      ['lm-batalha', 'lm-guimaraes-castelo', 'i-furnas', 's-braga-se'].includes(name)).forEach(writeCamera);
  } else {
    cameras.filter(({ name }) => ['s-braga-se', 's-viseu-se', 's-vila-real', 's-tomar-praca',
    'lm-coimbra-univ', 'lm-guimaraes-castelo'].includes(name)).forEach(writeCamera);
    // The nearby garden provides a positive control on mapped trees.
    writeCamera({ name: 'tomar-jardim-eye', lat: 39.60160, lon: -8.41478, eye: 1.7,
      yaw: 0, pitch: 0.12, time: 10.5 });
    const tour = JSON.parse(readFileSync(paths('tools/qa/cameras/tour-national.json'), 'utf8'));
    writeCamera(tour.find(({ name }) => name === 'rossio-eye'));
  }
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'client/props/CrownAngle.cs', 'test/props/CrownFoliageAngle.cs'];
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const command = '$ErrorActionPreference = "Stop"\nAdd-Type -Path @(' + sources.map(file => quote(paths(file))).join(', ') +
    ')\n[SkyAngleSmoke]::RunCrownFoliage(' + quote(resolve(angle)) + ', ' + quote(folder) + ')';
  const run = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
  if (run.error) throw run.error;
  if (png && existsSync(join(folder, 's-braga-se-after.rgba'))) writeComparison(png);
  process.exitCode = run.status ?? 1;
} finally {
  for (const file of readdirSync(folder)) unlinkSync(join(folder, file));
  rmdirSync(folder);
}
