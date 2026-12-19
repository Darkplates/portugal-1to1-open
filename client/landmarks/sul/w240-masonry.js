import { archCurve } from '../geometry.js';
import { triangulatePolygon } from '../../buildings/polygon.js';
import { surface } from './structures.js';

const xy = ([x, z], y) => [x, y, z];

export function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function mix(a, b, t) {
  return a.map((value, i) => value + (b[i] - value) * t);
}

export function ordered(ring) {
  const area = ring.reduce((sum, a, i) => {
    const b = ring[(i + 1) % ring.length];
    return sum + a[0] * b[1] - b[0] * a[1];
  }, 0);
  return area > 0 ? ring : ring.slice().reverse();
}

function inward(a, b) {
  const len = distance(a, b);
  return [(a[1] - b[1]) / len, (b[0] - a[0]) / len];
}

// Miter the caps while keeping short concave corners from folding into the next span.
export function inset(ring, width) {
  return ring.map((point, i) => {
    const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length];
    const before = inward(a, point), after = inward(point, b);
    const limit = Math.min(width, distance(a, point) * .46, distance(point, b) * .46);
    const scale = limit / Math.max(.58, 1 + before[0] * after[0] + before[1] * after[1]);
    return [point[0] + (before[0] + after[0]) * scale,
      point[1] + (before[1] + after[1]) * scale, point[2]];
  });
}

export class Masonry {
  constructor(builder) {
    this.builder = builder;
    this.batches = new Map();
  }

