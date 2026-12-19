import { writeFileSync } from 'node:fs';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { beachTerrain } from '../../client/ground/beach-profile.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { surroundingTiles } from './promenade-r25-survey.mjs';
import { walks } from './promenade-r25-audit.mjs';
import { project } from '../../shared/geo.js';

const specs = [
  ['matosinhos', 483319988, 0.18, 'boards'],
  ['matosinhos', 483319989, 0.18, 'boards'],
  ['matosinhos', 483319995, 0.18, 'boards'],
  ['matosinhos', 162461338, 0.18, 'boards'],
  ['figueira-da-foz', 177663119, 0.18, 'boards'],
  ['figueira-da-foz', 1305746290, 0.18, 'steps'],
  ['cascais-estoril', 1138379604, 0.12, 'stone'],
  ['cascais-estoril', 451689175, 0.12, 'stone'],
  ['cascais-estoril', 495845273, 0.14, 'stone'],
  ['cascais-estoril', 169082287, 0.18, 'stone'],
  ['cascais-estoril', 907276583, 0.15, 'stone'],
  ['sesimbra', 163654497, 0.13, 'retaining'],
  ['praia-da-rocha', 130911393, 0.16, 'bridge'],
  ['praia-da-rocha', 1527654309, 0.16, 'boards'],
  ['praia-da-rocha', 837470448, 0.16, 'boards'],
];

const key = (x, y) => `${Math.round(x * 100)}/${Math.round(y * 100)}`;
const relative = (tile, e, n) => [e - tile.originX, n - tile.originY];
const round = value => Math.round(value * 1000) / 1000;

function linearWay(tiles, id) {
  const graph = new Map(), links = new Map();
  for (const tile of tiles) for (const { id: way, pts, z, width } of tile.roads) {
    if (way !== id) continue;
    for (let i = 0, prior; i < z.length; i++) {
      const e = tile.originX + pts[2 * i], n = tile.originY + pts[2 * i + 1], k = key(e, n);
      if (!graph.has(k)) graph.set(k, { e, n, h: z[i], width });
      if (!links.has(k)) links.set(k, new Set());
      if (prior && prior !== k) {
        links.get(k).add(prior);
        links.get(prior).add(k);
      }
      prior = k;
    }
  }
  let k = [...links].find(([, list]) => list.size === 1)?.[0], parent;
  const points = [];
  while (k && points.length <= graph.size) {
    points.push(graph.get(k));
    const next = [...links.get(k)].filter(k => k !== parent);
    if (next.length > 1) throw Error(`Branch at ${k} on ${id}`);
    parent = k;
    k = next[0];
  }
  if (points.length !== graph.size || points.length < 2) throw Error(`Incomplete alignment for ${id}`);
  return points;
}

const restored = [];
for (const [site, id, maximum, surface] of specs) {
  const [, zone, lon, lat] = walks.find(w => w[0] === site);
  const [e, n] = project(zone, lon, lat);
  const tiles = surroundingTiles(zone, e, n, site === 'cascais-estoril' ? 1400 : site === 'praia-da-rocha' ? 1600 : 780);
  const parts = linearWay(tiles, id), relevant = new Map();
  let length = 0;
  const records = [];
  async function ground(e, n) {
    const k = key(Math.floor(e / 512), Math.floor(n / 512));
    if (!relevant.has(k)) {
      const tile = tiles.find(t => t.originX <= e && t.originX + t.size > e && t.originY <= n && t.originY + t.size > n);
      if (!tile) return -Infinity;
      await prepareCoast(tile);
      relevant.set(k, { tile, sample: terrainSampler(beachTerrain(tile), true) });
    }
    const t = relevant.get(k);
    return t.sample(...relative(t.tile, e, n));
  }
  for (let i = 1; i < parts.length; i++) {
    const a = parts[i - 1], b = parts[i], dx = b.e - a.e, dy = b.n - a.n, span = Math.hypot(dx, dy);
    const count = Math.ceil(span / 1.7);
    for (let j = 0; j < count + Number(i === parts.length - 1); j++) {
      const t = j / count, e = a.e + dx * t, n = a.n + dy * t, source = a.h + t * (b.h - a.h);
      let highest = -Infinity;
      for (const offset of [-0.5, 0, 0.5]) {
        const w = a.width * offset;
        highest = Math.max(highest, await ground(e - dy * w / span, n + dx * w / span));
      }
      const near = site === 'cascais-estoril' ? Math.hypot(e + 110385, n + 106370) <= 235 || [495845273, 169082287, 907276583].includes(id) :
        site === 'praia-da-rocha' ? Math.hypot(e + 35905, n + 283020) <= 47 : true;
      const floor = site === 'cascais-estoril' ? 2.31 :
        site === 'sesimbra' && e >= -84393.32 && e <= -84338.72 ? 2.68 : -Infinity;
      const deck = id === 837470448 || near;
      // The long beach boardwalk inherited the bake's five-metre bridge
      // surcharge. Fit that path to its dune support and tied access ramps.
      const base = id === 837470448 ? Math.min(source, highest + 0.19) : source;
      const height = deck ? Math.max(floor, base, highest + (surface === 'boards' ? 0.105 : 0.03)) : source;
      records.push({ e, n, source, height, s: length + span * t, native: base, waypoint: j === 0 || j === count });
    }
    length += span;
  }
  restored.push({ site, id, zone, surface, maximum, records });
}

const joins = new Map();
for (const row of restored) for (const p of row.records) {
  if (!p.waypoint) continue;
  const k = key(p.e, p.n);
  if (!joins.has(k)) joins.set(k, []);
  joins.get(k).push(p);
}
function ease({ records, maximum }) {
  for (const direction of [1, -1]) for (let i = direction > 0 ? 1 : records.length - 2;
    i >= 0 && i < records.length; i += direction) {
    const a = records[i - direction], b = records[i], gap = Math.abs(b.s - a.s);
    b.height = Math.max(b.height, a.height - Math.max(maximum * gap, Math.abs(b.native - a.native)));
  }
}
const shared = [...joins.values()].filter(points => points.length > 1);
for (let pass = 0; pass <= shared.length; pass++) {
  let adjusted = false;
  for (const points of shared) {
    const height = Math.max(...points.map(p => p.height));
    for (const p of points) {
      adjusted ||= p.height < height;
      p.height = height;
    }
  }
  if (pass > 0 && !adjusted) break;
  for (const row of restored) ease(row);
}
const result = restored.map(({ site, id, zone, surface, records }) => {
  const points = records.map(p => [round(p.e), round(p.n), round(p.height)]);
  const xs = records.map(p => p.e), ys = records.map(p => p.n);
  const bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  console.log(site, id, 'span', round(records.at(-1).s), 'height changes',
    records.reduce(([lo, hi], p) => [Math.min(lo, p.height - p.source), Math.max(hi, p.height - p.source)], [0, 0]).map(round));
  return { id, zone, surface, bounds, points };
});

writeFileSync(process.argv[2], `// OSM contributors, ODbL. Generated by promenade-r25-grades.mjs.
export const promenadeGrades = [
${result.map(row => '  ' + JSON.stringify(row)).join(',\n')}
];
`);
