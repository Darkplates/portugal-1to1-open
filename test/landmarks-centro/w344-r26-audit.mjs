import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import * as centro from '../../client/landmarks/centro/index.js';
import { W288_SURVEY } from '../../client/landmarks/centro/w288-data.js';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { tileOf, unproject } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as elevation, partsFor } from '../landmarks/elevations.mjs';

const SIZE = TILE_SIZE[0];
const STEP = 1;
const TERRAIN_STEP = 4;
const BIN = 8;
const EPS = 1e-6;
const MIN_WALL_SECTION = 0.45;
const THREE = { ...elevation };
for (const name of ['BoxGeometry', 'CylinderGeometry', 'SphereGeometry', 'LatheGeometry', 'ExtrudeGeometry']) {
  THREE[name] = class extends elevation[name] {
    clone() {
      const copy = super.clone();
      copy.elevationTriangles = this.elevationTriangles;
      return copy;
    }
  };
}

const linearWall = /wall|bastion|curtain|keep|gate|arch|barbaca|masonry|parapet|aqueduct/;
const openGate = /(?:^|-)gate$|barbaca|almedina$|(?:^|-)arch$/;
const omitRing = /reference|outline|rock|gallery|garden|athletics|shelter/;
const narrowWalls = ['wall', 'medieval-wall', 'roman-wall', 'novo-curtain', 'pombal-wall', 'linhares-wall'];
const coarse = x => Math.round(x * 100) / 100;
const coordinate = x => Math.round(x * 1e7) / 1e7;
const lerp = (a, b, t) => a + (b - a) * t;

export function landmarkFrame(site, height) {
  const angle = -(site.rotationDeg ?? 0) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return ([x, y, z]) => [site.e + x * cos + z * sin, site.n + x * sin - z * cos, height + y];
}

function terrainAt(read) {
  const tiles = new Map();
  const tile = (zone, x, y) => {
    const key = `${zone}/${x}/${y}`;
    if (!tiles.has(key)) {
      if (tiles.size >= 96) tiles.delete(tiles.keys().next().value);
      tiles.set(key, read(zone, x, y));
    }
    return tiles.get(key);
  };
  function sample(zone, e, n, mount) {
    const [x, y] = mount ?? tileOf(0, e, n);
    const source = tile(zone, x, y);
    return source?.terrain ? sampleTerrain(source.terrain, source.size, e - source.originX, n - source.originY) : null;
  }
  return sample;
}

function sampleLocation(site, frame, terrain, point) {
  const [e, n, height] = frame(point);
  const surface = terrain(site.zone, e, n);
  return { point, e, n, height, surface, delta: surface === null ? null : height - surface };
}

function location(site, sample) {
  const [lon, lat] = unproject(site.zone, sample.e, sample.n);
  return { local: sample.point.map(coarse), e: coarse(sample.e), n: coarse(sample.n),
    lon: coordinate(lon), lat: coordinate(lat), height: coarse(sample.height),
    ...(sample.surface !== null && { terrain: coarse(sample.surface), delta: coarse(sample.delta) }) };
}

function geometryIndex(parts) {
  const bins = new Map();
  for (const part of parts) {
    if (!part.triangles) throw new Error(`Missing CPU triangle topology for ${part.material}`);
    if (/\.(dark|glass|tile|earth|mourosGranite|hedge|water|asphalt|canopy|slate|iron|red|trackRed|greenGlass|glazedGreen)$/.test(part.material)) continue;
    for (const points of part.triangles) {
      const [a, b, c] = points;
      const u = b.map((value, i) => value - a[i]), v = c.map((value, i) => value - a[i]);
      const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2];
      const nz = u[0] * v[1] - u[1] * v[0], side = Math.hypot(nx, nz);
      if (side < EPS || Math.abs(ny) > side * 0.9) continue;
      const entry = { points, nx: nx / side, nz: nz / side, material: part.material };
      visitBins(bins, points, 0, (key, bucket) => {
        if (bucket) bucket.push(entry);
        else bins.set(key, [entry]);
      });
    }
  }
  return (a, b, radius) => {
    const triangles = new Set();
    visitBins(bins, [a, b], radius, (_key, bucket) => bucket?.forEach(item => triangles.add(item)));
    return triangles;
  };
}

