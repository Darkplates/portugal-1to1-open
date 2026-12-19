import { BF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { entries } from '../../client/landmarks/ilhas/w289-registry.js';
import { adapter } from '../landmarks/elevations.mjs';
import { THREE as islandFixture } from './three-fixture.mjs';

export const THREE = { ...adapter, ShaderMaterial: islandFixture.ShaderMaterial };
export const ctx = { THREE, settings: { quality: 'high' } };

export function frame(entry) {
  const [e, n] = project(entry.zone, entry.lon, entry.lat);
  const yaw = entry.rotationDeg * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
  return {
    e, n,
    world: (x, z) => [e + c * x - s * z, n - s * x - c * z],
    local: (x, y) => [c * (x - e) - s * (y - n), -s * (x - e) - c * (y - n)],
  };
}

const claims = new Map(entries.flatMap(entry => entry.osmIds.map(id => [id, entry.id])));
export function claimedTile(tile) {
  const buildings = tile.buildings.map(row => claims.has(row.id)
    ? { ...row, flags: row.flags | BF.LANDMARK, landmark: claims.get(row.id) } : row);
  return decodeTile(encodeTile({ ...tile, buildings }));
}

export function unclaimedTile(tile) {
  if (!tile.buildings.some(row => claims.has(row.id) && row.flags & BF.LANDMARK)) return tile;
  const buildings = tile.buildings.map(row => claims.has(row.id)
    ? { ...row, flags: row.flags & ~BF.LANDMARK, landmark: '' } : row);
  return decodeTile(encodeTile({ ...tile, buildings }));
}

export function trianglesOf(mesh, convert) {
  const { indices, positions } = mesh;
  function point(index) {
    const i = indices ? indices[index] * 3 : index * 3;
    return convert(positions[i], positions[i + 1], positions[i + 2]);
  }
  return Array.from({ length: (indices?.length ?? positions.length / 3) / 3 }, (_, i) =>
    [point(3 * i), point(3 * i + 1), point(3 * i + 2)]);
}

const subtract = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function hit(from, to, [a, b, c]) {
  const direction = subtract(to, from), ab = subtract(b, a), ac = subtract(c, a);
  const p = cross(direction, ac), det = dot(ab, p);
  if (Math.abs(det) < 1e-8) return Infinity;
  const t = subtract(from, a), u = dot(t, p) / det;
  if (u < -1e-7 || u > 1 + 1e-7) return Infinity;
  const q = cross(t, ab), v = dot(direction, q) / det;
  if (v < -1e-7 || u + v > 1 + 1e-7) return Infinity;
  const fraction = dot(ac, q) / det;
  return fraction > 1e-6 && fraction <= 1 + 1e-6 ? fraction : Infinity;
}
