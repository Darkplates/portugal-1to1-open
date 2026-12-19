import { hash32 } from '../../shared/hash.js';
import { at, cylinder, frameBox, frameNormal, mixHex, planBox, shadeHex, unitHash, wallFrame } from './hero-shell-geom.js';

// Hero detail, roof fixtures for hero-shell-roof.js: dormers ("aguas-furtadas") on the slopes over
// the fronts, rendered chimney stacks with a moulded cap and clay pots, a roof hatch and aerials.
// Each claims a footprint where the tile field is left out (`holes`).

const GLASS = 0x26303a, TIMBER = 0xe6e1d6, METAL = 0x8f918f, POT = 0x9c5a3e;

function inside(poly, x, y, margin = 0) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1;
    const c = (ex * (y - a[1]) - ey * (x - a[0])) / l;
    if (Math.abs(c) < margin) return false;
    const s = Math.sign(c);
    if (!s) continue;
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

export function roofFixtures(roof, fronts, seed, H) {
  const { geometry } = roof;
  const faces = geometry.pitch.faces;
  const ridge = Math.max(...faces.flat().map(p => p[2]));
  const paint = Number.isFinite(geometry.finish?.color) ? geometry.finish.color : 0xe2d8c4;
  const stone = mixHex(Number.isFinite(geometry.finish?.trim) ? geometry.finish.trim : 0xd8d0bc, 0xefe8d8, .2);
  const rects = [];       // footprints: { x, y, ux, uy, l0, l1, w } (along -down from the front, across)
  const jobs = [];
  const roll = k => unitHash(hash32(seed, k, 0x66697874));
  const onFront = (a, b) => fronts.some(([p, q]) => {
    const ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey);
    if (l < .1) return false;
    const off = pt => Math.abs((pt[0] - p[0]) * ey - (pt[1] - p[1]) * ex) / l;
    return off(a) < .3 && off(b) < .3;
  });
  const planes = faces.map(face => ({ face, plane: H.planeOf(face), poly: face.map(p => [p[0], p[1]]) }));

  // Dormers on slopes that fall to a front with a beirado.
  if (roll(1) < .85) {
    for (const [fi, { face, plane, poly }] of planes.entries()) {
      if (!plane || plane.s < .2 || plane.s > 1.6) continue;
      const low = Math.min(...face.map(p => p[2]));
      const eave = face.filter(p => p[2] < low + .06);
      if (eave.length < 2) continue;
      // The two ends of the eave, however many ring points lie along it.
      let a = eave[0], b = eave[1], far = 0;
      for (const p of eave) for (const q of eave) {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d > far) { far = d; a = p; b = q; }
      }
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 4.5 || !onFront(a, b)) continue;
      const down = [-plane.gx / plane.s, -plane.gy / plane.s];
      const across = [-down[1], down[0]];
      const count = Math.min(7, Math.floor((length - 2.4) / 3.3));
      for (let i = 0; i < count; i++) {
        const t = (i + .5) / count;
        // Front of the dormer 0.95 m in from the wall line, in plan.
        const fx = a[0] + (b[0] - a[0]) * t - down[0] * .95, fy = a[1] + (b[1] - a[1]) * t - down[1] * .95;
        const zr = plane.z(fx, fy);
        const top = zr + 1.28, peak = top + .34;
        if (peak > ridge - .08) continue;
        const back = (peak - zr) / plane.s;
        const corners = [[-.75, .2], [.75, .2], [-.75, -back - .1], [.75, -back - .1]]
          .map(([u, d]) => [fx + across[0] * u + down[0] * d, fy + across[1] * u + down[1] * d]);
        if (!corners.every(([x, y]) => inside(poly, x, y, .15))) continue;
        rects.push({ x: fx, y: fy, ux: -down[0], uy: -down[1], ax: across[0], ay: across[1], l0: -.05, l1: back + .05, w: .66 });
        jobs.push(out => dormer(out, H, { fx, fy, down, across, zr, top, peak, s: plane.s, paint, stone, color: roof.color,
          seed: hash32(seed, fi, i) }));
      }
    }
  }

  // Chimney stacks high on the largest slopes.
  const bySize = planes.filter(p => p.plane && p.plane.s > .2).map(p => {
    let area = 0;
    for (let i = 0; i < p.poly.length; i++) {
      const q = p.poly[i], r = p.poly[(i + 1) % p.poly.length];
      area += q[0] * r[1] - r[0] * q[1];
    }
    return { ...p, area: Math.abs(area) / 2 };
  }).sort((x, y) => y.area - x.area);
  const stacks = 1 + Math.floor(roll(2) * 2.6);
  const free = (x, y, r) => !rects.some(q => hit(q, x, y, r));
  for (let k = 0; k < stacks && bySize.length; k++) {
    let placed = false;
    for (let attempt = 0; attempt < 64 && !placed; attempt++) {
      const { plane, poly } = bySize[(k + attempt) % bySize.length];
      const down = [-plane.gx / plane.s, -plane.gy / plane.s];
      const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
      const h = hash32(seed, k, attempt, 0x63686d);
      const x = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * unitHash(h);
      const y = Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * unitHash(hash32(h, 9));
      if (!inside(poly, x, y, .7) || !free(x, y, 1.2) || plane.z(x, y) < ridge - 2.6) continue;
      rects.push({ x, y, ux: -down[0], uy: -down[1], ax: -down[1], ay: down[0], l0: -.45, l1: .45, w: .62 });
      jobs.push(out => chimney(out, H, { x, y, down, plane, ridge, paint, seed: h }));
      placed = true;
    }
  }

  // A roof hatch on a slope without dormers, and an aerial or two.
  if (roll(3) < .55) {
    for (const { plane, poly, face } of bySize) {
      const down = [-plane.gx / plane.s, -plane.gy / plane.s];
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      if (!inside(poly, cx, cy, 1) || !free(cx, cy, 1.4) || face.length < 3) continue;
      rects.push({ x: cx, y: cy, ux: -down[0], uy: -down[1], ax: -down[1], ay: down[0], l0: -.55, l1: .55, w: .45 });
      jobs.push(out => hatch(out, { x: cx, y: cy, down, plane }));
      break;
    }
  }
  const aerials = roll(4) < .7 ? 1 + Math.floor(roll(5) * 2) : 0;
  for (let k = 0; k < aerials && bySize.length; k++) {
    const { plane, poly } = bySize[(k + 1) % bySize.length];
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    const x = cx + (roll(6 + k) - .5) * 3, y = cy + (roll(9 + k) - .5) * 3;
    if (!inside(poly, x, y, .5) || !free(x, y, .6)) continue;
    jobs.push(out => aerial(out, { x, y, z: plane.z(x, y), seed: hash32(seed, k, 0x61657269) }));
  }

  function hit(q, x, y, r = 0) {
    const dx = x - q.x, dy = y - q.y;
    const l = dx * q.ux + dy * q.uy, w = dx * q.ax + dy * q.ay;
    return l > q.l0 - r && l < q.l1 + r && Math.abs(w) < q.w + r;
  }

  return {
    holes: (x, y) => rects.some(q => hit(q, x, y)),
    emit(out, counts) {
      for (const job of jobs) {
        const kind = job(out);
        if (kind) counts[kind] = (counts[kind] ?? 0) + 1;
      }
    },
  };
}

