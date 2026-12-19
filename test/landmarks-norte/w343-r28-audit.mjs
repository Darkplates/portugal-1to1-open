import { parseArgs } from 'node:util';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const edges = [[0, 1], [1, 2], [2, 0]];
const delta = (a, b) => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
const norm = v => Math.hypot(...v);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const lerp = (a, b, t) => a + (b - a) * t;
const round = v => Math.round(v * 100) / 100;
const key = (i, j) => i + ',' + j;
const horizontal = (a, b) => Math.hypot(b[0] - a[0], b[2] - a[2]);

// Query the underside of all solid geometry, including the sides of
// vertical faces. Trim, roofs and merlons should not be mistaken for
// foundations when supported by a nearby continuous shell.
function foundationIndex(faces) {
  const size = 8, tolerance = .21;
  const buckets = new Map();
  for (const { triangle, normal } of faces) {
    const xs = triangle.map(p => p[0]), zs = triangle.map(p => p[2]);
    const x0 = Math.floor((Math.min(...xs) - tolerance) / size);
    const x1 = Math.floor((Math.max(...xs) + tolerance) / size);
    const z0 = Math.floor((Math.min(...zs) - tolerance) / size);
    const z1 = Math.floor((Math.max(...zs) + tolerance) / size);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const cell = key(x, z);
      if (!buckets.has(cell)) buckets.set(cell, []);
      buckets.get(cell).push({ triangle, normal });
    }
  }
  return (x, z) => {
    const candidates = buckets.get(key(Math.floor(x / size), Math.floor(z / size)));
    let low = Infinity;
    for (const { triangle, normal } of candidates ?? []) {
      const [a, b, c] = triangle;
      if (Math.abs(normal[1]) > 1e-8) {
        const u = ((x - a[0]) * (c[2] - a[2]) - (z - a[2]) * (c[0] - a[0])) / -normal[1];
        const v = ((b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0])) / -normal[1];
        if (u >= -1e-8 && v >= -1e-8 && u + v <= 1 + 1e-8) {
          low = Math.min(low, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v);
        }
      }
      for (const [i, j] of edges) {
        const p = triangle[i], q = triangle[j];
        const dx = q[0] - p[0], dz = q[2] - p[2], run2 = dx * dx + dz * dz;
        const t = run2 ? Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[2]) * dz) / run2)) : 0;
        if (Math.abs(x - lerp(p[0], q[0], t)) > tolerance ||
            Math.abs(z - lerp(p[2], q[2], t)) > tolerance ||
            Math.hypot(x - lerp(p[0], q[0], t), z - lerp(p[2], q[2], t)) > tolerance) continue;
        low = Math.min(low, run2 ? lerp(p[1], q[1], t) : Math.min(p[1], q[1]));
      }
    }
    return low;
  };
}

/**
 * Inspect world-height triangles in an east/up/south frame relative to the anchor.
 * Candidates describe measurements. Design exceptions are documented separately.
 */
export function auditGeometry(parts, terrain, declaredTop) {
  const faces = [], findings = {};
  const record = (code, value, point, part) => {
    const sample = { metres: round(value), at: point.map(round), material: part.material, part: part.name };
    const finding = findings[code] ??= { count: 0, worst: sample };
    finding.count++;
    if (value > finding.worst.metres) finding.worst = sample;
  };
  for (const part of parts) {
    for (const point of part.points) {
      if (!point.every(Number.isFinite)) throw new Error('Non-finite landmark vertex');
      if (point[1] > declaredTop + 10) record('height', point[1] - declaredTop, point, part);
    }
    for (const triangle of part.triangles ?? []) {
      const [a, b, c] = triangle;
      const normal = cross(delta(a, b), delta(a, c));
      const longest = Math.max(...edges.map(([i, j]) => norm(delta(triangle[i], triangle[j]))));
      const area2 = norm(normal);
      if (longest > 80 && area2 / longest < Math.max(.20, longest / 240)) record('sliver', longest, a, part);
      if (area2 > 1e-8) faces.push({ triangle, normal, area2, part });
    }
  }
  const foundation = foundationIndex(faces);
  const samples = new Map();
  for (const { triangle, normal, area2, part } of faces) {
    // Include battered/scarp walls. Discard horizontal decks, roofs and
    // narrow trim and require a wall-sized connected surface.
    if (Math.abs(normal[1]) > .64 * area2 || area2 < 1.4) continue;
    for (const [i, j] of edges) {
      const a = triangle[i], b = triangle[j];
      const run = horizontal(a, b);
      if (run < .7) continue;
      const intervals = Math.max(2, Math.ceil(run / 1.5));
      for (let k = 0; k <= intervals; k++) {
        const t = k / intervals;
        const x = lerp(a[0], b[0], t), z = lerp(a[2], b[2], t);
        const sample = key(Math.round(x * 5), Math.round(z * 5));
        if (samples.has(sample)) continue;
        samples.set(sample, { x, z, part });
      }
    }
  }
  for (const { x, z, part } of samples.values()) {
    const y = foundation(x, z), ground = terrain(x, z);
    const gap = y - ground;
    if (gap > 2) record('above', gap, [x, y, z], part);
    if (gap < -2) record('below', -gap, [x, y, z], part);
    if (gap > 4) record('span', gap, [x, y, z], part);
  }
  return findings;
}

