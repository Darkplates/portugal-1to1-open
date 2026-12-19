import * as ground from '../../client/ground/build.js';
import { W264_PLANS } from '../../client/landmarks/norte/w264-plans.js';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { surveyFrame } from '../../client/landmarks/norte/w249-survey.mjs';
import { project, unproject } from '../../shared/geo.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { heightAt } from './w249-evidence.mjs';

// Camera X/Z and target X/Y/Z use each landmark's survey frame.
const eyes = [
  ['viana-chafariz-eye', 'chafariz-praca-da-rainha', [-11, 14], [0, 2.8, 0]],
  ['viana-pacos-eye', 'antigos-pacos-viana', [8, 30], [0, 5.3, 4]],
  ['viana-varandas-eye', 'misericordia-de-viana', [31, 25], [7, 5.45, 24]],
  ['vila-real-camara-eye', 'camara-de-vila-real', [15, 47], [-3.7, 5.8, 15.8]],
  ['vila-real-se-eye', 'se-de-vila-real', [-4.7, 45], [.9, 6, 18.2]],
  ['vila-real-belfry-eye', 'se-de-vila-real', [27, -22], [8, 17.5, -18.5]],
  ['guimaraes-pacos-eye', 'antigos-pacos-guimaraes', [1, 21], [0, 5.6, 6.25]],
  ['guimaraes-oliveira-and-salado-eye', 'largo-da-oliveira', [1, 34], [0.6, 11.6, 17.7]],
];

export function ringPoints(ring) {
  return Array.from({ length: ring.length / 2 }, (_, i) => [ring[i * 2], ring[i * 2 + 1]]);
}

function segmentDistance([x, y], [a, b], [c, d]) {
  const u = c - a, v = d - b, length = u * u + v * v;
  const t = length ? Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / length)) : 0;
  return Math.hypot(x - a - t * u, y - b - t * v);
}

export function clearanceToBuildings(tiles, e, n) {
  const tile = tiles.tile(e, n);
  let clearance = Infinity;
  for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
    let adjacent;
    try { adjacent = tiles.tile(tile.originX + (dx + .5) * 512, tile.originY + (dy + .5) * 512); }
    catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    const point = [e - adjacent.originX, n - adjacent.originY];
    for (const item of adjacent.buildings) {
      const bands = [item.ring, ...item.holes].map(ringPoints);
      if (pointInPolygon(bands, ...point)) return 0;
      for (const ring of bands) for (let i = 0; i < ring.length; i++) {
        clearance = Math.min(clearance, segmentDistance(point, ring[i], ring[(i + 1) % ring.length]));
      }
    }
  }
  const fountain = W264_PLANS['chafariz-praca-da-rainha'];
  const [fe, fn] = project(0, fountain.lon, fountain.lat);
  return Math.min(clearance, Math.max(0, Math.hypot(e - fe, n - fn) - 3.05));
}

async function groundMeshes(tile) {
  const { zone, level, x, y } = tile;
  const payload = await buildTilePayload({ zone, level, x, y, key: `${zone}/${level}/${x}/${y}`,
    time: 15, quality: 'high' }, tile, { ground });
  return payload.meshes.filter(mesh => mesh.key.startsWith('gnd.'));
}

async function renderedGround(tiles, e, n, meshCache) {
  const tile = tiles.tile(e, n);
  if (!meshCache.has(tile)) meshCache.set(tile, await groundMeshes(tile));
  const x = e - tile.originX, z = tile.originY - n;
  let surface = -Infinity;
  for (const { positions, indices } of meshCache.get(tile)) for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    if (x < Math.min(positions[a], positions[b], positions[c]) || x > Math.max(positions[a], positions[b], positions[c]) ||
        z < Math.min(positions[a + 2], positions[b + 2], positions[c + 2]) ||
        z > Math.max(positions[a + 2], positions[b + 2], positions[c + 2])) continue;
    surface = Math.max(surface, heightAt(x, z, [a, b, c].map(j => positions.subarray(j, j + 3))));
  }
  if (!Number.isFinite(surface)) throw new Error('No v10 ground mesh under camera');
  return surface;
}

export async function cameraEvidence(tiles = tileReader()) {
  const meshCache = new Map();
  const rows = [];
  for (const [name, id, point, target] of eyes) {
    const site = W264_PLANS[id];
    const { world } = surveyFrame(site);
    const [lon, lat] = unproject(0, ...world(...point)).map(v => +v.toFixed(8));
    const [e, n] = project(0, lon, lat);
    const [te, tn] = world(target[0], target[2]);
    const surface = await renderedGround(tiles, e, n, meshCache);
    const h = Math.ceil((surface + 1.7) * 1000) / 1000;
    const distance = Math.hypot(e - te, n - tn);
    const camera = { name, lat, lon, h, yaw: +Math.atan2(e - te, tn - n).toFixed(4),
      pitch: +Math.atan2(site.groundM + target[1] - h, distance).toFixed(4),
      time: 15, wait: 35, mode: 'fly', date: '2026-06-21', weather: 'clear_nortada' };
    rows.push({ id, camera, point, target, distance, surface, clearance: clearanceToBuildings(tiles, e, n) });
  }
  return rows;
}
