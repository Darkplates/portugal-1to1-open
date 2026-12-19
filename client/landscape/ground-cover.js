// Open-country ground cover near the eye on High and Ultra: half-buried stones,
// grass tussocks, dry seed stalks, Mediterranean shrubs and fallen branches.
// Placement reuses the greenery tile records (cover lookup, terrain sampler and
// hard-surface clearance), so the layer follows mapped roads, buildings and
// parcels. Selection runs on the CPU only after the eye moves; wind and the
// distance fade run in the vertex shader.
import { LC } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { groundNoise } from '../ground/noise.js';
import { BIOME, CLOSED_CANOPY, COVER } from './biomes.js';

const TAU = Math.PI * 2;

export function groundCoverEnabled(quality) {
  const flag = globalThis.PORTUGAL_GROUND_COVER;
  if (flag === 0 || flag === false || flag === '0') return false;
  return quality === 'high' || quality === 'ultra';
}

// Families, in batch order. `cell` is the jitter grid spacing in metres.
export const COVER_FAMILY = Object.freeze({ STONE: 0, TUSSOCK: 1, STALKS: 2, SHRUB: 3, BRANCH: 4 });
const FAMILY_CELL = [1.35, 0.95, 1.25, 2.3, 4.6];

// Selection radius (m) and per-family instance caps. Ultra reaches further and
// carries about twice the instances.
export const GROUND_COVER_QUALITY = Object.freeze({
  high: { reach: 46, limits: [2600, 4200, 2200, 900, 260] },
  ultra: { reach: 62, limits: [5200, 8400, 4400, 1800, 520] },
});
export const GROUND_COVER_REFRESH = 6;
export const GROUND_COVER_FADE = 12;

// Shrub species carried in the instance flower slot.
export const SHRUB = Object.freeze({ CISTUS: 0, GORSE: 1, BROOM: 2, HEATHER: 3, LENTISK: 4, LAVENDER: 5 });

const NATURAL_LC = new Set([LC.GRASS, LC.SCRUB, LC.ROCK, LC.CORK_OAK, LC.FOREST_MIXED, LC.FOREST_BROADLEAF,
  LC.FOREST_CONIFER, LC.EUCALYPTUS, LC.DEFAULT]);
const OPEN_COVER = new Set([COVER.GRASS, COVER.MONTADO, COVER.HOLM_OAK]);