  triangle(material, a, b, c) {
    let batch = this.batches.get(material);
    if (!batch) {
      batch = { positions: [], uvs: [] };
      this.batches.set(material, batch);
    }
    const dx = Math.max(a[0], b[0], c[0]) - Math.min(a[0], b[0], c[0]);
    const dz = Math.max(a[2], b[2], c[2]) - Math.min(a[2], b[2], c[2]);
    const horizontal = Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1]) < .02;
    for (const point of [a, b, c]) {
      batch.positions.push(...point);
      batch.uvs.push((dx >= dz || horizontal ? point[0] : point[2]) / 3,
        (horizontal ? point[2] : point[1]) / 3);
    }
  }

  quad(material, a, b, c, d) {
    this.triangle(material, a, b, c);
    this.triangle(material, a, c, d);
  }

  slab(material, ring, height) {
    const mesh = triangulatePolygon(ring.flatMap(([x, z]) => [x, z]));
    if (!mesh) throw new RangeError('Invalid surveyed landmark ring');
    const { points, indices } = mesh;
    const vertices = points.map(point => xy(point, height));
    for (let i = 0; i < indices.length; i += 3) {
      this.triangle(material, vertices[indices[i]], vertices[indices[i + 2]], vertices[indices[i + 1]]);
    }
  }

  solid(material, trace, floor, top, cap = material) {
    const ring = ordered(trace);
    this.slab(cap, ring, top);
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      this.quad(material, xy(a, floor(a)), xy(a, top), xy(b, top), xy(b, floor(b)));
    });
  }

  hip(material, x, y, z, width, length, rise, ridge) {
    const a = [x - width / 2, y, z + length / 2], b = [x + width / 2, y, z + length / 2];
    const c = [x + width / 2, y, z - length / 2], d = [x - width / 2, y, z - length / 2];
    const alongX = width > length;
    const east = alongX ? width * ridge / 2 : 0, south = alongX ? 0 : length * ridge / 2;
    const p = [x + east, y + rise, z + south], q = [x - east, y + rise, z - south];
    if (alongX) {
      this.quad(material, a, b, p, q);
      this.triangle(material, b, c, p);
      this.quad(material, c, d, q, p);
      this.triangle(material, d, a, q);
    } else {
      this.triangle(material, a, b, p);
      this.quad(material, b, c, q, p);
      this.triangle(material, c, d, q);
      this.quad(material, d, a, p, q);
    }
  }

  // The trace is an exterior face. The inner face and cap share the mitred plan.
  course(material, a, b, c, d, al, bl, ah, bh, close = false) {
    this.quad(material, xy(a, al), xy(a, ah), xy(b, bh), xy(b, bl));
    this.quad(material, xy(b, bh), xy(a, ah), xy(c, ah), xy(d, bh));
    this.quad(material, xy(d, bl), xy(d, bh), xy(c, ah), xy(c, al));
    if (close) {
      this.quad(material, xy(c, al), xy(c, ah), xy(a, ah), xy(a, al));
      this.quad(material, xy(b, bl), xy(b, bh), xy(d, bh), xy(d, bl));
    }
  }

  merlons(material, a, b, start, end, spacing, height) {
    const length = distance(a, b);
    if (length < 2.4) return;
    const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
    const n = Math.max(1, Math.round(length / spacing)), yaw = -Math.atan2(dz, dx);
    for (let i = 0; i < n; i++) {
      const t = (i + .44) / n;
      this.builder.box(material, a[0] + (b[0] - a[0]) * t - dz * .23,
        start + (end - start) * t - .035, a[1] + (b[1] - a[1]) * t + dx * .23,
        length * .5 / n, height + .07, .46, yaw);
    }
  }

  wall(material, trace, { width, bottom, top, omit = () => false, crenels = 0, cap = true }) {
    const ring = ordered(trace), back = inset(ring, width);
    const lip = crenels ? inset(ring, .46) : null;
    ring.forEach((a, i) => {
      const j = (i + 1) % ring.length;
      const b = ring[j], c = back[i], d = back[j];
      if (omit(a, b)) return;
      const ah = top(a), bh = top(b);
      this.builder.traceFoundation?.({
        role: 'surveyed wall', a: xy(a, bottom(a)), b: xy(b, bottom(b)), top: Math.max(ah, bh), material,
      });
      this.course(material, a, b, c, d, bottom(a), bottom(b), ah, bh);
      if (!crenels) return;
      const aa = lip[i], bb = lip[j];
      if (cap) this.course(material, a, b, aa, bb, ah, bh, ah + .45, bh + .45);
      this.merlons(material, a, b, ah + .45, bh + .45, crenels, .70);
    });
  }

  // The cut travels through both masonry faces. It shares the curtain at either end.
  gate(material, edge, { fraction = .5, width, base, spring, rise, top, depth, segments, pointed, seat = 'terrain' }) {
    const [a, b] = edge, len = distance(a, b), normal = inward(a, b);
    const front = (u, y, inset = 0) => {
      const [x, z] = mix(a, b, fraction + u / len);
      return [x + normal[0] * inset, y, z + normal[1] * inset];
    };
    const arch = archCurve(width, rise, pointed, segments).map(([x, y]) => [x, y + base + spring]);
    const start = -len * fraction, end = len * (1 - fraction);
    if (seat === 'terrain') for (const [outer, inner, floor] of [[start, -width / 2, a[2] - 1], [end, width / 2, b[2] - 1]]) {
      this.builder.traceFoundation?.({ role: 'arch jamb', a: front(outer, floor),
        b: front(inner, base - .3), gate: true });
    }
    const face = (low, high) => {
      const [x0, y0] = low, [x1, y1] = high;
      this.quad(material, front(x0, y0), front(x0, top), front(x1, top), front(x1, y1));
      this.quad(material, front(x1, y1, depth), front(x1, top, depth),
        front(x0, top, depth), front(x0, y0, depth));
    };
    face([start, a[2] - 1], [-width / 2, base - .3]);
    face([width / 2, base - .3], [end, b[2] - 1]);
    this.quad(material, front(start, top), front(start, top, depth), front(end, top, depth), front(end, top));
    this.quad(material, front(-width / 2, base - .3), front(-width / 2, base + spring),
      front(-width / 2, base + spring, depth), front(-width / 2, base - .3, depth));
    this.quad(material, front(width / 2, base - .3, depth), front(width / 2, base + spring, depth),
      front(width / 2, base + spring), front(width / 2, base - .3));
    for (let i = 1; i < arch.length; i++) {
      const [x0, y0] = arch[i - 1], [x1, y1] = arch[i];
      face(arch[i - 1], arch[i]);
      this.quad(material, front(x0, y0), front(x1, y1), front(x1, y1, depth), front(x0, y0, depth));
    }
    return front;
  }

  finish(name) {
    for (const [material, { positions, uvs }] of this.batches) {
      const mesh = surface(this.builder, material, positions, uvs);
      if (name) mesh.name = name;
    }
  }
}
