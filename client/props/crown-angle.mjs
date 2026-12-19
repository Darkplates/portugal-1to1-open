import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { propDetail } from '../../client/engine/prop-lod.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import { forestPropFilter } from '../../client/landscape/plugin.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildProps } from './build.js';
import { createCrownMaterial } from './crown-material.js';
import { Mesh } from './mesh.js';
import { crownSeasonPatch } from './seasonal-crown.js';
import { TREE_LEAF_OUT } from './tree-season.js';
import { TREES } from './trees.js';
import { crownMaskMetrics } from '../../test/props/crown-mask.mjs';

const [baseline = '8c2cacb', tiles = 'data/tiles-v10',
  dlls = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox')] =
  process.argv.slice(2);
const here = path => fileURLToPath(new URL(path, import.meta.url));
assert.ok(existsSync(join(dlls, 'libEGL.dll')), 'An installed Windows ANGLE DLL directory is required.');

async function baselineModule(file, urls = {}) {
  const root = new URL(file, import.meta.url);
  const source = execFileSync('git', ['show', baseline + ':client/props/' + file], { encoding: 'utf8' });
  const resolved = source.replace(/from '(\.[^']+)'/g, (_, specifier) =>
    'from ' + JSON.stringify(urls[specifier] ?? new URL(specifier, root).href));
  return 'data:text/javascript,' + encodeURIComponent(resolved);
}
const baselineTrees = await import(await baselineModule('trees.js', {
  './crowns.js': await baselineModule('crowns.js'),
}));
const baselineMaterial = await import(await baselineModule('crown-material.js'));
const folder = mkdtempSync(join(tmpdir(), 'portugal-street-crown-'));
const save = (name, value) => writeFileSync(join(folder, name), value);
const saveArray = (name, values) => save(name, Buffer.from(Float32Array.from(values).buffer));
const readTile = (zone, x, y) => {
  const file = join(tiles, String(zone), '0', String(x), y + '.bin.gz');
  return existsSync(file) && decodeTile(gunzipSync(readFileSync(file)));
};

class BufferGeometry {
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  setIndex(indices) { this.index = Uint16Array.from(indices); }
  computeBoundingBox() {}
  computeBoundingSphere() {}
}
const THREE = {
  BufferGeometry,
  Float32BufferAttribute: class { constructor(array, itemSize) { Object.assign(this, { array, itemSize }); } },
  MeshStandardMaterial: class {},
};
const attributes = {
  position: 3, normal: 3, color: 3, aCrownLight: 1, aTreeSurface: 1, aTreeSeasonPart: 4, aTreeWinterPart: 4,
  aCrownPositionDelta: 4, aCrownNormalDelta: 4,
};
const header = '#version 300 es\nprecision highp float;\n';

function writePrograms(factory, version) {
  for (const seasonal of [false, true]) {
    const name = version + (seasonal ? '-seasonal' : '');
    const shader = {
      uniforms: {},
      vertexShader: `
        in vec3 position, normal, color;
        uniform mat4 projectionMatrix, modelMatrix;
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
        }`,
      fragmentShader: `
        in vec3 vNormal, vViewPosition, vColor;
        uniform vec3 uSun;
        uniform mat4 viewMatrix;
        uniform bool isOrthographic;
        out vec4 outputColor;
        void main() {
          vec3 worldNormal = normalize(vNormal);
          vec3 normal = mat3(viewMatrix) * worldNormal;
          vec4 diffuseColor = vec4(vColor, 1.0);
          #include <normal_fragment_maps>
          float sky = mix(0.42, 0.72, 0.5 + 0.5 * worldNormal.y);
          float sun = 1.7 * max(0.0, dot(worldNormal, uSun));
          float region = vPropCrownLight <= 0.0 ? 0.125 :
            worldNormal.y < -0.55 ? 0.5 : worldNormal.y > 0.55 ? 1.0 : 0.75;
          outputColor = vec4(pow(diffuseColor.rgb * (sky + sun), vec3(1.0 / 2.2)), region);
        }`,
    };
    const season = seasonal ? crownSeasonPatch({ uniforms: { uSeason: { value: 0.47 } } }) : undefined;
    factory(THREE, season).onBeforeCompile(shader);
    save(name + '.vert.glsl', header + '#define attribute in\n#define varying out\n#define USE_INSTANCING\n' +
      'in mat4 instanceMatrix; uniform mat4 viewMatrix;\n#define modelViewMatrix viewMatrix\n' +
      shader.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = position;')
        .replace('#include <project_vertex>', `vec4 mvPosition = viewMatrix * instanceMatrix * vec4(transformed, 1.0);
          gl_Position = projectionMatrix * mvPosition;`));
    save(name + '.frag.glsl', header + '#define varying in\n' +
      shader.fragmentShader.replace('#include <normal_fragment_maps>', ''));
  }
}