const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const windowed = (s, a, b, c, d) => smooth(a, b, s) * (1 - smooth(c, d, s));
const unit = (...v) => hash32(...v) / 4294967296;
// Cheap integer hash for the placement grid (cells are evaluated by the thousand).
function cellHash(col, row, salt) {
  let h = Math.imul(col | 0, 0x27d4eb2d) ^ Math.imul(row | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// Summer drought by biome: 0 green, 1 fully cured.
export function coverDryness(biome, season, height = 0) {
  const arid = biome === BIOME.ALENTEJO || biome === BIOME.ALGARVE ? 1 :
    biome === BIOME.MINHO || biome === BIOME.AZORES || biome === BIOME.MADEIRA ? 0.22 :
    biome === BIOME.BEIRAS || biome === BIOME.TRAS_OS_MONTES || biome === BIOME.DOURO ? 0.7 : 0.82;
  const upland = height > 1300 ? 0.75 : 1;
  return arid * upland * windowed(season, 0.36, 0.50, 0.78, 0.88);
}

// What grows at one cover cell. Returns per-family densities in [0, 1].
export function coverMix(lc, cover, biome, height, slope) {
  if (!NATURAL_LC.has(lc) && !OPEN_COVER.has(cover) && cover !== COVER.SCRUB && cover !== COVER.ROCK) return null;
  if (lc === LC.DEFAULT && cover === COVER.NONE) return null;
  const upland = height > 1250 || biome === BIOME.BEIRAS && height > 900;
  const steep = smooth(0.25, 0.8, slope);
  let stone = 0.10, tussock = 0.40, stalks = 0.20, shrub = 0.05, branch = 0;
  if (cover === COVER.ROCK || lc === LC.ROCK) {
    stone = 0.62; tussock = 0.30; stalks = 0.08; shrub = 0.10;
  } else if (cover === COVER.SCRUB || lc === LC.SCRUB) {
    stone = 0.22; tussock = 0.38; stalks = 0.16; shrub = 0.52;
  } else if (cover === COVER.MONTADO || cover === COVER.HOLM_OAK || lc === LC.CORK_OAK) {
    stone = 0.08; tussock = 0.45; stalks = 0.46; shrub = 0.12; branch = 0.10;
  } else if (CLOSED_CANOPY.has(cover) || lc === LC.FOREST_MIXED || lc === LC.FOREST_BROADLEAF ||
      lc === LC.FOREST_CONIFER || lc === LC.EUCALYPTUS) {
    stone = 0.10; tussock = 0.12; stalks = 0.04; shrub = 0.10; branch = 0.55;
  } else if (cover === COVER.GRASS || lc === LC.GRASS) {
    stone = 0.08; tussock = 0.56; stalks = 0.30; shrub = 0.05;
  } else return null;
  if (upland) { stone += 0.22; shrub += 0.10; stalks *= 0.5; }
  stone = Math.min(0.9, stone + 0.45 * steep);
  shrub *= 1 - 0.5 * steep;
  return [stone, tussock, stalks, shrub, branch];
}

// Shrub species for a site.
export function shrubSpecies(biome, height, cover, pick) {
  if (height > 1250 || (biome === BIOME.BEIRAS && height > 900)) {
    return pick < 0.45 ? SHRUB.HEATHER : pick < 0.85 ? SHRUB.BROOM : SHRUB.GORSE;
  }
  if (biome === BIOME.ALENTEJO || biome === BIOME.ALGARVE) {
    return pick < 0.55 ? SHRUB.CISTUS : pick < 0.8 ? SHRUB.LENTISK : SHRUB.LAVENDER;
  }
  if (biome === BIOME.MINHO || biome === BIOME.TRAS_OS_MONTES || biome === BIOME.BEIRAS || biome === BIOME.DOURO) {
    return pick < 0.40 ? SHRUB.GORSE : pick < 0.70 ? SHRUB.BROOM : pick < 0.88 ? SHRUB.HEATHER : SHRUB.CISTUS;
  }
  if (CLOSED_CANOPY.has(cover)) return pick < 0.6 ? SHRUB.LENTISK : SHRUB.CISTUS;
  return pick < 0.42 ? SHRUB.CISTUS : pick < 0.68 ? SHRUB.LENTISK : pick < 0.86 ? SHRUB.GORSE : SHRUB.LAVENDER;
}

// Linear pigments. Foliage first, then flower colour and the season window of the bloom.
const SHRUB_STYLE = [
  { leaf: [0.078, 0.118, 0.046], flower: [0.86, 0.83, 0.76], bloom: [0.24, 0.29, 0.40, 0.46], size: [0.75, 0.62] },
  { leaf: [0.088, 0.130, 0.038], flower: [0.92, 0.62, 0.035], bloom: [0.06, 0.12, 0.36, 0.44], size: [0.85, 0.80] },
  { leaf: [0.085, 0.140, 0.034], flower: [0.95, 0.72, 0.050], bloom: [0.30, 0.35, 0.47, 0.53], size: [0.95, 1.05] },
  { leaf: [0.085, 0.080, 0.048], flower: [0.50, 0.20, 0.36], bloom: [0.54, 0.60, 0.74, 0.80], size: [0.65, 0.42] },
  { leaf: [0.056, 0.100, 0.040], flower: [0.38, 0.12, 0.10], bloom: [0.20, 0.25, 0.32, 0.36], size: [1.05, 0.88] },
  { leaf: [0.140, 0.150, 0.110], flower: [0.34, 0.24, 0.62], bloom: [0.30, 0.36, 0.52, 0.58], size: [0.55, 0.50] },
];

export function stonePigment(biome, height, e, n) {
  if (biome === BIOME.AZORES || biome === BIOME.MADEIRA) return [0.060, 0.057, 0.053];
  if (biome === BIOME.DOURO || biome === BIOME.TRAS_OS_MONTES) return [0.16, 0.128, 0.10];
  if (biome === BIOME.ALGARVE) return [0.30, 0.26, 0.20];
  if (biome === BIOME.ALENTEJO) return [0.21, 0.19, 0.165];
  // Lisbon volcanic complex: dark basalt mixed with pale limestone.
  if (biome === BIOME.COAST || biome === BIOME.DEFAULT) {
    return groundNoise(e / 37, n / 37) > 0.68 ? [0.17, 0.16, 0.138] : [0.105, 0.098, 0.090];
  }
  return [0.215, 0.205, 0.188];
}

// ---------------------------------------------------------------- geometry
// Interleaved vertices: position (3), normal (3), shade (3), part (1).
function builder() {
  const values = [];
  const push = (p, n, shade, part) => values.push(p[0], p[1], p[2], n[0], n[1], n[2], shade[0], shade[1], shade[2], part);
  return {
    values,
    tri(a, b, c, na, nb, nc, sa, sb, sc, part = 0) {
      push(a, na, sa, part); push(b, nb, sb, part); push(c, nc, sc, part);
    },
  };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = v => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const grey = v => [v, v, v];

function icosphere(level) {
  const t = (1 + Math.sqrt(5)) / 2;
  let vertices = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2],
    [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11],
    [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let l = 0; l < level; l++) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = a < b ? a + ':' + b : b + ':' + a;
      if (!cache.has(key)) { cache.set(key, vertices.length); vertices.push(norm(lerp3(vertices[a], vertices[b], 0.5))); }
      return cache.get(key);
    };
    faces = faces.flatMap(([a, b, c]) => {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]];
    });
  }
  return { vertices, faces };
}

// An irregular weathered stone. The lower third sits below the ground plane.
function stoneMesh() {
  const g = builder();
  const { vertices, faces } = icosphere(1);
  const random = (i, k) => unit(i, k, 9071);
  const shaped = vertices.map(([x, y, z], i) => {
    // Two flattened facets and a lumpy outline: broken granite or basalt block.
    let r = 0.78 + 0.34 * random(i, 1);
    if (y > 0.55) r *= 0.86;
    if (x > 0.6) r *= 0.9;
    const p = [x * r * 1.05, y * r * 0.62, z * r * 0.92];
    if (p[1] > 0.38) p[1] = 0.38 + (p[1] - 0.38) * 0.35;
    return p;
  });
  const smoothNormals = shaped.map(() => [0, 0, 0]);
  for (const [a, b, c] of faces) {
    const n = cross(sub(shaped[b], shaped[a]), sub(shaped[c], shaped[a]));
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) smoothNormals[i][k] += n[k];
  }
  const shade = (p, i) => {
    // Pale dusty crown, darker damp foot and a few lichen flecks.
    const height = clamp01((p[1] + 0.25) / 0.65);
    const lichen = random(i, 7) > 0.80 ? [1.45, 1.42, 1.0] : random(i, 8) > 0.86 ? [0.62, 0.70, 0.52] : [1, 1, 1];
    const base = 0.28 + 0.86 * height ** 0.8 + 0.36 * (random(i, 3) - 0.5);
    return lichen.map(v => v * base);
  };
  for (const [a, b, c] of faces) {
    const face = norm(cross(sub(shaped[b], shaped[a]), sub(shaped[c], shaped[a])));
    // Blend facet and smooth normals: chipped edges without a faceted toy look.
    const n = i => norm(lerp3(norm(smoothNormals[i]), face, 0.55));
    g.tri(shaped[a], shaped[b], shaped[c], n(a), n(b), n(c), shade(shaped[a], a), shade(shaped[b], b), shade(shaped[c], c));
  }
  return Float32Array.from(g.values);
}