// A dormer: rendered front and cheeks, a stone sill and surround, a two-leaf timber casement with
// glazing bars set back in its reveal, a small stone pediment cornice and a tiled gable roof.
function dormer(out, H, { fx, fy, down, zr, top, peak, s, paint, stone, color, seed }) {
  // Frame: u across the slope, d out of the front (downhill), origin at the front centre.
  const w = wallFrame([fx, fy], -down[1], down[0]);
  const half = .52, depth = .16;
  const o0 = -.32, o1 = .32, z0 = zr + .3, z1 = zr + 1.1;
  const render = shadeHex(paint, .97);
  out.color = render;
  frameBox(out, w, -half, o0, -depth, 0, zr - .1, top);
  frameBox(out, w, o1, half, -depth, 0, zr - .1, top);
  frameBox(out, w, o0, o1, -depth, 0, zr - .1, z0);
  frameBox(out, w, o0, o1, -depth, 0, z1, top);
  // Cheeks: triangles from the front back to where the main roof meets the dormer eave.
  const reach = (top - zr) / s;
  for (const side of [-1, 1]) {
    const u = side * half;
    out.facet([at(w, u, 0, zr - .1), at(w, u, 0, top), at(w, u, -reach, top), at(w, u, -.1, zr - .1)],
      frameNormal(w, side, 0, 0));
  }
  // Stone sill and surround.
  out.color = stone;
  frameBox(out, w, o0 - .1, o1 + .1, -.04, .07, z0 - .06, z0);
  frameBox(out, w, o0 - .07, o0, -.02, .03, z0, z1);
  frameBox(out, w, o1, o1 + .07, -.02, .03, z0, z1);
  frameBox(out, w, o0 - .07, o1 + .07, -.02, .035, z1, z1 + .08);
  // Reveal returns, so the opening reads as cut into the wall.
  out.color = shadeHex(render, .82);
  out.facet([at(w, o0, 0, z0), at(w, o0, -.12, z0), at(w, o0, -.12, z1), at(w, o0, 0, z1)], frameNormal(w, 1, 0, 0));
  out.facet([at(w, o1, 0, z0), at(w, o1, 0, z1), at(w, o1, -.12, z1), at(w, o1, -.12, z0)], frameNormal(w, -1, 0, 0));
  out.facet([at(w, o0, 0, z1), at(w, o0, -.12, z1), at(w, o1, -.12, z1), at(w, o1, 0, z1)], [0, 0, -1]);
  out.facet([at(w, o0, 0, z0), at(w, o1, 0, z0), at(w, o1, -.12, z0), at(w, o0, -.12, z0)], [0, 0, 1]);
  // Glass, then the casement frame and glazing bars over it.
  out.color = GLASS;
  out.facet([at(w, o0, -.105, z0), at(w, o1, -.105, z0), at(w, o1, -.105, z1), at(w, o0, -.105, z1)], frameNormal(w, 0, 1, 0));
  out.color = TIMBER;
  const fd0 = -.11, fd1 = -.07, f = .05;
  frameBox(out, w, o0, o0 + f, fd0, fd1, z0, z1);
  frameBox(out, w, o1 - f, o1, fd0, fd1, z0, z1);
  frameBox(out, w, o0, o1, fd0, fd1, z0, z0 + f + .02);
  frameBox(out, w, o0, o1, fd0, fd1, z1 - f, z1);
  frameBox(out, w, -.025, .025, fd0, fd1 + .01, z0, z1);
  for (const k of [1, 2]) {
    const z = z0 + (z1 - z0) * k / 3;
    frameBox(out, w, o0 + f, -.025, fd0 + .01, fd1 - .01, z - .01, z + .01);
    frameBox(out, w, .025, o1 - f, fd0 + .01, fd1 - .01, z - .01, z + .01);
  }
  // Pediment: gable infill, a moulded horizontal cornice and a raking stone coping under the eaves.
  out.color = render;
  out.facet([at(w, -half, 0, top), at(w, half, 0, top), at(w, 0, 0, peak - .04)], frameNormal(w, 0, 1, 0));
  out.color = stone;
  frameBox(out, w, -half - .07, half + .07, -.02, .09, top - .07, top);
  frameBox(out, w, -half - .04, half + .04, -.02, .05, top - .13, top - .07);
  // Gable roof: two tiled planes from an overhang at the front back to the main slope.
  const eaveZ = top - .02, span = half + .14, over = .14;
  const back = z => -(z - zr) / s;
  const left = [at(w, -span, over, eaveZ), at(w, 0, over, peak), at(w, 0, back(peak), peak), at(w, -span, back(eaveZ), eaveZ)];
  const right = [at(w, span, over, eaveZ), at(w, span, back(eaveZ), eaveZ), at(w, 0, back(peak), peak), at(w, 0, over, peak)];
  // Soffits under the overhangs, and a bargeboard edge.
  out.color = shadeHex(render, .78);
  for (const plane of [left, right]) {
    const under = plane.map(p => [p[0], p[1], p[2] - .03]);
    out.facet(under, [0, 0, -1]);
  }
  out.color = stone;
  for (const side of [-1, 1]) {
    out.facet([at(w, side * span, over, eaveZ - .03), at(w, 0, over, peak - .03), at(w, 0, over, peak + .02),
      at(w, side * span, over, eaveZ + .02)], frameNormal(w, 0, 1, 0));
  }
  H.field(out, left, [], color, seed, () => false);
  H.field(out, right, [], color, seed + 1, () => false);
  H.seams(out, [left, right], color, seed, eaveZ - .3);
  return 'dormers';
}