function visitBins(bins, points, margin, visit) {
  const x = points.map(p => p[0]), z = points.map(p => p[2]);
  const minX = Math.floor((Math.min(...x) - margin) / BIN), maxX = Math.floor((Math.max(...x) + margin) / BIN);
  const minZ = Math.floor((Math.min(...z) - margin) / BIN), maxZ = Math.floor((Math.max(...z) + margin) / BIN);
  for (let a = minX; a <= maxX; a++) for (let b = minZ; b <= maxZ; b++) {
    const key = `${a}/${b}`;
    visit(key, bins.get(key));
  }
}

function mergeSection(patches) {
  const sections = [];
  for (const patch of patches.sort((a, b) => a.low[0] - b.low[0])) {
    let joined = patch;
    for (let i = sections.length - 1; i >= 0; i--) {
      const current = sections[i];
      // The triangle slices must meet in height and across the width of
      // the wall. A detached coping edge is not a wall-base measurement.
      if (current.high + 0.025 < joined.low[0] || current.maxSide + 0.025 < joined.minSide ||
          joined.maxSide + 0.025 < current.minSide) continue;
      sections.splice(i, 1);
      joined = {
        low: current.low[0] <= joined.low[0] ? current.low : joined.low,
        material: current.low[0] <= joined.low[0] ? current.material : joined.material,
        high: Math.max(current.high, joined.high),
        minSide: Math.min(current.minSide, joined.minSide),
        maxSide: Math.max(current.maxSide, joined.maxSide),
      };
    }
    sections.push(joined);
  }
  return sections.reduce((best, section) => section.high - section.low[0] < MIN_WALL_SECTION ||
    (best && best.low[0] <= section.low[0]) ? best : section, null);
}

// Cuts follow the surveyed alignment, while the actual bottom comes from
// the triangles. A strip can be off centre, tapered or buried.
export function wallSection(a, b, candidates, radius) {
  const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
  const ux = dx / length, uz = dz / length;
  const faces = [], breaks = [];
  for (const { points, nx, nz, material } of candidates(a, b, radius)) {
    if (Math.abs(nx * uz - nz * ux) < 0.48) continue;
    const local = points.map(([x, y, z]) =>
      [(x - a[0]) * ux + (z - a[2]) * uz, y, -(x - a[0]) * uz + (z - a[2]) * ux]);
    if (Math.min(...local.map(p => p[0])) > length + EPS || Math.max(...local.map(p => p[0])) < -EPS) continue;
    if (Math.min(...local.map(p => p[2])) > radius || Math.max(...local.map(p => p[2])) < -radius) continue;
    faces.push({ local, material });
    for (const [station, , distance] of local) {
      if (station > EPS && station < length - EPS && Math.abs(distance) < radius) breaks.push(station);
    }
  }
  function bottoms(station, twoFaces) {
    const ranges = twoFaces ? [[-radius, -0.015], [0.015, radius]] : [[-radius, radius]];
    const patches = ranges.map(() => []);
    for (const { local, material } of faces) {
      const crossings = [];
      for (let i = 0; i < 3; i++) {
        const [u, y, q] = local[i], [v, h, r] = local[(i + 1) % 3];
        if (Math.abs(u - station) < EPS) crossings.push([y, q]);
        if ((u < station - EPS && v > station + EPS) || (v < station - EPS && u > station + EPS)) {
          const t = (station - u) / (v - u);
          crossings.push([lerp(y, h, t), lerp(q, r, t)]);
        }
      }
      if (crossings.length < 2) continue;
      for (const [i, [lo, hi]] of ranges.entries()) {
        const samples = [];
        for (const [j, [y, q]] of crossings.entries()) {
          const next = crossings[(j + 1) % crossings.length];
          if (q >= lo && q <= hi) samples.push([y, q]);
          for (const edge of [lo, hi]) {
            if ((q < edge && next[1] > edge) || (q > edge && next[1] < edge)) {
              samples.push([lerp(y, next[0], (edge - q) / (next[1] - q)), edge]);
            }
          }
        }
        if (samples.length < 2) continue;
        const low = samples.reduce((p, q) => p[0] <= q[0] ? p : q);
        const high = Math.max(...samples.map(p => p[0]));
        if (high - low[0] < EPS) continue;
        patches[i].push({ low, high, material,
          minSide: Math.min(...samples.map(p => p[1])), maxSide: Math.max(...samples.map(p => p[1])) });
      }
    }
    return patches.map(lane => {
      const section = mergeSection(lane);
      if (!section) return null;
      const [y, side] = section.low;
      return { point: [a[0] + ux * station - uz * side, y, a[2] + uz * station + ux * side],
        material: section.material, sectionHeight: section.high - y };
    });
  }
  return { length, bottoms, breaks };
}

