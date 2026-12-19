import { project } from '../../../shared/geo.js';
import { W274_PLANS } from './w274-plans.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function prepare(id, plan) {
  const [e, n] = project(0, plan.lon, plan.lat);
  const angle = plan.rotationDeg * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const site = { ...plan, id, e, n, c, s, halfWidth: plan.width / 2, base: plan.crest - plan.heightM };
  let length = 0;
  site.segments = plan.path.slice(1).map(([x, z], i) => {
    const [ax, az] = plan.path[i], span = Math.hypot(x - ax, z - az);
    const segment = { start: length, span, x: ax, z: az, dx: (x - ax) / span, dz: (z - az) / span };
    length += span;
    return segment;
  });
  site.length = length;
  site.arch = plan.archRange ?? [0, length];
  site.valley ??= (site.arch[0] + site.arch[1]) / 2;
  site.cutRun ??= 86;
  if (site.chamber) {
    const [[ax, az], [bx, bz]] = site.chamber;
    const span = Math.hypot(bx - ax, bz - az);
    const dx = (bx - ax) / span, dz = (bz - az) / span;
    const channel = { x: (ax + bx) / 2, z: (az + bz) / 2, dx, dz, span: site.lockLength, width: 12.1 };
    const crossing = [0, 0, 0];
    projectDam(site, channel.x, channel.z, crossing);
    const section = damSection(site, crossing[0]);
    const alignment = Math.max(.45, Math.abs(section.nz * dz + section.nx * dx));
    const half = (channel.width / 2 + 1.8) / alignment;
    site.lock = { ...channel, gap: [crossing[0] - half, crossing[0] + half] };
  }
  const bounds = site.path.map(([x, z]) => damWorld(site, x, z));
  const pad = site.cutRun + 32;
  site.bounds = [Math.min(...bounds.map(p => p[0])) - pad, Math.min(...bounds.map(p => p[1])) - pad,
    Math.max(...bounds.map(p => p[0])) + pad, Math.max(...bounds.map(p => p[1])) + pad];
  return site;
}

export const DAM_SITES = Object.freeze(Object.fromEntries(
  Object.entries(W274_PLANS).map(([id, plan]) => [id, prepare(id, plan)]),
));
const sites = Object.values(DAM_SITES);

export function damWorld({ e, n, c, s }, x, z) {
  return [e + x * c - z * s, n - x * s - z * c];
}

export function damSection(site, station) {
  const segments = site.segments;
  const i = segments.findIndex(({ start, span }) => station <= start + span + 1e-6);
  const { start, x, z, dx, dz } = segments[i < 0 ? segments.length - 1 : i];
  const next = segments[i + 1];
  const corner = next && Math.abs(next.start - station) < 1e-6;
  const tx = corner ? dx + next.dx : dx, tz = corner ? dz + next.dz : dz;
  const scale = 1 / Math.hypot(tx, tz);
  return { x: x + dx * (station - start), z: z + dz * (station - start), nx: -tz * scale, nz: tx * scale };
}

export function damStations(site, step, breaks = []) {
  const knots = [0, site.length, ...site.segments.map(segment => segment.start), ...breaks]
    .filter(station => station >= 0 && station <= site.length).sort((a, b) => a - b);
  const stations = [0];
  for (const end of knots) {
    const from = stations.at(-1), span = end - from;
    if (span < 1e-5) continue;
    const count = Math.ceil(span / step);
    for (let j = 1; j <= count; j++) stations.push(from + span * j / count);
  }
  return stations;
}

// Signed cross-crest distance, with an extrapolated station at each approach.
export function projectDam(site, x, z, result) {
  let best = Infinity;
  const { segments } = site;
  for (let i = 0; i < segments.length; i++) {
    const { start, span, x: ax, z: az, dx, dz } = segments[i];
    const ex = x - ax, ez = z - az, along = ex * dx + ez * dz;
    const t = clamp(along, 0, span);
    const distance = (ex - t * dx) ** 2 + (ez - t * dz) ** 2;
    if (distance >= best) continue;
    best = distance;
    const end = (i === 0 && along < 0) || (i === segments.length - 1 && along > span);
    result[0] = start + (end ? along : t);
    result[1] = ez * dx - ex * dz;
    result[2] = distance;
  }
  return result;
}

