import { writeFileSync } from 'node:fs';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, countTriangles, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { placement } from './approach-distance.mjs';
import { ALQUEVA } from '../../client/landmarks/sul/alqueva-site.js';
import { vilaFormosaDeck } from '../../client/landmarks/sul/w287-bridge.js';

const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const round = value => Math.round(value * 100) / 100;
const point = p => p.map(round);
const absoluteTops = new Map([
  ['barragem-de-alqueva', ALQUEVA.crest + 1.05],
  ['ponte-romana-de-vila-formosa', vilaFormosaDeck.level + .9],
]);

export function stretched(a, b, c) {
  const edge = Math.max(length(a, b), length(b, c), length(c, a));
  if (edge <= 80) return false;
  const [x, y, z] = b.map((v, i) => v - a[i]), [u, v, w] = c.map((q, i) => q - a[i]);
  // The altitude to the longest side distinguishes a sliver from an intact
  // long deck, roof or embankment face.
  return Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u) / edge < .02;
}

export function segmentSamples(a, b, frame) {
  const [e, n] = frame.world(a[0], a[2]);
  const [east, north] = frame.world(b[0], b[2]);
  const stations = new Set([0, .5, 1]);
  // v10 terrain splits its 4 m cells along the diagonal. Differences between
  // the footing and terrain are linear between these grid crossings.
  for (const [start, end] of [[e, east], [n, north], [e + n, east + north]]) {
    if (start === end) continue;
    for (let k = Math.floor(Math.min(start, end) / 4) + 1; k * 4 < Math.max(start, end); k++) {
      stations.add((k * 4 - start) / (end - start));
    }
  }
  return [...stations].sort((a, b) => a - b).map(t => a.map((v, i) => v + t * (b[i] - v)));
}

export function footing(a, b, frame, world) {
  let low = Infinity, high = -Infinity, worst;
  for (const p of segmentSamples(a, b, frame)) {
    const terrain = world.ground(0, ...frame.world(p[0], p[2]));
    const clearance = frame.base + p[1] - terrain.h;
    low = Math.min(low, clearance);
    if (clearance > high) {
      high = clearance;
      worst = p;
    }
  }
  return { low, high, worst: point(worst) };
}

function examine(parts, record, frame, world, foundations) {
  let top = -Infinity, topPoint;
  const slivers = [];
  for (const part of parts) {
    for (const p of part.points) {
      if (!p.every(Number.isFinite)) throw new Error('Nonfinite vertex at ' + record.id);
      if (p[1] > top) {
        top = p[1];
        topPoint = p;
      }
    }
    for (const triangle of part.triangles ?? []) if (stretched(...triangle)) {
      slivers.push([part.name || part.material, triangle.map(point)]);
    }
  }
  const segments = foundations.flatMap(({ role, a, b, gate }) => {
    const gap = footing(a, b, frame, world);
    if (gap.low >= -2 && gap.high <= 2) return [];
    return [{ role, a: point(a), b: point(b), low: round(gap.low), high: round(gap.high), worst: gap.worst,
      bridge: gap.high > 4 && !gate }];
  });
  const limit = absoluteTops.get(record.id) ?? record.heightM;
  return { top: round(top), ...(top > limit + 10 && { highVertex: point(topPoint) }),
    testedFootings: foundations.length, segments, slivers };
}

export function auditGeometry(world, records = LANDMARKS, rawFoundations = false) {
  const report = {};
  for (const record of records) {
    const frame = placement(record, world);
    const foundations = [];
    const root = createLandmark(record.id, {
      THREE: adapter, settings: { quality: 'high' },
      e: frame.e, n: frame.n, groundZ: frame.base,
      rawFoundations,
      traceFoundation: (tier, segment) => (foundations[tier] ??= []).push(segment),
    });
    try {
      const levels = root.levels?.map(({ object }) => object) ?? [root];
      report[record.id] = levels.map((level, tier) => ({
        triangles: countTriangles(level),
        ...examine(partsFor(level, false), record, frame, world, foundations[tier] ?? []),
      }));
      // Some LOD roots also have a permanent structural component.
      if (root.levels) {
        for (const child of root.children.filter(child => !levels.includes(child))) {
          report[record.id].push({
            triangles: countTriangles(child),
            ...examine(partsFor(child, false), record, frame, world, []),
          });
        }
      }
    } finally { disposeLandmark(root); }
  }
  return report;
}

if (import.meta.main) {
  const world = createWorld(tileReader('data/tiles-v10'));
  const raw = process.argv.includes('--raw-foundations');
  const ids = new Set(process.argv.slice(3).filter(arg => arg !== '--raw-foundations'));
  const records = ids.size ? LANDMARKS.filter(record => ids.has(record.id)) : LANDMARKS;
  if (ids.size && records.length !== ids.size) throw new RangeError('Unknown Sul landmark in audit arguments');
  const report = auditGeometry(world, records, raw);
  const json = JSON.stringify(report) + '\n';
  if (process.argv[2]) writeFileSync(process.argv[2], json, { flag: 'wx' });
  else process.stdout.write(json);
}
