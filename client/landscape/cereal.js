import { hash32 } from '../../shared/hash.js';
import { LC } from '../../shared/enums.js';
import { smoothstep } from '../ground/noise.js';
import { terrainSampler } from '../ground/terrain.js';
import { COVER } from './biomes.js';
import { contains, tileEdge } from './fields.js';

export const CEREAL = Object.freeze({ drill: 0.17, margin: 1.5, fadeStart: 23, fadeEnd: 45, anchorStep: 8, budgetShare: 0.45 });
const SCALES = [0.34, 0.65, 1, 1.30];
const DISTANCE_LIMIT = 4, DISTANCE_UNIT = 0.03125, DISTANCE_ZERO = 128;
const FULL_BED = Object.freeze([DISTANCE_LIMIT, DISTANCE_LIMIT, DISTANCE_LIMIT, DISTANCE_LIMIT]);
const drape = (a, b, t) => a + (b - a) * t;

export const cerealRangeScale = quality => SCALES[quality.index];

export const cerealHeightAt = (distance, scale = 1) =>
  1 - smoothstep(CEREAL.fadeStart * scale, CEREAL.fadeEnd * scale, distance);

function parcelEdgeBins(fields, side, cell) {
  const bins = new Map(), reach = CEREAL.margin + cell / 2;
  const size = side * cell;
  for (const [id, field] of fields.entries()) {
    if (!field.kinds.has(COVER.WHEAT)) continue;
    for (const ring of field.rings) {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const x = ring[j], y = ring[j + 1], u = ring[i], v = ring[i + 1];
        const dx = u - x, dy = v - y, length2 = dx * dx + dy * dy;
        // PTT1 clips polygons to the tile. The artificial closing edge is
        // not a field margin and must not cut a swath through a joined field.
        if (!length2 || tileEdge(x, y, u, v, size)) continue;
        const edge = { id, x, y, dx, dy, length2 };
        const row0 = Math.max(0, Math.floor((Math.min(y, v) - reach) / cell));
        const row1 = Math.min(side - 1, Math.floor((Math.max(y, v) + reach) / cell));
        for (let row = row0; row <= row1; row++) {
          const a = dy ? (row * cell - reach - y) / dy : 0;
          const b = dy ? ((row + 1) * cell + reach - y) / dy : 1;
          const left = x + dx * Math.max(0, Math.min(a, b));
          const right = x + dx * Math.min(1, Math.max(a, b));
          const col0 = Math.max(0, Math.floor((Math.min(left, right) - reach) / cell));
          const col1 = Math.min(side - 1, Math.floor((Math.max(left, right) + reach) / cell));
          for (let col = col0; col <= col1; col++) {
            const index = row * side + col;
            const list = bins.get(index);
            if (list) list.push(edge);
            else bins.set(index, [edge]);
          }
        }
      }
    }
  }
  return bins;
}

function parcelCompatible(mask, k) {
  const lc = mask[4 * k], kind = mask[4 * k + 1];
  return (lc === LC.DEFAULT || lc === LC.FARMLAND || lc === LC.GRASS) &&
    (kind === COVER.NONE || kind === COVER.GRASS);
}

