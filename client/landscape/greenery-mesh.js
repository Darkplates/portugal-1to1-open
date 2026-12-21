import { GREENERY_FADE, GREENERY_QUALITY, GREENERY_REFRESH, PALETTES, greeneryPlan } from './greenery.js';
import { gardenSurface } from './rural-gardens.js';
import { groundCoverEnabled } from './ground-cover.js';

const TAU = Math.PI * 2;

function shape(make) {
  const values = [];
  function tri(a, b, c, part = 0) {
    const u = b.map((p, i) => p - a[i]), v = c.map((p, i) => p - a[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n) || 1;
    const normal = n.map(t => t / length);
    for (const point of [a, b, c]) {
      const light = part ? 1 : .72 + Math.min(point[1], 1) * .35;
      values.push(...point, ...normal, light, light, light, part);
    }
  }
  function blade(x, z, azimuth, height, spread, width, base = 0, part = 0) {
    const dx = Math.cos(azimuth), dz = Math.sin(azimuth);
    const a = [x - dz * width * .54, base, z + dx * width * .54];
    const b = [x + dz * width * .54, base, z - dx * width * .54];
    const c = [x + dx * spread * .42 + dz * width * .29, base + height * .60, z + dz * spread * .42 - dx * width * .29];
    const d = [x + dx * spread, base + height, z + dz * spread];
    tri(a, b, c, part);
    tri(a, c, d, part);
  }
  function blossom(x, y, z, size, angle, petals, tag = 0) {
    const centre = [x, y, z];
    for (let i = 0; i < petals; i++) {
      const a = angle + TAU * i / petals;
      const at = (turn, r, lift) => [x + Math.cos(a + turn) * r, y + lift, z + Math.sin(a + turn) * r];
      tri(at(-.35, size, size * .29), at(.35, size, size * .33), centre, tag + 1);
    }
    const r = size * .27;
    tri([x - r, y + .014, z - r], [x, y + .026, z + r], [x + r, y + .021, z - r], tag + 2);
  }
  make(tri, blade, blossom);
  return Float32Array.from(values);
}

const scrubClumps = [[-.25, .02, .7, .29], [.21, -.09, .89, .30], [.08, .27, .61, .26]];

function commonShrub(detail = false) {
  return shape((tri, blade, blossom) => {
    for (const [x, z, h, r] of scrubClumps) {
      if (!detail) {
        const crest = [x, h, z];
        const ring = Array.from({ length: 5 }, (_, i) => [x + Math.cos(i * TAU / 5) * r,
          h * (.59 - .061 * (i % 3)), z + Math.sin(i * TAU / 5) * r]);
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          tri(b, a, crest);
          tri(a, b, [x, .06, z]);
        }
      }
      blade(x, z, h * 5, h, .27, .16);
      blossom(x, h + .018, z, .13, r, 4);
    }
  });
}

