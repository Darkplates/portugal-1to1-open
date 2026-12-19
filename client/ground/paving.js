import { AREA, STYLE, SURF, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { groundNoise, smoothstep } from './noise.js';
import { calcadaPattern, pavingName, PAVING } from './styles.js';

export const PAVING_MOTIF = Object.freeze({
  SCALE: 12, CHEQUER: 13, DIAGONAL_BANDS: 14, ROSETTE: 15, PLAIN: 16, COMERCIO: 17, SEAFRONT_WAVES: 18,
  LIMESTONE_NOSING: 19, WAVES: 16, // Deprecated name of the generic Lisbon slot, now shaded as plain.
  SOUTHERN_SQUARE: 20, GRANITE_ROWS: 21, GRANITE_FANS: 22,
  BOCAGE: 23, ELVAS: 24, AVEIRO_BRIDGE: 25, VIANA: 26,
});
export const ROSSIO_WAVE = Object.freeze({ wavelength: 10, bandPeriod: 4.65, amplitude: 1.674, duty: 0.47 });
const COMERCIO_INLAY = Object.freeze({ period: 18, width: 0.42, turn: 0.7071068 });

// Projected metres, following the footprint and axes of the v7 OSM plazas.
// The named records also cover area meshes already built with only a regional style.
const SQUARES = [
  { zone: ZONE.MAINLAND, ids: [1317749306, 697238492], names: ['rossio', 'praca do rossio', 'praca dom pedro iv',
    'praca de dom pedro iv', 'praca d pedro iv'], motif: PAVING.ROSSIO,
    centre: [-87518, -105486], axis: [0.953, 0.303], half: [43, 92] },
  { zone: ZONE.MAINLAND, ids: [97306179], names: ['praca luis de camoes', 'largo de camoes', 'largo luis de camoes'],
    motif: PAVING.CAMOES, centre: [-87876, -105836], axis: [0.989, -0.148], half: [29, 17] },
  { zone: ZONE.MADEIRA, ids: [167023099], names: ['largo da restauracao'], motif: PAVING_MOTIF.ROSETTE,
    centre: [-10318, -22448], axis: [0.97, 0.243], half: [13, 11] },
  { zone: ZONE.MADEIRA, ids: [137453100, 137503906], names: ['placa central da avenida arriaga'],
    motif: PAVING_MOTIF.SCALE, centre: [-10352, -22444], axis: [0.936, 0.352], half: [143, 13] },
  { zone: ZONE.MADEIRA, ids: [166855688], names: ['adro da se'], motif: PAVING_MOTIF.CHEQUER,
    centre: [-10165, -22373], axis: [0.873, 0.488], half: [27, 21] },
  { zone: ZONE.AZORES_E, ids: [126832410, 88562193, 26711222], names: ['praca goncalo velho cabral', 'portas da cidade'],
    motif: PAVING_MOTIF.DIAGONAL_BANDS, centre: [-23649, 21049], axis: [0.8, 0.6], half: [11.8, 26.4] },
  { zone: ZONE.AZORES_C, ids: [234771884], names: ['praca velha'], motif: PAVING.RESTAURADORES,
    centre: [68011, 948], axis: [1, 0], half: [23, 15] },
  { zone: ZONE.MAINLAND, ids: [677181958, -9423812, 189781497, 902191547],
    names: ['praca do comercio', 'terreiro do paco', 'cais das colunas'], motif: PAVING_MOTIF.COMERCIO,
    centre: [-87274.3, -106182.3], axis: [0.95882, 0.28402], half: [96, 148] },
  { zone: ZONE.MAINLAND, ids: [-17787144], names: [], motif: PAVING_MOTIF.BOCAGE, legacy: false,
    centre: [-66252, -126741], axis: [0.977, 0.213], half: [50, 80] },
  { zone: ZONE.MAINLAND, ids: [1157887866], names: [], motif: PAVING_MOTIF.ELVAS, legacy: false,
    centre: [84129, -87002], axis: [0.8660254, 0.5], half: [43, 35] },
  { zone: ZONE.MAINLAND, ids: [-15917864, 1257577543], names: [], motif: PAVING_MOTIF.AVEIRO_BRIDGE, legacy: false,
    centre: [-44032.06, 108175.84], axis: [0.997, -0.077], half: [27, 28] },
  { zone: ZONE.MAINLAND, ids: [1097840527, 1098378804], names: [], motif: PAVING_MOTIF.VIANA, legacy: false,
    centre: [-57863, 225147], axis: [0.425, 0.905], half: [82, 26] },
];

const ZONE_ORIGINS = {
  [ZONE.MAINLAND]: SQUARES[0].centre,
  [ZONE.MADEIRA]: SQUARES[2].centre,
  [ZONE.AZORES_C]: SQUARES[6].centre,
  [ZONE.AZORES_E]: SQUARES[5].centre,
};
// The municipal plans show planted centres and unornamented hardscape here.
const PLAIN_SQUARE_IDS = new Set([-15475187, 1488897967]);
const SQUARE_BY_ID = new Map(SQUARES.flatMap(site => site.ids.map(id => [id, site])));
const SQUARE_BY_NAME = new Map(SQUARES.flatMap(site => site.names.map(name => [name, site])));
const CENTRO_SETT_SQUARES = new Set([551287241]); // Largo da Devesa, on the Beira Baixa style boundary.
const TOMAR_LANDMARK_PLAZA = 1353712023;
const SOUTHERN_STYLES = new Set([STYLE.ALENTEJO_WHITE, STYLE.EVORA_HISTORIC, STYLE.ALGARVE]);
const FAN_STYLES = new Set([STYLE.MINHO_GRANITE, STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN,
  STYLE.TRAS_OS_MONTES, STYLE.BEIRA_GRANITE]);

function namedSquare(zone, name) {
  const site = SQUARE_BY_NAME.get(name);
  if (site && site.zone === zone) return site;
}

/** Resolve a mapped way or plaza before falling back to the existing regional style. */
export function selectPavingPattern(zone, feature, region) {
  const byId = SQUARE_BY_ID.get(feature.id);
  if (byId && byId.zone === zone) return byId.motif;
  if (zone === ZONE.MAINLAND && CENTRO_SETT_SQUARES.has(feature.id)) return PAVING_MOTIF.GRANITE_ROWS;
  const name = zone !== ZONE.MAINLAND || region?.lisbon !== false ? pavingName(feature.name) : '';
  const byName = namedSquare(zone, name);
  if (byName) return byName.motif;
  if (zone === ZONE.MAINLAND && PLAIN_SQUARE_IDS.has(feature.id)) return PAVING_MOTIF.PLAIN;
  const regional = calcadaPattern(feature, region, name);
  if (regional !== region?.calcada) return regional;
  // Porto's ordinary granite already uses a plain sett field. Keep it
  // joined to the original street setts and the Cubo's granite apron.
  if (regional === PAVING.GRANITE && feature.surface !== SURF.CALCADA &&
      (region.style === STYLE.PORTO_HISTORIC || region.style === STYLE.PORTO_MODERN)) return regional;
  const outer = feature.rings?.[0];
  if (outer?.length >= 6 && outer.length % 2 === 0) {
    let twiceArea = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0, j = outer.length - 2; i < outer.length; j = i, i += 2) {
      const x = outer[i], y = outer[i + 1];
      twiceArea += outer[j] * y - x * outer[j + 1];
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    if (Math.min(maxX - minX, maxY - minY) >= 12) {
      if (Math.abs(twiceArea) >= 1000) {
        if (zone >= ZONE.AZORES_W) return PAVING_MOTIF.DIAGONAL_BANDS;
        if (zone === ZONE.MADEIRA) return PAVING_MOTIF.CHEQUER;
        if (region?.lisbon) return PAVING_MOTIF.PLAIN;
      }
      if (zone === ZONE.MAINLAND && region?.lisbon === false && Math.abs(twiceArea) >= 1000) {
        if (SOUTHERN_STYLES.has(region.style)) return PAVING_MOTIF.SOUTHERN_SQUARE;
        return FAN_STYLES.has(region.style) ? PAVING_MOTIF.GRANITE_FANS : PAVING_MOTIF.GRANITE_ROWS;
      }
    }
  }
  return regional === PAVING.GRANITE && feature.surface === SURF.CALCADA ? PAVING.DIAGONAL : regional;
}

export function hasSquareBorder(pattern, id) {
  // Tomar's surveyed paving draws on the Ground faces with no ribbon
  // metadata. Its overlay already supplies the finished square pattern.
  if (id === TOMAR_LANDMARK_PLAZA) return false;
  return pattern === PAVING_MOTIF.PLAIN ||
    (pattern >= PAVING_MOTIF.SOUTHERN_SQUARE && pattern <= PAVING_MOTIF.GRANITE_FANS) ||
    pattern === PAVING_MOTIF.VIANA;
}

export function isRegionalSquarePattern(pattern) {
  return pattern >= PAVING_MOTIF.SOUTHERN_SQUARE && pattern <= PAVING_MOTIF.VIANA;
}

export function isPavedSquare(zone, area, region) {
  // Baking maps highway=pedestrian polygons and place=square to PLAZA.
  if (area.cls === AREA.PLAZA) return true;
  if (area.cls !== AREA.FOOTWAY_AREA) return false;
  const byId = SQUARE_BY_ID.get(area.id);
  const mapped = byId && byId.zone === zone ? byId :
    zone !== ZONE.MAINLAND || region?.lisbon !== false ? namedSquare(zone, pavingName(area.name)) : undefined;
  // The mapped central plaza already controls road clipping at Comércio.
  return mapped !== undefined && mapped.motif !== PAVING_MOTIF.COMERCIO;
}

/** Match the mask used by the shared material for legacy polygon buffers. */
export function pavingSquareAt(zone, e, n) {
  return SQUARES.find(({ zone: siteZone, centre, axis: [ax, ay], half }) => {
    const x = e - centre[0], y = n - centre[1];
    return siteZone === zone && Math.abs(x * ax + y * ay) < half[0] && Math.abs(y * ax - x * ay) < half[1];
  })?.motif;
}

const DETAIL_START = 0.20;
const DETAIL_END = 0.50;
const STONE_PITCH = 0.0625;

/** Source geometry is clipped into tiles, but retains the original feature ID. */
export function hasLimestoneFan(id, side = 0) {
  return Number.isSafeInteger(id) && id !== 0 && hash32(id, side) % 12 < 5;
}
const CUBE_PERIOD = 49152;
const CUBE_WARP_SCALE = 1 / 16;
const CUBE_WARP_AMOUNT = 2.4;
const CUBE_AXIS_TURN = 1 / 8;
const CUBE_CENTRE_JITTER = 0.62;
const CUBE_MAX_SLOPE = 0.225; // 1.5 times the warp frequency and displacement.
const CUBE_FADE_START = 0.25;
const CUBE_JOINT_CONTRAST = 0.117;
const CUBE_TONE_CONTRAST = 0.050;
const CUBE_MEAN_COVERAGE = 0.82;
const PEBBLE_LUMINANCE = 0.03;
const TAU = 2 * Math.PI;
const fract = value => value - Math.floor(value);

/** Contrast remaining at a footprint of periodsPerPixel cycles per pixel. */
export function pavingVisibility(periodsPerPixel) {
  return 1 - smoothstep(DETAIL_START, DETAIL_END, periodsPerPixel);
}

/** CPU reference for the GLSL periodic box filter. Phases and footprints are in cycles. */
export function filteredBand(phase, duty, footprint) {
  const width = Math.max(0.001, Math.min(1, footprint));
  const integral = t => Math.floor(t) * duty + Math.min(t - Math.floor(t), duty);
  const centre = phase - Math.floor(phase) + 0.5 * duty;
  const coverage = (integral(centre + 0.5 * width) - integral(centre - 0.5 * width)) / width;
  const fade = Math.max(0, Math.min(1, (width - 0.45) / 0.55));
  return coverage + (duty - coverage) * fade * fade * (3 - 2 * fade);
}

/** Coverage of the lioz diagonals in the square's metre frame. */
export function comercioLiozCoverage(x, y, dx, dy) {
  const { period, width, turn } = COMERCIO_INLAY;
  const duty = width / period;
  const band = (phase, footprint) =>
    duty + (filteredBand(phase, duty, footprint) - duty) * pavingVisibility(footprint);
  const a = band((x + y) * turn / period, (Math.abs(dx[0] + dx[1]) + Math.abs(dy[0] + dy[1])) * turn / period);
  const b = band((y - x) * turn / period, (Math.abs(dx[1] - dx[0]) + Math.abs(dy[1] - dy[0])) * turn / period);
  return a + b - a * b;
}

/**
 * Collect metre distances for a generic square's border bands. The two
 * components share the ribbon attribute. A negative x marks area vertices.
 */
const BORDER_REACH = 8, BORDER_BIN_SIZE = 8, BORDER_SEGMENT_SIZE = 5;
const BORDER_BIN_REACH_SQ = (BORDER_REACH + Math.SQRT2 * BORDER_BIN_SIZE / 2 + 1e-8) ** 2;
let borderHeads = new Int32Array(0);
let borderLinks = new Int32Array(0);
let borderSegments = new Float64Array(0);

export function writePavingBorder(edges, positions, first, end, outer, size) {
  // Baked rings and their clipped vertices use tile-local coordinates.
  // Keep the sparse fallback for callers providing rings outside the tile.
  const stride = Math.floor(size / BORDER_BIN_SIZE) + 3;
  if (!(stride >= 3 && stride <= 130)) return writeSparseBorder(edges, positions, first, end, outer, size);
  for (let i = 0; i < outer.length; i++) {
    if (!(outer[i] >= 0 && outer[i] <= size)) return writeSparseBorder(edges, positions, first, end, outer, size);
  }
  const binCount = stride * stride, segmentCount = outer.length / 2 * BORDER_SEGMENT_SIZE;
  if (borderHeads.length < binCount) borderHeads = new Int32Array(binCount);
  else borderHeads.fill(0, 0, binCount);
  if (borderSegments.length < segmentCount) borderSegments = new Float64Array(segmentCount);
  let link = 2, segment = 0;
  for (let i = 0, j = outer.length - 2; i < outer.length; j = i, i += 2) {
    const ax = outer[j], ay = outer[j + 1], bx = outer[i], by = outer[i + 1];
    const dx = bx - ax, dy = by - ay, lengthSq = dx * dx + dy * dy;
    if (!lengthSq || (ax === bx && (ax === 0 || ax === size)) || (ay === by && (ay === 0 || ay === size))) continue;
    const west = Math.floor(Math.min(ax, bx) / BORDER_BIN_SIZE);
    const east = Math.floor(Math.max(ax, bx) / BORDER_BIN_SIZE) + 2;
    const south = Math.floor(Math.min(ay, by) / BORDER_BIN_SIZE);
    const north = Math.floor(Math.max(ay, by) / BORDER_BIN_SIZE) + 2;
    borderSegments[segment] = ax;
    borderSegments[segment + 1] = ay;
    borderSegments[segment + 2] = dx;
    borderSegments[segment + 3] = dy;
    borderSegments[segment + 4] = lengthSq;
    const needed = link + (east - west + 1) * (north - south + 1) * 2;
    if (borderLinks.length < needed) {
      const enlarged = new Int32Array(Math.max(needed, 2 * borderLinks.length));
      enlarged.set(borderLinks);
      borderLinks = enlarged;
    }
    for (let y = south; y <= north; y++) {
      const v = (y - 0.5) * BORDER_BIN_SIZE - ay;
      for (let x = west; x <= east; x++) {
        const u = (x - 0.5) * BORDER_BIN_SIZE - ax;
        // A bin is irrelevant if even its centre is beyond the reach plus
        // the distance to its furthest corner.
        const t = Math.min(1, Math.max(0, (u * dx + v * dy) / lengthSq));
        if ((u - t * dx) ** 2 + (v - t * dy) ** 2 > BORDER_BIN_REACH_SQ) continue;
        const bin = y * stride + x;
        borderLinks[link] = segment;
        borderLinks[link + 1] = borderHeads[bin];
        borderHeads[bin] = link;
        link += 2;
      }
    }
    segment += BORDER_SEGMENT_SIZE;
  }
  const segments = borderSegments, links = borderLinks, heads = borderHeads;
  for (let i = first; i < end; i++) {
    const x = positions[i * 3], y = -positions[i * 3 + 2];
    const column = Math.floor(x / BORDER_BIN_SIZE) + 1, row = Math.floor(y / BORDER_BIN_SIZE) + 1;
    let distanceSq = BORDER_REACH * BORDER_REACH;
    for (let j = heads[row * stride + column]; j; j = links[j + 1]) {
      const at = links[j];
      const dx = segments[at + 2], dy = segments[at + 3];
      let u = x - segments[at], v = y - segments[at + 1];
      const projection = u * dx + v * dy, lengthSq = segments[at + 4];
      if (projection >= lengthSq) {
        u -= dx;
        v -= dy;
      } else if (projection > 0) {
        const t = projection / lengthSq;
        u -= t * dx;
        v -= t * dy;
      }
      const squared = u * u + v * v;
      if (squared < distanceSq) distanceSq = squared;
    }
    edges[i * 2] = -1 - Math.sqrt(distanceSq);
  }
}

function writeSparseBorder(edges, positions, first, end, outer, size) {
  const reach = 8, binSize = 16, bins = new Map();
  for (let i = 0, j = outer.length - 2; i < outer.length; j = i, i += 2) {
    const ax = outer[j], ay = outer[j + 1], bx = outer[i], by = outer[i + 1];
    const dx = bx - ax, dy = by - ay, lengthSq = dx * dx + dy * dy;
    // Clip edges are shared by adjacent tile fragments.
    if (!lengthSq || (ax === bx && (ax === 0 || ax === size)) || (ay === by && (ay === 0 || ay === size))) continue;
    const segment = { ax, ay, dx, dy, lengthSq };
    const west = Math.floor((Math.min(ax, bx) - reach) / binSize);
    const east = Math.floor((Math.max(ax, bx) + reach) / binSize);
    const south = Math.floor((Math.min(ay, by) - reach) / binSize);
    const north = Math.floor((Math.max(ay, by) + reach) / binSize);
    for (let y = south; y <= north; y++) for (let x = west; x <= east; x++) {
      const key = y * 65536 + x;
      let bin = bins.get(key);
      if (!bin) bins.set(key, bin = []);
      bin.push(segment);
    }
  }
  for (let i = first; i < end; i++) {
    const x = positions[i * 3], y = -positions[i * 3 + 2];
    const bin = bins.get(Math.floor(y / binSize) * 65536 + Math.floor(x / binSize));
    let distanceSq = reach * reach;
    if (bin) for (const { ax, ay, dx, dy, lengthSq } of bin) {
      const u = x - ax, v = y - ay;
      const t = Math.min(1, Math.max(0, (u * dx + v * dy) / lengthSq));
      distanceSq = Math.min(distanceSq, (u - t * dx) ** 2 + (v - t * dy) ** 2);
    }
    edges[i * 2] = -1 - Math.sqrt(distanceSq);
  }
}

/** Coverage of the dark band in Rossio's across-square and along-square frame. */
export function rossioBandCoverage(x, y, dx, dy) {
  const { wavelength, bandPeriod, amplitude, duty } = ROSSIO_WAVE;
  const swing = x * TAU / wavelength;
  const slope = amplitude * TAU / wavelength * Math.cos(swing);
  const horizontal = Math.abs(dx[1] + slope * dx[0]) / bandPeriod;
  const vertical = Math.abs(dy[1] + slope * dy[0]) / bandPeriod;
  const phase = (y + amplitude * Math.sin(swing)) / bandPeriod;
  const contrast = pavingVisibility(Math.max(horizontal + vertical, (Math.abs(dx[0]) + Math.abs(dy[0])) / wavelength));
  const offset = Math.abs(phase - Math.floor(phase + 0.5));
  const major = Math.max(horizontal, vertical, 0.001) * 0.5;
  const minor = Math.max(0.000001, Math.min(horizontal, vertical) * 0.5);
  const edgeCoverage = distance => {
    const magnitude = Math.abs(distance);
    const tail = Math.max(0, major + minor - magnitude);
    const coverage = magnitude <= major - minor ? 0.5 + magnitude / (2 * major) :
      1 - tail * tail / (8 * major * minor);
    return distance < 0 ? 1 - coverage : coverage;
  };
  return duty + (edgeCoverage(duty * 0.5 - offset) - edgeCoverage(-duty * 0.5 - offset) - duty) * contrast;
}

// The staggered lattice has periods (1, 0) and (1/2, 1). Its reciprocal
// modes are (m, n - m/2). Each retained cosine is faded at its own footprint.
const rectangleCoefficient = (frequency, width) => frequency === 0 ? width :
  Math.sin(Math.PI * frequency * width) / (Math.PI * frequency);
const rectangleMode = (kx, ky, width, height) =>
  rectangleCoefficient(kx, width) * rectangleCoefficient(ky, height);
const stoneModes = [
  [0, 1], [0, 2], [0, 3], [1, -2.5], [1, -1.5], [1, -0.5], [1, 0.5], [1, 1.5], [1, 2.5],
  [2, -2], [2, -1], [2, 0], [2, 1], [2, 2], [3, -1.5], [3, -0.5], [3, 0.5], [3, 1.5],
].map(([kx, ky]) => {
  const taper = 2 * (1 - smoothstep(1.0, 4.0, Math.hypot(kx, ky)));
  const pebble = rectangleMode(kx, ky, 0.92, 0.64) + rectangleMode(kx, ky, 0.64, 0.92) -
    rectangleMode(kx, ky, 0.64, 0.64);
  return { kx, ky, pebble: pebble * taper };
});

/** Linear-light mainland stone detail. Coordinates and axis-aligned footprints are in stone pitches. */
export function pavingCubeDetail(x, y, pixelX, pixelY) {
  return pavingProjectedCubeDetail(x, y, [pixelX, 0], [0, pixelY]);
}

function cubeSeed(x, y) {
  const wrapped = value => value - CUBE_PERIOD * Math.floor(value / CUBE_PERIOD);
  let seed = Math.imul(wrapped(x), 0x9e3779b1) ^ Math.imul(wrapped(y), 0x85ebca77) ^ 0x2c1b3c6d;
  seed = Math.imul(seed ^ (seed >>> 16), 0x7feb352d);
  seed = Math.imul(seed ^ (seed >>> 15), 0x846ca68b);
  return seed ^ (seed >>> 16);
}

/** The same detail with both screen-space derivative vectors in stone pitches. */
export function pavingProjectedCubeDetail(x, y, dx, dy) {
  const px = Math.abs(dx[0] - CUBE_AXIS_TURN * dx[1]) + Math.abs(dy[0] - CUBE_AXIS_TURN * dy[1]);
  const py = Math.abs(dx[1] + CUBE_AXIS_TURN * dx[0]) + Math.abs(dy[1] + CUBE_AXIS_TURN * dy[0]);
  const visibility = 1 - smoothstep(CUBE_FADE_START, DETAIL_END, Math.max(px, py));
  if (visibility <= 0) return 0;
  [x, y] = [CUBE_PERIOD * fract((x - CUBE_AXIS_TURN * y) / CUBE_PERIOD),
    CUBE_PERIOD * fract((y + CUBE_AXIS_TURN * x) / CUBE_PERIOD)];
  const u = x * CUBE_WARP_SCALE, v = y * CUBE_WARP_SCALE;
  const period = CUBE_PERIOD * CUBE_WARP_SCALE;
  const column = Math.floor(x), row = Math.floor(y);
  x = fract(x) + CUBE_WARP_AMOUNT * (groundNoise(u + 13, v + 41, period) - 0.5);
  y = fract(y) + CUBE_WARP_AMOUNT * (groundNoise(u + 71, v + 5, period) - 0.5);
  const shiftX = Math.floor(x), shiftY = Math.floor(y);
  x -= shiftX;
  y -= shiftY;
  let best = Infinity, next = Infinity, tone = 0, nextTone = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const seed = cubeSeed(column + shiftX + i, row + shiftY + j);
    const a = (seed & 255) / 255, b = ((seed >>> 8) & 255) / 255;
    const turn = 0.44 * (((seed >>> 16) & 255) / 255 - 0.5);
    const size = ((seed >>> 24) & 255) / 255 - 0.5;
    const dx = x - i - 0.5 - CUBE_CENTRE_JITTER * (a - 0.5);
    const dy = y - j - 0.5 - CUBE_CENTRE_JITTER * (b - 0.5);
    const qx = dx - turn * dy, qy = dy + turn * dx;
    const distance = 0.74 * Math.max(Math.abs(qx), Math.abs(qy)) + 0.26 * Math.sqrt(qx * qx + qy * qy) - 0.16 * size;
    const pigment = CUBE_JOINT_CONTRAST + (a - b) * CUBE_TONE_CONTRAST * 0.5;
    if (distance < best) {
      next = best;
      nextTone = tone;
      best = distance;
      tone = pigment;
    } else if (distance < next) {
      next = distance;
      nextTone = pigment;
    }
  }
  const width = Math.max(0.018, (1 + 2 * CUBE_MAX_SLOPE) * (px + py));
  const gap = next - best;
  const face = 1 - Math.max(0, Math.min(gap + width / 2, 0.062) - Math.max(gap - width / 2, -0.062)) / width;
  const pigment = tone + 0.5 * (nextTone - tone) * (1 - smoothstep(0, width, gap));
  return (face * pigment - CUBE_MEAN_COVERAGE * CUBE_JOINT_CONTRAST) * visibility;
}