// Curved, tapering blades rising from a dense crown.
function bladeFan(g, count, seed, { height, lean, width, segments, droop, part = 0 }) {
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + seed;
    const h = height * (0.62 + 0.38 * unit(i, seed * 97, 11));
    const out = lean * (0.55 + 0.45 * unit(i, seed * 97, 12));
    const w = width * (0.75 + 0.5 * unit(i, seed * 97, 13));
    const dx = Math.cos(a), dz = Math.sin(a);
    const root = [dx * 0.06 * unit(i, 14), 0, dz * 0.06 * unit(i, 15)];
    const point = t => {
      const bend = out * t + droop * t * t * t;
      return [root[0] + dx * bend, h * (t - droop * 0.35 * t * t * t), root[2] + dz * bend];
    };
    const side = [-dz, 0, dx];
    for (let s = 0; s < segments; s++) {
      const t0 = s / segments, t1 = (s + 1) / segments;
      const p0 = point(t0), p1 = point(t1);
      const w0 = w * (1 - t0 * 0.92), w1 = w * (1 - t1 * 0.92);
      const a0 = [p0[0] - side[0] * w0, p0[1], p0[2] - side[2] * w0];
      const b0 = [p0[0] + side[0] * w0, p0[1], p0[2] + side[2] * w0];
      const a1 = [p1[0] - side[0] * w1, p1[1], p1[2] - side[2] * w1];
      const b1 = [p1[0] + side[0] * w1, p1[1], p1[2] + side[2] * w1];
      // Lean the shading normal towards the sky so both faces read as lit grass.
      const up = t => norm([dx * 0.35, 1, dz * 0.35].map((v, k) => v + (k === 1 ? 0 : 0)));
      const n0 = up(t0), n1 = up(t1);
      const s0 = grey(0.22 + 0.95 * t0 * (2 - t0)), s1 = grey(0.22 + 0.95 * t1 * (2 - t1));
      g.tri(a0, b0, b1, n0, n0, n1, s0, s0, s1, part);
      if (s < segments - 1 || w1 > 0.002) g.tri(a0, b1, a1, n0, n1, n1, s0, s1, s1, part);
    }
  }
}

function tussockMesh() {
  const g = builder();
  bladeFan(g, 16, 1, { height: 1, lean: 0.36, width: 0.042, segments: 3, droop: 0.22 });
  bladeFan(g, 7, 2, { height: 0.6, lean: 0.5, width: 0.05, segments: 2, droop: 0.3 });
  return Float32Array.from(g.values);
}

// Seed stalks: thin stems with oat-like heads (part 1 takes the seed colour).
function stalksMesh() {
  const g = builder();
  bladeFan(g, 6, 3, { height: 0.42, lean: 0.25, width: 0.03, segments: 2, droop: 0.15 });
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996 + 0.4, dx = Math.cos(a), dz = Math.sin(a);
    const h = 0.72 + 0.28 * unit(i, 31);
    const tip = [dx * 0.16 * h, h, dz * 0.16 * h];
    const side = [-dz * 0.007, 0, dx * 0.007];
    const n = norm([dx * 0.4, 1, dz * 0.4]);
    g.tri([-side[0], 0, -side[2]], [side[0], 0, side[2]], tip, n, n, n, grey(0.5), grey(0.5), grey(1.0));
    // Head: two crossed spindles hanging from the tip.
    for (const turn of [0, Math.PI / 2]) {
      const c = Math.cos(a + turn), s = Math.sin(a + turn);
      const top = [tip[0] + dx * 0.02, tip[1] + 0.02, tip[2] + dz * 0.02];
      const low = [tip[0] + dx * 0.05, tip[1] - 0.13, tip[2] + dz * 0.05];
      const left = [tip[0] + dx * 0.035 - s * 0.025, tip[1] - 0.06, tip[2] + dz * 0.035 + c * 0.025];
      const right = [tip[0] + dx * 0.035 + s * 0.025, tip[1] - 0.06, tip[2] + dz * 0.035 - c * 0.025];
      g.tri(top, left, low, n, n, n, grey(1.1), grey(0.9), grey(0.8), 1);
      g.tri(top, low, right, n, n, n, grey(1.1), grey(0.8), grey(0.9), 1);
    }
  }
  return Float32Array.from(g.values);
}

// Vertex part codes: 0 plain, FOLIAGE takes the leaf pattern, 1 takes the flower colour.
const FOLIAGE = 0.3;

