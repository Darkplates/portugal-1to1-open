import { W273_SURVEY } from './w273-data.js';

const profiles = {
  'barragem-de-castelo-do-bode': {
    toe: .57, bed: 29, cut: [103, 210], batter: [70, 9], lean: 0, plantBase: 32, plantHeight: 16,
  },
  'barragem-da-aguieira': {
    toe: .51, bed: 60, cut: [110, 220], batter: [18, 12], lean: 5, plantBase: 62, plantHeight: 13,
    piers: [.38, .655],
  },
  'barragem-do-cabril': {
    toe: .57, bed: 174, cut: [110, 285], batter: [12, 9], lean: 18, plantBase: 178, plantHeight: 15,
    bankSpillways: true,
  },
};

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const PLANT_PAD = 8;
const PLANT_BLEND = 20;
const L0_SKIRT_DEPTH = 20;
const BODE_ACCESS = 'barragem-de-castelo-do-bode';
// Downstream OSM way 1364252461, in the surveyed dam's local frame.
// The crest road uses a different profile.
const BODE_ACCESS_KNOTS = [[-125, 17.13], [-100.67, 7.01], [-84.52, 2.45],
  [-55.37, -5.11], [-44.59, -9.65], [-41, -11.16]];

function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Use a single grade for the road and shoulders. They are triangulated
// independently, so cutting their original elevations leaves asphalt
// coplanar with the yard and lets the coarser terrain cover the bends.
function bodeAccessWeight(x, z) {
  if (x <= -125 || x >= -41 || z < -37 || z > 42) return 0;
  for (let i = 1; i < BODE_ACCESS_KNOTS.length; i++) {
    const [left, a] = BODE_ACCESS_KNOTS[i - 1], [right, b] = BODE_ACCESS_KNOTS[i];
    if (x > right) continue;
    const centre = a + (b - a) * (x - left) / (right - left);
    return (1 - smooth(8, 24, Math.abs(z - centre))) *
      smooth(-125, -95, x) * (1 - smooth(-44.59, -41, x));
  }
  return 0;
}

function bodeAccessGrade(dam, x) {
  return dam.plantBase + .15 + .259 * clamp(-x - 54, 0, 43.5);
}

// Keep the powerhouse floor at its surveyed local height. The valley cut
// alone can run several metres below it, or cover it where the cut feathers.
function plantPadWeight({ plantBounds, powerhouse }, x, z) {
  const [minX, minZ, maxX, maxZ] = plantBounds;
  if (x < minX - PLANT_BLEND || x > maxX + PLANT_BLEND ||
      z < minZ - PLANT_BLEND || z > maxZ + PLANT_BLEND) return 0;
  const ring = powerhouse[0];
  let inside = false, nearest = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[j], [c, d] = ring[i];
    if ((b > z) !== (d > z) && x < a + (c - a) * (z - b) / (d - b)) inside = !inside;
    const dx = c - a, dz = d - b, span = dx * dx + dz * dz;
    const t = span ? clamp(((x - a) * dx + (z - b) * dz) / span, 0, 1) : 0;
    nearest = Math.min(nearest, Math.hypot(x - a - t * dx, z - b - t * dz));
  }
  return inside ? 1 : 1 - smooth(PLANT_PAD, PLANT_BLEND, nearest);
}