// Four opaque plant batches. Each grass tuft has ten triangles, with neither
// alpha cards nor shadow passes. The other meshes use the same instance layout.
export const GREENERY_MESHES = [
  shape((_, blade) => {
    blade(0, -.05, .8, 1.02, .27, .053);
    blade(.11, .13, 2.4, .77, .31, .052);
    blade(-.12, .03, 4.1, .84, .28, .064);
    blade(.08, -.14, 5.2, .60, .33, .058);
    blade(-.17, .01, 2.9, .51, .25, .07);
  }),
  shape((tri, blade, blossom) => {
    blade(-.11, -.03, 2.1, .57, .28, .15);
    blade(.14, .04, .7, .46, .22, .13);
    blade(-.04, -.11, 5.2, .37, .31, .18);
    tri([-.14, 0, -.05], [-.08, 0, -.04], [-.18, .84, .10]);
    tri([.08, 0, .05], [.18, 0, .11], [.29, .65, .19]);
    tri([-.03, 0, -.12], [.04, 0, -.19], [.05, .48, -.21]);
    blossom(-.18, .84, .10, .17, .1, 6);
    blossom(.29, .65, .19, .13, .8, 5);
    blossom(.05, .48, -.21, .095, .54, 4);
  }),
  commonShrub(),
  shape((tri) => {
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6 + .17 * i, dx = Math.cos(a), dz = Math.sin(a);
      const stem = t => [dx * t * .58, .98 * t - .35 * t * t, dz * t * .58];
      for (const t of [.28, .46, .64, .81]) {
        const base = stem(t), tip = stem(t + .17);
        const w = .30 * (1 - t);
        tri(base, tip, [base[0] - dz * w + .062 * dx, base[1] + .04, base[2] + dx * w + .062 * dz]);
        tri(tip, base, [base[0] + dz * w + .062 * dx, base[1] + .028, base[2] - dx * w + .062 * dz]);
      }
    }
  }),
  // The Leonte sward spreads sideways with six overlapping blade fans.
  shape((_, blade) => {
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4, r = .11 + i * .028;
      blade(r * Math.cos(a), r * Math.sin(a), a, .73 + (i % 3) * .103, .32 + .023 * i, .085 + (i % 2) * .043);
    }
  }),
  // Low rosettes at the foot of two irregular stems. Each of the four head
  // shapes is enabled only on its species, using the existing part attribute.
  shape((tri, blade, blossom) => {
    blade(-.12, .04, 1.5, .47, .28, .105);
    blade(.11, -.05, 4.1, .41, .25, .088);
    tri([-.16, 0, .04], [-.10, 0, .04], [-.11, .83, .14]);
    tri([.07, 0, -.12], [.12, 0, -.12], [.19, .62, -.17]);
    blossom(-.11, .83, .14, .23, .14, 5, 10);
    blossom(.19, .62, -.17, .15, .55, 4, 10);
    blossom(-.11, .83, .14, .17, .24, 9, 20);
    blossom(.19, .62, -.17, .12, .55, 8, 20);
    for (const [x, y, z] of [[-.21, .83, .12], [-.08, .85, .10], [-.12, .87, .21], [.19, .62, -.17]]) {
      tri([-.11, .68, .14], [x-.014, y, z], [x+.014, y, z], 33);
      blossom(x, y, z, .077, .31, 5, 30);
    }
    for (let i = 0; i < 4; i++) {
      const a = i * 2.4, y = .90 - i * .118;
      blossom(-.11 + .089 * Math.cos(a), y, .14 + .085 * Math.sin(a), .095 - .008 * i, a, 5, 40);
    }
  }),
  // Folded, pointed leaves on trailing stems. The shaded underside remains
  // visible as the stems pass along the face of the stone.
  shape((tri) => {
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a), y = .2 + (i % 5) * .14;
      const x = (i / 9 - .5) * .92, z = (i % 3 - 1) * .23;
      const root = [x * .85, y - .12, z * .68], tip = [x + dx * .23, y + .16, z + dz * .28];
      const left = [x - dz * .095, y, z + dx * .13], right = [x + dz * .092, y - .08, z - dx * .13];
      const vein = [x + dx * .045, y + .055, z + dz * .072];
      tri(root, left, vein); tri(left, tip, vein); tri(tip, right, vein); tri(right, root, vein);
    }
  }),
  shape((tri, blade) => {
    for (const [x, y, z, w, h] of [[0, .21, 0, .18, .24], [-.22, .45, .05, .16, .26],
      [.17, .42, -.14, .17, .28], [-.34, .70, .08, .14, .25], [.27, .73, -.13, .15, .28]]) {
      const outline = Array.from({ length: 8 }, (_, j) => {
        const a = j * TAU / 8;
        return [x + Math.cos(a) * w, y + Math.sin(a) * h, z + Math.cos(a) * .046];
      });
      for (let j = 0; j < outline.length; j++) {
        const p = outline[j], q = outline[(j + 1) % outline.length];
        tri(p, q, [x, y, z + .064], 51);
        tri(q, p, [x, y, z - .064], 51);
      }
    }
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4;
      blade(Math.cos(a) * .054, Math.sin(a) * .071, a, .66 + (i % 3) * .15, .29 + (i % 4) * .078, .16, 0, 61);
    }
  }),
  // A scalloped foliage core with leaf pairs on the shoulders. The raised
  // sections of the lowest ring leave gaps where the branches meet the soil.
  shape(tri => {
    const rings = [[0, .39, .33], [.45, .57, .47], [.84, .52, .43], [.97, .35, .29]]
      .map(([y, w, d], j) => Array.from({ length: 10 }, (_, i) => {
        const angle = i * TAU / 10;
        const soften = v => Math.sign(v) * Math.abs(v) ** .65;
        const lobes = 1 + .105 * Math.sin(i * 2.4 + j * 1.7);
        const lift = j === 0 ? (i % 3 === 1 ? .20 : 0) : .064 * Math.sin(i * 2.4 + j);
        return [soften(Math.cos(angle)) * w * lobes, y + lift, soften(Math.sin(angle)) * d * lobes];
      }));
    for (let j = 1; j < rings.length; j++) for (let i = 0; i < 10; i++) {
      const k = (i + 1) % 10, low = rings[j - 1], high = rings[j];
      tri(low[i], high[i], high[k], j > 1 && (i + j) % 3 === 0 ? .25 : 0);
      tri(low[i], high[k], low[k], j > 1 && (i + j) % 3 === 0 ? .25 : 0);
    }
    for (let i = 0; i < 10; i++) {
      const k = (i + 1) % 10;
      tri(rings[3][i], [.065, 1.025, -.035], rings[3][k], i % 3 === 0 ? .25 : 0);
      const [x, y, z] = rings[i % 3 === 0 ? 1 : 2][i];
      const spread = i % 2 === 0 ? .105 : -.105;
      tri([x * .96 - z * spread, y - .11, z * .96 + x * spread],
        [x * 1.17 - z * spread, y + .13, z * 1.17 + x * spread],
        [x * 1.12 + z * spread, y + .03, z * 1.12 - x * spread], .25);
    }
  }),
  // Five small leaf sprays with species-specific clusters. Hydrangea has
  // compact heads, hibiscus large single flowers, and roses layered petals.
  shape((tri, blade, blossom) => {
    const tips = [[-.27, .61, .10], [.26, .78, -.10], [-.10, .91, -.16], [.09, .59, .25], [-.21, .71, -.22]];
    for (const [i, [x, y, z]] of tips.entries()) {
      const angle = i * 2.4;
      tri([x * .16, 0, z * .15], [x, y, z], [x * .16 + .034, 0, z * .15 - .03]);
      for (let j = 0; j < 3; j++) {
        blade(x * (.56 + .18 * j), z * (.62 + .18 * j), angle + j * 2.14, .21, .25, .17, y * (.37 + j * .16));
      }
      blade(x * .87, z * .94, angle + 1.7, .125, .22, .21, y * .72);
      for (let k = 0; k < 5; k++) {
        const a = angle + k * TAU / 5;
        blossom(x + Math.cos(a) * .094, y + (k === 0 ? .133 : .034 * (k % 3)), z + Math.sin(a) * .090, .078, a, 4, 70);
      }
      if (i % 2 === 0) blossom(x, y, z, .177, angle, 5, 80);
      for (let k = 0; k < 3; k++) {
        const a = angle + k * TAU / 3;
        blossom(x + Math.cos(a) * .087, y + .021 * k, z + Math.sin(a) * .076, .081, a, 5, 90);
      }
      if (i < 4) {
        blossom(x, y, z, .139, angle, 7, 100);
        blossom(x + .012, y + .039, z - .012, .090, angle + .34, 6, 100);
      }
    }
  }),
];

