import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import * as centro from '../../client/landmarks/centro/index.js';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { centroDam, damForTile, fitDamSurface } from '../../client/landmarks/centro/dam-sites.js';
import { W288_SURVEY } from '../../client/landmarks/centro/w288-data.js';
import { tileOf } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as elevation, partsFor } from '../landmarks/elevations.mjs';
import { auditCentro, landmarkFrame, savedCentro } from './w344-r26-audit.mjs';
import { reviewFinding } from './w344-r27-classification.mjs';

const BIN = 4;
const EPS = 1e-6;
const CONTACT = 0.12;
const COINCIDENT_PLAN = 0.008;
const SECTION_REACH = 1.15;
const SECTION_JOIN = 0.017;
const MAX_FOOT_GAP = 2;
const classes = ['real-defect', 'legitimate', 'audit-false-positive'];
const criteria = ['above-grade', 'below-grade', 'unsupported-span', 'above-declared-top'];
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

// Intersect the actual plan position of a witness. Nearby independent
// walls are never considered as substitute support for this position.
export function supportIndex(parts) {
  const cells = new Map();
  for (const { material, triangles } of parts) {
    // Glazing can be the outer wall itself (for example the stadium).
    // Retain it when checking continuity of the actual enclosure.
    if (/\.(dark|hedge|water|iron|canopy)$/.test(material)) continue;
    for (const [a, b, c] of triangles ?? []) {
      const dx = b[0] - a[0], dz = b[2] - a[2], ex = c[0] - a[0], ez = c[2] - a[2];
      const det = dx * ez - dz * ex;
      const margin = Math.abs(det) < EPS ? COINCIDENT_PLAN : 0;
      const minX = Math.floor((Math.min(a[0], b[0], c[0]) - margin) / BIN);
      const maxX = Math.floor((Math.max(a[0], b[0], c[0]) + margin) / BIN);
      const minZ = Math.floor((Math.min(a[2], b[2], c[2]) - margin) / BIN);
      const maxZ = Math.floor((Math.max(a[2], b[2], c[2]) + margin) / BIN);
      const patch = Math.abs(det) < EPS
        ? { edge: [a, b, c], material }
        : { a, dx, dz, ex, ez, det, hy: b[1] - a[1], hz: c[1] - a[1], material, points: [a, b, c] };
      for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) {
        const key = `${x}/${z}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(patch);
      }
    }
  }
  const support = ([x, foot, z], ground) => {
    const key = `${Math.floor(x / BIN)}/${Math.floor(z / BIN)}`;
    const hits = [], faces = [];
    for (const { a, dx, dz, ex, ez, det, hy, hz, material, edge } of cells.get(key) ?? []) {
      if (edge) {
        const range = faceIntersection(edge, x, z);
        if (range) faces.push(range);
        continue;
      }
      const px = x - a[0], pz = z - a[2];
      const u = (px * ez - pz * ex) / det, v = (dx * pz - dz * px) / det;
      if (u < -EPS || v < -EPS || u + v > 1 + EPS) continue;
      hits.push({ y: a[1] + hy * u + hz * v, entry: det > 0, material });
    }
    hits.sort((a, b) => a.y - b.y);
    let active = 0, bottom;
    for (let i = 0; i < hits.length;) {
      const start = i, y = hits[i].y;
      let enters = false, exits = false;
      while (i < hits.length && hits[i].y - y < EPS) {
        if (hits[i].entry) enters = true;
        else exits = true;
        i++;
      }
      if (enters === exits) continue;
      if (enters) {
        if (active++ === 0) bottom = { y, material: hits[start].material };
      } else if (active > 0 && --active === 0 && bottom.y <= ground + CONTACT && y >= foot - CONTACT) {
        return { bottom: bottom.y, top: y, material: bottom.material, mode: 'direct-volume' };
      }
    }
    // Some builders emit an open vertical shell. Connected sections of that
    // same wall can prove support even when there is no closed volume.
    faces.sort((a, b) => a[0] - b[0]);
    let low = Infinity, high = -Infinity;
    for (const [a, b] of faces) {
      if (a > high + 0.018) { low = a; high = b; }
      else high = Math.max(high, b);
      if (low <= ground + CONTACT && high >= foot - CONTACT) return { bottom: low, top: high, mode: 'coincident-face' };
    }
    return null;
  };
  const nearby = ([x, , z], reach) => {
    const candidates = new Set();
    for (let i = Math.floor((x - reach) / BIN); i <= Math.floor((x + reach) / BIN); i++) {
      for (let j = Math.floor((z - reach) / BIN); j <= Math.floor((z + reach) / BIN); j++) {
        for (const patch of cells.get(`${i}/${j}`) ?? []) candidates.add(patch);
      }
    }
    return [...candidates];
  };
  support.upperAt = (x, z) => {
    let highest = -Infinity;
    for (const { a, dx, dz, ex, ez, det, hy, hz } of nearby([x, 0, z], 0)) {
      if (!Number.isFinite(det)) continue;
      const px = x - a[0], pz = z - a[2];
      const u = (px * ez - pz * ex) / det, v = (dx * pz - dz * px) / det;
      if (u >= -EPS && v >= -EPS && u + v <= 1 + EPS) highest = Math.max(highest, a[1] + hy * u + hz * v);
    }
    return highest;
  };
  support.section = (point, along, ground, atCorner = false) => {
    const patches = nearby(point, SECTION_REACH);
    const triangles = patches.map(patch => patch.edge ?? patch.points);
    const direct = sectionContact(triangles, point, along, ground);
    if (direct) return direct;
    if (atCorner) {
      // Re-cut through the same witness when the nominal perpendicular is
      // tangent to a bevel or mitre. No longitudinal shift of the witness
      // is allowed to jump over an unsupported gap.
      const [x, z] = along;
      for (const turn of [-.35, .35, -.7, .7]) {
        const c = Math.cos(turn), s = Math.sin(turn);
        const connected = sectionContact(triangles, point, [x * c - z * s, x * s + z * c], ground);
        if (connected) return { ...connected, mode: 'connected-oblique-section' };
      }
    }
    for (const patch of patches) {
      const { points, det } = patch;
      if (!points || det <= EPS || !copingUnderside(points, point)) continue;
      // Traverse the actual small stone underside to an interior cut.
      // At a merlon's end the vertical cut can miss the shared contact.
      for (const weights of [[.33, .34, .33], [.45, .45, .1], [.1, .45, .45], [.45, .1, .45]]) {
        const inner = [0, 1, 2].map(axis => points.reduce((sum, p, i) => sum + p[axis] * weights[i], 0));
        const surface = sectionContact(nearby(inner, SECTION_REACH).map(p => p.edge ?? p.points), inner, along, ground);
        if (surface) return { ...surface, mode: 'connected-coping-underside' };
      }
    }
    return null;
  };
  return support;
}

function copingUnderside(points, [x, y, z]) {
  const plan = points.map(([u, , v]) => [u, v]);
  // An isolated balcony or large canopy does not qualify as a merlon.
  if (points.some((p, i) => Math.abs(p[1] - y) > .035 ||
      Math.hypot(p[0] - points[(i + 1) % 3][0], p[2] - points[(i + 1) % 3][2]) > 1.3)) return false;
  const near = plan.some((p, i) => distanceToSegment([x, z], p, plan[(i + 1) % 3]) <= .022);
  if (near) return true;
  const cross = plan.map(([a, b], i) => {
    const [c, d] = plan[(i + 1) % 3];
    return (c - a) * (z - b) - (d - b) * (x - a);
  });
  return cross.every(v => v >= 0) || cross.every(v => v <= 0);
}

function distanceToSegment(p, a, b) {
  const x = b[0] - a[0], y = b[1] - a[1], squared = x * x + y * y;
  const t = squared > EPS ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / squared)) : 0;
  return Math.hypot(a[0] + x * t - p[0], a[1] + y * t - p[1]);
}

function sectionSegments(triangle, [x, , z], [u, v]) {
  const vertices = triangle.map(([px, y, pz]) => {
    const a = px - x, b = pz - z;
    return [a * u + b * v, -a * v + b * u, y];
  });
  if (vertices.every(([station]) => Math.abs(station) <= EPS)) {
    return vertices.map((p, i) => [p.slice(1), vertices[(i + 1) % 3].slice(1)]);
  }
  const cuts = [];
  for (const [i, [s, q, y]] of vertices.entries()) {
    const [t, r, h] = vertices[(i + 1) % 3];
    if (Math.abs(s) <= EPS) cuts.push([q, y]);
    else if (s * t < 0 && Math.abs(t) > EPS) {
      const f = -s / (t - s);
      cuts.push([q + (r - q) * f, y + (h - y) * f]);
    }
  }
  return cuts.length === 2 ? [cuts] : [];
}

function sectionsTouch([a, b], [c, d]) {
  if (Math.min(distanceToSegment(a, c, d), distanceToSegment(b, c, d),
    distanceToSegment(c, a, b), distanceToSegment(d, a, b)) <= SECTION_JOIN) return true;
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function clipSection([a, b]) {
  const [left, right] = a[0] <= b[0] ? [a, b] : [b, a];
  if (left[0] > SECTION_REACH || right[0] < -SECTION_REACH) return [];
  const interpolate = lateral => [lateral,
    left[1] + (right[1] - left[1]) * (lateral - left[0]) / (right[0] - left[0])];
  return [[left[0] < -SECTION_REACH ? interpolate(-SECTION_REACH) : left,
    right[0] > SECTION_REACH ? interpolate(SECTION_REACH) : right]];
}

// Trace connected masonry in the vertical section perpendicular to the
// surveyed wall. This handles caps and tapered skirts whose two plan
// positions differ, without crediting neighbouring disconnected walls.
export function sectionContact(triangles, point, along, ground) {
  const [x, y, z] = point, [u, v] = along;
  const all = triangles.flatMap(triangle => sectionSegments(triangle, point, along))
    .flatMap(clipSection).filter(([a, b]) => Math.min(a[1], b[1]) <= y + .75);
  const queue = [], seen = new Set();
  for (const [i, [a, b]] of all.entries()) if (distanceToSegment([0, y], a, b) <= SECTION_JOIN) {
    queue.push(i);
    seen.add(i);
  }
  for (let i = 0; i < queue.length; i++) {
    const current = all[queue[i]];
    for (const [q, h] of current) {
      if (Math.abs(q) > SECTION_REACH) continue;
      const bed = ground(x - q * v, z + q * u);
      if (Number.isFinite(bed) && h <= bed + MAX_FOOT_GAP && h < y - .45) {
        return { bottom: h, top: y, mode: 'connected-wall-section' };
      }
    }
    for (const [j, section] of all.entries()) if (!seen.has(j) && sectionsTouch(current, section)) {
      queue.push(j);
      seen.add(j);
    }
  }
  return null;
}

function faceIntersection(points, x, z) {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[2] - q[2]);
  const a = sorted[0], b = sorted.at(-1);
  const dx = b[0] - a[0], dz = b[2] - a[2], width = Math.hypot(dx, dz);
  if (width < EPS || Math.abs((x - a[0]) * dz - (z - a[2]) * dx) > COINCIDENT_PLAN * width) return null;
  const station = ((x - a[0]) * dx + (z - a[2]) * dz) / width;
  if (station < -EPS || station > width + EPS) return null;
  const places = points.map(([u, y, v]) => [((u - a[0]) * dx + (v - a[2]) * dz) / width, y]);
  const heights = [];
  for (const [i, [u, low]] of places.entries()) {
    const [v, high] = places[(i + 1) % 3];
    if (Math.abs(u - station) < EPS) heights.push(low);
    if ((u < station && station < v) || (v < station && station < u)) {
      heights.push(low + (high - low) * (station - u) / (v - u));
    }
  }
  return heights.length > 1 ? [Math.min(...heights), Math.max(...heights)] : null;
}

function measuredSupport(finding, support, mount, section) {
  if (finding.kind === 'above-declared-top' || finding.kind === 'below-grade') return null;
  const checks = [finding.start, finding.at, finding.end].filter(Boolean);
  if (!checks.length || checks.some(({ terrain }) => !Number.isFinite(terrain))) return null;
  const shortSection = finding.sectionHeight <= 1.35 && /wall|bastion|curtain/.test(finding.role);
  const supports = checks.map(({ local, terrain }) => support(local, terrain - mount) ??
    (section && support.section(local, section.along, section.ground, shortSection)));
  if (supports.some(check => !check)) return null;
  return supports;
}

export function classifyFinding(id, finding, support, mount, section) {
  const plinth = raisedWallBehindPlinth(id, finding, support, section);
  if (plinth) return plinth;
  const occupied = measuredSupport(finding, support, mount, section);
  if (occupied) return {
    class: 'audit-false-positive',
    reason: 'The reported edge is connected to a wall foot within the 2 m terrain tolerance at the measured plan sections.',
    evidence: { modes: [...new Set(occupied.map(p => p.mode))], witnesses: occupied.length,
      minimum: Math.min(...occupied.map(p => p.bottom)), maximum: Math.max(...occupied.map(p => p.top)) },
  };
  return reviewFinding(id, finding);
}

function raisedWallBehindPlinth(id, finding, support, section) {
  const plinthRefs = { 'castelo-e-muralhas-de-obidos': 475653576, 'portas-do-sol-santarem': 140838607 };
  if (!section || finding.kind !== 'below-grade' || finding.ref !== plinthRefs[id] ||
      Math.abs(finding.sectionHeight - .92) > .015 || !['left', 'right'].includes(finding.face)) return null;
  const [u, v] = section.along, direction = finding.face === 'left' ? -1 : 1;
  const clearance = [finding.start, finding.at, finding.end].map(({ local: [x, , z] }) => {
    const e = x - direction * .20 * v, n = z + direction * .20 * u;
    const ground = section.ground(e, n);
    return Number.isFinite(ground) ? support.upperAt(e, n) - ground : -Infinity;
  });
  if (Math.min(...clearance) < .7) return null;
  return { class: 'legitimate',
    reason: 'The surveyed rampart has a buried projecting plinth and exposed masonry immediately behind it.',
    evidence: { mode: 'rampart-plinth', insetM: .20, minimumExposedM: Math.min(...clearance) } };
}

function terrainReader(root) {
  const read = tileReader(root), cache = new Map();
  return (site, e, n, mountTile) => {
    const [x, y] = mountTile ?? tileOf(0, e, n);
    const key = `${site.zone}/${x}/${y}`;
    if (!cache.has(key)) {
      if (cache.size >= 64) cache.delete(cache.keys().next().value);
      cache.set(key, read(site.zone, x, y));
    }
    const tile = cache.get(key);
    return tile?.terrain ? sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY) : null;
  };
}

function sectionDirection(parts, id, finding) {
  const part = parts.find((p, i) => (p.id ?? p.ref ?? i) === finding.ref);
  const ring = (part?.rings ?? part?.points)?.[finding.ring];
  if (ring) {
    const [x, z] = ring[finding.segment], [u, v] = ring[(finding.segment + 1) % ring.length];
    const length = Math.hypot(u - x, v - z);
    return length > EPS ? [(u - x) / length, (v - z) / length] : null;
  }
  const path = part?.path ?? W288_SURVEY[id]?.paths.find(row => row.ref === finding.ref)?.points
    .map(([x, z, y]) => [x, y, z]);
  if (!path) return null;
  const [x, , z] = path[finding.segment], [u, , v] = path[finding.segment + 1];
  const length = Math.hypot(u - x, v - z);
  return length > EPS ? [(u - x) / length, (v - z) / length] : null;
}

function terrainIndex(mesh, positions) {
  const bins = new Map();
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]].map(index => index * 3);
    const ax = positions[a], az = positions[a + 2];
    const dx = positions[b] - ax, dz = positions[b + 2] - az;
    const ex = positions[c] - ax, ez = positions[c + 2] - az;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < EPS) continue;
    const loX = Math.floor(Math.min(ax, ax + dx, ax + ex) / BIN);
    const hiX = Math.floor(Math.max(ax, ax + dx, ax + ex) / BIN);
    const loZ = Math.floor(Math.min(az, az + dz, az + ez) / BIN);
    const hiZ = Math.floor(Math.max(az, az + dz, az + ez) / BIN);
    const y = positions[a + 1], dy = positions[b + 1] - y, ey = positions[c + 1] - y;
    const patch = { ax, az, dx, dz, ex, ez, det, y, dy, ey };
    for (let x = loX; x <= hiX; x++) for (let z = loZ; z <= hiZ; z++) {
      const key = `${x}/${z}`;
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push(patch);
    }
  }
  return (x, z) => {
    let highest = -Infinity;
    for (const { ax, az, dx, dz, ex, ez, det, y, dy, ey } of bins.get(`${Math.floor(x / BIN)}/${Math.floor(z / BIN)}`) ?? []) {
      const px = x - ax, pz = z - az;
      const u = (px * ez - pz * ex) / det, v = (dx * pz - dz * px) / det;
      if (u >= -EPS && v >= -EPS && u + v <= 1 + EPS) highest = Math.max(highest, y + dy * u + ey * v);
    }
    return Number.isFinite(highest) ? highest : null;
  };
}

export function renderedDamTerrain(root, fitPowerhouse = true) {
  const read = tileReader(root), cache = new Map();
  return (site, e, n) => {
    const [x, y] = tileOf(0, e, n);
    const key = `${site.zone}/${x}/${y}`;
    if (!cache.has(key)) {
      const tile = read(site.zone, x, y);
      if (!tile) return null;
      const dam = damForTile(tile);
      if (!dam) return null;
      const mesh = buildTerrain(tile, { level: 0, detail: 1, quality: 'high' }).meshes.find(m => m.key === 'gnd.terrain');
      const fitted = fitDamSurface(dam, tile, mesh.positions, 'terrain', { fitPowerhouse });
      const sample = terrainIndex(mesh, fitted);
      cache.set(key, (e, n) => sample(e - tile.originX, tile.originY - n));
    }
    return cache.get(key)(e, n);
  };
}

function damFinding(site, finding, terrain) {
  const dam = centroDam(site.id);
  if (!dam || finding.role !== 'powerhouse') return null;
  const points = [finding.start, finding.at, finding.end];
  const elevations = points.map(p => terrain(site, p.e, p.n));
  if (elevations.some(height => height === null)) throw new Error(`Missing fitted dam terrain at ${site.id}`);
  // The R26 transverse slices can intersect the nearby dam face, which
  // has a different toe. Compare with the known powerhouse floor instead.
  const min = dam.plantBase - Math.max(...elevations), max = dam.plantBase - Math.min(...elevations);
  const evidence = { mode: 'rendered-dam-terrain', floor: dam.plantBase,
    minGap: +min.toFixed(2), maxGap: +max.toFixed(2) };
  if (min >= -2 && max <= 2) {
    return { class: 'audit-false-positive',
      reason: 'The downstream powerhouse meets the built terrain after the dam plugin lowers the sampled terrain triangles.',
      evidence };
  }
  if (max > 2 || min + dam.plantHeight < 0) {
    return { class: 'real-defect',
      reason: 'The powerhouse still has an exposed gap or a wholly buried wall section after applying the dam terrain plugin.',
      evidence };
  }
  return { class: 'legitimate',
    reason: 'The visible powerhouse continues above its downstream footing in the terrain reshaped by the dam plugin.',
    evidence };
}

function severity(finding) {
  return Math.abs(finding.excess ?? finding.at.delta);
}

function put(groups, finding, verdict) {
  const { kind } = finding;
  if (!groups[kind]) groups[kind] = {};
  const group = groups[kind][verdict.class] ??= { count: 0, longestM: 0, reasons: {} };
  group.count++;
  group.longestM = Math.max(group.longestM, finding.span ?? 0);
  group.reasons[verdict.reason] = (group.reasons[verdict.reason] ?? 0) + 1;
  if (!group.extreme || severity(finding) > severity(group.extreme)) {
    const { at, ref, role, segment, face, span, sectionHeight, excess } = finding;
    group.extreme = { at, ref, role, segment, face, span, sectionHeight, excess, evidence: verdict.evidence };
  }
}

export function classifyAudit(raw, { source = centro, three = THREE, tileRoot = 'data/tiles-v10',
  fitPowerhouse = true } = {}) {
  const { entries } = indexLandmarks([source]);
  const terrain = terrainReader(tileRoot);
  const fittedTerrain = renderedDamTerrain(tileRoot, fitPowerhouse);
  return raw.results.map(row => {
    if (row.skipped) throw new Error(`The raw audit omitted ${row.id}`);
    const site = entries.get(row.id);
    if (!site) throw new Error(`Unknown landmark ${row.id}`);
    const parts = source.getLandmarkParts(site.id);
    const ground = site.heightRef === 'sea' ? 0 : terrain(site, site.e, site.n, site.mountTile);
    if (!Number.isFinite(ground)) throw new Error(`Missing model mount terrain at ${site.id}`);
    const frame = landmarkFrame(site, ground);
    const sampleSection = (x, z) => {
      const [e, n] = frame([x, 0, z]);
      const grade = terrain(site, e, n);
      return grade === null ? null : grade - ground;
    };
    const tiers = row.tiers.map(tier => {
      const groups = {}, counts = {};
      const model = site.create(site.id, { THREE: three, zone: site.zone, e: site.e, n: site.n, groundZ: ground,
        settings: { quality: 'high' } }, tier.tier);
      try {
        model.position.set(0, 0, 0);
        let draws = 0;
        model.traverseVisible(node => {
          if (node.isMesh && (node.geometry.index?.count ?? node.geometry.attributes.position.count) > 0) draws++;
        });
        const support = tier.findings.length ? supportIndex(partsFor(model)) : null;
        for (const finding of tier.findings) {
          counts[finding.kind] = (counts[finding.kind] ?? 0) + 1;
          const along = sectionDirection(parts, site.id, finding);
          put(groups, finding, damFinding(site, finding, fittedTerrain) ??
            classifyFinding(site.id, finding, support, ground, along && { along, ground: sampleSection }));
        }
        const filtered = Object.fromEntries(Object.entries(counts).map(([kind, count]) =>
          [kind, count - (groups[kind]['audit-false-positive']?.count ?? 0)]).filter(([, count]) => count));
        return { tier: tier.tier, triangles: tier.triangles, draws, raw: counts, filtered, groups };
      } finally { source.disposeLandmark(model); }
    });
    return { id: row.id, tiers };
  });
}

export function tally(rows) {
  return [0, 1, 2].map(tier => {
    const result = {};
    for (const kind of criteria) {
      const sites = {}, runs = {};
      for (const name of ['raw', 'filtered', ...classes]) {
        sites[name] = 0;
        runs[name] = 0;
      }
      for (const row of rows) {
        const data = row.tiers.find(pack => pack.tier === tier);
        if (!data) continue;
        const count = data.raw[kind] ?? 0;
        if (count) { sites.raw++; runs.raw += count; }
        const filtered = data.filtered[kind] ?? 0;
        if (filtered) { sites.filtered++; runs.filtered += filtered; }
        for (const name of classes) {
          const classified = data.groups[kind]?.[name]?.count ?? 0;
          if (classified) { sites[name]++; runs[name] += classified; }
        }
      }
      result[kind] = { sites, runs };
    }
    return { tier, criteria: result };
  });
}

// A site can contain buried footings, an unrelated sampling artefact and
// a broken wall. Keep that overlap visible in the criterion counts and
// retain one site-level disposition for the regional inventory.
export function disposition(rows) {
  const counts = Object.fromEntries([...classes, 'clear'].map(name => [name, 0]));
  const sites = new Map();
  for (const { id, tiers } of rows) {
    const groups = tiers.flatMap(tier => Object.values(tier.groups));
    const primary = classes.find(name => groups.some(group => group[name]));
    counts[primary ?? 'clear']++;
    if (!primary) continue;
    const buckets = groups.map(group => group[primary]).filter(Boolean);
    const witness = buckets.reduce((a, b) => severity(a.extreme) >= severity(b.extreme) ? a : b);
    const reason = Object.entries(witness.reasons).sort((a, b) => b[1] - a[1])[0][0];
    sites.set(id, { class: primary, reason });
  }
  return { counts, sites };
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function reportFor(after, before, terrain) {
  const afterDisposition = disposition(after);
  const beforeDisposition = before && disposition(before);
  const beforeById = new Map((before ?? []).map(row => [row.id, row]));
  return { sites: after.length, terrain,
    dispositions: { ...(before && { before: beforeDisposition.counts }), after: afterDisposition.counts },
    totals: { ...(before && { before: tally(before) }), after: tally(after) },
    results: after.map(row => ({ id: row.id,
      ...(before && { before: beforeById.get(row.id).tiers, beforeReview: beforeDisposition.sites.get(row.id) }),
      after: row.tiers, afterReview: afterDisposition.sites.get(row.id) })),
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { values, positionals: ids } = parseArgs({ allowPositionals: true, options: {
    before: { type: 'string' }, 'raw-before': { type: 'string' }, 'raw-after': { type: 'string' },
    tiles: { type: 'string' }, out: { type: 'string' }, three: { type: 'string' },
  } });
  const tileRoot = values.tiles ?? 'data/tiles-v10';
  const three = values.three && await import(pathToFileURL(resolve(values.three)).href);
  const readRaw = (path, source) => {
    const audit = path ? readJson(path) : auditCentro({ tileRoot, ids, source, three });
    return ids.length ? { ...audit, results: audit.results.filter(row => ids.includes(row.id)) } : audit;
  };
  const beforeSource = values.before && await savedCentro(values.before);
  if (values['raw-before'] && !beforeSource) throw new Error('Use --before with --raw-before to check the original geometry');
  const before = beforeSource && classifyAudit(readRaw(values['raw-before'], beforeSource),
    { source: beforeSource, three, tileRoot, fitPowerhouse: false });
  const after = classifyAudit(readRaw(values['raw-after']), { three, tileRoot });
  const report = reportFor(after, before, tileRoot);
  if (values.out) {
    const { results, ...header } = report;
    const prefix = JSON.stringify(header, null, 2).slice(0, -2);
    writeFileSync(values.out, `${prefix},\n  "results": [\n${results.map(row => '    ' + JSON.stringify(row)).join(',\n')}\n  ]\n}\n`);
  } else console.log(JSON.stringify(report.totals, null, 2));
}