export const FILTER_GLSL = /* glsl */ `
float groundBandIntegral(float t, float duty) {
  return floor(t) * duty + min(fract(t), duty);
}
float groundBand(float phase, float duty, float footprint) {
  float width = clamp(footprint, 0.001, 1.0);
  float centre = fract(phase) + 0.5 * duty;
  float covered = (groundBandIntegral(centre + 0.5 * width, duty) -
    groundBandIntegral(centre - 0.5 * width, duty)) / width;
  return mix(covered, duty, smoothstep(0.45, 1.0, width));
}
float groundInterval(float value, float lo, float hi, float footprint) {
  float width = max(0.001, footprint);
  float halfPixel = 0.5 * width;
  return max(0.0, min(value + halfPixel, hi) - max(value - halfPixel, lo)) / width;
}
`;

export const STONE_GLSL = /* glsl */ `
// Both paving ribbons and the adjacent road sample the same granite grid.
// Rounded edges, a dark bed joint and a lighter arris resolve independently.
vec3 coursedGranite(vec2 metres, vec2 pixel) {
  vec2 stepM = vec2(0.195, 0.135);
  vec2 q = metres / stepM;
  q.x += 0.5 * mod(floor(q.y), 2.0);
  vec2 cell = floor(q);
  vec2 face = (0.5 - abs(fract(q) - 0.5)) * stepM;
  float edge = min(face.x, face.y);
  float aa = max(0.001, max(pixel.x, pixel.y));
  float detail = 1.0 - smoothstep(0.036, 0.15, aa);
  float joint = 1.0 - smoothstep(0.004 - aa*0.5, 0.009 + aa*0.5, edge);
  float arris = groundInterval(edge, 0.009, 0.017, aa);
  float cut = groundHash(cell);
  float faceTone = (0.69 + 0.56*cut) * (1.0 - 0.83*joint + 0.26*arris);
  float mineral = groundFilteredNoise(metres*0.57);
  float damp = smoothstep(165000.0,198000.0,metres.y) * (1.0-smoothstep(-6000.0,29000.0,metres.x));
  vec3 colour = mix(vec3(0.318,0.304,0.284),vec3(0.211,0.217,0.222),damp);
  vec3 granite = colour * (0.68 + 0.65*mineral) * mix(0.83,faceTone,detail);

  return granite;
}

float pavingStone(vec2 metres, float spacing, float footprint, float roundness) {
  float visibility = 1.0 - smoothstep(0.23, 0.85, footprint / spacing);
  if (visibility <= 0.0) return 0.945;
  vec2 p = metres / spacing;
  p.x += mod(floor(p.y), 2.0) * 0.5;
  vec2 box = abs(fract(p) - 0.5);
  float edge = mix(max(box.x, box.y), length(box) * 0.94, roundness);
  float seam = smoothstep(0.385, 0.49 + 0.28 * footprint / spacing, edge);
  float tone = 0.86 + groundHash(floor(p)) * 0.28 - seam * 0.34;
  return mix(0.945, tone, visibility);
}
`;