export const GREENERY_TRIANGLES = GREENERY_MESHES.map(geometry => geometry.length / 30);

function foliageTips(index, detail) {
  const leaves = shape(tri => {
    const hedge = index === 8;
    const count = 10 + 7 * detail;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a);
      const crown = i % 4 === 0;
      const r = crown ? .18 + .027 * (i % 7) : .39 + .019 * (i % 5);
      const y = crown ? .89 + .018 * (i % 5) : .27 + .092 * (i % 7);
      const spread = hedge ? .089 : .114;
      const stalk = [dx * (r - .087), y - .045, dz * (r - .087)];
      const vein = [dx * (r + .022), y + .072, dz * (r + .022)];
      const tip = [dx * (r + spread), y + .097, dz * (r + spread)];
      const left = [dx * r - dz * .064, y + .026, dz * r + dx * .064];
      const right = [dx * r + dz * .055, y + .035, dz * r - dx * .055];
      tri(stalk, left, vein, .25);
      tri(left, tip, vein, .25);
      tri(tip, right, vein);
      tri(right, stalk, vein);
    }
  });
  return leaves;
}

function clumpBody(clumps, sides, latitudes = [-.67, .20, .74]) {
  const data = [];
  for (const [x, z, bottom, top, rx, rz] of clumps) {
    const height = (top - bottom) / 2, mid = bottom + height;
    const rings = latitudes.map((latitude, row) => Array.from({ length: sides }, (_, i) => {
      const a = (i + .19 * row) * TAU / sides;
      const radial = Math.sqrt(1 - latitude * latitude);
      const u = Math.cos(a) * radial, v = Math.sin(a) * radial;
      const bulge = 1 + .085 * Math.sin(i * 2.4 + row);
      return vertex(u * bulge, latitude, v * bulge);
    }));
    function vertex(u, t, v) {
      const y = mid + t * height;
      const normal = [u / rx, t / height, v / rz];
      const length = Math.hypot(...normal);
      const shade = .54 + .46 * Math.min(1, Math.max(0, y) / .56);
      return [x + u * rx, y, z + v * rz, ...normal.map(value => value / length),
        shade, shade, shade, .375];
    }
    const foot = vertex(0, -1, 0), tip = vertex(0, 1, 0);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      data.push(...foot, ...rings[0][i], ...rings[0][j]);
      for (let row = 1; row < rings.length; row++) {
        const a = rings[row - 1], b = rings[row];
        data.push(...a[i], ...b[i], ...b[j], ...a[i], ...b[j], ...a[j]);
      }
      const last = rings.at(-1);
      data.push(...last[i], ...tip, ...last[j]);
    }
  }
  return data;
}

