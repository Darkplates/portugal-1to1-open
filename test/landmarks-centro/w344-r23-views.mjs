// Browser-free geometry and tile-occlusion replay. Run from repository root.
// Pass --angle to measure the two isolated, fixed-High-near streams.
// Add --control to measure the R21 baseline against itself.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { project } from '../../shared/geo.js';
import { BF, ROAD, TILE_SIZE } from '../../shared/enums.js';
import { LANDMARKS, createLandmark, disposeLandmark, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { buildTerrain } from '../../client/ground/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { build as buildHeritage } from '../../client/heritage/build.js';
import { maskedLineIds } from '../../client/heritage/wall-masks.js';
import { build as buildLandscape, MODEL, STRIDE } from '../../client/landscape/build.js';
import { modelData } from '../../client/landscape/models.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { traceCamera } from './w273-rays.mjs';
import cameraList from '../../tools/qa/cameras/polish-w344-r22.json' with { type: 'json' };

const id = 'castelo-de-montemor-o-velho';
const site = LANDMARKS.find(record => record.id === id);
const survey = getLandmarkParts(id);
const cameras = cameraList.filter(camera => camera.name.startsWith(id + '-'));
const readTile = tileReader('data/tiles-v10');
const [anchorE, anchorN] = project(site.zone, site.lon, site.lat);
const datum = createWorld(readTile).ground(site.zone, anchorE, anchorN).h;
const opts = { detail: 1, level: 0, quality: 'high' };
const ctx = { THREE, settings: { quality: opts.quality }, groundZ: datum };
const angle = -site.rotationDeg * Math.PI / 180;
const eastOf = (x, z) => x * Math.cos(angle) + z * Math.sin(angle);
const northOf = (x, z) => x * Math.sin(angle) - z * Math.cos(angle);
const wallIds = maskedLineIds(site.zone, new Set([id]));
const labels = new Map([
  [0, 'uncovered'], [1, 'terrain'], [2, 'building'], [3, 'unclaimed heritage'],
  [4, 'owned heritage (inactive control)'], [5, 'other landmark'], [6, 'landscape field walls'],
]);

function kindFor(label) {
  for (const [kind, name] of labels) if (name === label) return kind;
  const kind = labels.size;
  if (kind >= 256) throw Error('Too many replay categories');
  labels.set(kind, label);
  return kind;
}

const wallEdges = survey.filter(part => part.path).flatMap(part => part.path.slice(1).map((b, i) => {
  const a = part.path[i], dx = b[0] - a[0], dz = b[2] - a[2];
  return { part, a, b, dx, dz, lengthSquared: dx * dx + dz * dz };
})).filter(edge => edge.lengthSquared > 0);

function wallStation(edge, x, z) {
  const { a, b, dx, dz, lengthSquared } = edge;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / lengthSquared));
  return [(x - a[0] - t * dx) ** 2 + (z - a[2] - t * dz) ** 2,
    a[1] + t * (b[1] - a[1]) + edge.part.h];
}

function modelLabel(triangle, material) {
  const [a, b, c] = triangle;
  const [x, y, z] = a.map((value, i) => (value + b[i] + c[i]) / 3);
  for (const part of survey) {
    if (part.rings && pointInPolygon(part.rings, x, z)) return part.role + ' ' + part.id;
    if (part.role === 'point-keep' && Math.hypot(x - part.x, z - part.z) < 5.31 && y > part.y) {
      return part.role + ' ' + part.id;
    }
  }
  let nearest, distance = 1.21 ** 2, crest;
  for (const edge of wallEdges) {
    const [offset, height] = wallStation(edge, x, z);
    if (offset > distance || y > height + 1.35) continue;
    nearest = edge;
    distance = offset;
    crest = height;
  }
  if (!nearest) return 'other landmark';
  const elevations = triangle.map(([px, py, pz]) => py - wallStation(nearest, px, pz)[1]);
  const planArea = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]));
  const isWalk = material === 'landmark.lioz' &&
    planArea > .005 && elevations.every(height => Math.abs(height + .22) < .10);
  const isWalkEdge = material === 'landmark.lioz' &&
    elevations.every(height => height < -.14 && height > -.64) &&
    elevations.some(height => height < -.33);
  const isCoping = planArea > .005 && elevations.every(height => Math.abs(height) < .24);
  const zone = isWalk ? 'wall-walk' : isWalkEdge ? 'wall-walk edge' :
    y > crest + .07 ? 'merlons' : isCoping ? 'coping' : 'curtain face';
  return zone + ' ' + nearest.part.id;
}

