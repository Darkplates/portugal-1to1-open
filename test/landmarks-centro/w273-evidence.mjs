import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildAreas, buildRoads, buildTerrain, buildWater } from '../../client/ground/build.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/centro/index.js';
import { CENTRO_DAMS, damForTile, damPoint, damSurfaceKind, damWaterIndices, fitDamSurface } from
  '../../client/landmarks/centro/dam-sites.js';
import { adjustLakeTerrain, prepare } from '../../client/ocean/build.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { meshHeight } from '../ground/lane-fixtures.mjs';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';

const root = new URL('../../', import.meta.url);
const opts = { detail: 1, quality: 'high' };

function adjust(dam, tile, mesh) {
  const kind = damSurfaceKind(mesh.key);
  if (!kind) return mesh;
  return { ...mesh,
    positions: fitDamSurface(dam, tile, mesh.positions, kind),
    indices: kind === 'water' ? damWaterIndices(dam, tile, mesh.positions, mesh.indices) : mesh.indices };
}

export function readDamTile(level, x, y, edition = 'v10') {
  const file = new URL(`data/tiles-${edition}/0/${level}/${x}/${y}.bin.gz`, root);
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : undefined;
}

export function zonePoint(dam, [x, h, z]) {
  return [dam.origin[0] + x, dam.origin[1] - z, h];
}

const cameraFrames = [
  // downstream station, offset, surveyed ASL eye, wall witness station, aerial offset
  [.345, 380, 150, .32, 400],
  [.30, 380, 150, .285, 400],
  [.505, 385, 300, .61, 410],
];

export function wallStation(dam) {
  return cameraFrames[CENTRO_DAMS.indexOf(dam)][3] * dam.length;
}

export function cameraDefinitions() {
  return CENTRO_DAMS.flatMap((dam, i) => {
    const [s, run, h, , aerialRun] = cameraFrames[i];
    const aim = damPoint(dam, dam.length * .46, 9, dam.crest - dam.height * .38);
    const positions = [
      ['downstream', damPoint(dam, dam.length * s, run, h), aim],
      ['crest', damPoint(dam, dam.length * .32, 0, dam.crest + 1.68),
        damPoint(dam, dam.length * .52, 0, dam.crest + .9)],
      ['aerial', damPoint(dam, dam.length * .42, aerialRun, dam.crest + 315),
        damPoint(dam, dam.length * .55, -28, dam.crest - 24)],
    ];
    const round = (value, places) => Number(value.toFixed(places));
    return positions.map(([suffix, position, target]) => {
      const [e, n, h] = zonePoint(dam, position);
      const [lon, lat] = unproject(0, e, n);
      const [dx, dy, dz] = position.map((value, i) => target[i] - value);
      return { name: dam.id + '-w273-' + suffix, lat: round(lat, 9), lon: round(lon, 9), h: round(h, 3),
        yaw: round(Math.atan2(-dx, -dz), 6), pitch: round(Math.atan2(dy, Math.hypot(dx, dz)), 6),
        time: 15, date: '2026-06-21', mode: 'fly', wait: 50, weather: 'clear_nortada' };
    });
  });
}

export function createSurfaceReader(edition = 'v10') {
  const cache = new Map();
  async function tileAt(e, n) {
    const [x, y] = tileOf(0, e, n);
    const key = `${x}/${y}`;
    if (cache.has(key)) return cache.get(key);
    const tile = readDamTile(0, x, y, edition);
    if (!tile) throw new Error(`Missing ${edition} dam tile ${key}`);
    await prepare(tile);
    const original = [...buildTerrain(tile, opts).meshes, ...buildRoads(tile, opts),
      ...buildAreas(tile, opts), ...buildWater(tile, opts)];
    adjustLakeTerrain(tile, original);
    const dam = damForTile(tile);
    const fitted = dam ? original.map(mesh => adjust(dam, tile, mesh)) : original;
    const result = { tile, original, fitted };
    cache.set(key, result);
    return result;
  }
  async function height(e, n, before = false, keys) {
    const { tile, original, fitted } = await tileAt(e, n);
    const meshes = before ? original : fitted;
    const selected = keys ? meshes.filter(({ key }) => keys.includes(key)) : meshes;
    return meshHeight(selected, e - tile.originX, n - tile.originY);
  }
  return { height, cache, tileAt };
}

