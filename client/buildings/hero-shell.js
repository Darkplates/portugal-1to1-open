import { ARCH, ROOF, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { heroDetailEnabled } from './hero-detail.js';
import { PERIOD_FRONT } from './period-fronts.js';
import { trimOpenings } from './facade-relief.js';
import { at, chamferBlock, cylinder, extrude, frameBox, frameNormal, mixHex, mottle, P, remaining, shadeHex, unitHash,
  wallFrame, wallSlab, Writer } from './hero-shell-geom.js';
import { heroRoofBatch, beiradoRow } from './hero-shell-roof.js';

// Hero detail, wall shell: the wall as a built thing on the buildings next to the camera. Only
// with the hero switch (hero-detail.js), High or Ultra, level-0 tiles. It takes the place of the
// wall trim pass (wall-trim.js) and has the same interface, so build.js swaps one for the other:
//   - a crowning cornice with a moulded profile (fascia, bead, ovolo, dentils, corona with soffit,
//     cyma) mitred round free corners, under a Portuguese beirado of clay tile ends in lime mortar,
//   - a deep fascia string course over the ground floor, thinner bands at the upper floor lines,
//   - a coursed, chamfered stone ground floor with recessed joints, cut round each opening, with a
//     flat arch of voussoirs and a projecting keystone over the openings, on a projecting socle,
//   - stone corner pilasters with a moulded base and capital, or bevelled quoins,
//   - an eave gutter with hopper heads, downpipes on brackets and a cast boot.
// Pieces go into the roof batch the tile already owns (vertex coloured, `stack` surface), so they
// light, shadow and fog like the existing trim. Openings are left to the window and door pass: the
// stonework stops at each opening's edge.

const NEAR_RADIUS = 120;
// Walls within this distance get the full stonework, the beirado of tile ends and the rainwater
// goods, nearest first within an allowance; the rest get the moulded cornice, courses and socle.
const FULL_RADIUS = 70;
export const HERO_WALL_TRIANGLES = 1200000;
const ROOF_RADIUS = 60;

const hostArch = new Set([ARCH.GENERIC, ARCH.POMBALINE_BLOCK, ARCH.HISTORIC_TOWNHOUSE, ARCH.ART_DECO_APARTMENT,
  ARCH.MODERN_APARTMENT, ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.HOTEL, ARCH.CIVIC,
  ARCH.SCHOOL]);
const modernArch = new Set([ARCH.MODERN_APARTMENT, ARCH.HOTEL, ARCH.SCHOOL]);
const formalStyles = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.COIMBRA, STYLE.BELEM, STYLE.SINTRA_ROMANTIC,
  STYLE.LISBOA_AVENIDAS, STYLE.AVEIRO_NOUVEAU]);
const graniteStyles = new Set([STYLE.PORTO_HISTORIC, STYLE.MINHO_GRANITE, STYLE.BEIRA_GRANITE, STYLE.TRAS_OS_MONTES]);
const whiteStyles = new Set([STYLE.ALENTEJO_WHITE, STYLE.EVORA_HISTORIC, STYLE.ALGARVE]);

