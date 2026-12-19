import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { RF, ROAD } from '../../shared/enums.js';
import { bridgeForLine } from '../../client/landmarks/bridge-decks.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import { abutmentRepairs } from '../../client/ground/bridge-abutment-repair-data.js';
import { remainingAbutmentRepairs } from '../../client/ground/bridge-abutment-r21-data.js';
import { corridorRepairs } from '../../client/ground/bridge-abutment-r22-data.js';
import { surveyedBridgeRepairs } from '../../client/ground/bridge-grade-repair-data.js';
import routes from '../../client/life/routes.generated.js';

if (import.meta.main) {
  const file = new URL('../../client/ground/bridge-span-grade-data.js', import.meta.url).href;
  registerHooks({ load(url, ctx, next) {
    if (url === file) return { format: 'module', source: 'export const bridgeSpanGrades = [];', shortCircuit: true };
    return next(url, ctx);
  } });
}
const { decodePath } = await import('../../client/life/transit.js');
const { spanAxis, spanHeight, spanRiseFactor, spanStation } = await import('../../client/ground/bridge-span-grade.js');
const { profiledBridgeRoad } = await import('../../client/ground/bridge-roads.js');
const { readBridgeTile, surfaceBelow, tilesForBridge } = await import('./bridge-contact-screen.mjs');
const { terrainSampler } = await import('../../client/ground/terrain.js');
const { gradeApproachTerrain } = await import('../../client/ground/bridge-approach-grades.js');
const { gradeCorridorTerrain } = await import('../../client/ground/bridge-corridor-terrain.js');
const { waterfrontDecks } = await import('../../client/ground/decks.js');
const authored = new Set([...abutmentRepairs, ...remainingAbutmentRepairs, ...corridorRepairs.filter(r => !r.approachProfile),
  ...surveyedBridgeRepairs].map(r => `${r.zone}/${r.id}`));
// A river ribbon extends over this shoulder beyond the v10 water cell.
// The floor includes the observed runtime ribbon height and a small margin.
const mountedFloors = new Map([
  ['0/143489073', [[-6584.2483, -77697.6390, 45.81]]],
  // The full native seam walk observes these clearances between the
  // stations used by the fitting pass.
  ['0/30640677', [[-32050.770, 268043.430, 18.004]]],
  ['0/142294646', [[12643.850, 221917.890, 692.862]]],
  ['0/152630808', [[83670.890, -98705.690, 154.880]]],
  ['0/154759932', [[-57499.520, 225096.950, 4.530]]],
  ['0/220473460', [[-38429.330, 37368.810, 54.430]]],
  ['0/668511025', [[-80664.220, -89753.080, 4.520]]],
  ['0/1441930215', [[-54238.430, -139133.320, 4.590]]],
]);
const scheduled = new Map();
for (const route of routes) for (const packed of route.paths) {
  const { points, hidden } = decodePath(packed);
  for (let i = 3; i < points.length; i += 3) {
    if (hidden[i / 3]) continue;
    const x = points[i - 3], y = points[i - 2], dx = points[i] - x, dy = points[i + 1] - y, d = Math.hypot(dx, dy);
    if (d < 0.04) continue;
    for (let u = Math.floor((Math.min(x, x + dx) - 3) / 512); u <= Math.floor((Math.max(x, x + dx) + 3) / 512); u++) {
      for (let v = Math.floor((Math.min(y, y + dy) - 3) / 512); v <= Math.floor((Math.max(y, y + dy) + 3) / 512); v++) {
        const key = `${route.zone}/${u}/${v}`;
        if (!scheduled.has(key)) scheduled.set(key, []);
        scheduled.get(key).push({ x, y, dx, dy, d });
      }
    }
  }
}

function carriesService(key, e, n, dx, dy, span) {
  return scheduled.get(key)?.some(route => {
    const { x, y, dx: u, dy: v, d } = route;
    if (Math.abs(dx * u + dy * v) < 0.8 * span * d) return false;
    const t = Math.max(0, Math.min(1, ((e - x) * u + (n - y) * v) / (d * d)));
    return Math.hypot(e - x - t * u, n - y - t * v) < 3;
  }) ?? false;
}

export function gradeStats(points) {
  let maxGrade = 0, gradeChange = 0, curvature = 0, prior;
  for (let i = 1; i < points.length; i++) {
    const [s, h] = points[i - 1], [end, z] = points[i], span = end - s;
    if (span < 0.05) continue;
    const slope = (z - h) / span;
    maxGrade = Math.max(maxGrade, Math.abs(slope));
    if (prior) {
      const change = Math.abs(slope - prior.slope);
      gradeChange = Math.max(gradeChange, change);
      curvature = Math.max(curvature, 2 * change / (span + prior.span));
    }
    prior = { slope, span };
  }
  return { maxGradePct: maxGrade * 100, maxGradeChangePctPt: gradeChange * 100, maxCurvaturePctPtPerM: curvature * 100 };
}

