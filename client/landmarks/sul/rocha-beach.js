import { fitAlquevaNormals } from './alqueva-site.js';
import { rochaMouths, rochaLocalPoint, rochaTunnelFloor, rochaZonePoint } from './w287-rocha.js';

const approach = rochaMouths.map(({ x, z, direction: [dx, dz] }) => {
  const length = Math.hypot(dx, dz);
  return { x, z, dx: dx / length, dz: dz / length };
});

const [west, east] = rochaMouths;
const boreDx = east.x - west.x, boreDz = east.z - west.z;
const boreLength = Math.hypot(boreDx, boreDz);
const bounds = [[-77, -147], [-77, -22], [61, -147], [61, -22]].map(p => rochaZonePoint(...p));
const minE = Math.min(...bounds.map(p => p[0])), maxE = Math.max(...bounds.map(p => p[0]));
const minN = Math.min(...bounds.map(p => p[1])), maxN = Math.max(...bounds.map(p => p[1]));
const sandOffsets = new Map([
  ['gnd.terrain', -.035], ['fallback.terrain', -.035], ['gnd.sand', -.012],
]);
const buriedOffsets = new Map([
  ['gnd.platform', -.16], ['gnd.dirt', -.16], ['gnd.kerb', -.16], ['gnd.asphalt', -.16],
  ['landscape.cliff.calcarenite', -.18],
]);

const smooth = (lo, hi, value) => {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

// Landward edge of Praia da Senhora da Rocha (OSM 1249999772). The
// survey is rounded and stepped back from the steep ground above it.
const eastBeachToe = [[1, -94], [4, -101], [11, -109], [19, -111],
  [33, -119], [39, -128], [53, -139]];

function eastRampCut(x, z) {
  if (x <= 1 || x >= 53 || z >= -80) return 0;
  const i = eastBeachToe.findIndex(([e]) => e > x);
  const [a, u] = eastBeachToe[i - 1], [b, v] = eastBeachToe[i];
  const toe = u + (v - u) * (x - a) / (b - a);
  return smooth(1, 4, x) * (1 - smooth(38, 53, x)) * smooth(toe - 5, toe + 1, z);
}

function beachWeight(x, z) {
  let weight = 0;
  for (const { x: ax, z: az, dx, dz } of approach) {
    const u = x - ax, v = z - az;
    const d = u * dx + v * dz, side = Math.abs(u * dz - v * dx);
    if (d < -6 || d > 57 || side > 10) continue;
    weight = Math.max(weight, smooth(-6, -2, d) * (1 - smooth(43, 57, d)) *
      (1 - smooth(5.5, 10, side)));
  }
  return weight;
}

export function isRochaBeachTile({ zone, level, originX, originY, size }) {
  return zone === 0 && level === 0 && originX < maxE && originX + size > minE &&
    originY < maxN && originY + size > minN;
}

// Keep the Ground beach pigment and the existing tile topology. Seat the
// redundant platform, path and cliff facets just under the sand in the cut.
export function fitRochaBeach(tile, key, positions) {
  const surfaceOffset = sandOffsets.get(key);
  const offset = surfaceOffset ?? buriedOffsets.get(key);
  if (offset === undefined || !isRochaBeachTile(tile)) return positions;
  const h = rochaTunnelFloor + offset;
  const [ox, oz] = rochaLocalPoint(tile.originX, tile.originY);
  const [ex, ez] = rochaLocalPoint(tile.originX + 1, tile.originY);
  const c = ex - ox, s = oz - ez;
  let out;
  for (let i = 0; i < positions.length; i += 3) {
    const e = positions[i], south = positions[i + 2], y = positions[i + 1];
    const x = ox + e * c + south * s, z = oz - e * s + south * c;
    if (x < -77 || x > 61 || z < -147 || z > -22 || y < -4) continue;
    const level = beachWeight(x, z);
    const cut = key !== 'gnd.asphalt' && key !== 'gnd.kerb' && y > h ? eastRampCut(x, z) : 0;
    const weight = Math.max(level, cut);
    if (weight <= 0) continue;
    // The foreshore has support from terrain and sand. Lower overlays
    // only where needed so they never rise out of the shore bed.
    const target = surfaceOffset === undefined ? Math.min(h, y) : h;
    if (target === y) continue;
    out ??= positions.slice();
    out[i + 1] = y + (target - y) * weight;
  }
  return out ?? positions;
}

export function rochaBeachGround(x, z, terrain) {
  const u = x - west.x, v = z - west.z;
  const along = (u * boreDx + v * boreDz) / boreLength;
  const across = Math.abs(u * boreDz - v * boreDx) / boreLength;
  if (x > west.x && x < east.x && along > 0 && along < boreLength && across < .95) {
    return across <= .48 ? { h: rochaTunnelFloor, water: false } : { ...terrain, water: true };
  }
  const weight = beachWeight(x, z);
  if (weight >= .55) return { h: rochaTunnelFloor - .012, water: false };
  const cut = eastRampCut(x, z);
  if (cut < .55 || terrain.water || terrain.h <= rochaTunnelFloor) return undefined;
  const h = terrain.h + (rochaTunnelFloor - .012 - terrain.h) * cut;
  return { h, water: false };
}

// Landscape mounts its cliff job asynchronously. Observe geometry and
// attribute replacements on the two affected tiles, then fit each live
// version once. Work against the mesh key, including late cliff faces.
export function mountRochaBeach(THREE, group, tile) {
  const seen = new Map();
  function restore(mesh, record) {
    if (!record.adjusted) return;
    const { geometry, position, normal, adjusted, adjustedNormal } = record;
    const active = mesh.geometry;
    for (const target of new Set([geometry, active])) {
      const restorePosition = target.getAttribute('position') === adjusted;
      const restoreNormal = target.getAttribute('normal') === adjustedNormal;
      if (!restorePosition && !restoreNormal) continue;
      target.dispose();
      if (restorePosition) target.setAttribute('position', position);
      if (restoreNormal) target.setAttribute('normal', normal);
      target.boundingBox = target.boundingSphere = null;
    }
  }
  return {
    update() {
      for (const mesh of group.children) {
        const key = mesh.userData?.meshKey;
        if (!sandOffsets.has(key) && !buriedOffsets.has(key)) continue;
        const { geometry } = mesh;
        const previous = seen.get(mesh);
        if (previous && previous.geometry !== geometry) restore(mesh, previous);
        const position = geometry.getAttribute('position');
        if (previous?.geometry === geometry && (previous.adjusted ?? previous.position) === position) continue;
        if (previous?.geometry === geometry) restore(mesh, previous);
        const normal = geometry.getAttribute('normal');
        const record = { geometry, position, normal };
        seen.set(mesh, record);
        if (!position || !normal) continue;
        const positions = fitRochaBeach(tile, key, position.array);
        if (positions === position.array) continue;
        const indices = geometry.index?.array ?? Uint32Array.from({ length: position.count }, (_, i) => i);
        const normals = fitAlquevaNormals(position.array, positions, indices, normal.array);
        record.adjusted = new THREE.BufferAttribute(positions, 3);
        record.adjustedNormal = new THREE.BufferAttribute(normals, 3, normal.normalized);
        geometry.dispose();
        geometry.setAttribute('position', record.adjusted);
        geometry.setAttribute('normal', record.adjustedNormal);
        geometry.boundingBox = geometry.boundingSphere = null;
      }
    },
    dispose() {
      for (const [mesh, record] of seen) restore(mesh, record);
      seen.clear();
    },
  };
}
