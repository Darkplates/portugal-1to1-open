import { pathToFileURL } from 'node:url';
import * as buildings from '../../client/buildings/build.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import * as ground from '../../client/ground/build.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { layouts } from '../../client/landmarks/ilhas/survey-layouts.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { project, unproject } from '../../shared/geo.js';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { heightOn } from './evidence.mjs';

const zone = 3;
const square = [68018, 937];
const waterfront = [68013, 791];

function geometryTriangles({ positions, indices }) {
  return Array.from({ length: indices.length / 3 }, (_, i) =>
    [0, 1, 2].map(j => positions.subarray(indices[i * 3 + j] * 3, indices[i * 3 + j] * 3 + 3)));
}

function ringsOf(rings) {
  return rings.map(ring => Array.from({ length: ring.length / 2 }, (_, i) => [ring[i * 2], -ring[i * 2 + 1]]));
}

function distance(point, a, b) {
  const [u, v] = [b[0] - a[0], b[1] - a[1]];
  const lengthSquared = u * u + v * v;
  const dx = point[0] - a[0], dz = point[1] - a[1];
  const t = lengthSquared ? Math.max(0, Math.min(1, (dx * u + dz * v) / lengthSquared)) : 0;
  return Math.hypot(dx - t * u, dz - t * v);
}

function siteGeometry(id, tile, tier) {
  const entry = LANDMARKS.find(entry => entry.id === id);
  const [e, n] = project(zone, entry.lon, entry.lat);
  const x = e - tile.originX, z = tile.originY - n;
  const h = sampleTerrain(tile.terrain, tile.size, x, -z);
  const root = createLandmark(id, { THREE, e, n, groundZ: h, settings: { quality: 'high' } }, tier);
  const yaw = -entry.rotationDeg * Math.PI / 180;
  root.rotation.y = yaw;
  root.position.set(x, h, z);
  try {
    const world = ([u, y, v]) => [
      x + Math.cos(yaw) * u + Math.sin(yaw) * v, h + y,
      z - Math.sin(yaw) * u + Math.cos(yaw) * v,
    ];
    return { world, parts: partsFor(root) };
  } finally {
    disposeLandmark(root);
  }
}

function aim(origin, target) {
  const dx = target[0] - origin[0], dy = target[1] - origin[1], dz = target[2] - origin[2];
  return [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))];
}

// Project onto a vertical plane through the sightline. Any triangle that meets
// the sightline in front of the target occludes that point.
function occluded(parts, eye, target) {
  const dx = target[0] - eye[0], dz = target[2] - eye[2];
  const range = Math.hypot(dx, dz);
  const slope = (target[1] - eye[1]) / range;
  const ux = dx / range, uz = dz / range;
  for (const { triangles } of parts) {
    for (const triangle of triangles ?? []) {
      const projected = triangle.map(([x, y, z]) => {
        const rx = x - eye[0], rz = z - eye[2], along = rx * ux + rz * uz;
        return [rx * uz - rz * ux, along, y - eye[1] - slope * along];
      });
      if (projected.every(point => point[1] <= 0) || projected.every(point => point[1] >= range - 0.02)) continue;
      const hit = heightOn([{ triangles: [projected] }], 0, 0);
      if (hit > 0 && hit < range - 0.02) return true;
    }
  }
  return false;
}

export async function cameraEvidence(readTile = tileReader()) {
  const tile = await readTile(zone, ...square);
  const key = `${zone}/0/${tile.x}/${tile.y}`;
  const { meshes } = await buildTilePayload({ zone, level: 0, x: tile.x, y: tile.y, key,
    time: 15, quality: 'high' }, tile, { ground, buildings });
  const terrain = meshes.filter(mesh => mesh.key.startsWith('gnd.')).map(mesh => ({
    triangles: geometryTriangles(mesh),
  }));
  const streets = meshes.filter(mesh => mesh.key.startsWith('bld.')).map(mesh => ({
    triangles: geometryTriangles(mesh),
  }));
  const footprints = tile.buildings.map(building => ringsOf([building.ring, ...building.holes]));
  const plaza = ringsOf(tile.areas.find(area => area.id === 234771884).rings);
  const hall = siteGeometry('camara-de-angra', tile);
  const church = siteGeometry('misericordia-de-angra', tile);
  const cathedral = siteGeometry('se-de-angra', tile, 0);
  const hallEdge = layouts['camara-de-angra'].parts[0].rings[0];
  const [a, b] = [hallEdge.at(-1), hallEdge[0]];
  const hallFront = hall.world([(a[0] + b[0]) / 2 - 0.25, 9.7, (a[1] + b[1]) / 2]);
  const caps = cathedral.parts.filter(part => part.name === 'tower: cap').map(part =>
    part.points.reduce((highest, point) => point[1] > highest[1] ? point : highest));
  const windows = church.parts.find(part => part.name === 'Misericordia wall: dark').triangles
    .filter((_, i) => i % 2 === 0)
    .map(triangle => [0, 1, 2].map(axis => triangle.reduce((sum, p) => sum + p[axis], 0) / 3));
  // Two additional bell openings face the harbour above the blue cornice.
  // Keep the original pane sightlines independently measurable.
  const bells = church.parts.filter(p=>p.material.endsWith('.dark') && p.name!=='Misericordia wall: dark')
    .flatMap(p=>p.triangles).filter(tri=>tri.every(([,y])=>y>church.world([0,17,0])[1]))
    .filter(tri=>Math.max(...tri.map(p=>p[1]))-Math.min(...tri.map(p=>p[1]))>1.3)
    .filter((_,i)=>i%2===0)
    .map(tri=>[0,1,2].map(axis=>tri.reduce((sum,p)=>sum+p[axis],0)/3));
  const shots = [
    { name: 'angra-praca-velha-pacos', station: square, targets: [hallFront],
      subjects: [church, cathedral] },
    { name: 'angra-praca-velha-se', station: square, targets: caps, subjects: [church, hall] },
    { name: 'angra-misericordia-rear-and-side', station: waterfront, targets: [...windows,...bells],
      subjects: [church, hall, cathedral] },
  ];
  return shots.map(({ name, station: [e, n], targets, subjects }) => {
    const x = e - tile.originX, z = tile.originY - n;
    const surface = heightOn(terrain, x, z);
    const h = Math.ceil((surface + 1.7) * 1000) / 1000;
    const eye = [x, h, z];
    const obstacles = [...terrain, ...streets, ...subjects.flatMap(subject => subject.parts)];
    const visible = targets.filter(target => !occluded(obstacles, eye, target));
    const aimPoints = visible.length ? visible : targets;
    const target = [0, 1, 2].map(axis => aimPoints.reduce((sum, point) => sum + point[axis], 0) / aimPoints.length);
    const [lon, lat] = unproject(zone, e, n).map(value => +value.toFixed(8));
    const [yaw, pitch] = aim(eye, target).map(value => +value.toFixed(5));
    const clearance = Math.min(...footprints.map(rings => pointInPolygon(rings, x, z) ? 0
      : Math.min(...rings.flatMap(ring => ring.map((a, i) => distance([x, z], a, ring[(i + 1) % ring.length]))))));
    const camera = { name, lat, lon, h, yaw, pitch, time: 15, wait: 25,
      mode: 'fly', date: '2026-06-21', weather: 'clear_nortada' };
    return { camera, surface, clearance, visible: visible.length, panes: visible.filter(p=>windows.includes(p)).length, onSquare: pointInPolygon(plaza, x, z) };
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(await cameraEvidence(), null, 2));
}