const glslNumber = n => Number.isInteger(n) ? `${n}.0` : String(n);
const glslVec = values => `vec2(${values.map(glslNumber).join(', ')})`;
const defaultPattern = `pattern < 0.5 || pattern == 6.0 || (pattern >= 8.0 && pattern <= 11.0) ||
      pattern == ${PAVING_MOTIF.PLAIN}.0`;
const squareGLSL = SQUARES.map(({ zone, motif, centre, axis, half, legacy = true }) => {
  const origin = ZONE_ORIGINS[zone];
  const local = centre.map((value, i) => value - origin[i]);
  return `
  if (zone == ${glslNumber(zone)} && (${legacy ? `(!ribbon && (${defaultPattern})) || ` : ''}pattern == ${glslNumber(motif)})) {
    vec2 axis = ${glslVec(axis)};
    vec2 q = pavingAxes(metres - ${glslVec(local)}, axis);
    if (pattern == ${glslNumber(motif)} || all(lessThan(abs(q), ${glslVec(half)}))) {
      p = q;
      dx = pavingAxes(dx, axis);
      dy = pavingAxes(dy, axis);
      return ${glslNumber(motif)};
    }
  }`;
}).join('');

const stoneModeCoefficients = stoneModes.map(({ kx, ky, pebble }) => {
  const cube = 2 * (1 - smoothstep(1.0, 4.0, Math.hypot(kx, ky))) * rectangleMode(kx, ky, 0.88, 0.88);
  return { wave: glslVec([kx, ky]), cube: cube.toFixed(8), pebble: pebble.toFixed(8) };
});