function writeGeometry(version, models, model) {
  const mesh = new Mesh();
  models[model](mesh, false);
  const geometry = mesh.toGeometry(THREE, 'aCrownLight', TREE_LEAF_OUT[model]);
  const vertices = geometry.attributes.position.array.length / 3;
  const data = [];
  for (let i = 0; i < vertices; i++) {
    for (const [name, size] of Object.entries(attributes)) {
      for (let k = 0; k < size; k++) data.push(geometry.attributes[name]?.array[i * size + k] ?? 0);
    }
  }
  saveArray(version + '-' + model + '.vertices', data);
  if (geometry.index) save(version + '-' + model + '.indices', Buffer.from(geometry.index.buffer));
  return [(geometry.index?.length ?? vertices) / 3, vertices];
}

function verifyBaseShape(name) {
  const before = new Mesh(), after = new Mesh();
  baselineTrees.TREES[name](before, false);
  TREES[name](after, false);
  let j = 0;
  function restore(array, delta, k, axis) {
    return array[k * 3 + axis] + (delta[k]?.[axis] ?? 0);
  }
  for (let i = 0; i < after.paint.length; i += 3) {
    const corners = [i, i + 1, i + 2].map(k => [0, 1, 2].map(axis =>
      restore(after.positions, after.crownPositionDeltas, k, axis)));
    if (corners.slice(1).every(p => p.every((value, axis) => Math.abs(value - corners[0][axis]) < 1e-10))) continue;
    for (const [k, p] of corners.entries()) {
      for (let axis = 0; axis < 3; axis++) {
        assert.ok(Math.abs(p[axis] - before.positions[j * 3 + axis]) < 1e-10, `${name} base corner ${j}`);
        assert.ok(Math.abs(restore(after.normals, after.crownNormalDeltas, i + k, axis) -
          before.normals[j * 3 + axis]) < 1e-10, `${name} base normal ${j}`);
        assert.equal(after.colors[(i + k) * 3 + axis], before.colors[j * 3 + axis], `${name} base colour ${j}`);
      }
      assert.ok(Math.abs(after.paint[i + k] + (after.crownPositionDeltas[i + k]?.[3] ?? 0) -
        before.paint[j]) < 1e-10, `${name} base light ${j}`);
      assert.ok(Math.abs((after.treeSurfaces[i + k] ?? 0) + (after.crownNormalDeltas[i + k]?.[3] ?? 0) -
        (before.treeSurfaces[j] ?? 0)) < 1e-10, `${name} base surface ${j}`);
      assert.deepEqual(after.seasonParts[i + k], before.seasonParts[j], `${name} season anchor ${j}`);
      assert.deepEqual(after.winterParts[i + k], before.winterParts[j], `${name} bare branch ${j}`);
      j++;
    }
  }
  assert.equal(j, before.paint.length, `${name} base vertex count`);
}

function eyeView(shot) {
  const zone = zoneForLonLat(shot.lon, shot.lat);
  const [e, n] = project(zone, shot.lon, shot.lat);
  const centre = readTile(zone, ...tileOf(0, e, n));
  shot.h ??= terrainSampler(centre)(e - centre.originX, n - centre.originY) + 1.7;
  const c = Math.cos(shot.yaw), s = Math.sin(shot.yaw);
  const cp = Math.cos(shot.pitch), sp = Math.sin(shot.pitch);
  const view = [c, s * sp, s * cp, 0, 0, cp, -sp, 0, -s, c * sp, c * cp, 0, 0, 0, 0, 1];
  const sun = solarPosition(shot.lat, shot.lon, localTimeToUtc(shot.date, shot.time, timeZoneFor(zone))).direction;
  saveArray(shot.name + '.view', [...view, ...sun]);
  const rows = [];
  const counts = {};
  for (const { level, x, y, distance } of tileLeaves(selectTiles(zone, e, n, 'high'))) {
    if (level !== 0 || propDetail('high', distance).far) continue;
    const tile = readTile(zone, x, y);
    if (!tile) continue;
    const filter = forestPropFilter(buildLandscape(tile, { quality: 'high' }).data);
    for (const { model, matrices } of buildProps(tile, { quality: 'high' }).instances) {
      if (!TREES[model] || model === 'palm') continue;
      const a = filter?.(matrices) ?? matrices;
      const instances = [];
      let touchesView = false;
      for (let i = 0; i < a.length; i += 16) {
        const x = a[i + 12] + tile.originX - e, z = a[i + 14] + n - tile.originY;
        const y = a[i + 13] - shot.h;
        const radius = 16;
        const depth = -(view[2] * x + view[6] * y + view[10] * z);
        const right = view[0] * x + view[8] * z, up = view[1] * x + view[5] * y + view[9] * z;
        if (depth >= -radius && Math.abs(right) <= 1.18 * Math.max(0, depth) + radius &&
            Math.abs(up) <= 0.662 * Math.max(0, depth) + radius) touchesView = true;
        instances.push(...a.subarray(i, i + 12), x, y, z, 1);
      }
      // The game submits whole instanced batches, leaving off-camera corners
      // to GPU clipping once a batch passes the visibility test.
      if (!touchesView) continue;
      const key = shot.name + '-' + rows.length;
      saveArray(key + '.instances', instances);
      rows.push([key, model, Number(Boolean(TREE_LEAF_OUT[model]))].join(' '));
      counts[model] = (counts[model] ?? 0) + instances.length / 16;
    }
  }
  save(shot.name + '.batches', rows.join('\n'));
  console.log(shot.name, { h: shot.h, batches: rows.length, trees: counts });
}

