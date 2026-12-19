import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { project, unproject, tileOf } from '../../shared/geo.js';
import * as ground from '../../client/ground/build.js';
import { coastForTile, prepareCoast } from '../../client/ground/coast-source.js';
import { COAST_LAND } from '../../client/ground/coastline.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { Mesh as PropMesh } from '../../client/props/mesh.js';
import { TREES } from '../../client/props/trees.js';
import { build as decor } from '../../client/decor/build.js';
import * as landscape from '../../client/landscape/build.js';
import { prepareCliffMount } from '../../client/landscape/cliff-job.js';
import { cliffRockName } from '../../client/landscape/cliff-lithology.js';
import { coastalShards } from '../../client/landscape/coastal-survey.js';
import { modelData } from '../../client/landscape/models.js';
import * as ocean from '../../client/ocean/build.js';
import { visualTide } from '../../client/ocean/waves.js';
import { findTeleportSpot, teleportTileRequests } from '../../client/engine/teleport.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { fitRochaBeach, isRochaBeachTile } from '../../client/landmarks/sul/rocha-beach.js';
import { plans } from '../../client/landmarks/sul/w287-plans.js';
import { rochaId, rochaLocalPoint, rochaRock, rochaZonePoint } from '../../client/landmarks/sul/w287-rocha.js';
import { adapter } from '../landmarks/elevations.mjs';
import { alquevaRays } from './alqueva-rays.mjs';
import { readTile } from './w263-cameras.mjs';
import { models } from './w287-evidence.mjs';

const cameras = JSON.parse(readFileSync(new URL('./w311-cameras.json', import.meta.url)));
const w48 = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/rocha-tunnel-w48.json', import.meta.url))).cameras;

export function cameraLanding(camera, exact = true) {
  const [e, n] = project(0, camera.lon, camera.lat);
  const target = { zone: 0, e, n };
  const tiles = teleportTileRequests(target, true).map(({ x, y }) => readTile(0, x, y)).filter(Boolean);
  const spot = findTeleportSpot(target, tiles, exact ? { exact: true, flightHeight: camera.h } : {});
  const [lon, lat] = unproject(0, spot.e, spot.n);
  return { ...camera, lat, lon, h: camera.h ?? spot.h + camera.eye, shift: Math.hypot(e - spot.e, n - spot.n) };
}

export const auditCameras = [
  ...cameras.map(shot => ({ ...shot, exact: true })),
  ...cameras.filter(({ name }) => name.includes('-west-'))
    .map(shot => ({ ...shot, name: shot.name + '-batch48', exact: false })),
  ...w48.filter(({ name }) => name.endsWith('-12')).map(shot => ({ ...shot, name: shot.name + '-original', exact: false })),
];

const asset = new Map();
function propGeometry(model) {
  if (!asset.has(model)) {
    const build = FURNITURE[model] ?? TREES[model];
    if (!build) return undefined;
    const mesh = new PropMesh();
    build(mesh, false);
    asset.set(model, mesh.positions);
  }
  return asset.get(model);
}

const box = new adapter.BoxGeometry(1, 1, 1).elevationTriangles.flat(2);
const sceneMeshes = new Map();

function transformed(source, m, start) {
  const output = new Float32Array(source.length);
  for (let i = 0; i < source.length; i += 3) {
    const x = source[i], y = source[i + 1], z = source[i + 2];
    for (let axis = 0; axis < 3; axis++) {
      output[i + axis] = x * m[start + axis] + y * m[start + 4 + axis] +
        z * m[start + 8 + axis] + m[start + 12 + axis];
    }
  }
  return output;
}

function addInstances(output, batches, prefix) {
  for (const { model, matrices } of batches ?? []) {
    const source = prefix === 'prop' ? propGeometry(model) : ['box', 'lamp'].includes(model) ? box : undefined;
    if (!source) continue;
    for (let i = 0; i < matrices.length; i += 16) {
      output.push({ key: `${prefix}.${model}#${i / 16}`, positions: transformed(source, matrices, i) });
    }
  }
}

