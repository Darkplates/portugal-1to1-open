// Browser-free High camera proof. Run from the repository root.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { project } from '../../shared/geo.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { LANDMARKS, createLandmark, disposeLandmark, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { buildTerrain } from '../../client/ground/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { build as buildHeritage } from '../../client/heritage/build.js';
import { maskedLineIds } from '../../client/heritage/wall-masks.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { adapter as elevation, partsFor } from '../landmarks/elevations.mjs';
import { traceCamera } from './w273-rays.mjs';

const width = 320, height = 180, size = TILE_SIZE[0];
const THREE = { ...elevation };
// The runtime isolates some primitives by material. Keep the CPU topology
// attached when the lightweight adapter clones those indexed shapes.
for (const name of ['BoxGeometry', 'CylinderGeometry', 'SphereGeometry', 'LatheGeometry', 'ExtrudeGeometry']) {
  THREE[name] = class extends elevation[name] {
    clone() {
      const copy = super.clone();
      copy.elevationTriangles = this.elevationTriangles;
      return copy;
    }
  };
}
const options = { detail: 1, level: 0, quality: 'high' };
const readTile = tileReader('data/tiles-v10'), world = createWorld(readTile);
const sites = new Map(LANDMARKS.map(row => [row.id, { ...row, origin: project(row.zone, row.lon, row.lat) }]));
const stone = new Set([
  'landmark.granite', 'landmark.sandstone', 'landmark.lioz',
  'landmarks-centro.pinkGranite', 'landmarks-centro.schist',
]);
// Sample centres come from the surveyed guardhouse planes and pinnacle tips.
const almeidaLights = [[-13.55, .70], [-9.33, 3.97], [-5.81, 6.70],
  [9.91, 10.91], [13.53, 10.98], [17.27, 11.05]];
const guardaSideTips = [[12.065, 22.794], [12.158, 14.090], [12.252, 5.387],
  [-15.286, -2.734], [-10.903, 7.901], [-11.078, 16.486]];
const round = value => Number(value.toFixed(2));
const readJson = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));

function isSteepStone([a, b, c], material) {
  if (!stone.has(material)) return false;
  const [u, v, w] = b.map((coordinate, i) => coordinate - a[i]);
  const [x, y, z] = c.map((coordinate, i) => coordinate - a[i]);
  const nx = v * z - w * y, ny = w * x - u * z, nz = u * y - v * x;
  return Math.abs(ny) < .66 * Math.hypot(nx, ny, nz);
}

function classify(id, triangle, material, survey) {
  const [a, b, c] = triangle;
  const [x, y, z] = a.map((value, i) => (value + b[i] + c[i]) / 3);
  if (id === 'castelo-de-belmonte' && x < -21.6 && y > 3.1 && y < 7.7) {
    if (z > 3.05 && z < 7.49) return material === 'landmark.sandstone' && x < -22.84 ?
      'Manueline stone trim' : 'Manueline window zone';
    if (z > -4.5 && z < 15) return 'other west window zones';
  }
  if (id === 'fortaleza-de-almeida' && pointInPolygon(survey[0].rings, x, z)) {
    if (material === 'landmark.dark' && y >= 1.97 && y <= 3.94) {
      const light = almeidaLights.findIndex(([u, v]) => Math.hypot(x - u, z - v) < .7);
      if (light >= 0) return 'gate opening ' + (light + 1);
    }
    if (x >= -1.4 && x <= 7.4) return 'Double Gate arch zone';
    return x < 3 ? 'left gate flank' : 'right gate flank';
  }
  if (id === 'se-da-guarda') {
    if (z > 21.7 && y > 28.15) return 'tower crown zone';
    const portalPinnacle = z > 25.05 && z < 26.3 && (Math.abs(x + 2.135) < .52 || Math.abs(x - 3.625) < .52);
    const sidePinnacle = guardaSideTips.some(([u, v]) => Math.hypot(x - u, z - v) < .65);
    if (y > 17.27 && y < 20.86 && portalPinnacle) return 'portal pinnacles';
    if (y > 17.71 && y < 20.12 && sidePinnacle) return 'side pinnacles';
    if (z > 23 && y > 1) return 'west front and tower faces';
    if (x < -10.8 && z > 5.5 && z < 24.5 && y > 1 && y < 14.8) return 'lower buttress zone';
  }
  return isSteepStone(triangle, material) ? 'steep masonry' : 'other model geometry';
}

function buffers(site, camera, label, kinds) {
  const [originX, originY] = site.origin;
  const [e, n] = project(site.zone, camera.lon, camera.lat);
  const base = site.heightRef === 'sea' ? 0 : world.ground(site.zone, originX, originY).h;
  const root = createLandmark(site.id, { THREE, settings: { quality: options.quality }, groundZ: base });
  const eye = new THREE.Group();
  eye.position.set(e - originX, camera.h - base, originY - n);
  eye.zoom = 1;
  eye.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  const lod = [];
  root.traverse(object => {
    if (!object.isLOD) return;
    object.update(eye);
    lod.push({ fadeDistance: object.levels[1].distance, detailVisible: object.levels[0].object.visible });
  });
  const angle = -site.rotationDeg * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  try {
    const groups = new Map();
    for (const part of partsFor(root)) for (const triangle of part.triangles) {
      const name = label(triangle, part.material);
      if (!kinds.has(name)) kinds.set(name, kinds.size);
      const kind = kinds.get(name);
      if (!groups.has(kind)) groups.set(kind, []);
      for (const [x, y, z] of triangle) {
        groups.get(kind).push(x * cos + z * sin, base + y, z * cos - x * sin);
      }
    }
    return { lod, distance: Math.hypot(e - originX, n - originY, camera.h - base),
      meshes: [...groups].map(([kind, positions]) => ({
        kind, originX, originY, positions: Float32Array.from(positions),
      })) };
  } finally { disposeLandmark(root); }
}