function modelBuffers(model) {
  const groups = new Map();
  for (const part of partsFor(model)) {
    if (!part.triangles) throw Error('Model primitive lacks triangles');
    for (const triangle of part.triangles) {
      const kind = kindFor(modelLabel(triangle, part.material));
      if (!groups.has(kind)) groups.set(kind, []);
      for (const [x, y, z] of triangle) groups.get(kind).push(eastOf(x, z), datum + y, -northOf(x, z));
    }
  }
  return [...groups].map(([kind, positions]) => ({
    kind, originX: anchorE, originY: anchorN, positions: Float32Array.from(positions),
  }));
}

function landscapeWalls(tile, prototypes) {
  const groups = buildLandscape(tile, opts).data?.groups ?? [];
  const positions = [];
  for (const { model, lineId, values } of groups) {
    if (model !== MODEL.WALL || wallIds.has(lineId)) continue;
    for (let i = 0; i < values.length; i += STRIDE) {
      const [x, h, z, yaw, sx, sy, sz, , , slope] = values.subarray(i, i + STRIDE);
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      for (const prototype of prototypes) for (let j = 0; j < prototype.length; j += 3) {
        const along = prototype[j] * sx, across = prototype[j + 2] * sz;
        positions.push(x + along * cos + across * sin, h + prototype[j + 1] * sy + along * slope,
          z - along * sin + across * cos);
      }
    }
  }
  return Float32Array.from(positions);
}

function sceneTiles() {
  const tiles = [];
  const size = TILE_SIZE[0];
  for (let x = Math.floor((anchorE - site.radius) / size); x <= Math.floor((anchorE + site.radius) / size); x++) {
    for (let y = Math.floor((anchorN - site.radius) / size); y <= Math.floor((anchorN + site.radius) / size); y++) {
      const tile = readTile(site.zone, x, y);
      if (tile) tiles.push(tile);
    }
  }
  const active = [], inactive = [], heritageWays = [];
  const catalogue = modelData();
  // Test both wall LOD shapes together as a conservative occupancy proxy.
  const wallPrototypes = [MODEL.WALL, MODEL.WALL_NEAR].map(model => catalogue[model].positions);
  for (const tile of tiles) {
    const at = (mesh, kind) => ({ ...mesh, originX: tile.originX, originY: tile.originY, kind });
    active.push(...buildTerrain(tile, opts).meshes.map(mesh => at(mesh, 1)));
    const unclaimed = tile.buildings.filter(building => !site.osmIds.includes(building.id));
    const buildings = buildBuildings({ ...tile, buildings: unclaimed }, opts).meshes ?? [];
    active.push(...buildings.map(mesh => at(mesh, 2)));
    const heritage = buildHeritage(tile, opts).meshes ?? [];
    for (const mesh of heritage) {
      if (mesh.key === 'heritage.wall.' + id) inactive.push(at(mesh, 4));
      else active.push(at(mesh, 3));
    }
    active.push(at({ positions: landscapeWalls(tile, wallPrototypes) }, 6));
    const lines = tile.roads.filter(road => road.cls === ROAD.CITY_WALL || road.cls === ROAD.WALL);
    const transport = tile.roads.filter(road => road.cls < ROAD.WALL);
    for (const line of lines) {
      if (wallIds.has(line.id)) continue;
      const result = buildHeritage({ ...tile, roads: [...transport, line], points: [], buildings: [] }, opts);
      for (const mesh of result.meshes ?? []) {
        heritageWays.push(at(mesh, kindFor('unclaimed heritage way ' + line.id)));
      }
    }
  }
  return { tiles, active, inactive, heritageWays };
}