function compileDam(id, survey) {
  const { path, downstream, origin, roadWidth, outline } = survey;
  const segments = [];
  for (let i = 1; i < path.length; i++) {
    const [s, x, z] = path[i - 1], [end, u, v] = path[i];
    const length = Math.hypot(u - x, v - z);
    if (length <= 0 || end <= s) continue;
    const tx = (u - x) / length, tz = (v - z) / length;
    segments.push({ s, x, z, end, length, tx, tz, nx: -tz * downstream, nz: tx * downstream });
  }
  const miter = (a, b) => {
    const scale = 1 + a.nx * b.nx + a.nz * b.nz;
    return scale > .5 ? [(a.nx + b.nx) / scale, (a.nz + b.nz) / scale] : [b.nx, b.nz];
  };
  for (const [i, segment] of segments.entries()) {
    segment.startNormal = miter(segments[i - 1] ?? segment, segment);
    segment.endNormal = miter(segment, segments[i + 1] ?? segment);
  }
  const reach = profiles[id].cut[1] + 8;
  const plant = survey.powerhouse[0];
  const plantX = plant.map(([x]) => x), plantZ = plant.map(([, z]) => z);
  const plantBounds = [Math.min(...plantX), Math.min(...plantZ), Math.max(...plantX), Math.max(...plantZ)];
  const points = [...path.map(([, x, z]) => [x, z]), ...outline, ...survey.spill.flat(), ...plant];
  const bounds = [
    origin[0] + Math.min(...points.map(([x]) => x)) - reach,
    origin[1] - Math.max(...points.map(([, z]) => z)) - reach,
    origin[0] + Math.max(...points.map(([x]) => x)) + reach,
    origin[1] - Math.min(...points.map(([, z]) => z)) + reach,
  ];
  return Object.freeze({ ...survey, ...profiles[id], id, segments, bounds, plantBounds, halfWidth: roadWidth / 2 + .65 });
}

export const CENTRO_DAMS = Object.freeze(Object.entries(W273_SURVEY).map(([id, survey]) => compileDam(id, survey)));
const byId = new Map(CENTRO_DAMS.map(dam => [dam.id, dam]));
const surfaceKinds = new Map([
  ['gnd.terrain', 'terrain'], ['fallback.terrain', 'terrain'],
  ['gnd.bank', 'bank'], ['gnd.calcada', 'bank'], ['gnd.sett', 'bank'],
  ['gnd.dirt', 'bank'], ['gnd.grass', 'bank'], ['gnd.sand', 'bank'], ['gnd.platform', 'bank'],
  ['gnd.asphalt', 'road'], ['gnd.kerb', 'road'], ['gnd.water', 'water'],
]);

export function damSurfaceKind(meshKey) {
  return surfaceKinds.get(meshKey);
}

export function centroDam(id) {
  return byId.get(id);
}

export function damForTile(tile) {
  if (tile?.level !== 0 || tile.zone !== 0) return undefined;
  const { originX, originY, size } = tile;
  return CENTRO_DAMS.find(({ bounds: [west, south, east, north] }) =>
    originX < east && originX + size > west && originY < north && originY + size > south);
}

export function damSection(dam, station) {
  const i = dam.segments.findIndex(({ end }) => station <= end + 1e-8);
  const segment = dam.segments[i] ?? dam.segments.at(-1);
  const { s, x, z, end, length, tx, tz, startNormal, endNormal } = segment;
  const f = (station - s) / (end - s), run = f * length;
  return [x + run * tx, z + run * tz, startNormal[0] + f * (endNormal[0] - startNormal[0]),
    startNormal[1] + f * (endNormal[1] - startNormal[1])];
}

export function damStations(dam, maxStep) {
  const breaks = [0, dam.toe * dam.length, dam.length, ...(dam.piers ?? []).map(f => f * dam.length)];
  const knots = [...new Set([...breaks, ...dam.segments.map(({ s }) => s)])]
    .filter(s => s >= 0 && s <= dam.length).sort((a, b) => a - b);
  const steps = [knots[0]];
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1], b = knots[i], count = Math.ceil((b - a) / maxStep);
    for (let j = 1; j < count; j++) steps.push(a + (b - a) * j / count);
    steps.push(b);
  }
  return steps;
}

// Place on the same station frame as the renderer and the terrain correction.
export function damPoint(dam, station, offset, height) {
  const [x, z, nx, nz] = damSection(dam, station);
  return [x + nx * offset, height, z + nz * offset];
}

function projectToDam(dam, x, z, result) {
  let best = Infinity;
  for (const { s, end, x: sx, z: sz, tx, tz, nx, nz, length } of dam.segments) {
    const dx = x - sx, dz = z - sz;
    const along = clamp(dx * tx + dz * tz, 0, length);
    const distance = (dx - along * tx) ** 2 + (dz - along * tz) ** 2;
    if (distance >= best) continue;
    best = distance;
    result[0] = s + (end - s) * along / length;
    result[1] = dx * nx + dz * nz;
    result[2] = distance;
  }
}