const hedgeClumps = [[-.265, .025, -.035, .96, .367, .47], [.27, -.04, -.04, 1.02, .36, .44],
  [.015, .105, -.045, .84, .35, .37]];
export function hedgeDetailEnabled() {
  const flag = globalThis.PORTUGAL_HEDGE_DETAIL;
  return !(flag === 0 || flag === false || flag === '0');
}

// A sheared hedge segment: a superellipsoid with a flat top and rounded side
// edges. Its ends are nearly square so neighbouring segments, which overlap by
// a third along the path, merge into one continuous hedge. The long faces stay
// plain: a ripple would repeat on every segment and read as a row of cushions.
export const HEDGE_BLOCK = Object.freeze({ halfLength: .58, halfDepth: .5, bottom: -.035, top: .98,
  ends: .14, sides: .3, ripple: 0 });

function hedgeBlock(sides, latitudes) {
  const { halfLength: rx, halfDepth: rz, bottom, top, ends, sides: round, ripple } = HEDGE_BLOCK;
  const half = (top - bottom) / 2, mid = bottom + half;
  const power = (value, exponent) => Math.sign(value) * Math.abs(value) ** exponent;
  const point = (azimuth, latitude, row) => {
    const c = Math.cos(azimuth), s = Math.sin(azimuth);
    const lc = Math.max(0, Math.cos(latitude)), ls = Math.sin(latitude);
    const wave = 1 + ripple * Math.sin(azimuth * 5 + row * 1.7) * Math.abs(lc);
    return [rx * power(lc, ends / 3) * power(c, ends), mid + half * power(ls, round),
      rz * power(lc, round) * power(s, round) * wave];
  };
  function vertex(azimuth, latitude, row) {
    const p = point(azimuth, latitude, row);
    // The normal comes from the surface tangents; the poles fall back to vertical.
    const d = 1e-3;
    const u = point(azimuth + d, latitude, row).map((value, i) => value - p[i]);
    const v = point(azimuth, latitude + d, row).map((value, i) => value - p[i]);
    let normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    let length = Math.hypot(...normal);
    if (length < 1e-9 || Math.abs(latitude) > 1.5) normal = [0, Math.sign(latitude), 0], length = 1;
    if (normal[0] * p[0] + normal[1] * (p[1] - mid) + normal[2] * p[2] < 0) length = -length;
    const shade = .54 + .46 * Math.min(1, Math.max(0, p[1]) / .56);
    return [...p, ...normal.map(value => value / length), shade, shade, shade, .375];
  }
  const data = [];
  const rings = latitudes.map((latitude, row) => Array.from({ length: sides }, (_, i) =>
    vertex((i + .5) * TAU / sides, latitude, row)));
  const foot = vertex(0, -Math.PI / 2, 0), crown = vertex(0, Math.PI / 2, 0);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    data.push(...foot, ...rings[0][i], ...rings[0][j]);
    for (let row = 1; row < rings.length; row++) {
      const a = rings[row - 1], b = rings[row];
      data.push(...a[i], ...b[i], ...b[j], ...a[i], ...b[j], ...a[j]);
    }
    data.push(...rings.at(-1)[i], ...crown, ...rings.at(-1)[j]);
  }
  return data;
}

