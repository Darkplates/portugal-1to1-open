import { REGIONAL_CELL_SIZE as CELL } from '../../shared/regional-data.js';
import { COAST_MARGIN as MARGIN } from '../../client/ground/coast-source.js';
import { indexCoastline } from '../../client/ground/coastline.js';
import { readCoastlines } from '../bake/coastline.js';

const TOLERANCE = 1.98; // Allow centimetre quantisation within the 2 m limit.
const MAX_EDGE = 24.98;
const cm = value => Math.round(value * 100);

function simplified(chain, occurrences) {
  const count = chain.length / 2;
  const keep = new Uint8Array(count);
  keep[0] = keep[count - 1] = 1;
  const stack = [];
  let start = 0;
  for (let i = 1; i < count; i++) {
    if (i < count - 1 && occurrences.get(`${chain[2 * i]},${chain[2 * i + 1]}`) === 1) continue;
    keep[i] = 1;
    stack.push([start, i]);
    start = i;
  }
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = chain[2 * a], ay = chain[2 * a + 1];
    const dx = chain[2 * b] - ax, dy = chain[2 * b + 1] - ay, length = dx * dx + dy * dy;
    let furthest = -1, max = TOLERANCE ** 2;
    for (let i = a + 1; i < b; i++) {
      const px = chain[2 * i] - ax, py = chain[2 * i + 1] - ay;
      const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
      const distance = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (distance > max) { furthest = i; max = distance; }
    }
    if (furthest < 0) continue;
    keep[furthest] = 1;
    stack.push([a, furthest], [furthest, b]);
  }
  const result = chain.filter((_, i) => keep[i >> 1]);
  const closed = chain[0] === chain.at(-2) && chain[1] === chain.at(-1);
  return closed && result.length < 8 ? chain : result;
}

function subdivide(chain) {
  const result = [cm(chain[0]) / 100, cm(chain[1]) / 100];
  for (let i = 2; i < chain.length; i += 2) {
    const x = chain[i - 2], y = chain[i - 1], dx = chain[i] - x, dy = chain[i + 1] - y;
    const count = Math.ceil(Math.hypot(dx, dy) / MAX_EDGE);
    for (let j = 1; j <= count; j++) {
      const a = cm(x + j / count * dx) / 100, b = cm(y + j / count * dy) / 100;
      if (a !== result.at(-2) || b !== result.at(-1)) result.push(a, b);
    }
  }
  return result;
}

// Liang–Barsky clipping retains the source segment's direction.
function clip(ax, ay, bx, by, west, south, east, north) {
  let first = 0, last = 1;
  const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax - west], [dx, east - ax], [-dy, ay - south], [dy, north - ay]]) {
    if (!p && q < 0) return;
    if (p < 0) first = Math.max(first, q / p);
    if (p > 0) last = Math.min(last, q / p);
    if (first >= last) return;
  }
  const x = cm(ax + first * dx), y = cm(ay + first * dy);
  const u = cm(ax + last * dx), v = cm(ay + last * dy);
  if (x !== u || y !== v) return [x, y, u, v];
}

function westDepth(reference, breaks, x, y) {
  const west = x - MARGIN, south = y - MARGIN, north = y + CELL + MARGIN;
  const rows = new Set([cm(south), cm(north)]);
  for (const e of reference.edges({ minX: west, maxX: west, minY: south, maxY: north })) {
    if (e.x === e.bx) {
      if (e.low > south && e.low < north) rows.add(cm(e.low));
      if (e.high > south && e.high < north) rows.add(cm(e.high));
      continue;
    }
    const at = e.y + (west - e.x) / (e.bx - e.x) * (e.by - e.y);
    if (at > south && at < north) rows.add(cm(at));
  }
  for (const at of breaks) if (at > south && at < north) rows.add(cm(at));
  const sorted = [...rows].sort((a, b) => a - b), result = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const depth = reference.depth(west + 1e-7, (sorted[i] + sorted[i + 1]) / 200);
    if (result.at(-1) !== depth) result.push(sorted[i] - cm(y), depth);
  }
  return result;
}

export async function coastDataset(features) {
  const source = await readCoastlines(features);
  const zones = {}, files = new Map();
  for (const [zone, original] of Object.entries(source)) {
    const occurrences = new Map();
    for (const chain of original) for (let i = 0; i < chain.length; i += 2) {
      const key = `${chain[i]},${chain[i + 1]}`;
      occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
    }
    const chains = original.map(chain => subdivide(simplified(chain, occurrences))).filter(chain => chain.length >= 4);
    const reference = indexCoastline(chains), fragments = new Map(), breaks = new Set();
    for (const chain of chains) {
      const stations = new Map();
      let south = Infinity, north = -Infinity;
      for (let i = 1; i < chain.length; i += 2) {
        south = Math.min(south, chain[i]);
        north = Math.max(north, chain[i]);
      }
      for (const value of [south, north, chain[1], chain.at(-1)]) breaks.add(value);
      for (let i = 2; i < chain.length; i += 2) {
        const [ax, ay, bx, by] = chain.slice(i - 2, i + 2);
        for (let y = Math.floor((Math.min(ay, by) - MARGIN) / CELL); y <= Math.floor((Math.max(ay, by) + MARGIN) / CELL); y++) {
          for (let x = Math.floor((Math.min(ax, bx) - MARGIN) / CELL); x <= Math.floor((Math.max(ax, bx) + MARGIN) / CELL); x++) {
            const cut = clip(ax, ay, bx, by, x * CELL - MARGIN, y * CELL - MARGIN,
              (x + 1) * CELL + MARGIN, (y + 1) * CELL + MARGIN);
            if (!cut) continue;
            const key = `${x}_${y}`;
            let list = fragments.get(key);
            if (!list) fragments.set(key, list = []);
            const last = stations.get(key);
            const [a, b, u, v] = cut;
            if (last?.i === i - 2 && last.path.at(-2) === a && last.path.at(-1) === b) {
              last.path.push(u, v);
              last.i = i;
            } else {
              list.push(cut);
              stations.set(key, { i, path: cut });
            }
          }
        }
      }
    }
    const coverage = zones[zone] = {};
    for (const [key, parts] of fragments) {
      const [x, y] = key.split('_').map(Number);
      const ox = x * CELL, oy = y * CELL;
      files.set(`${zone}/${key}.json`, {
        chains: parts.map(chain => chain.map((value, i) => value - (i < 2 ? cm(i ? oy : ox) : chain[i - 2]))),
        depth: westDepth(reference, breaks, ox, oy),
      });
      coverage[key] = true;
    }
  }
  return { zones, files };
}