function coverage(hits, choose = () => true) {
  const result = {};
  for (let i = 0; i < hits.length; i++) {
    if (!hits[i] || !choose(i)) continue;
    const label = labels.get(hits[i]);
    result[label] = (result[label] ?? 0) + 1;
  }
  return result;
}

function bounds(hits, prefix) {
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  for (let i = 0; i < hits.length; i++) {
    if (!labels.get(hits[i])?.startsWith(prefix)) continue;
    const x = i % 320, y = Math.floor(i / 320);
    left = Math.min(left, x); right = Math.max(right, x);
    bottom = Math.min(bottom, y); top = Math.max(top, y);
  }
  return Number.isFinite(left) ? { left, right, bottom, top } : null;
}

function auditViews(model) {
  const geometry = modelBuffers(model);
  const { tiles, active, inactive, heritageWays } = sceneTiles();
  const modelKinds = new Set(geometry.map(mesh => mesh.kind));
  const submission = [];
  for (const tier of [0, 1, 2]) {
    const root = tier === 0 ? model : createLandmark(id, ctx, tier);
    try {
      let meshes = 0, triangles = 0;
      root.traverseVisible(mesh => {
        if (!mesh.isMesh) return;
        meshes++;
        const geometry = mesh.geometry;
        triangles += (geometry.index?.count ?? geometry.attributes.position.count) * (mesh.count ?? 1) / 3;
      });
      submission.push({ tier, triangles, meshes });
    } finally { if (tier !== 0) disposeLandmark(root); }
  }
  console.table(submission);
  console.log('v10 anchor datum:', datum, 'm');
  console.log('Tile building claims:', tiles.flatMap(tile => tile.buildings
    .filter(building => site.osmIds.includes(building.id))
    .map(building => ({ id: building.id, key: building.landmark, active: !!(building.flags & BF.LANDMARK) }))));
  console.log('Masked curtain ways:', [...wallIds]);
  for (const camera of cameras) {
    const model = traceCamera(camera, geometry).hits;
    const scene = traceCamera(camera, [...geometry, ...active]).hits;
    const duplicate = traceCamera(camera, [...geometry, ...active, ...inactive]).hits;
    const individualWalls = traceCamera(camera, heritageWays).hits;
    const modelPixel = i => modelKinds.has(model[i]);
    const [eyeE, eyeN] = project(site.zone, camera.lon, camera.lat);
    const tower = survey.find(part => part.role === 'clock-tower');
    const towerBearing = Math.atan2(anchorE - eyeE + eastOf(tower.x, tower.z),
      anchorN - eyeN + northOf(tower.x, tower.z));
    const degrees = 180 / Math.PI;
    console.log(JSON.stringify({
      view: camera.name, width: 320, height: 180, verticalFov: 67,
      distance: Math.hypot(anchorE - eyeE, anchorN - eyeN),
      bearing: -camera.yaw * degrees, pitch: camera.pitch * degrees,
      clockTowerOffAxis: ((towerBearing + camera.yaw) * degrees + 540) % 360 - 180,
      isolated: coverage(model), visibleWithTileLayers: coverage(scene, modelPixel),
      landmarkSkyline: coverage(scene, i => modelKinds.has(scene[i]) && scene[i + 320] === 0),
      wallWalkBounds: bounds(scene, 'wall-walk '),
      centreRay: labels.get(scene[90 * 320 + 160]),
      unclaimedHeritageWayCandidates: coverage(individualWalls, i => modelPixel(i) && scene[i] === 3),
      withMaskedWallsReenabled: coverage(duplicate, modelPixel),
    }, null, 2));
  }
}