const flowerClumps = [[-.235, .09, -.03, .68, .25, .25], [.24, -.1, -.02, .76, .25, .29],
  [-.048, -.228, 0, .85, .26, .23], [.055, .185, -.04, .69, .29, .30]];
const greeneryDetail = [1, 2].map(detail => ({
  2: Float32Array.from([...commonShrub(true), ...clumpBody(scrubClumps.map(([x, z, h, r]) =>
    [x, z, -.035, h, r, r]), detail === 2 ? 7 : 6, detail === 2 ? undefined : [-.62, .39])]),
  8: hedgeDetailEnabled() ?
    Float32Array.from(hedgeBlock(detail === 2 ? 16 : 12, detail === 2 ?
      [-1.25, -.8, -.3, .2, .65, 1.0, 1.25, 1.42] : [-1.15, -.45, .35, .9, 1.2, 1.42])) :
    Float32Array.from([...clumpBody(hedgeClumps, detail === 2 ? 9 : 7), ...foliageTips(8, detail).slice(0, 960)]),
  9: Float32Array.from([...GREENERY_MESHES[9], ...clumpBody(flowerClumps, detail === 2 ? 8 : 6), ...foliageTips(9, detail)]),
}));

export function greeneryMesh(index, quality) {
  const detail = quality === 'ultra' ? 1 : quality === 'high' ? 0 : -1;
  return greeneryDetail[detail]?.[index] ?? GREENERY_MESHES[index];
}

// Sheared hedge segments merge into one surface, so their tint varies less.
export function greeneryInstance(site, anchor, baseY = 0, sheared = false) {
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw), { height, width, seed, kind, flowers } = site;
  const x = site.e - anchor.e, z = anchor.n - site.n;
  const variation = !sheared ? .81 + .36 * seed : site.run == null ? .95 + .1 * seed : .95 + .08 * site.run + .02 * seed;
  const depth = site.depth ?? width;
  // A sheared segment leans with the ground along its length, so a run on a slope has one top.
  const lean = sheared ? Math.max(-.6, Math.min(.6, site.slope ?? 0)) : 0;
  const y = sheared && site.level != null ? site.level : site.h;
  return { matrix: [c * width, lean * width, -s * width, 0, 0, height, 0, 0, s * depth, 0, c * depth, 0,
    x, y - baseY, z, 1],
  growth: [site.reach, seed, flowers, kind],
  pigment: [...PALETTES[kind].map(value => value * variation), 1] };
}

// Plants drawn as open leaf surfaces rather than closed volumes: the sward and meadow grasses, the leaves of
// meadow, bed and wayside flowers, and fern fronds (kinds 0 to 8 and 13 to 21 of PLANT). On High and Ultra their
// shading normal leans to the sky, because this material has no sky light of its own and the underside of a
// leaning leaf otherwise renders black.
export const openLeafKind = kind => kind < 8.5 || (kind > 12.5 && kind < 21.5);
export const FERN_KIND = 14;
export const GREENERY_OPEN_LEAF = /* glsl */`
bool grOpenLeaf(float kind) { return kind < 8.5 || (kind > 12.5 && kind < 21.5); }
// Fern fronds take their own green, lighter towards the tip, instead of the pigment of the sward under them.
vec3 grFrondPigment(vec3 pigment, float kind, float height) {
  return kind == ${FERN_KIND}.0 && grUpright > 0.5 ? vec3(0.070, 0.155, 0.042) * (0.70 + 0.60 * height) : pigment;
}
`;

