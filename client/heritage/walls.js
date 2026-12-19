import { sampleTerrain } from '../engine/collision.js';
import { ROAD } from '../../shared/enums.js';
import { box, lathe, point, shade } from './geometry.js';
import { clamp, crossing, frame, mod } from './site.js';
import { CASTLE_WALLS } from './source-features.js';

export const MERLON_PITCH = 1.4;
const TOWER_PITCH = 42;
const EPS = 0.0001;

export function castleHeight(line, zone, useSourceTags = true) {
  const native = line.tags?.wall === 'castle_wall';
  const legacy = useSourceTags && (line.cls === ROAD.WALL || line.cls === ROAD.CITY_WALL)
    ? CASTLE_WALLS[`${zone}/${line.id}`] : undefined;
  if (!native) return legacy;
  const height = /^\s*(\d+(?:\.\d+)?)\s*m?\s*$/.exec(line.tags.height ?? '');
  return height ? Number(height[1]) : legacy ?? 0;
}

/** Centre stations are spaced by pitch, including partial end pieces within margin. */
export function stations(length, pitch, phase, margin = 0) {
  if (![length, pitch, phase, margin].every(Number.isFinite) || length <= 0 || pitch <= 0 || margin < 0) return [];
  const first = mod(phase, pitch);
  const start = first + Math.ceil((-margin - first) / pitch) * pitch;
  const values = [];
  for (let d = start; d < length + margin - EPS; d += pitch) values.push(d);
  return values;
}

function makePath(points) {
  const edges = [];
  let distance = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, y, z] = points[i - 1], [xx, yy, zz] = points[i];
    const length = Math.hypot(xx - x, yy - y);
    if (length <= EPS) continue;
    const f = frame(x, y, (xx - x) / length, (yy - y) / length);
    edges.push({ ...f, z, zz, s: distance, end: distance + length, length });
    distance += length;
  }
  return { edges, length: distance };
}

function section(path, s, closed = false) {
  const { edges } = path;
  let lo = 0, hi = edges.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (edges[mid].end < s - EPS) lo = mid + 1;
    else hi = mid;
  }
  const e = edges[lo];
  const d = clamp(s - e.s, 0, e.length);
  const section = { ...e, x: e.x + d * e.tx, y: e.y + d * e.ty,
    z: e.z + (e.zz - e.z) * d / e.length };
  let neighbour;
  if (d >= e.length - EPS) neighbour = edges[lo + 1] ?? (closed ? edges[0] : null);
  else if (d <= EPS) neighbour = edges[lo - 1] ?? (closed ? edges.at(-1) : null);
  if (neighbour) {
    const divisor = Math.max(0.65, 1 + e.nx * neighbour.nx + e.ny * neighbour.ny);
    section.nx = (e.nx + neighbour.nx) / divisor;
    section.ny = (e.ny + neighbour.ny) / divisor;
    if (Math.hypot(section.nx, section.ny) < 0.25) return { ...section, nx: e.nx, ny: e.ny };
  }
  return section;
}

const TOP = 1, UNDERSIDE = 2;

function panel(batch, a, b, lowA, highA, lowB, highB, v0, v1, color, caps = 0, horizontal = TOP | UNDERSIDE) {
  const al = point(a, 0, lowA, v0), ar = point(a, 0, lowA, v1);
  const bl = point(b, 0, lowB, v0), br = point(b, 0, lowB, v1);
  const A = point(a, 0, highA, v0), C = point(a, 0, highA, v1);
  const B = point(b, 0, highB, v0), D = point(b, 0, highB, v1);
  batch.face(color, [ar, br, D, C]);
  batch.face(shade(color, 0.94), [bl, al, A, B]);
  if (horizontal & TOP) batch.face(shade(color, 1.06), [C, D, B, A]);
  // Shadow the intrados without closing the actual crossing.
  if (horizontal & UNDERSIDE) batch.face(shade(color, .40), [al, bl, br, ar]);
  if (caps & 1) batch.face(color, [al, ar, C, A]);
  if (caps & 2) batch.face(color, [br, bl, B, D]);
}