function addBoardwalk(output, data, source) {
  for (const { model, values } of data?.groups ?? []) {
    if (model !== landscape.MODEL.BOARDWALK) continue;
    for (let i = 0; i < values.length; i += landscape.STRIDE) {
      const [x, h, z, yaw, sx, sy, sz, start, end, grade] = values.subarray(i, i + landscape.STRIDE);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const matrix = [c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, h, z, 1];
      const positions = transformed(source.positions, matrix, 0);
      for (let p = 0; p < positions.length; p += 3) {
        const [u, , v] = source.positions.subarray(p, p + 3);
        const trim = v * (start + (end - start) * (u + .5)) * sx;
        positions[p] += c * trim;
        positions[p + 1] += u * grade * sx;
        positions[p + 2] -= s * trim;
      }
      output.push({ key: `landscape.boardwalk#${i / landscape.STRIDE}`, positions });
    }
  }
}

async function tileScene(x, y, boardwalk) {
  const key = `0/0/${x}/${y}`;
  const tile = readTile(0, x, y);
  if (!tile) return undefined;
  await Promise.all([prepareCoast(tile), landscape.prepare(tile)]);
  const request = { ...tile, key, time: 15, quality: 'high', landmarkIds: new Set(['capela-de-nossa-senhora-da-rocha']) };
  const payload = await buildTilePayload(request, tile, {
    ground, buildings, props, styleRuralBuildings: landscape.styleRuralBuildings,
    plugins: { ocean: ocean.build, landscape: landscape.build, decor },
  });
  const water = payload.plugins.ocean;
  const original = payload.meshes.filter(mesh => !mesh.seaSurface && mesh.key !== 'fallback.sea');
  const terrain = original.filter(mesh => mesh.key === 'gnd.terrain').map(mesh =>
    ({ ...mesh, positions: ocean.lowerSeaFloor(mesh.positions, water, tile.size) }));
  const sand = original.filter(mesh => mesh.key === 'gnd.sand');
  const { patches, overlays } = prepareCliffMount({
    tile: payload, terrain, overlays: sand, quality: request.quality,
  }, coastalShards(tile));
  const meshes = original.map(mesh => {
    if (mesh.key === 'gnd.terrain') {
      const terrainMesh = terrain[0], ground = patches[0]?.ground;
      return ground ? { ...terrainMesh, ...ground } : terrainMesh;
    }
    const patch = mesh.key === 'gnd.sand' && overlays?.[sand.indexOf(mesh)];
    return patch ? { ...mesh, ...patch, indices: patch.indices ?? mesh.indices } : mesh;
  });
  for (const patch of patches) for (const [i, face] of (patch?.faces ?? []).entries()) {
    const materialKey = 'landscape.cliff.' + cliffRockName(face.rock);
    meshes.push({ ...face, key: materialKey, object: `${materialKey}#${i}`, doubleSide: true });
  }
  addInstances(meshes, payload.instances, 'prop');
  addInstances(meshes, payload.plugins.decor?.batches, 'decor');
  addBoardwalk(meshes, payload.plugins.landscape, boardwalk);
  return { tile, key, meshes };
}

function oceanSurface() {
  const y = visualTide(new Date('2026-06-21T14:00:00Z'));
  const extent = 6000;
  const [originX, originY] = rochaZonePoint(0, 0);
  const coast = coastForTile(readTile(0, -44, -558));
  return { object: 'Atlantic surface', tile: 'zone 0 camera-relative grid', key: 'ocean.surface', originX, originY,
    positions: [-extent, y, -extent, extent, y, -extent, -extent, y, extent, extent, y, extent],
    indices: [0, 2, 1, 1, 2, 3], discard: (e, n) => coast.index.side(e, n) === COAST_LAND };
}

export async function rochaFrameScene() {
  if (!readTile(0, -44, -558) || !readTile(0, -45, -558)) return undefined;
  if (sceneMeshes.size) return sceneMeshes;
  const boardwalk = modelData()[landscape.MODEL.BOARDWALK];
  for (let x = -46; x <= -43; x++) for (let y = -559; y <= -557; y++) {
    const site = await tileScene(x, y, boardwalk);
    if (site) sceneMeshes.set(site.key, site);
  }
  return sceneMeshes;
}

