import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { ROAD, RF, TILE_SIZE } from '../../shared/enums.js';

if (import.meta.main) {
  const table = new URL('../../client/ground/bridge-abutment-r22-data.js', import.meta.url).href;
  registerHooks({ load(url, context, next) {
    if (url === table) return { format: 'module', source: 'export const corridorRepairs = [];', shortCircuit: true };
    return next(url, context);
  } });
}
const { bridgeForLine } = await import('../../client/landmarks/bridge-decks.js');
const { bridgeTrafficProfile } = await import('../../client/landmarks/bridge-line-profile.js');
const { hasBridgeGradeRepair } = await import('../../client/ground/bridge-grade-repair.js');
const { profiledBridgeRoad } = await import('../../client/ground/bridge-roads.js');
const { readBridgeTile, surfaceBelow } = await import('./bridge-contact-screen.mjs');

const str = ({ zone, id }) => `${zone}/${id}`;
const cell = TILE_SIZE[0];
const keyAt = (e, n) => `${Math.round(e * 100)}/${Math.round(n * 100)}`;
const mode = cls => cls >= ROAD.RAIL ? 'rail' : cls === ROAD.CYCLEWAY ? 'cycle' :
  cls === ROAD.FOOTWAY || cls === ROAD.PATH || cls === ROAD.STEPS || cls === ROAD.PEDESTRIAN ? 'foot' : 'road';
const limits = { rail: 0.045, cycle: 0.12, foot: 0.18, road: 0.14 };
// Shoulder intrusions confirmed in the transferred terrain buffer.
const shoulderCuts = new Set([143489073, 182566716, 194170636, 331408871]);
export const auditCohort = JSON.parse(readFileSync(new URL('./bridge-abutment-r21-results.json', import.meta.url))).cases
  .filter(row => row.afterStepM > 0.3);

function localNetwork(root, zone, feature, kind) {
  const tiles = new Map(), nodes = new Map();
  const xs = feature.pts.map(p => p[0]), ys = feature.pts.map(p => p[1]);
  function node(e, n) {
    const key = keyAt(e, n);
    if (!nodes.has(key)) nodes.set(key, { e, n, edges: [] });
    return nodes.get(key);
  }
  const margin = 300;
  for (let x = Math.floor((Math.min(...xs) - margin) / cell); x <= Math.floor((Math.max(...xs) + margin) / cell); x++) {
    for (let y = Math.floor((Math.min(...ys) - margin) / cell); y <= Math.floor((Math.max(...ys) + margin) / cell); y++) {
      const tile = readBridgeTile(root, `${zone}/${x}/${y}`);
      if (!tile) continue;
      tiles.set(`${x}/${y}`, { tile, surface: surfaceBelow(tile) });
      for (const raw of tile.roads) {
        if (raw.cls > ROAD.SUBWAY) continue;
        const road = profiledBridgeRoad(tile, raw)?.road ?? raw;
        const locked = Boolean(road.flags & RF.TUNNEL || hasBridgeGradeRepair(zone, road.id) ||
          bridgeForLine(zone, road.id) || bridgeTrafficProfile(zone, road.id));
        const { pts, z } = road;
        for (let i = 1; i < z.length; i++) {
          const a = node(tile.originX + pts[2 * i - 2], tile.originY + pts[2 * i - 1]);
          const b = node(tile.originX + pts[2 * i], tile.originY + pts[2 * i + 1]);
          const length = Math.hypot(b.e - a.e, b.n - a.n);
          if (length < 0.035 || a.edges.some(edge => edge.id === road.id && edge.to === b)) continue;
          const attrs = { id: road.id, kind: mode(road.cls), layer: road.layer, flags: road.flags,
            width: road.width, length, locked, primary: mode(road.cls) === kind };
          a.edges.push({ ...attrs, to: b, h: z[i - 1], end: z[i] });
          b.edges.push({ ...attrs, to: a, h: z[i], end: z[i - 1] });
        }
      }
    }
  }
  return { nodes, tiles };
}