function lowerCrossings(tile, roads, source, samples) {
  const { pts, z } = source;
  for (let k = 1; k < z.length; k++) {
    const a = 2 * k - 2, bx = pts[a], by = pts[a + 1], dx = pts[a + 2] - bx, dy = pts[a + 3] - by;
    const span = Math.hypot(dx, dy);
    if (span < 0.04) continue;
    for (const other of roads) {
      if (other.id === source.id || other.cls > ROAD.SUBWAY || other.flags & RF.TUNNEL) continue;
      const { pts: p, z: elevations } = other;
      for (let j = 1; j < elevations.length; j++) {
        const l = 2 * j - 2, ox = p[l], oy = p[l + 1], px = p[l + 2], py = p[l + 3];
        if (Math.max(ox, px) < Math.min(bx, bx + dx) || Math.min(ox, px) > Math.max(bx, bx + dx) ||
            Math.max(oy, py) < Math.min(by, by + dy) || Math.min(oy, py) > Math.max(by, by + dy)) continue;
        const ux = px - ox, uy = py - oy, det = dx * uy - dy * ux;
        if (Math.abs(det) < 0.5 * span * Math.hypot(ux, uy)) continue;
        const rx = ox - bx, ry = oy - by;
        const t = (rx * uy - ry * ux) / det, u = (rx * dy - ry * dx) / det;
        if (t <= 0.002 || t >= 0.998 || u <= 0.002 || u >= 0.998) continue;
        const h = z[k - 1] + t * (z[k] - z[k - 1]), below = elevations[j - 1] + u * (elevations[j] - elevations[j - 1]);
        if (h - below < 3.75) continue;
        samples.push([tile.originX + bx + t * dx, tile.originY + by + t * dy, Math.min(h, below + 4.5)]);
      }
    }
  }
}

function fitCurve(axis, points, constraints, pins, cls, edited, tangent) {
  const first = points[0][1], last = points.at(-1)[1];
  const currentGrade = gradeStats(points);
  const rail = cls >= ROAD.RAIL, foot = cls >= ROAD.PEDESTRIAN && cls <= ROAD.PATH;
  const limit = rail ? 0.045 : foot ? 0.20 : 0.15;
  const mean = (last - first) / axis.length;
  // Keep the existing grade when the two fixed endpoints alone require it.
  const existing = edited ? Math.min(currentGrade.maxGradePct / 100, rail ? 0.047 : foot ? 0.22 : 0.18) : 0;
  const grade = Math.max(limit, existing, Math.abs(mean));
  const allowed = Math.max(0, (grade - Math.abs(mean)) * axis.length * (1 + 2 * tangent) / 4);
  let lo = -allowed, hi = allowed, weighted = 0, weight = 0, originalPeak = -Infinity;
  const line = s => first + (last - first) * (s / axis.length);
  const basis = s => spanRiseFactor(s / axis.length, tangent);
  for (const [s, h, terrain, floor] of points) {
    const b = basis(s);
    originalPeak = Math.max(originalPeak, h - terrain);
    if (b < 0.015) continue;
    lo = Math.max(lo, (floor - line(s)) / b);
    weight += b * b;
    weighted += b * (h - line(s));
  }
  for (const [s, floor] of constraints) {
    const b = basis(s);
    if (b >= 0.015) lo = Math.max(lo, (floor - line(s)) / b);
  }
  for (const [s, height] of pins) {
    const b = basis(s);
    if (b < 0.002) continue;
    lo = Math.max(lo, (height - 0.002 - line(s)) / b);
    hi = Math.min(hi, (height + 0.002 - line(s)) / b);
  }
  if (originalPeak > 4.0) {
    let needed = Infinity;
    // Keep an opening at least four metres high on the corrected spans.
    // Existing transverse crossings are constrained at their exact station.
    for (const [s, , ground] of points) {
      const b = basis(s);
      if (line(s) - ground >= 4.02 && b < 0.015) { needed = -Infinity; break; }
      if (b >= 0.015) needed = Math.min(needed, (ground + 4.02 - line(s)) / b);
    }
    lo = Math.max(lo, needed);
  }
  if (lo > hi + 0.00001) return { blocked: 'Fixed endpoints, clearance and grade are incompatible', requiredRiseM: lo, permittedRiseM: hi };
  const optimum = weighted / weight || 0;
  const rise = Math.max(lo, Math.min(hi, Math.abs(optimum) < 0.07 ? 0 : optimum));
  return { first, last, rise, length: axis.length, currentGrade, tangent };
}