// Profiles: strips of [out, up] points relative to the top of the moulding, bottom first.
function corniceProfile(scale = 1, reach = 1) {
  const s = v => v * scale, r = v => v * reach;
  return [
    P.line(-.02, s(-.95), r(.035), s(-.95)),
    P.line(r(.035), s(-.95), r(.035), s(-.70)),
    P.arc(r(.035), s(-.67), s(.03), -Math.PI / 2, Math.PI / 2, 5),
    P.arc(r(.06), s(-.50), s(.14), -Math.PI / 2, 0, 6).map(([d, z], i) => i === 0 ? [r(.035) + s(.0), z] : [d, z]),
    P.line(r(.06) + s(.14), s(-.50), r(.06) + s(.14), s(-.34)),
    P.line(r(.06) + s(.14), s(-.34), r(.50), s(-.34)),
    P.line(r(.50), s(-.34), r(.50), s(-.17)),
    P.line(r(.50), s(-.17), r(.53), s(-.17)),
    P.line(r(.53), s(-.17), r(.53), s(-.14)),
    [...P.arc(r(.53) + s(.065), s(-.14), s(.065), Math.PI, Math.PI / 2, 4),
      ...P.arc(r(.53) + s(.065), s(-.01), s(.065), -Math.PI / 2, 0, 4).slice(1)],
    P.line(r(.53) + s(.13), s(-.01), r(.53) + s(.13), 0),
    P.line(r(.53) + s(.13), 0, -.02, 0),
  ];
}
const CORNICE = {
  formal: { profile: corniceProfile(1, 1), height: .95, reach: .66, dentils: [.20, .31, -.46, -.35, .10, .19] },
  plain: { profile: corniceProfile(.55, .62), height: .52, reach: .40, dentils: null },
  white: { profile: corniceProfile(.4, .4), height: .38, reach: .27, dentils: null },
  modern: { profile: [P.line(-.02, -.30, .04, -.30), P.line(.04, -.30, .04, -.08), P.line(.04, -.08, .09, -.08),
    P.line(.09, -.08, .09, 0), P.line(.09, 0, -.02, 0)], height: .30, reach: .09, dentils: null },
};
// The deep fascia over the shops, with a cavetto and a drip on top.
const FASCIA = [
  P.line(-.02, -.38, .055, -.38), P.line(.055, -.38, .055, -.10),
  P.arc(.055, -.02, .08, -Math.PI / 2, 0, 5),
  P.line(.135, -.02, .135, .045), P.line(.135, .045, .11, .07), P.line(.11, .07, -.02, .07),
];
const BAND = [
  P.line(-.02, -.12, .06, -.12), P.line(.06, -.12, .06, -.04),
  P.arc(.06, .0, .04, -Math.PI / 2, Math.PI / 2, 5), P.line(.06, .04, .06, .06), P.line(.06, .06, -.02, .06),
];
const SOCLE = [
  P.line(-.02, -.25, .085, -.25), P.line(.085, -.25, .085, .0), P.line(.085, 0, .045, .05), P.line(.045, .05, -.02, .05),
];
const PILASTER_BASE = [
  P.line(-.02, 0, .13, 0), P.line(.13, 0, .13, .16),
  P.arc(.10, .19, .035, -Math.PI / 2, Math.PI / 2, 5).map(([d, z]) => [d + .03 * 0, z]),
  P.line(.10, .225, .085, .225), P.line(.085, .225, .085, .27), P.line(.085, .27, -.02, .27),
];
const PILASTER_SHAFT = [P.line(-.02, 0, .045, 0), P.line(.045, 0, .065, .02), P.line(.065, .02, .065, 1), P.line(.065, 1, -.02, 1)];
const PILASTER_CAP = [
  P.line(-.02, 0, .075, 0), P.line(.075, 0, .075, .05), P.arc(.075, .11, .06, -Math.PI / 2, 0, 5),
  P.line(.135, .11, .15, .11), P.line(.15, .11, .15, .20), P.line(.15, .20, -.02, .20),
];

function kitFor(finish) {
  if (modernArch.has(finish.arch) && finish.style !== STYLE.LISBOA_AVENIDAS) return 'modern';
  if (finish.arch === ARCH.POMBALINE_BLOCK || formalStyles.has(finish.style)) return 'formal';
  if (whiteStyles.has(finish.style)) return 'white';
  return graniteStyles.has(finish.style) ? 'granite' : 'plain';
}

// Tangent of the half turn at a convex ring corner at wall end `end`, or 0.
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
  const turn = Math.atan2(end ? cross : -cross, dot);
  return turn < .5 || turn > 2.2 ? 0 : Math.tan(turn / 2);
}