const species = ['plane', 'jacaranda', 'broadleaf', 'orange', 'orange-laden', 'chestnut', 'holm-oak', 'laurel'];
const angles = 8;
const maskSize = 512;

function silhouetteViews(name) {
  const bounds = [0, 1, 2].map(() => [Infinity, -Infinity]);
  for (const models of [baselineTrees.TREES, TREES]) {
    const mesh = new Mesh();
    models[name](mesh, false);
    for (let i = 0; i < mesh.paint.length; i++) {
      if (mesh.paint[i] <= 0) continue;
      for (const [axis, range] of bounds.entries()) {
        const value = mesh.positions[i * 3 + axis];
        range[0] = Math.min(range[0], value);
        range[1] = Math.max(range[1], value);
      }
    }
  }
  const centre = bounds.map(([low, high]) => (low + high) / 2);
  const span = Math.max(...bounds.map(([low, high]) => high - low)) * 1.28;
  const pitch = -0.23, cp = Math.cos(pitch), sp = Math.sin(pitch);
  for (let i = 0; i < angles; i++) {
    const yaw = i * Math.PI * 2 / angles, c = Math.cos(yaw), s = Math.sin(yaw);
    const view = [c, -s * sp, s * cp, 0, 0, cp, sp, 0, -s, -c * sp, c * cp, 0, 0, 0, 0, 1];
    const translation = centre.map((value, axis) => -value - 15 * view[axis * 4 + 2]);
    saveArray(`${name}_${i}.silhouette`, [...view, ...translation, 2 / span, Number(Boolean(TREE_LEAF_OUT[name]))]);
  }
}

function reportSilhouettes() {
  for (const name of species) {
    const versions = ['before', 'after'].map(version => {
      const views = Array.from({ length: angles }, (_, i) => {
        const mask = readFileSync(join(folder, `${version}-${name}_${i}.mask`));
        return crownMaskMetrics(mask, maskSize, maskSize);
      });
      const median = values => (values.toSorted((a, b) => a - b)[3] + values.toSorted((a, b) => a - b)[4]) / 2;
      const vertices = median(views.map(view => view.vertices));
      const concavity = median(views.map(view => view.concavity));
      console.log(`${version} ${name} outline (vertices/hull ratio):`,
        views.map(view => `${view.vertices}/${view.concavity.toFixed(3)}`).join(' '),
        `median ${vertices}/${concavity.toFixed(3)}`);
      return { vertices, concavity };
    });
    if (versions[1].vertices < 24 || versions[1].concavity < 1.08) process.exitCode = 1;
  }
}

try {
  writePrograms(baselineMaterial.createCrownMaterial, 'before');
  writePrograms(createCrownMaterial, 'after');
  for (const model of Object.keys(TREES)) {
    const before = writeGeometry('before', baselineTrees.TREES, model);
    const after = writeGeometry('after', TREES, model);
    assert.ok(after[0] <= before[0] * 2, model + ' triangle budget');
    const farBefore = new Mesh(), farAfter = new Mesh();
    baselineTrees.TREES[model](farBefore, true);
    TREES[model](farAfter, true);
    assert.deepEqual(farAfter, farBefore, model + ' far mesh');
    console.log(model + ' triangles / unique inputs:', before.join('/'), '->', after.join('/'));
  }
  const shots = JSON.parse(readFileSync(here('../../tools/qa/cameras/tour-national.json'), 'utf8'))
    .filter(({ name }) => ['rossio-eye', 'alfama-golden', 'baixa-noon', 'belem-blue'].includes(name));
  shots.push(...JSON.parse(readFileSync(here('../../tools/qa/cameras/wave30-street.json'), 'utf8'))
    .filter(({ name }) => ['braganca-cidadela-eye', 'moura-eye'].includes(name)),
  { name: 'gorreana-eye', lat: 37.818122, lon: -25.40258947, h: 208.36, yaw: 1.31824, pitch: -0.09865,
    time: 15, date: '2026-06-21' });
  shots.forEach(eyeView);
  species.forEach(verifyBaseShape);
  species.forEach(silhouetteViews);
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['../sky/tools/AngleSmoke.cs', '../sky/tools/AngleDaylight.cs',
    '../render/AngleOcclusion.cs', 'CrownAngle.cs'].map(path => quote(here(path)));
  const command = '$ErrorActionPreference = "Stop"\nAdd-Type -Path @(' + sources.join(', ') +
    ')\n[SkyAngleSmoke]::RunCrowns(' + quote(resolve(dlls)) + ', ' + quote(folder) + ')';
  const run = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
  if (existsSync(join(folder, 'after-plane_0.mask'))) reportSilhouettes();
} finally {
  for (const file of readdirSync(folder)) unlinkSync(join(folder, file));
  rmdirSync(folder);
}
