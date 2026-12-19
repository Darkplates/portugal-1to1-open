import { ROOF } from '../../shared/enums.js';
import { EPS, isConvex, signedArea } from './polygon.js';

function bounds(points, vx, vy) {
  const ux = vy, uy = -vx;
  let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
  for (const [x, y] of points) {
    const u = x * ux + y * uy, v = x * vx + y * vy;
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  return { ux, uy, vx, vy, minU, minV, spanU: maxU - minU, spanV: maxV - minV };
}

function orientedBox(points, direction) {
  let best, area = Infinity;
  // For a convex footprint a minimum-area rectangle has a side on a footprint edge.
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    const fit = bounds(points, -dy / length, dx / length);
    const candidateArea = fit.spanU * fit.spanV;
    if (candidateArea + EPS < area) { best = fit; area = candidateArea; }
    if (points.length <= 4 && Math.abs(area - signedArea(points)) <= EPS) break;
  }
  if (Number.isFinite(direction) && direction >= 0) {
    const angle = direction * Math.PI / 180;
    return { fit: bounds(points, Math.sin(angle), Math.cos(angle)), area };
  }
  return { fit: best.spanU >= best.spanV ? best : bounds(points, best.ux, best.uy), area };
}

function value(plane, p) {
  return plane[0] * p[0] + plane[1] * p[1] + plane[2];
}

function clip(points, a, b, c) {
  let result;
  let previous = points.at(-1), previousValue = a * previous[0] + b * previous[1] + c;
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const currentValue = a * current[0] + b * current[1] + c;
    if ((currentValue < -EPS) !== (previousValue < -EPS)) {
      result ??= points.slice(0, i);
      const t = previousValue / (previousValue - currentValue);
      if (t > EPS && t < 1 - EPS) {
        result.push([previous[0] + (current[0] - previous[0]) * t, previous[1] + (current[1] - previous[1]) * t]);
      }
    }
    if (currentValue >= -EPS) result?.push(current);
    else result ??= points.slice(0, i);
    previous = current;
    previousValue = currentValue;
  }
  return result ?? points;
}

function plane(a, factor, offset = 0) {
  return [a[0] * factor, a[1] * factor, a[2] * factor + offset];
}

function edgePlanes(points, halfWidth) {
  return points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const scale = 1 / (Math.hypot(dx, dy) * halfWidth);
    return [-dy * scale, dx * scale, (dy * a[0] - dx * a[1]) * scale];
  });
}

function envelope(points, planes) {
  const patches = [];
  for (let i = 0; i < planes.length; i++) {
    const [a, b, c] = planes[i];
    let polygon = points;
    for (let j = 0; j < planes.length && polygon.length >= 3; j++) {
      if (i === j) continue;
      const [d, e, f] = planes[j];
      if (Math.abs(d - a) + Math.abs(e - b) + Math.abs(f - c) <= EPS) {
        if (j < i) polygon = [];
        continue;
      }
      polygon = clip(polygon, d - a, e - b, f - c);
    }
    if (polygon.length >= 3 && signedArea(polygon) > EPS) patches.push(polygon);
  }
  return { patches, at: p => {
    let height = Infinity;
    for (const candidate of planes) height = Math.min(height, value(candidate, p));
    return height;
  } };
}

function bands(points, across, profile) {
  const [a, b, c] = across;
  const patches = [];
  for (let i = 1; i < profile.length; i++) {
    let patch = clip(points, a, b, c - profile[i - 1][0]);
    if (patch.length < 3) continue;
    patch = clip(patch, -a, -b, profile[i][0] - c);
    if (patch.length >= 3 && signedArea(patch) > EPS) patches.push(patch);
  }
  return { patches, at(p) {
    const t = Math.max(0, Math.min(1, value(across, p)));
    let i = 1;
    while (i < profile.length - 1 && t > profile[i][0]) i++;
    const [start, z0] = profile[i - 1], [end, z1] = profile[i];
    return z0 + (z1 - z0) * (t - start) / (end - start);
  } };
}

function lathe(points, shape, eave, rise) {
  let x = 0, y = 0;
  for (const p of points) { x += p[0]; y += p[1]; }
  x /= points.length; y /= points.length;
  // Follow the measured perimeter at the eave and reduce it around the centroid.
  const profile = shape === ROOF.CONE ? [[0, 1]] : shape === ROOF.DOME ?
    [[.92, .38], [.71, .71], [.38, .92], [0, 1]] :
    [[.90, .15], [.94, .37], [.73, .63], [.38, .83], [.13, .93], [0, 1]];
  let ring = points.map(p => [p[0], p[1], eave]);
  const faces = [];
  for (const [radius, height] of profile) {
    const next = points.map(p => [x + (p[0] - x) * radius, y + (p[1] - y) * radius, eave + rise * height]);
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      faces.push(radius ? [ring[i], ring[j], next[j], next[i]] : [ring[i], ring[j], next[i]]);
    }
    ring = next;
  }
  return { faces, walls: null };
}