export function frameMeshes(scene, fit = fitRochaBeach) {
  const result = [];
  for (const { tile, key, meshes } of scene.values()) {
    for (const mesh of meshes) result.push({ ...mesh,
      positions: isRochaBeachTile(tile) ? fit(tile, mesh.key, mesh.positions) : mesh.positions,
      originX: tile.originX, originY: tile.originY, tile: key, object: mesh.object ?? mesh.key,
    });
  }
  const { boreIndexStart, boreIndexEnd } = rochaRock(plans[rochaId].parts, 0);
  const rockParts = models(0).parts.flatMap(part => {
    if (part.name !== 'Surveyed promontory') return [part];
    const from = boreIndexStart / 3, to = boreIndexEnd / 3;
    return [
      { ...part, triangles: [...part.triangles.slice(0, from), ...part.triangles.slice(to)] },
      { ...part, name: 'Rocha tunnel lining', triangles: part.triangles.slice(from, to) },
    ];
  });
  for (const [i, { name, material, triangles }] of rockParts.entries()) {
    const positions = triangles.flatMap(triangle => triangle.flatMap(([x, h, z]) => {
      const [e, n] = rochaZonePoint(x, z);
      return [e, h, -n];
    }));
    result.push({ positions, object: name || `${material}#${i}`, key: `landmark.${material ?? name}`, tile: '0/0/-44/-558',
      doubleSide: name === 'Surveyed promontory' || name === 'Rocha tunnel lining' });
  }
  return [...result, oceanSurface()];
}

export function rasterRocha(camera, meshes, width = 480) {
  meshes = meshes.map((mesh, i) => ({ ...mesh, kind: i + 1 }));
  const height = width * 9 / 16;
  const frame = alquevaRays(camera, meshes, { width, height, identify: true });
  const counts = new Map();
  for (const id of frame.hits) counts.set(id, (counts.get(id) ?? 0) + 1);
  const visible = [...counts].sort((a, b) => b[1] - a[1]).map(([id, pixels]) => ({
    id, pixels, key: meshes[id - 1]?.key ?? 'sky', tile: meshes[id - 1]?.tile ?? 'scene',
    object: meshes[id - 1]?.object ?? 'sky',
  }));
  const probe = (x, y) => {
    const i = Math.floor(x * width) + (height - 1 - Math.floor(y * height)) * width;
    const id = frame.hits[i], mesh = meshes[id - 1], triangle = frame.triangles[i];
    if (!mesh) return { x, y, key: 'sky' };
    const points = [0, 1, 2].map(j => {
      const vertex = (mesh.indices?.[triangle * 3 + j] ?? triangle * 3 + j) * 3;
      const [localX, localZ] = rochaLocalPoint((mesh.originX ?? 0) + mesh.positions[vertex],
        (mesh.originY ?? 0) - mesh.positions[vertex + 2]);
      return [localX, mesh.positions[vertex + 1], localZ].map(value => +value.toFixed(2));
    });
    return { x, y, tile: mesh.tile, key: mesh.key, object: mesh.object, triangle, depth: +frame.depths[i].toFixed(2), points };
  };
  return { ...frame, visible, probe };
}

async function report() {
  const scene = await rochaFrameScene();
  if (!scene) throw Error('The local v10 Rocha tiles are required');
  const meshes = frameMeshes(scene);
  for (const shot of auditCameras) {
    const camera = cameraLanding(shot, shot.exact);
    const { visible, probe } = rasterRocha(camera, meshes);
    const opaque = !shot.exact && shot.name.includes('-west-') &&
      rasterRocha(camera, meshes.filter(({ key }) => key !== 'ocean.surface'));
    console.log(JSON.stringify({ camera, visible,
      probes: [[.5,.5],[.3,.75],[.5,.84],[.75,.71],[.75,.52],[.75,.35],[.90,.32]].map(([x,y]) => probe(x,y)),
      ...(opaque && { opaque: opaque.visible, skirt: opaque.probe(.4,.83) }),
    }, null, process.argv.includes('--pretty') ? 2 : 0));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await report();