const stoneModesGLSL = stoneModeCoefficients.map(({ wave, cube, pebble }) =>
  `  detail += mix(${cube}, ${pebble}, roundness) * pavingStoneMode(phase, dx, dy, ${wave});`).join('\n');

const terrainStoneModesGLSL = /* glsl */ `
  const vec4 modes[${stoneModeCoefficients.length}] = vec4[](
    ${stoneModeCoefficients.map(({ wave, cube, pebble }) => `vec4(${wave}, ${cube}, ${pebble})`).join(',\n    ')}
  );
  for (int mode = uGroundLoopStart; mode < ${stoneModeCoefficients.length}; ++mode) {
    vec4 band = modes[mode];
    detail += mix(band.z, band.w, roundness) * pavingStoneMode(phase, dx, dy, band.xy);
  }
`;

const CUBE_AXES_GLSL = /* glsl */ `
vec2 pavingCubeAxes(vec2 p) {
  return p + ${CUBE_AXIS_TURN} * vec2(-p.y, p.x);
}
`;

const PAVING_FILTER_GLSL = /* glsl */ `
float pavingContrast(float cycles) {
  return 1.0 - smoothstep(${DETAIL_START}, ${DETAIL_END}, cycles);
}
float pavingFootprint(vec2 gradient, vec2 dx, vec2 dy) {
  // Chain-rule fwidth, using the derivatives captured before motif selection.
  return abs(dot(gradient, dx)) + abs(dot(gradient, dy));
}
`;

const PAVING_MOTIFS_GLSL = /* glsl */ `
vec2 pavingAxes(vec2 p, vec2 axis) {
  return vec2(dot(p, axis), dot(p, vec2(-axis.y, axis.x)));
}
float pavingBand(float phase, float duty, float pixel, float cycles) {
  return mix(duty, groundBand(phase, duty, pixel), pavingContrast(cycles));
}
float pavingEdgeCoverage(float distance, float major, float minor) {
  // CDF of the sum of the two uniform pixel-axis displacements.
  float magnitude = abs(distance);
  float tail = max(0.0, major + minor - magnitude);
  float coverage = magnitude <= major - minor ? 0.5 + magnitude / (2.0 * major) :
    1.0 - tail * tail / (8.0 * major * minor);
  return distance < 0.0 ? 1.0 - coverage : coverage;
}
float pavingWaves(vec2 p, vec2 dx, vec2 dy, vec2 period, float amplitude, float duty) {
  float waveNumber = 6.2831853 / period.x;
  float swing = p.x * waveNumber;
  float phase = (p.y + amplitude * sin(swing)) / period.y;
  vec2 gradient = vec2(amplitude * waveNumber * cos(swing), 1.0) / period.y;
  vec2 spans = abs(vec2(dot(gradient, dx), dot(gradient, dy)));
  float swingSpan = (abs(dx.x) + abs(dy.x)) / period.x;
  float contrast = pavingContrast(max(spans.x + spans.y, swingSpan));
  float offset = abs(fract(phase + 0.5) - 0.5);
  float major = max(max(spans.x, spans.y), 0.001) * 0.5;
  float minor = max(0.000001, min(spans.x, spans.y) * 0.5);
  float coverage = pavingEdgeCoverage(0.5 * duty - offset, major, minor) -
    pavingEdgeCoverage(-0.5 * duty - offset, major, minor);
  return mix(duty, coverage, contrast);
}
float pavingScales(vec2 p, vec2 pixel) {
  vec2 q = p / vec2(0.78, 0.38);
  vec2 px = pixel / vec2(0.78, 0.38);
  float cycles = max(px.x, px.y * 0.5);
  float visibility = pavingContrast(cycles);
  if (visibility <= 0.0) return 0.13;
  float y = fract(q.y);
  float t = abs(fract(q.x + 0.5 * mod(floor(q.y), 2.0)) - 0.5) * 2.0;
  float arc = 1.0 - t * t;
  float next = 1.0 - (1.0 - t) * (1.0 - t);
  float dist = min(abs(y - arc), min(y + 1.0 - next, 1.0 + next - y));
  float width = px.y + 4.0 * px.x;
  return mix(0.13, groundInterval(dist, -0.068, 0.068, width), visibility);
}
float pavingRosette(vec2 centre, vec2 pixel) {
  float radius = length(centre);
  float px = max(pixel.x, pixel.y);
  if (radius > 2.1 + px) return 0.0;
  float angle = atan(centre.y, abs(centre.x) + 0.0001);
  float rim = 1.51 + 0.51 * cos(8.0 * angle);
  float outline = groundInterval(radius - rim, -0.085, 0.085, px * 2.0);
  float heart = groundInterval(radius, -0.3, 0.3, px);
  return max(heart, outline) * pavingContrast(px / 0.94);
}
vec3 comercioPaving(vec2 p, vec2 dx, vec2 dy) {
  // The field and curbside apron follow the plaza axis; the lioz crosses it diagonally.
  const vec2 diagonal = vec2(${COMERCIO_INLAY.turn});
  const float period = ${glslNumber(COMERCIO_INLAY.period)};
  const float duty = ${COMERCIO_INLAY.width} / period;
  vec2 q = pavingAxes(p, diagonal) / period;
  vec2 width = (abs(pavingAxes(dx, diagonal)) + abs(pavingAxes(dy, diagonal))) / period;
  float a = pavingBand(q.x, duty, width.x, width.x);
  float b = pavingBand(q.y, duty, width.y, width.y);
  vec2 pixel = abs(dx) + abs(dy);
  vec2 field = vec2(
    groundInterval(p.x, -62.0, 62.0, pixel.x),
    groundInterval(p.y, -69.0, 67.0, pixel.y)
  );
  float edge = min(62.0 - abs(p.x), min(p.y + 69.0, 67.0 - p.y));
  float frame = groundInterval(edge, 0.6, 1.0, max(pixel.x, pixel.y));
  float statue = groundInterval(length(p), 0.0, 8.5, max(pixel.x, pixel.y));
  float quay = groundInterval(p.y, -88.0, -69.0, pixel.y);
  float axis = groundInterval(p.x, -3.0, 3.0, pixel.x);
  return vec3(field.x * field.y, max(max(frame, statue), a + b - a * b), quay * axis);
}
`;

