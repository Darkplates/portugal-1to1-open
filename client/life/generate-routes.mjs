import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { l2CellOf, project } from '../../shared/geo.js';
import { openTerrainStore } from '../../pipeline/dem/terrain-store.js';
import { routeSpecs } from './route-specs.js';

const zone = 0;
const featuresDir = process.argv[2] ?? 'data/features';
const store = openTerrainStore(process.argv[3] ?? 'data/terrain');
const buckets = new Map(), profiles = new WeakMap();
const metres = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pointKey = (x, y) => Math.round(x * 100) + '/' + Math.round(y * 100);
const active = tag => Boolean(tag && !['no', 'false', '0'].includes(tag));
const isTunnel = ({ tags }) => active(tags.tunnel) || tags.location === 'underground';
const isTramStop = tags => tags.railway === 'tram_stop' ||
  (tags.public_transport === 'platform' && active(tags.tram));

function readBucket(x, y) {
  const key = x + '/' + y;
  if (buckets.has(key)) return buckets.get(key);
  let lines;
  try { lines = gunzipSync(readFileSync(`${featuresDir}/${zone}/${x}_${y}.ndjson.gz`)).toString().split('\n'); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    lines = [];
  }
  const records = [];
  for (const line of lines) {
    if (!line.includes('"railway"') && !line.includes('"tram"') && !line.includes('"waterway"')) continue;
    const record = JSON.parse(line);
    if ((record.t === 'l' && (record.tags.railway || record.tags.waterway || active(record.tags.tram))) ||
        (record.t === 'p' && (isTramStop(record.tags) || ['station', 'halt'].includes(record.tags.railway)))) {
      records.push(record);
    }
  }
  buckets.set(key, records);
  return records;
}

function routeSource(anchors, spec) {
  const records = new Map();
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1], b = anchors[i];
    const pad = Math.max(1300, Math.min(20_000, metres(a, b) * 0.28));
    const [x0, y0] = l2CellOf(Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad);
    const [x1, y1] = l2CellOf(Math.max(a[0], b[0]) + pad, Math.max(a[1], b[1]) + pad);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (const record of readBucket(x, y)) records.set(record.t + record.id, record);
      }
    }
  }
  const nodes = new Map(), stops = [];
  function node(x, y) {
    const key = pointKey(x, y);
    if (!nodes.has(key)) nodes.set(key, { xy: [x, y], exits: [] });
    return nodes.get(key);
  }
  for (const record of records.values()) {
    const { tags } = record;
    if (record.t === 'p') {
      if (spec.track === 'tram' ? isTramStop(tags) : tags.railway === 'station' || tags.railway === 'halt') {
        stops.push([record.x, record.y, tags.name ?? '']);
      }
      continue;
    }
    const embeddedTram = spec.track === 'tram' && !spec.railsOnly && tags.highway && active(tags.tram);
    if (!(tags.railway === spec.track || embeddedTram) ||
      (spec.name && tags.name !== spec.name) || active(tags.disused) || active(tags.abandoned) ||
      (['siding', 'spur', 'yard', 'crossover'].includes(tags.service) && !spec.switchTracks?.includes(record.id)) ||
      (spec.track === 'light_rail' && tags.operator !== 'Metro do Porto')) continue;
    const points = record.pts;
    let distance = 0;
    const profile = [];
    profiles.set(record, profile);
    const forward = spec.track !== 'tram' || tags.oneway !== '-1';
    const reverse = spec.track !== 'tram' || !['yes', '1', 'true'].includes(tags.oneway);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], length = metres(a, b);
      if (length < 0.01) continue;
      const intervals = Math.ceil(length / 36);
      let from = node(...a);
      for (let j = 1; j <= intervals; j++) {
        const t = j / intervals;
        const to = node(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
        const s0 = distance + (j - 1) * length / intervals, s1 = distance + t * length;
        const cost = length / intervals * (embeddedTram && tags.railway !== 'tram' ? 1.65 : 1);
        if (forward) from.exits.push({ from, to, record, s0, s1, cost });
        if (reverse) to.exits.push({ from: to, to: from, record, s0: s1, s1: s0,
          cost: cost * (spec.track === 'funicular' ? 1 : 1.07) });
        from = to;
      }
      distance += length;
    }
    profile.push(distance);
  }
  return { nodes: [...nodes.values()], stops };
}

