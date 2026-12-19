import { ARCH, BF, STYLE } from '../../shared/enums.js';
import { METRO_MASK } from './metro-apartments.js';
import { BELT_WALL } from './regional-roofscapes.js';
import { MUTED, RENDER } from './suburban-belts.js';
import { hash32 } from '../../shared/hash.js';
import { scale } from '../engine/quality-budgets.js';
import { portoBayCount } from './porto.js';

// Everyday wall clutter at near detail: drainpipes, split-unit air
// conditioners, satellite dishes, laundry lines, cables and meter boxes.
// Everything is small geometry appended to a roof batch that the tile
// already owns (bld.roof.tile, falling back to bld.roof.flat), so it adds no
// material and no draw call. The module never edits the facade shader's
// openings. It places items only where the bay grid leaves bare masonry:
// wall ends, the piers between bays and the strip under each sill.
//
// Switch: `opts.wallClutter === false` or `?clutter=0` in the page URL
// (page threads, previews, tests) or `globalThis.PORTUGAL_WALL_CLUTTER = 0`
// (tile workers, which cannot see the page query). Default is on.
//
// Placement is deterministic. Each wall and bay hashes the building seed and
// the wall start point, never the build order or the camera. The camera only
// ranks candidates when the tile has a detail centre.

// Triangles per tile. The table is multiplied by the shared quality scale
// (Medium 1x, High 2x, Ultra 4x of the High baseline). Low and Medium keep
// their exact legacy geometry and get none.
export const WALL_CLUTTER_BUDGET = Object.freeze({ low: 0, medium: 0, high: 1800 });
export const WALL_CLUTTER_KINDS = Object.freeze(['pipe', 'ac', 'laundry', 'cable', 'dish', 'meter']);
// Share of the tile allowance each kind may claim before leftovers are
// pooled.
const SHARE = { pipe: .34, ac: .21, laundry: .13, cable: .12, dish: .06, meter: .06 };
const NEAR_RADIUS = 130;

const TAU = Math.PI * 2;
const up = [0, 0, 1];
const iron = 0x3d4143;
const PIPE_COLORS = [0x4d5052, 0x4d5052, 0x8b9193, 0x8b9193, 0x6e4a36, 0xdedbd2];
const LINEN = [0xf2efe6, 0xe6e2d3, 0xcfdde6, 0xe9cfc7, 0xd7e2c8, 0xf6f6f3, 0xe8d9a8, 0xb8cadc, 0xd9b8b0, 0xa7b9c9];
const AC_COLORS = [0xd9dbd6, 0xd2d4cf, 0xe3e3dd];
const DISH_COLORS = [0xcdd0cc, 0xe6e4dc, 0x6a6f70, 0xb7b9b5];
const SIDES = { 3: ring(3), 6: ring(6), 8: ring(8) };

function ring(n) { return Array.from({ length: n }, (_, i) => [Math.cos(i / n * TAU), Math.sin(i / n * TAU)]); }

// Per style odds. `pipe` is per wall end, `ac`/`dish`/`laundry`/`cable`
// per wall opportunity, `meter` per ground-floor wall end.
const REGION = {
  [STYLE.LISBOA_BAIXA_CHIADO]: { pipe: .30, ac: .035, dish: .03, laundry: .05, cable: .12, meter: .10 },
  [STYLE.LISBOA_ALFAMA_MOURARIA]: { pipe: .26, ac: .025, dish: .05, laundry: .30, cable: .26, meter: .12 },
  [STYLE.LISBOA_BAIRRO_ALTO]: { pipe: .30, ac: .03, dish: .05, laundry: .13, cable: .16, meter: .10 },
  [STYLE.LISBOA_AVENIDAS]: { pipe: .42, ac: .20, dish: .07, laundry: .01, cable: .04, meter: .08 },
  [STYLE.LISBOA_MODERN]: { pipe: .30, ac: .30, dish: .11, laundry: 0, cable: .03, meter: .06 },
  [STYLE.PORTO_HISTORIC]: { pipe: .32, ac: .04, dish: .04, laundry: .20, cable: .15, meter: .10 },
  [STYLE.PORTO_MODERN]: { pipe: .30, ac: .27, dish: .10, laundry: .01, cable: .03, meter: .06 },
  [STYLE.COIMBRA]: { pipe: .30, ac: .05, dish: .05, laundry: .10, cable: .13, meter: .10 },
  [STYLE.MADEIRA]: { pipe: .22, ac: .06, dish: .06, laundry: .16, cable: .11, meter: .08 },
  [STYLE.EVORA_HISTORIC]: { pipe: .18, ac: .02, dish: .04, laundry: .02, cable: .09, meter: .08 },
  [STYLE.ALENTEJO_WHITE]: { pipe: .13, ac: 0, dish: .04, laundry: 0, cable: .05, meter: .09 },
  [STYLE.ALGARVE]: { pipe: .16, ac: .06, dish: .05, laundry: .02, cable: .05, meter: .08 },
  [STYLE.SUBURBAN_GENERIC]: { pipe: .24, ac: .22, dish: .08, laundry: .02, cable: .04, meter: .08 },
  default: { pipe: .22, ac: .07, dish: .05, laundry: .03, cable: .06, meter: .08 },
};
const modernArch = new Set([ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY, ARCH.TOWER]);
const hostArch = new Set([ARCH.GENERIC, ARCH.POMBALINE_BLOCK, ARCH.HISTORIC_TOWNHOUSE, ARCH.ART_DECO_APARTMENT,
  ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY, ARCH.TOWER, ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE,
  ARCH.TERRACED_HOUSE, ARCH.HOTEL]);