export function damFoot(site, station) {
  const [start, end] = site.arch;
  const reach = station < site.valley ? site.valley - start : end - site.valley;
  const u = clamp(Math.abs(station - site.valley) / Math.max(1, reach), 0, 1);
  if (site.gates) return lerp(site.base, site.crest - 4, u ** 7);
  if (site.archRange && (station < start || station > end)) {
    const edge = station < start ? start : end;
    const wing = Math.abs(station - edge) / Math.max(1, station < start ? start : site.length - end);
    return lerp(site.crest - 59, site.crest - 4, wing ** 1.35);
  }
  return lerp(site.base, site.crest - (site.archRange ? 59 : 4), u ** 1.6);
}

export function damsForTile(tile) {
  if (tile.zone !== 0 || tile.level !== 0) return [];
  const { originX: x, originY: y, size } = tile;
  return sites.filter(({ bounds: [left, south, right, north] }) =>
    x < right && x + size > left && y < north && y + size > south);
}

function surfaceHeight(site, station, offset, h, kind, x, z) {
  const past = Math.max(-station, station - site.length);
  const run = Math.abs(offset);
  if (kind === 'road') {
    const width = site.halfWidth;
    const blend = (1 - smooth(width + .75, width + 2.5, run)) * (1 - smooth(2, 32, past));
    // The true crest is the deck; the streamed road sits below it here and
    // meets the deck as the correction tapers across the approaches.
    return lerp(h, site.crest - .05, blend);
  }
  if (site.lock) {
    const { x: ax, z: az, dx, dz, span, width } = site.lock;
    const ex = x - ax, ez = z - az;
    const along = ex * dx + ez * dz;
    const across = Math.abs(ez * dx - ex * dz);
    // The sill opens onto a wider forebay. Fade into the river without
    // cutting the adjacent towpath or lowering the retained lock walls.
    const forebay = smooth(0, 24, -along - span / 2);
    const half = width / 2 + 14 * forebay;
    const blend = (1 - smooth(span / 2, span / 2 + 12, along)) *
      smooth(-span / 2 - 64, -span / 2 - 29, along) *
      (1 - smooth(half - .4, half + 4.5, across));
    if (blend > 0) h -= Math.max(0, h - site.tail + .65) * blend;
  }
  if (offset < -site.halfWidth - 5 || offset >= site.cutRun || station <= 0 || station >= site.length) return h;
  const [left, right] = site.arch;
  const span = right - left;
  const wing = station < left || station > right;
  const bed = Math.max(damFoot(site, station) + 1.3, site.tail - 1);
  const edge = Math.min(20, span / 7);
  const ends = smooth(0, edge, station) * smooth(0, edge, site.length - station);
  const relief = (1 - smooth(wing ? 11 : 29, wing ? 46 : site.cutRun, offset)) *
    smooth(-site.halfWidth - 5, site.halfWidth * .4, offset) * ends;
  const seat = lerp(bed, site.crest - .23, 1 - smooth(-site.halfWidth, site.halfWidth + 3, offset));
  return h - Math.max(0, h - seat) * relief;
}

// Skirts share the plan coordinates of the surface at a tile edge. Apply
// the same displacement down the column so the original seam depth stays.
function fitTerrainColumns(source, fitted) {
  const columns = new Map();
  for (let i = 0; i < source.length; i += 3) {
    if (source[i + 1] === fitted[i + 1]) continue;
    const x = source[i];
    if (!columns.has(x)) columns.set(x, new Map());
    columns.get(x).set(source[i + 2], i);
  }
  for (let i = 0; i < source.length; i += 3) {
    const line = columns.get(source[i]), z = source[i + 2], top = line?.get(z);
    if (top !== undefined && source[i + 1] > source[top + 1]) line.set(z, i);
  }
  for (let i = 0; i < source.length; i += 3) {
    const top = columns.get(source[i])?.get(source[i + 2]);
    if (top !== undefined && i !== top) fitted[i + 1] = source[i + 1] + fitted[top + 1] - source[top + 1];
  }
}