// A rendered chimney stack with a moulded cap, a mortar flaunching and clay pots.
function chimney(out, H, { x, y, down, plane, ridge, paint, seed }) {
  const ux = -down[1], uy = down[0];
  const length = .95, width = .58;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
    plane.z(x + ux * a * length / 2 + down[0] * b * width / 2, y + uy * a * length / 2 + down[1] * b * width / 2));
  const base = Math.min(...corners) - .1;
  const top = Math.max(ridge + .75, Math.max(...corners) + 1.2);
  const body = mixHex(paint, 0xb8b0a2, .35);
  out.color = body;
  planBox(out, x, y, ux, uy, length, width, base, top - .32);
  out.color = shadeHex(body, 1.04);
  planBox(out, x, y, ux, uy, length + .1, width + .1, top - .32, top - .24, { bottom: true });
  out.color = shadeHex(body, .93);
  planBox(out, x, y, ux, uy, length + .04, width + .04, top - .24, top - .12);
  out.color = shadeHex(body, 1.06);
  planBox(out, x, y, ux, uy, length + .16, width + .16, top - .12, top - .04, { bottom: true });
  out.color = 0xb3ad9f;
  planBox(out, x, y, ux, uy, length - .04, width - .04, top - .04, top + .04);
  const pots = 1 + Math.floor(unitHash(seed) * 3);
  out.color = POT;
  for (let i = 0; i < pots; i++) {
    const t = pots === 1 ? 0 : (i / (pots - 1) - .5) * (length - .3);
    const px = x + ux * t, py = y + uy * t;
    cylinder(out, [px, py, top + .02], [px, py, top + .36], .085, 10, { r1: .068 });
    cylinder(out, [px, py, top + .36], [px, py, top + .40], .078, 10);
  }
  return 'chimneys';
}

