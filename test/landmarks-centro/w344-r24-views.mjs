// Project the actual Centro models and nearby baked v10 geometry.
// Run from the repository root. --candidates accepts a local pose survey.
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
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { traceCamera } from './w273-rays.mjs';

const controls = new Map([
  ['se-da-guarda', ([x, y, z], [part]) => {
    if (z > 23 && y > 1) return 'front and towers';
    return nearPiers(x, y, z, part, [14, 23, 35, 38], 14.2) ?
      'projecting buttress zone' : 'nave and other sides';
  }],
  ['se-de-viseu', ([x, y, z], [part]) => {
    if (nearPiers(x, y, z, part, [8, 20, 26], 13.1)) return 'projecting buttress zone';
    return x < -17 && y > 1 ? 'front and towers' : 'nave and side return';
  }],
  ['castelo-de-leiria', ([x, y, z]) => x > -14.2 && x < 3.6 && z < -35 && z > -53 && y > .3 ?
    'main keep' : x > -21 && x < 19 && z > 8.5 && z < 14.2 && y > 8 && y < 22.6 ?
      'palace loggia band' : 'palace and enclosure'],
  ['fortaleza-de-almeida', ([x, y, z], survey) => {
    const gate = survey.find(part => part.id === 414028326);
    if (pointInPolygon(gate.rings, x, z)) return 'Double Gate';
    const outwork = survey.find(part => part.path && /^(988705|491970|115432)/.test(part.id) &&
      part.path.some(([u, , v]) => Math.hypot(u - x, v - z) < 47));
    return outwork ? 'bastion or ravelin sector ' + outwork.id : 'ramparts and other gates';
  }],
  ['mosteiro-de-lorvao', ([x, y, z]) => x >= 20.5 && x <= 62 && z >= 10 && y > 1.5 ?
    'church and courtyard front' : y <= 17 ? 'lower ranges' : 'upper ranges'],
  ['castelo-de-belmonte', ([x, y, z]) => x >= -17.5 && x <= -7 && z >= -27.5 && z <= -14 && y > 7 ?
    'keep' : x < -17.45 && z > -26 && z < 26 && y > 2.5 && y < 8.5 ?
      'west curtain and Manueline window band' : z > 26 ? 'entrance sector' : 'other enclosure'],
]);

const { values } = parseArgs({ options: {
  cameras: { type: 'string', default: 'tools/qa/cameras/polish-w344-r24.json' },
  candidates: { type: 'string' },
  limit: { type: 'string', default: '8' },
} });
const read = tileReader('data/tiles-v10'), world = createWorld(read);
const opts = { detail: 1, level: 0, quality: 'high' };
const readJson = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const round = value => Number(value.toFixed(2));
const records = new Map(LANDMARKS.map(row => [row.id, {
  ...row, origin: project(row.zone, row.lon, row.lat),
}]));

// On these recessed faces the wall is set back 0.71 m. The band nearest
// the cadastral edge contains the projecting piers and adjacent reveals.
function nearPiers(x, y, z, part, edges, maxHeight) {
  if (y < part.y + .25 || y > part.y + maxHeight) return false;
  const ring = part.rings[0];
  return edges.some(edge => {
    const [a, b] = [ring[edge], ring[(edge + 1) % ring.length]];
    const u = b[0] - a[0], v = b[1] - a[1], length = Math.hypot(u, v);
    if (length < 5) return false;
    const t = ((x - a[0]) * u + (z - a[1]) * v) / length ** 2;
    return t > .09 && t < .91 && Math.hypot(x - a[0] - u * t, z - a[1] - v * t) < .35;
  });
}

function modelBuffers(site, camera, label, kinds) {
  const [originX, originY] = site.origin;
  const base = world.ground(site.zone, originX, originY).h;
  const ctx = { THREE, settings: { quality: opts.quality }, groundZ: base };
  const root = createLandmark(site.id, ctx);
  const [e, n] = project(site.zone, camera.lon, camera.lat);
  const eye = new THREE.Group();
  eye.position.set(e - originX, camera.h - base, originY - n);
  eye.zoom = 1;
  eye.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  const levels = [];
  root.traverse(object => {
    if (!object.isLOD) return;
    object.update(eye);
    levels.push({ fadeDistance: object.levels[1].distance, detailVisible: object.levels[0].object.visible });
  });
  const a = -site.rotationDeg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  const survey = getLandmarkParts(site.id);
  try {
    const groups = new Map();
    for (const part of partsFor(root)) for (const triangle of part.triangles) {
      const [p, q, r] = triangle;
      const center = p.map((value, i) => (value + q[i] + r[i]) / 3);
      const feature = label(center, survey);
      const name = part.material === 'landmarks-centro.almeida-earth' ? feature + ' (earth)' : feature;
      if (!kinds.has(name)) kinds.set(name, kinds.size);
      const kind = kinds.get(name);
      if (!groups.has(kind)) groups.set(kind, []);
      for (const [x, y, z] of triangle) {
        groups.get(kind).push(x * cos + z * sin, base + y, z * cos - x * sin);
      }
    }
    const meshes = [...groups].map(([kind, positions]) => ({ kind, originX, originY, positions: Float32Array.from(positions) }));
    return { meshes, lod: levels, distance: Math.hypot(e - originX, n - originY, camera.h - base) };
  } finally { disposeLandmark(root); }
}

