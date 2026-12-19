import { ARCH, ROOF, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { scale } from '../engine/quality-budgets.js';
import { PERIOD_FRONT } from './period-fronts.js';
import { trimOpenings } from './facade-relief.js';

// Building-scale trim on High and Ultra L0 walls: a crowning cornice with a
// stepped profile (a platibanda and coping on flat roofs), a string course at
// the ground-floor line and, on formal fronts, at the upper floor lines, a
// stone socle that follows the pavement with a chamfered top, and corner
// pilasters or quoins on free convex corners. Window furniture is not drawn
// here. Pieces are prisms appended to a roof batch the tile already owns, so
// they add no material or draw call, catch the sun on their tops and cast
// real shadow lines on the wall.
//
// Every profile is at least as tall as the band the facade shader paints at
// the same line (generic cornice, period cornice and stringer and their
// painted shadow), so where trim exists the painted band is hidden behind it
// and the shader is unchanged. Party walls, neighbours standing in front and
// ends that abut another building are left bare.
//
// Switch: `opts.wallTrim === false`, `?trim=0` in the page URL or
// `globalThis.PORTUGAL_WALL_TRIM = 0` or a worker name containing `trim=0`
// (tile workers, which cannot see the page query). Default is on.

// Triangles per tile before the shared quality scale (High 2x, Ultra 4x).
export const WALL_TRIM_BUDGET = Object.freeze({ low: 0, medium: 0, high: 14000 });
const NEAR_RADIUS = 170;

const unit = (...values) => hash32(...values) / 4294967296;

// Profiles list [height, projection] layers from the top of the wall down.
// Each covers its style's painted cornice and shadow band.
const PROFILE = {
  formal: [[.15, .34], [.11, .21], [.32, .055], [.07, .11]],
  porto: [[.14, .29], [.11, .16], [.22, .045]],
  plain: [[.12, .21], [.10, .11], [.15, .04]],
  white: [[.11, .12], [.26, .035]],
  modern: [[.08, .075], [.30, .03]],
};
const KIT = {
  formal: { profile: PROFILE.formal, course: 'formal', floors: .35, plinth: .68, corner: 'pilaster' },
  avenue: { profile: PROFILE.formal, course: 'formal', floors: .7, plinth: .6, corner: 'pilaster' },
  porto: { profile: PROFILE.porto, course: 'plain', floors: .55, plinth: 0, corner: 'quoins' },
  granite: { profile: PROFILE.plain, course: 'plain', floors: 0, plinth: .55, corner: 'quoins' },
  plain: { profile: PROFILE.plain, course: 'plain', floors: 0, plinth: .45, corner: null },
  alfama: { profile: PROFILE.plain, course: null, floors: 0, plinth: .42, corner: null },
  white: { profile: PROFILE.white, course: null, floors: 0, plinth: 0, corner: null },
  modern: { profile: PROFILE.modern, course: 'slab', floors: 0, plinth: 0, corner: null },
};
const STYLE_KIT = new Map([
  [STYLE.LISBOA_BAIXA_CHIADO, 'formal'], [STYLE.COIMBRA, 'formal'], [STYLE.BELEM, 'formal'],
  [STYLE.SINTRA_ROMANTIC, 'formal'], [STYLE.LISBOA_AVENIDAS, 'avenue'], [STYLE.AVEIRO_NOUVEAU, 'avenue'],
  [STYLE.PORTO_HISTORIC, 'porto'], [STYLE.MINHO_GRANITE, 'granite'], [STYLE.BEIRA_GRANITE, 'granite'],
  [STYLE.TRAS_OS_MONTES, 'granite'], [STYLE.LISBOA_ALFAMA_MOURARIA, 'alfama'], [STYLE.LISBOA_BAIRRO_ALTO, 'alfama'],
  [STYLE.ALENTEJO_WHITE, 'white'], [STYLE.EVORA_HISTORIC, 'white'], [STYLE.ALGARVE, 'white'],
  [STYLE.LISBOA_MODERN, 'modern'], [STYLE.PORTO_MODERN, 'modern'], [STYLE.SUBURBAN_GENERIC, 'modern'],
]);
const hostArch = new Set([ARCH.GENERIC, ARCH.POMBALINE_BLOCK, ARCH.HISTORIC_TOWNHOUSE, ARCH.ART_DECO_APARTMENT,
  ARCH.MODERN_APARTMENT, ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.HOTEL, ARCH.CIVIC,
  ARCH.SCHOOL]);
const modernArch = new Set([ARCH.MODERN_APARTMENT, ARCH.HOTEL, ARCH.SCHOOL]);

export function wallTrimEnabled(opts = {}) {
  if (opts.wallTrim === false || opts.wallTrim === 0) return false;
  if (opts.wallTrim === true) return true;
  const flag = globalThis.PORTUGAL_WALL_TRIM;
  if (flag === 0 || flag === false || flag === '0') return false;
  if (String(globalThis.name ?? '').includes('trim=0')) return false;
  try {
    const query = globalThis.location?.search;
    if (query && new URLSearchParams(query).get('trim') === '0') return false;
  } catch { /* A sandboxed location is treated as the default. */ }
  return true;
}

function mixHex(a, b, t) {
  const r = (a >> 16 & 255) * (1 - t) + (b >> 16 & 255) * t;
  const g = (a >> 8 & 255) * (1 - t) + (b >> 8 & 255) * t;
  const l = (a & 255) * (1 - t) + (b & 255) * t;
  return Math.round(r) << 16 | Math.round(g) << 8 | Math.round(l);
}

function kitFor(finish) {
  if (modernArch.has(finish.arch) && finish.style !== STYLE.LISBOA_AVENIDAS) return 'modern';
  if (finish.arch === ARCH.POMBALINE_BLOCK) return 'formal';
  return STYLE_KIT.get(finish.style) ?? 'plain';
}

// Tangent of the half turn at a convex ring corner at wall end `end`, or 0
// where the corner is concave, nearly straight, or not a ring vertex.
function cornerTurn(ring, point, wall, end) {
  let best = -1, bestD = .3 * .3;
  for (let i = 0; i < ring.length; i++) {
    const d = (ring[i][0] - point[0]) ** 2 + (ring[i][1] - point[1]) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best < 0) return 0;
  const n = ring.length, here = ring[best], other = ring[(best + (end ? 1 : n - 1)) % n];
  const vx = other[0] - here[0], vy = other[1] - here[1], vl = Math.hypot(vx, vy);
  if (vl < .05) return 0;
  const into = end ? [wall.ux, wall.uy] : [-wall.ux, -wall.uy];
  const cross = into[0] * vy / vl - into[1] * vx / vl, dot = into[0] * vx / vl + into[1] * vy / vl;
  // Outward is to the right of the ring, so a convex corner turns left.
  const turn = Math.atan2(end ? cross : -cross, dot);
  return turn < .5 || turn > 2.2 ? 0 : Math.tan(turn / 2);
}

function remaining(length, blocks, minimum) {
  let spans = [[0, length]];
  for (const [from, to] of blocks) {
    const next = [];
    for (const [s0, s1] of spans) {
      if (to <= s0 || from >= s1) next.push([s0, s1]);
      else {
        if (from > s0) next.push([s0, from]);
        if (to < s1) next.push([to, s1]);
      }
    }
    spans = next;
  }
  return spans.filter(([s0, s1]) => s1 - s0 >= minimum);
}

// One quad, wound so that its face points along `n` (east, north, up).
function quad(mesh, p, n) {
  const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
  const e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
  const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const flip = c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0;
  const start = mesh.count;
  mesh.reserve(4, 6);
  for (const q of p) mesh.vertex(q[0], q[1], q[2], n[0], n[2], -n[1], q[0], q[1]);
  if (flip) { mesh.tri(start, start + 2, start + 1); mesh.tri(start, start + 3, start + 2); }
  else { mesh.tri(start, start + 1, start + 2); mesh.tri(start, start + 2, start + 3); }
}

// A prism along the wall from u0 to u1, from the wall plane (slightly
// buried) out to `d`. Bottom and top may slope with the pavement; `bevel`
// leans the top face back to the wall as a chamfer.
function prism(mesh, w, u0, u1, d, b0, b1, t0, t1, color, { bottom = true, ends = true, bevel = 0 } = {}) {
  if (u1 - u0 < .01 || d < .005 || t0 - b0 < .005 || t1 - b1 < .005) return;
  const start = mesh.count;
  const at = (u, o, z) => [w.a[0] + w.ux * u + w.ox * o, w.a[1] + w.uy * u + w.oy * o, z];
  const back = -.02;
  const out = [w.ox, w.oy, 0];
  quad(mesh, [at(u0, d, b0), at(u1, d, b1), at(u1, d, t1), at(u0, d, t0)], out);
  if (bevel) {
    const rise = Math.min(bevel, d * .9);
    const len = Math.hypot(d, rise);
    quad(mesh, [at(u0, d, t0), at(u1, d, t1), at(u1, back, t1 + rise), at(u0, back, t0 + rise)],
      [w.ox * rise / len, w.oy * rise / len, d / len]);
  } else quad(mesh, [at(u0, d, t0), at(u1, d, t1), at(u1, back, t1), at(u0, back, t0)], [0, 0, 1]);
  if (bottom) quad(mesh, [at(u0, back, b0), at(u1, back, b1), at(u1, d, b1), at(u0, d, b0)], [0, 0, -1]);
  if (ends) {
    const rise = bevel ? Math.min(bevel, d * .9) : 0;
    quad(mesh, [at(u0, back, b0), at(u0, d, b0), at(u0, d, t0), at(u0, back, t0 + rise)], [-w.ux, -w.uy, 0]);
    quad(mesh, [at(u1, d, b1), at(u1, back, b1), at(u1, back, t1 + rise), at(u1, d, t1)], [w.ux, w.uy, 0]);
  }
  mesh.colorVertices(start, color);
}

export function wallTrimBatch(opts, tile) {
  const quality = opts.quality ?? 'high';
  if (!wallTrimEnabled(opts) || opts.detail !== 2 || (tile.level ?? opts.level ?? 0) !== 0 ||
      !['high', 'ultra'].includes(quality)) return;
  const allowance = Math.floor(scale(WALL_TRIM_BUDGET, quality));
  const ultra = quality === 'ultra';
  const centre = opts.detailCenter;
  const candidates = [];
  const roofColors = new Map();
  const capCodes = new Map();
  let ceramicEaves = () => false;

  function walls(building, geometry, gradeAt, court = false) {
    const { finish, ground, ring } = geometry;
    if (court || finish.key !== 'bld.facade' || finish.utility || finish.belaVista !== undefined ||
        !hostArch.has(finish.arch) || finish.roof?.covering === 'thatch' || finish.schist ||
        geometry.min > .02 || !(finish.floor >= 2.2) || !(finish.ground > 0) || !ring?.length) return;
    const name = kitFor(finish);
    const period = Boolean(finish.appearance?.[1] & PERIOD_FRONT);
    // Period fronts paint a deep cornice, a stringer over the shops and a
    // tall base whatever the style, so their trim is sized to cover them.
    const kit = period && name !== 'modern' ? { ...KIT[name], profile: PROFILE.formal, course: 'formal',
      plinth: KIT[name].plinth && Math.max(KIT[name].plinth, .7) } : KIT[name];
    const seed = finish.rawSeed ?? 0;
    const flatRoof = !geometry.pitch && geometry.roofShape === ROOF.FLAT;
    // One roll per building, so a whole front is dressed alike.
    const roll = unit(seed, 0x7472696d);
    const trim = Number.isFinite(finish.trim) ? finish.trim : 0xd8d0bc;
    const paint = Number.isFinite(finish.color) ? finish.color : 0xe6dfcf;
    const stone = name === 'white' ? (roll < .55 ? trim : mixHex(paint, 0xffffff, .35)) :
      name === 'modern' ? mixHex(paint, 0xd2cec4, .55) : mixHex(trim, 0xf4efe2, name === 'formal' ? .18 : .08);
    const ctx = { building, geometry, finish, gradeAt, kit, name, ring, ground, flatRoof, period, roll, stone,
      shade: mixHex(stone, 0x000000, .07),
      parapet: flatRoof && name !== 'modern' ? (finish.roof?.parapetHeight || .62 + finish.seed * .34) : 0,
      floors: kit.floors > 0 && !finish.balcony && roll < kit.floors,
      socle: kit.plinth > 0 && !finish.porto ? kit.plinth : 0 };
    return wall => {
      if (wall.length < 2 || !wall.groundAccess || Math.abs(wall.ha - wall.hb) > .05) return;
      const top = Math.min(wall.ha, wall.hb);
      if (top - ground < 2.9) return;
      const ux = (wall.b[0] - wall.a[0]) / wall.length, uy = (wall.b[1] - wall.a[1]) / wall.length;
      // Distance from the eye to the nearest point of the wall.
      const along = centre ? Math.max(0, Math.min(wall.length, (centre[0] - wall.a[0]) * ux + (centre[1] - wall.a[1]) * uy)) : 0;
      const distance = centre ? Math.hypot(wall.a[0] + ux * along - centre[0], wall.a[1] + uy * along - centre[1]) : 0;
      if (distance > NEAR_RADIUS) return;
      const frame = { a: wall.a, b: wall.b, length: wall.length, ux, uy, ox: uy, oy: -ux, ua: wall.ua,
        width: wall.width, bottom: wall.bottom, top };
      const storeys = Math.max(1, Math.round((top - ground - finish.ground) / finish.floor) + 1);
      const cost = 40 + (kit.course ? 20 : 0) + (ctx.floors ? 12 * (storeys - 2) : 0) + (ctx.socle ? 30 : 0) + 30;
      const order = centre ? distance : 200 * unit(seed, Math.round(wall.a[0] * 4), Math.round(wall.a[1] * 4));
      candidates.push({ c: ctx, w: frame, wallInfo: wall, cost, order });
      return true;
    };
  }

  function emit(mesh, party, eaved) {
    if (eaved) ceramicEaves = eaved;
    candidates.sort((a, b) => a.order - b.order);
    const counts = { cornice: 0, eave: 0, course: 0, plinth: 0, corner: 0, walls: 0 };
    let total = 0;
    for (const candidate of candidates) {
      if (total + candidate.cost > allowance) {
        if (candidate.cost > 80) continue;
        break;
      }
      const before = mesh.indexCount;
      drawWall(mesh, party, candidate, counts);
      const used = (mesh.indexCount - before) / 3;
      if (used) counts.walls++;
      total += used;
    }
    return { triangles: total, allowance, candidates: candidates.length, counts };
  }

  function drawWall(mesh, party, { c, w, wallInfo }, counts) {
    const { building, ground, kit, ring, stone, shade } = c;
    const edge = { a: w.a, ux: w.ux, uy: w.uy, len: w.length };
    // Party walls and buildings standing against the front at any height.
    const party0 = party ? party.partyRanges(edge, ground + .4, building, .3) : [];
    const free = remaining(w.length, party0.map(([from, to]) => [from - .05, to + .05]), .9);
    if (!free.length) return;
    const fronted = (z, depth) => party ? party.partyRanges(edge, z, building, depth)
      .map(([from, to]) => [from - .1, to + .1]) : [];
    // A wall end is open when nothing stands just past it, inside or in
    // front of the wall plane.
    const open = end => {
      if (!party) return true;
      const p = end ? w.b : w.a, dir = end ? 1 : -1;
      const probe = { a: p, ux: w.ux * dir, uy: w.uy * dir, len: .7 };
      return [-.12, .35].every(o => !party.partyRanges(probe, ground + .4, building, o * dir).length);
    };
    const ends = [0, 1].map(end => {
      const turn = cornerTurn(ring, end ? w.b : w.a, w, end);
      return { turn, open: turn > 0 && open(end) };
    });
    const span = (s0, s1, depth) => [
      s0 < .01 ? (ends[0].open ? -ends[0].turn * depth : 0) : s0,
      s1 > w.length - .01 ? w.length + (ends[1].open ? ends[1].turn * depth : 0) : s1,
    ];
    const top = w.top;

    // Crowning cornice, or a platibanda: coping at the top and the cornice
    // at the roof deck below it.
    // Pitched roofs: a beirado of two projecting clay courses at the eave,
    // unless the ceramic roof pass already laid its own, with the cornice
    // tucked under it.
    const clay = c.geometry.pitch && roofColors.get(building);
    const pitched = Boolean(c.geometry.pitch);
    const profile = pitched ? kit.profile.map(([h, d]) => [h, Math.min(d, .22)]) : kit.profile;
    const seat = c.parapet ? top - c.parapet : pitched ? top - .17 : top - .015;
    if (clay !== undefined && !ceramicEaves(building.id)) {
      const blocks = [...party0.map(([a, b]) => [a - .05, b + .05]), ...fronted(top - .2, .4)];
      const spans = remaining(w.length, blocks, .9);
      const first = mesh.count;
      for (const [j, depth] of [[0, .31], [1, .25]]) {
        const high = top + .025 - .086 * j, low = high - .097;
        const tone = mixHex(clay, 0x000000, .12 + .1 * j);
        for (const [s0, s1] of spans) {
          const [u0, u1] = span(s0, s1, depth);
          prism(mesh, w, u0, u1, depth, low, low, high, high, tone, { bevel: .03 });
        }
      }
      // Ceramic hosts grade their eave courses with the clay of the field.
      const code = capCodes.get(building);
      if (code && mesh.key === 'bld.roof.tile') mesh.roofFinish?.fill(code, first, mesh.count);
      if (spans.length) counts.eave++;
    }
    const crown = profile.reduce((h, [height]) => h + height, 0);
    if (seat - crown > ground + 2.2) {
      const blocks = [...party0.map(([a, b]) => [a - .05, b + .05]),
        ...fronted(seat - crown, profile[0][1] + .1)];
      const spans = remaining(w.length, blocks, .9);
      let z = seat;
      for (const [i, [height, depth]] of profile.entries()) {
        for (const [s0, s1] of spans) {
          const [u0, u1] = span(s0, s1, depth);
          prism(mesh, w, u0, u1, depth, z - height, z - height, z, z, i % 2 ? shade : stone);
        }
        z -= height;
      }
      if (c.parapet) {
        for (const [s0, s1] of remaining(w.length, [...party0, ...fronted(top - .4, .12)], .9)) {
          const [u0, u1] = span(s0, s1, .07);
          prism(mesh, w, u0, u1, .07, top - .07, top - .07, top + .02, top + .02, stone);
          const [v0, v1] = span(s0, s1, .03);
          prism(mesh, w, v0, v1, .03, top - .38, top - .38, top - .07, top - .07, shade, { bottom: true });
        }
      }
      if (spans.length) counts.cornice++;
    }

    // String courses: always at the ground-floor line where the style has
    // one, then at the upper floor lines on some formal fronts.
    const floor = c.finish.floor, groundLine = ground + c.finish.ground;
    const lines = [];
    if (kit.course && groundLine + 1.2 < seat - crown) lines.push([groundLine, true]);
    if (c.floors) {
      for (let z = groundLine + floor; z + 1.2 < seat - crown; z += floor) lines.push([z, false]);
    }
    let openings;
    for (const [z, first] of lines) {
      openings ??= trimOpenings(c.finish, wallInfo, ground);
      // Only openings that cut the band itself interrupt it.
      const [low, high] = kit.course === 'formal' && first ? [-.37, .065] : kit.course === 'slab' ? [-.2, .05] : [-.1, .06];
      const crossing = openings.filter(o => o.z0 < z - ground + high - .01 && o.z1 > z - ground + low + .01)
        .map(o => [o.x0 - .08, o.x1 + .08]);
      const spans = remaining(w.length, [...party0, ...fronted(z - .4, .2), ...crossing], .9);
      for (const [s0, s1] of spans) {
        if (kit.course === 'formal' && first) {
          // A tall fascia over the shops with a projecting drip on top.
          const [u0, u1] = span(s0, s1, .06), [v0, v1] = span(s0, s1, .12);
          prism(mesh, w, u0, u1, .06, z - .37, z - .37, z - .03, z - .03, stone, { bottom: true });
          prism(mesh, w, v0, v1, .12, z - .03, z - .03, z + .065, z + .065, shade);
        } else if (kit.course === 'slab') {
          const [u0, u1] = span(s0, s1, .045);
          prism(mesh, w, u0, u1, .045, z - .2, z - .2, z + .05, z + .05, stone);
        } else {
          const [u0, u1] = span(s0, s1, .07);
          prism(mesh, w, u0, u1, .07, z - .1, z - .1, z + .06, z + .06, stone);
        }
      }
      if (spans.length) counts.course++;
    }

    // Socle: pieces follow the pavement, with a chamfered top.
    if (c.socle && c.gradeAt) {
      openings ??= trimOpenings(c.finish, wallInfo, ground);
      const doors = openings.filter(o => o.kind !== 'window' || o.z0 < c.socle + .2).map(o => [o.x0 - .02, o.x1 + .02]);
      const spans = remaining(w.length, [...party0, ...fronted(ground + .3, .2), ...doors], .5);
      const depth = c.name === 'formal' ? .075 : .06;
      for (const [s0, s1] of spans) {
        const pieces = Math.max(1, Math.ceil((s1 - s0) / 3));
        const [u0, u1] = span(s0, s1, depth);
        const grade = u => {
          const g = c.gradeAt(w.a[0] + w.ux * u + w.ox * .25, w.a[1] + w.uy * u + w.oy * .25);
          return Math.max(Number.isFinite(g) ? g : ground, w.bottom);
        };
        for (let i = 0; i < pieces; i++) {
          const p0 = i ? s0 + (s1 - s0) * i / pieces : u0, p1 = i < pieces - 1 ? s0 + (s1 - s0) * (i + 1) / pieces : u1;
          const g0 = grade(Math.max(0, Math.min(w.length, p0))), g1 = grade(Math.max(0, Math.min(w.length, p1)));
          prism(mesh, w, p0, p1, depth, g0 - .2, g1 - .2, g0 + c.socle, g1 + c.socle, c.shade,
            { bottom: false, ends: i === 0 || i === pieces - 1, bevel: .045 });
        }
      }
      if (spans.length) counts.plinth++;
    }

    // Corners: a stone pilaster strip, or alternating quoins on Ultra.
    if (kit.corner && w.ua < .05 && Math.abs(w.ua + w.length - w.width) < .05) {
      openings ??= trimOpenings(c.finish, wallInfo, ground);
      for (const end of [0, 1]) {
        const { turn, open } = ends[end];
        if (!open || turn < .6) continue;
        const width = kit.corner === 'quoins' ? .34 : .42, depth = .045;
        if (openings.some(o => end ? o.x1 > w.length - width - .1 : o.x0 < width + .1)) continue;
        const ext = turn * depth;
        const u0 = end ? w.length - width : -ext, u1 = end ? w.length + ext : width;
        const g = c.gradeAt ? Math.max(c.gradeAt(...(end ? [w.b[0] + w.ox * .2, w.b[1] + w.oy * .2]
          : [w.a[0] + w.ox * .2, w.a[1] + w.oy * .2])) ?? ground, w.bottom) : ground;
        const from = g + (c.socle || 0), to = seat - crown;
        if (to - from < 2) continue;
        if (kit.corner === 'quoins' && ultra) {
          const course = .36, rows = Math.floor((to - from) / course);
          for (let r = 0; r < rows; r++) {
            const long = (r + end) % 2 === 0;
            const a = end ? (long ? w.length - width * 1.55 : u0) : u0;
            const b = end ? u1 : (long ? width * 1.55 : u1);
            prism(mesh, w, a, b, depth, from + r * course + .012, from + r * course + .012,
              from + (r + 1) * course - .012, from + (r + 1) * course - .012, r % 2 ? stone : shade,
              { bottom: true });
          }
        } else prism(mesh, w, u0, u1, depth, from, from, to, to, stone, { bottom: false });
        counts.corner++;
      }
    }
  }

  // Clay colour of a pitched roof, for its eave courses.
  const roofColor = (building, color, capCode = 0) => {
    roofColors.set(building, color);
    if (capCode) capCodes.set(building, capCode);
  };

  return { walls, emit, roofColor, allowance, get candidates() { return candidates.length; } };
}