// A maquis shrub: overlapping lumpy lobes with leaf sprigs breaking the outline
// and flower flecks (part 1) that open in the species' bloom window.
function shrubMesh() {
  const g = builder();
  const lobes = [[0, 0, 0.55, 0.52, 0.50], [-0.34, 0.12, 0.38, 0.36, 0.34], [0.33, -0.08, 0.42, 0.40, 0.36],
    [0.06, 0.32, 0.34, 0.33, 0.30], [-0.05, -0.32, 0.36, 0.34, 0.31], [0.12, 0.05, 0.78, 0.30, 0.28]];
  const sides = 7, rows = [-0.5, 0.2, 0.78];
  lobes.forEach(([x, z, y, r, ry], li) => {
    const ring = rows.map((lat, row) => Array.from({ length: sides }, (_, i) => {
      const a = (i + 0.37 * row + li) * TAU / sides;
      const radial = Math.sqrt(1 - lat * lat);
      const bump = 1 + 0.16 * (unit(li, row, i, 41) - 0.5);
      const p = [x + Math.cos(a) * radial * r * bump, Math.max(0, y + lat * ry * bump), z + Math.sin(a) * radial * r * bump];
      const n = norm([Math.cos(a) * radial, lat * 1.2 + 0.25, Math.sin(a) * radial]);
      // Self-shadowed interior and a sunlit crown.
      const s = 0.30 + 0.85 * clamp01(p[1] / 1.0) * (0.75 + 0.5 * unit(li, row, i, 42));
      return { p, n, s: grey(s) };
    }));
    const top = { p: [x, y + ry, z], n: [0, 1, 0], s: grey(1.15) };
    for (let row = 1; row < rows.length; row++) for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, a = ring[row - 1], b = ring[row];
      g.tri(a[i].p, b[i].p, b[j].p, a[i].n, b[i].n, b[j].n, a[i].s, b[i].s, b[j].s, FOLIAGE);
      g.tri(a[i].p, b[j].p, a[j].p, a[i].n, b[j].n, a[j].n, a[i].s, b[j].s, a[j].s, FOLIAGE);
    }
    const last = ring.at(-1);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      g.tri(last[i].p, top.p, last[j].p, last[i].n, top.n, last[j].n, last[i].s, top.s, last[j].s, FOLIAGE);
    }
  });
  // Leaf sprigs: small pointed triangles poking out of the lobes.
  for (let i = 0; i < 40; i++) {
    const a = i * 2.39996, lat = -0.2 + 1.1 * unit(i, 51);
    const [x, z, y, r, ry] = lobes[i % lobes.length];
    const radial = Math.sqrt(Math.max(0, 1 - Math.min(0.95, lat) ** 2));
    const dir = norm([Math.cos(a) * radial, lat, Math.sin(a) * radial]);
    const base = [x + dir[0] * r * 0.92, y + dir[1] * ry * 0.92, z + dir[2] * r * 0.92];
    const tip = [base[0] + dir[0] * 0.09, base[1] + dir[1] * 0.09 + 0.03, base[2] + dir[2] * 0.09];
    const side = norm(cross(dir, [0, 1, 0.01]));
    const l = [base[0] + side[0] * 0.07, base[1], base[2] + side[2] * 0.07];
    const rr = [base[0] - side[0] * 0.07, base[1], base[2] - side[2] * 0.07];
    const n = norm([dir[0], dir[1] + 0.6, dir[2]]);
    const s = 0.55 + 0.6 * clamp01(base[1]);
    g.tri(l, tip, rr, n, n, n, grey(s), grey(s * 1.2), grey(s), FOLIAGE);
  }
  // Flower flecks on the sunlit upper surface.
  for (let i = 0; i < 34; i++) {
    const a = i * 2.39996 + 0.7, lat = 0.15 + 0.8 * unit(i, 61);
    const [x, z, y, r, ry] = lobes[(i * 7) % lobes.length];
    const radial = Math.sqrt(1 - lat * lat);
    const dir = [Math.cos(a) * radial, lat, Math.sin(a) * radial];
    const c = [x + dir[0] * r * 1.02, y + dir[1] * ry * 1.02, z + dir[2] * r * 1.02];
    const size = 0.05 + 0.03 * unit(i, 62);
    const side = norm(cross(dir, [0.3, 1, 0.1]));
    const fwd = norm(cross(side, dir));
    const p = k => {
      const t = k * TAU / 3 + i;
      return [c[0] + (side[0] * Math.cos(t) + fwd[0] * Math.sin(t)) * size,
        c[1] + (side[1] * Math.cos(t) + fwd[1] * Math.sin(t)) * size + 0.01,
        c[2] + (side[2] * Math.cos(t) + fwd[2] * Math.sin(t)) * size];
    };
    const n = norm([dir[0], dir[1] + 1, dir[2]]);
    g.tri(p(0), p(1), p(2), n, n, n, grey(1), grey(0.92), grey(0.92), 1);
    g.tri(p(0.5), p(1.5), p(2.5), n, n, n, grey(0.95), grey(1), grey(0.9), 1);
  }
  return Float32Array.from(g.values);
}

// A fallen branch with two side twigs, lying along +X.
function branchMesh() {
  const g = builder();
  const limb = (from, to, r0, r1) => {
    const axis = norm(sub(to, from));
    const u = norm(cross(axis, [0, 1, 0.001])), v = norm(cross(u, axis));
    const ring = (p, r) => Array.from({ length: 5 }, (_, i) => {
      const a = i * TAU / 5, c = Math.cos(a), s = Math.sin(a);
      const n = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      return { p: [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n };
    });
    const a = ring(from, r0), b = ring(to, r1);
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5;
      const sa = grey(0.55 + 0.45 * clamp01(a[i].n[1] + 0.5)), sb = grey(0.55 + 0.45 * clamp01(b[i].n[1] + 0.5));
      const sj = grey(0.55 + 0.45 * clamp01(a[j].n[1] + 0.5)), tj = grey(0.55 + 0.45 * clamp01(b[j].n[1] + 0.5));
      g.tri(a[i].p, b[i].p, b[j].p, a[i].n, b[i].n, b[j].n, sa, sb, tj);
      g.tri(a[i].p, b[j].p, a[j].p, a[i].n, b[j].n, a[j].n, sa, tj, sj);
    }
  };
  limb([-0.5, 0.035, 0], [0.5, 0.025, 0.03], 0.045, 0.022);
  limb([0.05, 0.03, 0.01], [0.32, 0.05, 0.24], 0.018, 0.008);
  limb([-0.22, 0.035, 0], [-0.05, 0.03, -0.22], 0.02, 0.008);
  return Float32Array.from(g.values);
}