export function heroShellBatch(opts, tile) {
  const quality = opts.quality ?? 'high';
  if (!heroDetailEnabled(opts) || opts.detail !== 2 || (tile.level ?? opts.level ?? 0) !== 0 ||
      !['high', 'ultra'].includes(quality)) return;
  const centre = opts.detailCenter;
  const candidates = [];
  const roofColors = new Map();
  const roofs = heroRoofBatch(opts, centre, ROOF_RADIUS);
  // Buildings whose street walls this pass dresses; only their roofs are tiled, so a roof never
  // floats over a passage or stands on walls that are drawn some other way.
  const dressed = new Set();

  function walls(building, geometry, gradeAt, court = false) {
    const { finish, ground, ring } = geometry;
    if (court || finish.key !== 'bld.facade' || finish.utility || finish.belaVista !== undefined ||
        !hostArch.has(finish.arch) || finish.roof?.covering === 'thatch' || finish.schist ||
        geometry.min > .02 || !(finish.floor >= 2.2) || !(finish.ground > 0) || !ring?.length) return;
    const period = Boolean(finish.appearance?.[1] & PERIOD_FRONT);
    let name = kitFor(finish);
    if (period && name !== 'modern' && name !== 'formal') name = 'formal';
    const seed = finish.rawSeed ?? 0;
    const roll = unitHash(hash32(seed, 0x68657273));
    const trim = Number.isFinite(finish.trim) ? finish.trim : 0xd8d0bc;
    const paint = Number.isFinite(finish.color) ? finish.color : 0xe6dfcf;
    const stone = name === 'white' ? mixHex(paint, 0xffffff, .3) : name === 'modern' ? mixHex(paint, 0xd2cec4, .55) :
      name === 'granite' ? mixHex(trim, 0x9d978b, .35) : mixHex(trim, 0xefe8d8, .22);
    const flatRoof = !geometry.pitch && geometry.roofShape === ROOF.FLAT;
    const ctx = { building, geometry, finish, gradeAt, name, ring, ground, roll, stone, paint, seed,
      flatRoof, parapet: flatRoof && name !== 'modern' ? (finish.roof?.parapetHeight || .62 + finish.seed * .34) : 0,
      rusticated: name === 'formal' || name === 'granite',
      floors: name === 'formal' ? roll < .55 : name === 'plain' ? roll < .3 : false,
      gutter: !flatRoof && unitHash(hash32(seed, 0x67757474)) < .55 };
    return wall => {
      if (wall.length < 2 || !wall.groundAccess || Math.abs(wall.ha - wall.hb) > .05) return;
      const top = Math.min(wall.ha, wall.hb);
      if (top - ground < 2.9) return;
      const ux = (wall.b[0] - wall.a[0]) / wall.length, uy = (wall.b[1] - wall.a[1]) / wall.length;
      const along = centre ? Math.max(0, Math.min(wall.length, (centre[0] - wall.a[0]) * ux + (centre[1] - wall.a[1]) * uy)) : 0;
      const distance = centre ? Math.hypot(wall.a[0] + ux * along - centre[0], wall.a[1] + uy * along - centre[1]) : 0;
      if (distance > NEAR_RADIUS) return;
      const frame = { ...wallFrame(wall.a, ux, uy), b: wall.b, length: wall.length, ua: wall.ua, width: wall.width,
        bottom: wall.bottom, top };
      candidates.push({ c: ctx, w: frame, wallInfo: wall, distance, full: distance <= FULL_RADIUS });
      dressed.add(building.id);
      return true;
    };
  }

  function roofColor(building, color) {
    roofColors.set(building, color);
  }

  function emit(mesh, party) {
    const out = new Writer(mesh);
    candidates.sort((a, b) => a.distance - b.distance);
    const counts = { cornice: 0, eave: 0, course: 0, rustic: 0, voussoir: 0, plinth: 0, corner: 0, gutter: 0, walls: 0 };
    roofs.plan();
    for (const candidate of candidates) {
      const before = out.triangles;
      if (out.triangles > HERO_WALL_TRIANGLES) candidate.full = false;
      drawWall(out, party, candidate, counts);
      if (out.triangles > before) counts.walls++;
    }
    out.tint = null;
    const wallTriangles = out.triangles;
    // Patchy weathering across a roof: lichen, soot and newer replacement tiles.
    out.tint = (x, y, z) => .86 + .2 * mottle(x, y, z, 2.3) + .06 * mottle(x, y, z, .5);
    const roofCounts = roofs.emit(out);
    out.tint = null;
    return { triangles: out.triangles, wallTriangles, roofTriangles: out.triangles - wallTriangles,
      candidates: candidates.length, counts, roofs: roofCounts };
  }

  function drawWall(out, party, { c, w, wallInfo, full }, counts) {
    const { building, ground, ring, stone, name } = c;
    // Stone and render darken with rising damp near the pavement and are mottled throughout.
    out.tint = (x, y, z) => {
      const t = Math.max(0, Math.min(1, (z - ground - .05) / 1.1));
      return (.78 + .22 * t * t * (3 - 2 * t)) * (.92 + .1 * mottle(x, y, z, .55) + .04 * mottle(x, y, z, .17));
    };
    const edge = { a: w.a, ux: w.ux, uy: w.uy, len: w.length };
    const party0 = party ? party.partyRanges(edge, ground + .4, building, .3) : [];
    const free = remaining(w.length, party0.map(([from, to]) => [from - .05, to + .05]), .9);
    if (!free.length) return;
    const fronted = (z, depth) => party ? party.partyRanges(edge, z, building, depth)
      .map(([from, to]) => [from - .1, to + .1]) : [];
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
    // Mitre tangents for a span: only at the wall's own free corners.
    const mitre = (s0, s1) => ({
      t0: s0 < .01 && ends[0].open ? ends[0].turn : 0,
      t1: s1 > w.length - .01 && ends[1].open ? ends[1].turn : 0,
    });
    const top = w.top;
    const shade = shadeHex(stone, .9);
    const pitch = c.geometry.pitch;
    const clay = pitch && roofColors.get(building);
    const claimed = full && roofs.claimed(building.id);
    const kit = CORNICE[name] ?? CORNICE.plain;
    const openings = trimOpenings(c.finish, wallInfo, ground);

    // Roof slope at this wall, for the eave: rise per metre inwards.
    let slope = 0;
    if (pitch?.heightAt) {
      const mid = at(w, w.length / 2, -1.2, 0);
      const h = pitch.heightAt([mid[0], mid[1]]);
      slope = Number.isFinite(h) ? Math.max(0, (h - top) / 1.2) : 0;
    }
    // Pitched: the beirado sits between the eave and the cornice. Its courses step out under the
    // tile field, which overhangs the wall on hero roofs.
    const eave = pitch && clay !== undefined && slope > .08 && slope < 2.5;
    const field = eave && claimed ? roofs.overhang : 0;
    const courses = !eave ? 0 : claimed ? 3 : 2;
    const fieldEdge = top - field * slope;
    const beiradoTop = eave ? fieldEdge - .015 : top;
    const rowH = .105;
    const seat = c.parapet ? top - c.parapet : eave ? beiradoTop - courses * rowH : pitch ? top - .17 : top - .015;
    const crown = kit.height;

    if (seat - crown > ground + 2.2) {
      const blocks = [...party0.map(([a, b]) => [a - .05, b + .05]), ...fronted(seat - crown, kit.reach + .35)];
      const spans = remaining(w.length, blocks, .9);
      out.color = stone;
      for (const [s0, s1] of spans) extrude(out, w, s0, s1, kit.profile, seat, mitre(s0, s1));
      if (kit.dentils && full) {
        const [d0, d1, z0, z1, width, step] = kit.dentils;
        out.color = shadeHex(stone, .96);
        for (const [s0, s1] of spans) {
          const { t0, t1 } = mitre(s0, s1);
          const from = s0 - t0 * d1 + .12, to = s1 + t1 * d1 - .12;
          const n = Math.floor((to - from) / step);
          const offset = (to - from - n * step) / 2;
          for (let i = 0; i <= n; i++) {
            const u = from + offset + i * step;
            frameBox(out, w, u - width / 2, u + width / 2, d0 - .01, d1, seat + z0, seat + z1);
          }
        }
      }
      if (c.parapet) {
        out.color = stone;
        for (const [s0, s1] of remaining(w.length, [...party0, ...fronted(top - .4, .12)], .9)) {
          extrude(out, w, s0, s1, [P.line(-.02, -.09, .08, -.09), P.line(.08, -.09, .08, -.01),
            P.line(.08, -.01, .05, .02), P.line(.05, .02, -.02, .02)], top, mitre(s0, s1));
          out.color = shade;
          extrude(out, w, s0, s1, [P.line(-.02, -.02, .025, -.02), P.line(.025, -.02, .025, c.parapet - .1),
            P.line(.025, c.parapet - .1, -.02, c.parapet - .1)], seat, mitre(s0, s1));
          out.color = stone;
        }
      }
      if (spans.length) counts.cornice++;
    }

    if (eave) {
      // Not where a neighbour's wall or roof rises in front of the eave.
      const blocks = [...party0.map(([a, b]) => [a - .05, b + .05]), ...fronted(seat - .1, Math.max(.4, field + .2))];
      const spans = remaining(w.length, blocks, .9);
      const reach = kit.reach;
      for (const [s0, s1] of spans) {
        const m = mitre(s0, s1);
        roofs.eave(building.id, at(w, s0, 0, 0), at(w, s1, 0, 0), claimed);
        for (let j = 0; j < courses; j++) {
          // Row j counts down from the top; the top row reaches furthest, under the field's edge.
          const z = beiradoTop - (j + 1) * rowH;
          const depth = claimed ? Math.max(reach + .12, field - .04 - j * .1) : .31 - j * .06;
          if (full) beiradoRow(out, w, s0, s1, m.t0, m.t1, z, rowH, depth, clay, hash32(c.seed, j, Math.round(s0 * 10)));
          else {
            out.color = shadeHex(clay, .82 - .08 * j);
            extrude(out, w, s0, s1, [P.line(-.02, 0, depth, 0), P.line(depth, 0, depth, rowH - .01), P.line(depth, rowH - .01, depth - .03, rowH),
              P.line(depth - .03, rowH, -.02, rowH)], z, m);
          }
        }
      }
      if (c.gutter && claimed) {
        const depth = Math.max(reach + .12, field - .04) + .09;
        out.color = 0x8b9093;
        for (const [s0, s1] of spans) {
          const m = mitre(s0, s1);
          gutter(out, w, s0 - m.t0 * depth, s1 + m.t1 * depth, depth, beiradoTop - rowH * .6);
        }
        // Downpipes at the party ends of the front, where neighbours share the drainage.
        for (const end of [0, 1]) {
          if (ends[end].open) continue;
          const span = end ? spans[spans.length - 1] : spans[0];
          if (!span) continue;
          const u = end ? span[1] - .22 : span[0] + .22;
          if (openings.some(o => u > o.x0 - .2 && u < o.x1 + .2 && o.z0 < 2.5)) continue;
          downpipe(out, w, u, depth, beiradoTop - rowH * .6, seat - crown, ground, c.gradeAt);
          counts.gutter++;
        }
      }
      if (spans.length) counts.eave++;
    }

    // String courses: the fascia over the ground floor, then bands at the upper floor lines.
    const floor = c.finish.floor, groundLine = ground + c.finish.ground;
    const lines = [];
    if (name !== 'white' && groundLine + 1.2 < seat - crown) lines.push([groundLine, true]);
    if (c.floors) for (let z = groundLine + floor; z + 1.2 < seat - crown; z += floor) lines.push([z, false]);
    for (const [z, first] of lines) {
      const profile = first && name !== 'modern' ? FASCIA : BAND;
      const [low, high] = profile === FASCIA ? [-.38, .07] : [-.12, .06];
      const crossing = openings.filter(o => o.z0 < z - ground + high - .01 && o.z1 > z - ground + low + .01)
        .map(o => [o.x0, o.x1]);
      const spans = remaining(w.length, [...party0, ...fronted(z - .4, .2), ...crossing], .4);
      out.color = first ? stone : shadeHex(stone, .97);
      for (const [s0, s1] of spans) extrude(out, w, s0, s1, profile, z, mitre(s0, s1));
      if (spans.length) counts.course++;
    }

    // Rusticated ground floor with voussoirs and a socle.
    const rusticTop = groundLine - .38;
    if (full && c.rusticated && rusticTop - ground > 1.6 && lines.length && lines[0][1]) {
      rustication(out, c, w, party0, fronted, openings, ground, rusticTop, ends, counts);
    } else if (name !== 'modern') {
      socle(out, c, w, party0, fronted, openings, ground, ends, .5);
      counts.plinth++;
    }

    // Corners: pilasters with base and capital on formal fronts, bevelled quoins elsewhere.
    if (w.ua < .05 && Math.abs(w.ua + w.length - w.width) < .05 && name !== 'modern' && name !== 'white') {
      for (const end of [0, 1]) {
        const { turn, open: free } = ends[end];
        if (!free || turn < .6) continue;
        const width = name === 'formal' ? .66 : .62;
        if (openings.some(o => o.z1 > c.finish.ground + .3 && (end ? o.x1 > w.length - width - .08 : o.x0 < width + .08))) continue;
        const from = (lines.length && lines[0][1] ? groundLine + .07 : ground + .3), to = seat - crown;
        if (to - from < 2) continue;
        const u0 = end ? w.length - width : 0, u1 = end ? w.length : width;
        const m = { t0: end ? 0 : turn, t1: end ? turn : 0 };
        out.color = stone;
        if (name === 'formal' && full) {
          extrude(out, w, u0 - (end ? .06 : 0), u1 + (end ? 0 : .06), PILASTER_BASE, from, m);
          const tall = to - .2 - (from + .27);
          const shaft = PILASTER_SHAFT.map(strip => strip.map(([d, z]) => [d, z <= .5 ? z : tall]));
          extrude(out, w, u0, u1, shaft, from + .27, m);
          extrude(out, w, u0 - (end ? .08 : 0), u1 + (end ? 0 : .08), PILASTER_CAP, to - .2, m);
        } else {
          const course = .395, rows = Math.floor((to - from) / course);
          for (let r = 0; r < rows; r++) {
            const long = (r + end) % 2 === 0;
            const a = end ? (long ? w.length - .92 : u0) : 0;
            const b = end ? w.length : (long ? .92 : u1);
            out.color = r % 2 ? stone : shade;
            const z0 = from + r * course + .01, z1 = from + (r + 1) * course - .01;
            const chamfered = [P.line(-.02, 0, .035, 0), P.line(.035, 0, .06, .025), P.line(.06, .025, .06, z1 - z0 - .025),
              P.line(.06, z1 - z0 - .025, .035, z1 - z0), P.line(.035, z1 - z0, -.02, z1 - z0)];
            extrude(out, w, a, b, chamfered, z0, m);
          }
        }
        counts.corner++;
      }
    }
  }

  return { walls, emit, roofColor, roof: (building, geometry, color) => dressed.has(building.id) && roofs.collect(building, geometry, color), claimsRoof: roofs.claimed, allowance: Infinity,
    get candidates() { return candidates.length + roofs.count; } };
}