class Heap {
  entries = [];

  push(entry) {
    let i = this.entries.length;
    this.entries.push(entry);
    while (i > 0) {
      const p = (i - 1) >>> 1;
      if (this.entries[p].score <= entry.score) break;
      this.entries[i] = this.entries[p];
      i = p;
    }
    this.entries[i] = entry;
  }

  pop() {
    const first = this.entries[0], last = this.entries.pop();
    if (!this.entries.length) return first;
    let i = 0;
    while (i * 2 + 1 < this.entries.length) {
      let child = i * 2 + 1;
      if (this.entries[child + 1]?.score < this.entries[child].score) child++;
      if (this.entries[child].score >= last.score) break;
      this.entries[i] = this.entries[child];
      i = child;
    }
    this.entries[i] = last;
    return first;
  }
}

function candidates(nodes, anchor, maxDistance) {
  const ranked = [];
  for (const node of nodes) {
    const distance = metres(node.xy, anchor);
    if (distance <= maxDistance) ranked.push({ node, distance });
  }
  ranked.sort((a, b) => a.distance - b.distance);
  return ranked.slice(0, 20).filter(candidate => candidate.distance <= ranked[0].distance + 45);
}

function solve(source, anchors, spec) {
  const tolerance = spec.track === 'rail' || spec.track === 'narrow_gauge' || spec.track === 'light_rail' ? 900 : 120;
  const sets = anchors.map(anchor => candidates(source.nodes, anchor, tolerance));
  let reached = sets[0].map(({ node, distance }) => ({ node, cost: distance * 5 }));
  const loopStart = spec.loop && reached[0]?.node;
  if (loopStart) reached = reached.slice(0, 1);
  for (let i = 1; i < anchors.length; i++) {
    const goals = new Map(sets[i].filter(({ node }) => !loopStart || i !== anchors.length - 1 ||
      node === loopStart).map(({ node, distance }) => [node, distance * 8]));
    const frontier = new Heap(), best = new Map();
    const direct = metres(anchors[i - 1], anchors[i]);
    const limit = (reached[0]?.cost ?? 0) + Math.max(500, direct * 2 + 500);
    for (const entry of reached) {
      best.set(entry.node, entry.cost);
      frontier.push({ ...entry, score: entry.cost + metres(entry.node.xy, anchors[i]) });
    }
    reached = [];
    let bestGoal = Infinity;
    while (frontier.entries.length && reached.length < goals.size) {
      const current = frontier.pop();
      if (current.score > Math.min(limit, bestGoal + Math.max(480, direct * 0.03))) break;
      if (current.cost !== best.get(current.node)) continue;
      if (goals.has(current.node)) {
        const cost = current.cost + goals.get(current.node);
        bestGoal = Math.min(bestGoal, cost);
        reached.push({ ...current, cost });
      }
      for (const edge of current.node.exits) {
        const cost = current.cost + edge.cost;
        if (cost >= (best.get(edge.to) ?? Infinity)) continue;
        best.set(edge.to, cost);
        frontier.push({ node: edge.to, cost, score: cost + metres(edge.to.xy, anchors[i]),
          previous: current, edge });
      }
    }
    if (!reached.length) throw new Error(`${spec.id}: no track at leg ${i} (${i - 1} -> ${i}), ${sets[i - 1].length}/${sets[i].length} candidates, ${Math.round(direct)} m`);
    reached.sort((a, b) => a.cost - b.cost);
  }
  const edges = [];
  for (let entry = reached[0]; entry.edge; entry = entry.previous) edges.push(entry.edge);
  return edges.reverse();
}