function wallTower(batch, f, height, radius, round, color, simple, gate = false) {
  const z = f.z;
  const top = z + height;
  // Keep the square towers aligned to the adjacent curtain; round cubelos are a seeded alternative.
  if (round) {
    const sides = simple ? 6 : 10;
    lathe(batch, f, [[radius * 1.08, z], [radius, z + .4], [radius, top - .46]], sides, color);
    lathe(batch, f, [[radius, top - .46], [radius * 1.13, top]], sides, shade(color, .66));
    lathe(batch, f, [[radius * 1.13, top], [0, top]], sides, shade(color, 1.18));
  } else {
    box(batch, f, -radius, radius, z, top - .42, -radius, radius, color);
    box(batch, f, -radius * 1.12, radius * 1.12, top - .42, top, -radius * 1.12, radius * 1.12,
      shade(color, 1.21));
  }
  if (simple) return;
  if (gate) {
    // Project the gallery beyond its corbels, leaving intervals between them.
    const lip = radius + 0.38;
    if (round) lathe(batch, f, [[radius, top - 0.32], [lip, top - 0.28], [lip, top + 0.11],
      [radius, top + 0.11]], 10, color);
    else box(batch, f, -lip, lip, top - 0.31, top + 0.11, -lip, lip, color);
    for (let j = 0; j < 12; j++) {
      const t = j * Math.PI / 6;
      const dx = Math.cos(t), dy = Math.sin(t);
      const d = (radius + 0.09) / (round ? 1 : Math.max(Math.abs(dx), Math.abs(dy)));
      const u = d * dx, v = d * dy;
      box(batch, f, u - 0.19, u + 0.19, top - 0.79, top - 0.26, v - 0.19, v + 0.19, shade(color, 0.87));
    }
  }
  for (let j = 0; j < (round ? 6 : 4); j++) {
    const angle = j * Math.PI * 2 / (round ? 6 : 4) + (round ? 0 : Math.PI / 4);
    const ring = round ? radius * 0.83 : radius * 1.03;
    const u = Math.cos(angle) * ring, v = Math.sin(angle) * ring;
    const merlon = Math.min(.46, radius * (round ? .30 : .39));
    box(batch, f, u - merlon, u + merlon, top, top + (round ? 1.18 : 1.46),
      v - merlon, v + merlon, shade(color, 1.22));
  }
}

function phaseAt(path, offset, pitch, seed) {
  const start = path.edges[0];
  const [ox, oy] = offset;
  const absolute = (start.x + ox) * start.tx + (start.y + oy) * start.ty;
  return mod((seed % 1024) * pitch / 1024 - absolute, pitch);
}

function merlons(batch, path, cuts, width, top, color, phase, pitch, closed, detailed, origin = [0, 0]) {
  const half = 0.40;
  const v0 = width * 0.14, v1 = width * 0.51;
  for (const center of stations(path.length, pitch, phase, half)) {
    const left = Math.max(0, center - half), right = Math.min(path.length, center + half);
    if (right - left < 0.055 || cuts.some(cut => Math.abs(center - cut.s) < cut.radius + 0.48)) continue;
    const axis = path.edges[0];
    const station = Math.round(((origin[0] + axis.x) * axis.tx + (origin[1] + axis.y) * axis.ty + center) / pitch);
    const variation = Math.imul(station, 0x9e3779b1) >>> 28;
    const height = 1.28 + (variation % 5) * .068;
    const tint = shade(color, 1.19 + variation * .007);
    if (detailed && variation % 3 === 0 && center > 0.06 && center < path.length - 0.06) {
      const l = section(path, center - 0.055, closed), r = section(path, center + 0.055, closed);
      batch.face(0x302b26, [point(l, 0, l.z + top + 0.32, v1 + 0.012),
        point(r, 0, r.z + top + 0.32, v1 + 0.012), point(r, 0, r.z + top + height - 0.09, v1 + 0.012),
        point(l, 0, l.z + top + height - 0.09, v1 + 0.012)]);
    }
    // Break the crenellation at a path joint so it follows the actual curtain.
    const segments = [left];
    const first = section(path, left, closed);
    if (first.end > left + EPS && first.end < right - EPS) segments.push(first.end);
    segments.push(right);
    for (let j = 1; j < segments.length; j++) {
      const a = section(path, segments[j - 1], closed);
      const b = section(path, segments[j], closed);
      panel(batch, a, b, a.z + top, a.z + top + height, b.z + top, b.z + top + height, v0, v1, tint,
        (j === 1 ? 1 : 0) | (j === segments.length - 1 ? 2 : 0), TOP);
    }
  }
}

