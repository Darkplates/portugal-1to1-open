import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { CollisionWorld, inPolygon } from '../../client/engine/collision.js';
import { Player } from '../../client/engine/player.js';
import { findTeleportSpot, teleportTileRequests } from '../../client/engine/teleport.js';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import { buildCliffPatch, hasCliffSurvey } from '../../client/landscape/cliffs.js';
import { coastalFeatures, coastalShards, prepareCoastalSurvey } from '../../client/landscape/coastal-survey.js';
import { buildBeachPatch, marinhaSurface } from '../../client/landscape/marinha.js';
import * as ocean from '../../client/ocean/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { LANDMARKS } from '../../client/landmarks/sul/index.js';
import { plans as w240 } from '../../client/landmarks/sul/w240-plans.js';
import { layouts as w234 } from '../../client/landmarks/sul/w234-plans.js';
import { tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

export const tiles = new URL('../../data/tiles-v10/', import.meta.url);
const readTile = tileReader(tiles);
const quality = 'high', time = 14.5;
const landmarkIds = LANDMARKS.map(row => row.id);
const modules = { ground, buildings, plugins: { ocean: ocean.build }, adjustLakeTerrain: ocean.adjustLakeTerrain };
const collision = new CollisionWorld();
const pending = new Map();
const round = (n, digits) => Number(n.toFixed(digits));

// Replay the relevant worker build and the Ocean -> Landscape geometry updates.
async function loadSurface(x, y, key) {
  const tile = readTile(0, x, y);
  if (!tile) throw new Error('Missing v10 camera tile ' + key);
  await Promise.all([ocean.prepare(tile), prepareCoastalSurvey(tile)]);
  const payload = await buildTilePayload({ zone: 0, level: 0, x, y, key, quality, time, landmarkIds }, tile, modules);
  collision.add(payload);
  const terrain = payload.meshes.find(mesh => mesh.key === 'gnd.terrain');
  const marine = payload.plugins.ocean;
  const lowered = marine?.marine || marine?.shore || marine?.kind === ocean.SEA
    ? { ...terrain, positions: ocean.lowerSeaFloor(terrain.positions, marine, payload.size) } : terrain;
  const shards = coastalShards(payload);
  const cliff = buildCliffPatch(lowered, payload, quality, undefined, shards);
  const surfaces = [cliff?.ground ?? lowered, ...cliff?.faces ?? []];
  const sand = payload.meshes.filter(mesh => mesh.key === 'gnd.sand');
  if (cliff && hasCliffSurvey(payload, shards) && sand.length) {
    const { beachAt: national } = coastalFeatures(payload, shards);
    const local = marinhaSurface(payload);
    const beachAt = (e, n, padding) => local?.beachAt(e, n, padding) || national(e, n, padding);
    for (const mesh of sand) {
      const positions = buildBeachPatch(mesh, payload, { beachAt });
      if (positions) surfaces.push({ ...mesh, positions });
      else surfaces.push(mesh);
    }
  } else surfaces.push(...sand);
  return { payload, surfaces };
}

function heightAt({ positions: p, indices }, x, z) {
  let height = -Infinity;
  for (let i = 0; i < (indices?.length ?? p.length / 3); i += 3) {
    const a = 3 * (indices?.[i] ?? i), b = 3 * (indices?.[i + 1] ?? i + 1), c = 3 * (indices?.[i + 2] ?? i + 2);
    if (x < Math.min(p[a], p[b], p[c]) || x > Math.max(p[a], p[b], p[c]) ||
        z < Math.min(p[a + 2], p[b + 2], p[c + 2]) || z > Math.max(p[a + 2], p[b + 2], p[c + 2])) continue;
    const ux = p[b] - p[a], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vz = p[c + 2] - p[a + 2];
    const area = ux * vz - uz * vx;
    if (Math.abs(area) < 1e-8) continue;
    const dx = x - p[a], dz = z - p[a + 2];
    const u = (dx * vz - dz * vx) / area, v = (ux * dz - uz * dx) / area;
    if (u >= -1e-7 && v >= -1e-7 && u + v <= 1 + 1e-7) {
      height = Math.max(height, p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]));
    }
  }
  return height;
}

export async function inspectSurface(e, n) {
  const [x, y] = tileOf(0, e, n), key = `0/0/${x}/${y}`;
  if (!pending.has(key)) pending.set(key, loadSurface(x, y, key));
  const { payload, surfaces } = await pending.get(key);
  const heights = surfaces.map(mesh => heightAt(mesh, e - payload.originX, payload.originY - n));
  const rendered = Math.max(...heights);
  if (!Number.isFinite(rendered)) throw new Error('No rendered surface at ' + [e, n]);
  // CollisionWorld.ground is the game's public sampleTerrain path.
  const { h: engine, water } = collision.ground(0, e, n);
  return { key, engine, rendered, water, sand: heights.some((h, i) => h === rendered && surfaces[i].key === 'gnd.sand') };
}