export const GROUND_COVER_MESHES = [stoneMesh(), tussockMesh(), stalksMesh(), shrubMesh(), branchMesh()];
export const GROUND_COVER_TRIANGLES = GROUND_COVER_MESHES.map(data => data.length / 30);

// ---------------------------------------------------------------- planning
// Sites are generated once per 16 m block of a tile and reused while the eye
// moves; only the distance selection runs on every refresh.
export const GROUND_COVER_BLOCK = 16;

function blockSites(tile, bx, by, season) {
  const { originX, originY, size, biome, zone } = tile;
  const sites = [];
  const gradient = [0, 0];
  const e0 = bx * GROUND_COVER_BLOCK, n0 = by * GROUND_COVER_BLOCK;
  for (let family = 0; family < FAMILY_CELL.length; family++) {
    const cell = FAMILY_CELL[family];
    const x0 = Math.floor(e0 / cell), x1 = Math.floor((e0 + GROUND_COVER_BLOCK) / cell);
    const y0 = Math.floor(n0 / cell), y1 = Math.floor((n0 + GROUND_COVER_BLOCK) / cell);
    for (let row = y0; row < y1; row++) for (let col = x0; col < x1; col++) {
      const hash = cellHash(col, row, zone * 7919 + 6113 + family * 131);
      const e = (col + 0.08 + 0.84 * (hash & 255) / 255) * cell;
      const n = (row + 0.08 + 0.84 * ((hash >>> 8) & 255) / 255) * cell;
      const x = e - originX, y = n - originY;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const [lc, cover] = tile.coverAt(x, y);
      // Upper bound before sampling the terrain: uplands and steep ground add at most 0.67.
      const flatMix = coverMix(lc, cover, biome, 0, 0);
      if (!flatMix) continue;
      const chance = (hash >>> 24) / 256;
      const bound = family === COVER_FAMILY.STONE ? 1.5 * Math.min(0.9, flatMix[family] + 0.67) :
        1.25 * (flatMix[family] + (family === COVER_FAMILY.SHRUB ? 0.1 : 0));
      if (chance >= bound) continue;
      // Patchy distribution: clumps of cover with open ground between.
      const patch = groundNoise(e / 9.3 + family * 17.1, n / 9.3 - family * 5.3);
      const clump = groundNoise(e / 2.7 + family * 3.9, n / 2.7 + 11.7);
      const cluster = family === COVER_FAMILY.SHRUB ? smooth(0.42, 0.72, patch * 0.8 + clump * 0.2) :
        family === COVER_FAMILY.STONE ? smooth(0.30, 0.70, patch) * (0.5 + clump) :
          smooth(0.18, 0.65, 0.7 * patch + 0.3 * clump) * 1.25;
      if (chance >= bound / 1.25 * cluster * (family === COVER_FAMILY.STONE ? 1.25 / 1.5 : 1)) continue;
      const ground = tile.sample(x, y, gradient);
      const slope = Math.hypot(gradient[0], gradient[1]);
      const mix = coverMix(lc, cover, biome, ground, slope);
      if (chance >= mix[family] * cluster) continue;
      if (family !== COVER_FAMILY.STONE && slope > 1.35) continue;
      const seed = ((hash >>> 16) & 255) / 255;
      const site = makeSite(family, { e, n, ground, gradient, seed, hash, tile, cover, season });
      if (tile.hardNear(x, y, site.clearance)) continue;
      sites.push(site);
    }
  }
  return sites;
}