// Both the paving meshes and the terrain atlas use the same stone signal.
const PAVING_DETAIL_GLSL = /* glsl */ `
${CUBE_AXES_GLSL}
${PAVING_FILTER_GLSL}
float pavingStoneMode(vec2 phase, vec2 dx, vec2 dy, vec2 wave) {
  float span = pavingFootprint(wave, dx, dy);
  return pavingContrast(span) * cos(6.2831853 * dot(wave, phase));
}
float pavingPebbleDetail(vec2 metres, vec2 spacing, vec2 dx, vec2 dy, float roundness) {
  dx /= spacing;
  dy /= spacing;
  vec2 pixel = abs(dx) + abs(dy);
  float cellSpan = max(pixel.x, pixel.y);
  float visibility = 1.0 - smoothstep(0.15, 0.35, cellSpan);
  if (visibility <= 0.0) return 0.0;
  vec2 phase = fract(0.5 * metres / spacing) * 2.0 - 0.5;
  float detail = 0.0;
${stoneModesGLSL}
  return detail * ${PEBBLE_LUMINANCE} * visibility;
}
vec4 pavingCubeSeed(vec2 cell, float period) {
  uvec2 c = uvec2(mod(cell, period));
  uint seed = (c.x * 0x9e3779b1u) ^ (c.y * 0x85ebca77u) ^ 0x2c1b3c6du;
  seed = (seed ^ (seed >> 16u)) * 0x7feb352du;
  seed = (seed ^ (seed >> 15u)) * 0x846ca68bu;
  seed ^= seed >> 16u;
  return vec4(uvec4(seed, seed >> 8u, seed >> 16u, seed >> 24u) & uvec4(255u)) / 255.0;
}
float pavingLaidCubes(vec2 stone, vec2 tileOffset, vec2 pixel, float laid, float range2) {
  pixel = mat2(0.875, 0.5, 0.5, 0.875) * pixel;
  float span = max(pixel.x, pixel.y);
  float fade = (1.0 - smoothstep(0.30, 0.72, span)) * (1.0 - smoothstep(225.0, 625.0, range2));
  if (fade <= 0.0) return 0.0;
  // Keep the 6.25 cm courses in the same split world frame as named motifs.
  vec2 q = mat2(0.875, 0.5, -0.5, 0.875) * (stone + tileOffset);
  if (laid > 0.5) {
    float arc = sin(mod(q.x + q.y, 48.0) * 0.13089969);
    float irregular = groundNoise(q * 0.5 + 13.0, 3072.0) - 0.5;
    q.y += 0.30 * arc - 0.31 * irregular;
    float stagger = groundHash(vec2(mod(floor(q.y), 6144.0), 19.0)) - 0.5;
    q.x += 0.29 * stagger + 0.32 * irregular;
    pixel *= 1.26;
  }
  float a = groundBand(q.x, 0.084, pixel.x);
  float b = groundBand(q.y, 0.084, pixel.y);
  float joints = a + b - a * b;
  float chip = laid > 0.5 ? groundHash(mod(floor(q), 6144.0)) - 0.5 : 0.0;
  return fade * (0.036 * chip - 0.146 * (joints - 0.161));
}
`;

const HAND_CUT_GLSL = /* glsl */ `
vec2 groundStoneSurface = vec2(0.0);
vec4 pavingHandCut(vec2 stone, vec2 offset, vec2 pixel, float range2, float fan) {
  float span = max(pixel.x, pixel.y);
  float fade = (1.0 - smoothstep(0.28, 0.83, span)) * (1.0 - smoothstep(225.0, 625.0, range2));
  if (fade <= 0.0) return vec4(0.0);
  vec2 q = mat2(0.875, 0.5, -0.5, 0.875) * (stone + offset);
  float bend = groundNoise(q / 8.0, 3072.0) - 0.5;
  float run = mod(q.x, 24.0) - 12.0;
  q.y += 0.55 * bend + fan * (0.020 * run * run - 0.8);
  q.x += 0.42 * bend;
  vec2 cell = floor(q);
  q = fract(q);
  float best = 2.0;
  vec2 stoneMark = vec2(0.5);
  for (int j = -1; j <= 1; ++j) for (int i = -1; i <= 1; ++i) {
    vec2 neighbour = vec2(float(i), float(j));
    vec4 mark = pavingCubeSeed(cell + neighbour, 6144.0);
    vec2 d = q - neighbour - 0.5 - 0.24 * (mark.xy - 0.5);
    d.x -= 0.53 * (groundHash(vec2(mod(cell.y + neighbour.y, 6144.0), 19.0)) - 0.5);
    float turn = 0.46 * (mark.z - 0.5);
    vec2 rotated = vec2(d.x + turn * d.y, d.y - turn * d.x) * inversesqrt(1.0 + turn * turn);
    // Wider and narrower stones meet at their own cut sides. A rounded
    // corner retains a flat top and leaves open grit at four-way joins.
    vec2 halfSize = mix(vec2(0.395), vec2(0.553), mark.wz);
    vec2 edge = abs(rotated) - halfSize + 0.094;
    float distance = length(max(edge, 0.0)) + min(max(edge.x, edge.y), 0.0) - 0.094;
    if (distance < best) {
      best = distance;
      stoneMark = vec2(mark.x, groundHash(mod(cell + neighbour + vec2(57.0, 91.0), 6144.0)));
    }
  }
  float aa = max(0.016, span * 0.79);
  float face = (1.0 - smoothstep(-aa, aa, best)) * step(0.008, stoneMark.y);
  float top = smoothstep(0.0, 0.135, -best) * face;
  float dark = 1.0 - smoothstep(0.016, 0.041, stoneMark.y);
  return vec4(face, top * fade, mix(stoneMark.x, -0.52, dark), fade);
}
`;

const ROSSIO_CUBES_GLSL = /* glsl */ `
float pavingMainlandCubes(vec2 stone, vec2 tileOffset, vec2 pixel) {
  float visibility = 1.0 - smoothstep(${CUBE_FADE_START}, ${DETAIL_END}, max(pixel.x, pixel.y));
  if (visibility <= 0.0) return 0.0;
  const float period = ${glslNumber(CUBE_PERIOD)};
  // Keep the fractional stone coordinate small even on negative tiles and
  // when the tile's world phase is tens of thousands of stones from zero.
  vec2 anchor = mod(floor(stone) + tileOffset, period);
  stone = fract(stone);
  vec2 p = (anchor + stone) * ${CUBE_WARP_SCALE};
  const float warpPeriod = period * ${CUBE_WARP_SCALE};
  stone += ${CUBE_WARP_AMOUNT} * (vec2(groundNoise(p + vec2(13.0, 41.0), warpPeriod),
    groundNoise(p + vec2(71.0, 5.0), warpPeriod)) - 0.5);
  anchor += floor(stone);
  stone = fract(stone);
  float best = 4.0, next = 4.0, tone = 0.0, nextTone = 0.0;
  // Competing independently displaced, turned stones leave wandering joints.
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 neighbour = vec2(float(i), float(j));
    vec4 seed = pavingCubeSeed(anchor + neighbour, period) - 0.5;
    vec2 d = stone - neighbour - 0.5 - ${CUBE_CENTRE_JITTER} * seed.xy;
    vec2 q = d + 0.44 * seed.z * vec2(-d.y, d.x);
    float distance = 0.74 * max(abs(q.x), abs(q.y)) + 0.26 * length(q) - 0.16 * seed.w;
    float pigment = ${CUBE_JOINT_CONTRAST} + (seed.x - seed.y) * ${CUBE_TONE_CONTRAST} * 0.5;
    if (distance < best) {
      next = best;
      nextTone = tone;
      best = distance;
      tone = pigment;
    } else if (distance < next) {
      next = distance;
      nextTone = pigment;
    }
  }
  float width = max(0.018, (1.0 + 2.0 * ${CUBE_MAX_SLOPE}) * (pixel.x + pixel.y));
  float gap = next - best;
  float face = 1.0 - groundInterval(gap, -0.062, 0.062, width);
  float pigment = mix(tone, nextTone, 0.5 * (1.0 - smoothstep(0.0, width, gap)));
  return visibility * (face * pigment - ${CUBE_MEAN_COVERAGE} * ${CUBE_JOINT_CONTRAST});
}
`;