/** Regrade intersecting live meshes without changing the horizontal layout. */
export function fitDamSurface(site, tile, positions, kind) {
  const { c, s, e, n } = site;
  const [left, south, right, north] = site.bounds;
  const projection = [0, 0, 0];
  let output;
  for (let i = 0; i < positions.length; i += 3) {
    const east = tile.originX + positions[i], northing = tile.originY - positions[i + 2];
    if (east < left || east > right || northing < south || northing > north) continue;
    const x = (east - e) * c - (northing - n) * s, z = -(east - e) * s - (northing - n) * c;
    const h = positions[i + 1];
    const [station, offset, dist2] = projectDam(site, x, z, projection);
    if (dist2 > (site.cutRun + 10) ** 2 && !site.lock) continue;
    const height = surfaceHeight(site, station, offset, h, kind, x, z);
    if (Math.abs(height - h) <= 1e-4) continue;
    output ??= positions.slice();
    output[i + 1] = height;
  }
  if (output && kind === 'terrain') fitTerrainColumns(positions, output);
  return output ?? positions;
}

/** Drop DEM-draped water through the works and retain the flat reservoir meshes. */
export function damWaterIndices(site, tile, positions, indices) {
  const fitted = fitDamSurface(site, tile, positions, 'water');
  if (fitted === positions) return indices;
  let kept;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i] + 1, b = 3 * indices[i + 1] + 1, c = 3 * indices[i + 2] + 1;
    const high = Math.max(positions[a], positions[b], positions[c]), low = Math.min(positions[a], positions[b], positions[c]);
    if (high - low > .03 && Math.max(positions[a] - fitted[a], positions[b] - fitted[b], positions[c] - fitted[c]) > .8) {
      kept ??= Array.from(indices.subarray(0, i));
    } else if (kept) {
      kept.push(indices[i], indices[i + 1], indices[i + 2]);
    }
  }
  return kept ? indices.constructor.from(kept) : indices;
}

/** Correct clipped tailwater flats whose v10 area datum mixed both pools. */
export function fitDamWater(site, tile, positions) {
  const patch = site.tailwaterPatch;
  if (!patch) return positions;
  const { c, s, e, n } = site;
  const [left, near, right, far] = patch.bounds;
  let output;
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.abs(positions[i + 1] - patch.height) > .015) continue;
    const east = tile.originX + positions[i] - e, north = tile.originY - positions[i + 2] - n;
    const x = east * c - north * s, z = -east * s - north * c;
    if (x < left - .02 || x > right + .02 || z < near - .02 || z > far + .02) continue;
    output ??= positions.slice();
    output[i + 1] = site.tail + .02;
  }
  return output ?? positions;
}

/** Clip bridge undersides and railings within the replacement deck corridor. */
export function damKerbIndices(site, tile, positions, indices) {
  const { c, s, e, n } = site;
  const projection = [0, 0, 0];
  const inside = new Uint8Array(positions.length / 3);
  for (let i = 0; i < positions.length; i += 3) {
    const east = tile.originX + positions[i] - e, north = tile.originY - positions[i + 2] - n;
    const [station, offset] = projectDam(site, east * c - north * s, -east * s - north * c, projection);
    if (station > 3 && station < site.length - 3 && Math.abs(offset) < site.halfWidth + 3.2) inside[i / 3] = 1;
  }
  let kept;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (inside[a] && inside[b] && inside[c]) kept ??= Array.from(indices.subarray(0, i));
    else if (kept) kept.push(a, b, c);
  }
  return kept ? indices.constructor.from(kept) : indices;
}