function pathFor(network, row, feature, reach) {
  const start = network.nodes.get(keyAt(...feature.pts[0]));
  const end = network.nodes.get(keyAt(...feature.pts.at(-1)));
  if (!start || !end) return;
  const deck = [];
  let node = start, prior;
  while (node !== end && deck.length < 5000) {
    const next = node.edges.filter(edge => edge.id === row.id && edge.to !== prior);
    if (next.length !== 1) return;
    deck.push({ from: node, edge: next[0] });
    prior = node;
    node = next[0].to;
  }
  if (node !== end || !deck.length) return;
  function bank(from, exclude, join) {
    const edges = [];
    let distance = 0, prior = exclude;
    let choices = from.edges.filter(e => e.to !== prior && e.primary && !(e.flags & RF.TUNNEL));
    if (!join?.continuation || !choices.some(edge => edge.id === join.continuation.id)) return;
    if (choices.length > 1 || from.edges.some(edge => !edge.primary && edge.layer === choices[0].layer &&
        !(edge.flags & RF.TUNNEL))) {
      // The bank is already a junction. Freeze it if all outgoing paths
      // agree on the level. Extend only through an unambiguous through way.
      if (choices.every(edge => Math.abs(edge.h - join.continuation.h) < 0.035)) {
        return { edges, height: join.continuation.h };
      }
      return;
    }
    while (choices.length === 1 && distance < reach) {
      const [edge] = choices;
      // Reaching an existing profile or another span makes its entry an
      // immutable tie. Crossing it would require fitting both structures.
      if (edge.locked || edge.flags & RF.BRIDGE) break;
      edges.push({ from, edge });
      distance += edge.length;
      prior = from;
      from = edge.to;
      choices = from.edges.filter(e => e.to !== prior && e.primary && !(e.flags & RF.TUNNEL));
      if (from.edges.some(e => !e.primary && e.layer === edge.layer && !(e.flags & RF.TUNNEL))) break;
    }
    if (!edges.length) return { edges, height: join.continuation.h };
    const height = edges.at(-1).edge.end;
    const sameLevel = from.edges.filter(e => e.to !== prior && e.primary && e.layer === edges.at(-1).edge.layer);
    if (sameLevel.some(other => Math.abs(other.h - height) > 0.3)) return;
    return { edges, height };
  }
  const firstJoin = row.joins.find(j => Math.hypot(j.e - start.e, j.n - start.n) < 0.04 && j.continuation);
  const lastJoin = row.joins.find(j => Math.hypot(j.e - end.e, j.n - end.n) < 0.04 && j.continuation);
  const first = bank(start, deck[0].edge.to, firstJoin);
  const last = bank(end, deck.at(-1).from, lastJoin);
  if (!first || !last) return;
  const reversed = first.edges.reverse().map(({ from, edge }) =>
    ({ from: edge.to, edge: { ...edge, to: from, h: edge.end, end: edge.h } }));
  return { edges: reversed.concat(deck, last.edges), lo: first.height, hi: last.height };
}