export const CALCADA_GLSL = /* glsl */ `
${PAVING_DETAIL_GLSL}${ROSSIO_CUBES_GLSL}${PAVING_MOTIFS_GLSL}${HAND_CUT_GLSL}
uniform float uPavingLaidDetail;
#ifdef GEOGRAPHIC_PAVING
uniform float uIslandPavingZone;
varying vec2 vPavingMetres, vPavingStones, vPavingEdges;
flat varying vec2 vPavingStoneOffset;
flat varying float vPavingFan;
float pavingSquare(float zone, float pattern, bool ribbon, vec2 metres,
    inout vec2 dx, inout vec2 dy, out vec2 p) {
  p = metres;
  ${squareGLSL}
  return pattern;
}
#endif

vec3 calcadaColour(vec3 pale, vec2 metres, float pattern, float range2) {
  // Style attributes are discrete but arrive via a perspective interpolator.
  pattern = floor(pattern + 0.5);
  float zone = 0.0;
  bool ribbon = false;
  float fan = 0.0;
  vec2 edges = vec2(0.0);
  vec2 stones = metres;
  vec2 stoneOffset = vec2(0.0);
  #ifdef GEOGRAPHIC_PAVING
    zone = uIslandPavingZone;
    metres = vPavingMetres;
    stones = vPavingStones;
    stoneOffset = vPavingStoneOffset;
    edges = vPavingEdges;
    fan = vPavingFan;
    ribbon = edges.x + edges.y > 0.0;
  #endif
  vec2 dx = dFdx(metres), dy = dFdy(metres);
  vec2 stoneDx = dFdx(stones), stoneDy = dFdy(stones);
  vec2 p = metres;
  vec2 edgePixel = fwidth(edges);
  float motif = pattern;
  #ifdef GEOGRAPHIC_PAVING
    motif = pavingSquare(zone, pattern, ribbon, metres, dx, dy, p);
  #endif
  vec2 pixel = abs(dx) + abs(dy);
  if (motif == ${PAVING_MOTIF.LIMESTONE_NOSING}.0) {
    return vec3(0.66, 0.61, 0.51) * pavingStone(stones, 0.12, max(pixel.x, pixel.y), 0.0);
  }
  if (motif == ${PAVING_MOTIF.COMERCIO}.0) {
    vec3 paving = comercioPaving(p, dx, dy);
    vec3 lioz = vec3(0.89, 0.854, 0.76);
    vec3 aggregate = vec3(0.42, 0.325, 0.221) * (0.86 + 0.29*groundFilteredNoise(metres*0.81));
    float grain = pavingStone(stones, 0.028, max(pixel.x, pixel.y), 1.0) - 0.945;
    // Retain the central aggregate and diagonal lioz. Only the perimeter
    // receives a dark-and-light running bond with a double stone trim.
    float rim = max(abs(p.x)-62.0,abs(p.y+1.0)-68.0);
    float footprint = max(pixel.x,pixel.y);
    float trim = max(groundInterval(rim,1.3,1.65,footprint),groundInterval(rim,2.4,2.57,footprint));
    float block = groundBand((p.x+p.y)/1.4,0.48,(pixel.x+pixel.y)/1.4);
    trim = max(trim,block*groundInterval(rim,1.65,2.4,footprint));
    vec3 apron = mix(vec3(0.77,0.74,0.655),vec3(0.042),trim)
      * pavingStone(stones,0.058,footprint,0.22);
    vec3 field = mix(aggregate * (1.0 + grain * 0.24), lioz, paving.y);
    return mix(mix(apron, lioz, paving.z), field, paving.x);
  }
  bool madeira = zone == ${ZONE.MADEIRA}.0 || pattern == ${PAVING.FUNCHAL}.0 || pattern == 9.0;
  bool azores = zone >= ${ZONE.AZORES_W}.0 || pattern == ${PAVING.BASALT}.0 || pattern == 10.0 || pattern == 11.0;
  bool pebble = madeira || azores;
  bool handCut = uPavingLaidDetail > 0.5 && !pebble && motif != ${PAVING.ROSSIO}.0 && motif != ${PAVING_MOTIF.ELVAS}.0;
  vec2 stoneFrame = pavingCubeAxes(stones / ${STONE_PITCH});
  vec2 stonePixel = (abs(pavingCubeAxes(stoneDx)) + abs(pavingCubeAxes(stoneDy))) / ${STONE_PITCH};
  float detail = pebble ? pavingPebbleDetail(stones, madeira ? vec2(0.04, 0.05) : vec2(0.05, 0.0625),
    stoneDx, stoneDy, madeira ? 0.95 : 0.68) * (1.0 - smoothstep(225.0, 625.0, range2)) :
    motif == ${PAVING.ROSSIO}.0 && uPavingLaidDetail > 0.5
      ? pavingMainlandCubes(stoneFrame, stoneOffset, stonePixel) * (1.0 - smoothstep(225.0, 625.0, range2))
      : handCut ? 0.0 : pavingLaidCubes(stoneFrame, stoneOffset, stonePixel, uPavingLaidDetail, range2);
  vec3 basalt = madeira ? vec3(0.041, 0.037, 0.034) : vec3(0.047, 0.045, 0.046);
  vec3 limestone = pebble ? vec3(0.84, 0.815, 0.755) : pale * vec3(1.11, 1.08, 1.025);
  // Keep the small stones, with broader variation in the mineral colour
  // still visible when individual joints are below the pixel footprint.
  float mineral = 0.80 + 0.39 * groundFilteredNoise(metres * 0.72);
  if (!pebble && motif == ${PAVING.DIAGONAL}.0)
    mineral = mix(0.995, mineral, 0.45) + 0.070 * (groundFilteredNoise(metres * 4.4) - 0.5);
  // The standard sidewalk ribbon is 1.60 m wide. A narrow, pale cut
  // arris belongs on the top of its existing raised wall, never across
  // the centre of a plaza or on the suppressed frontage edge.
  if (ribbon && motif != ${PAVING.GRANITE}.0 && abs(edges.x + edges.y - 1.60) < 0.005) {
    float rim = min(edges.x, edges.y);
    float footprint = max(edgePixel.x, edgePixel.y);
    float cap = groundInterval(rim, -0.02, 0.142, footprint);
    float lip = groundInterval(rim, 0.142, 0.158, footprint);
    if (cap + lip > 0.0 && footprint < 0.32) {
      vec3 slab = pebble ? vec3(0.39, 0.38, 0.36) : vec3(0.73, 0.686, 0.585);
      vec3 bed = pebble ? basalt : limestone;
      return mineral * mix(bed, slab, cap) * (1.0 - 0.6 * lip);
    }
  }
  float ink = madeira || azores ? 1.0 : 0.0;
  if (motif == ${PAVING_MOTIF.GRANITE_ROWS}.0 || motif == ${PAVING_MOTIF.GRANITE_FANS}.0 || motif == ${PAVING_MOTIF.VIANA}.0) {
    float footprint = max(pixel.x, pixel.y);
    vec2 stoneFrame = p;
    if (motif == ${PAVING_MOTIF.GRANITE_FANS}.0) {
      float fan = mod(floor(p.y / 1.65), 2.0) * 0.82;
      float arc = mod(p.x + fan, 1.64) - 0.82;
      stoneFrame.y += 0.35 * arc * arc;
    }
    float border = groundInterval(-edges.x - 1.0, 0.20, 0.46, edgePixel.x);
    vec3 granite = mix(vec3(0.36, 0.347, 0.322), vec3(0.25, 0.242, 0.225), border);
    float stone = pavingStone(stoneFrame, 0.135, 1.4 * footprint, 0.0);
    return granite * mineral * max(0.24, 0.945 + 1.65 * (stone - 0.945));
  }
  if (motif == ${PAVING_MOTIF.ELVAS}.0) {
    // Three lozenges meet at each cube corner. Minified pavers blend
    // toward their mean rather than leaving a high-contrast distant comb.
    const vec2 slant = vec2(0.5, 0.8660254);
    const float scale = 1.9;
    vec2 cell = vec2(p.x - p.y / 1.7320508, p.y / slant.y) / scale;
    vec2 q = fract(cell);
    vec3 ochre = vec3(0.38, 0.30, 0.21);
    float w = max(0.002, (pixel.x + pixel.y) / scale);
    float dark = smoothstep(-w, w, q.x + q.y - 1.0);
    float tanStone = smoothstep(-w, w, q.x - q.y);
    vec3 field = mix(mix(limestone, ochre, tanStone), basalt, dark);
    return mix((limestone + ochre + basalt) / 3.0, field, pavingContrast(w)) * 0.945 + vec3(detail);
  }
  if (motif == ${PAVING_MOTIF.BOCAGE}.0) {
    // Bowed ribbons fan out from the monument axis.
    float v = max(18.0, 34.0 + p.y);
    float phase = (p.x * 34.0 / v + 1.05 * sin(p.y * 0.19)) / 3.85;
    float slope = 34.0 / v;
    float width = (slope * pixel.x + (0.20 + abs(p.x * slope / v)) * pixel.y) / 3.85;
    ink = pavingBand(phase, 0.19, width, width);
  } else if (motif == ${PAVING_MOTIF.AVEIRO_BRIDGE}.0) {
    float course = length(p);
    float width = length(pixel);
    ink = 0.45 * max(groundInterval(course, 8.5, 8.86, width), groundInterval(course, 9.5, 9.78, width));
  } else if (motif == ${PAVING_MOTIF.SOUTHERN_SQUARE}.0) {
    float distance = -edges.x - 1.0;
    float course = max(groundInterval(distance, 0.19, 0.39, edgePixel.x),
      groundInterval(distance, 0.66, 0.77, edgePixel.x));
    // Keep the diamonds within the inner edge course so the main field
    // stays plain and the insets follow the corners and bends.
    vec2 phase = abs(fract(p / 3.25 + 0.5) - 0.5);
    float w = min(0.45, length(pixel) / 3.25 + 0.008);
    float diamond = (1.0 - smoothstep(0.17 - w, 0.17 + w, phase.x + phase.y)) * pavingContrast(w);
    ink = max(course, diamond * groundInterval(distance, 0.78, 1.8, edgePixel.x));
  } else if (motif == ${PAVING.ROSSIO}.0 || motif == ${PAVING_MOTIF.SEAFRONT_WAVES}.0) {
    if (motif == ${PAVING_MOTIF.SEAFRONT_WAVES}.0) {
      const vec2 axis = vec2(0.7071068);
      p = pavingAxes(metres, axis);
      dx = pavingAxes(dx, axis);
      dy = pavingAxes(dy, axis);
    }
    ink = pavingWaves(p, dx, dy, ${glslVec([ROSSIO_WAVE.wavelength, ROSSIO_WAVE.bandPeriod])},
      ${ROSSIO_WAVE.amplitude}, ${ROSSIO_WAVE.duty});
  } else if (motif == ${PAVING.CAMOES}.0) {
    ink = pavingWaves(p, dx, dy, vec2(10.0, 5.3), 1.749, 0.24);
  } else if (motif == ${PAVING_MOTIF.PLAIN}.0 && edges.x < 0.0) {
    ink = 0.66 * groundInterval(-edges.x - 1.0, 0.23, 0.58, edgePixel.x);
  } else if (motif == ${PAVING.CHIADO}.0 || motif == ${PAVING_MOTIF.DIAGONAL_BANDS}.0) {
    const vec2 axis = vec2(0.7071068);
    float period = motif == ${PAVING.CHIADO}.0 ? 2.25 : 3.6;
    vec2 q = pavingAxes(p, axis) / period;
    vec2 width = (abs(pavingAxes(dx, axis)) + abs(pavingAxes(dy, axis))) / period;
    float duty = azores ? 0.23 : motif == ${PAVING.CHIADO}.0 ? 0.16 : 0.13;
    float a = pavingBand(q.x, duty, width.x, width.x);
    float b = pavingBand(q.y, duty, width.y, width.y);
    float bands = a + b - a * b;
    ink = azores ? 1.0 - bands : bands;
    if (motif == ${PAVING.CHIADO}.0) {
      // A framed lozenge inside each diagonal crossing on Rua Garrett.
      vec2 inset = abs(fract(q)-0.5);
      float diamond = inset.x+inset.y;
      float aa = width.x+width.y;
      float medallion = groundInterval(diamond,0.19,0.30,aa)+groundInterval(diamond,0.0,0.08,aa);
      ink = max(ink,medallion*(1.0-smoothstep(0.27,0.72,aa)));
      limestone = vec3(0.885,0.87,0.79);
      basalt = vec3(0.023,0.024,0.025);
    }
  } else if (motif == ${PAVING.LIBERDADE}.0) {
    p = pavingAxes(metres, vec2(-0.49, 0.87));
    dx = pavingAxes(dx, vec2(-0.49, 0.87));
    dy = pavingAxes(dy, vec2(-0.49, 0.87));
    float wave = pavingWaves(p,dx,dy,vec2(13.66,2.75),0.8525,0.31);
    float trim = pavingWaves(p+vec2(0.0,0.69),dx,dy,vec2(13.66,2.75),0.8525,0.072);
    ink = max(wave,trim);
    limestone = vec3(0.89,0.865,0.785);
    basalt = vec3(0.025,0.024,0.022);
  } else if (motif == ${PAVING.RESTAURADORES}.0) {
    vec2 q = pavingAxes(p, vec2(0.7071068, 0.7071068)) / 3.8;
    vec2 swing = q.yx * 6.2831853;
    vec2 phase = q + 0.20 * sin(swing);
    vec2 width = 0.7071068 * (pixel.x + pixel.y) / 3.8 * (1.0 + abs(1.256637 * cos(swing)));
    float a = pavingBand(phase.x, 0.18, width.x, width.x);
    float b = pavingBand(phase.y, 0.18, width.y, width.y);
    ink = a + b - 2.0 * a * b;
    if (azores) ink = 1.0 - ink;
  } else if (motif == ${PAVING_MOTIF.SCALE}.0) {
    ink = 1.0 - pavingScales(p, pixel);
  } else if (motif == ${PAVING_MOTIF.CHEQUER}.0) {
    vec2 q = p / 1.44;
    vec2 width = pixel / 1.44;
    float a = pavingBand(q.x, 0.5, width.x, width.x);
    float b = pavingBand(q.y, 0.5, width.y, width.y);
    ink = a + b - 2.0 * a * b;
  } else if (motif == ${PAVING_MOTIF.ROSETTE}.0) {
    ink = 1.0 - pavingRosette(p, pixel);
  } else if (motif == ${PAVING.GRANITE}.0) {
    // Granite is continuous through Aliados. A painted border along
    // arbitrary path ribbons reads as a rail across the open square.
    vec2 graniteFrame = metres;
    #ifdef GEOGRAPHIC_PAVING
      graniteFrame += ${glslVec(ZONE_ORIGINS[ZONE.MAINLAND])};
    #endif
    return coursedGranite(graniteFrame,pixel);
  } else if (pebble && (!ribbon || edges.x + edges.y > 2.8)) {
    // Broad island walks use white limestone set into a basalt field.
    // Keep the named squares and seafront patterns above authoritative.
    if (madeira) {
      ink = 1.0 - pavingWaves(metres, dx, dy, vec2(6.4, 2.35), 0.70, 0.32);
    } else {
      vec2 q = pavingAxes(metres, vec2(0.7071068)) / 2.75;
      float span = 0.7071068 * (pixel.x + pixel.y) / 2.75;
      float a = pavingBand(q.x, 0.205, span, span);
      float b = pavingBand(q.y, 0.205, span, span);
      ink = (1.0 - a) * (1.0 - b);
    }
  } else if (ribbon) {
    float width = min(madeira ? 0.12 : azores ? 0.24 : 0.16, (edges.x + edges.y) * 0.19);
    float inset = width * 0.46;
    float border = max(groundInterval(edges.x, inset, inset + width, edgePixel.x),
      groundInterval(edges.y, inset, inset + width, edgePixel.y));
    if (azores || madeira) border *= 1.0 - smoothstep(width, 2.5 * width, max(edgePixel.x, edgePixel.y));
    ink = madeira || azores ? 1.0 - border : border;
  }
  // Rounded volcanic cobbles bedded in lime, with a bright shoulder
  // on the seaward side. Fade the ellipses before they alias at distance.
  if (madeira && abs(metres.x-330.0)<780.0 && abs(metres.y)<420.0) {
    vec2 grid=stones/vec2(0.074,0.102);
    grid.x+=0.5*mod(floor(grid.y),2.0);
    float seed=groundHash(floor(grid));
    vec2 u=(fract(grid)-0.5)*vec2(2.07,2.13);
    u.x+=u.y*0.25*(seed-0.5);
    float radius=length(u);
    float span=max(pixel.x/0.074,pixel.y/0.102);
    float closeView=1.0-smoothstep(0.26,0.84,span);
    float face=1.0-smoothstep(0.81-span,0.94+span,radius);
    float sheen=groundInterval(radius,0.50,0.74,span)*max(0.0,u.y-u.x);
    basalt=vec3(0.024,0.022,0.021);
    limestone=vec3(0.93,0.886,0.76);
    if (motif==6.0 || motif==9.0) {
      // Vine scrolls in the old town, paired with a finer white course.
      float scroll=pavingWaves(metres,dx,dy,vec2(5.2,1.96),0.53,0.245);
      float rim=pavingWaves(metres+vec2(0.0,0.41),dx,dy,vec2(5.2,1.96),0.53,0.068);
      ink=1.0-max(scroll,rim);
    }
    vec3 bed=mix(limestone,basalt,ink)*mineral;
    vec3 stone=bed*(0.78+0.38*seed)+vec3(0.14*sheen);
    return mix(bed*0.86,mix(vec3(0.089,0.077,0.065),stone,face),closeView);
  }
  if (azores && (zone==3.0 || zone==4.0)) {
    // White limestone keys in a basalt field. The frames follow the
    // named plaza axes rather than the edge of each clipped triangle.
    limestone=vec3(0.965,0.935,0.844);
    basalt=vec3(0.018,0.019,0.023);
    float span=max(pixel.x,pixel.y);
    if (!ribbon || edges.x+edges.y>2.8) {
      vec2 q=pavingAxes(p,vec2(0.7071068))/(zone==4.0 ? 3.6 : 3.8);
      if (zone==3.0) q+=0.20*sin(q.yx*6.2831853);
      vec2 u=abs(fract(q)-0.5);
      float diamond=u.x+u.y;
      float aa=0.46*span;
      float key=max(groundInterval(diamond,0.13,0.215,aa),
        groundInterval(diamond,-0.5,0.062,aa));
      float frame=zone==4.0 ? groundInterval(max(u.x,u.y),0.327,0.356,aa) : 0.0;
      ink=mix(ink,1.0-ink,max(frame,key)*(1.0-smoothstep(0.31,0.96,span)));
    } else {
      float line=groundInterval(min(edges.x,edges.y),0.36,0.46,span);
      ink=min(ink,1.0-line);
    }
    mineral*=0.87+0.19*groundFilteredNoise(metres*1.41);
  }
  if (motif==18.0 && metres.y < -150000.0) {
    // The Algarve promenade runs along the coast, not along tile axes.
    vec2 axis=vec2(0.944,-0.33);
    vec2 q=pavingAxes(metres,axis);
    vec2 a=pavingAxes(dx,axis), b=pavingAxes(dy,axis);
    float wave=pavingWaves(q,a,b,vec2(8.5,3.0),0.74,0.204);
    float gold=pavingWaves(q+vec2(0.0,0.61),a,b,vec2(8.5,3.0),0.74,0.104);
    basalt=vec3(0.028,0.038,0.043);
    limestone=mix(vec3(0.9,0.83,0.676),vec3(0.49,0.218,0.069),gold);
    ink=wave;
  }
  // Light limestone needs more linear-light variation for equally legible joints.
  float gain = pebble ? 1.0 : mix(1.75, 0.76, ink);
  vec3 field = mix(limestone, basalt, ink) * (0.945 * mineral);
  vec3 base = max(vec3(0.012), field + vec3(detail * gain * (pebble ? 1.24 : 1.18)));
  if (handCut) {
    vec4 cut = pavingHandCut(stoneFrame, stoneOffset, stonePixel, range2, fan);
    float polish = ribbon ? smoothstep(0.17, 0.56, min(edges.x, edges.y)) : 0.32;
    groundStoneSurface = vec2(0.0034 * cut.y * mix(1.0, 0.68, polish),
      cut.y * (0.12 + 0.32 * polish));
    float grit = groundFilteredNoise(stones * 53.0) - 0.5;
    vec3 mortar = mix(vec3(0.25, 0.224, 0.183), vec3(0.044, 0.041, 0.034), ink) * (1.0 + 0.39 * grit);
    vec3 stone = field * mix(vec3(0.76, 0.785, 0.82), vec3(1.17, 1.10, 0.995), clamp(cut.z, 0.0, 1.0));
    stone *= mix(0.58, 1.0, step(0.0, cut.z));
    base = mix(base, mix(mortar, stone, cut.x), cut.w);
  }
  return base;
}
`;