// A half-round eave gutter with a rolled front bead, on hangers.
function gutter(out, w, u0, u1, depth, z) {
  const r = .065, steps = 7;
  const outer = [], inner = [];
  for (let i = 0; i <= steps; i++) {
    const t = Math.PI + Math.PI * i / steps;
    outer.push([depth + Math.cos(t) * r, z + Math.sin(t) * r]);
    inner.push([depth + Math.cos(t) * (r - .006), z + Math.sin(t) * (r - .006)]);
  }
  // The outer skin faces down and out, the inner skin up into the channel.
  extrude(out, w, u0, u1, [outer], 0, { caps: false });
  extrude(out, w, u0, u1, [inner.slice().reverse()], 0, { caps: false });
  extrude(out, w, u0, u1, [P.arc(depth + r, z + .008, .009, -Math.PI / 2, Math.PI * 1.2, 5)], 0, { caps: false });
  for (let u = u0 + .3; u < u1 - .2; u += .9) {
    frameBox(out, w, u - .015, u + .015, depth - r - .25, depth + r, z + .002, z + .012);
  }
}

// A downpipe from the gutter to the pavement: swan neck under the eave, hopper head, brackets and
// a cast boot at the foot.
function downpipe(out, w, u, gutterDepth, gutterZ, hopperZ, ground, gradeAt) {
  const d = .11, r = .045;
  const base = at(w, u, d, 0);
  const g = gradeAt?.(base[0] + w.ox * .1, base[1] + w.oy * .1);
  const foot = Number.isFinite(g) ? g : ground;
  const hz = Math.max(foot + 2.5, hopperZ - .5);
  // Swan neck from the gutter outlet back to the wall line, then down to the hopper.
  cylinder(out, at(w, u, gutterDepth, gutterZ - .06), at(w, u, gutterDepth, gutterZ - .22), r * .85, 8);
  cylinder(out, at(w, u, gutterDepth, gutterZ - .22), at(w, u, d, hz + .45), r * .85, 8);
  // Hopper head: a flared box.
  const hopper = [P.line(-.02, 0, .17, .0), P.line(.17, 0, .22, .3), P.line(.22, .3, .22, .36), P.line(.22, .36, -.02, .36)];
  extrude(out, w, u - .14, u + .14, hopper.map(s => s.map(([dd, z]) => [dd, z])), hz, {});
  cylinder(out, at(w, u, d, hz), at(w, u, d, foot + .55), r, 10);
  for (let z = hz - .6; z > foot + .9; z -= 1.8) {
    cylinder(out, at(w, u, d, z - .03), at(w, u, d, z + .03), r + .012, 10);
    frameBox(out, w, u - .012, u + .012, -.01, d - r, z - .02, z + .02);
  }
  // Cast-iron boot, slightly wider, with a kick out at the bottom.
  out.color = 0x4d4f50;
  cylinder(out, at(w, u, d, foot + .55), at(w, u, d + .03, foot + .05), r + .012, 10, { r1: r + .02 });
  out.color = 0x8b9093;
}

