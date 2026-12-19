// High-detail approach replay over the mounted Centro models and v10 scene.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { project } from '../../shared/geo.js';
import { TILE_SIZE } from '../../shared/enums.js';
import * as centro from '../../client/landmarks/centro/index.js';
import { buildAreas, buildRoads, buildTerrain } from '../../client/ground/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { build as buildHeritage } from '../../client/heritage/build.js';
import { maskedLineIds } from '../../client/heritage/wall-masks.js';
import { centroDam, damForTile, damSurfaceKind, damWaterIndices, fitDamSurface } from '../../client/landmarks/centro/dam-sites.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as elevation, partsFor } from '../landmarks/elevations.mjs';
import { traceCamera } from './w273-rays.mjs';
import { savedCentro } from './w344-r26-audit.mjs';
import { renderedDamTerrain } from './w344-r27-audit.mjs';

const TILE_ROOT = 'data/tiles-v10';
const width = 320, height = 180, size = TILE_SIZE[0];
const layers = ['sky', 'Terrain', 'Buildings', 'Heritage', 'Roads', 'Areas', 'Nearby Centro'];
const repairRadius = 12;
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

function landmarkMeshes(source, site, camera, base, origin, labels, nearby = false) {
  const [originX, originY] = origin;
  const [e, n] = project(site.zone, camera.lon, camera.lat);
  const root = source.createLandmark(site.id, {
    THREE, settings: { quality: 'high' }, zone: site.zone, e: originX, n: originY, groundZ: base,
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
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const target = project(site.zone, camera.target.lon, camera.target.lat);
  const onRepair = (x, z) => Math.hypot(
    x * cos - z * sin + originX - target[0],
    -z * cos - x * sin + originY - target[1],
  ) <= repairRadius;
  const groups = new Map();
  try {
    for (const { triangles, material } of partsFor(root)) for (const triangle of triangles) {
      const centre = [0, 2].map(axis => (triangle[0][axis] + triangle[1][axis] + triangle[2][axis]) / 3);
      const name = nearby ? 'Nearby Centro' : (onRepair(...centre) ? 'repair zone ' : 'model ') + material;
      if (!groups.has(name)) groups.set(name, []);
      for (const [x, y, z] of triangle) {
        if (![x, y, z].every(Number.isFinite)) throw Error('Non-finite model vertex in ' + site.id);
        groups.get(name).push(x * cos - z * sin, base + y, z * cos + x * sin);
      }
    }
    const meshes = [...groups].map(([label, coordinates]) => {
      const kind = nearby ? layers.indexOf(label) : labels.push(label) - 1;
      if (kind > 255) throw Error('Too many layer labels for the pixel tracer');
      return { kind, originX, originY, positions: Float32Array.from(coordinates) };
    });
    return { meshes, lod, distance: Math.hypot(e - originX, n - originY, camera.h - base) };
  } finally { source.disposeLandmark(root); }
}

function contextMeshes(site, origin, cameras, neighbours, fitPowerhouse) {
  const [e, n] = origin;
  const span = Math.max(site.radius + 22, 130);
  const stations = cameras.map(c => project(site.zone, c.lon, c.lat));
  const domainX = [e - span, e + span, ...stations.map(p => p[0])];
  const domainY = [n - span, n + span, ...stations.map(p => p[1])];
  const mounted = [site, ...neighbours.map(row => row.site)];
  const buildings = new Set(mounted.flatMap(row => row.osmIds));
  const walls = maskedLineIds(site.zone, new Set(mounted.map(row => row.id)));
  const context = [];
  for (let x = Math.floor(Math.min(...domainX) / size); x <= Math.floor(Math.max(...domainX) / size); x++) {
    for (let y = Math.floor(Math.min(...domainY) / size); y <= Math.floor(Math.max(...domainY) / size); y++) {
      const tile = readTile(site.zone, x, y);
      if (!tile) continue;
      const dam = damForTile(tile);
      const filtered = { ...tile, buildings: tile.buildings.filter(row => !buildings.has(row.id)) };
      const batches = [
        buildTerrain(tile, options).meshes, buildBuildings(filtered, options).meshes,
        buildHeritage(filtered, { ...options, landmarkWallIds: walls }).meshes,
        buildRoads(tile, options), buildAreas(tile, options),
      ];
      for (const [index, raw] of batches.entries()) for (const mesh of Array.isArray(raw) ? raw : raw?.meshes ?? []) {
        if (!mesh.positions) continue;
        const kind = dam && damSurfaceKind(mesh.key);
        const positions = kind ? fitDamSurface(dam, tile, mesh.positions, kind, { fitPowerhouse }) : mesh.positions;
        const indices = kind === 'water' && mesh.indices
          ? damWaterIndices(dam, tile, mesh.positions, mesh.indices) : mesh.indices;
        context.push({ ...mesh, positions, indices, kind: index + 1, originX: tile.originX, originY: tile.originY });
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
  cameras: { type: 'string', default: 'tools/qa/cameras/polish-w344-r27.json' },
  ids: { type: 'string' },
  before: { type: 'string' },
} });
const source = values.before ? await savedCentro(values.before) : centro;
const damTerrain = renderedDamTerrain(TILE_ROOT, !values.before);
const cameras = readJson(values.cameras);
const wanted = values.ids?.split(',');
const records = new Map(source.LANDMARKS.map(row => [row.id, row]));
const bySite = new Map();
for (const camera of cameras) {
  const id = camera.name.replace(/-(?:approach|candidate-\d+)$/, '');
  if (!records.has(id)) throw Error('Unknown Centro site for ' + camera.name);
  if (wanted && !wanted.includes(id)) continue;
  if (!camera.target) throw Error('Missing target for ' + camera.name);
  if (!bySite.has(id)) bySite.set(id, []);
  bySite.get(id).push(camera);
}
if (!bySite.size || wanted?.some(id => !bySite.has(id))) throw Error('Missing requested views');
for (const [id, shots] of bySite) {
  const site = records.get(id);
  const origin = project(site.zone, site.lon, site.lat);
  const base = site.heightRef === 'sea' ? 0 : world.ground(site.zone, ...origin).h;
  const objectives = shots.map(c => project(site.zone, c.target.lon, c.target.lat));
  const neighbours = [...records.values()].filter(row => row.id !== id && row.zone === site.zone)
    .map(row => ({ site: row, origin: project(row.zone, row.lon, row.lat) }))
    .filter(row => objectives.some(p => Math.hypot(p[0] - row.origin[0], p[1] - row.origin[1]) < row.site.radius + 85));
  const context = contextMeshes(site, origin, shots, neighbours, !values.before);
  for (const camera of shots) {
    const labels = layers.slice();
    const model = landmarkMeshes(source, site, camera, base, origin, labels);
    const isolated = traceCamera(camera, model.meshes).hits;
    const adjacent = neighbours.flatMap(row => {
      const datum = row.site.heightRef === 'sea' ? 0 : world.ground(site.zone, ...row.origin).h;
      return landmarkMeshes(source, row.site, camera, datum, row.origin, labels, true).meshes;
    });
    const scene = traceCamera(camera, [...model.meshes, ...context, ...adjacent]).hits;
    const [e, n] = project(site.zone, camera.lon, camera.lat);
    const target = project(site.zone, camera.target.lon, camera.target.lat);
    const distanceToTarget = Math.hypot(e - target[0], n - target[1], camera.h - camera.target.h);
    const centre = (height / 2) * width + width / 2;
    const counts = countMeshPixels(labels, scene, isolated);
    const inZone = labels.filter(label => label.startsWith('repair zone '));
    const localCount = table => inZone.reduce((count, label) => count + (table[label] ?? 0), 0);
    const dam = centroDam(id);
    const ground = (e, n) => (dam && damTerrain(site, e, n)) ?? world.ground(site.zone, e, n).h;
    const heightAboveTerrain = camera.h - ground(e, n);
    const rawPose = checkPose(world, camera).before;
    let badPose = rawPose.bad;
    if (dam) {
      // The posed approach is checked against the rendered slopes after the
      // dam plugin. The stock pose checker only sees the baked elevation.
      const count = Math.ceil(distanceToTarget / .5);
      badPose = heightAboveTerrain < .5 || labels[scene[centre]] === 'Terrain';
      for (let i = 1; i <= count && !badPose; i++) {
        const t = i / count;
        const x = e + (target[0] - e) * t, y = n + (target[1] - n) * t;
        badPose = ground(x, y) >= camera.h + (camera.target.h - camera.h) * t;
      }
    }
    console.log(JSON.stringify({
      name: camera.name, h: camera.h, heightAboveTerrain: round(heightAboveTerrain),
      distanceToTarget: round(distanceToTarget), distanceToAnchor: round(model.distance), lod: model.lod,
      badPose, ...(dam && { rawPose }), centreLayer: labels[scene[centre]],
      repairPixels: localCount(counts.visible), repairAboveSky: localCount(counts.skyBelow),
      repairAboveTerrain: localCount(counts.terrainBelow), ...counts,
    }));
  }
}
