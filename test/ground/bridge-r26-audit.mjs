import { readFileSync, writeFileSync } from 'node:fs';
import { RF } from '../../shared/enums.js';
import { bridgeSpanGrades } from '../../client/ground/bridge-span-grade-data.js';
import { spanAxis, spanStation } from '../../client/ground/bridge-span-grade.js';
import { waterfrontDecks } from '../../client/ground/decks.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { readBridgeTile, tilesForBridge } from './bridge-contact-screen.mjs';
import { withArchivedRevision } from '../shared/paired-timing.mjs';

const master = '4add0f9';
const table = new Set(bridgeSpanGrades.map(([zone, id]) => `${zone}/${id}`));
const highways = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential',
  'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link']);
const step = 2, member = ({ zone, id }) => `${zone}/${id}`;
const cell = 64;

function direction({ tags, highway }) {
  if (tags.oneway === '-1') return -1;
  if (['yes', '1', 'true'].includes(tags.oneway) ||
      tags.oneway === undefined && (highway === 'motorway' || highway === 'motorway_link')) return 1;
  return 0;
}

function matchingReference(a, b) {
  const normalize = value => String(value ?? '').toUpperCase().replace(/\s/g, '').split(';');
  if (a.tags.ref && b.tags.ref) return normalize(a.tags.ref).some(value => normalize(b.tags.ref).includes(value));
  if (a.tags.name && b.tags.name) return a.tags.name === b.tags.name;
  return true;
}

function sourceSegments(row) {
  const { points, stations } = row.axis;
  const segments = [];
  for (let i = 1; i < points.length; i++) {
    const [e, n] = points[i - 1], [ex, ny] = points[i], length = stations[i] - stations[i - 1];
    if (length < 0.02) continue;
    segments.push({ e, n, dx: (ex - e) / length, dy: (ny - n) / length, endE: ex, endN: ny,
      station: stations[i - 1], length, row });
  }
  return segments;
}

export function pairSpans(rows) {
  const sides = rows.filter(row => highways.has(row.highway) && direction(row));
  const bins = new Map(), candidates = new Map();
  const cellKey = (zone, x, y) => `${zone}/${x}/${y}`;
  for (const row of sides) {
    for (const s of sourceSegments(row)) {
      for (let x = Math.floor(Math.min(s.e, s.endE) / cell); x <= Math.floor(Math.max(s.e, s.endE) / cell); x++) {
        for (let y = Math.floor(Math.min(s.n, s.endN) / cell); y <= Math.floor(Math.max(s.n, s.endN) / cell); y++) {
          const bin = cellKey(row.zone, x, y);
          if (!bins.has(bin)) bins.set(bin, []);
          bins.get(bin).push(s);
        }
      }
    }
  }
  const maximumSeparation = 48;
  for (const row of sides.filter(row => table.has(member(row)))) {
    const paired = new Map();
    for (const s of sourceSegments(row)) {
      const count = Math.ceil(s.length / step);
      for (let i = 0; i < count; i++) {
        const run = s.length / count, d = (i + 0.5) * run;
        const e = s.e + s.dx * d, n = s.n + s.dy * d;
        const i0 = Math.floor((e - maximumSeparation) / cell), i1 = Math.floor((e + maximumSeparation) / cell);
        const j0 = Math.floor((n - maximumSeparation) / cell), j1 = Math.floor((n + maximumSeparation) / cell);
        let best;
        for (let x = i0; x <= i1; x++) for (let y = j0; y <= j1; y++) {
          for (const t of bins.get(cellKey(row.zone, x, y)) ?? []) {
            const other = t.row;
            if (other.id === row.id || other.highway !== row.highway ||
                (other.tags.layer ?? '0') !== (row.tags.layer ?? '0') || !matchingReference(row, other)) continue;
            const dot = (s.dx * t.dx + s.dy * t.dy) * direction(row) * direction(other);
            if (dot > -0.965) continue;
            const along = (e - t.e) * t.dx + (n - t.n) * t.dy;
            if (along < 0 || along > t.length) continue;
            const ex = t.e + t.dx * along, ny = t.n + t.dy * along, gap = Math.hypot(e - ex, n - ny);
            if (gap < 2.8 || gap > maximumSeparation || (best && gap >= best.gap)) continue;
            best = { other, gap, run, a: s.station + d, b: t.station + along, e, n, ex, ny };
          }
        }
        if (!best) continue;
        const id = best.other.id;
        if (!paired.has(id)) paired.set(id, { row, other: best.other, span: 0, samples: [] });
        const match = paired.get(id);
        match.span += run;
        match.samples.push(best);
      }
    }
    for (const match of paired.values()) {
      const { row: a, other: b, span } = match, short = Math.min(a.length, b.length);
      if (span < Math.min(42, Math.max(2, short * 0.55)) || span < short * 0.28 || match.samples.length < 2) continue;
      const k = `${a.zone}/${Math.min(a.id, b.id)}/${Math.max(a.id, b.id)}`;
      if (!candidates.has(k) || candidates.get(k).span < span) candidates.set(k, match);
    }
  }
  return candidates;
}

function makeProfile(row, tile, road, output) {
  const { originX, originY } = tile;
  for (let i = 0; i < road.z.length; i++) {
    const e = originX + road.pts[2 * i], n = originY + road.pts[2 * i + 1], h = road.z[i];
    output.push([spanStation(row.axis, e, n), h, e, n]);
  }
}

function sorted(points) {
  points.sort((a, b) => a[0] - b[0]);
  return points.filter((p, i) => i === 0 || p[0] - points[i - 1][0] > 0.0005);
}