// sampleTerrain() uses the south-east to north-west diagonal, so the
// third family of cuts is e + n. All three are on the v10 4 m lattice.
export function terrainCrossings(a, b, step = TERRAIN_STEP) {
  const cuts = [];
  for (const [start, end] of [[a.e, b.e], [a.n, b.n], [a.e + a.n, b.e + b.n]]) {
    const delta = end - start;
    if (Math.abs(delta) < EPS) continue;
    const lo = Math.min(start, end), hi = Math.max(start, end);
    for (let edge = (Math.floor(lo / step) + 1) * step; edge < hi - EPS; edge += step) {
      const t = (edge - start) / delta;
      if (t > EPS && t < 1 - EPS) cuts.push(t);
    }
  }
  return cuts;
}

function unique(values) {
  const sorted = values.sort((a, b) => a - b);
  return sorted.filter((value, i) => !i || value - sorted[i - 1] > EPS);
}

function traces(parts) {
  const paths = [], gates = [];
  for (const [index, part] of parts.entries()) {
    const role = part.role ?? 'surveyed masonry', ref = part.id ?? part.ref ?? index;
    const rings = part.rings ?? part.points;
    if (openGate.test(role) && Number.isFinite(part.x) && Number.isFinite(part.z)) {
      gates.push({ role, ref, x: part.x, z: part.z, radius: Math.min(5, (part.w ?? 5) / 2) });
    }
    if (part.path && linearWall.test(role)) {
      const radius = role === 'almeida-bastion' ? 4.1 : narrowWalls.includes(role) ? 2.4 : 3.2;
      paths.push({ role, ref, points: part.path, radius, twoFaces: true });
    } else if (Array.isArray(rings?.[0]?.[0]) && !omitRing.test(role) && !part.ref?.startsWith?.('a/')) {
      for (const [i, ring] of rings.entries()) {
        if (ring.length < 3) continue;
        const points = ring.map(([x, z]) => [x, 0, z]);
        paths.push({ role, ref, ring: i, points: [...points, points[0]], radius: 0.82, twoFaces: false });
      }
    } else if (role === 'roman-gate') {
      // The registry has a point for the north gate. This is the surveyed
      // alignment through its two drums. The cut still uses model triangles.
      paths.push({ role, ref, points: [[part.x - 7, 0, part.z], [part.x + 7, 0, part.z]],
        radius: 3.6, twoFaces: true });
    }
  }
  return { paths, gates };
}

function overThreshold(samples, limit, direction = 1) {
  const runs = [];
  let first = -1;
  for (let i = 0; i <= samples.length; i++) {
    const pass = Number.isFinite(samples[i]?.delta) && samples[i].delta * direction > limit;
    if (pass && first < 0) first = i;
    if (pass || first < 0) continue;
    const run = samples.slice(first, i);
    const strength = sample => sample.delta * direction;
    const extreme = run.reduce((a, b) => strength(a) >= strength(b) ? a : b);
    const crossing = (inner, outer) => {
      if (!Number.isFinite(outer?.delta)) return inner.station;
      const d = strength(inner), q = strength(outer);
      return d > limit && q < limit ? lerp(inner.station, outer.station, (d - limit) / (d - q)) : inner.station;
    };
    const span = crossing(run.at(-1), samples[i]) - crossing(run[0], samples[first - 1]);
    runs.push({ start: run[0], end: run.at(-1), extreme, span,
      samples: run.length });
    first = -1;
  }
  return runs;
}

function supportedGate(run, before, after, gates) {
  if (!Number.isFinite(before?.delta) || !Number.isFinite(after?.delta) ||
      Math.abs(before.delta) > 2 || Math.abs(after.delta) > 2) return null;
  return gates.find(({ x, z, radius }) => [run.start, run.end].every(({ point }) =>
    Math.hypot(point[0] - x, point[2] - z) <= radius)) ?? null;
}