function samplesFor(network, path, id, slope) {
  const points = [];
  let distance = 0;
  const selected = new Set(path.edges.map(({ edge }) => edge.id));
  const deck = path.edges.filter(({ edge }) => edge.id === id);
  const banks = [deck[0].from, deck.at(-1).edge.to];
  for (const { from, edge } of path.edges) {
    const { to, length } = edge;
    const count = Math.ceil(length / 3);
    for (let i = 0; i < count; i++) {
      const t = i / count, e = from.e + (to.e - from.e) * t, n = from.n + (to.n - from.n) * t;
      const piece = network.tiles.get(`${Math.floor(e / cell)}/${Math.floor(n / cell)}`);
      if (!piece) return;
      const { tile, surface } = piece;
      const x = e - tile.originX, y = n - tile.originY;
      const below = surface(x, y), baked = edge.h + (edge.end - edge.h) * t;
      let under = -Infinity, protectedGround = false;
      if (edge.id === id) for (const road of tile.roads) {
        if (selected.has(road.id) || road.cls > ROAD.SUBWAY || road.flags & RF.TUNNEL) continue;
        const { pts, z } = road;
        for (let j = 1; j < z.length; j++) {
          const a = 2 * j - 2, dx = pts[a + 2] - pts[a], dy = pts[a + 3] - pts[a + 1];
          const span = dx * dx + dy * dy;
          if (span < 0.001) continue;
          const px = x - pts[a], py = y - pts[a + 1];
          const u = Math.max(0, Math.min(1, (px * dx + py * dy) / span));
          const gap = Math.hypot(px - dx * u, py - dy * u);
          if (gap > Math.min(13, (road.width + edge.width) / 2 + 3)) continue;
          const h = z[j - 1] + (z[j] - z[j - 1]) * u;
          if (Math.abs(h - below.ground) < 1.25) protectedGround = true;
          const connected = [from, to, ...banks].some(node => Math.hypot(node.e - e, node.n - n) < 14 &&
            node.edges.some(edge => edge.id === road.id));
          const ux = to.e - from.e, uy = to.n - from.n;
          const determinant = ux * dy - uy * dx;
          if (!connected && gap <= Math.min(8, road.width * 0.5 + 0.8) &&
              Math.abs(determinant) > 0.65 * length * Math.sqrt(span)) {
            const rx = pts[a] + tile.originX - from.e, ry = pts[a + 1] + tile.originY - from.n;
            const onDeck = (rx * dy - ry * dx) / determinant, lower = (rx * uy - ry * ux) / determinant;
            if (onDeck >= -0.02 && onDeck <= 1.02 && lower >= -0.02 && lower <= 1.02) {
              const crossing = z[j - 1] + (z[j] - z[j - 1]) * lower;
              const bridgeZ = edge.h + (edge.end - edge.h) * onDeck;
              if (bridgeZ - crossing >= 4 && Math.abs(t - onDeck) <= 0.5 / count + 1e-6) {
                under = Math.max(under, Math.min(bridgeZ, crossing + 4.5) + Math.abs(t - onDeck) * length * slope);
              }
            }
          }
        }
      }
      points.push({ e, n, distance: distance + length * t, id: edge.id, width: edge.width,
        baked, ...below, under, protectedGround });
    }
    distance += length;
  }
  const { to, id: lastId, width } = path.edges.at(-1).edge;
  points.push({ e: to.e, n: to.n, distance, id: lastId, width, baked: path.hi });
  return points;
}

function boundedHeights(points, low, high, slope, take) {
  const out = Array.from(low);
  for (let i = 1; i < points.length; i++) {
    out[i] = Math.max(out[i], out[i - 1] - slope * (points[i].distance - points[i - 1].distance));
  }
  for (let i = points.length - 2; i >= 0; i--) {
    out[i] = Math.max(out[i], out[i + 1] - slope * (points[i + 1].distance - points[i].distance));
  }
  if (out.some((h, i) => h > high[i] + 0.001)) return;
  const upper = Array.from(high);
  for (let i = 1; i < points.length; i++) {
    upper[i] = Math.min(upper[i], upper[i - 1] + slope * (points[i].distance - points[i - 1].distance));
  }
  for (let i = points.length - 2; i >= 0; i--) {
    upper[i] = Math.min(upper[i], upper[i + 1] + slope * (points[i + 1].distance - points[i].distance));
  }
  function walk(direction) {
    const values = out.slice(), start = direction > 0 ? 0 : points.length - 1;
    for (let i = start + direction; i >= 0 && i < points.length; i += direction) {
      const prev = i - direction, change = slope * Math.abs(points[i].distance - points[prev].distance);
      values[i] = Math.min(upper[i], values[prev] + change,
        Math.max(out[i], values[prev] - change, take(i)));
    }
    return values;
  }
  const left = walk(1), right = walk(-1);
  return left.map((h, i) => (h + right[i]) * 0.5);
}