function wallProfile(points, patches, heightAt) {
  const walls = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length2 = dx * dx + dy * dy;
    const cuts = [];
    for (const patch of patches) {
      for (const p of patch) {
        const px = p[0] - a[0], py = p[1] - a[1];
        if (Math.abs(dx * py - dy * px) > EPS) continue;
        const at = (dx * px + dy * py) / length2;
        if (at > EPS && at < 1 - EPS) cuts.push(at);
      }
    }
    cuts.sort((p, q) => p - q);
    const length = Math.sqrt(length2);
    walls.push([a[0], a[1], heightAt(a), 0, length]);
    let previous = 0;
    for (const t of cuts) {
      if (t - previous <= EPS) continue;
      const p = [a[0] + dx * t, a[1] + dy * t];
      walls.push([p[0], p[1], heightAt(p), t * length, length]);
      previous = t;
    }
  }
  return walls;
}

export function pitchedRoof(points, shape, direction, eave, rise, hasHoles) {
  if (hasHoles || rise <= EPS || !isConvex(points)) return null;
  if (shape === ROOF.CONE || shape === ROOF.DOME || shape === ROOF.ONION) return lathe(points, shape, eave, rise);
  const { fit, area } = orientedBox(points, direction);
  if (signedArea(points) / area < .80 || fit.spanV <= EPS || fit.spanU <= EPS) return null;
  const { ux, uy, vx, vy, minU, minV, spanU, spanV } = fit;
  const u = [ux / spanU, uy / spanU, -minU / spanU];
  const v = [vx / spanV, vy / spanV, -minV / spanV];
  const ru = plane(u, -1, 1), rv = plane(v, -1, 1);
  let solution;
  switch (shape) {
    case ROOF.GABLED: solution = envelope(points, [v, rv]); break;
    case ROOF.HIPPED:
      solution = envelope(points, edgePlanes(points, Math.min(spanU, spanV) * .5));
      break;
    case ROOF.MANSARD:
      solution = envelope(points, edgePlanes(points, Math.min(spanU, spanV) * .5)
        .flatMap(p => [plane(p, 2.7), plane(p, .68, .47)]));
      break;
    case ROOF.PYRAMIDAL: solution = envelope(points, [u, ru, v, rv]); break;
    case ROOF.HALF_HIPPED: solution = envelope(points, [v, rv, plane(u, 1.8, .23), plane(ru, 1.8, .23)]); break;
    case ROOF.SKILLION: solution = { patches: [points], at: p => value(rv, p) }; break;
    case ROOF.GAMBREL:
      solution = bands(points, v, [[0,0],[.22,.72],[.5,1],[.78,.72],[1,0]]);
      break;
    case ROOF.ROUND:
      solution = bands(points, v, [[0,0],[.08,.54],[.22,.83],[.36,.96],[.5,1],[.64,.96],[.78,.83],[.92,.54],[1,0]]);
      break;
    case ROOF.SAWTOOTH:
      solution = bands(points, v, [[0,0],[.25,1],[.3333,0],[.5833,1],[.6667,0],[.9167,1],[1,0]]);
      break;
    default: return null;
  }
  let maximum = 0;
  for (const patch of solution.patches) {
    for (const p of patch) {
      const h = solution.at(p);
      if (h > maximum) maximum = h;
    }
  }
  if (maximum <= EPS) return null;
  const heightAt = p => eave + rise * Math.max(0, solution.at(p)) / maximum;
  return {
    faces: solution.patches.map(patch => patch.map(p => [p[0], p[1], heightAt(p)])),
    walls: wallProfile(points, solution.patches, heightAt),
    heightAt,
  };
}