export function wallClutterEnabled(opts = {}) {
  if (opts.wallClutter === false || opts.wallClutter === 0) return false;
  if (opts.wallClutter === true) return true;
  const flag = globalThis.PORTUGAL_WALL_CLUTTER;
  if (flag === 0 || flag === false || flag === '0') return false;
  try {
    const query = globalThis.location?.search;
    if (query && new URLSearchParams(query).get('clutter') === '0') return false;
  } catch { /* A sandboxed location is treated as the default. */ }
  return true;
}

const unit = (...values) => hash32(...values) / 4294967296;

// ---------------------------------------------------------------- geometry

// Smooth prism along any axis. Rings run counter-clockwise about p to q.
function tube(mesh, p, q, r, sides, color) {
  const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
  const length = Math.hypot(dx, dy, dz);
  if (length < 1e-4) return;
  const d = [dx / length, dy / length, dz / length];
  const ref = Math.abs(d[2]) > .95 ? [1, 0, 0] : up;
  let sx = d[1] * ref[2] - d[2] * ref[1], sy = d[2] * ref[0] - d[0] * ref[2], sz = d[0] * ref[1] - d[1] * ref[0];
  const sl = Math.hypot(sx, sy, sz);
  sx /= sl; sy /= sl; sz /= sl;
  const tx = d[1] * sz - d[2] * sy, ty = d[2] * sx - d[0] * sz, tz = d[0] * sy - d[1] * sx;
  const table = SIDES[sides];
  const start = mesh.count;
  mesh.reserve(sides * 2, sides * 6);
  for (const c of [p, q]) {
    for (const [ca, sa] of table) {
      const nx = ca * sx + sa * tx, ny = ca * sy + sa * ty, nh = ca * sz + sa * tz;
      mesh.vertex(c[0] + nx * r, c[1] + ny * r, c[2] + nh * r, nx, nh, -ny, c[0], c[1]);
    }
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    mesh.tri(start + i, start + j, start + sides + j);
    mesh.tri(start + i, start + sides + j, start + sides + i);
  }
  mesh.colorVertices(start, color);
}

// Convex polygon seen from both sides. `points` run counter-clockwise when
// seen from the side the normal `n` points to.
function sheet(mesh, points, n, color) {
  const count = points.length, start = mesh.count;
  mesh.reserve(count * 2, (count - 2) * 6);
  for (const [sign, order] of [[1, points], [-1, points]]) {
    for (const p of order) mesh.vertex(p[0], p[1], p[2], n[0] * sign, n[2] * sign, -n[1] * sign, p[0], p[1]);
  }
  for (let i = 2; i < count; i++) {
    mesh.tri(start, start + i - 1, start + i);
    mesh.tri(start + count, start + count + i, start + count + i - 1);
  }
  mesh.colorVertices(start, color);
}

// Shallow dish. The apex sits behind the rim so that both sides read.
function dish(mesh, c, n, radius, depth, color) {
  let ux = up[1] * n[2] - up[2] * n[1], uy = up[2] * n[0] - up[0] * n[2], uz = up[0] * n[1] - up[1] * n[0];
  const ul = Math.hypot(ux, uy, uz);
  ux /= ul; uy /= ul; uz /= ul;
  const vx = n[1] * uz - n[2] * uy, vy = n[2] * ux - n[0] * uz, vz = n[0] * uy - n[1] * ux;
  const start = mesh.count, table = SIDES[8];
  mesh.reserve(18, 48);
  const apex = [c[0] - n[0] * depth, c[1] - n[1] * depth, c[2] - n[2] * depth];
  const rim = table.map(([ca, sa]) => [c[0] + radius * (ca * ux + sa * vx),
    c[1] + radius * (ca * uy + sa * vy), c[2] + radius * (ca * uz + sa * vz)]);
  for (const sign of [1, -1]) {
    mesh.vertex(apex[0], apex[1], apex[2], n[0] * sign, n[2] * sign, -n[1] * sign, apex[0], apex[1]);
    for (const p of rim) mesh.vertex(p[0], p[1], p[2], n[0] * sign, n[2] * sign, -n[1] * sign, p[0], p[1]);
  }
  for (let i = 0; i < 8; i++) {
    const a = start + 1 + i, b = start + 1 + (i + 1) % 8;
    mesh.tri(start, a, b);
    mesh.tri(start + 9, start + 9 + 1 + (i + 1) % 8, start + 9 + 1 + i);
  }
  mesh.colorVertices(start, color);
}