function fit(path, points, row, slope, cut, spanClearance, noteConflict) {
  const low = [], high = [];
  let peak = -1, clearanceScore = -Infinity, bestClearance = -Infinity;
  const last = points.at(-1).distance;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (i === 0 || i === points.length - 1) {
      low.push(i === 0 ? path.lo : path.hi);
      high.push(low.at(-1));
      continue;
    }
    const onDeck = p.id === row.id;
    const allowed = onDeck && p.protectedGround ? 0 : cut;
    const dx = Math.min(p.distance, last - p.distance);
    const bed = p.ground - Math.min(allowed, 0.10 * dx);
    const support = p.wet ? Math.max(bed, p.surface) + 0.23 : bed + (onDeck ? 0.2 : 0);
    low.push(Math.max(support, p.under));
    high.push(onDeck ? p.baked + 4 : p.ground + Math.min(4, dx * 0.14));
    const feasible = Math.min(path.lo + slope * p.distance, path.hi + slope * (last - p.distance), high.at(-1));
    const spare = feasible - p.surface;
    if (onDeck && dx >= 16) bestClearance = Math.max(bestClearance, spare);
    if (onDeck && dx >= 16 && spare >= spanClearance && spare > clearanceScore) {
      clearanceScore = spare;
      peak = i;
    }
  }
  if (row.clearance.m > 4) {
    if (peak < 0) {
      noteConflict({ type: 'span clearance', marginM: spanClearance - bestClearance, achievableM: bestClearance });
      return;
    }
    low[peak] = Math.max(low[peak], points[peak].surface + spanClearance);
  }
  const target = points.map((p, i) => i === 0 || i === points.length - 1 ? low[i] :
    Math.max(low[i], p.wet ? p.surface + 1 : p.ground + (p.id === row.id ? 0.3 : 0)));
  const heights = boundedHeights(points, low, high, slope, i => target[i]);
  if (!heights) {
    let worst;
    for (let i = 0; i < points.length; i++) {
      if (!Number.isFinite(high[i])) continue;
      for (let j = 0; j < points.length; j++) {
        const run = Math.abs(points[j].distance - points[i].distance);
        const margin = low[j] - run * slope - high[i];
        if (margin <= (worst?.marginM ?? 0.001)) continue;
        const witness = points[j];
        const at = points[i];
        const support = j === 0 || j === points.length - 1 ? 'outer tie'
          : j === peak ? 'span clearance'
          : low[j] === witness.under ? 'independent lower crossing'
          : witness.wet ? 'water surface' : witness.protectedGround ? 'protected terrain' : 'terrain';
        worst = { type: 'grade envelope', support, marginM: margin, runM: run,
          requiredAt: [witness.e, witness.n, low[j]], permittedAt: [at.e, at.n, high[i]] };
      }
    }
    if (worst) noteConflict(worst);
    return;
  }
  // Smooth the vertices without relaxing the slope or clearance constraints.
  const softened = heights.map((h, i) => i === 0 || i === heights.length - 1 ? h :
    (heights[i - 1] + 2 * h + heights[i + 1]) / 4);
  return boundedHeights(points, low, high, slope, i => softened[i]);
}

function records(zone, points, heights, owner, cut) {
  const groups = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const { id, width } = points[i], prior = groups.at(-1);
    const point = [points[i].e, points[i].n, heights[i]];
    if (prior?.id === id) prior.points.push(point);
    else {
      if (prior) prior.points.push(point);
      groups.push({ zone, id, points: [point], approachProfile: id !== owner, cut, half: Math.min(7, width * 0.5) });
    }
  }
  groups.at(-1).points.push([points.at(-1).e, points.at(-1).n, heights.at(-1)]);
  return groups;
}