// Each clipped room has its own hip and shares its eave with the next room.
// The measured perimeter, bearing and maximum elevation remain the same.
export function tesouraRoof(points, direction, eave, rise, hasHoles, minimumSpan = 8.6) {
  if (hasHoles || rise <= EPS || points.length < 4 || points.length > 8 || !isConvex(points)) return null;
  const { fit: { ux, uy, minU, spanU, spanV } } = orientedBox(points, direction);
  if (spanU < minimumSpan || spanV < 3.2 || signedArea(points) < spanU * spanV * .88) return null;
  const count = Math.min(3, Math.max(2, Math.round(spanU / 5.3)));
  const rooms = [];
  for (let i = 0; i < count; i++) {
    const start = minU + spanU * i / count, end = minU + spanU * (i + 1) / count;
    const polygon = clip(clip(points, ux, uy, -start), -ux, -uy, end);
    if (polygon.length < 4) return null;
    const room = pitchedRoof(polygon, ROOF.HIPPED, -1, eave, rise, false);
    if (!room) return null;
    rooms.push(room);
  }
  const heightAt = p => rooms[Math.max(0, Math.min(count - 1,
    Math.floor((ux * p[0] + uy * p[1] - minU) / spanU * count)))].heightAt(p);
  return { faces: rooms.flatMap(room => room.faces), walls: null, heightAt, rooms: count };
}

// Split the footprint's convex triangles against the same roof planes. Clipping
// the whole outline at once would join disjoint pieces across a notch or court.
export function portoPitchedRoof(outer, holes, triangulation, shape, direction, eave, rise) {
  if (![ROOF.GABLED, ROOF.HIPPED, ROOF.HALF_HIPPED, ROOF.PYRAMIDAL, ROOF.MANSARD, ROOF.SKILLION].includes(shape)) return null;
  const { fit: { ux, uy, vx, vy, minU, minV, spanU, spanV } } = orientedBox(outer, direction);
  if (spanU <= EPS || spanV <= EPS) return null;
  const v = [vx / spanV, vy / spanV, -minV / spanV];
  let planes = [v, plane(v, -1, 1)];
  if (shape === ROOF.SKILLION) planes = [planes[1]];
  else if (shape !== ROOF.GABLED) {
    const hipRun = shape === ROOF.PYRAMIDAL ? spanU : Math.min(spanV, spanU);
    const setback = shape === ROOF.HALF_HIPPED ? .16 : 0;
    planes.push([ux / hipRun, uy / hipRun, -minU / hipRun + setback],
      [-ux / hipRun, -uy / hipRun, (minU + spanU) / hipRun + setback]);
    if (shape === ROOF.MANSARD) planes = planes.flatMap(p => [plane(p, 2.7), plane(p, .68, .47)]);
  }
  const patches = [];
  const { points, indices } = triangulation;
  let maximum = 0;
  let height;
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]];
    const solution = envelope(triangle, planes);
    height = solution.at;
    for (const patch of solution.patches) {
      patches.push(patch);
      for (const p of patch) maximum = Math.max(maximum, height(p));
    }
  }
  if (maximum <= EPS) return null;
  const heightAt = p => eave + rise * Math.max(0, height(p)) / maximum;
  return {
    faces: patches.map(patch => patch.map(p => [...p, heightAt(p)])),
    walls: wallProfile(outer, patches, heightAt),
    holeWalls: holes.map(ring => wallProfile(ring, patches, heightAt)),
    heightAt,
  };
}

export function offsetContour(points, distance) {
  const inset = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length];
    const b = points[i], c = points[(i + 1) % points.length];
    const ax = b[0] - a[0], ay = b[1] - a[1], bx = c[0] - b[0], by = c[1] - b[1];
    const al = Math.hypot(ax, ay), bl = Math.hypot(bx, by);
    const nx = -ay / al, ny = ax / al, mx = -by / bl, my = bx / bl;
    const scale = distance / (1 + nx * mx + ny * my);
    if (!Number.isFinite(scale) || Math.abs(scale) > Math.abs(distance) * 10) return null;
    inset.push([b[0] + (nx + mx) * scale, b[1] + (ny + my) * scale]);
  }
  const orientation = Math.sign(signedArea(points));
  if (orientation * signedArea(inset) <= EPS) return null;
  // At least one edge can reverse in a long, narrow corridor after offsetting.
  const valid = inset.every((p, i) => {
    const a = points[i], b = points[(i + 1) % points.length];
    const q = inset[(i + 1) % inset.length];
    return (q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]) > EPS;
  });
  return valid ? inset : null;
}