// Pack the four 2 m beds in each 4 m cell. Only marginal cells need the
// nine signed corner distances, shared by the four beds in the cell.
export function cerealLayout(mask, side, cell, fieldMap, fields, blocked) {
  const edges = parcelEdgeBins(fields, side, cell);
  const cereal = new Uint8Array(blocked.length);
  const indices = [], samples = [], neighbours = [];
  const max2 = DISTANCE_LIMIT ** 2, limit = side * cell - 0.001;
  for (let k = 0; k < blocked.length; k++) {
    if (blocked[k]) continue;
    const mappedEdges = edges.get(k);
    const wheat = mask[4 * k + 1] === COVER.WHEAT;
    if (!wheat && !(mappedEdges && parcelCompatible(mask, k))) continue;
    // At a clipped cover-cell centre, an adjacent mapped wheat parcel can
    // still own part of the cell. Keep those partial beds at its true edge.
    const owner = wheat ? fieldMap[k] : mappedEdges.find(({ id }) => fields[id].kind === COVER.WHEAT)?.id;
    if (!wheat && owner === undefined) continue;
    const field = fields[owner];
    const segments = field && mappedEdges?.filter(({ id }) => id === owner);
    const row = Math.floor(k / side), col = k % side;
    const x = col * cell, y = row * cell;
    neighbours.length = 0;
    for (let j = Math.max(0, row - 1); j <= Math.min(side - 1, row + 1); j++) {
      for (let i = Math.max(0, col - 1); i <= Math.min(side - 1, col + 1); i++) {
        const n = j * side + i;
        if (n !== k && (blocked[n] || mask[4 * n + 1] !== COVER.WHEAT && !(field && parcelCompatible(mask, n)))) {
          neighbours.push(i * cell, j * cell);
        }
      }
    }
    if (!segments?.length && !neighbours.length) {
      cereal[k] = 15;
      continue;
    }
    const start = samples.length;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const e = x + i * cell / 2, n = y + j * cell / 2;
      let d2 = max2;
      if (segments) for (const { x, y, dx, dy, length2 } of segments) {
        const a = e - x, b = n - y;
        const t = Math.max(0, Math.min(1, (a * dx + b * dy) / length2));
        d2 = Math.min(d2, (a - dx * t) ** 2 + (b - dy * t) ** 2);
      }
      const outside = segments?.length && !contains(field.rings, Math.min(e, limit), Math.min(n, limit));
      if (!outside) for (let i = 0; i < neighbours.length; i += 2) {
        const a = neighbours[i], b = neighbours[i + 1];
        d2 = Math.min(d2, Math.max(a - e, e - a - cell, 0) ** 2 + Math.max(b - n, n - b - cell, 0) ** 2);
      }
      const signed = Math.sqrt(d2) * (outside ? -1 : 1);
      samples.push(Math.min(255, Math.round(DISTANCE_ZERO + signed / DISTANCE_UNIT)));
    }
    for (let q = 0; q < 4; q++) {
      const s = start + (q & 1) + 3 * (q >> 1);
      if (Math.max(samples[s], samples[s + 1], samples[s + 3], samples[s + 4]) > DISTANCE_ZERO) cereal[k] |= 1 << q;
    }
    if (cereal[k]) indices.push(k);
    else samples.length = start;
  }
  if (!cereal.some(Boolean)) return {};
  return { cereal, ...(indices.length && { cerealMargins: { cells: Uint16Array.from(indices), distance: Uint8Array.from(samples) } }) };
}

function bedMargin(tile, index, q) {
  const margins = tile.cerealMargins;
  if (!margins) return FULL_BED;
  const { cells, distance } = margins;
  let lo = 0, hi = cells.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cells[mid] < index) lo = mid + 1;
    else hi = mid;
  }
  if (cells[lo] !== index) return FULL_BED;
  const i = 9 * lo + (q & 1) + 3 * (q >> 1);
  return [distance[i], distance[i + 1], distance[i + 3], distance[i + 4]].map(d => (d - DISTANCE_ZERO) * DISTANCE_UNIT);
}

export function cerealBedDistance(margin, x, north) {
  return drape(drape(margin[0], margin[1], x * 0.5 + 0.5),
    drape(margin[2], margin[3], x * 0.5 + 0.5), north * 0.5 + 0.5);
}

export const cerealMarginWeight = distance => smoothstep(0, CEREAL.margin, distance);

// Reuse the terrain's packed mask sampler. A texel stores the four margins
// of the containing cover cell. The scatter uses the denser nine samples.
export function writeCerealTerrainMargins(pixels, { cereal, cerealMargins }) {
  pixels.fill(255);
  for (let k = 0; k < cereal.length; k++) {
    if (!cereal[k]) pixels.fill(DISTANCE_ZERO, 4 * k, 4 * k + 4);
  }
  const { cells, distance } = cerealMargins;
  for (let i = 0; i < cells.length; i++) {
    const k = 4 * cells[i], j = 9 * i;
    pixels[k] = distance[j];
    pixels[k + 1] = distance[j + 2];
    pixels[k + 2] = distance[j + 6];
    pixels[k + 3] = distance[j + 8];
  }
}

export const CEREAL_LEAN = 0.24;
export const CEREAL_DRILL = Object.freeze({ closedPigment: 0.010, openPigment: 0.033, openRelief: 0.052 });
const VERGE_COVER = 0.82;

export function cerealGroundCover(stage, margin) {
  const foliage = stage.cover * (0.67 + 0.31 * smoothstep(0.24, 0.48, stage.height));
  return foliage * drape(VERGE_COVER, 1, margin);
}

export function cerealDrillStrength(cover) {
  const open = 1 - cover;
  return {
    pigment: drape(CEREAL_DRILL.closedPigment, CEREAL_DRILL.openPigment, open),
    relief: CEREAL_DRILL.openRelief * open ** 2,
  };
}