function findGates(path, roads, width, rise) {
  const found = [];
  for (const edge of path.edges) {
    const dx = edge.tx * edge.length, dy = edge.ty * edge.length;
    const x = edge.x, y = edge.y;
    for (const road of roads.query(Math.min(x, x + dx), Math.min(y, y + dy), Math.max(x, x + dx),
      Math.max(y, y + dy))) {
      const hit = crossing(x, y, dx, dy, road);
      if (!hit || hit.sine < 0.53) continue;
      const radius = clamp(road.width / (2 * hit.sine) + width * 0.4, 0.9, 3.9);
      const s = edge.s + hit.t * edge.length;
      if (s - radius - 0.5 <= 0 || s + radius + 0.5 >= path.length) continue;
      const at = section(path, s);
      const samples = [section(path, s - radius), at, section(path, s + radius)];
      const spring = Math.max(at.z, Number.isFinite(hit.elevation) ? hit.elevation : at.z) + 2.10;
      const ceiling = Math.min(...samples.map(sample => sample.z + rise)) - 0.32;
      const archRise = Math.min(radius * 0.68, ceiling - spring);
      if (archRise < 0.28 || found.some(g => Math.abs(s - g.s) < radius + g.radius + 0.45)) continue;
      found.push({ s, radius, spring, archRise });
    }
  }
  return found.sort((a, b) => a.s - b.s);
}

function gateElevation(gate, s, offset = 0) {
  const r = (s - gate.s) / gate.radius;
  return gate.spring + gate.archRise * Math.sqrt(Math.max(0, 1 - r * r)) + offset;
}