// ----------------------------------------------------------------- layout

function frameOf(wall) {
  const { a, b, length } = wall;
  const ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length;
  return { ax: a[0], ay: a[1], ux, uy, len: length, ox: uy, oy: -ux,
    at: (u, d, z) => [a[0] + ux * u + uy * d, a[1] + uy * u - ux * d, z] };
}

function bayGrid(finish, wall) {
  const width = wall.width, count = finish.porto ? portoBayCount(width) : Math.max(1, Math.round(width / Math.max(finish.bay, 1)));
  const bay = width / count;
  const window = finish.profile?.window?.width ?? .46;
  const wide = finish.porto || finish.style === STYLE.ALENTEJO_WHITE || finish.style === STYLE.MINHO_GRANITE;
  const irregular = finish.profile?.bays?.rhythm === 'irregular' ? .08 : 0;
  // Window leaf plus the painted surround that the shader draws around it.
  const upper = Math.min(.86, window * (wide ? 1.28 : 1.07));
  const lower = finish.flags & BF.HAS_SHOPS ? .84 : Math.min(.86, Math.max(upper, .52));
  // Painted shutter leaves fill the whole pier on French-window streets and
  // reach about .4 m past the surround elsewhere. Balcony rails run wider than
  // the leaf.
  const shutters = (finish.appearance?.[1] & 128) !== 0;
  const surround = .24 + (shutters ? .39 : 0) + (finish.balcony ? .24 : 0);
  const full = shutters && Boolean(finish.historicStreet);
  const free = w => full ? 0 : Math.max(0, bay * ((1 - w) / 2 - irregular) - surround);
  return { count, bay, pier: free(upper), pierLow: free(lower), width };
}

function localTop(wall, u) { return wall.ha + (wall.hb - wall.ha) * u / wall.length; }

function floorsOf(finish, ground, top) {
  // Mirror the opening planner: a storey exists while its floor plus .66 m fits.
  let rows = 0;
  while (finish.ground + rows * finish.floor + .66 <= top - ground && rows < 12) rows++;
  return rows;
}

function paintOf(finish) {
  if (Number.isFinite(finish.color)) return finish.color;
  return 0xd9d0bd;
}

// -------------------------------------------------------------- candidates

