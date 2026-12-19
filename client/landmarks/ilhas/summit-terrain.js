import { AREA, ROAD, SURF } from '../../../shared/enums.js';
import { project } from '../../../shared/geo.js';
import { hash32 } from '../../../shared/hash.js';
import { terrainSampler } from '../../ground/terrain.js';
import { entries } from './survey-registry.js';
import { layouts } from './survey-layouts.js';
import { createSummitMaterial } from './summit-material.js';

const summit = entries.find(({ id }) => id === 'piquinho');
const [east, north] = project(summit.zone, summit.lon, summit.lat);
const rockPaths = new Set(layouts.piquinho.rockPaths);
const MAX_DISTANCE = 460;

const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function noise(x, z, seed) {
  const i = Math.floor(x), j = Math.floor(z);
  const u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
  const sample = (a, b) => hash32(seed, a, b) / 4294967295;
  const a = sample(i, j) * (1 - u) + sample(i + 1, j) * u;
  const b = sample(i, j + 1) * (1 - u) + sample(i + 1, j + 1) * u;
  return a * (1 - v) + b * v;
}

function coneDistance(x, z) {
  const angle = Math.atan2(z, x);
  return Math.hypot(x, z) / (1 + 0.11 * Math.sin(3 * angle + 0.7) +
    0.075 * Math.sin(7 * angle) + 0.05 * Math.cos(11 * angle - 0.6));
}

/** Vertical relief on top of the published cone. The outer crater retains its DEM elevations. */
export function summitLift(x, z, height, peakM = summit.peakM) {
  const r = coneDistance(x, z);
  if (r >= 106) return 0;
  const ridges = noise(x / 15, z / 15, 1070491938);
  const blocks = noise(x / 5.3, z / 5.3, 6255638249);
  const exposed = Math.max(0, ridges * 2.45 + blocks * 0.95 - 0.74);
  const lift = exposed * (1 - smooth(61, 106, r)) * (0.32 + 0.68 * smooth(23, 53, r));
  return Math.min(lift, Math.max(0, peakM + 0.35 - height));
}

function summitWeight(x, z, h, nx, nz) {
  const cone = 1 - smooth(86, 128, coneDistance(x, z));
  if (cone === 1 || h < 2218 || h > 2280) return cone;
  // The pit crater opens around the cone to the west and south. Tint only
  // slopes that actually face its floor in the current DEM.
  const dx = x + 110, dz = z - 68;
  const r = Math.hypot(dx, dz);
  const inward = -(nx * dx + nz * dz) / Math.max(1, r);
  const shoulder = smooth(155, 215, r) * (1 - smooth(288, 345, r));
  const band = smooth(2218, 2230, h) * (1 - smooth(2258, 2280, h));
  return Math.max(cone, 0.54 * shoulder * band * smooth(0.13, 0.43, inward));
}

export function summitTileOffset(tile) {
  if (!tile || tile.zone !== summit.zone || tile.level !== 0 || !Number.isFinite(tile.size)) return;
  const x = tile.originX - east, z = north - tile.originY;
  const dx = Math.max(x, 0, -x - tile.size);
  const dz = Math.max(z - tile.size, 0, -z);
  if (Math.hypot(dx, dz) < MAX_DISTANCE) return [x, 0, z];
}

/** The baked codec aliases OSM surface=rock to SETT. Only retint batches with audited ways. */
export function hasSummitRockPaths(tile) {
  if (!summitTileOffset(tile) || !tile.roads?.length) return false;
  const paths = tile.roads.filter(road => road.cls < ROAD.RUNWAY || road.surface === SURF.SETT);
  return paths.length > 0 && paths.every(road => road.cls === ROAD.PATH && rockPaths.has(road.id)) &&
    !tile.areas?.some(area => [AREA.PIER, AREA.PLAZA, AREA.FOOTWAY_AREA].includes(area.cls));
}