// Profiles of a wall's roof plane against the distance from that wall, both scaled to 0..1.
// Each is concave, so the wall that is nearest also gives the lowest roof.
const PERIMETER_PROFILES = new Map([
  [ROOF.HIPPED, [[0, 0], [1, 1]]],
  [ROOF.GABLED, [[0, 0], [1, 1]]],
  [ROOF.HALF_HIPPED, [[0, 0], [1, 1]]],
  // A steep lower slope under a shallow upper one, as pitchedRoof builds its mansard.
  [ROOF.MANSARD, [[0, 0], [.47 / 2.02, 2.7 * .47 / 2.02 / 1.15], [1, 1]]],
]);
export const PERIMETER_ROOF_LIMIT = Object.freeze({ walls: 360, faces: 6000 });

// High and Ultra only: Low and Medium keep the roofs their tests pin.
// Switch: `opts.perimeterRoofs === false` or `globalThis.PORTUGAL_PERIMETER_ROOFS = 0`.
export function perimeterRoofEnabled(opts = {}) {
  if (opts.perimeterRoofs === false) return false;
  const flag = globalThis.PORTUGAL_PERIMETER_ROOFS;
  if (flag === 0 || flag === false || flag === '0') return false;
  return opts.quality === 'high' || opts.quality === 'ultra';
}

function halfPlane(nx, ny, px, py) {
  return [nx, ny, -(nx * px + ny * py)];
}

function box(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  return [minX, minY, maxX, maxY];
}

function apart(a, b) {
  return a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3];
}

// The part of a convex polygon on the positive side of a line. Unlike clip() this has no dead band, so a
// polygon and the two parts a line cuts it into always have the same area: the walls of one straight front
// give nearly parallel lines, and a vertex a hair off one of them must not take a corner of the roof with it.
function side(points, a, b, c) {
  const result = [];
  let previous = points.at(-1), previousValue = a * previous[0] + b * previous[1] + c;
  for (const current of points) {
    const currentValue = a * current[0] + b * current[1] + c;
    if ((currentValue >= 0) !== (previousValue >= 0)) {
      const t = previousValue / (previousValue - currentValue);
      result.push([previous[0] + (current[0] - previous[0]) * t, previous[1] + (current[1] - previous[1]) * t]);
    }
    if (currentValue >= 0) result.push(current);
    previous = current;
    previousValue = currentValue;
  }
  return result.filter((p, i) => {
    const q = result[(i + result.length - 1) % result.length];
    return Math.abs(p[0] - q[0]) > 1e-7 || Math.abs(p[1] - q[1]) > 1e-7;
  });
}

function inside(points, planes) {
  let result = points;
  for (const [a, b, c] of planes) {
    result = side(result, a, b, c);
    if (result.length < 3) return null;
  }
  return signedArea(result) > 1e-7 ? result : null;
}

// The convex pieces of `points` outside the convex region bounded by `planes`.
function outside(points, planes) {
  if (!inside(points, planes)) return [points];
  const pieces = [];
  let rest = points;
  for (const [a, b, c] of planes) {
    const piece = side(rest, -a, -b, -c);
    if (piece.length >= 3 && signedArea(piece) > 1e-7) pieces.push(piece);
    rest = side(rest, a, b, c);
    if (rest.length < 3 || signedArea(rest) <= 1e-7) break;
  }
  return pieces;
}