function endDistance(dam, station) {
  const t = station / dam.length;
  return Math.abs(t - dam.toe) / (t < dam.toe ? dam.toe : 1 - dam.toe);
}

export function damFoundation(dam, station) {
  const end = clamp(endDistance(dam, station), 0, 1);
  return dam.crest - dam.height + (dam.height - 4) * end ** 2.15;
}

// Where the dam is unmapped, fit the upstream lip to its reservoir boundary.
export function damShoreWidth(dam, station) {
  if (!dam.bankSpillways) return dam.halfWidth;
  const [x, z, nx, nz] = damSection(dam, station);
  let setback = Infinity;
  for (let i = 1; i < dam.outline.length; i++) {
    const [a, b] = dam.outline[i - 1], [c, d] = dam.outline[i];
    const ux = c - a, uz = d - b, dx = a - x, dz = b - z;
    const det = nz * ux - nx * uz;
    if (Math.abs(det) < 1e-8) continue;
    const f = (dz * nx - dx * nz) / det;
    const width = (dx * uz - dz * ux) / det;
    if (f >= 0 && f <= 1 && width >= dam.halfWidth - 1 && width <= dam.halfWidth + 3) {
      setback = Math.min(setback, width);
    }
  }
  return setback === Infinity ? dam.halfWidth : Math.max(dam.halfWidth, setback);
}

export function damFacePoint(dam, station, t, side) {
  const span = 1 - endDistance(dam, station) ** 2;
  const depth = 1 - t;
  const base = damFoundation(dam, station);
  const batter = dam.batter[side > 0 ? 0 : 1] * depth ** 1.55;
  const bow = dam.piers ? archBow(dam, station) * (.65 + .35 * t) : 0;
  const width = side > 0 ? dam.halfWidth : damShoreWidth(dam, station);
  const offset = side * (width + span * batter) - span * dam.lean * depth * t - bow;
  return damPoint(dam, station, offset, base + (dam.crest - base) * t);
}

export function archBow(dam, station) {
  if (!dam.piers) return 0;
  const t = station / dam.length;
  const [a, b] = dam.piers;
  const [left, right] = t < a ? [0, a] : t < b ? [a, b] : [b, 1];
  const f = (t - left) / (right - left);
  return 18 * 4 * f * (1 - f);
}

function cutWeight(dam, station, offset, distance2) {
  if (station <= 0 || station >= dam.length || offset <= -14 || offset >= dam.cut[1] ||
      distance2 > dam.cut[1] ** 2) return 0;
  return smooth(-14, -3, offset) * (1 - smooth(...dam.cut, offset)) *
    (1 - smooth(.83, 1, endDistance(dam, station)));
}

// Surface, breakline and skirt vertices at the same plan position move together.
function fitTerrainColumns(source, fitted, padWeight) {
  const columns = new Map();
  for (let i = 0; i < source.length; i += 3) {
    if (source[i + 1] === fitted[i + 1]) continue;
    const x = source[i], z = source[i + 2];
    if (!columns.has(x)) columns.set(x, new Map());
    columns.get(x).set(z, i);
  }
  for (let i = 0; i < source.length; i += 3) {
    const column = columns.get(source[i]), z = source[i + 2];
    const top = column?.get(z);
    if (top !== undefined && source[i + 1] > source[top + 1]) column.set(z, i);
  }
  for (let i = 0; i < source.length; i += 3) {
    const z = source[i + 2], top = columns.get(source[i])?.get(z);
    if (top !== undefined && top !== i) {
      const gap = source[i + 1] - source[top + 1];
      const weight = Math.abs(gap + L0_SKIRT_DEPTH) <= .0001 ? 0 : (padWeight?.(source[i], z) ?? 0);
      fitted[i + 1] = fitted[top + 1] + gap * (1 - weight);
    }
  }
}

