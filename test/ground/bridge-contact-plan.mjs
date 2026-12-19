import { readFileSync, writeFileSync } from 'node:fs';
import { ROAD } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { readBridgeTile, surfaceBelow } from './bridge-contact-screen.mjs';

const width = 4;

function resample(pts) {
  const rows = [[...pts[0], 0]];
  let distance = 0;
  for (let i = 1; i < pts.length; i++) {
    const [e, n] = pts[i - 1], dx = pts[i][0] - e, dy = pts[i][1] - n;
    const span = Math.hypot(dx, dy), divisions = Math.ceil(span / width);
    for (let j = 1; j <= divisions; j++) {
      const t = j / divisions;
      rows.push([e + dx * t, n + dy * t, distance + span * t]);
    }
    distance += span;
  }
  return rows;
}

function gradeEnvelope(values, samples, slope) {
  const next = values.slice();
  for (let i = 1; i < next.length; i++) {
    next[i] = Math.max(next[i], next[i - 1] - slope * (samples[i][2] - samples[i - 1][2]));
  }
  for (let i = next.length - 2; i >= 0; i--) {
    next[i] = Math.max(next[i], next[i + 1] - slope * (samples[i + 1][2] - samples[i][2]));
  }
  return next;
}

function readNearby(root, zone, id, samples) {
  const tiles = new Map();
  return samples.map(([e, n], at) => {
    const key = `${zone}/${tileOf(0, e, n).join('/')}`;
    if (!tiles.has(key)) {
      const tile = readBridgeTile(root, key);
      if (!tile) throw Error(`Missing bridge plan tile ${key}`);
      tiles.set(key, { tile, below: surfaceBelow(tile) });
    }
    const { tile, below } = tiles.get(key);
    const x = e - tile.originX, y = n - tile.originY;
    const a = samples[Math.max(0, at - 1)], b = samples[Math.min(samples.length - 1, at + 1)];
    const de = b[0] - a[0], dn = b[1] - a[1], length = Math.hypot(de, dn);
    let original, originalDistance = 0.05;
    const underpasses = [];
    for (const road of tile.roads) {
      if (road.cls > ROAD.LINK && !(road.cls >= ROAD.RAIL && road.cls <= ROAD.SUBWAY)) continue;
      for (let i = 1; i < road.z.length; i++) {
        const k = 2 * i - 2, px = road.pts[k], py = road.pts[k + 1];
        const dx = road.pts[k + 2] - px, dy = road.pts[k + 3] - py;
        const span = Math.hypot(dx, dy), radius = road.id === id ? 0.05 : Math.min(7, road.width * 0.5);
        if (span < 0.01 || x < Math.min(px, px + dx) - radius || x > Math.max(px, px + dx) + radius ||
            y < Math.min(py, py + dy) - radius || y > Math.max(py, py + dy) + radius) continue;
        const t = Math.max(0, Math.min(1, ((x - px) * dx + (y - py) * dy) / (span * span)));
        const distance = Math.hypot(x - px - dx * t, y - py - dy * t);
        if (distance > radius) continue;
        const h = road.z[i - 1] + (road.z[i] - road.z[i - 1]) * t;
        if (road.id === id && distance < originalDistance) {
          original = h;
          originalDistance = distance;
        } else if (road.id !== id && Math.abs(dx * de + dy * dn) < 0.7 * span * length) underpasses.push(h);
      }
    }
    const ground = below(x, y);
    const underpass = Math.max(-Infinity, ...underpasses.filter(h => original - h >= 4));
    return { ...ground, original, underpass };
  });
}

function endpoint(row, e, n) {
  return row.joins.filter(p => Math.hypot(p.e - e, p.n - n) < 0.045)
    .sort((a, b) => Number(Boolean(b.continuation)) - Number(Boolean(a.continuation)))[0];
}