/** Build the sculpted and feathered overlay from the live terrain's indexed faces. */
export function summitTerrainGeometry(THREE, source, offset) {
  const vertex = source.attributes.position.array;
  const normals = source.attributes.normal?.array;
  const index = source.index?.array;
  if (!normals || !index) return;
  const count = vertex.length / 3;
  const weights = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const p = i * 3;
    if (normals[p + 1] <= 0) continue;
    weights[i] = summitWeight(vertex[p] + offset[0], vertex[p + 2] + offset[2],
      vertex[p + 1], normals[p], normals[p + 2]);
  }
  const remap = new Int32Array(count).fill(-1);
  const positions = [], directions = [], mask = [], faces = [];

  function add(i) {
    if (remap[i] >= 0) return remap[i];
    const p = 3 * i;
    const x = vertex[p] + offset[0], y = vertex[p + 1], z = vertex[p + 2] + offset[2];
    const up = normals[p + 1];
    const nx = normals[p] - up * (summitLift(x + 1, z, y) - summitLift(x - 1, z, y)) * 0.5;
    const nz = normals[p + 2] - up * (summitLift(x, z + 1, y) - summitLift(x, z - 1, y)) * 0.5;
    const length = Math.hypot(nx, up, nz) || 1;
    remap[i] = mask.length;
    positions.push(vertex[p], y + summitLift(x, z, y), vertex[p + 2]);
    directions.push(nx / length, up / length, nz / length);
    mask.push(weights[i]);
    return remap[i];
  }

  for (let at = 0; at < index.length; at += 3) {
    const a = index[at], b = index[at + 1], c = index[at + 2];
    if (!(weights[a] || weights[b] || weights[c])) continue;
    const abx = vertex[b * 3] - vertex[a * 3], abz = vertex[b * 3 + 2] - vertex[a * 3 + 2];
    const acx = vertex[c * 3] - vertex[a * 3], acz = vertex[c * 3 + 2] - vertex[a * 3 + 2];
    if (abz * acx - abx * acz > 0) faces.push(add(a), add(b), add(c));
  }
  if (!faces.length) return;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(directions, 3));
  geometry.setAttribute('aSummitWeight', new THREE.Float32BufferAttribute(mask, 1));
  geometry.setIndex(new THREE.Uint32BufferAttribute(faces, 1));
  return geometry;
}

function surfaceHeight(geometry, x, z) {
  if (!geometry) return -Infinity;
  const p = geometry.attributes.position.array, indices = geometry.index.array;
  let height = -Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    if (x < Math.min(p[a], p[b], p[c]) || x > Math.max(p[a], p[b], p[c]) ||
        z < Math.min(p[a + 2], p[b + 2], p[c + 2]) || z > Math.max(p[a + 2], p[b + 2], p[c + 2])) continue;
    const px = x - p[a], pz = z - p[a + 2];
    const bx = p[b] - p[a], bz = p[b + 2] - p[a + 2], cx = p[c] - p[a], cz = p[c + 2] - p[a + 2];
    const determinant = bx * cz - bz * cx;
    const u = (px * cz - pz * cx) / determinant, v = (bx * pz - bz * px) / determinant;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) {
      height = Math.max(height, p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]));
    }
  }
  return height;
}

export function applySummitSurface(ctx, group, payload) {
  const offset = summitTileOffset(payload);
  if (!offset) return;
  const { THREE } = ctx;
  const terrain = group.children.find(child => child.userData.meshKey === 'gnd.terrain');
  const geometry = terrain && summitTerrainGeometry(THREE, terrain.geometry, offset);
  const rock = feathered => {
    const material = createSummitMaterial(ctx, offset, feathered);
    ctx.services.sky?.patchMaterial?.(material);
    return material;
  };
  let overlay;
  if (geometry) {
    overlay = new THREE.Mesh(geometry, rock(true));
    overlay.name = 'Piquinho lava surface';
    overlay.receiveShadow = true;
    group.add(overlay);
  }
  const root = group.children.find(child => child.userData.seatSummit);
  if (root && payload.terrain) {
    const sample = terrainSampler(payload);
    root.userData.seatSummit((x, z) => {
      const u = root.position.x + x, v = root.position.z + z;
      return Math.max(sample(u, -v), surfaceHeight(geometry, u, v));
    });
    root.traverse(object => {
      if (object.userData.furnasSteam) object.castShadow = false;
    });
  }
  const trail = payload.plugins?.['landmarks-ilhas']?.summitRockPaths
    ? group.children.find(child => child.userData.meshKey === 'gnd.sett') : undefined;
  const previous = trail?.material;
  const trailRock = trail && rock(false);
  if (trail) trail.material = trailRock;
  if (!overlay && !trail) return;
  return () => {
    if (trail && trail.material === trailRock) trail.material = previous;
    trailRock?.dispose();
    if (overlay) {
      group.remove(overlay);
      overlay.geometry.dispose();
      overlay.material.dispose();
    }
  };
}