export function auditWalls(site, mesh, source, frame, terrain) {
  const candidates = geometryIndex(mesh);
  const { paths, gates } = traces(source);
  const findings = [], taggedPassages = [];
  const coverage = { traces: paths.length, segments: 0, stations: 0, faces: 0,
    noFace: 0, missingTerrain: 0 };
  for (const { role, ref, ring, points, radius, twoFaces } of paths) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.09) continue;
      const { bottoms, length, breaks } = wallSection(a, b, candidates, radius);
      coverage.segments++;
      const steps = Math.max(1, Math.ceil(length / STEP));
      const centres = unique([...breaks, ...Array.from({ length: steps + 1 }, (_, j) => length * j / steps)]);
      const cuts = new Map(centres.map(station => [station, bottoms(station, twoFaces)]));
      const detail = [];
      for (const [j, station] of centres.entries()) {
        const next = centres[j + 1];
        if (next === undefined) break;
        const start = cuts.get(station), finish = cuts.get(next);
        for (const [side, foot] of start.entries()) {
          if (!foot || !finish[side]) continue;
          const [e0, n0] = frame(foot.point), [e1, n1] = frame(finish[side].point);
          for (const t of terrainCrossings({ e: e0, n: n0 }, { e: e1, n: n1 })) detail.push(lerp(station, next, t));
        }
      }
      const lanes = Array.from({ length: twoFaces ? 2 : 1 }, () => []);
      for (const station of unique([...centres, ...detail])) {
        coverage.stations++;
        const feet = cuts.get(station) ?? bottoms(station, twoFaces);
        for (const [lane, foot] of feet.entries()) {
          if (!foot) {
            lanes[lane].push({ station, delta: null });
            coverage.noFace++;
          } else {
            coverage.faces++;
            const measured = sampleLocation(site, frame, terrain, foot.point);
            if (measured.delta === null) coverage.missingTerrain++;
            lanes[lane].push({ ...foot, ...measured, station });
          }
        }
      }
      for (const [lane, samples] of lanes.entries()) {
        const info = { ref, role, ...(ring !== undefined && { ring }), segment: i - 1,
          face: twoFaces ? ['right', 'left'][lane] : 'perimeter' };
        const record = (kind, run) => ({ kind, ...info, span: coarse(run.span), samples: run.samples,
          station: coarse(run.extreme.station), start: location(site, run.start), end: location(site, run.end),
          at: location(site, run.extreme), material: run.extreme.material,
          sectionHeight: coarse(run.extreme.sectionHeight) });
        for (const run of overThreshold(samples, 2)) findings.push(record('above-grade', run));
        for (const run of overThreshold(samples, 2, -1)) {
          findings.push(record('below-grade', run));
        }
        for (const run of overThreshold(samples, 4)) {
          const start = samples.indexOf(run.start), end = samples.indexOf(run.end);
          const gate = supportedGate(run, samples[start - 1], samples[end + 1], gates);
          const entry = record('unsupported-span', run);
          if (gate) taggedPassages.push({ ...entry, gate: { role: gate.role, ref: gate.ref } });
          else findings.push(entry);
        }
      }
    }
  }
  return { coverage, findings, taggedPassages };
}

export async function savedCentro(path) {
  const root = pathToFileURL(resolve('client/landmarks/centro') + '/').href;
  const query = '?w344-r26-baseline';
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (context.parentURL?.endsWith(query) && result.url.startsWith(root) && !result.url.endsWith(query)) {
        return { ...result, url: result.url + query };
      }
      return result;
    },
    load(url, context, next) {
      if (!url.startsWith(root) || !url.endsWith(query)) return next(url, context);
      const name = basename(new URL(url).pathname);
      return { format: 'module', source: readFileSync(join(path, name), 'utf8'), shortCircuit: true };
    },
  });
  try { return await import(root + 'index.js' + query); }
  finally { hook.deregister(); }
}

function wallSource(source, id) {
  const parts = source.getLandmarkParts(id);
  const survey = W288_SURVEY[id];
  if (!survey) return parts;
  return [
    ...parts,
    ...survey.paths.map(({ ref, points }) =>
      ({ id: ref, role: 'surveyed-curtain', path: points.map(([x, z, y]) => [x, y, z]) })),
    ...survey.entrances.map(({ ref, at: [x, z] }) =>
      ({ id: ref, role: 'mapped-gate', x, z })),
  ];
}

function auditTier(site, source, three, ground, terrain, tier) {
  const frame = landmarkFrame(site, ground);
  const model = site.create(site.id, { THREE: three, zone: site.zone, e: site.e, n: site.n, groundZ: ground,
    settings: { quality: 'high' } }, tier);
  try {
    model.position.set(0, 0, 0);
    const mesh = partsFor(model);
    let highest = null, lowest = null, vertices = 0, triangles = 0;
    for (const part of mesh) for (const point of part.points) {
      if (!point.every(Number.isFinite)) throw new Error(`${site.id} has a non-finite vertex`);
      vertices++;
      if (!highest || point[1] > highest[1]) highest = point;
      if (!lowest || point[1] < lowest[1]) lowest = point;
    }
    model.traverseVisible(node => {
      if (!node.isMesh) return;
      const { geometry } = node;
      triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3 * (node.count ?? 1);
    });
    if (!highest) throw new Error(`${site.id} has no generated vertices`);
    const top = sampleLocation(site, frame, terrain, highest), foot = sampleLocation(site, frame, terrain, lowest);
    const excess = top.height - (ground + site.heightM);
    const wall = auditWalls(site, mesh, wallSource(source, site.id), frame, terrain);
    if (excess > 10) wall.findings.unshift({ kind: 'above-declared-top', excess: coarse(excess),
      at: location(site, top) });
    return { tier, top: location(site, top), lowestVertex: location(site, foot), vertices, triangles, ...wall };
  } finally { source.disposeLandmark(model); }
}