// Terrain beneath and beyond the sidewalk ribbon uses the same pigments,
// cube frame and filtered joints as the shared calçada material.
export const FRONTAGE_PAVING_GLSL = /* glsl */ `
vec3 groundFrontagePaving(vec3 field, vec2 p, vec2 dx, vec2 dy, vec2 tileOrigin, float zone, float range2, float laid) {
  vec2 pixel = abs(dx) + abs(dy);
  if (field.g > field.r * 0.5) {
    return vec3(0.29, 0.278, 0.255) * pavingStone(p, 0.14, max(pixel.x, pixel.y), 0.0);
  }
  if (field.b > field.r * 0.5) {
    bool madeira = zone == ${ZONE.MADEIRA}.0;
    vec3 basalt = madeira ? vec3(0.076, 0.069, 0.063) : vec3(0.092, 0.085, 0.079);
    return basalt * 0.945 + vec3(pavingPebbleDetail(p, madeira ? vec2(0.04, 0.05) : vec2(0.05, 0.0625),
      dx, dy, madeira ? 0.95 : 0.68));
  }
  vec2 offset = mod(pavingCubeAxes(tileOrigin / ${STONE_PITCH}), ${glslNumber(CUBE_PERIOD)});
  vec2 width = (abs(pavingCubeAxes(dx)) + abs(pavingCubeAxes(dy))) / ${STONE_PITCH};
  float detail = pavingLaidCubes(pavingCubeAxes(p / ${STONE_PITCH}), offset, width, laid, range2);
  // Linear sRGB of gnd.calcada's #dad7ca, before lighting.
  return vec3(0.701102, 0.679542, 0.590619) * 0.945 + vec3(detail * 1.75);
}
`;