// Ground floor of dressed stone courses, cut round the openings, with a flat arch of voussoirs
// and a keystone over each opening, standing on a projecting socle.
function rustication(out, c, w, party0, fronted, openings, ground, top, ends, counts) {
  const courseH = .39, joint = .014, depth = .05, chamfer = .022;
  const stone = c.stone;
  const plinthH = .55;
  const base = ground + plinthH;
  // Course boundaries hang from the top line down to the plinth.
  const n = Math.max(2, Math.round((top - base) / courseH));
  const h = (top - base) / n;
  const bounds = Array.from({ length: n + 1 }, (_, i) => base + i * h);
  const blocks0 = [...party0.map(([a, b]) => [a - .03, b + .03]), ...fronted(ground + 1.5, .15)];
  // Obstacles: each opening, with a flat arch over it when there is room below the fascia.
  const obstacles = openings.filter(o => o.z0 + ground < top - .2 && o.x1 - o.x0 > .3).map(o => {
    const z0 = ground + o.z0, z1 = ground + o.z1;
    const width = o.x1 - o.x0, xc = (o.x0 + o.x1) / 2;
    const above = bounds.find(b => b >= z1 + .3);
    const archTop = above !== undefined && above <= top + .001 ? above : top - z1 >= .24 ? top : z1;
    const arch = archTop - z1 >= .24;
    const R = Math.max(.6, width * .85);
    const spread = z => arch && z > z1 ? (z - z1 + R) / R : 1;
    return { o, z0, z1, top: arch ? archTop : z1, arch, xc, R, width,
      left: z => xc - (xc - o.x0) * spread(Math.min(z, archTop)),
      right: z => xc + (o.x1 - xc) * spread(Math.min(z, archTop)) };
  });
  const tone = (i, j) => shadeHex(stone, .92 + .1 * unitHash(hash32(c.seed, i, j, 0x726f636b)));
  for (let k = 0; k < n; k++) {
    const zb = bounds[k], zt = bounds[k + 1];
    const hits = obstacles.filter(ob => ob.z0 < zt - .02 && ob.top > zb + .02);
    const blocked = [...blocks0];
    for (const ob of hits) {
      const zs = [Math.max(zb, ob.z0), Math.min(zt, ob.top), ...(ob.arch && ob.z1 > zb && ob.z1 < zt ? [ob.z1] : [])];
      blocked.push([Math.min(...zs.map(ob.left)), Math.max(...zs.map(ob.right)), ob]);
      // Fill under a raised sill and over an arch that stops inside the course.
      out.color = tone(k, 99);
      if (ob.z0 > zb + .04) chamferBlock(out, w, ob.o.x0, ob.o.x1, zb + joint / 2, ob.z0 - joint / 2, depth, chamfer);
      if (ob.top < zt - .04) {
        chamferBlock(out, w, ob.left(ob.top), ob.right(ob.top), ob.top + joint / 2, zt - joint / 2, depth, chamfer);
      }
    }
    const spans = remaining(w.length, blocked, .12);
    // Backing in a dark lime tone so the joints read as recesses.
    out.color = shadeHex(stone, .55);
    for (const [s0, s1] of spans) frameBox(out, w, s0, s1, -.02, .012, zb, zt, { bottom: false });
    // Blocks: staggered lengths, mitred round free corners.
    const stagger = (k % 2) * .45 + unitHash(hash32(c.seed, k, 0x73746167)) * .2;
    for (const [s0, s1] of spans) {
      const leftOb = hits.find(ob => Math.abs(Math.max(...[Math.max(zb, ob.z0), Math.min(zt, ob.top)].map(ob.right)) - s0) < 1e-6);
      const rightOb = hits.find(ob => Math.abs(Math.min(...[Math.max(zb, ob.z0), Math.min(zt, ob.top)].map(ob.left)) - s1) < 1e-6);
      const cuts = [s0];
      let u = s0 + .55 + stagger;
      while (u < s1 - .35) { cuts.push(u); u += .78 + .34 * unitHash(hash32(c.seed, k, Math.round(u * 10))); }
      cuts.push(s1);
      for (let i = 0; i + 1 < cuts.length; i++) {
        let a = cuts[i] + joint / 2, b = cuts[i + 1] - joint / 2;
        const z0 = zb + joint / 2, z1 = zt - joint / 2;
        if (i === 0 && s0 < .01 && ends[0].open) a -= ends[0].turn * depth;
        if (i + 2 === cuts.length && s1 > w.length - .01 && ends[1].open) b += ends[1].turn * depth;
        out.color = tone(k, i);
        const slantL = i === 0 && leftOb?.arch && zt > leftOb.z1 + .01;
        const slantR = i + 2 === cuts.length && rightOb?.arch && zt > rightOb.z1 + .01;
        if (slantL || slantR) {
          // Skewback stones follow the voussoir joints.
          const edge = (ob, z, side) => side ? ob.left(z) - joint / 2 : ob.right(z) + joint / 2;
          const pts = [];
          pts.push([slantL ? edge(leftOb, z0, 0) : a, z0], [slantR ? edge(rightOb, z0, 1) : b, z0]);
          if (slantR && rightOb.z1 > z0 && rightOb.z1 < z1) pts.push([edge(rightOb, rightOb.z1, 1), rightOb.z1]);
          pts.push([slantR ? edge(rightOb, z1, 1) : b, z1], [slantL ? edge(leftOb, z1, 0) : a, z1]);
          if (slantL && leftOb.z1 > z0 && leftOb.z1 < z1) pts.push([edge(leftOb, leftOb.z1, 0), leftOb.z1]);
          if (Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0])) > .1) wallSlab(out, w, pts, depth, chamfer * .8);
        } else chamferBlock(out, w, a, b, z0, z1, depth, chamfer);
      }
    }
    counts.rustic++;
  }
  // Voussoirs: a flat arch of wedge stones whose joints meet below the opening, and a keystone.
  for (const ob of obstacles) {
    if (!ob.arch) continue;
    const span = ob.width;
    let count = Math.max(5, Math.round(span / .3));
    if (count % 2 === 0) count++;
    const apex = ob.z1 - ob.R;
    const hv = ob.top - ob.z1;
    for (let i = 0; i < count; i++) {
      const b0 = ob.o.x0 + span * i / count, b1 = ob.o.x0 + span * (i + 1) / count;
      const t = x => ob.xc + (x - ob.xc) * (ob.top - apex) / (ob.z1 - apex);
      const key = i === (count - 1) / 2;
      const g = .007;
      const pts = [[b0 + g, ob.z1 + g], [b1 - g, ob.z1 + g], [t(b1) - g, ob.top - g], [t(b0) + g, ob.top - g]];
      out.color = key ? shadeHex(c.stone, 1.02) : tone(500 + i, 7);
      wallSlab(out, w, pts, key ? depth + .045 : depth + .01, chamfer * .6);
      if (key) {
        // The keystone also drops a little below the soffit.
        wallSlab(out, w, [[b0 + .02, ob.z1 - .06], [b1 - .02, ob.z1 - .06], [b1 - .02, ob.z1 + .01], [b0 + .02, ob.z1 + .01]],
          depth + .045, .012);
      }
    }
    counts.voussoir++;
  }
  socle(out, c, w, party0, fronted, openings, ground, ends, plinthH);
  counts.plinth++;
}