function curtain(batch, path, gates, width, rise, color, config, closed, ground) {
  const distances = new Set([0, ...path.edges.map(e => e.end)]);
  for (const gate of gates) {
    for (let j = 0; j <= config.arch; j++) {
      distances.add(gate.s - gate.radius * Math.cos(Math.PI * j / config.arch));
    }
  }
  const sorted = [...distances].sort((a, b) => a - b);
  let gateIndex = 0;
  const trim = shade(color, 1.31), wallFoot = shade(color, .76), cap = shade(color, .59);
  const half = width * 0.5;
  for (let i = 1; i < sorted.length; i++) {
    const from = sorted[i - 1], to = sorted[i], middle = (from + to) / 2;
    if (to - from < EPS) continue;
    while (gates[gateIndex] && middle >= gates[gateIndex].s + gates[gateIndex].radius) gateIndex++;
    const gate = gates[gateIndex];
    const opening = gate && middle > gate.s - gate.radius;
    const a = section(path, from, closed), b = section(path, to, closed);
    const aTop = a.z + rise, bTop = b.z + rise;
    const aBottom = opening ? gateElevation(gate, from) : ground?.(a) ?? a.z;
    const bBottom = opening ? gateElevation(gate, to) : ground?.(b) ?? b.z;
    const ends = closed ? 0 : (from === 0 ? 1 : 0) | (to === path.length ? 2 : 0);
    const tint = shade(color, 0.97 + ((i * 13) % 7) * 0.009);
    if (config.curtainOnly) {
      panel(batch, a, b, aBottom, aTop, bBottom, bTop, -half, half, tint, ends, TOP | (opening ? UNDERSIDE : 0));
      continue;
    }
    // Spend the first retry on the silhouette. Fold the coping into the wall
    // and omit projecting trim before sacrificing any crenellations.
    if (config.simpleTowers) {
      panel(batch, a, b, aBottom, aTop, bBottom, bTop, -half, half, tint, ends, TOP | (opening ? UNDERSIDE : 0));
    } else {
      // Keep at least 0.32 m of headroom above the highest sampled arch.
      const band = closed ? .16 : .30;
      panel(batch, a, b, aBottom, aTop - band, bBottom, bTop - band, -half, half, tint, ends, opening ? UNDERSIDE : 0);
      panel(batch, a, b, aTop - band, aTop, bTop - band, bTop, -half - .08, half + .08, cap, ends, TOP);
    }
    if (!closed) {
      // The coping remains visible as a walk on the inner side.
      panel(batch, a, b, aTop, aTop + 0.32, bTop, bTop + 0.32, width * 0.14, width * 0.51, cap, ends, TOP);
      if (!opening && config.masonry) {
        for (const sign of [-1, 1]) {
          const slope = [point(a, 0, aBottom, sign * (half + 0.42)), point(b, 0, bBottom, sign * (half + 0.42)),
            point(b, 0, b.z + 1.37, sign * half), point(a, 0, a.z + 1.37, sign * half)];
          batch.face(wallFoot, sign > 0 ? slope : slope.reverse());
          if (ends & 1 || gates.some(g => Math.abs(g.s + g.radius - from) < EPS))
            batch.face(wallFoot, [slope[sign > 0 ? 0 : 3], point(a, 0, aBottom, sign * half), slope[sign > 0 ? 3 : 0]]);
          if (ends & 2 || gates.some(g => Math.abs(g.s - g.radius - to) < EPS))
            batch.face(wallFoot, [slope[sign > 0 ? 1 : 2], slope[sign > 0 ? 2 : 1], point(b, 0, bBottom, sign * half)]);
        }
      }
    }
    if (opening && !config.simpleTowers) {
      // Separate voussoir bands sit just outside the curtain to avoid coplanar faces.
      for (const side of [-1, 1]) {
        const outer = side * (half + 0.045);
        const inner = side * (half - 0.014);
        panel(batch, a, b, aBottom, aBottom + .28, bBottom, bBottom + .28,
          Math.min(inner, outer), Math.max(inner, outer), trim, 0);
      }
    }
  }
  for (const gate of gates) {
    for (const side of [-1, 1]) {
      const f = section(path, gate.s + side * gate.radius);
      const u0 = Math.min(0, side * .32), u1 = Math.max(0, side * .32);
      const orientation = frame(f.x, f.y, f.tx, f.ty);
      box(batch, orientation, u0, u1, f.z, gate.spring + 0.18, -half - 0.07, half + 0.07, trim);
    }
  }
}

function addTowers(batch, path, gates, width, rise, color, phase, seed, closed, level, ground) {
  const corners = [];
  const { edges } = path;
  if (closed && path.length < 26) return;
  for (let i = closed ? 0 : 1; i < edges.length; i++) {
    const before = edges[(i + edges.length - 1) % edges.length], after = edges[i];
    const turn = before.tx * after.tx + before.ty * after.ty;
    const cross = before.tx * after.ty - before.ty * after.tx;
    if (turn < 0.77 && turn > -0.94 && (!closed || cross > 0) &&
      !corners.some(s => Math.abs(s - after.s) < 4)) corners.push(after.s);
  }
  const radius = clamp(width * 0.83, 1.05, 2.75);
  const periodic = stations(path.length, TOWER_PITCH, phase)
    .filter(s => s > radius + 0.2 && s < path.length - radius - 0.2 && !corners.some(c => Math.abs(c - s) < 12));
  const usable = [...corners, ...periodic].filter(s => !gates.some(g => Math.abs(g.s - s) < g.radius + radius + 0.6));
  const gatePosts = new Set();
  for (const gate of gates) for (const side of [-1, 1]) {
    const s = gate.s + side * (gate.radius + radius * 1.45 + 0.45);
    if (s < radius || s > path.length - radius || gates.some(g => Math.abs(g.s - s) < g.radius + radius * 1.45)
      || [...gatePosts].some(other => Math.abs(other - s) < radius * 2.5)) continue;
    const axis = section(path, s), passage = section(path, gate.s);
    if (axis.tx * passage.tx + axis.ty * passage.ty > 0.97) gatePosts.add(s);
  }
  for (const s of new Set([...gatePosts, ...usable])) {
    const gate = gatePosts.has(s);
    if (!gate && [...gatePosts].some(other => Math.abs(other - s) < radius * 2.5)) continue;
    const f = section(path, s, closed);
    const square = { ...frame(f.x, f.y, f.tx, f.ty), z: ground?.(f, radius + 0.2) ?? f.z };
    const height = rise + (closed ? 2.2 : 1.65) + ((Math.round(s) + seed) % 3) * 0.23;
    wallTower(batch, square, height + f.z - square.z, radius, (seed + Math.round(s)) % 3 === 0, color, level === 1, gate);
  }
}