// tiles: greenery tile records ({ zone, originX, originY, size, biome, coverAt, sample, hardNear }).
// eye: { zone, e, n, h }. cache: optional WeakMap reused between calls with the same season.
// Returns one site list per family, nearest first and capped.
export function planGroundCover(tiles, eye, qualityName, season, cache = new WeakMap()) {
  const quality = GROUND_COVER_QUALITY[qualityName] ?? GROUND_COVER_QUALITY.high;
  const reach = quality.reach;
  const radius = reach + GROUND_COVER_REFRESH;
  const groups = quality.limits.map(() => []);
  const B = GROUND_COVER_BLOCK;
  for (const tile of tiles) {
    if (!tile || tile.zone !== eye.zone) continue;
    const { originX, originY, size } = tile;
    if (eye.e + radius <= originX || eye.e - radius >= originX + size ||
        eye.n + radius <= originY || eye.n - radius >= originY + size) continue;
    let blocks = cache.get(tile);
    if (!blocks || blocks.season !== season) cache.set(tile, blocks = { season, map: new Map() });
    const bx0 = Math.floor(Math.max(originX, eye.e - radius) / B), bx1 = Math.floor((Math.min(originX + size, eye.e + radius) - 1e-6) / B);
    const by0 = Math.floor(Math.max(originY, eye.n - radius) / B), by1 = Math.floor((Math.min(originY + size, eye.n + radius) - 1e-6) / B);
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) {
      // Skip blocks whose nearest point is out of reach.
      const dx = Math.max(bx * B - eye.e, 0, eye.e - (bx + 1) * B), dy = Math.max(by * B - eye.n, 0, eye.n - (by + 1) * B);
      if (dx * dx + dy * dy >= radius * radius) continue;
      const key = bx * 65536 + by;
      let sites = blocks.map.get(key);
      if (!sites) blocks.map.set(key, sites = blockSites(tile, bx, by, season));
      for (const site of sites) {
        const siteReach = reach - 9 * site.seed;
        const distance2 = (site.e - eye.e) ** 2 + (site.n - eye.n) ** 2 + (site.h - eye.h) ** 2;
        if (distance2 >= (siteReach + GROUND_COVER_REFRESH) ** 2) continue;
        site.distance2 = distance2;
        site.reach = siteReach;
        groups[site.family].push(site);
      }
    }
    // Forget blocks well outside the selection so the cache stays bounded.
    if (blocks.map.size > 256) {
      for (const key of blocks.map.keys()) {
        const bx = Math.floor(key / 65536 + 1e-9), by = key - bx * 65536;
        if (Math.hypot((bx + 0.5) * B - eye.e, (by + 0.5) * B - eye.n) > 2.5 * radius) blocks.map.delete(key);
      }
    }
  }
  for (const [i, group] of groups.entries()) {
    group.sort((a, b) => a.distance2 - b.distance2 || a.hash - b.hash);
    if (group.length > quality.limits[i]) {
      group.length = quality.limits[i];
      // Fade to nothing before the first omitted site can come into range.
      const cutoff = Math.max(0, Math.sqrt(group.at(-1).distance2) - GROUND_COVER_REFRESH);
      for (const site of group) site.reach = Math.min(site.reach, cutoff);
    }
  }
  return groups;
}

function makeSite(family, { e, n, ground, gradient, seed, hash, tile, cover, season }) {
  const { biome } = tile;
  const dry = coverDryness(biome, season, ground);
  const r1 = unit(hash, 1), r2 = unit(hash, 2), r3 = unit(hash, 3);
  const yaw = r1 * TAU;
  const tone = 0.82 + 0.36 * r2;
  if (family === COVER_FAMILY.STONE) {
    // Mostly fist-sized to knee-high stones, a few larger blocks.
    const rocky = cover === COVER.ROCK || ground > 1250 ? 1 : 0;
    const size = 0.10 + 0.38 * r3 ** 2.4 + (r3 > 0.93 - 0.1 * rocky ? (0.4 + 0.5 * rocky) * r2 : 0);
    const pigment = stonePigment(biome, ground, e, n).map(v => v * tone);
    return { family, e, n, h: ground - 0.24 * size, yaw, sx: size * (0.8 + 0.5 * r2), sy: size * (0.7 + 0.5 * r1),
      sz: size, tilt: [gradient[0], gradient[1]], pigment, flower: [0, 0, 0, 0], seed, hash, clearance: 0.3 + size * 0.6 };
  }
  if (family === COVER_FAMILY.TUSSOCK) {
    const height = (CLOSED_CANOPY.has(cover) ? 0.24 : 0.30) + 0.30 * r3 * r3;
    const green = [0.085, 0.150, 0.036], straw = [0.33, 0.245, 0.095];
    const pigment = lerp3(green, straw, clamp01(dry * (0.75 + 0.4 * r2))).map(v => v * tone);
    return { family, e, n, h: ground - 0.03, yaw, sx: height * 0.9, sy: height, sz: height * 0.9,
      pigment, flower: [0, 0, 0, 0], seed, hash, clearance: 0.25 };
  }
  if (family === COVER_FAMILY.STALKS) {
    const height = 0.45 + 0.5 * r3;
    const green = [0.12, 0.18, 0.055], straw = [0.38, 0.30, 0.15];
    const ripe = clamp01(dry * 1.1 + windowed(season, 0.40, 0.52, 0.85, 0.95) * 0.4);
    const pigment = lerp3(green, straw, ripe).map(v => v * tone);
    // Seed heads: green in spring, pale straw when ripe.
    const head = lerp3([0.20, 0.23, 0.09], [0.50, 0.42, 0.25], ripe);
    return { family, e, n, h: ground - 0.02, yaw, sx: height * 0.8, sy: height, sz: height * 0.8,
      pigment, flower: [...head, 1], seed, hash, clearance: 0.25 };
  }
  if (family === COVER_FAMILY.SHRUB) {
    const species = shrubSpecies(biome, ground, cover, r3);
    const style = SHRUB_STYLE[species];
    const [width, height] = style.size;
    const scale = 0.65 + 0.75 * r2 * r2;
    const leaf = style.leaf.map((v, k) => v * tone * (1 + (k === 1 ? 0.08 : 0) * (r1 - 0.5)));
    const bloom = windowed(season, ...style.bloom);
    const open = bloom * (0.55 + 0.45 * r1);
    return { family, e, n, h: ground - 0.06, yaw, sx: width * scale * (0.85 + 0.3 * r1), sy: height * scale,
      sz: width * scale * (0.85 + 0.3 * r3), pigment: leaf, flower: [...style.flower, open], seed, hash,
      clearance: 0.45 + 0.6 * width * scale, species };
  }
  // Branch: weathered grey-brown wood.
  const length = 0.6 + 1.1 * r3 * r3;
  const pigment = [0.21, 0.17, 0.13].map(v => v * tone);
  return { family, e, n, h: ground + 0.01, yaw, sx: length, sy: 0.6 + 0.6 * r2, sz: length * 0.7,
    tilt: [gradient[0], gradient[1]], pigment, flower: [0, 0, 0, 0], seed, hash, clearance: length * 0.5 };
}