// A projecting socle course that follows the pavement, in long blocks with a weathered top.
function socle(out, c, w, party0, fronted, openings, ground, ends, height) {
  const doors = openings.filter(o => o.kind !== 'window' || o.z0 < height + .2).map(o => [o.x0, o.x1]);
  const spans = remaining(w.length, [...party0, ...fronted(ground + .3, .2), ...doors], .3);
  const grade = u => {
    const g = c.gradeAt?.(w.a[0] + w.ux * u + w.ox * .25, w.a[1] + w.uy * u + w.oy * .25);
    return Math.max(Number.isFinite(g) ? g : ground, w.bottom);
  };
  for (const [s0, s1] of spans) {
    const pieces = Math.max(1, Math.ceil((s1 - s0) / 1.4));
    for (let i = 0; i < pieces; i++) {
      const p0 = s0 + (s1 - s0) * i / pieces + (i ? .007 : 0), p1 = s0 + (s1 - s0) * (i + 1) / pieces - (i < pieces - 1 ? .007 : 0);
      const g0 = grade(Math.max(0, p0)), g1 = grade(Math.min(w.length, p1));
      out.color = shadeHex(c.stone, .86 + .08 * unitHash(hash32(c.seed, i, 0x736f636c)));
      const profile = [P.line(-.02, -height - .2, .085, -height - .2), P.line(.085, -height - .2, .085, 0), ...SOCLE.slice(2)];
      extrude(out, w, p0, p1, profile, (g0 + g1) / 2 + height - .05, {
        t0: i === 0 && s0 < .01 && ends[0].open ? ends[0].turn : 0,
        t1: i === pieces - 1 && s1 > w.length - .01 && ends[1].open ? ends[1].turn : 0,
        z0: g0 - (g0 + g1) / 2, z1: g1 - (g0 + g1) / 2 });
    }
  }
}