export function auditCentro({ tileRoot = 'data/tiles-v10', ids, source = centro, three = THREE, tiers = [0, 1, 2] } = {}) {
  const read = tileReader(tileRoot);
  const terrain = terrainAt(read);
  const { entries } = indexLandmarks([source]);
  if (ids?.some(id => !entries.has(id))) throw new Error('Unknown Centro ID in audit filter');
  const result = [];
  for (const site of entries.values()) {
    if (ids?.length && !ids.includes(site.id)) continue;
    const ground = site.heightRef === 'sea' ? 0 : terrain(site.zone, site.e, site.n, site.mountTile);
    if (ground === null) {
      result.push({ id: site.id, skipped: 'L0 anchor tile lacks terrain' });
      continue;
    }
    result.push({ id: site.id, ground: coarse(ground), declaredTop: coarse(ground + site.heightM),
      tiers: tiers.map(tier => auditTier(site, source, three, ground, terrain, tier)) });
  }
  return { sites: result.length, settings: { terrain: tileRoot, quality: 'high', tiers,
    stationStepM: STEP, terrainLatticeM: TERRAIN_STEP, minimumWallSectionM: MIN_WALL_SECTION },
    results: result };
}

export function summarize(audit) {
  return audit.results.map(({ id, skipped, tiers = [] }) => {
    if (skipped) return { id, skipped };
    const byTier = tiers.map(({ tier, findings, coverage, triangles }) => {
      const tally = {};
      for (const finding of findings) {
        const { kind } = finding;
        const severity = finding.excess ?? Math.abs(finding.at.delta);
        if (!tally[kind]) tally[kind] = { count: 0, worst: finding };
        const entry = tally[kind], previous = entry.worst.excess ?? Math.abs(entry.worst.at.delta);
        entry.count++;
        if (severity > previous) entry.worst = finding;
      }
      return { tier, coverage, triangles, tally };
    });
    return { id, tiers: byTier };
  });
}

export function compactAudit(audit) {
  return { sites: audit.sites, settings: audit.settings, results: audit.results.map(row => {
    if (row.skipped) return row;
    return { ...row, tiers: row.tiers.map(tier => {
      const { findings, taggedPassages, ...metrics } = tier;
      const counts = {}, worst = {};
      for (const { kind, at, excess, ref, role, ring, segment, face, span } of findings) {
        counts[kind] = (counts[kind] ?? 0) + 1;
        const previous = worst[kind];
        if (!previous || Math.abs(excess ?? at.delta) > Math.abs(previous.excess ?? previous.at.delta)) {
          worst[kind] = { ref, role, ring, segment, face, span, excess, at };
        }
      }
      return { ...metrics, counts, worst, taggedPassages: taggedPassages.length };
    }) };
  }) };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    tiles: { type: 'string' }, out: { type: 'string' }, before: { type: 'string' },
    three: { type: 'string' }, summary: { type: 'boolean' }, compact: { type: 'boolean' },
  } });
  const source = values.before && await savedCentro(values.before);
  const threePath = values.three ?? process.env.PT1TO1_TEST_THREE;
  if (threePath && !existsSync(threePath)) throw new Error('Expected an installed Three.js module');
  const three = threePath && await import(pathToFileURL(resolve(threePath)).href);
  const full = auditCentro({ tileRoot: values.tiles, ids: positionals, source, three });
  if (values.out) {
    const report = values.compact ? compactAudit(full) : full;
    const formatted = values.compact
      ? `{\n  "sites": ${report.sites},\n  "settings": ${JSON.stringify(report.settings)},\n  "results": [\n${report.results.map(row => '    ' + JSON.stringify(row)).join(',\n')}\n  ]\n}\n`
      : JSON.stringify(report, null, 2) + '\n';
    writeFileSync(values.out, formatted);
  }
  if (values.summary || !values.out) console.log(JSON.stringify(summarize(full), null, 2));
}
