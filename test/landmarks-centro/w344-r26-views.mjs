// Browser-free High-detail layer and terrain-contact replay on tiles-v10.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { project } from '../../shared/geo.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { LANDMARKS, createLandmark, disposeLandmark, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { buildAreas, buildRoads, buildTerrain } from '../../client/ground/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { build as buildHeritage } from '../../client/heritage/build.js';
import { maskedLineIds } from '../../client/heritage/wall-masks.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as elevation, partsFor } from '../landmarks/elevations.mjs';
import { traceCamera } from './w273-rays.mjs';

const sites = ['fortaleza-de-almeida', 'castelo-de-torres-vedras', 'castelo-do-sabugal', 'castelo-de-penela'];
const TILE_ROOT = 'data/tiles-v10';
const width = 320, height = 180, size = TILE_SIZE[0];
const layers = ['sky', 'Terrain', 'Buildings', 'Heritage', 'Roads', 'Areas'];
const options = { detail: 1, level: 0, quality: 'high' };
const readTile = tileReader(TILE_ROOT), world = createWorld(readTile);
const THREE = { ...elevation };
// Model materials can clone the underlying primitive geometry.
for (const name of ['BoxGeometry', 'CylinderGeometry', 'SphereGeometry', 'LatheGeometry', 'ExtrudeGeometry']) {
  THREE[name] = class extends elevation[name] {
    clone() {
      const copy = super.clone();
      copy.elevationTriangles = this.elevationTriangles;
      return copy;
    }
  };
}
const round = value => Number(value.toFixed(2));
const readJson = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));

function distanceToSegment([x, z], [a, b]) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lengthSquared)) : 0;
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

function segments(part) {
  let path = part.path?.map(([x, , z]) => [x, z]);
  // The Sabugal curtain is a perforated polygon rather than a swept path.
  if (part.role === 'sabugal') path = [...part.rings[0], part.rings[0][0]];
  return path?.slice(1).map((point, i) => ({ id: part.id, edge: [path[i], point] })) ?? [];
}

function sourceAt(point, surveyed, gate) {
  if (gate && pointInPolygon(gate.rings, ...point)) return gate.id;
  let id, limit = 3;
  for (const { id: source, edge } of surveyed) {
    const distance = distanceToSegment(point, edge);
    if (distance >= limit) continue;
    id = source;
    limit = distance;
  }
  if (id === 491966855) return id + (point[0] < -20.929 ? ' lower station' : ' higher station');
  return id;
}

function landmarkMeshes(site, camera, base, origin, labels) {
  const [originX, originY] = origin;
  const [e, n] = project(site.zone, camera.lon, camera.lat);
  const root = createLandmark(site.id, {
    THREE, settings: { quality: 'high' }, e: originX, n: originY, groundZ: base,
  });
  const eye = new THREE.Group();
  eye.position.set(e - originX, camera.h - base, originY - n);
  eye.zoom = 1;
  eye.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  const lod = [];
  root.traverse(object => {
    if (!object.isLOD) return;
    object.update(eye);
    lod.push(object.levels[0].object.visible);
  });
  const angle = site.rotationDeg * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle), survey = getLandmarkParts(site.id);
  const surveyed = survey.flatMap(segments), gate = survey.find(part => part.id === 414028326);
  const groups = new Map();
  try {
    for (const { triangles, material } of partsFor(root)) for (const triangle of triangles) {
      const centre = [0, 2].map(axis => (triangle[0][axis] + triangle[1][axis] + triangle[2][axis]) / 3);
      const source = sourceAt(centre, surveyed, gate);
      const name = source === undefined ? material : `${source} ${material}`;
      if (!groups.has(name)) groups.set(name, []);
      for (const [x, y, z] of triangle) {
        if (![x, y, z].every(Number.isFinite)) throw Error('Non-finite model vertex in ' + site.id);
        groups.get(name).push(x * cos - z * sin, base + y, z * cos + x * sin);
      }
    }
    const meshes = [...groups].map(([label, coordinates]) => {
      const kind = labels.push(label) - 1;
      if (kind > 255) throw Error('Too many layer labels for the pixel tracer');
      return { kind, originX, originY, positions: Float32Array.from(coordinates) };
    });
    return { meshes, lod, distance: Math.hypot(e - originX, n - originY, camera.h - base) };
  } finally { disposeLandmark(root); }
}