export const GREENERY_VERTEX = /* glsl */`
uniform vec3 grEye;
uniform vec2 grWind, grOrigin;
uniform float grTime, grWindSpeed;

vec3 grShape(vec3 p, mat4 stem, vec4 growth, float part) {
  vec3 root = stem[3].xyz;
  float fade = 1.0 - smoothstep(growth.x - ${GREENERY_FADE}.0, growth.x, distance(grEye, root));
  float wave = sin(dot(root.xz + grOrigin, vec2(0.37, 0.49)) + growth.y * 1.5 + grTime * 2.35);
  float bend = p.y * p.y * (0.09 + min(grWindSpeed, 18.0) * 0.013) * (wave * 0.57 + 0.43);
  if (growth.w >= 22.0) bend *= growth.w >= 25.0 && growth.w <= 27.0 ? 0.02 : 0.29;
  vec2 direction = normalize(stem[0].xz + vec2(0.0001, 0.0));
  p.xz += bend * vec2(dot(direction, grWind), dot(vec2(-direction.y, direction.x), grWind));
  p *= vec3(sqrt(fade), fade, sqrt(fade));
  if (part >= 70.0) {
    float species = part < 80.0 ? 30.0 : part < 90.0 ? 29.0 : part < 100.0 ? 28.0 : 31.0;
    if (species != growth.w || growth.z < 0.11) p = vec3(0.0);
  } else if (part >= 50.0) {
    if (floor(part * 0.1) + 20.0 != growth.w) p = vec3(0.0);
  } else if (part > 0.5) {
    if (growth.z < 0.11 || part >= 10.0 && floor(part * 0.1) + 17.0 != growth.w) p = vec3(0.0);
  }
  return p;
}

vec3 grColour(vec3 pigment, vec4 growth, float part) {
  if (part < 0.5) {
    if (growth.w == 27.0 && part > 0.0) return pigment * vec3(1.13, 1.25, 0.92);
    if (growth.w >= 5.5 && growth.w < 13.5) return vec3(0.083, 0.178, 0.046);
    if (growth.w > 14.5 && growth.w < 16.5 || growth.w >= 18.0 && growth.w <= 21.0)
      return vec3(0.093, 0.194, 0.054);
    if (growth.w >= 28.0) return vec3(0.089, 0.166, 0.044) * (0.79 + growth.y * 0.39);
    return pigment;
  }
  if (part >= 70.0) {
    if (growth.w == 29.0 && mod(part, 10.0) > 1.5) return vec3(0.87, 0.45, 0.035);
    if (growth.w == 30.0) return mix(vec3(0.45, 0.31, 0.73), pigment, growth.y);
    if (growth.w == 31.0) return mix(vec3(0.72, 0.093, 0.15), vec3(0.93, 0.73, 0.55), growth.y);
    return pigment;
  }
  if (part >= 50.0) return pigment;
  if (part >= 10.0) {
    float floralPart = mod(part, 10.0);
    if (floralPart > 2.5) return vec3(0.112, 0.194, 0.047);
    if (floralPart > 1.5 && growth.w == 18.0) return vec3(0.064, 0.035, 0.037);
    if (floralPart > 1.5 && growth.w == 19.0) return vec3(0.93, 0.51, 0.049);
    return pigment;
  }
  if (part > 1.5 && (growth.w < 9.5 || growth.w >= 14.5))
    return vec3(0.89, 0.52, 0.075);
  return pigment;
}
`;

export const GREENERY_LEAF_FRAGMENT = /* glsl */`
varying vec4 grLeafSurface;
float grLeafShade(vec4 surface) {
  if (surface.w < 0.9) return 1.0;
  vec3 p = surface.xyz * vec3(26.0, 19.0, 26.0);
  vec3 cell = floor(p);
  vec3 f = fract(p);
  vec3 leaf = f - 0.5;
  float phase = fract(dot(cell, vec3(0.1031, 0.11369, 0.13787)));
  float kernel = 1.0 - smoothstep(0.16, 0.42, length(leaf * vec3(1.0, 0.68, 1.0)));
  float detail = (0.25 + phase * 0.12) * kernel + (phase - 0.5) * 0.15;
  float resolve = 1.0 - smoothstep(0.24, 0.85, length(fwidth(p)));
  return 1.0 + resolve * (detail - 0.115);
}
`;