/** Adjust live tile-local vertex heights and preserve untouched buffer identity. */
export function fitDamSurface(dam, tile, positions, kind, { fitPowerhouse = true } = {}) {
  const [west, south, east, north] = dam.bounds;
  const dx = tile.originX - dam.origin[0], dz = dam.origin[1] - tile.originY;
  const projected = [0, 0, 0];
  let fitted;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], z = positions[i + 2], h = positions[i + 1];
    const e = tile.originX + x, n = tile.originY - z;
    if (e <= west || e >= east || n <= south || n >= north) continue;
    projectToDam(dam, x + dx, z + dz, projected);
    const [station, offset, distance2] = projected;
    const overrun = Math.max(-station, station - dam.length, 0);
    const inRoad = distance2 <= (dam.halfWidth + 2) ** 2 && overrun < 42;
    let height = h;
    if (kind === 'road' && inRoad && h > dam.crest - 32) {
      // Keep the baked carriageway topology. The model's road caps it at the crest.
      height += (dam.crest - .08 - h) * (1 - smooth(0, 42, overrun));
    } else if (kind === 'water') {
      if (offset > dam.halfWidth && h > dam.bed + 2) {
        height -= (h - dam.bed) * cutWeight(dam, station, offset, distance2);
      }
    } else if (kind !== 'road' || offset > dam.halfWidth + 2) {
      const foundation = damFoundation(dam, station);
      const seat = Math.max(dam.bed - .8, foundation + 1.2);
      height -= Math.max(0, h - seat) * cutWeight(dam, station, offset, distance2);
      if (kind === 'terrain' && inRoad) {
        const shoulder = (1 - smooth(0, 11, Math.min(station, dam.length - station))) *
          (1 - smooth(0, 42, overrun)) * (1 - smooth(dam.halfWidth, dam.halfWidth + 2, Math.sqrt(distance2)));
        height += Math.max(0, dam.crest - .32 - height) * shoulder;
      }
    }
    if (fitPowerhouse && kind !== 'water' && (kind !== 'road' || !inRoad)) {
      const weight = plantPadWeight(dam, x + dx, z + dz);
      height += (dam.plantBase + .15 - height) * weight;
      if (dam.id === BODE_ACCESS) {
        const access = bodeAccessWeight(x + dx, z + dz);
        const lift = kind === 'road' ? .24 : 0;
        height += (bodeAccessGrade(dam, x + dx) + lift - height) * access;
      }
    }
    if (Math.abs(height - h) <= 1e-4) continue;
    fitted ??= positions.slice();
    fitted[i + 1] = height;
  }
  if (fitted && kind === 'terrain') fitTerrainColumns(positions, fitted, fitPowerhouse ? (x, z) => {
    // Keep the outside tile skirts, but remove interior river breaklines
    // within the dry plant yard. They otherwise preserve the old deep bed.
    if (x <= 1e-4 || x >= tile.size - 1e-4 || z >= -1e-4 || z <= -tile.size + 1e-4) return 0;
    return plantPadWeight(dam, x + dx, z + dz);
  } : null);
  return fitted ?? positions;
}

/** Drop short sloping water ribbons draped up the old dam face. */
export function damWaterIndices(dam, tile, positions, indices) {
  const projected = [0, 0, 0];
  const dx = tile.originX - dam.origin[0], dz = dam.origin[1] - tile.originY;
  let output, written = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    const high = Math.max(positions[a + 1], positions[b + 1], positions[c + 1]);
    const low = Math.min(positions[a + 1], positions[b + 1], positions[c + 1]);
    if (high - low > .03 && high > dam.bed + 2) {
      const x = (positions[a] + positions[b] + positions[c]) / 3 + dx;
      const z = (positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3 + dz;
      projectToDam(dam, x, z, projected);
      const [station, offset, distance2] = projected;
      if (offset > -3 && cutWeight(dam, station, offset, distance2) > .35) {
        output ??= indices.slice(0, indices.length);
        continue;
      }
    }
    if (output) {
      output[written] = indices[i];
      output[written + 1] = indices[i + 1];
      output[written + 2] = indices[i + 2];
    }
    written += 3;
  }
  return output ? output.slice(0, written) : indices;
}
