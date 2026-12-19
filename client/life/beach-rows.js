import { LC, PT } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { coastBox, coastForTile } from '../ground/coast-source.js';
import { COAST_LAND, COAST_SEA } from '../ground/coastline.js';
import { contains } from '../ground/water-footprint.js';
import { BEACH } from './outdoor-layout.js';

const random = (seed, salt) => hash32(seed, salt) / 2 ** 32;
const STRIP = 8, PITCH = 4.4;

// Use the same directed edges as the rendered shoreline (land on the left).
// The gap is measured against every segment, including the ends of coves.
export function beachShore(tile, raw = false) {
  if (!tile.coastlines?.length && !tile.landcover?.cls?.includes(LC.SEA) &&
      !tile.buildings?.length && !tile.points?.length) return;
  const coast = coastForTile(tile, { raw });
  if (!coast?.index) return;
  const { index, ox, oy } = coast;
  const edges = [];
  for (const edge of index.edges(coastBox(ox, oy, tile.size, 160))) {
    const dx = edge.bx - edge.x, dy = edge.by - edge.y, length = Math.hypot(dx, dy);
    if (length > .01) edges.push({ x: edge.x - ox, y: edge.y - oy, dx: dx / length, dy: dy / length, length });
  }
  if (!edges.length) return;
  return { edges, side: (x, y) => index.side(x + ox, y + oy) };
}

function distance(edge, x, y) {
  const a = x - edge.x, b = y - edge.y;
  const t = Math.max(0, Math.min(edge.length, a * edge.dx + b * edge.dy));
  return (a - t * edge.dx) ** 2 + (b - t * edge.dy) ** 2;
}

export function dryStrip(shore, x, y) {
  return !shore || (shore.side(x, y) === COAST_LAND &&
    !shore.edges.some(edge => distance(edge, x, y) < STRIP ** 2));
}

export function beachRows(tile, area, shore, place, swim) {
  const { west, east, north, south } = area;
  const bars = (tile.points ?? []).filter(p => p.kind === PT.POI_FOOD);
  // Average nearby directions so individual vertices do not rotate a row.
  const cx = (west + east) / 2, cy = (south + north) / 2;
  let dx = 0, dy = 0;
  for (const edge of shore.edges) {
    const weight = Math.min(120, edge.length) / (2500 + distance(edge, cx, cy));
    dx += edge.dx * weight;
    dy += edge.dy * weight;
  }
  const angle = Math.atan2(dy, dx), c = Math.cos(angle), s = Math.sin(angle);
  const span = (a, b) => (Math.abs(a * (east - west)) + Math.abs(b * (north - south))) / 2;
  const along = span(c, s), across = span(s, c);
  const u = cx * c + cy * s, v = cy * c - cx * s;
  for (let j = Math.floor((v - across) / PITCH); j * PITCH <= v + across; j++) {
    for (let i = Math.floor((u - along) / PITCH); i * PITCH <= u + along; i++) {
      if (i % 16 === 0) continue; // Cross aisles.
      const seed = hash32(tile.zone, tile.x, tile.y, area.id, i, j);
      const station = (i + .5 + (j & 1) * .28) * PITCH, depth = (j + .5) * PITCH;
      let x = station * c - depth * s, y = station * s + depth * c;
      if (!contains(area, x, y)) continue;
      const concession = Math.abs(j % 6) < 3 && bars.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < 72 ** 2) &&
        !shore.edges.some(edge => distance(edge, x, y) < 32 ** 2);
      const jitter = concession ? .18 : 1.05;
      x += jitter * (random(seed, 1) - .5);
      y += jitter * (random(seed, 2) - .5);
      const kind = concession ? BEACH.SUNBED : random(seed, 3) < .24 ? BEACH.TOWEL : BEACH.PARASOL;
      const yaw = angle + (concession ? 0 : (random(seed, 4) - .5) * 1.4);
      if (place(area, x, y, kind, seed, yaw, 1.65) && area.named && random(seed, 5) < .006) {
        place(area, x + 3 * c, y + 3 * s, BEACH.FLAG, seed, .8, .9);
      }
    }
  }
  // Sample by length rather than vertex count. Require beach immediately
  // inland and a water-side point within a few metres of its mapped edge.
  for (const edge of shore.edges) {
    const seed = hash32(area.id, Math.round(edge.x * 10), Math.round(edge.y * 10));
    for (let t = random(seed, 8) * 15; t < edge.length; t += 15) {
      const x = edge.x + edge.dx * t, y = edge.y + edge.dy * t;
      if (!contains(area, x - 6 * edge.dy, y + 6 * edge.dx)) continue;
      const id = hash32(seed, Math.round(t * 10)), depth = 3 + random(id, 9) * 6;
      const e = x + depth * edge.dy, n = y - depth * edge.dx;
      if (shore.side(e, n) === COAST_SEA) swim(e, n, id, angle);
    }
  }
}