export function planCorridor(row, feature, root = 'data/tiles-v10') {
  const kind = mode(row.cls), slope = limits[kind];
  const network = localNetwork(root, row.zone, feature, kind);
  let lastTies, tightest;
  const noteConflict = conflict => {
    if (conflict.marginM < (tightest?.marginM ?? Infinity)) tightest = conflict;
  };
  for (const cut of [0, 0.45, 0.8, 1.15, 1.75, 2.5]) for (const reach of [0, 24, 50, 90, 150, 240]) {
    const path = pathFor(network, row, feature, reach);
    if (!path) continue;
    const points = samplesFor(network, path, row.id, slope);
    if (!points) continue;
    const anchors = [points[0], points.at(-1)].map((p, i) => [p.e, p.n, i ? path.hi : path.lo]);
    lastTies = { anchors, distanceM: points.at(-1).distance, fixedTiesMeanGrade: Math.abs(path.hi - path.lo) / points.at(-1).distance };
    for (const clearance of [4.5, 4.32, 4.23, 4.12]) {
      const heights = fit(path, points, row, slope, cut, clearance, noteConflict);
      if (!heights) continue;
      return { profiles: records(row.zone, points, heights, row.id, cut), slope, ...lastTies };
    }
  }
  return lastTies
    ? { reason: 'No profile fits both anchors, the cut limit and the clearance envelope', conflict: tightest, slope, ...lastTies }
    : { reason: 'No single mapped continuation on both banks', slope };
}

function runtimeTable(groups) {
  return groups.map(({ points, ...row }) => {
    const fixed = points.map(p => p.map(n => Math.round(n * 1000) / 1000));
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const cut = shoulderCuts.has(row.id) ? Math.max(row.cut, 0.45) : row.cut;
    return { ...row, cut, sampleStep: 3, bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      points: fixed, approaches: [] };
  });
}

export function runPlan(inventory, baseline, root = 'data/tiles-v10') {
  const originals = new Map(inventory.ways.map(row => [str(row), row]));
  const wanted = new Map(baseline.rows.map(row => [str(row), row]));
  const used = new Set(), repairs = [], audit = [], railway = [];
  for (const candidate of auditCohort) {
    const row = wanted.get(str(candidate));
    const feature = originals.get(str(candidate));
    const trial = planCorridor(row, feature, root);
    if (candidate.services?.length) {
      railway.push({ id: row.id, zone: row.zone, name: row.name, services: candidate.services,
        joins: row.joins, ...trial });
      continue;
    }
    const record = { zone: row.zone, id: row.id, name: row.name, ...trial };
    if (trial.profiles?.some(profile => used.has(str(profile)))) record.reason = 'A neighbouring correction shares the same receiving way';
    audit.push(record);
    if (record.reason) continue;
    repairs.push(...trial.profiles);
    for (const profile of trial.profiles) used.add(str(profile));
  }
  return { audit, railway, table: runtimeTable(repairs) };
}

if (import.meta.main) {
  const [inventory, baseline, output] = process.argv.slice(2);
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  const result = runPlan(read(inventory), read(baseline));
  if (output.endsWith('.js')) {
    const lines = result.table.map(({ zone, id, bounds, points, approachProfile, cut, half, sampleStep }) => {
      const knots = [];
      for (let i = 0; i < points.length; i += 5) knots.push('      ' + points.slice(i, i + 5).map(p => JSON.stringify(p)).join(', ') + ',');
      return `  { zone: ${zone}, id: ${id}, bounds: ${JSON.stringify(bounds)},\n` +
        `    approachProfile: ${approachProfile}, cut: ${cut}, half: ${half}, sampleStep: ${sampleStep}, approaches: [],\n` +
        `    points: [\n${knots.join('\n')}\n    ] },`;
    });
    writeFileSync(output, '// OSM contributors, ODbL. Generated by bridge-r22-plan.mjs.\n' +
      `export const corridorRepairs = [\n${lines.join('\n')}\n];\n`);
  } else writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  for (const row of result.audit) console.log(row.id, row.reason ?? row.profiles.map(p => [p.id, p.points.length, p.cut]));
}