export function createGreenery(ctx) {
  const { THREE } = ctx;
  const tiles = new Map(), batches = [];
  let root, material, leafMaterial, beds, soilMaterial, anchor, lastQuality, lastSeason, dirty = true;
  let seen, job;
  const distance2 = (a, b) => (a.e - b.e) ** 2 + (a.n - b.n) ** 2 + (a.h - b.h) ** 2;
  const totals = () => ({ plants: 0, draws: 0, triangles: 0 });
  let stats = totals();
  const uniforms = {
    grEye: { value: { x: 0, y: 0, z: 0 } }, grOrigin: { value: { x: 0, y: 0 } },
    grWind: ctx.uniforms?.uWindDir ?? { value: { x: .8, y: .6 } },
    grTime: ctx.uniforms?.uTime ?? { value: 0 }, grWindSpeed: ctx.uniforms?.uWindSpeed ?? { value: 2 },
    // High and Ultra light grass blades with a sky-leaning normal on both faces.
    grUpright: { value: 0 },
  };

  function init() {
    root = new THREE.Group();
    root.name = 'landscape.greenery';
    ctx.scene.add(root);
    material = new THREE.MeshLambertMaterial({ name: 'landscape.greenery', vertexColors: true, side: THREE.DoubleSide });
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `attribute vec4 aGreeneryGrowth;
        attribute vec4 aGreeneryPigment;
        attribute float aGreeneryPart;
        ${GREENERY_VERTEX}\n` + shader.vertexShader
        .replace('#include <color_vertex>', `#include <color_vertex>
          vColor.rgb *= grColour(aGreeneryPigment.rgb, aGreeneryGrowth, aGreeneryPart);`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed = grShape(position, instanceMatrix, aGreeneryGrowth, aGreeneryPart);`);
      if (groundCoverEnabled('high')) {
        shader.uniforms.grUpright = uniforms.grUpright;
        shader.vertexShader = 'uniform float grUpright;\nvarying float grBlade;\n' + GREENERY_OPEN_LEAF + shader.vertexShader.replace(
          '#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          grBlade = grUpright * float(aGreeneryPart < 0.5 && grOpenLeaf(aGreeneryGrowth.w));
          if (grBlade > 0.5) objectNormal = normalize(objectNormal * 0.35 + vec3(0.0, 1.0, 0.0));`)
          .replace('grColour(aGreeneryPigment.rgb,', 'grColour(grFrondPigment(aGreeneryPigment.rgb, aGreeneryGrowth.w, position.y),');
        shader.fragmentShader = 'varying float grBlade;\n' + shader.fragmentShader.replace('#include <normal_fragment_begin>',
          '#include <normal_fragment_begin>\n if (grBlade > 0.5) normal = normalize(vNormal);');
      }
    };
    material.customProgramCacheKey = () => 'landscape.greenery.1';
  }

  function materialFor(data, index) {
    if (data === GREENERY_MESHES[index]) return material;
    if (leafMaterial) return leafMaterial;
    leafMaterial = new THREE.MeshLambertMaterial({ name: 'landscape.greenery-leaves', vertexColors: true, side: THREE.DoubleSide });
    leafMaterial.onBeforeCompile = shader => {
      material.onBeforeCompile(shader);
      shader.vertexShader = 'varying vec4 grLeafSurface;\n' + shader.vertexShader.replace(
        'transformed = grShape(position, instanceMatrix, aGreeneryGrowth, aGreeneryPart);',
        `transformed = grShape(position, instanceMatrix, aGreeneryGrowth, aGreeneryPart);
          grLeafSurface = vec4(position.xyz + aGreeneryGrowth.y, float(aGreeneryPart == 0.375));`);
      shader.fragmentShader = GREENERY_LEAF_FRAGMENT + shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.rgb *= grLeafShade(grLeafSurface);');
    };
    leafMaterial.customProgramCacheKey = () => 'landscape.greenery.leaves.1';
    return leafMaterial;
  }

  function geometryFor(data) {
    const geometry = new THREE.BufferGeometry();
    for (const [name, offset, size] of [
      ['position', 0, 3], ['normal', 3, 3], ['color', 6, 3], ['aGreeneryPart', 9, 1],
    ]) {
      const values = new Float32Array(data.length / 10 * size);
      for (let i = 0; i < values.length / size; i++) values.set(data.subarray(i * 10 + offset, i * 10 + offset + size), i * size);
      geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
    }
    return geometry;
  }

  function batchFor(index, count, limit, data) {
    if (batches[index]?.capacity >= count && batches[index].data === data) return batches[index];
    const old = batches[index];
    if (old) release(old.mesh);
    const geometry = geometryFor(data);
    const capacity = Math.min(limit, Math.ceil(count / 128) * 128);
    const growth = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    const pigment = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    growth.setUsage(THREE.DynamicDrawUsage);
    pigment.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aGreeneryGrowth', growth);
    geometry.setAttribute('aGreeneryPigment', pigment);
    const mesh = new THREE.InstancedMesh(geometry, materialFor(data, index), capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    root.add(mesh);
    return batches[index] = { mesh, growth, pigment, capacity, data };
  }

  function populateBeds(eye) {
    const surface = gardenSurface(tiles.values(), eye);
    if (beds) {
      beds.removeFromParent();
      beds.geometry.dispose();
      beds = undefined;
    }
    if (!surface.length) return;
    if (!root) init();
    soilMaterial ??= new THREE.MeshLambertMaterial({ name: 'landscape.garden-soil', vertexColors: true, side: THREE.DoubleSide });
    beds = new THREE.Mesh(geometryFor(surface), soilMaterial);
    root.add(beds);
    stats.draws++;
    stats.triangles += surface.length / 30;
  }

  function release(mesh) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.dispose();
  }

  return {
    add(key, tile) {
      if (tile) { tiles.set(key, tile); dirty = true; }
    },
    remove(key) {
      if (tiles.delete(key)) dirty = true;
    },
    // `budgetMs` spreads a new plan over several frames; without it the plan is complete when this returns. The plan
    // starts early enough to be ready before the eye leaves the margin of the previous one.
    update(eye, quality, season, origin, budgetMs = Infinity) {
      const jumped = !seen || seen.zone !== eye.zone || distance2(seen, eye) > 40 ** 2;
      seen = eye;
      const urgent = budgetMs === Infinity || jumped || !anchor || quality !== lastQuality;
      if (urgent) job = undefined;
      const reach = urgent ? GREENERY_REFRESH : GREENERY_REFRESH / 2;
      if (!job && (dirty || quality !== lastQuality || Math.abs(season - lastSeason) > .005 ||
          eye.zone !== anchor?.zone || distance2(eye, anchor) >= reach ** 2)) {
        job = { eye, season, plan: greeneryPlan(tiles.values(), eye, quality, season, { shrubs: !groundCoverEnabled(quality) }) };
        dirty = false;
      }
      let plans;
      if (job) {
        const until = urgent ? Infinity : performance.now() + budgetMs;
        do {
          const { done, value } = job.plan.next();
          if (done) plans = value;
        } while (!plans && performance.now() < until);
      }
      if (plans) {
        const { limits } = GREENERY_QUALITY[quality] ?? GREENERY_QUALITY.high;
        anchor = job.eye;
        lastQuality = quality;
        lastSeason = job.season;
        job = undefined;
        stats = totals();
        populateBeds(anchor);
        for (const [i, plan] of plans.entries()) {
          if (!plan.length) {
            if (batches[i]) batches[i].mesh.count = 0;
            continue;
          }
          if (!root) init();
          const data = greeneryMesh(i, quality);
          const sheared = i === 8 && data !== GREENERY_MESHES[8] && hedgeDetailEnabled();
          const { mesh, growth, pigment } = batchFor(i, plan.length, limits[i], data);
          for (const [j, site] of plan.entries()) {
            const values = greeneryInstance(site, anchor, 0, sheared);
            mesh.instanceMatrix.array.set(values.matrix, j * 16);
            growth.array.set(values.growth, j * 4);
            pigment.array.set(values.pigment, j * 4);
          }
          mesh.count = plan.length;
          mesh.instanceMatrix.needsUpdate = growth.needsUpdate = pigment.needsUpdate = true;
          stats.draws++;
          stats.plants += plan.length;
          stats.triangles += plan.length * data.length / 30;
        }
      }
      uniforms.grUpright.value = Number(groundCoverEnabled(quality));
      if (root) {
        root.position.set(...origin.local(anchor.e, anchor.n));
        Object.assign(uniforms.grEye.value, { x: eye.e - anchor.e, y: eye.h, z: anchor.n - eye.n });
        Object.assign(uniforms.grOrigin.value, { x: anchor.e % (TAU / .37), y: -anchor.n % (TAU / .49) });
      }
    },
    stats: () => ({ ...stats }),
    dispose() {
      for (const batch of batches) if (batch) release(batch.mesh);
      beds?.geometry.dispose();
      soilMaterial?.dispose();
      material?.dispose();
      leafMaterial?.dispose();
      root?.removeFromParent();
      tiles.clear();
    },
  };
}