export const CEREAL_MARGIN_GLSL = /* glsl */ `
float lsWheatMargin(vec2 uv, vec4 edges) {
  float d = mix(mix(edges.x, edges.y, uv.x), mix(edges.z, edges.w, uv.x), uv.y);
  return smoothstep(0.0, ${CEREAL.margin}, d);
}
`;

export const CEREAL_DRILL_GLSL = /* glsl */ `
float lsWheatGroundCover(vec4 stage, float margin) {
  return stage.z * (0.67 + 0.31 * smoothstep(0.24, 0.48, stage.x)) * mix(${VERGE_COVER}, 1.0, margin);
}
vec2 lsWheatDrillStrength(float cover) {
  float open = 1.0 - cover;
  return vec2(mix(${CEREAL_DRILL.closedPigment}, ${CEREAL_DRILL.openPigment}, open),
    ${CEREAL_DRILL.openRelief} * open * open);
}
`;

export const CEREAL_TERRAIN_GLSL = /* glsl */ `
uniform float lsCerealEdgeRow;
float lsWheatGroundMargin(vec2 local, int side) {
  if (lsCerealEdgeRow <= 0.0) return 1.0;
  vec2 grid = clamp(local / lsTile.z * float(side), 0.0, float(side) - 0.0001);
  vec4 edges = texelFetch(lsMask, ivec2(grid) + ivec2(0, int(lsCerealEdgeRow)), 0);
  return lsWheatMargin(fract(grid), (edges * 255.0 - ${DISTANCE_ZERO}.0) * ${DISTANCE_UNIT});
}
`;

export function cerealDistanceAt(tile, x, y) {
  const step = tile.size / tile.side;
  const i = Math.floor(x / step), j = Math.floor(y / step);
  if (i < 0 || j < 0 || i >= tile.side || j >= tile.side) return DISTANCE_LIMIT;
  const index = j * tile.side + i;
  const east = 2 * (x / step - i), north = 2 * (y / step - j);
  const q = Number(east >= 1) + 2 * Number(north >= 1);
  if (!(tile.cereal[index] & (1 << q))) return -DISTANCE_LIMIT;
  return cerealBedDistance(bedMargin(tile, index, q), 2 * (east - (q & 1)) - 1, 2 * (north - (q >> 1)) - 1);
}

export function visitCereal(tile, observer, radius, visit) {
  const { cereal, terrain, originX, originY, size, side, zone } = tile;
  if (!cereal || !terrain) return;
  const cell = size / side, east = observer.e - originX, north = observer.n - originY;
  const row0 = Math.max(0, Math.floor((north - radius) / cell));
  const row1 = Math.min(side - 1, Math.floor((north + radius) / cell));
  const col0 = Math.max(0, Math.floor((east - radius) / cell));
  const col1 = Math.min(side - 1, Math.floor((east + radius) / cell));
  if (row0 > row1 || col0 > col1) return;
  const sample = terrainSampler(tile);
  const gradient = [0, 0];
  const radius2 = radius ** 2;
  for (let row = row0; row <= row1; row++) for (let col = col0; col <= col1; col++) {
    const index = row * side + col, quarters = cereal[index];
    if (!quarters) continue;
    const cellX = col * cell, cellY = row * cell;
    const cellE = originX + cellX, cellN = originY + cellY;
    for (let q = 0; q < 4; q++) {
      if (!(quarters & (1 << q))) continue;
      const x = cellX + cell * (q & 1 ? 0.75 : 0.25), y = cellY + cell * (q & 2 ? 0.75 : 0.25);
      const d2 = (x - east) ** 2 + (y - north) ** 2;
      if (d2 > radius2) continue;
      const h = sample(x, y, gradient);
      const score = d2 + (h - observer.h) ** 2;
      if (score > radius2) continue;
      const seed = hash32(zone, Math.round(originX + x), Math.round(originY + y));
      visit(false, originX + x, originY + y, h - 0.06, 0, seed / 4294967296, score, ...gradient,
        bedMargin(tile, index, q));
    }
    if (quarters !== 15) continue;
    // At most one bale per 20 m block. Independent hashed offsets avoid a
    // regular array and continue across tile seams and negative coordinates.
    const ix = Math.round(cellE / 4), iy = Math.round(cellN / 4);
    const bx = Math.floor(ix / 5), by = Math.floor(iy / 5);
    const seed = hash32(zone, bx, by, 292);
    if (ix - bx * 5 !== seed % 5 || iy - by * 5 !== (seed >>> 6) % 5) continue;
    const x = cellX + cell / 2, y = cellY + cell / 2;
    if (cerealDistanceAt(tile, x, y) < CEREAL.margin) continue;
    const h = sample(x, y, gradient);
    const score = (x - east) ** 2 + (y - north) ** 2 + (h - observer.h) ** 2;
    if (score <= radius2) {
      const yaw = tile.mask[4 * index + 2] * Math.PI / 255 + (seed % 31 - 15) * 0.035;
      visit(true, originX + x, originY + y, h, yaw, seed / 4294967296, score, ...gradient);
    }
  }
}

