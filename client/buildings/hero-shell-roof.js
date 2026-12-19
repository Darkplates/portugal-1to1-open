import { hash32 } from '../../shared/hash.js';
import { at, cylinder, extrude, frameBox, frameNormal, mixHex, normalize, P, planBox, shadeHex, unitHash,
  wallFrame } from './hero-shell-geom.js';
import { roofFixtures } from './hero-shell-fixtures.js';

// Hero detail, roof: canal tiles as real geometry on the pitched roofs next to the camera, part of
// the hero wall shell (hero-shell.js). Each slope is laid in columns of pans (concave, tapering
// down the slope) with caps over their joints, course by course from the eave up, each tile
// resting on the one below so every course casts a step. Hips and ridges get half-round cap tiles
// bedded in lime mortar. The field overhangs the fronts that carry a beirado (laid by the wall
// pass with beiradoRow). The roof's own faces stay underneath as the bed.

const COLUMN = .21;          // pan centre to pan centre
const EXPOSED = .335;        // exposed length of a tile along the slope
const OVERHANG = .62;        // plan overhang of the field over the beirado fronts
// Triangles a tile may spend on tiled roofs, nearest first. A worker holds this comfortably; past
// it the remaining roofs keep the shader tiles (and their older ridge caps and fittings).
export const HERO_ROOF_TRIANGLES = 1800000;
const TILE_TRIANGLES = 34;

export function heroRoofBatch(opts, centre, radius) {
  const roofs = new Map();
  const eaves = new Map();

  function collect(building, geometry, color) {
    const { pitch, ring } = geometry;
    if (!pitch?.faces?.length || !pitch.heightAt || !ring?.length || !centre) return false;
    if (building.landmark || geometry.roofOnly || geometry.min > .02) return false;
    const distance = Math.min(...ring.map(p => Math.hypot(p[0] - centre[0], p[1] - centre[1])));
    if (distance > radius) return false;
    // Only plain sloped planes: lathes (cones, domes) are left as they are.
    if (pitch.faces.some(face => face.length < 3)) return false;
    roofs.set(building.id, { building, geometry, color, distance });
    return true;
  }

  // Roofs that will be tiled, decided once all are known: nearest first within the allowance.
  let chosen;
  function plan() {
    if (chosen) return chosen;
    chosen = new Set();
    let spent = 0;
    const sorted = [...roofs.values()].sort((a, b) => a.distance - b.distance || a.building.id - b.building.id);
    for (const roof of sorted) {
      let cost = 0;
      for (const face of roof.geometry.pitch.faces) {
        const plane = planeOf(face);
        if (!plane) continue;
        let area = 0;
        for (let i = 0; i < face.length; i++) {
          const a = face[i], b = face[(i + 1) % face.length];
          area += a[0] * b[1] - b[0] * a[1];
        }
        cost += Math.abs(area) / 2 * Math.sqrt(1 + plane.s * plane.s) / (COLUMN / 2 * EXPOSED) * TILE_TRIANGLES;
      }
      if (spent + cost > HERO_ROOF_TRIANGLES) continue;
      spent += cost;
      chosen.add(roof.building.id);
    }
    return chosen;
  }

  function claimed(id) {
    return plan().has(id);
  }

  // The wall pass reports where it laid a beirado. The field overhangs the fronts whose beirado
  // was laid for it; dormers face any front.
  function eave(id, a, b, overhang) {
    if (!eaves.has(id)) eaves.set(id, []);
    eaves.get(id).push(Object.assign([a, b], { overhang }));
  }

  function emit(out) {
    const counts = { roofs: 0, tiles: 0, caps: 0, dormers: 0, chimneys: 0, hatches: 0, aerials: 0 };
    const sorted = [...roofs.values()].sort((a, b) => a.distance - b.distance || a.building.id - b.building.id);
    for (const roof of sorted) {
      // Roofs past the allowance keep their shader tiles but still get caps, dormers and stacks.
      const tiled = claimed(roof.building.id);
      const fronts = eaves.get(roof.building.id) ?? [];
      const seed = roof.geometry.finish?.rawSeed ?? roof.building.id;
      const fixtures = roofFixtures(roof, fronts, seed, { planeOf, field, seams });
      if (tiled) for (const face of roof.geometry.pitch.faces) {
        counts.tiles += field(out, face, fronts.filter(front => front.overhang), roof.color, seed, fixtures.holes);
      }
      counts.caps += seams(out, roof.geometry.pitch.faces, roof.color, seed, roof.geometry.eave);
      fixtures.emit(out, counts);
      if (tiled) counts.roofs++;
      else counts.plain = (counts.plain ?? 0) + 1;
    }
    return counts;
  }

  return { collect, claimed, plan, eave, emit, overhang: OVERHANG, get count() { return roofs.size; } };
}