function contextMeshes(site, origin, cameras) {
  const [e, n] = origin;
  const span = Math.max(site.radius + 22, 130);
  const stations = cameras.map(c => project(site.zone, c.lon, c.lat));
  const domainX = [e - span, e + span, ...stations.map(p => p[0])];
  const domainY = [n - span, n + span, ...stations.map(p => p[1])];
  const buildings = new Set(site.osmIds), walls = maskedLineIds(site.zone, new Set([site.id]));
  const context = [];
  for (let x = Math.floor(Math.min(...domainX) / size); x <= Math.floor(Math.max(...domainX) / size); x++) {
    for (let y = Math.floor(Math.min(...domainY) / size); y <= Math.floor(Math.max(...domainY) / size); y++) {
      const tile = readTile(site.zone, x, y);
      if (!tile) continue;
      const filtered = { ...tile, buildings: tile.buildings.filter(row => !buildings.has(row.id)) };
      const batches = [
        buildTerrain(tile, options).meshes, buildBuildings(filtered, options).meshes,
        buildHeritage(filtered, { ...options, landmarkWallIds: walls }).meshes,
        buildRoads(tile, options), buildAreas(tile, options),
      ];
      for (const [index, raw] of batches.entries()) for (const mesh of Array.isArray(raw) ? raw : raw?.meshes ?? []) {
        if (!mesh.positions) continue;
        context.push({ ...mesh, kind: index + 1, originX: tile.originX, originY: tile.originY });
      }
    }
  }
  return context;
}

function countMeshPixels(labels, hits, isolated) {
  const visible = {}, occluding = {}, skyAbove = {}, skyBelow = {}, terrainBelow = {}, bounds = {};
  const increment = (map, key) => { map[key] = (map[key] ?? 0) + 1; };
  let modelPixels = 0, isolatedPixels = 0;
  for (let i = 0; i < hits.length; i++) {
    const current = hits[i], label = labels[current];
    if (current) increment(visible, label);
    if (isolated[i] >= layers.length) {
      isolatedPixels++;
      if (current < layers.length) increment(occluding, label);
    }
    if (current < layers.length) continue;
    modelPixels++;
    // The raster origin is at the bottom of the view.
    if (hits[i + width] === 0) increment(skyAbove, label);
    if (i >= width && hits[i - width] === 0) increment(skyBelow, label);
    if (i >= width && hits[i - width] === 1) increment(terrainBelow, label);
    const x = i % width, y = Math.floor(i / width), box = bounds[label] ??= [width, height, -1, -1];
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return { modelPixels, isolatedPixels, visible, occluding, skyAbove, skyBelow, terrainBelow, bounds };
}

const { values } = parseArgs({ options: {
  cameras: { type: 'string', default: 'tools/qa/cameras/polish-w344-r26.json' },
  ids: { type: 'string' },
} });
const chosen = values.ids?.split(',') ?? sites;
const cameras = readJson(values.cameras);
for (const id of chosen) {
  const site = LANDMARKS.find(row => row.id === id);
  if (!site || !sites.includes(id)) throw Error('Unknown Round 26 site ' + id);
  const shots = cameras.filter(c => c.name === id || c.name.startsWith(id + '-'));
  if (!shots.length) throw Error('Missing approach for ' + id);
  const origin = project(site.zone, site.lon, site.lat), base = world.ground(site.zone, ...origin).h;
  const context = contextMeshes(site, origin, shots);
  for (const camera of shots) {
    const labels = layers.slice();
    const model = landmarkMeshes(site, camera, base, origin, labels);
    const isolated = traceCamera(camera, model.meshes).hits;
    const scene = traceCamera(camera, [...model.meshes, ...context]).hits;
    const [e, n] = project(site.zone, camera.lon, camera.lat);
    const target = project(site.zone, camera.target.lon, camera.target.lat);
    const distanceToTarget = Math.hypot(e - target[0], n - target[1], camera.h - camera.target.h);
    const centre = (height / 2) * width + width / 2;
    let beforeTarget;
    if (id === 'fortaleza-de-almeida') {
      const dx = target[0] - e, dy = target[1] - n;
      const route = Math.hypot(dx, dy);
      const discardBeyondTarget = (x, y) => ((x - e) * dx + (y - n) * dy) / route >= route - .1;
      const foreground = traceCamera(camera, [...model.meshes, ...context], discardBeyondTarget).hits;
      beforeTarget = foreground[centre] ? labels[foreground[centre]] : 'clear';
    }
    console.log(JSON.stringify({
      name: camera.name, h: camera.h, heightAboveTerrain: round(camera.h - world.ground(site.zone, e, n).h),
      distanceToTarget: round(distanceToTarget), distanceToAnchor: round(model.distance), lod: model.lod,
      badPose: checkPose(world, camera).before.bad, centreLayer: labels[scene[centre]], beforeTarget,
      ...countMeshPixels(labels, scene, isolated),
    }));
  }
}