const STAGES = Object.freeze({
  growth: [0.13, 0.39],
  gold: [0.365, 0.425],
  cut: [0.496, 0.527],
  till: [0.733, 0.748],
  shoots: [0.91, 0.98],
});
const BALE_START = 0.515, BALE_START_SPAN = 0.016, BALE_END = 0.742, BALE_END_SPAN = 0.012;

export function cerealSeason(season, seed = 0.5) {
  const cut = smoothstep(...STAGES.cut, season);
  const growth = smoothstep(...STAGES.growth, season);
  const residue = 1 - smoothstep(...STAGES.till, season);
  const shoots = smoothstep(...STAGES.shoots, season);
  const height = ((0.15 + 0.85 * growth) * (1 - cut) + (0.20 * residue + 0.15 * shoots) * cut) *
    (0.90 + 0.18 * seed);
  const gold = smoothstep(...STAGES.gold, season) * (1 - shoots);
  const cover = 1 - cut + cut * residue * 0.44 + shoots * 0.30;
  const bales = season > BALE_START + BALE_START_SPAN * seed && season < BALE_END - BALE_END_SPAN * seed;
  return { height, gold, cover, cut, bales };
}

export const CEREAL_SEASON_GLSL = /* glsl */ `
${Object.entries(STAGES).map(([name, [a, b]]) =>
    `float lsWheat_${name}(float t) { return smoothstep(${a}, ${b}, t); }`).join('\n')}
vec4 lsWheatStage(float t, float seed) {
  float cut = lsWheat_cut(t);
  float growth = lsWheat_growth(t);
  float residue = 1.0 - lsWheat_till(t);
  float shoots = lsWheat_shoots(t);
  float height = mix(mix(0.15, 1.0, growth), 0.20 * residue + 0.15 * shoots, cut);
  return vec4(height * mix(0.90, 1.08, seed), lsWheat_gold(t) * (1.0 - shoots),
    (1.0 - cut) + cut * residue * 0.44 + shoots * 0.30, cut);
}
vec3 lsWheatPigment(float gold) {
  return mix(vec3(0.124, 0.259, 0.046), vec3(0.56, 0.395, 0.125), gold);
}
bool lsWheatBales(float t, float seed) {
  return t > ${BALE_START} + ${BALE_START_SPAN} * seed && t < ${BALE_END} - ${BALE_END_SPAN} * seed;
}
`;

export const CEREAL_CARD_GLSL = /* glsl */ `
float lsWheatCard(vec2 uv, float seed, float cut, float density) {
  float columns = 22.0;
  float s = uv.x * columns + seed * 31.7;
  float stemId = floor(s);
  float r = fract(stemId * 0.618034 + seed * 17.12);
  float tip = mix(0.64, 0.99, r);
  float lean = (r - 0.5) * 0.55 * uv.y;
  float centre = clamp(0.50 + lean, 0.22, 0.78);
  float across = abs(fract(s) - centre);
  float ear = smoothstep(0.08, 0.14, tip - uv.y) * (1.0 - smoothstep(0.25, 0.31, tip - uv.y));
  float leaf = (1.0 - smoothstep(0.02, 0.13, abs(fract(uv.y * 3.0 + r) - 0.33))) * (1.0 - cut);
  float halfWidth = mix(0.285 + 0.13 * ear + leaf * 0.12, 0.108, cut);
  float pixel = fwidth(s);
  float retained = step(fract(stemId * 0.75487766 + seed * 0.435), density);
  float shape = step(across, halfWidth) * step(uv.y, tip) * retained;
  // Prefilter sub-pixel stems, while retaining the irregular canopy tops.
  return mix(shape, 2.0 * halfWidth * step(uv.y, mix(0.71, 0.87, r)) * density, smoothstep(0.40, 1.30, pixel));
}
`;