// A roof that falls to every eave of the footprint, street fronts and courtyard walls alike. Each wing of a
// block carries its own ridge, and re-entrant corners meet in valleys, as on the perimeter blocks of the old
// quarters. The surface is the lower envelope of one plane per wall. A wall's plane holds over the strip in
// front of that wall; at a re-entrant corner the strip widens to the bisector, where the two walls meet.
// Unlike pitchedRoof this accepts notched footprints and courtyards, at several times the triangles.
export function perimeterRoof(outer, holes, triangulation, shape, eave, rise) {
  const profile = PERIMETER_PROFILES.get(shape);
  if (!profile || !(rise > EPS) || !triangulation?.indices?.length) return null;
  const walls = [];
  const rings = [outer, ...holes];
  for (let r = 0; r < rings.length; r++) {
    // Walk every ring with the building on the left.
    const source = rings[r].filter((p, i, ring) => {
      const q = ring[(i + ring.length - 1) % ring.length];
      return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
    });
    if (source.length < 3) { if (r === 0) return null; continue; }
    const ring = (signedArea(source) > 0) === (r === 0) ? source : source.slice().reverse();
    const first = walls.length;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      walls.push({ a, b, tx: (b[0] - a[0]) / length, ty: (b[1] - a[1]) / length, first, count: ring.length, index: walls.length });
    }
  }
  if (walls.length > PERIMETER_ROOF_LIMIT.walls) return null;
  const [minX, minY, maxX, maxY] = box(outer);
  // No point of the footprint is further from its walls than this.
  const reach = Math.min(maxX - minX, maxY - minY) * .5 + 1e-3;
  for (const [i, wall] of walls.entries()) {
    const { a, b, tx, ty, first, count } = wall;
    const nx = -ty, ny = tx;
    const before = walls[first + (i - first + count - 1) % count], after = walls[first + (i - first + 1) % count];
    wall.nx = nx; wall.ny = ny; wall.offset = -(nx * a[0] + ny * a[1]);
    const cut = (other, p, along) => {
      const reentrant = other === before ? before.tx * ty - before.ty * tx < -1e-9 : tx * other.ty - ty * other.tx < -1e-9;
      // Re-entrant: up to the valley, where this wall and its neighbour are equally far.
      return reentrant ? halfPlane(nx + other.ty, ny - other.tx, p[0], p[1]) : halfPlane(along * tx, along * ty, p[0], p[1]);
    };
    wall.strip = [halfPlane(nx, ny, a[0], a[1]), cut(before, a, 1), cut(after, b, -1)];
    const corners = inside([[minX - 1, minY - 1], [maxX + 1, minY - 1], [maxX + 1, maxY + 1], [minX - 1, maxY + 1]],
      [...wall.strip, [-nx, -ny, reach - wall.offset]]);
    wall.box = corners ? box(corners) : null;
  }
  const distance = (wall, p) => wall.nx * p[0] + wall.ny * p[1] + wall.offset;
  const { points, indices } = triangulation;
  const pieces = [];
  let furthest = 0;
  for (let t = 0; t < indices.length; t += 3) {
    let triangle = [points[indices[t]], points[indices[t + 1]], points[indices[t + 2]]];
    const area = signedArea(triangle);
    if (Math.abs(area) <= 1e-7) continue;
    if (area < 0) triangle = [triangle[0], triangle[2], triangle[1]];
    const bounds = box(triangle);
    const near = [];
    for (const wall of walls) if (wall.box && !apart(wall.box, bounds)) near.push(wall);
    for (const wall of near) {
      const owned = inside(triangle, wall.strip);
      if (!owned) continue;
      let parts = [owned];
      for (const other of near) {
        if (other === wall || !parts.length) continue;
        // Where the other wall is nearer, the roof is its plane. Equal planes go to the earlier wall.
        const tie = other.index < wall.index ? 0 : -1e-6;
        const nearer = [...other.strip, [wall.nx - other.nx, wall.ny - other.ny, wall.offset - other.offset + tie]];
        const next = [];
        for (const part of parts) if (apart(box(part), other.box)) next.push(part); else next.push(...outside(part, nearer));
        parts = next;
      }
      for (const part of parts) {
        pieces.push({ wall, part });
        for (const p of part) furthest = Math.max(furthest, distance(wall, p));
      }
      if (pieces.length > PERIMETER_ROOF_LIMIT.faces) return null;
    }
  }
  if (!(furthest > .05) || !pieces.length) return null;
  const lift = u => {
    u = Math.max(0, Math.min(1, u));
    let i = 1;
    while (i < profile.length - 1 && u > profile[i][0]) i++;
    const [u0, h0] = profile[i - 1], [u1, h1] = profile[i];
    return h0 + (h1 - h0) * (u - u0) / (u1 - u0);
  };
  const faces = [];
  for (const { wall, part } of pieces) {
    // A broken profile folds the plane: cut the piece along each fold.
    for (let i = 1; i < profile.length; i++) {
      const low = profile[i - 1][0] * furthest, high = profile[i][0] * furthest;
      let band = profile.length === 2 ? part : side(part, wall.nx, wall.ny, wall.offset - low);
      if (profile.length > 2 && band.length >= 3) band = side(band, -wall.nx, -wall.ny, high - wall.offset);
      if (band.length < 3 || signedArea(band) <= 1e-7) continue;
      faces.push(band.map(p => [p[0], p[1], eave + rise * lift(distance(wall, p) / furthest)]));
    }
  }
  const heightAt = p => {
    let nearest = Infinity;
    for (const wall of walls) {
      const d = distance(wall, p);
      if (d >= nearest || d < -1e-6) continue;
      if (wall.strip.every(([a, b, c]) => a * p[0] + b * p[1] + c >= -1e-6)) nearest = d;
    }
    return eave + rise * (Number.isFinite(nearest) ? lift(nearest / furthest) : 0);
  };
  return { faces, walls: null, heightAt, perimeter: true };
}