function scene(site, shots) {
  const [e, n] = site.origin, size = TILE_SIZE[0];
  const neighbours = [...records.values()].filter(row => row.id !== site.id &&
    Math.hypot(row.origin[0] - e, row.origin[1] - n) < site.radius + 135);
  const masked = new Set([site, ...neighbours].flatMap(record => record.osmIds));
  const wallIds = maskedLineIds(site.zone, new Set([site.id, ...neighbours.map(row => row.id)]));
  const extent = Math.max(site.radius + 24, 115);
  const positions = shots.map(({ camera }) => project(site.zone, camera.lon, camera.lat));
  const xs = [e - extent, e + extent, ...positions.map(p => p[0])];
  const ys = [n - extent, n + extent, ...positions.map(p => p[1])];
  const meshes = [];
  for (let x = Math.floor(Math.min(...xs) / size); x <= Math.floor(Math.max(...xs) / size); x++) {
    for (let y = Math.floor(Math.min(...ys) / size); y <= Math.floor(Math.max(...ys) / size); y++) {
      const tile = read(site.zone, x, y);
      if (!tile) continue;
      const at = (mesh, kind) => ({ ...mesh, originX: tile.originX, originY: tile.originY, kind });
      meshes.push(...(buildTerrain(tile, opts).meshes ?? []).map(mesh => at(mesh, 1)));
      const other = { ...tile, buildings: tile.buildings.filter(building => !masked.has(building.id)) };
      meshes.push(...(buildBuildings(other, opts).meshes ?? []).map(mesh => at(mesh, 2)));
      meshes.push(...(buildHeritage(other, { ...opts, landmarkWallIds: wallIds }).meshes ?? []).map(mesh => at(mesh, 3)));
    }
  }
  const neighboursAt = camera => neighbours.flatMap(record =>
    modelBuffers(record, camera, () => 'nearby landmarks', new Map([['nearby landmarks', 4]])).meshes);
  return { meshes, neighboursAt };
}

function report(site, shot, worldGeometry) {
  const { camera } = shot;
  const names = new Map([['sky', 0], ['terrain', 1], ['buildings', 2], ['heritage', 3], ['nearby landmarks', 4]]);
  const model = modelBuffers(site, camera, controls.get(site.id), names);
  const kinds = new Map([...names].map(([name, id]) => [id, name]));
  const isolated = traceCamera(camera, model.meshes).hits;
  const scene = traceCamera(camera, [...model.meshes, ...worldGeometry.meshes, ...worldGeometry.neighboursAt(camera)]).hits;
  let visiblePixels = 0, isolatedPixels = 0;
  let left = 320, right = -1, bottom = 180, top = -1;
  const visible = {}, featureBounds = {}, occluding = {};
  for (let i = 0; i < isolated.length; i++) {
    if (isolated[i] < 5) continue;
    isolatedPixels++;
    const label = kinds.get(scene[i]);
    if (scene[i] < 5) {
      occluding[label] = (occluding[label] ?? 0) + 1;
      continue;
    }
    visible[label] = (visible[label] ?? 0) + 1;
    visiblePixels++;
    const x = i % 320, y = Math.floor(i / 320);
    left = Math.min(left, x); right = Math.max(right, x);
    bottom = Math.min(bottom, y); top = Math.max(top, y);
    const bounds = featureBounds[label] ??= [320, -1, 180, -1];
    bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.max(bounds[1], x);
    bounds[2] = Math.min(bounds[2], y); bounds[3] = Math.max(bounds[3], y);
  }
  const [e, n] = project(site.zone, camera.lon, camera.lat);
  const [ce, cn] = project(site.zone, camera.target.lon, camera.target.lat);
  const pose = checkPose(world, camera).before;
  const centerRay = kinds.get(scene[90 * 320 + 160]);
  return { name: camera.name, ...(shot.index === undefined ? {} : { index: shot.index }),
    lat: camera.lat, lon: camera.lon, h: camera.h, yaw: camera.yaw, pitch: camera.pitch,
    road: shot.road, way: shot.way, bearing: round((-camera.yaw * 180 / Math.PI + 360) % 360),
    heightAboveTerrain: round(camera.h - world.ground(site.zone, e, n).h),
    distanceToTarget: round(Math.hypot(e - ce, n - cn)), distanceToAnchor: round(model.distance), lod: model.lod,
    isolatedPixels, visiblePixels, visible, featureBounds, occluding, centerRay,
    bounds: visiblePixels ? [left, right, bottom, top] : null, badPose: pose.bad };
}

const candidates = values.candidates ? readJson(values.candidates) : null;
const cameras = candidates ? [] : readJson(values.cameras);
const limit = Number(values.limit);
if (!Number.isInteger(limit) || limit < 1) throw Error('Expected a positive candidate limit');
for (const [id] of controls) {
  if (candidates && !candidates[id]) continue;
  const site = records.get(id);
  const shots = candidates ? Object.values(candidates[id]).flatMap(rows =>
    rows.slice(0, limit).map((shot, index) => ({ ...shot, index }))) :
    cameras.filter(camera => camera.name.startsWith(id + '-')).map(camera => ({ camera }));
  if (!shots.length) continue;
  const replay = scene(site, shots);
  for (const shot of shots) {
    const result = report(site, shot, replay);
    console.log(JSON.stringify(result));
    if (!candidates && (result.badPose || !result.visiblePixels)) process.exitCode = 1;
  }
}