export function cityWall(batch, line, tile, roads, palette, config, level, seed, measuredHeight) {
  const terrain = tile.terrain;
  const sample = terrain?.n >= 2 && terrain.heights?.length === terrain.n ** 2 && tile.size > 0
    ? (x, y) => sampleTerrain(terrain, tile.size, x, y) : null;
  const points = [];
  if (!line.pts || line.pts.length % 2) return 0;
  for (let i = 0; i + 1 < line.pts.length; i += 2) {
    const x = line.pts[i], y = line.pts[i + 1], z = line.z?.[i / 2];
    if (![x, y, z].every(Number.isFinite)) return 0;
    const last = points.at(-1);
    if (sample && last) {
      const steps = Math.ceil(Math.hypot(x - last[0], y - last[1]) / 4);
      if (steps > 2048) return 0;
      for (let j = 1; j < steps; j++) {
        const e = last[0] + (x - last[0]) * j / steps, n = last[1] + (y - last[1]) * j / steps;
        points.push([e, n, sample(e, n) - 0.42]);
      }
    }
    points.push([x, y, (sample ? sample(x, y) : z) - 0.42]);
  }
  if (points.length < 2 || points.every(p => p[0] === tile.size) || points.every(p => p[1] === tile.size)) return 0;
  const [a, b] = [points[0], points.at(-1)];
  const closed = a[0] === b[0] && a[1] === b[1];
  if (!closed && (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]))) points.reverse();
  const path = makePath(points);
  if (path.length < 0.1) return 0;
  const width = clamp(Number.isFinite(line.width) && line.width >= 1 ? line.width : 2, 1.25, 4.2);
  const rise = measuredHeight > 0 ? clamp(measuredHeight, 2.8, 35) : clamp(4 + width * 0.83, 4.8, 7.5);
  const gates = level === 0 ? findGates(path, roads, width, rise) : [];
  const origin = [tile.originX ?? 0, tile.originY ?? 0];
  const ground = sample && ((f, r = width / 2 + 0.42) => {
    let low = f.z;
    for (const side of [-r, r]) {
      low = Math.min(low, sample(f.x + side * f.nx, f.y + side * f.ny) - 0.42);
    }
    return low;
  });
  curtain(batch, path, gates, width, rise, palette.wall, config, false, ground);
  if (level === 0 && (!config.curtainOnly || config.keepMerlons)) merlons(batch, path, gates, width, rise + (config.curtainOnly ? 0 : 0.32),
    palette.wall, phaseAt(path, origin, MERLON_PITCH, seed), MERLON_PITCH, closed,
    config.masonry && !config.curtainOnly, origin);
  if (config.curtainOnly) return gates.length;
  addTowers(batch, path, gates, width, rise, palette.wall, phaseAt(path, origin, TOWER_PITCH, seed), seed,
    closed, config.simpleTowers ? 1 : level, ground);
  return gates.length;
}

export function fortification(batch, building, shape, palette, config, level, seed) {
  const surface = building.groundZ + building.height - clamp(building.roofHeight || 0, 0, building.height - 1) - 0.12;
  const points = shape.vertices.map(([x, y]) => [x, y, surface]);
  points.push(points[0]);
  const path = makePath(points);
  if (path.length < 0.1) return;
  const width = clamp(Math.sqrt(shape.area) / 14, 0.72, 1.6);
  const rise = level === 1 ? 0.38 : 0.49;
  curtain(batch, path, [], width, rise, palette.wall, config, true);
  if (level === 0) merlons(batch, path, [], width, rise, palette.wall, MERLON_PITCH * 0.5, MERLON_PITCH, true, config.masonry);
  addTowers(batch, path, [], width, rise, palette.wall, TOWER_PITCH * 0.5, seed, true, level);
}