// Project and clip the world-transformed triangles before writing ANGLE's
// five-float vertex stream. Each surviving mesh retains its draw boundary.
function angleStream(model, camera) {
  const [eyeE, eyeN] = project(site.zone, camera.lon, camera.lat);
  const sy = Math.sin(camera.yaw), cy = Math.cos(camera.yaw);
  const sp = Math.sin(camera.pitch), cp = Math.cos(camera.pitch);
  const focal = 1 / Math.tan(67 * Math.PI / 360);
  function view([x, y, z]) {
    const e = anchorE - eyeE + eastOf(x, z), n = anchorN - eyeN + northOf(x, z);
    const up = datum + y - camera.h, forward = n * cy - e * sy;
    return [e * cy + n * sy, up * cp - forward * sp, forward * cp + up * sp, x, y];
  }
  function clip(triangle) {
    const result = [];
    let a = triangle.at(-1);
    for (const b of triangle) {
      if ((a[2] < 1) !== (b[2] < 1)) {
        const t = (1 - a[2]) / (b[2] - a[2]);
        result.push(a.map((value, i) => i === 2 ? 1 : value + t * (b[i] - value)));
      }
      if (b[2] >= 1) result.push(b);
      a = b;
    }
    return result;
  }
  const stream = [];
  model.updateMatrixWorld(true);
  model.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const first = stream.length;
    stream.push(0);
    for (const part of partsFor(mesh)) for (const world of part.triangles) {
      const polygon = clip(world.map(view));
      for (let i = 2; i < polygon.length; i++) {
        for (const [x, y, d, u, v] of [polygon[0], polygon[i - 1], polygon[i]]) {
          stream.push(x * focal * 9 / 16 / d, y * focal / d, 1 - 2 / d, u, v);
        }
      }
    }
    stream[first] = (stream.length - first - 1) / 5;
    if (!stream[first]) stream.pop();
  });
  return Float32Array.from(stream);
}

async function beforeModel() {
  const path = 'client/landmarks/centro/index.js';
  const source = execFileSync('git', ['show', '39d61e5:' + path], { encoding: 'utf8' });
  const hook = registerHooks({ load(url, context, next) {
    return url.endsWith(path + '?before') ? { format: 'module', source, shortCircuit: true } : next(url, context);
  } });
  try {
    const historical = await import('../../client/landmarks/centro/index.js?before');
    return historical.createLandmark(id, ctx, 0);
  } finally { hook.deregister(); }
}

async function runAngle(after, selected, control) {
  const before = await beforeModel();
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landmarks-centro/AngleMill.cs'].map(path => quote(resolve(path)));
  const angleDir = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles, 'Mozilla Firefox');
  let failed = false;
  try {
    for (const camera of selected) {
      console.log('ANGLE fixed High near, 1920 × 1080:', camera.name, control ? '(A/A)' : '(A/B)');
      const dir = mkdtempSync(join(tmpdir(), 'w344-r23-angle-'));
      const files = [];
      function save(name, value) {
        const file = join(dir, name);
        writeFileSync(file, value, { flag: 'wx' });
        files.push(file);
      }
      try {
        for (const [name, model] of [['before.bin', before], ['after.bin', control ? before : after]]) {
          const stream = angleStream(model, camera);
          save(name, Buffer.from(stream.buffer, stream.byteOffset, stream.byteLength));
        }
        save('mill.vert.glsl', '#version 300 es\nin vec3 position; in vec2 uv; out vec2 wall; void main(){wall=uv; gl_Position=vec4(position,1.);}');
        save('mill.frag.glsl', '#version 300 es\nprecision highp float; in vec2 wall; out vec4 color; void main(){color=vec4(.8+.1*sin(wall.x),.7,.5+.1*cos(wall.y),1.);}');
        const command = "$ErrorActionPreference='Stop'\nAdd-Type -Path @(" + sources.join(',') +
          ")\n[SkyAngleSmoke]::RunMill(" + quote(angleDir) + ',' + quote(dir) + ')';
        execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
      } catch (error) {
        if (error.status == null) throw error;
        failed = true;
        console.error('ANGLE exit:', error.status, camera.name);
      } finally {
        for (const file of files) unlinkSync(file);
        rmdirSync(dir);
      }
    }
  } finally { disposeLandmark(before); }
  if (failed) process.exitCode = 1;
}

const model = createLandmark(id, ctx, 0);
try {
  if (process.argv.includes('--angle')) {
    const suffix = process.argv.find(arg => arg === 'approach' || arg === 'close');
    await runAngle(model, suffix ? cameras.filter(camera => camera.name.endsWith(suffix)) : cameras,
      process.argv.includes('--control'));
  } else auditViews(model);
} finally { disposeLandmark(model); }
