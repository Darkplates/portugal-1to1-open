import { archCurve } from '../geometry.js';
import { edgeFrame, edgeWall } from './w237-geometry.js';

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// OSM outer rings are clockwise in X/Z. Draw both faces and the reveals so
// sunlight and sightlines can pass through an opening in a roofless ruin.
export function openedShell(g, ring, base, crown, thickness, openings) {
  const normal = ring.map(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length], length = Math.hypot(u - x, v - z);
    return [(v - z) / length, (x - u) / length];
  });
  const inside = ring.map(([x, z], i) => {
    const [dx, dz] = normal.at(i - 1), [u, v] = normal[i];
    const miter = thickness / (1 + dx * u + dz * v);
    return [x + (dx + u) * miter, z + (dz + v) * miter];
  });
  for (const [i, a] of ring.entries()) {
    const j = (i + 1) % ring.length, b = ring[j];
    const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const outer = t => mix(a, b, t / width);
    const [dx, dz] = normal[i];
    const inner = t => {
      if (t <= 0) return inside[i];
      if (t >= width) return inside[j];
      const [x, z] = outer(t);
      return [x + dx * thickness, z + dz * thickness];
    };
    const [topA, topB] = [crown[i], crown[j]];
    const topAt = x => topA + (topB - topA) * x / width;
    const holes = (openings[i] ?? []).map(([fraction, span, low, high]) =>
      [Math.max(0, fraction * width - span / 2), Math.min(width, fraction * width + span / 2), low, high]);
    const stops = [...new Set([0, width, ...holes.flatMap(h => h.slice(0, 2))])].sort((a, b) => a - b);
    const point = ([x, z], y) => [x, y, z];
    const bridge = (x, y, u, v, reverse = false) => {
      const vertices = [point(outer(x), y), point(inner(x), y), point(inner(u), v), point(outer(u), v)];
      if (reverse) vertices.reverse();
      g.quad('stone', ...vertices);
    };
    for (let k = 1; k < stops.length; k++) {
      const x = stops[k - 1], u = stops[k], mid = (x + u) / 2;
      const active = holes.filter(([left, right]) => left < mid && mid < right).sort((a, b) => a[2] - b[2]);
      let bottom = base;
      for (const [, , low, high] of [...active, [0, width, Infinity, Infinity]]) {
        const left = Math.min(low, topAt(x)), right = Math.min(low, topAt(u));
        if (left > bottom && right > bottom) {
          edgeWall(g, 'stone', outer(x), outer(u), bottom, bottom, left, right);
          edgeWall(g, 'stone', inner(u), inner(x), bottom, bottom, right, left);
        }
        bottom = high;
      }
      bridge(x, topAt(x), u, topAt(u), true);
    }
    for (const [x, u, low, high] of holes) {
      if (low > base) bridge(x, low, u, low, true);
      bridge(x, high, u, high);
      bridge(x, low, x, high);
      bridge(u, low, u, high, true);
    }
  }
}

export function ribbon(g, path, width, height, material = 'stone') {
  if (path.length < 2) return;
  const closed = path[0][0] === path.at(-1)[0] && path[0][1] === path.at(-1)[1];
  const normal = (a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    return [-dz / length, dx / length];
  };
  const edges = path.map((p, i) => {
    const prev = path[i - 1] ?? (closed ? path.at(-2) : p);
    const next = path[i + 1] ?? (closed ? path[1] : p);
    const a = normal(prev, p), b = normal(p, next);
    const scale = width / (2 * Math.max(.54, 1 + a[0] * b[0] + a[1] * b[1]));
    const dx = (a[0] + b[0]) * scale, dz = (a[1] + b[1]) * scale;
    return [[p[0] - dx, p[1] - dz], [p[0] + dx, p[1] + dz]];
  });
  const crowns = path.map((p, i) => p[2] + (typeof height === 'function' ? height(p, i) : height));
  const plinth = (a, y) => [a[0], y, a[1]];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = edges[i - 1], [c, d] = edges[i];
    const y = crowns[i - 1], v = crowns[i];
    const low = path[i - 1][2] - .65, lower = path[i][2] - .65;
    edgeWall(g, material, c, a, lower, low, v, y);
    edgeWall(g, material, b, d, low, lower, y, v);
    g.quad(material, plinth(a, y), plinth(b, y), plinth(d, v), plinth(c, v));
    if (!closed && i === 1) edgeWall(g, material, a, b, low, low, y, y);
    if (!closed && i === path.length - 1) edgeWall(g, material, d, c, lower, lower, v, v);
  }
}

export function crenellate(g, ring, top, tier, spacing = 1.65) {
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1) continue;
    const wall = edgeFrame(g, a, b, top);
    const count = Math.max(1, Math.round(length / (spacing * (tier === 2 ? 1.35 : 1))));
    for (let j = 0; j < count; j++) {
      const x = length * ((j + .5) / count - .5);
      wall.box('stone', x, -.05, -.27, length / count * .57, .81, .55);
      if (tier === 0) wall.box('trim', x, .74, -.27, length / count * .61, .095, .61);
    }
  }
}

export function gate(g, a, b, y, width, spring, rise, height, depth, pointed, tier) {
  const frame = edgeFrame(g, a, b, y);
  const span = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const curve = archCurve(width, rise, pointed, tier === 2 ? 6 : 12)
    .map(([x, h]) => [x, spring + h]);
  frame.profile('stone', [[-span / 2, -.55], [-width / 2, -.55], ...curve,
    [width / 2, -.55], [span / 2, -.55], [span / 2, height], [-span / 2, height]], 0, depth);
  for (const side of [-1, 1]) {
    const rim = [[-width / 2, 0], ...curve, [width / 2, 0]];
    frame.chain('trim', rim.map(([x, h]) => [x, h, side * (depth / 2 + .04)]), .18, .18);
  }
  return frame;
}

// Interpolate grade along the same mapped wall chord on both sides of a gate.
export function splitAtGates(path, entrances, width) {
  const lengths = [0];
  for (let i = 1; i < path.length; i++) {
    lengths.push(lengths.at(-1) + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  }
  function station(distance) {
    const i = lengths.findIndex(length => length >= distance);
    return i <= 0 ? path[i === 0 ? 0 : path.length - 1]
      : mix(path[i - 1], path[i], (distance - lengths[i - 1]) / (lengths[i] - lengths[i - 1]));
  }
  function cut(start, end) {
    return [station(start), ...path.filter((_, i) => lengths[i] > start && lengths[i] < end), station(end)];
  }
  const gates = [];
  for (const entrance of entrances) {
    let best = 1.7, along;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], length = lengths[i] - lengths[i - 1];
      const t = Math.max(0, Math.min(1, ((entrance.at[0] - a[0]) * (b[0] - a[0]) +
        (entrance.at[1] - a[1]) * (b[1] - a[1])) / length ** 2));
      const p = mix(a, b, t), error = Math.hypot(entrance.at[0] - p[0], entrance.at[1] - p[1]);
      if (error < best) [best, along] = [error, lengths[i - 1] + t * length];
    }
    if (along !== undefined && along > width / 2 && along < lengths.at(-1) - width / 2) {
      gates.push({ ...entrance, start: along - width / 2, end: along + width / 2 });
    }
  }
  gates.sort((a, b) => a.start - b.start);
  const walls = [];
  let start = 0;
  for (const g of gates) {
    if (g.start > start) walls.push(cut(start, g.start));
    g.a = station(g.start);
    g.b = station(g.end);
    start = g.end;
  }
  if (start < lengths.at(-1)) walls.push(cut(start, lengths.at(-1)));
  return { walls, gates };
}