// Column-major instance matrix in the anchor frame (x east, y up, z south).
export function groundCoverMatrix(site, anchor, out = new Array(16)) {
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  // Ground-aligned frame for stones and branches, upright for plants.
  let up = [0, 1, 0];
  if (site.tilt) up = norm([-site.tilt[0], 1, site.tilt[1]]);
  let ax = norm(sub([c, 0, -s], up.map(v => v * (c * up[0] - s * up[2]))));
  const az = cross(ax, up);
  out[0] = ax[0] * site.sx; out[1] = ax[1] * site.sx; out[2] = ax[2] * site.sx; out[3] = 0;
  out[4] = up[0] * site.sy; out[5] = up[1] * site.sy; out[6] = up[2] * site.sy; out[7] = 0;
  out[8] = az[0] * site.sz; out[9] = az[1] * site.sz; out[10] = az[2] * site.sz; out[11] = 0;
  out[12] = site.e - anchor.e; out[13] = site.h; out[14] = anchor.n - site.n; out[15] = 1;
  return out;
}

// ---------------------------------------------------------------- rendering
const COVER_VERTEX = /* glsl */`
attribute vec4 aGcGrowth;
attribute vec4 aGcFlower;
attribute float aGcPart;
uniform vec3 gcEye;
uniform vec2 gcWind, gcOrigin;
uniform float gcTime, gcWindSpeed, gcFamily;
varying vec3 gcFlower;
varying float gcPart;
varying vec3 gcLocal;
`;

// Clustered leaves on shrub lobes: lit leaf faces, dark gaps between them,
// filtered to the mean once a leaf is smaller than a pixel.
const LEAF_PATTERN = /* glsl */`
float gcLeafLayer(vec3 q) {
  vec3 cell = floor(q);
  vec3 h = fract(sin(vec3(dot(cell, vec3(12.99, 78.23, 37.72)), dot(cell, vec3(39.35, 11.13, 83.15)),
    dot(cell, vec3(73.16, 52.41, 21.07)))) * 43758.55);
  // A jittered, tilted ellipse per cell.
  vec3 f = fract(q) - 0.5 - (h - 0.5) * 0.5;
  float c = cos(h.x * 6.28), s = sin(h.x * 6.28);
  vec2 leaf = vec2(c * f.x - s * f.z, s * f.x + c * f.z + f.y * 0.5);
  return (1.0 - smoothstep(0.16, 0.34, length(leaf * vec2(1.0, 1.9)))) * (0.75 + 0.5 * h.y);
}
float gcLeafShade(vec3 p) {
  vec3 q = p * vec3(10.0, 12.0, 10.0);
  float leaf = max(gcLeafLayer(q), 0.85 * gcLeafLayer(q * 1.37 + 0.5));
  float shade = 0.50 + 0.70 * leaf;
  float resolve = 1.0 - smoothstep(0.25, 0.9, length(fwidth(q)));
  return mix(0.92, shade, resolve);
}
`;