// On L0 the height difference is affine between grid or diagonal
// crossings, so every extremum lies at one of these stations.
export function auditWallBase(a, b, terrain, e = 0, n = 0) {
  const [x, y, z] = a, [u, v, w] = b;
  const de = u - x, dn = z - w;
  const stations = new Set([0, 1]);
  for (const [start, change] of [[e+x,de],[n-z,dn],[e+n+x-z,de+dn]]) {
    if (Math.abs(change) < 1e-8) continue;
    const lo = Math.min(start, start + change), hi = Math.max(start, start + change);
    for (let grid = (Math.floor(lo / 4) + 1) * 4; grid < hi; grid += 4) {
      stations.add((grid - start) / change);
    }
  }
  let min = Infinity, max = -Infinity, at, belowAt;
  for (const t of stations) {
    const point = [lerp(x,u,t),lerp(y,v,t),lerp(z,w,t)];
    const difference = point[1] - terrain(point[0],point[2]);
    if (difference < min) { min = difference; belowAt = point; }
    if (difference > max) { max = difference; at = point; }
  }
  return { min, max, at, belowAt };
}

export function auditNorte(world, ids = new Set(), compare = false) {
  const models = {};
  for (const site of LANDMARKS) {
    if (ids.size && !ids.has(site.id)) continue;
    const [e, n] = project(0, site.lon, site.lat);
    const groundZ = site.heightRef === 'sea' ? 0 : world.ground(0, e, n).h;
    const terrain = (x, z) => world.ground(0, e + x, n - z).h;
    const angle = -(site.rotationDeg ?? 0) * Math.PI / 180;
    const co = Math.cos(angle), si = Math.sin(angle), bases = [], priorBases = [];
    const inspect = rows => (level, datum = groundZ, a, b) => {
      const placed = ([x,y,z]) => [x*co+z*si,y+datum,z*co-x*si];
      const hit = auditWallBase(placed(a),placed(b),terrain,e,n);
      const row = rows[level] ??= { count: 0, above: 0, below: 0, span: 0 };
      row.count++;
      if (hit.max > 2) row.above++;
      if (hit.max > 4) row.span++;
      if (hit.min < -2) row.below++;
      if (!row.worst || hit.max > row.worst.max) row.worst = hit;
      if (!row.deepest || hit.min < row.deepest.min) row.deepest = hit;
    };
    const model = createLandmark(site.id, {
      THREE: adapter, groundZ, inspectWallBase: inspect(bases), settings: { quality: 'high' },
    });
    try {
      if (compare && bases.length) {
        const old = createLandmark(site.id, {
          THREE: adapter, inspectWallBase: inspect(priorBases), settings: { quality: 'high' },
        });
        disposeLandmark(old);
      }
      model.position.y = groundZ;
      model.rotation.y = angle;
      model.updateMatrixWorld(true);
      const levels = model.levels?.map(({ object }) => object) ?? [model];
      models[site.id] = levels.map((level, tier) => {
        const datum = model.levels
          ? groundZ + level.position.y
          : groundZ + (level.children[0]?.position.y ?? 0);
        return {
          ...meshStats(level),
          ...(priorBases[tier] && { priorBases: priorBases[tier] }),
          ...(bases[tier] && { bases: bases[tier] }),
          findings: auditGeometry(partsFor(level, false), terrain, datum + site.heightM),
        };
      });
    } finally { disposeLandmark(model); }
  }
  return models;
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({ options: {
    tiles: { type: 'string', default: 'data/tiles-v11' }, compare: { type: 'boolean' },
  }, allowPositionals: true });
  const read = tileReader(values.tiles);
  const missing = new Set();
  const world = createWorld((zone,x,y) => {
    const tile = read(zone,x,y);
    if (!tile?.terrain?.heights?.length) missing.add([zone,x,y].join('/'));
    return tile;
  });
  console.log(JSON.stringify(auditNorte(world, new Set(positionals), values.compare), null, 2));
  if (missing.size) console.error('Absent L0 cells (sea fallback): ' + [...missing].sort().join(', '));
}