// In the combined terrain program, keep the filtered Fourier sum in a
// loop. The standalone paving material still expands the same ordered terms.
export const TERRAIN_PAVING_GLSL = PAVING_DETAIL_GLSL.replace(stoneModesGLSL, terrainStoneModesGLSL) + FRONTAGE_PAVING_GLSL;

/** Extend the shared calçada material for both ribbon and polygon meshes. */
export function patchIslandPaving(material, player) {
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey;
  material.defaultAttributeValues = { ...material.defaultAttributeValues, aPavingEdges: [0, 0], aPavingFan: [0] };
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uIslandPavingZone = { get value() { return player.zone ?? ZONE.MAINLAND; } };
    shader.vertexShader = `uniform float uIslandPavingZone;
      attribute vec2 aPavingEdges;
      attribute float aPavingFan;
      varying vec2 vPavingMetres, vPavingStones, vPavingEdges;
      flat varying vec2 vPavingStoneOffset;
      flat varying float vPavingFan;
      ${CUBE_AXES_GLSL}
      ${shader.vertexShader}`.replace('#include <project_vertex>', `
        vec2 islandOrigin = vec2(0.0);
        ${Object.entries(ZONE_ORIGINS).map(([zone, origin]) =>
          `if (uIslandPavingZone == ${zone}.0) islandOrigin = ${glslVec(origin)};`).join('\n        ')}
        vec2 tileMetres = vec2(position.x, -position.z);
        bool compact = aGroundOrigin.x > -32767.5;
        vPavingMetres = compact ? (aGroundOrigin * 512.0 - islandOrigin) + tileMetres : uv - islandOrigin;
        // A 512 m tile gives an integral offset in the turned stone frame.
        vPavingStones = compact ? tileMetres : uv;
        vPavingStoneOffset = compact ? mod(pavingCubeAxes(aGroundOrigin * ${glslNumber(512 / STONE_PITCH)}),
          ${glslNumber(CUBE_PERIOD)}) : vec2(0.0);
        vPavingEdges = aPavingEdges;
        vPavingFan = aPavingFan;
        #include <project_vertex>`);
    shader.fragmentShader = `#define GEOGRAPHIC_PAVING\n${shader.fragmentShader}`;
  };
  material.customProgramCacheKey = function () { return `${cacheKey.call(this)}:geographic-paving`; };
  return material;
}
