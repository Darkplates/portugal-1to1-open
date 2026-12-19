import { project } from '../../../shared/geo.js';
import { SURVEY } from './survey-data.js';

const survey = SURVEY['barragem-de-alqueva'];
const [east, north] = project(0, survey.lon, survey.lat);
const angle = survey.yaw * Math.PI / 180;
const cos = Math.cos(angle), sin = Math.sin(angle);

export const ALQUEVA = Object.freeze({
  id: 'barragem-de-alqueva', line: 33092732, plant: 805120230,
  crest: 154, foundation: 58, halfLength: 229, halfWidth: 3.5,
});

const route = survey.parts.main.rings[0];
const stations = [0];
for (let i = 1; i < route.length; i++) {
  const [x, z] = route[i], [px, pz] = route[i - 1];
  stations.push(stations[i - 1] + Math.hypot(x - px, z - pz));
}
const datum = stations[18]; // Existing OSM anchor vertex at local (0, 0).
const alignment = route.map(([x, z], i) => [stations[i] - datum, x, z]);
const segments = alignment.slice(1).map(([s, x, z], i) => ({
  s: alignment[i][0], x: alignment[i][1], z: alignment[i][2],
  tx: (x - alignment[i][1]) / (s - alignment[i][0]),
  tz: (z - alignment[i][2]) / (s - alignment[i][0]),
  length: s - alignment[i][0],
})).filter(({ s, length }) => s < 290 && s + length > -290);

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function alquevaZonePoint(x, z) {
  return [east + x * cos - z * sin, north - x * sin - z * cos];
}

export function alquevaLocalPoint(e, n) {
  return [(e - east) * cos - (n - north) * sin, -(e - east) * sin - (n - north) * cos];
}

export function alquevaSection(station) {
  const segment = segments.find(({ s, length }) => station <= s + length) ?? segments.at(-1);
  const { s, x, z, tx, tz } = segment;
  const next = segments[segments.indexOf(segment) + 1];
  const atCorner = next && Math.abs(station - next.s) < 1e-6;
  const length = atCorner ? Math.hypot(tx + next.tx, tz + next.tz) : 1;
  return [
    x + (station - s) * tx, z + (station - s) * tz,
    atCorner ? -(tz + next.tz) / length : -tz,
    atCorner ? (tx + next.tx) / length : tx,
  ];
}

export function alquevaStations(maxStep, breaks = []) {
  const { halfLength } = ALQUEVA;
  const knots = [-halfLength, ...alignment.map(([station]) => station), ...breaks, halfLength]
    .filter(station => station >= -halfLength && station <= halfLength).sort((a, b) => a - b);
  const steps = [knots[0]];
  for (let i = 1; i < knots.length; i++) {
    const length = knots[i] - knots[i - 1];
    const count = Math.ceil(length / maxStep);
    for (let j = 1; j <= count; j++) steps.push(knots[i - 1] + length * j / count);
  }
  return steps;
}

function projectToCrest(x, z, result) {
  let best = Infinity;
  for (const segment of segments) {
    const { s, x: sx, z: sz, tx, tz, length } = segment;
    const dx = x - sx, dz = z - sz;
    const along = clamp(dx * tx + dz * tz, 0, length);
    const distance = (dx - along * tx) ** 2 + (dz - along * tz) ** 2;
    if (distance >= best) continue;
    best = distance;
    result[0] = s + along;
    result[1] = dz * tx - dx * tz;
    result[2] = distance;
  }
}

export function alquevaFoundation(station) {
  return ALQUEVA.foundation + 87 * (Math.abs(station) / ALQUEVA.halfLength) ** 1.65;
}

// Draw a dry toe below the crest inside the former DEM ramp. Fade the cut
// into the original gorge and retain the high abutments and the upstream bed.
export function alquevaBed(station, downstream, height) {
  const offset = Math.abs(station);
  if (offset >= ALQUEVA.halfLength || downstream < -7 || downstream >= 84) return height;
  const seat = Math.max(70, alquevaFoundation(station) + 1.5);
  const cut = smooth(-7, -2, downstream) * (1 - smooth(25, 84, downstream)) *
    (1 - smooth(209, ALQUEVA.halfLength, offset));
  return height - Math.max(0, height - seat) * cut;
}

const corners = [[-281, -29], [-281, 215], [257, -29], [257, 215]]
  .map(([x, z]) => alquevaZonePoint(x, z));
const minE = Math.min(...corners.map(([e]) => e)), maxE = Math.max(...corners.map(([e]) => e));
const minN = Math.min(...corners.map(([, n]) => n)), maxN = Math.max(...corners.map(([, n]) => n));

export function isAlquevaTile(tile) {
  const { zone, level, originX, originY, size } = tile;
  return zone === 0 && level === 0 && originX < maxE && originX + size > minE &&
    originY < maxN && originY + size > minN;
}