export function createGroundCover(ctx) {
  const { THREE } = ctx;
  const tiles = new Map();
  const batches = [];
  let root, plantMaterial, stoneMaterial, anchor, lastQuality, lastSeason, dirty = true;
  const cache = new WeakMap();
  let stats = { count: 0, draws: 0, triangles: 0 };
  const uniforms = {
    gcEye: { value: { x: 0, y: 0, z: 0 } }, gcOrigin: { value: { x: 0, y: 0 } },
    gcWind: ctx.uniforms?.uWindDir ?? { value: { x: 0.8, y: 0.6 } },
    gcTime: ctx.uniforms?.uTime ?? { value: 0 }, gcWindSpeed: ctx.uniforms?.uWindSpeed ?? { value: 2 },
  };

  function makeMaterial(plant) {
    const material = new THREE.MeshStandardMaterial({
      name: plant ? 'landscape.ground-cover' : 'landscape.ground-cover.stone',
      vertexColors: true, roughness: plant ? 0.82 : 0.9, metalness: 0,
      side: plant ? THREE.DoubleSide : THREE.FrontSide,
    });
    (material.userData ??= {}).lookGloss = false;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = COVER_VERTEX + shader.vertexShader
        .replace('#include <color_vertex>', `#include <color_vertex>
          gcFlower = aGcFlower.rgb * color.rgb;
          gcPart = aGcPart;
          gcLocal = position + aGcGrowth.y * 7.3;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            vec3 root = instanceMatrix[3].xyz;
            float fade = 1.0 - smoothstep(aGcGrowth.x - ${GROUND_COVER_FADE}.0, aGcGrowth.x, distance(gcEye, root));
            ${plant ? `
            // Sway grows with height; each plant keeps its own phase.
            float wave = sin(dot(root.xz + gcOrigin, vec2(0.37, 0.49)) + aGcGrowth.y * 6.28 + gcTime * 2.1);
            float gust = sin(dot(root.xz + gcOrigin, vec2(0.051, 0.043)) - gcTime * 0.7);
            float bend = transformed.y * transformed.y * (0.05 + min(gcWindSpeed, 18.0) * 0.012) *
              (0.55 + 0.45 * wave) * (0.75 + 0.25 * gust) * aGcGrowth.z;
            vec2 local = vec2(dot(normalize(instanceMatrix[0].xz), gcWind), dot(normalize(instanceMatrix[2].xz), gcWind));
            transformed.xz += bend * local;
            // Flowers stay closed outside the bloom window.
            if (aGcPart > 0.5 && aGcFlower.a < 0.08) transformed *= 0.0;
            ` : ''}
            transformed *= vec3(sqrt(fade), fade, sqrt(fade));
          }`);
      shader.fragmentShader = 'varying vec3 gcFlower;\nvarying float gcPart;\nvarying vec3 gcLocal;\n' + LEAF_PATTERN +
        shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          if (gcPart > 0.5) diffuseColor.rgb = gcFlower;
          else if (gcPart > 0.2) diffuseColor.rgb *= gcLeafShade(gcLocal);`);
      // Thin leaves and blades keep their sky-leaning normal on both faces.
      if (plant) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
    };
    material.customProgramCacheKey = () => material.name + '.3';
    ctx.services?.sky?.patchMaterial?.(material);
    return material;
  }

  function init() {
    root = new THREE.Group();
    root.name = 'landscape.ground-cover';
    ctx.scene.add(root);
    plantMaterial = makeMaterial(true);
    stoneMaterial = makeMaterial(false);
  }

  function geometryFor(data) {
    const geometry = new THREE.BufferGeometry();
    for (const [name, offset, size] of [['position', 0, 3], ['normal', 3, 3], ['color', 6, 3], ['aGcPart', 9, 1]]) {
      const values = new Float32Array(data.length / 10 * size);
      for (let i = 0; i < values.length / size; i++) values.set(data.subarray(i * 10 + offset, i * 10 + offset + size), i * size);
      geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
    }
    return geometry;
  }

  function batchFor(family, count, limit) {
    const existing = batches[family];
    if (existing && existing.capacity >= count) return existing;
    if (existing) release(existing.mesh);
    const geometry = geometryFor(GROUND_COVER_MESHES[family]);
    const capacity = Math.min(limit, Math.ceil(count / 256) * 256);
    const growth = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    const flower = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    growth.setUsage(THREE.DynamicDrawUsage);
    flower.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aGcGrowth', growth);
    geometry.setAttribute('aGcFlower', flower);
    const mesh = new THREE.InstancedMesh(geometry, family === COVER_FAMILY.STONE || family === COVER_FAMILY.BRANCH ?
      stoneMaterial : plantMaterial, capacity);
    mesh.name = 'landscape.ground-cover.' + Object.keys(COVER_FAMILY)[family].toLowerCase();
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    root.add(mesh);
    return batches[family] = { mesh, growth, flower, capacity };
  }

  function release(mesh) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.dispose();
  }

  function hide() {
    for (const batch of batches) if (batch) batch.mesh.count = 0;
    stats = { count: 0, draws: 0, triangles: 0 };
  }

  const matrix = new Array(16);
  return {
    add(key, tile) { if (tile) { tiles.set(key, tile); dirty = true; } },
    remove(key) { if (tiles.delete(key)) dirty = true; },
    update(eye, quality, rawSeason, origin) {
      // Quantised so cached blocks survive the slow drift of the date.
      const season = Math.round(rawSeason * 200) / 200;
      if (!groundCoverEnabled(quality)) {
        if (lastQuality !== undefined) hide();
        lastQuality = undefined;
        return;
      }
      if (dirty || quality !== lastQuality || Math.abs(season - lastSeason) > 0.005 ||
          eye.zone !== anchor?.zone || (eye.e - anchor.e) ** 2 + (eye.n - anchor.n) ** 2 +
            (eye.h - anchor.h) ** 2 >= GROUND_COVER_REFRESH ** 2) {
        const { limits } = GROUND_COVER_QUALITY[quality];
        const plans = planGroundCover(tiles.values(), eye, quality, season, cache);
        anchor = eye;
        lastQuality = quality;
        lastSeason = season;
        dirty = false;
        stats = { count: 0, draws: 0, triangles: 0 };
        for (const [family, plan] of plans.entries()) {
          if (!plan.length) {
            if (batches[family]) batches[family].mesh.count = 0;
            continue;
          }
          if (!root) init();
          const { mesh, growth, flower } = batchFor(family, plan.length, limits[family]);
          const sway = family === COVER_FAMILY.SHRUB ? 0.25 : family === COVER_FAMILY.TUSSOCK ? 1 : 1.3;
          for (const [j, site] of plan.entries()) {
            mesh.instanceMatrix.array.set(groundCoverMatrix(site, anchor, matrix), j * 16);
            mesh.instanceColor.array.set(site.pigment, j * 3);
            growth.array.set([site.reach, site.seed, sway, 0], j * 4);
            flower.array.set(site.flower, j * 4);
          }
          mesh.count = plan.length;
          mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
          growth.needsUpdate = flower.needsUpdate = true;
          stats.count += plan.length;
          stats.draws++;
          stats.triangles += plan.length * GROUND_COVER_TRIANGLES[family];
        }
      }
      if (root && anchor) {
        root.position.set(...origin.local(anchor.e, anchor.n));
        Object.assign(uniforms.gcEye.value, { x: eye.e - anchor.e, y: eye.h, z: anchor.n - eye.n });
        Object.assign(uniforms.gcOrigin.value, { x: anchor.e % (TAU / 0.37), y: -anchor.n % (TAU / 0.49) });
      }
    },
    stats: () => ({ ...stats }),
    dispose() {
      for (const batch of batches) if (batch) release(batch.mesh);
      batches.length = 0;
      plantMaterial?.dispose();
      stoneMaterial?.dispose();
      root?.removeFromParent();
      tiles.clear();
    },
  };
}