function hatch(out, { x, y, down, plane }) {
  const ux = -down[1], uy = down[0];
  const z = plane.z(x, y);
  out.color = 0x9a9488;
  planBox(out, x, y, ux, uy, .78, 1.0, z - .3, z + .2);
  out.color = GLASS;
  planBox(out, x, y, ux, uy, .66, .88, z + .2, z + .24);
  out.color = METAL;
  planBox(out, x, y, ux, uy, .03, .9, z + .24, z + .27);
  return 'hatches';
}

function aerial(out, { x, y, z, seed }) {
  const heading = unitHash(seed) * Math.PI;
  const ux = Math.cos(heading), uy = Math.sin(heading);
  const topZ = z + 2.1 + unitHash(hash32(seed, 5)) * .9;
  out.color = METAL;
  cylinder(out, [x, y, z - .1], [x, y, topZ], .02, 6);
  for (const level of [topZ - .1, topZ - .55]) {
    const half = .55;
    cylinder(out, [x - ux * half, y - uy * half, level], [x + ux * half, y + uy * half, level], .011, 5, { caps: false });
    for (let k = 0; k < 6; k++) {
      const t = -half + .08 + k * (2 * half - .16) / 5;
      const r = .28 - k * .025;
      cylinder(out, [x + ux * t - uy * r, y + uy * t + ux * r, level], [x + ux * t + uy * r, y + uy * t - ux * r, level],
        .006, 4, { caps: false });
    }
  }
  // Guy-wire anchor plate.
  planBox(out, x, y, 1, 0, .22, .22, z - .05, z + .03);
  return 'aerials';
}