function trackHeight(edge, xyz, distance) {
  const record = edge.record, profile = profiles.get(record);
  const ground = (x, y) => store.sample(zone, x, y, 'open');
  if (active(record.tags.bridge)) {
    if (record.tags.name === 'Ponte Luiz I') return 62.5;
    if (record.tags.name === 'Ponte 25 de Abril') return 64;
    if (profile.length === 1) {
      const a = record.pts[0], b = record.pts.at(-1);
      const start = store.sample(zone, ...a, 'dsm'), end = store.sample(zone, ...b, 'dsm');
      profile.push(start, end);
    }
    const t = distance / profile[0];
    return Math.max(store.sampleWater(zone, ...xyz) ? 5 : ground(...xyz), profile[1] * (1 - t) + profile[2] * t);
  }
  const smoothed = ground(...xyz);
  const dsm = store.sample(zone, ...xyz, 'dsm');
  return specIsStreet(record) ? Math.min(dsm, smoothed + 1.2) : Math.min(dsm, smoothed + 2.4);
}

const specIsStreet = record => record.tags.railway === 'tram' || record.tags.railway === 'funicular' ||
  active(record.tags.tram);

function findStops(points, sourceStops, spec) {
  if (!spec.dwell || points.length < 2) return [];
  let distance = 0;
  const grid = new Map(), found = new Map();
  const cell = 48;
  for (const stop of sourceStops) {
    const key = Math.floor(stop[0] / cell) + '/' + Math.floor(stop[1] / cell);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(stop);
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], length = metres(a, b), hidden = a[3];
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (const stop of grid.get((Math.floor(a[0] / cell) + x) + '/' + (Math.floor(a[1] / cell) + y)) ?? []) {
          const t = Math.max(0, Math.min(1, ((stop[0] - a[0]) * (b[0] - a[0]) +
            (stop[1] - a[1]) * (b[1] - a[1])) / length ** 2));
          const delta = Math.hypot(a[0] + (b[0] - a[0]) * t - stop[0], a[1] + (b[1] - a[1]) * t - stop[1]);
          if (delta <= (spec.track === 'tram' ? 10 : 32) && delta < (found.get(stop)?.delta ?? Infinity)) {
            found.set(stop, { delta, d: distance + length * t, name: stop[2], hidden });
          }
        }
      }
    }
    distance += length;
  }
  const stops = [];
  const minSpacing = spec.track === 'tram' ? 52 : 140;
  for (const stop of [...found.values()].sort((a, b) => a.d - b.d)) {
    if (stop.d < 8 || stop.d > distance - 8) continue;
    if (spec.model === 'alfa' && !/oriente|santarém|entroncamento|coimbra|aveiro|gaia|campanhã|apolónia|pragal|pinhal novo|entrecampos|albufeira|loulé|faro|tunes/i.test(stop.name)) continue;
    const last = stops.at(-1);
    if (last && stop.d - last.d < minSpacing) {
      if (stop.delta < last.delta) stops[stops.length - 1] = stop;
    } else if (last && stop.name && stop.name === last.name && stop.d - last.d < 130) {
      if (stop.delta < last.delta) stops[stops.length - 1] = stop;
    } else {
      stops.push(stop);
    }
  }
  return stops.map(({ d, name }) => [Math.round(d * 10) / 10, name]);
}

function packed(points) {
  const bytes = [], previous = [0, 0, 0];
  for (const point of points) {
    for (let col = 0; col < 3; col++) {
      const value = Math.round(point[col] * 100), delta = value - previous[col];
      previous[col] = value;
      let code = (delta << 1 ^ delta >> 31) >>> 0;
      while (code >= 128) { bytes.push((code & 127) | 128); code >>>= 7; }
      bytes.push(code);
    }
    bytes.push(Number(point[3]));
  }
  return Buffer.from(bytes).toString('base64');
}

function railDirection(source, anchors, spec) {
  const edges = solve(source, anchors, spec);
  if (!edges.length) throw new Error(`${spec.id}: empty track`);
  const points = edges.map(edge => [...edge.from.xy, trackHeight(edge, edge.from.xy, edge.s0), Number(isTunnel(edge.record))]);
  const last = edges.at(-1);
  points.push([...last.to.xy, trackHeight(last, last.to.xy, last.s1), Number(isTunnel(last.record))]);
  const stops = findStops(points, source.stops, spec);
  const total = points.reduce((sum, p, i) => sum + (i ? metres(p, points[i - 1]) : 0), 0);
  return { packed: packed(points), stops, vertices: points.length, metres: Math.round(total),
    guides: [...new Set(edges.map(edge => edge.record.id))] };
}

