import { project, unproject, tileOf, l2CellOf } from '../../shared/geo.js';
import { sampleTerrain, inPolygon } from '../../client/engine/collision.js';
import { buildAreas, buildRoads, buildTerrain } from '../../client/ground/build.js';
import { findTeleportSpot, teleportTileRequests } from '../../client/engine/teleport.js';
import { LANDMARKS } from '../../client/landmarks/sul/registry.js';
import { tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';

export const tiles = new URL('../../data/tiles-v10/', import.meta.url);
export const readTile = tileReader(tiles);
const ground = new Map();
const opts = { detail: 2, quality: 'high' };

export const views = [
  ['lagos-gil-eanes-w263-eye', 'praca-gil-eanes', [-8, 40], [-.5, 15, 4.5]],
  ['lagos-constituicao-w263-eye', 'estatua-de-gil-eanes', [6, 8], [0, 0, 1.8]],
  ['beja-loggia-w263-eye', 'misericordia-de-beja', [6, 27], [0, 10.1, 3.2]],
  ['beja-pelourinho-w263-eye', 'pelourinho-de-beja', [-9, -11], [0, 0, 2.7]],
  ['faro-bivar-w263-eye', 'coreto-manuel-bivar', [1, -17], [0, 0, 3.0]],
  ['faro-arco-w263-eye', 'arco-da-vila', [-3, -27], [-2, -7, 5.3]],
  ['tavira-camara-w263-eye', 'praca-da-republica-tavira', [1, 26], [-4, 8, 3.0]],
  ['tavira-jardim-w263-eye', 'jardim-do-coreto-tavira', [12, 4.5], [0, 0, 2.0]],
  ['tavira-gilao-w263-air', 'jardim-do-coreto-tavira', [47, 42], [31, 16, 1.7], 20],
  ['elvas-republica-w263-eye', 'praca-da-republica-elvas', [19, 3], [-16, 4, .5]],
  ['elvas-republica-w263-air', 'praca-da-republica-elvas', [-44, -3], [36, 5, 7.0], 90],
  ['elvas-se-w263-eye', 'se-de-elvas', [-55, 10], [-28.8, 5.65, 8.5]],
];

export function frame(id, x = 0, z = 0) {
  const entry = LANDMARKS.find(row => row.id === id);
  const [e, n] = project(0, entry.lon, entry.lat);
  const angle = entry.rotationDeg * Math.PI / 180;
  return [e + x * Math.cos(angle) - z * Math.sin(angle), n - x * Math.sin(angle) - z * Math.cos(angle)];
}

export function surfaceHeight({ positions, indices }, x, z) {
  let height = -Infinity;
  for (let i = 0; i < (indices?.length ?? positions.length / 3); i += 3) {
    const a = 3 * (indices?.[i] ?? i), b = 3 * (indices?.[i + 1] ?? i + 1), c = 3 * (indices?.[i + 2] ?? i + 2);
    const ax = positions[a], az = positions[a + 2];
    const bx = positions[b], bz = positions[b + 2], cx = positions[c], cz = positions[c + 2];
    if (x < Math.min(ax, bx, cx) || x > Math.max(ax, bx, cx) || z < Math.min(az, bz, cz) || z > Math.max(az, bz, cz)) continue;
    const ux = bx - ax, uz = bz - az, vx = cx - ax, vz = cz - az, determinant = ux * vz - uz * vx;
    if (Math.abs(determinant) < 1e-8) continue;
    const u = ((x - ax) * vz - (z - az) * vx) / determinant;
    const v = (ux * (z - az) - uz * (x - ax)) / determinant;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) {
      height = Math.max(height, (1 - u - v) * positions[a + 1] + u * positions[b + 1] + v * positions[c + 1]);
    }
  }
  return height;
}

function renderGround(e, n) {
  const tile = readTile(0, ...tileOf(0, e, n));
  if (!tile) throw new Error('Missing v10 camera tile');
  if (!ground.has(tile)) {
    const mesh = buildTerrain(tile, opts).meshes;
    const surfaces = [...mesh, ...buildRoads(tile, opts), ...buildAreas(tile, opts)];
    ground.set(tile, surfaces.filter(({ key }) => !/water|mark|lane/.test(key)));
  }
  const x = e - tile.originX, y = n - tile.originY;
  const heights = ground.get(tile).map(mesh => surfaceHeight(mesh, x, -y));
  return Math.max(sampleTerrain(tile.terrain, tile.size, x, y), ...heights);
}

function ringDistance(ring, holes, x, y) {
  if (inPolygon(ring, holes, x, y)) return 0;
  let distance = Infinity;
  for (const boundary of [ring, ...holes]) for (let i = 0; i < boundary.length; i += 2) {
    const j = (i + 2) % boundary.length;
    const ax = boundary[i], ay = boundary[i + 1], dx = boundary[j] - ax, dy = boundary[j + 1] - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    distance = Math.min(distance, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return distance;
}

function buildingClearance(e, n, h) {
  let clearance = Infinity;
  const [tx, ty] = tileOf(0, e, n);
  for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
    const tile = readTile(0, x, y);
    if (!tile) continue;
    for (const b of tile.buildings) {
      const vertical = Math.max(0, h - b.groundZ - b.height, b.baseZ - h);
      if (vertical > clearance) continue;
      clearance = Math.min(clearance, Math.hypot(vertical, ringDistance(b.ring, b.holes, e - tile.originX, n - tile.originY)));
    }
  }
  return clearance;
}

export function measureView([name, id, camera, target, lift = 1.74]) {
  const [lon, lat] = unproject(0, ...frame(id, ...camera)).map(n => +n.toFixed(8));
  const [e, n] = project(0, lon, lat);
  const groundM = renderGround(e, n), h = Math.ceil(100 * (groundM + lift)) / 100;
  const [te, tn] = frame(id, ...target);
  const [re, rn] = frame(id);
  const tile = readTile(0, ...tileOf(0, re, rn));
  const th = sampleTerrain(tile.terrain, tile.size, re - tile.originX, rn - tile.originY) + target[2];
  const yaw = +Math.atan2(e - te, tn - n).toFixed(4);
  const pitch = +Math.atan2(th - h, Math.hypot(te - e, tn - n)).toFixed(4);
  const place = { zone: 0, e, n };
  const nearby = teleportTileRequests(place, true).map(request => readTile(0, request.x, request.y)).filter(Boolean);
  const landing = findTeleportSpot(place, nearby, { exact: true, flightHeight: h });
  return { shot: { name, lat, lon, h, yaw, pitch, time: 15, mode: 'fly', wait: 25, date: '2026-06-21',
    weather: 'clear_nortada' }, groundM, clearance: buildingClearance(e, n, h), landing, origin: [e, n, h],
    targetDistance: Math.hypot(te - e, tn - n, th - h), cell: l2CellOf(e, n) };
}
