import { RF } from '../../shared/enums.js';

const corners = [
  { road: 162942437, approach: 774709518, e: -42171.11, n: -80166.94 },
  { road: 40730255, approach: 40730257, e: -17709.50, n: 189312.92 },
];

function cornerFor(tile) {
  if (tile.zone !== 0) return;
  const { originX, originY, size } = tile;
  for (const spec of corners) {
    const { e, n } = spec;
    if (e >= originX && e < originX + size && n >= originY && n < originY + size) return spec;
  }
}

function terminal(entry, x, y) {
  const points = entry.path.points;
  const from = Math.hypot(points[0].x - x, points[0].y - y) < 0.035;
  if (!from && Math.hypot(points.at(-1).x - x, points.at(-1).y - y) >= 0.035) return;
  const p = points[from ? 0 : points.length - 1];
  const q = points[from ? 1 : points.length - 2];
  const length = Math.hypot(q.x - p.x, q.y - p.y);
  if (length < 0.01) return;
  return { p, dx: (q.x - p.x) / length, dy: (q.y - p.y) / length, from };
}

// The two mapped access roads turn across the bridge's terminal section.
// Fill the outside of each corner and open the inside parapet of the turn.
export function bridgeAbutment(tile, entries, batch, lift) {
  const spec = cornerFor(tile);
  if (!spec) return;
  const x = spec.e - tile.originX, y = spec.n - tile.originY;
  const a = entries.find(entry => entry.road.id === spec.road && entry.road.flags & RF.BRIDGE);
  const b = entries.find(entry => entry.road.id === spec.approach && terminal(entry, x, y));
  if (!a || !b) return;
  const u = terminal(a, x, y), v = terminal(b, x, y);
  if (!u || !v || Math.abs(u.p.h - v.p.h) > 0.04) return;
  const turn = u.dx * v.dy - u.dy * v.dx;
  const side = Math.sign(turn);
  if (!side) return;
  a.corner = { from: u.from, side: side * (u.from ? 1 : -1), open: Math.min(5, b.half + 0.8) };
  const angle = Math.atan2(-u.dx * side, u.dy * side);
  const delta = Math.atan2(-turn, -(u.dx * v.dx + u.dy * v.dy));
  const steps = Math.max(2, Math.ceil(Math.abs(delta) * Math.max(a.half, b.half) / 0.65));
  const surface = batch.get('gnd.asphalt');
  const centre = surface.vertex(x, y, (u.p.h + v.p.h) * 0.5 + lift);
  let prior;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, heading = angle + delta * t;
    const width = a.half + (b.half - a.half) * t;
    const h = u.p.h + (v.p.h - u.p.h) * t + lift;
    const outer = surface.vertex(x + Math.cos(heading) * width, y + Math.sin(heading) * width, h);
    if (i) surface.triangle(centre, delta > 0 ? prior : outer, delta > 0 ? outer : prior);
    prior = outer;
  }
}

export function abutmentRails(entry, side, interpolate) {
  const { path, corner } = entry;
  const { sections } = path;
  if (corner?.side !== side || path.length <= corner.open) return sections;
  const distance = corner.from ? corner.open : path.length - corner.open;
  const i = sections.findIndex(section => section.distance > distance);
  if (i <= 0) return sections;
  const a = sections[i - 1], b = sections[i];
  const t = (distance - a.distance) / (b.distance - a.distance);
  const end = interpolate(a, b, t, a.h + t * (b.h - a.h));
  return corner.from ? [end, ...sections.slice(i)] : [...sections.slice(0, i), end];
}