export async function occlusion(reader, camera, target) {
  const [e, n] = project(0, camera.lon, camera.lat);
  const cells = [tileOf(0, e, n), tileOf(0, target[0], target[1])];
  const [a, b] = cells;
  let before = 0, after = 0;
  const occluders = new Set();
  for (let x = Math.min(a[0], b[0]); x <= Math.max(a[0], b[0]); x++) {
    for (let y = Math.min(a[1], b[1]); y <= Math.max(a[1], b[1]); y++) {
      const { tile, original, fitted } = await reader.tileAt(x * 512 + 256, y * 512 + 256);
      const local = ([p, q, h]) => [p - tile.originX, h, tile.originY - q];
      const start = local([e, n, camera.h]), end = local(target);
      for (let i = 0; i < original.length; i++) {
        before += Number(meshHit(original[i], start, end));
        if (meshHit(fitted[i], start, end)) {
          after++;
          occluders.add(fitted[i].key);
        }
      }
    }
  }
  return { before, after, occluders: [...occluders] };
}

// Segment/triangle intersection. Rays may pass beneath the Aguieira road deck.
export function meshHit({ positions: p, indices }, start, end, front = false) {
  const [dx, dy, dz] = end.map((value, i) => value - start[i]);
  const xmin = Math.min(start[0], end[0]), xmax = Math.max(start[0], end[0]);
  const ymin = Math.min(start[1], end[1]), ymax = Math.max(start[1], end[1]);
  const zmin = Math.min(start[2], end[2]), zmax = Math.max(start[2], end[2]);
  for (let i = 0; i < (indices?.length ?? p.length / 3); i += 3) {
    const a = 3 * (indices?.[i] ?? i), b = 3 * (indices?.[i + 1] ?? i + 1), c = 3 * (indices?.[i + 2] ?? i + 2);
    if (p[a] > xmax && p[b] > xmax && p[c] > xmax || p[a] < xmin && p[b] < xmin && p[c] < xmin ||
        p[a + 1] > ymax && p[b + 1] > ymax && p[c + 1] > ymax ||
        p[a + 1] < ymin && p[b + 1] < ymin && p[c + 1] < ymin ||
        p[a + 2] > zmax && p[b + 2] > zmax && p[c + 2] > zmax ||
        p[a + 2] < zmin && p[b + 2] < zmin && p[c + 2] < zmin) continue;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx;
    const det = ux * px + uy * py + uz * pz;
    if ((front ? det : Math.abs(det)) < 1e-8) continue;
    const wx = start[0] - p[a], wy = start[1] - p[a + 1], wz = start[2] - p[a + 2];
    const u = (wx * px + wy * py + wz * pz) / det;
    if (u < -1e-7 || u > 1 + 1e-7) continue;
    const qx = wy * uz - wz * uy, qy = wz * ux - wx * uz, qz = wx * uy - wy * ux;
    const v = (dx * qx + dy * qy + dz * qz) / det;
    const t = (vx * qx + vy * qy + vz * qz) / det;
    if (v >= -1e-7 && u + v <= 1 + 1e-7 && t > 1e-6 && t < 1 - 1e-6) return true;
  }
  return false;
}

function timing(run) {
  const durations = [];
  for (let i = 0; i < 125; i++) {
    const now = performance.now();
    run();
    if (i >= 25) durations.push(performance.now() - now);
  }
  durations.sort((a, b) => a - b);
  return [durations[49], durations[94]].map(value => +value.toFixed(3));
}

async function profile() {
  const reader = createSurfaceReader();
  const ctx = { THREE, settings: { quality: 'high' } };
  for (const dam of CENTRO_DAMS) {
    const [e, n] = zonePoint(dam, damPoint(dam, dam.length * dam.toe, 22, 0));
    const { tile, original, fitted } = await reader.tileAt(e, n);
    const terrainEdits = original.reduce((count, mesh, i) => {
      if (mesh.key !== 'gnd.terrain') return count;
      for (let j = 1; j < mesh.positions.length; j += 3) {
        count += Number(mesh.positions[j] !== fitted[i].positions[j]);
      }
      return count;
    }, 0);
    const removedWater = original.reduce((count, mesh, i) =>
      count + (mesh.indices.length - fitted[i].indices.length) / 3, 0);
    const fitMs = timing(() => original.forEach(mesh => adjust(dam, tile, mesh)));
    const build = tier => disposeLandmark(createLandmark(dam.id, ctx, tier));
    const modelMs = timing(() => build());
    const middleMs = timing(() => build(1));
    console.log(JSON.stringify({ id: dam.id, tile: `0/0/${tile.x}/${tile.y}`,
      terrainEdits, removedWater, fitMs, modelMs, middleMs }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--timing')) await profile();
  else console.log(JSON.stringify(cameraDefinitions(), null, 2));
}