// Duplicate plan coordinates form terrain skirts and vertical breaklines.
// Move each column by its top vertex's displacement to keep its full depth.
function moveTerrainColumns(positions, fitted) {
  const columns = new Map();
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i + 1] === fitted[i + 1]) continue;
    const x = positions[i], z = positions[i + 2];
    if (!columns.has(x)) columns.set(x, new Map());
    const row = columns.get(x), top = row.get(z);
    if (top === undefined || positions[i + 1] > positions[top + 1]) row.set(z, i);
  }
  for (let i = 0; i < positions.length; i += 3) {
    const row = columns.get(positions[i]), z = positions[i + 2], top = row?.get(z);
    if (top !== undefined && positions[i + 1] > positions[top + 1]) row.set(z, i);
  }
  for (let i = 0; i < positions.length; i += 3) {
    const top = columns.get(positions[i])?.get(positions[i + 2]);
    if (top === undefined || i === top) continue;
    fitted[i + 1] = positions[i + 1] + (fitted[top + 1] - positions[top + 1]);
  }
}

/**
 * Adapt the live tile-local vertex buffer. Preserve untouched buffer identity
 * and packed attributes, including lake masks and road material weights.
 */
export function fitAlquevaSurface(tile, positions, kind) {
  if (!isAlquevaTile(tile)) return positions;
  const [ox, oz] = alquevaLocalPoint(tile.originX, tile.originY);
  const projected = [0, 0, 0];
  let output;
  for (let i = 0; i < positions.length; i += 3) {
    const e = positions[i], z = positions[i + 2], h = positions[i + 1];
    const x = ox + e * cos + z * sin;
    const localZ = oz - e * sin + z * cos;
    if (x < -278 || x > 255 || localZ < -29 || localZ > 215) continue;
    projectToCrest(x, localZ, projected);
    const [station, offset, distance2] = projected;
    const distance = Math.abs(station), halfLength = ALQUEVA.halfLength;
    let height = h;
    if (kind === 'terrain') {
      height = alquevaBed(station, offset, h);
      const shoulder = smooth(halfLength - 7, halfLength, distance) *
        (1 - smooth(4, 14, Math.sqrt(distance2)));
      const approach = 1 - smooth(halfLength, halfLength + 45, distance);
      height += Math.max(0, ALQUEVA.crest - .20 - height) * shoulder * approach;
    } else if (kind === 'road' && distance2 <= 6.5 ** 2) {
      // Ground uses the whole primary way, including both approaches. Seat
      // only the crest segment and taper the height correction at each end.
      const blend = 1 - smooth(halfLength, halfLength + 45, distance);
      height += (ALQUEVA.crest + .055 - h) * blend;
    } else if (kind === 'water' || (kind === 'bank' && offset >= -2)) {
      height = alquevaBed(station, offset, h);
    }
    if (Math.abs(height - h) < 1e-4) continue;
    output ??= positions.slice();
    output[i + 1] = height;
  }
  if (output && kind === 'terrain') moveTerrainColumns(positions, output);
  return output ?? positions;
}

/** Rebuild the normals of moved vertices without accumulating into packed bytes. */
export function fitAlquevaNormals(before, after, indices, source) {
  const changed = new Uint8Array(after.length / 3);
  for (let i = 0; i < changed.length; i++) changed[i] = Number(before[3 * i + 1] !== after[3 * i + 1]);
  const sum = new Float64Array(after.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (!(changed[a] || changed[b] || changed[c])) continue;
    const p = 3 * a, q = 3 * b, r = 3 * c;
    const ux = after[q] - after[p], uy = after[q + 1] - after[p + 1], uz = after[q + 2] - after[p + 2];
    const vx = after[r] - after[p], vy = after[r + 1] - after[p + 1], vz = after[r + 2] - after[p + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (let j = i; j < i + 3; j++) {
      const k = 3 * indices[j];
      sum[k] += x;
      sum[k + 1] += y;
      sum[k + 2] += z;
    }
  }
  const normals = source.slice();
  const packed = normals instanceof Int8Array;
  for (let i = 0; i < changed.length; i++) {
    if (!changed[i]) continue;
    const p = i * 3, x = sum[p], y = sum[p + 1], z = sum[p + 2];
    const length = Math.hypot(x, y, z);
    if (!(length > 1e-8 && Number.isFinite(length))) {
      // Replaced raster vertices can be present without an incident face.
      const sourceLength = Math.hypot(source[p], source[p + 1], source[p + 2]);
      if (sourceLength > 0 && Number.isFinite(sourceLength)) continue;
      normals[p] = normals[p + 2] = 0;
      normals[p + 1] = packed ? 127 : 1;
      continue;
    }
    const dot = x * source[p] + y * source[p + 1] + z * source[p + 2];
    const scale = (dot < 0 ? -1 : 1) * (packed ? 127 : 1) / length;
    normals[p] = packed ? Math.round(x * scale) : x * scale;
    normals[p + 1] = packed ? Math.round(y * scale) : y * scale;
    normals[p + 2] = packed ? Math.round(z * scale) : z * scale;
  }
  return normals;
}

/** Strip the DEM-draped water ribbons crossing the cut, keeping flat water areas. */
export function alquevaWaterIndices(tile, positions, indices) {
  const fitted = fitAlquevaSurface(tile, positions, 'water');
  if (fitted === positions) return indices;
  const kept = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i] + 1, b = 3 * indices[i + 1] + 1, c = 3 * indices[i + 2] + 1;
    const high = Math.max(positions[a], positions[b], positions[c]);
    const low = Math.min(positions[a], positions[b], positions[c]);
    if (high - low > .015 &&
        Math.max(positions[a] - fitted[a], positions[b] - fitted[b], positions[c] - fitted[c]) > .8) continue;
    kept.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  return kept.length === indices.length ? indices : indices.constructor.from(kept);
}
