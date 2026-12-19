import { archCurve } from '../geometry.js';
import { bounds, facade, quad, shells, triangle } from './geometry.js';

const interpolateX = ([a, b], z) => a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]);

// Divide a polygon with courtyards into monotone strips.
// Events are vertex heights in plan, plus an optional roof ridge. Intersect at
// each open strip midpoint to avoid double-counting edges through a vertex.
export function* planStrips(rings, split) {
  const breaks = new Set(rings.flat().map(point => point[1]));
  if (split !== undefined) breaks.add(split);
  const levels = [...breaks].sort((a, b) => a - b);
  const edges = rings.flatMap(ring => ring.map((point, i) => [ring.at(i - 1), point]))
    .filter(([a, b]) => a[1] !== b[1]);
  for (let i = 1; i < levels.length; i++) {
    const z0 = levels[i - 1], z1 = levels[i], mid = (z0 + z1) * 0.5;
    const active = edges.filter(([a, b]) => (a[1] < mid) !== (b[1] < mid))
      .sort((a, b) => interpolateX(a, mid) - interpolateX(b, mid));
    for (let j = 1; j < active.length; j += 2) {
      const left = active[j - 1], right = active[j];
      if (interpolateX(right, mid) - interpolateX(left, mid) < 1e-8) continue;
      yield [[interpolateX(left, z0), z0], [interpolateX(left, z1), z1],
        [interpolateX(right, z1), z1], [interpolateX(right, z0), z0]];
    }
  }
}

export function grade(g, part) {
  return g.geographicElevation ? part.y : 0;
}

/** Draw the walls and the roof from the surveyed rings, including the gable ends and courtyards. */
export function envelope(g, part, wall, roof, base, eave, rise = 0, ridge = 'auto') {
  for (const rings of shells(part)) {
    const plan = bounds(rings[0]);
    const acrossX = ridge === 'z' || (ridge === 'auto' && plan.d > plan.w);
    const swap = ([x, z]) => [z, x];
    const mid = acrossX ? plan.x : plan.z;
    const half = (acrossX ? plan.w : plan.d) * 0.5;
    const across = ([x, z]) => acrossX ? x : z;
    const top = point => [point[0],
      rise > 0 && half > 0 ? eave + rise * (1 - Math.min(1, Math.abs(across(point) - mid) / half)) : eave,
      point[1]];
    const lowest = g.geographicElevation && base <= part.y + 0.01
      ? Math.min(base, ...part.vertexGround) - 0.18 : base;
    for (const ring of rings) for (let i = 0; i < ring.length; i++) {
      const a = ring.at(i - 1), b = ring[i];
      const t = (mid - across(a)) / (across(b) - across(a));
      const chain = rise && t > 0 && t < 1
        ? [a, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], b] : [a, b];
      for (let j = 1; j < chain.length; j++) {
        const [p, q] = [chain[j - 1], chain[j]];
        quad(g, wall, [p[0], lowest, p[1]], [q[0], lowest, q[1]], top(q), top(p));
      }
    }
    const sections = acrossX ? rings.map(ring => ring.map(swap)) : rings;
    for (const strip of planStrips(sections, rise ? mid : undefined)) {
      const corners = acrossX ? strip.reverse().map(swap) : strip;
      const [a, b, c, d] = corners.map(top);
      triangle(g, roof, a, b, c);
      triangle(g, roof, a, c, d);
    }
  }
}

export function frontOf(g, part, { x, z, w, yaw } = facade(part)) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const point = (u, y, forward) => [x + u * c + forward * s, y, z - u * s + forward * c];
  return {
    w, point,
    box(key, u, y, width, height, depth, forward = 0.1) {
      const [px, py, pz] = point(u, y, forward);
      g.box(key, px, py, pz, width, height, depth, yaw);
    },
    profile(key, outline, depth, forward = 0.1) {
      const [px, , pz] = point(0, 0, forward);
      g.profile(key, outline, pz, depth, yaw, px);
    },
    arch(key, panel, u, y, span, spring, rise, { pointed = false, rim = 0.2, depth = 0.15 } = {}) {
      const curve = archCurve(span, rise, pointed, 6 + g.detail * 4);
      const ring = [[u - span / 2, y], ...curve.map(([a, b]) => [u + a, y + spring + b]),
        [u + span / 2, y]];
      if (panel) this.profile(panel, ring, 0.07, depth);
      g.chain(key, ring.map(([a, b]) => point(a, b, depth + 0.04)), rim, rim);
    },
  };
}

export function bays(g, front, panel, surround, y, count, { span = front.w * 0.86, width, height = 1.65 } = {}) {
  const pitch = span / count;
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * pitch;
    const w = width ?? Math.min(pitch * 0.57, 2.5);
    if (surround && g.detail >= 1) front.box(surround, x, y - 0.13, w + 0.35, height + 0.28, 0.16);
    front.box(panel, x, y, w, height, 0.085, 0.20);
    if (surround && g.detail >= 2) {
      front.box(surround, x, y + height * 0.49, w, 0.08, 0.08, 0.26);
      front.box(surround, x, y, 0.08, height, 0.08, 0.26);
    }
  }
}

export function pedimentAt(front, key, high, width, rise, depth = 0.36) {
  front.profile(key, [[-width / 2, high - rise], [0, high], [width / 2, high - rise]], depth);
  front.box(key, 0, high - rise - 0.27, width * 1.045, 0.29, depth * 1.22);
}

export function courtyard(g, part, stone, y, height, pitch = 3.4) {
  // The mapped void remains open. Pillars and arches are set inside its edge.
  for (const [, ...holes] of shells(part)) for (const ring of holes) {
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring.at(i - 1), [ex, ez] = ring[i];
      const dx = ex - x, dz = ez - z, length = Math.hypot(dx, dz);
      if (length < 1.5) continue;
      const nx = -dz / length * 0.63, nz = dx / length * 0.63;
      const count = Math.max(1, Math.round(length / pitch));
      const span = length / count;
      for (let j = 0; j < count; j++) {
        const t = j / count;
        g.box(stone, x + dx * t + nx, y, z + dz * t + nz, 0.49, height, 0.49);
        const arch = archCurve(span - 0.30, 0.82, false, 5 + g.detail * 2);
        g.chain(stone, arch.map(([u, v]) => {
          const along = (span * (j + 0.5) + u) / length;
          return [x + dx * along + nx, y + height - 0.85 + v, z + dz * along + nz];
        }), 0.30);
      }
    }
  }
}