function waterDirection(anchors, spec, reverse) {
  let distance = 0;
  const path = reverse ? [...anchors].reverse() : anchors;
  const points = path.map(p => [...p, 0.12, 0]), stops = [];
  for (let i = 1; i < path.length; i++) {
    distance += metres(path[i - 1], path[i]);
    if (spec.portCalls?.includes(reverse ? path.length - 1 - i : i)) stops.push([Math.round(distance), 'Porto Brandão']);
  }
  return { packed: packed(points), stops, vertices: points.length, metres: Math.round(distance), guides: [] };
}

function waterWaypoints(spec, anchors) {
  if (!spec.waterWays) return anchors;
  const [x, y] = l2CellOf(...anchors[0]);
  const [u, v] = l2CellOf(...anchors.at(-1));
  const records = new Map();
  for (let bx = Math.min(x, u) - 1; bx <= Math.max(x, u) + 1; bx++) {
    for (let by = Math.min(y, v) - 1; by <= Math.max(y, v) + 1; by++) {
      for (const record of readBucket(bx, by)) {
        if (spec.waterWays.includes(record.id)) records.set(record.id, record.pts);
      }
    }
  }
  const points = [];
  for (const id of spec.waterWays) {
    const line = records.get(id);
    if (!line) throw new Error(`${spec.id}: missing canal ${id}`);
    if (points.length && metres(points.at(-1), line[0]) > 0.02) {
      throw new Error(`${spec.id}: disconnected canal ${id}`);
    }
    points.push(...(points.length ? line.slice(1) : line));
  }
  return points;
}

const routes = [], failures = [];
const selection = process.argv[4];
const portoOnly = selection === '--porto';
const filter = selection && new RegExp(portoOnly ? '^Porto-Tram-' : selection, 'i');
for (const spec of routeSpecs.filter(spec => !filter || filter.test(spec.id))) {
  try {
    const anchors = waterWaypoints(spec, spec.path.map(([lon, lat]) => project(zone, lon, lat)));
    const source = spec.water ? undefined : routeSource(anchors, spec);
    const forward = spec.water ? waterDirection(anchors, spec, false) : railDirection(source, anchors, spec);
    const reverse = spec.loop ? undefined : spec.water ? waterDirection(anchors, spec, true) :
      railDirection(source, [...anchors].reverse(), spec);
    console.log(spec.id, forward.metres, reverse?.metres ?? '-', forward.stops.length,
      forward.guides.length, forward.vertices);
    const { speed, dwell, hours, every, model, id, loop, water } = spec;
    routes.push({ id, zone, model, speed, dwell, hours, every, loop, water,
      paths: reverse ? [forward, reverse] : [forward] });
  } catch (error) {
    failures.push(error.message);
    console.error(error.message);
  }
}

if (failures.length) process.exitCode = 1;
else if (!filter || portoOnly) {
  const routeLines = routes.map(route => '  ' + JSON.stringify(route));
  const module = '// Generated by generate-routes.mjs from local OpenStreetMap features and Copernicus terrain.\n' +
    '// See NOTES.md for attribution and reproduction.\n' +
    'export default [\n' + routeLines.join(',\n') + '\n];\n';
  if (portoOnly) {
    const catalogue = new URL('./routes.generated.js', import.meta.url);
    const previous = readFileSync(catalogue, 'utf8');
    const eol = previous.includes('\r\n') ? '\r\n' : '\n';
    const lines = previous.trimEnd().split(/\r?\n/).slice(0, -1)
      .filter(line => !line.startsWith('  {"id":"Porto-Tram-'));
    lines[lines.length - 1] = lines.at(-1).replace(/,?$/, ',');
    writeFileSync(catalogue, [...lines, routeLines.join(',' + eol), '];', ''].join(eol));
  } else {
    writeFileSync(new URL('./routes.generated.js', import.meta.url), module);
  }
}