export function planBridgeGrade(row, feature, root = 'data/tiles-v10', {
  clearanceAt, maxPathGrade = 0.55, maxRoadGrade = 0.15, strictGrade = false, seekClearance = false,
  waterBankReach = 14,
} = {}) {
  const points = resample(feature.pts), length = points.at(-1)[2];
  const first = endpoint(row, ...points[0]), last = endpoint(row, ...points.at(-1));
  if (!first || !last) return { reason: 'Unresolved terminal' };
  const surface = readNearby(root, row.zone, row.id, points);
  const kind = row.cls >= ROAD.RAIL ? 'rail' : row.cls === ROAD.CYCLEWAY ? 'cycle' :
    row.cls >= ROAD.PEDESTRIAN && row.cls <= ROAD.PATH ? 'path' : 'road';
  const optimum = { rail: 0.045, road: maxRoadGrade, cycle: 0.20, path: maxPathGrade }[kind];
  function choose(join) {
    if (!join.continuation) return join.wet ? Math.max(join.h, join.surface + 0.65) : join.surface;
    return join.wet ? Math.max(join.continuation.h, join.surface + 0.65) : join.continuation.h;
  }
  let lo = choose(first), hi = choose(last);
  const endGrade = Math.abs(hi - lo) / length;
  if (endGrade > optimum + (strictGrade ? 0 : 0.03)) return { reason: 'Incompatible abutment heights', excess: endGrade };
  const slope = strictGrade ? optimum : Math.max(optimum, endGrade + 0.01);
  const peak = points.reduce((best, [e, n], i) => Math.hypot(e - row.clearance.e, n - row.clearance.n) <
    Math.hypot(points[best][0] - row.clearance.e, points[best][1] - row.clearance.n) ? i : best, 0);
  let pinned = clearanceAt && points.reduce((best, [e, n], i) => Math.hypot(e - clearanceAt[0], n - clearanceAt[1]) <
    Math.hypot(points[best][0] - clearanceAt[0], points[best][1] - clearanceAt[1]) ? i : best, 0);
  if (seekClearance && row.clearance.m > 4) {
    let spare = -Infinity;
    for (let i = 1; i < points.length - 1; i++) {
      const d = points[i][2], edge = Math.min(d, length - d);
      if (edge < 12) continue;
      const available = Math.min(lo + slope * d, hi + slope * (length - d)) - surface[i].surface;
      if (available < 4.30 || available <= spare) continue;
      spare = available;
      pinned = i;
    }
  }
  const minimum = () => points.map(([, , d], i) => {
    if (i === 0) return lo;
    if (i === points.length - 1) return hi;
    const edge = Math.min(d, length - d), { surface: ground, wet, original, underpass } = surface[i];
    const straight = lo + (hi - lo) * d / length;
    const blend = Math.min(1, edge / 8);
    const preserveWater = wet && edge >= waterBankReach && original - ground >= 4 ? Math.min(original - ground, 4.5) : 0;
    const mainClearance = i === peak && edge >= 9 ? Math.min(row.clearance.m, 4.25) : 0;
    const clearance = Math.max(wet ? 0.95 : 0.38, preserveWater, mainClearance);
    const safePassage = Number.isFinite(underpass) ? Math.min(original, underpass + 4.5) : -Infinity;
    const pinnedClearance = pinned !== undefined && Math.abs(d - points[pinned][2]) <= (clearanceAt?.[2] ?? 0)
      ? ground + 4.28 : -Infinity;
    return Math.max(straight, straight + blend * (ground + clearance - straight), safePassage, pinnedClearance);
  });
  let floor = minimum(), initial = gradeEnvelope(floor, points, slope);
  const excess = [initial[0] - lo, initial.at(-1) - hi];
  if (excess.some(value => value > 0.03)) {
    const allowance = kind === 'path' ? 5 : 2.5;
    if ([first, last].some(({ continuation }, i) => excess[i] > 0.03 &&
        (!continuation || continuation.continuesBridge || excess[i] > allowance))) return {
      reason: 'Existing terrain conflicts with the abutments and the grade bound', excess,
    };
    lo = initial[0];
    hi = initial.at(-1);
    floor = minimum();
    initial = gradeEnvelope(floor, points, slope);
  }
  // Soften the vertices of the slope envelope without digging into its
  // support surface. Preserve the two surveyed approach ties exactly.
  const smoothed = initial.map((h, i) => i <= 0 || i + 1 === initial.length ? h :
    Math.max(floor[i], (initial[i - 1] + 2 * h + initial[i + 1]) / 4));
  const heights = gradeEnvelope(smoothed, points, slope);
  heights[0] = lo;
  heights[heights.length - 1] = hi;
  const approaches = [];
  for (const [join, h] of [[first, lo], [last, hi]]) {
    const next = join.continuation;
    if (!next || Math.abs(h - next.h) < 0.02) continue;
    if (next.continuesBridge) return { reason: 'Continues another elevated span' };
    const lift = h - next.h;
    approaches.push({ id: next.id, x: join.e, y: join.n, lift,
      reach: Math.round(Math.max(kind === 'path' ? 18 : 32, Math.abs(lift) * 1.5 / optimum)) });
  }
  const peakClearance = Math.max(...heights.map((height, i) => height - surface[i].surface));
  return { points: points.map(([e, n], i) => [e, n, Math.round(1000 * heights[i]) / 1000]), approaches, slope, peakClearance };
}

if (import.meta.main) {
  const [inventoryFile, screenFile, rankFile, output] = process.argv.slice(2);
  const inventory = JSON.parse(readFileSync(inventoryFile, 'utf8'));
  const screen = JSON.parse(readFileSync(screenFile, 'utf8'));
  const candidates = JSON.parse(readFileSync(rankFile, 'utf8'));
  const site = (zone, id) => `${zone}/${id}`;
  const sources = new Map(inventory.ways.map(row => [site(row.zone, row.id), row]));
  const rows = new Map(screen.rows.map(row => [site(row.zone, row.id), row]));
  const plans = [];
  const wheelDeviations = [697200155, 832305616, 923351424];
  const selected = candidates.slice(0, 40).concat(candidates.filter(r => wheelDeviations.includes(r.id)));
  for (const rank of selected) {
    if (rank.landmark || rank.id === 447493944) continue;
    const key = site(rank.zone, rank.id);
    const plan = planBridgeGrade(rows.get(key), sources.get(key));
    console.log(rank.id, rank.defect, rank.magnitude.toFixed(2), rank.name, plan.reason || `${plan.points.length} samples`,
      plan.excess || plan.approaches);
    if (plan.points) plans.push({ id: rank.id, zone: rank.zone, kind: rank.defect, ...plan });
  }
  if (output.endsWith('.js')) {
    const sites = plans.map(({ id, zone, points, approaches }) => {
      const bounds = [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])),
        Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))];
      const compact = p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000, p[2]];
      const lines = points.map(p => JSON.stringify(compact(p)));
      const groups = [];
      for (let i = 0; i < lines.length; i += 4) groups.push('      ' + lines.slice(i, i + 4).join(', ') + ',');
      return `  { zone: ${zone}, id: ${id}, bounds: ${JSON.stringify(bounds)},\n    points: [\n${groups.join('\n')}\n    ], approaches: ${JSON.stringify(approaches)} },`;
    });
    writeFileSync(output, '// OSM contributors, ODbL. Deterministic v10 deck and approach profiles.\n' +
      '// Generated by test/ground/bridge-contact-plan.mjs. Heights are absolute metres.\n' +
      `export const surveyedBridgeRepairs = [\n${sites.join('\n')}\n];\n`);
  } else writeFileSync(output, JSON.stringify(plans));
}