export function chooseCurve(axis, points, constraints, cls, edited, pins = []) {
  let blocked;
  for (const tangent of [0, 0.17, 0.28, 0.36]) {
    const fit = fitCurve(axis, points, constraints, pins, cls, edited, tangent);
    if (!fit.blocked) return fit;
    blocked = fit;
  }
  return blocked;
}

function serialSummary(row, offset, after, surface) {
  const { zone, id, name, edited, axis, points } = row;
  const stats = gradeStats(points);
  return { zone, id, name, edited, spanM: axis.length, before: stats, after, peakBeforeM: surface.before,
    peakAfterM: surface.after, offsetM: offset.m, at: offset.s === undefined ? undefined : offset };
}

export function auditSpans(inventory, root = 'data/tiles-v10', progress = () => {}) {
  const byTile = new Map(), rows = new Map();
  for (const way of inventory.ways) {
    const key = `${way.zone}/${way.id}`;
    if (way.zone === 0 && [667227505, 1368442185].includes(way.id) ||
        bridgeForLine(way.zone, way.id) || bridgeTrafficProfile(way.zone, way.id)) continue;
    if (way.pts.length < 2 || way.length < 2) continue;
    const row = { ...way, edited: authored.has(key), axis: spanAxis(way.pts), points: [], crossings: [], pins: [], loaded: false, service: false };
    rows.set(key, row);
    for (const tile of tilesForBridge(way.zone, way.pts)) {
      if (!byTile.has(tile)) byTile.set(tile, new Map());
      byTile.get(tile).set(way.id, row);
    }
  }
  let visited = 0;
  for (const [key, ways] of byTile) {
    const tile = readBridgeTile(root, key);
    if (!tile) continue;
    const terrain = gradeCorridorTerrain(gradeApproachTerrain(tile));
    const below = surfaceBelow(tile, terrainSampler(terrain));
    const vertexKey = (x, y) => Math.round(x * 100) * 65536 + Math.round(y * 100);
    const endpoints = new Map();
    for (const source of tile.roads) {
      if (source.cls > ROAD.SUBWAY || source.flags & RF.TUNNEL || source.z.length < 2) continue;
      const { pts, z } = profiledBridgeRoad(tile, source)?.road ?? source;
      for (const i of [0, z.length - 1]) {
        const key = vertexKey(pts[2 * i], pts[2 * i + 1]);
        if (!endpoints.has(key)) endpoints.set(key, []);
        endpoints.get(key).push([source.id, z[i], source.layer]);
      }
    }
    let waterfront;
    for (const source of tile.roads) {
      const row = ways.get(source.id);
      if (!row || !(source.flags & RF.BRIDGE) || source.flags & RF.TUNNEL || source.cls > ROAD.SUBWAY) continue;
      row.loaded = true;
      row.cls = source.cls;
      const road = profiledBridgeRoad(tile, source)?.road ?? (waterfront ??= waterfrontDecks(tile).roads).get(source) ?? source;
      const { pts, z } = road;
      for (let i = 0; i < z.length; i++) {
        const x = pts[2 * i], y = pts[2 * i + 1];
        const at = endpoints.get(vertexKey(x, y));
        if (at?.some(([id, h, layer]) => id !== source.id && (Math.abs(h - z[i]) < 0.31 || layer === source.layer))) {
          row.pins.push([spanStation(row.axis, tile.originX + x, tile.originY + y), z[i]]);
        }
      }
      for (let i = 1; i < z.length; i++) {
        const a = 2 * i - 2, b = 2 * i;
        const dx = pts[b] - pts[a], dy = pts[b + 1] - pts[a + 1], span = Math.hypot(dx, dy);
        if (span < 0.015) continue;
        const divisions = Math.ceil(span / 3.0);
        for (let j = 0; j <= divisions; j++) {
          if (i > 1 && j === 0) continue;
          const t = j / divisions, x = pts[a] + dx * t, y = pts[a + 1] + dy * t;
          const e = tile.originX + x, n = tile.originY + y, h = z[i - 1] + (z[i] - z[i - 1]) * t;
          const s = spanStation(row.axis, e, n);
          const { surface, wet } = below(x, y);
          let floor = Math.min(h, surface + (wet ? 0.35 : 0.12));
          if (row.edited) {
            const across = Math.min(4, source.width * 0.28);
            for (const side of [-1, 1]) {
              const edge = below(x - side * dy * across / span, y + side * dx * across / span);
              floor = Math.max(floor, Math.min(h, edge.surface + 0.03));
            }
          }
          row.points.push([s, h, surface, floor, e, n]);
          if (source.cls >= ROAD.RAIL && !row.service && carriesService(key, e, n, dx, dy, span)) row.service = true;
        }
      }
      if (row.edited || source.cls <= ROAD.LINK) {
        const crossing = [];
        lowerCrossings(tile, tile.roads, road, crossing);
        for (const [e, n, floor] of crossing) row.crossings.push([spanStation(row.axis, e, n), floor]);
      }
    }
    if (++visited % 1000 === 0) progress({ visited, total: byTile.size });
  }
  const report = [], curves = [];
  for (const row of rows.values()) {
    if (!row.loaded) continue;
    row.points.sort((a, b) => a[0] - b[0]);
    row.points = row.points.filter((p, i, all) => i === 0 || p[0] - all[i - 1][0] > 0.04);
    const [first] = row.points, last = row.points.at(-1);
    if (!first || !last || row.points.length < 2 || first[0] > 0.10 || last[0] < row.axis.length - 0.10) {
      report.push({ zone: row.zone, id: row.id, name: row.name, edited: row.edited, status: 'Incomplete native span' });
      continue;
    }
    first[0] = 0;
    last[0] = row.axis.length;
    const stats = gradeStats(row.points);
    const mounted = mountedFloors.get(`${row.zone}/${row.id}`) ?? [];
    for (const [e, n, floor] of mounted) row.crossings.push([spanStation(row.axis, e, n), floor]);
    const evaluate = chooseCurve(row.axis, row.points, row.crossings, row.cls, row.edited, row.pins);
    let offset = { m: 0 };
    const surface = { before: -Infinity, after: -Infinity };
    for (const [s, h, ground, , e, n] of row.points) {
      const after = evaluate.blocked ? h : spanHeight(evaluate, s);
      const m = Math.abs(h - after);
      if (m > offset.m) offset = { m, s, e, n, before: h, after };
      surface.before = Math.max(surface.before, h - ground);
      surface.after = Math.max(surface.after, after - ground);
    }
    const entry = serialSummary(row, offset, stats, surface);
    if (offset.m < 0.065 && stats.maxGradeChangePctPt < 2.0) {
      entry.status = 'Already smooth to tolerance';
    } else if (row.service || evaluate.blocked) {
      entry.status = row.service ? 'Scheduled rail needs a shared profile' : evaluate.blocked;
      entry.interiorTies = row.pins.filter(([s]) => s > 0.05 && s < row.axis.length - 0.05).length;
      entry.requiredRiseM = evaluate.requiredRiseM;
      entry.permittedRiseM = evaluate.permittedRiseM;
    } else {
      entry.status = 'Smoothed';
      entry.after = gradeStats(row.points.map(([s]) => [s, spanHeight(evaluate, s)]));
      entry.constantCurvaturePctPtPerM = 800 * Math.abs(evaluate.rise) /
        (row.axis.length ** 2 * (1 - 4 * evaluate.tangent ** 2));
      entry.tangentFraction = evaluate.tangent;
      entry.apexM = evaluate.rise;
      const precision = h => Math.round(h * 1e6) / 1e6;
      curves.push([row.zone, row.id, precision(evaluate.first), precision(evaluate.last), precision(evaluate.rise),
        row.pts, evaluate.tangent]);
    }
    if (entry.status !== 'Smoothed') entry.peakAfterM = entry.peakBeforeM;
    report.push(entry);
  }
  return { visited, report, curves };
}

if (import.meta.main) {
  const [inventory, output, data] = process.argv.slice(2);
  const input = JSON.parse(readFileSync(inventory, 'utf8'));
  const result = auditSpans(input, 'data/tiles-v10', row => console.log(JSON.stringify(row)));
  writeFileSync(output, JSON.stringify({ visited: result.visited, spans: result.report }) + '\n');
  if (data) writeFileSync(data, '// OSM contributors, ODbL. Generated by test/ground/bridge-deck-r23.mjs.\n' +
    `export const bridgeSpanGrades = [\n${result.curves.map(row => '  ' + JSON.stringify(row) + ',').join('\n')}\n];\n`);
  console.log(Object.fromEntries(Object.entries(Object.groupBy(result.report, r => r.status)).map(([k, v]) => [k, v.length])));
}