export function wallClutterBatch(opts, tile) {
  const quality = opts.quality ?? 'high';
  if (!wallClutterEnabled(opts) || opts.detail !== 2 || (tile.level ?? opts.level ?? 0) !== 0 ||
      !['high', 'ultra'].includes(quality)) return;
  const allowance = Math.floor(scale(WALL_CLUTTER_BUDGET, quality));
  if (allowance < 20) return;
  const centre = opts.detailCenter;
  const radius = Math.min(opts.detailRadius ?? 150, NEAR_RADIUS);
  const candidates = [];

  function reach(x, y) {
    if (!centre) return 0;
    const d = Math.hypot(x - centre[0], y - centre[1]);
    return d <= radius ? d : -1;
  }

  function push(kind, seed, distance, cost, wall, frame, data) {
    candidates.push({ kind, cost, wall, frame, data,
      score: centre ? distance + 55 * unit(seed, 0x73636f72) : 1000 * unit(seed, 0x73636f72) });
  }

  // One closure per building. `court` marks walls of an inner courtyard.
  function walls(building, geometry, gradeAt, court = false) {
    const { finish, ground } = geometry;
    if (finish.key !== 'bld.facade' || finish.utility || !hostArch.has(finish.arch) || finish.roof?.covering === 'thatch' ||
        !(finish.floor >= 2.2) || !(finish.bay > 0) || !(finish.ground > 0) || geometry.min > .02) return;
    const profile = REGION[finish.style] ?? REGION.default;
    const modern = modernArch.has(finish.arch);
    const seed0 = finish.rawSeed ?? 0;
    const heavy = finish.historicStreet || finish.porto || finish.arch === ARCH.POMBALINE_BLOCK ||
      finish.style === STYLE.LISBOA_ALFAMA_MOURARIA;
    return wall => {
      const { length } = wall;
      if (length < 2.4) return;
      const top = Math.min(wall.ha, wall.hb);
      if (top - ground < 4.4) return;
      const mx = (wall.a[0] + wall.b[0]) * .5, my = (wall.a[1] + wall.b[1]) * .5;
      const distance = reach(mx, my);
      if (distance < 0) return;
      const frame = frameOf(wall);
      const key = hash32(seed0, Math.round(wall.a[0] * 8), Math.round(wall.a[1] * 8), Math.round(wall.ua * 8));
      const grid = bayGrid(finish, wall);
      const rows = floorsOf(finish, ground, top);
      const ctx = { building, geometry, finish, gradeAt, court, modern, heavy };
      // Drainpipes: one per chosen wall end, a corner or a party edge.
      for (const end of [0, 1]) {
        const p = profile.pipe * (modern ? .6 : 1) * (court ? 1.3 : 1);
        if (unit(key, 11, end) >= p * .9) continue;
        // Only true frontage ends. A cut inside a pitched wall would sit among the bays.
        if (end ? wall.ua + length < wall.width - .05 : wall.ua > .05) continue;
        const u = end ? length - .13 : .13;
        const z = Math.min(localTop(wall, u), end ? wall.hb : wall.ha);
        if (z - ground < 3.2) continue;
        // Stagger a pair at the two ends of the same wall: keep the
        // street-facing corner and drop the other half the time.
        if (end === 1 && unit(key, 12) < .5 && unit(key, 11, 0) < p * .9) continue;
        const storeys = Math.max(1, Math.round((z - ground) / finish.floor));
        push('pipe', key + end, distance, 26 + storeys * 14, wall, frame, { ...ctx, u, end, top: z, variant: unit(key, 13, end) });
      }
      // Meter box at a ground-floor wall end of a street wall.
      if (!court && wall.groundAccess && !(finish.flags & BF.HAS_SHOPS) && grid.pierLow > .62 && length > 3.6) {
        for (const end of [0, 1]) {
          if (unit(key, 21, end) >= profile.meter * .5) continue;
          if (end ? wall.ua + length < wall.width - .05 : wall.ua > .05) continue;
          const u = end ? length - .42 : .42;
          push('meter', key + 21 + end, distance, 34, wall, frame, { ...ctx, u, end });
        }
      }
      if (rows < 1 || length < 3.1) return;
      // The remaining clutter shares one gate so that bare walls stay common.
      if (unit(key, 31) >= (court ? .66 : .5)) return;
      const boundaries = [];
      for (let k = 0; k <= grid.count; k++) {
        const u = k * grid.bay - wall.ua;
        if (u > .24 && u < length - .24) boundaries.push({ k, u });
      }
      // Air conditioners sit in a pier, at mid window height, above row zero.
      // Metro and suburban belt apartment fronts draw loggias and balconies per window in
      // the shader. Nothing that needs open wall (units, dishes, lines) goes there.
      const loggia = Boolean(finish.metro || finish.metroBelt || (wall.motif & METRO_MASK) || (wall.placement & BELT_WALL) ||
        (wall.material >= RENDER && wall.material <= MUTED + 1));
      const pAc = loggia ? 0 : profile.ac * (finish.arch === ARCH.MODERN_APARTMENT ? 1.4 : 1) * (court ? 1.5 : 1);
      if (pAc > 0) for (let row = 1; row <= rows; row++) {
        for (const { k, u } of boundaries) {
          const free = k === 0 || k === grid.count ? grid.pier * .75 : grid.pier;
          if (free < .5 || Math.min(u, length - u) < .42 || unit(key, 41, row, k) >= pAc * 2) continue;
          const z = ground + finish.ground + (row - 1) * finish.floor + finish.floor * .36;
          if (z + .6 > Math.min(localTop(wall, u - .4), localTop(wall, u + .4)) - .5) continue;
          push('ac', key + row * 7 + k, distance, 70, wall, frame, { ...ctx, u, z, row, variant: unit(key, 42, row, k) });
        }
      }
      // Modern blocks have wide windows and almost no pier. There the unit hangs
      // under the sill of a plain window, where the default opening profile
      // leaves about .85 m of wall above the floor slab. Period fronts have
      // lower sills and balconies replace the window, so both are excluded.
      if (pAc > 0 && finish.arch === ARCH.MODERN_APARTMENT && !finish.balcony && !finish.historicStreet && grid.pier < .4) {
        const open = grid.bay * (finish.profile?.window?.width ?? .46);
        for (let row = 1; row <= rows && open >= .9; row++) {
          for (let k = 0; k < grid.count; k++) {
            const u = (k + .5) * grid.bay - wall.ua;
            if (Math.min(u, length - u) < .7 || unit(key, 43, row, k) >= pAc * 1.1) continue;
            const z = ground + finish.ground + (row - 1) * finish.floor + .36;
            if (z + .6 > Math.min(localTop(wall, u - .4), localTop(wall, u + .4)) - .5) continue;
            push('ac', key + row * 7 + k + 500, distance, 70, wall, frame, { ...ctx, u, z, row, variant: unit(key, 44, row, k) });
          }
        }
      }
      // Satellite dishes: upper floors of walls that face the southern sky.
      if (!loggia && rows >= 2 && profile.dish > 0 && frame.oy < .35 && unit(key, 51) < profile.dish * (court ? .5 : 1.4)) {
        const spots = boundaries.filter(({ k }) => grid.pier > .45 && k > 0 && k < grid.count);
        if (spots.length) {
          const spot = spots[Math.floor(unit(key, 52) * spots.length)];
          const row = Math.max(2, rows - Math.floor(unit(key, 53) * 2));
          const z = ground + finish.ground + (row - 1) * finish.floor + finish.floor * .52;
          if (z + .8 < Math.min(localTop(wall, spot.u - .4), localTop(wall, spot.u + .4)) - .4)
            push('dish', key + 52, distance, 52, wall, frame, { ...ctx, u: spot.u, z, row, variant: unit(key, 54) });
        }
      }
      if (court && !profile.laundry) return;
      // Laundry hangs under a sill between two piers, never in front of a
      // shop fascia or a first-floor balcony slab.
      if (!loggia && profile.laundry > 0 && unit(key, 61) < profile.laundry * (court ? 1.2 : 1)) {
        // Historic streets draw French windows with rails that stand on the slab,
        // so the line hangs just below the slab edge there and the washing is short.
        const low = Boolean(finish.historicStreet);
        const row = low ? 1 + Math.floor(unit(key, 62) * Math.max(1, rows - 1)) : 1 + Math.floor(unit(key, 62) * rows);
        const blocked = finish.balcony || (row === 1 && finish.flags & BF.HAS_SHOPS) || (low && rows < 2);
        const spans = [];
        for (let i = 0; i + 1 < boundaries.length; i++) {
          if (boundaries[i + 1].k === boundaries[i].k + 1) spans.push([boundaries[i], boundaries[i + 1]]);
        }
        if (!blocked && spans.length) {
          const pick = spans[Math.floor(unit(key, 63) * spans.length)];
          const z = low ? ground + finish.ground + row * finish.floor - .16 : ground + finish.ground + (row - 1) * finish.floor + .31;
          if (z + .2 < Math.min(localTop(wall, pick[0].u), localTop(wall, pick[1].u)) - .6)
            push('laundry', key + 61, distance, 120, wall, frame, { ...ctx, u0: pick[0].u, u1: pick[1].u, z, row, low, variant: unit(key, 64) });
        }
      }
      // Cables: a run along the wall under a floor line, or a span to the
      // facing building across a narrow street.
      if (!court && profile.cable > 0 && unit(key, 71) < profile.cable) {
        // The cable follows the spandrel just under a floor line: above every
        // lintel and below balcony slabs, so it never crosses a rail or a sash.
        const row = 1 + Math.floor(unit(key, 72) * Math.max(1, rows - 1));
        const z = ground + finish.ground + row * finish.floor - .22;
        if (rows >= 2 && z + .5 < Math.min(wall.ha, wall.hb) - .5) {
          const across = unit(key, 73) < (heavy ? .55 : .3);
          const u0 = across ? Math.max(.6, Math.min(length - .6, length * (.25 + .5 * unit(key, 74)))) : Math.max(.3, length * .05 + unit(key, 75) * length * .1);
          push('cable', key + 71, distance, across ? 70 : 90, wall, frame,
            { ...ctx, across, u0, u1: across ? u0 : Math.min(length - .3, u0 + 2.4 + unit(key, 76) * 5), z, row });
        }
      }
    };
  }

  // ---------------------------------------------------------------- emitters

  function pipeColor(c) {
    const r = Math.floor(c.variant * PIPE_COLORS.length * 1.4);
    return r >= PIPE_COLORS.length ? paintOf(c.finish) : PIPE_COLORS[r];
  }

  function drawPipe(mesh, box, c, { frame, wall }, party) {
    const { u, top, gradeAt, geometry } = c;
    const out = .15, r = .042;
    const [x, y] = frame.at(u, out, 0);
    const grade = gradeAt?.(x, y) ?? geometry.ground;
    const base = Math.max(grade, wall.bottom) - .03;
    const head = top - .36;
    if (head - base < 2.4) return false;
    // A neighbour standing in front of the wall would swallow the pipe.
    if (party && party.partyRanges({ a: wall.a, ux: frame.ux, uy: frame.uy, len: wall.length }, base, c.building, out + .05)
      .some(([from, to]) => from < u + .12 && to > u - .12)) return false;
    const color = pipeColor(c);
    const first = mesh.indexCount;
    tube(mesh, [x, y, base + .12], [x, y, head - .24], r, 6, color);
    const [hx, hy] = frame.at(u, .13, 0);
    box(mesh, hx, hy, head - .26, frame.ux, frame.uy, .17, .2, .26, color);
    const [sx, sy] = frame.at(u, .26, 0);
    box(mesh, sx, sy, base + .04, frame.ux, frame.uy, .085, .2, .085, color, 0);
    for (let z = base + .55; z < head - .35; z += 1.9) {
      const [bx, by] = frame.at(u, .075, 0);
      box(mesh, bx, by, z, frame.ux, frame.uy, .034, .15, .034, iron, 0);
    }
    return mesh.indexCount > first;
  }

  function drawAc(mesh, box, c, { frame, wall }, party) {
    const { u, z, variant } = c;
    const w = .66, h = .5, d = .26, gap = .06;
    if (party && party.partyRanges({ a: wall.a, ux: frame.ux, uy: frame.uy, len: wall.length }, z - .3, c.building, d + gap + .1)
      .some(([from, to]) => from < u + w / 2 && to > u - w / 2)) return false;
    const color = AC_COLORS[Math.floor(variant * AC_COLORS.length)];
    const first = mesh.indexCount;
    const sit = z + .06;
    for (const side of [-1, 1]) {
      const [bx, by] = frame.at(u + side * .22, (d + gap) * .5 + .02, 0);
      box(mesh, bx, by, z, frame.ux, frame.uy, .045, d + gap + .04, .06, iron, 0);
    }
    const [cx, cy] = frame.at(u, gap + d * .5, 0);
    box(mesh, cx, cy, sit, frame.ux, frame.uy, w, d, h, color, 3);
    // Fan grille on the face and a pair of louvres.
    const [gx, gy] = frame.at(u - .06, gap + d + .004, 0);
    box(mesh, gx, gy, sit + .07, frame.ux, frame.uy, .44, .014, .36, 0x5f6564, 0);
    for (const dz of [.13, .22]) {
      const [lx, ly] = frame.at(u - .06, gap + d + .012, 0);
      box(mesh, lx, ly, sit + dz, frame.ux, frame.uy, .44, .01, .018, 0x9ea3a1, 0);
    }
    const [px, py] = frame.at(u + .26, gap + d + .003, 0);
    box(mesh, px, py, sit + .1, frame.ux, frame.uy, .1, .01, .3, 0xa4a8a5, 0);
    return mesh.indexCount > first;
  }

  function drawDish(mesh, box, c, { frame, wall }, party) {
    const { u, z, variant, finish } = c;
    const radius = .3 + variant * .13, elevation = .38 + variant * .15;
    const dOut = radius * Math.sin(elevation) + .2;
    if (party && party.partyRanges({ a: wall.a, ux: frame.ux, uy: frame.uy, len: wall.length }, z - .4, c.building, dOut + .1)
      .some(([from, to]) => from < u + radius && to > u - radius)) return false;
    const color = variant < .25 ? paintOf(finish) : DISH_COLORS[Math.floor(variant * DISH_COLORS.length * .999)];
    const first = mesh.indexCount;
    const swing = (unit(finish.rawSeed ?? 0, Math.round(u * 8), 0x64697368) - .5) * .7;
    const axisOut = Math.cos(elevation), axisUp = Math.sin(elevation);
    // Turn the dish a little along the wall, as installers aim at the satellite.
    const along = Math.sin(swing) * axisOut, outward = Math.cos(swing) * axisOut;
    const n = [frame.ox * outward + frame.ux * along, frame.oy * outward + frame.uy * along, axisUp];
    const c0 = frame.at(u, dOut, z);
    dish(mesh, c0, n, radius, .075, color);
    const [ax, ay] = frame.at(u, dOut * .5 - .04, 0);
    box(mesh, ax, ay, z - .025, frame.ux, frame.uy, .05, dOut - .06, .05, iron, 0);
    const feed = [c0[0] + n[0] * .42, c0[1] + n[1] * .42, c0[2] + n[2] * .42];
    tube(mesh, c0, feed, .009, 3, iron);
    const [fx, fy, fz] = feed;
    box(mesh, fx, fy, fz - .025, frame.ux, frame.uy, .05, .05, .05, 0x2c2f30, 0);
    return mesh.indexCount > first;
  }

  function drawLaundry(mesh, box, c, { frame, wall }, party) {
    const { u0, u1, z, variant } = c;
    const out = .36, span = u1 - u0;
    if (span < 1.2 || span > 6.5) return false;
    if (party && party.partyRanges({ a: wall.a, ux: frame.ux, uy: frame.uy, len: wall.length }, z - .7, c.building, out + .1)
      .some(([from, to]) => from < u1 + .1 && to > u0 - .1)) return false;
    const first = mesh.indexCount;
    for (const u of [u0, u1]) {
      const [ax, ay] = frame.at(u, out * .5, 0);
      box(mesh, ax, ay, z - .018, frame.ux, frame.uy, .03, out, .036, iron, 1);
    }
    const sag = .06 + span * .022;
    const line = t => frame.at(u0 + span * t, out, z - .02 - 4 * sag * t * (1 - t));
    const pieces = 4;
    for (let i = 0; i < pieces; i++) tube(mesh, line(i / pieces), line((i + 1) / pieces), .008, 3, 0x8e8878);
    const cloths = Math.max(2, Math.min(6, Math.round(span / .75 + (variant - .5) * 2)));
    const n = [frame.ox, frame.oy, 0];
    const seed = c.finish.rawSeed ?? 0;
    let t = .5 / (cloths + 1);
    for (let i = 0; i < cloths; i++) {
      t += (1 / (cloths + 1)) * (.8 + .4 * unit(seed, u0 * 10, i, 0x636c6f));
      const centre = Math.min(.93, t);
      const colour = LINEN[Math.floor(unit(seed, i, Math.round(u0 * 4), 0x6c6e) * LINEN.length)];
      const kind = unit(seed, i, 0x6b6e64, Math.round(u0 * 4));
      const room = span / (cloths + 1) * .86;
      const drop = c.low ? .12 + .08 * unit(seed, i, 0x64726f) : .34 + .26 * unit(seed, i, 0x64726f);
      const w = Math.min(room, kind < .42 ? .55 + .3 * kind : .44);
      const [px, py, pz] = line(centre);
      const top = pz - .012;
      const at = (s, h) => [px + frame.ux * s, py + frame.uy * s, top + h];
      const tilt = (unit(seed, i, 0x7469) - .5) * .12;
      if (kind < .42) {
        sheet(mesh, [at(-w / 2, -drop), at(w / 2, -drop + tilt * w), at(w / 2, 0), at(-w / 2, 0)], n, colour);
      } else {
        const d = drop * .9, bw = w * .6;
        sheet(mesh, [at(-bw / 2, -d), at(bw / 2, -d), at(bw / 2, 0), at(-bw / 2, 0)], n, colour);
        sheet(mesh, [at(bw / 2, -d * .5), at(w / 2, -d * .36), at(w / 2, -d * .14), at(bw / 2, 0)], n, colour);
        sheet(mesh, [at(-w / 2, -d * .36), at(-bw / 2, -d * .5), at(-bw / 2, 0), at(-w / 2, -d * .14)], n, colour);
      }
    }
    return mesh.indexCount > first;
  }

  function opposite(c, { frame, wall }, party) {
    if (!party) return;
    const edge = { a: wall.a, ux: frame.ux, uy: frame.uy, len: wall.length };
    for (let d = 2.1; d <= 10.5; d += .35) {
      const spans = party.partyRanges(edge, c.z - .4, c.building, d);
      if (spans.some(([from, to, top]) => from < c.u0 - .25 && to > c.u0 + .25 && top > c.z + 1.4)) return d + .12;
    }
  }

  function drawCable(mesh, box, c, ctx, party) {
    const { frame, wall } = ctx;
    const { u0, u1, z, across } = c;
    const colour = unit(c.finish.rawSeed ?? 0, Math.round(u0 * 8), 0x636162) < .7 ? 0x1f2223 : 0x4a4d4f;
    const first = mesh.indexCount;
    if (across) {
      const reachD = opposite(c, ctx, party);
      if (!reachD || reachD < 2.6) return false;
      const sag = .09 + reachD * .03;
      const from = frame.at(u0, .05, z);
      const point = t => frame.at(u0, .05 + (reachD - .05) * t, z - 4 * sag * t * (1 - t));
      const parts = Math.max(4, Math.ceil(reachD / 1.1));
      for (let i = 0; i < parts; i++) tube(mesh, point(i / parts), point((i + 1) / parts), .011, 3, colour);
      box(mesh, from[0] + frame.ox * .015, from[1] + frame.oy * .015, z - .035, frame.ux, frame.uy, .06, .07, .07, iron, 1);
      return mesh.indexCount > first;
    }
    if (party && party.partyRanges({ a: wall.a, ux: frame.ux, uy: frame.uy, len: wall.length }, z - .3, c.building, .12)
      .some(([from, to]) => from < u1 && to > u0)) return false;
    const span = u1 - u0;
    if (span < 1.5) return false;
    const stops = Math.max(2, Math.round(span / 1.7));
    const point = (i, sub) => {
      const t = (i + sub) / stops;
      const sag = sub ? .05 : 0;
      return frame.at(u0 + span * t, .07, z - sag);
    };
    for (let i = 0; i < stops; i++) {
      tube(mesh, point(i, 0), point(i, .5), .011, 3, colour);
      tube(mesh, point(i, .5), point(i + 1, 0), .011, 3, colour);
    }
    for (let i = 0; i <= stops; i++) {
      const [x, y] = frame.at(u0 + span * i / stops, .035, 0);
      box(mesh, x, y, z - .035, frame.ux, frame.uy, .05, .07, .07, iron, 0);
    }
    return mesh.indexCount > first;
  }

  function drawMeter(mesh, box, c, { frame, wall }) {
    const { u, gradeAt, geometry } = c;
    const [x, y] = frame.at(u, .07, 0);
    const base = Math.max(gradeAt?.(x, y) ?? geometry.ground, wall.bottom) + 1.12 + .16 * unit(c.finish.rawSeed ?? 0, Math.round(u * 8), 0x6d74);
    const first = mesh.indexCount;
    box(mesh, x, y, base, frame.ux, frame.uy, .3, .14, .42, 0xc9cbc6, 3);
    const [fx, fy] = frame.at(u, .145, 0);
    box(mesh, fx, fy, base + .06, frame.ux, frame.uy, .22, .012, .3, 0xa5a8a3, 0);
    const [wx, wy] = frame.at(u, .156, 0);
    box(mesh, wx, wy, base + .19, frame.ux, frame.uy, .12, .008, .07, 0x2b3236, 0);
    return mesh.indexCount > first;
  }

  const DRAW = { pipe: drawPipe, ac: drawAc, dish: drawDish, laundry: drawLaundry, cable: drawCable, meter: drawMeter };

  // Draw the best-ranked candidates until the allowance is spent. Each kind
  // first takes its own share, then the remainder is pooled.
  function emit(mesh, box, party) {
    if (!candidates.length) return { triangles: 0, counts: {}, items: [] };
    candidates.sort((a, b) => a.score - b.score || a.cost - b.cost);
    const counts = {}, spent = {}, taken = new Set(), items = [];
    let total = 0;
    const limit = kind => Math.floor(allowance * (SHARE[kind] ?? .1));
    const tryDraw = candidate => {
      const before = mesh.indexCount, firstVertex = mesh.count;
      let ok = false;
      try { ok = DRAW[candidate.kind](mesh, box, candidate.data, candidate, party); }
      catch { ok = false; }
      if (!ok) return 0;
      const triangles = (mesh.indexCount - before) / 3;
      counts[candidate.kind] = (counts[candidate.kind] ?? 0) + 1;
      // Tile-local site of the item (x, y, mid height, style, outward x, y) for audits and captures.
      let low = Infinity, high = -Infinity;
      for (let v = firstVertex; v < mesh.count; v++) {
        low = Math.min(low, mesh.positions[v * 3 + 1]);
        high = Math.max(high, mesh.positions[v * 3 + 1]);
      }
      items.push([candidate.kind, mesh.positions[firstVertex * 3], -mesh.positions[firstVertex * 3 + 2], (low + high) / 2, candidate.data.finish.style, candidate.frame.ox, candidate.frame.oy]);
      spent[candidate.kind] = (spent[candidate.kind] ?? 0) + triangles;
      return triangles;
    };
    for (const pooled of [false, true]) {
      for (const candidate of candidates) {
        if (taken.has(candidate)) continue;
        if (total + candidate.cost * .6 > allowance) continue;
        if (!pooled && (spent[candidate.kind] ?? 0) + candidate.cost * .6 > limit(candidate.kind)) continue;
        taken.add(candidate);
        const used = tryDraw(candidate);
        total += used;
        if (total >= allowance) break;
      }
    }
    return { triangles: total, counts, items };
  }

  return { walls, emit, allowance, get candidates() { return candidates.length; } };
}