export function heightAt(points, s) {
  if (!points?.length || s < points[0][0] - 0.06 || s > points.at(-1)[0] + 0.06) return;
  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) {
    const middle = (lo + hi) >> 1;
    if (points[middle][0] < s) lo = middle;
    else hi = middle;
  }
  const a = points[lo], b = points[hi], fraction = b[0] > a[0] ?
    Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0]))) : 0;
  return a[1] + fraction * (b[1] - a[1]);
}

function sampleTop(points, station) {
  let start = 1;
  while (start < points.length - 1 && points[start][0] < station) start++;
  const a = points[start - 1], b = points[start], t = (station - a[0]) / (b[0] - a[0]);
  return [a[2] + t * (b[2] - a[2]), a[3] + t * (b[3] - a[3])];
}

function compare(row) {
  let highest;
  for (const points of [row.master, row.current]) {
    for (const [s] of points) {
      const original = heightAt(row.master, s), current = heightAt(row.current, s);
      if (!Number.isFinite(original + current)) continue;
      const m = Math.abs(current - original);
      if (!highest || m > highest.m) {
        const [e, n] = sampleTop(row.current, Math.max(row.current[0][0], Math.min(s, row.current.at(-1)[0])));
        highest = { m, e, n, station: s, masterM: original, candidateM: current };
      }
    }
  }
  return highest;
}

function twinComparison({ row, other, samples, span }) {
  let before, after, burden;
  for (const p of samples) {
    const left = heightAt(row.current, p.a), right = heightAt(other.current, p.b);
    const a = heightAt(row.master, p.a), b = heightAt(other.master, p.b);
    if (!Number.isFinite(left + right + a + b)) continue;
    const data = { e: p.e, n: p.n, otherE: p.ex, otherN: p.ny,
      levelsM: [left, right], masterLevelsM: [a, b], station: p.a, otherStation: p.b, separationM: p.gap };
    const baseline = Math.abs(a - b), difference = Math.abs(left - right), worsening = difference - baseline;
    if (!before || baseline > before.m) before = { m: baseline, ...data };
    if (!after || difference > after.m) after = { m: difference, ...data };
    if (!burden || worsening > burden.m) burden = { m: worsening, ...data };
  }
  return { zone: row.zone, ids: [row.id, other.id], names: [row.name, other.name], highway: row.highway,
    layers: [row.tags.layer, other.tags.layer], overlapMeters: span, before, after, burden };
}

async function audit(inventory, archive, mode) {
  const baseline = await import(new URL('client/ground/decks.js', archive));
  const oldCoast = await import(new URL('client/ground/coast-source.js', archive));
  const rows = inventory.ways.map(row => ({ ...row, axis: spanAxis(row.pts) }));
  const any = new Map(rows.map(row => [member(row), row]));
  const pairs = pairSpans(rows);
  const wanted = new Set(table);
  for (const { row, other } of pairs.values()) {
    wanted.add(member(row));
    wanted.add(member(other));
  }
  for (const { zone, id } of rows) if (wanted.has(`${zone}/${id}`)) {
    const row = any.get(`${zone}/${id}`);
    row.master = [];
    row.current = [];
  }
  const byTile = new Map();
  for (const row of rows.filter(r => r.master)) for (const key of tilesForBridge(row.zone, row.pts)) {
    if (!byTile.has(key)) byTile.set(key, new Map());
    byTile.get(key).set(row.id, row);
  }
  let checked = 0;
  for (const [key, owners] of byTile) {
    const tile = readBridgeTile('data/tiles-v10', key);
    if (!tile) continue;
    await prepareCoast(tile);
    await oldCoast.prepareCoast(tile);
    const native = baseline.waterfrontDecks(tile).roads, active = waterfrontDecks(tile).roads;
    for (const way of tile.roads) {
      const row = owners.get(way.id);
      if (!row || !(way.flags & RF.BRIDGE) || way.flags & RF.TUNNEL) continue;
      makeProfile(row, tile, native.get(way) ?? way, row.master);
      makeProfile(row, tile, active.get(way) ?? way, row.current);
    }
    if (++checked % 500 === 0) console.log({ mode, checked, total: byTile.size });
  }
  for (const row of rows.filter(r => r.master)) {
    row.master = sorted(row.master);
    row.current = sorted(row.current);
  }
  const spans = [...table].map(k => {
    const row = any.get(k);
    if (!row) return { key: k, missing: 'source' };
    const { zone, id, name, highway, railway, length } = row;
    return { zone, id, name, highway, railway, length, samples: row.current.length,
      max: compare(row), terminalM: [row.master[0]?.[1], row.master.at(-1)?.[1], row.current[0]?.[1], row.current.at(-1)?.[1]] };
  });
  const measurements = [...pairs.values()].map(twinComparison).filter(pair => pair.after);
  return { master, mode, checked, spans, pairs: measurements };
}

if (import.meta.main) {
  const [inventory, output, mode = 'candidate'] = process.argv.slice(2);
  const input = JSON.parse(readFileSync(inventory, 'utf8'));
  const report = await withArchivedRevision(master, 'pt-w354-r26-master-', base => audit(input, base, mode));
  writeFileSync(output, JSON.stringify(report) + '\n');
  console.log({ decks: report.spans.length, missing: report.spans.filter(row => !row.max).length,
    heightChanges: report.spans.filter(row => row.max?.m > 3).length,
    pairs: report.pairs.length, twinsOverOneMetre: report.pairs.filter(row => row.after.m > 1).length });
}