function scene(site, shots) {
  const [e, n] = site.origin;
  const neighbours = [...sites.values()].filter(row => row.id !== site.id &&
    Math.hypot(row.origin[0] - e, row.origin[1] - n) < site.radius + 135);
  const ids = new Set([site, ...neighbours].flatMap(record => record.osmIds));
  const wallIds = maskedLineIds(site.zone, new Set([site.id, ...neighbours.map(row => row.id)]));
  const span = Math.max(site.radius + 28, 145);
  const positions = shots.map(({ camera }) => project(site.zone, camera.lon, camera.lat));
  const xs = [e - span, e + span, ...positions.map(p => p[0])];
  const ys = [n - span, n + span, ...positions.map(p => p[1])];
  const meshes = [];
  for (let x = Math.floor(Math.min(...xs) / size); x <= Math.floor(Math.max(...xs) / size); x++) {
    for (let y = Math.floor(Math.min(...ys) / size); y <= Math.floor(Math.max(...ys) / size); y++) {
      const tile = readTile(site.zone, x, y);
      if (!tile) continue;
      const other = { ...tile, buildings: tile.buildings.filter(row => !ids.has(row.id)) };
      const at = (mesh, kind) => ({ ...mesh, originX: tile.originX, originY: tile.originY, kind });
      meshes.push(...(buildTerrain(tile, options).meshes ?? []).map(mesh => at(mesh, 1)));
      meshes.push(...(buildBuildings(other, options).meshes ?? []).map(mesh => at(mesh, 2)));
      meshes.push(...(buildHeritage(other, { ...options, landmarkWallIds: wallIds }).meshes ?? []).map(mesh => at(mesh, 3)));
    }
  }
  return { meshes, neighboursAt: camera => neighbours.flatMap(row =>
    buffers(row, camera, () => 'nearby landmarks', new Map([['nearby landmarks', 4]])).meshes) };
}

function increment(counts, field) {
  counts[field] = (counts[field] ?? 0) + 1;
}

function report(site, shot, nearby) {
  const { camera } = shot, survey = getLandmarkParts(site.id);
  const kinds = new Map([['sky', 0], ['terrain', 1], ['buildings', 2], ['heritage', 3], ['nearby landmarks', 4]]);
  const model = buffers(site, camera, (triangle, material) => classify(site.id, triangle, material, survey), kinds);
  const names = new Map([...kinds].map(([name, kind]) => [kind, name]));
  const isolated = traceCamera(camera, model.meshes).hits;
  const visible = traceCamera(camera, [...model.meshes, ...nearby.meshes, ...nearby.neighboursAt(camera)]).hits;
  const coverage = {}, isolatedCoverage = {}, occluding = {}, skyline = {}, bounds = {};
  let isolatedPixels = 0, visiblePixels = 0;
  for (let i = 0; i < visible.length; i++) {
    if (isolated[i] < 5) continue;
    isolatedPixels++;
    increment(isolatedCoverage, names.get(isolated[i]));
    const label = names.get(visible[i]);
    if (visible[i] < 5) { increment(occluding, label); continue; }
    visiblePixels++;
    increment(coverage, label);
    if (visible[i + width] === 0) increment(skyline, label);
    const x = i % width, y = Math.floor(i / width), box = bounds[label] ??= [width, -1, height, -1];
    box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x);
    box[2] = Math.min(box[2], y); box[3] = Math.max(box[3], y);
  }
  const [e, n] = project(site.zone, camera.lon, camera.lat);
  const [aimE, aimN] = project(site.zone, camera.target.lon, camera.target.lat);
  const pose = checkPose(world, camera).before, ground = world.ground(site.zone, e, n);
  return { name: camera.name, ...(shot.index === undefined ? {} : { index: shot.index }),
    lat: camera.lat, lon: camera.lon, h: camera.h, water: ground.water, heightAboveTerrain: round(camera.h - ground.h),
    distanceToTarget: round(Math.hypot(e - aimE, n - aimN)), distanceToAnchor: round(model.distance), lod: model.lod,
    isolatedPixels, visiblePixels, isolatedCoverage, coverage, bounds, occluding, skyline,
    centreRay: names.get(visible[90 * width + 160]), badPose: pose.bad };
}

const { values } = parseArgs({ options: {
  cameras: { type: 'string', default: 'tools/qa/cameras/polish-w344-r25.json' },
  candidates: { type: 'string' },
  limit: { type: 'string', default: '8' },
} });
const candidates = values.candidates ? readJson(values.candidates) : null;
const limit = Number(values.limit);
if (!Number.isInteger(limit) || limit < 1) throw Error('Expected a positive candidate limit');
const sets = candidates ? Object.entries(candidates).map(([id, shots]) =>
  [id, shots.slice(0, limit).map((shot, index) => ({ ...shot, index }))]) :
  readJson(values.cameras).map(camera => [camera.name.replace(/-approach$/, ''), [{ camera }]]);
for (const [id, shots] of sets) {
  const site = sites.get(id);
  if (!site || !shots.length) throw Error('Missing site or camera for ' + id);
  const nearby = scene(site, shots);
  for (const shot of shots) {
    const result = report(site, shot, nearby);
    console.log(JSON.stringify(result));
    if (!candidates && (result.badPose || !result.visiblePixels)) process.exitCode = 1;
  }
}