export const sites = [
  { id: 'se-de-silves', eye: [4, 37.5], aerial: [37, 71], targets: [[2, 20.86, 8], [0, 0, 8]] },
  { id: 'rochedos-da-praia-da-rocha', eye: [1, -125], aerial: [-40, -85],
    targets: [[25.7, -123.72, 6.5], [12.5, -66, 6]], beach: 'westBeach', rocks: ['spur', 'castle'] },
  { id: 'arribas-da-falesia-acoteias', eye: [93, 39], aerial: [84, 125],
    targets: [[99.17, 19.60, 9.8], [100.49, 16.52, 13]], beach: 'beach' },
];

export function cameraFrame(id, x, z) {
  const row = LANDMARKS.find(row => row.id === id);
  const [e, n] = project(0, row.lon, row.lat), a = row.rotationDeg * Math.PI / 180;
  return [e + x * Math.cos(a) - z * Math.sin(a), n - x * Math.sin(a) - z * Math.cos(a)];
}

function insidePart([x, z], part) {
  const [ring, ...holes] = part.rings.map(points => points.flatMap(([e, n]) => [e, n]));
  return inPolygon(ring, holes, x, z);
}

export async function measureCamera(site, mode) {
  const offset = site[mode], eye = mode === 'eye';
  const { id } = site;
  const [lon, lat] = unproject(0, ...cameraFrame(id, ...offset)).map(value => round(value, 8));
  const [e, n] = project(0, lon, lat);
  const surface = await inspectSurface(e, n);
  const h = Math.ceil(Math.max(surface.rendered + (eye ? 1.7 : 55), surface.engine + .5) * 100) / 100;
  const [x, z, y] = site.targets[eye ? 0 : 1];
  const [te, tn] = cameraFrame(id, x, z);
  const targetHeight = (w240[id]?.groundM ?? 0) + y;
  const yaw = round(Math.atan2(e - te, tn - n), 4);
  const pitch = round(Math.atan2(targetHeight - h, Math.hypot(te - e, tn - n)), 4);
  const shot = { name: id + '-' + mode, lat, lon, h, yaw, pitch,
    time, date: '2026-06-21', weather: 'clear_nortada', mode: 'fly', wait: 32 };

  const target = { zone: 0, e, n };
  const ready = (await pending.get(surface.key)).payload;
  const nearby = teleportTileRequests(target, true).map(request => {
    const tile = readTile(0, request.x, request.y);
    return request.key === surface.key ? { ...tile, colliders: ready.colliders } : tile;
  });
  const landing = findTeleportSpot(target, nearby, { exact: true, flightHeight: h, buildingRequest: { quality, landmarkIds } });
  // Replay the capture runner's bounded flight teleport, then its manual pose.
  const player = new Player();
  player.teleport(0, e, n);
  player.finishTeleport(target, landing);
  Object.assign(player, { mode: shot.mode, h, yaw, pitch });
  player.update(1 / 30, collision);
  const structure = w234[id]?.parts ?? w240[id].parts;
  let approachClearance = Infinity;
  for (const fraction of [.125, .25, .375, .5, .625, .75]) {
    const along = await inspectSurface(e + (te - e) * fraction, n + (tn - n) * fraction);
    approachClearance = Math.min(approachClearance, h + (targetHeight - h) * fraction - along.rendered);
  }
  return { shot, surface, landing, target: [te, tn, targetHeight],
    mappedBeach: site.beach ? insidePart(offset, structure[site.beach]) : false,
    inLandmark: (site.rocks ?? (w240[id] ? ['main'] : [])).some(key => insidePart(offset, structure[key])),
    dryDisk: collision.dryDisk(0, e, n, .5), approachClearance,
    collision: collision.collide(0, e, n, .5, h - .5, h + .5).hit,
    player: [player.e, player.n, player.h + player.eye], origin: [e, n, h] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const results = [];
  for (const site of sites) for (const view of ['aerial', 'eye']) results.push(await measureCamera(site, view));
  const shots = validateCameras(results.map(({ shot }) => shot), { complete: true });
  for (const result of results) console.log(JSON.stringify(result));
  if (process.argv.includes('--write')) {
    const directory = new URL('./evidence/w250/', import.meta.url);
    await mkdir(directory, { recursive: true });
    await writeFile(new URL('cameras.json', directory), JSON.stringify(shots, null, 2) + '\n');
  }
}