// Modelled tiles shade themselves (each pan sits in the shadow of its caps), and the painted roofs
// beside them carry a grey-rose patina. The clay therefore starts light and well muted, so the two
// read as one roofscape from the air.
export function weathered(color) {
  return mixHex(color, 0x987c84, .55);
}

function planeOf(face) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < face.length; i++) {
    const a = face[i], b = face[(i + 1) % face.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const l = Math.hypot(nx, ny, nz);
  if (!(l > 1e-9) || nz / l < .15) return null;
  const n = [nx / l, ny / l, nz / l];
  const p = face[0];
  const gx = -n[0] / n[2], gy = -n[1] / n[2];
  const z = (x, y) => p[2] + gx * (x - p[0]) + gy * (y - p[1]);
  const s = Math.hypot(gx, gy);
  return { n, z, gx, gy, s };
}

// Extends the eave edges of a face that lie on a beirado front by OVERHANG along the fall line. At a
// corner where two fronts meet, the end slides back along the hip so neighbouring slopes still meet;
// where a front ends against a party wall the end is pushed straight out, keeping off the neighbour.
function extendFace(face, plane, fronts) {
  const flat = face.map(p => [p[0], p[1]]);
  if (!fronts.length || plane.s < .08) return flat;
  const dd = [-plane.gx / plane.s, -plane.gy / plane.s];
  const low = Math.min(...face.map(p => p[2]));
  const holding = p => fronts.filter(([a, b]) => {
    const ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey);
    if (l < .1) return false;
    const t = ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (l * l);
    const off = Math.abs((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / l;
    return off < .25 && t > -.05 && t < 1.05;
  });
  const n = face.length;
  const eaveEdge = i => {
    const p = face[i], q = face[(i + 1) % n];
    if (p[2] > low + .06 || q[2] > low + .06) return false;
    const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    return holding(mid).length > 0 && holding(p).length > 0 && holding(q).length > 0;
  };
  return face.map((p, i) => {
    const prevEdge = eaveEdge((i + n - 1) % n), nextEdge = eaveEdge(i);
    if (!prevEdge && !nextEdge) return flat[i];
    const push = [p[0] + dd[0] * OVERHANG, p[1] + dd[1] * OVERHANG];
    const segs = holding(p);
    const corner = segs.some(([a, b]) => segs.some(([c, d]) => {
      const e1 = [b[0] - a[0], b[1] - a[1]], e2 = [d[0] - c[0], d[1] - c[1]];
      return Math.abs(e1[0] * e2[1] - e1[1] * e2[0]) > .3 * Math.hypot(...e1) * Math.hypot(...e2);
    }));
    const climb = prevEdge ? face[(i + 1) % n] : face[(i + n - 1) % n];
    if (!corner || climb[2] < low + .06) return push;
    const ex = p[0] - climb[0], ey = p[1] - climb[1], l = Math.hypot(ex, ey);
    const along = (ex * dd[0] + ey * dd[1]) / l;
    if (along < .2) return push;
    const t = OVERHANG / along;
    return [p[0] + ex / l * t, p[1] + ey / l * t];
  });
}

// Interval of a line origin + dir * t inside a convex polygon (plan).
function clipLine(poly, ox, oy, dx, dy) {
  let t0 = -Infinity, t1 = Infinity;
  const n = poly.length;
  // Orientation of the polygon.
  let area = 0;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const sign = area >= 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    // Inward normal of edge a->b.
    const nx = -(b[1] - a[1]) * sign, ny = (b[0] - a[0]) * sign;
    const denom = nx * dx + ny * dy;
    const num = nx * (ox - a[0]) + ny * (oy - a[1]);
    if (Math.abs(denom) < 1e-12) { if (num < 0) return null; continue; }
    const t = -num / denom;
    if (denom > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  return t1 - t0 > .05 ? [t0, t1] : null;
}

// One curved tile between two cross-sections. `section(t)` returns { c: across offset, z: lift,
// r: half width, rise: crown height, sag: true for a pan }. Writes the visible skin and the lip.
function tileShell(out, base, across, down, plane, lo, hi, shape, under) {
  const steps = 4;
  const ring = (t, s, inner) => {
    const pts = [], nrm = [];
    for (let i = 0; i <= steps; i++) {
      const a = -1 + 2 * i / steps;
      const x = s.c + a * s.r;
      // A circular-ish arch: crown at a = 0.
      const h = s.sag ? s.rise * (a * a) : s.rise * (1 - a * a);
      const thick = inner ? -.013 : 0;
      const px = base[0] + across[0] * x + down[0] * t, py = base[1] + across[1] * x + down[1] * t;
      pts.push([px, py, plane.z(px, py) + s.z + h + thick]);
      // Normal: plane normal tilted across by the arch slope.
      const dh = (s.sag ? 2 * s.rise * a : -2 * s.rise * a) / s.r;
      const n = normalize([plane.n[0] - across[0] * dh, plane.n[1] - across[1] * dh, plane.n[2]]);
      nrm.push(inner ? [-n[0], -n[1], -n[2]] : n);
    }
    return [pts, nrm];
  };
  const [a, na] = ring(lo.t, lo, false), [b, nb] = ring(hi.t, hi, false);
  out.grid(a, b, na, nb, plane.n);
  // Lip at the lower (eave-side) end: from the skin to its underside.
  const [ai] = ring(lo.t, lo, true);
  const lip = [down[0], down[1], -plane.s * .3];
  out.grid(a, ai, a.map(() => normalize(lip)), a.map(() => normalize(lip)), lip);
  if (under) {
    const [bi, nbi] = ring(hi.t, hi, true);
    const [ai2, nai] = ring(lo.t, lo, true);
    out.grid(ai2, bi, nai, nbi, nai[0]);
  }
}

function field(out, face, fronts, color, seed, holes) {
  const plane = planeOf(face);
  if (!plane || plane.s < .12 || plane.s > 2.2) return 0;
  const poly = extendFace(face, plane, fronts);
  const down = [-plane.gx / plane.s, -plane.gy / plane.s];
  const across = [-down[1], down[0]];
  const step = EXPOSED / Math.sqrt(1 + plane.s * plane.s);
  const length = (EXPOSED + .07) / Math.sqrt(1 + plane.s * plane.s);
  const cs = poly.map(p => p[0] * across[0] + p[1] * across[1]);
  const cmin = Math.min(...cs), cmax = Math.max(...cs);
  const base = [0, 0];
  // Weathered clay: the roof colour muted towards brown, pans darker with grime, caps paler.
  const clay = weathered(color);
  const panTone = shadeHex(mixHex(clay, 0x5a4a3c, .14), .9), capTone = shadeHex(mixHex(clay, 0xc89272, .1), .98);
  let tiles = 0;
  const k0 = Math.ceil((cmin - COLUMN / 2) / COLUMN), k1 = Math.floor((cmax + COLUMN / 2) / COLUMN);
  for (let k = k0; k <= k1; k++) {
    for (const cap of [false, true]) {
      const c = k * COLUMN + (cap ? COLUMN / 2 : 0);
      const span = clipLine(poly, across[0] * c, across[1] * c, down[0], down[1]);
      if (!span) continue;
      const [tTop, tLow] = span;
      // Courses from the eave (largest t) upward.
      let t = tLow, course = 0;
      while (t > tTop + .02) {
        const t1 = Math.max(tTop, t - length);
        const mid = (t + t1) / 2;
        const mx = across[0] * c + down[0] * mid, my = across[1] * c + down[1] * mid;
        if (!holes(mx, my)) {
          const h = hash32(seed, k, course, cap ? 1 : 0);
          const v = unitHash(h);
          const tone = v < .06 ? mixHex(clay, 0x4a4636, .4) : v > .92 ? mixHex(clay, 0xd8ac86, .3) : clay;
          out.color = shadeHex(cap ? mixHex(capTone, tone, .5) : mixHex(panTone, tone, .35), .84 + .26 * unitHash(hash32(h, 7)));
          const lift = course ? .016 : 0;
          const jitter = (unitHash(hash32(h, 3)) - .5) * .012;
          const lo = cap ? { t, c: c + jitter, z: .036 + lift, r: .074, rise: .062 } :
            { t, c: c + jitter, z: .006 + lift, r: .088, rise: .042, sag: true };
          const hi = cap ? { t: t1, c: c + jitter, z: .036, r: .066, rise: .058 } :
            { t: t1, c: c + jitter, z: .006, r: .1, rise: .046, sag: true };
          tileShell(out, base, across, down, plane, lo, hi, null, course === 0);
          tiles++;
        }
        t -= step;
        course++;
      }
    }
  }
  return tiles;
}

// Ridge and hip lines: edges shared by two faces that both fall away from it.
function seamsOf(faces, eave) {
  const shared = new Map(), out = [];
  const key = p => p.map(c => Math.round(c * 100)).join(',');
  for (const face of faces) for (let i = 0; i < face.length; i++) {
    const a = face[i], b = face[(i + 1) % face.length];
    if (Math.max(a[2], b[2]) < eave + .24 || Math.hypot(b[0] - a[0], b[1] - a[1]) < .5) continue;
    const k = [key(a), key(b)].sort().join(';');
    if (!shared.has(k)) { shared.set(k, { a, b, face }); continue; }
    const other = shared.get(k).face;
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const falls = patch => patch.some(p => {
      const along = ((p[0] - mid[0]) * dx + (p[1] - mid[1]) * dy) / (length * length);
      const offset = ((p[0] - mid[0]) * dy - (p[1] - mid[1]) * dx) / length;
      return Math.abs(offset) > .15 && p[2] < mid[2] + along * (b[2] - a[2]) - .035;
    });
    if (falls(face) && falls(other)) out.push(a[2] <= b[2] ? [a, b] : [b, a]);
  }
  return out;
}

function seams(out, faces, color, seed, eave) {
  let caps = 0;
  const mortar = 0xb9b2a4;
  for (const [a, b] of seamsOf(faces, eave)) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const length = Math.hypot(dx, dy, dz);
    const u = [dx / length, dy / length, dz / length];
    const side = normalize([-u[1], u[0], 0]);
    const up = normalize([u[1] * side[2] - u[2] * side[1], u[2] * side[0] - u[0] * side[2], u[0] * side[1] - u[1] * side[0]]);
    const upward = up[2] < 0 ? up.map(v => -v) : up;
    const lift = .085;
    const p = (s, x, h) => [a[0] + u[0] * s + side[0] * x + upward[0] * h, a[1] + u[1] * s + side[1] * x + upward[1] * h,
      a[2] + u[2] * s + side[2] * x + upward[2] * h];
    // Mortar beds either side of the caps.
    out.color = mortar;
    for (const sgn of [-1, 1]) {
      const e0 = p(0, sgn * .17, lift - .02), e1 = p(length, sgn * .17, lift - .02);
      const i0 = p(0, sgn * .11, lift + .04), i1 = p(length, sgn * .11, lift + .04);
      out.facet([e0, e1, i1, i0], upward.map((v, i) => v + side[i] * sgn * .6));
    }
    // Cap tiles from the low end up, each lapping the next; the lower end is the wide one.
    const piece = .4, lap = .07;
    const n = Math.max(1, Math.ceil(length / (piece - lap)));
    const stepLen = length / n;
    for (let i = 0; i < n; i++) {
      const s0 = i * stepLen, s1 = Math.min(length + .02, s0 + piece);
      const h = hash32(seed, i, Math.round(a[0] * 7), 0x72696467);
      out.color = shadeHex(weathered(color), .9 + .16 * unitHash(h));
      const arc = (s, r, rise, inner) => {
        const pts = [], nrm = [];
        for (let j = 0; j <= 6; j++) {
          const ang = Math.PI * j / 6;
          const x = Math.cos(ang) * r, y = Math.sin(ang) * rise;
          pts.push(p(s, x, lift + y - (inner ? .015 : 0) + (i ? .0 : 0)));
          const n = normalize(side.map((v, k) => v * Math.cos(ang) / r + upward[k] * Math.sin(ang) / rise));
          nrm.push(inner ? n.map(v => -v) : n);
        }
        return [pts, nrm];
      };
      const [lo, nlo] = arc(s0, .135, .1 + .012, false);
      const [hi, nhi] = arc(s1, .12, .09, false);
      // Each cap sits a little proud of the one above it at its lower end.
      const [loI] = arc(s0, .135, .1 + .012, true);
      out.grid(lo, hi, nlo, nhi, upward);
      const lipN = u.map(v => -v);
      out.grid(lo, loI, lo.map(() => lipN), lo.map(() => lipN), lipN);
      caps++;
    }
  }
  return caps;
}

// One course of a beirado: clay tile ends (pans and caps) set in lime mortar, along a wall frame.
export function beiradoRow(out, w, s0, s1, t0, t1, z, rowH, depth, clay, seed) {
  // Mortar backing, recessed behind the tile ends.
  const back = depth - .11;
  out.color = 0xdcd5c6;
  extrude(out, w, s0, s1, [P.line(-.02, 0, back, 0), P.line(back, 0, back, rowH), P.line(back, rowH, -.02, rowH)], z,
    { t0, t1 });
  const u0 = s0 - t0 * depth + .06, u1 = s1 + t1 * depth - .06;
  const n = Math.floor((u1 - u0) / COLUMN);
  const off = (u1 - u0 - n * COLUMN) / 2;
  for (let i = 0; i <= n; i++) {
    for (const cap of [false, true]) {
      if (cap && i === n) continue;
      const u = u0 + off + i * COLUMN + (cap ? COLUMN / 2 : 0);
      const h = hash32(seed, i, cap ? 1 : 0);
      out.color = shadeHex(cap ? weathered(clay) : shadeHex(weathered(clay), .8), .88 + .2 * unitHash(h));
      const r = cap ? .072 : .092, cz = cap ? z + .045 : z + .1;
      const steps = 5;
      const outer = [], inner = [], no = [], ni = [];
      for (let j = 0; j <= steps; j++) {
        // Caps arch upward, pans hang down.
        const ang = cap ? Math.PI * (1 - j / steps) : Math.PI + Math.PI * j / steps;
        const ry = cap ? .065 : .07;
        const cu = u + Math.cos(ang) * r, czz = cz + Math.sin(ang) * ry;
        const nn = [Math.cos(ang) / r, Math.sin(ang) / ry];
        const l = Math.hypot(nn[0], nn[1]);
        outer.push([cu, czz]); no.push([nn[0] / l, nn[1] / l]);
        inner.push([u + Math.cos(ang) * (r - .014), cz + Math.sin(ang) * (ry - .014)]);
        ni.push([-nn[0] / l, -nn[1] / l]);
      }
      const d0 = back - .05, d1 = depth;
      const toW = (pts, d) => pts.map(([uu, zz]) => at(w, uu, d, zz));
      const toN = nrm => nrm.map(([nu, nz]) => frameNormal(w, nu, 0, nz));
      out.grid(toW(outer, d0), toW(outer, d1), toN(no), toN(no), toN(no)[Math.floor(steps / 2)]);
      out.grid(toW(inner, d0), toW(inner, d1), toN(ni), toN(ni), toN(ni)[Math.floor(steps / 2)]);
      const lip = frameNormal(w, 0, 1, 0);
      out.grid(toW(outer, d1), toW(inner, d1), outer.map(() => lip), outer.map(() => lip), lip);
    }
  }
}

export { cylinder, frameBox, planBox, wallFrame };
