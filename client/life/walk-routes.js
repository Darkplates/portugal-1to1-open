import { WALK_SHORE_MARGIN } from '../decor/water-sites.js';
import { runningLengths, sampleLane } from './graph.js';
import { EDGE_STRIDE, WALK_SIDES, walkOffset } from './lane-layout.js';

function touchesWater(points, offset, water) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (let i = 0; i < points.length; i += 3) {
    west = Math.min(west, points[i]); east = Math.max(east, points[i]);
    south = Math.min(south, points[i + 1]); north = Math.max(north, points[i + 1]);
  }
  const margin = Math.abs(offset) + WALK_SHORE_MARGIN;
  return water.touches(west - margin, south - margin, east + margin, north + margin);
}

function append(points, { x, y, h }) {
  const end = points.length - 3;
  const start = end - 3;
  const dx = x - points[start], dy = y - points[start + 1];
  const length = dx * dx + dy * dy;
  if (start >= 0 && length > 0) {
    const ex = points[end] - points[start], ey = points[end + 1] - points[start + 1];
    const t = (dx * ex + dy * ey) / length;
    if (t > 0 && t < 1 && Math.abs(dx * ey - dy * ex) <= 1e-8 * length &&
        Math.abs(points[start + 2] + t * (h - points[start + 2]) - points[end + 2]) <= 1e-8) {
      points.length -= 3;
    }
  }
  points.push(x, y, h);
}

function walkParts(points, offset, water) {
  if (!touchesWater(points, offset, water)) return;
  const lengths = runningLengths(points);
  const lane = { path: { points, lengths, length: lengths.at(-1) }, dir: 1, offset };
  const at = {};
  const parts = [];
  let part, prev, changed = false, dropped = 0, snapped = 0;
  // Inspect source vertices and the spans between them. The edge index also
  // catches crossings narrower than the sampling interval.
  for (let j = 1; j < lengths.length; j++) {
    const start = lengths[j - 1], span = lengths[j] - start;
    const steps = Math.max(1, Math.ceil(span / 0.75));
    for (let i = j === 1 ? 0 : 1; i <= steps; i++) {
      sampleLane(lane, start + span * i / steps, at);
      const { e, n, h } = at;
      const first = i === 0, last = j === lengths.length - 1 && i === steps;
      const vertex = first || i === steps;
      const site = water.touches(e, n) ? water.snap(e, n, h) : { x: e, y: n, h };
      if (!site) {
        dropped += Number(vertex);
        changed = true;
        part = prev = undefined;
        continue;
      }
      if (site.x !== e || site.y !== n || site.h !== h) {
        snapped += Number(vertex);
        changed = true;
      }
      if (prev && water.crossesWater(prev.x, prev.y, prev.h, site.x, site.y, site.h)) {
        changed = true;
        part = undefined;
      }
      if (!part) {
        part = { start: first, end: false, points: [] };
        parts.push(part);
      }
      if (!prev || prev.x !== site.x || prev.y !== site.y || !part.points.length) append(part.points, site);
      part.end = last;
      prev = site;
    }
  }
  if (!changed) return;
  const usable = parts.filter(part => part.points.length >= 6);
  for (const part of usable) part.points = Float64Array.from(part.points);
  return { dropped, snapped, parts: usable };
}

export function clipWalking(data, water) {
  if (!water || !data.edges.length && !data.plazas.length) return;
  const roads = {}, plazas = {};
  let clippedRoads = false, clippedPlazas = false;
  for (let i = 0; i < data.edges.length; i += EDGE_STRIDE) {
    const row = i / EDGE_STRIDE;
    const mask = data.attrs[row * 4 + 2];
    if (!mask) continue;
    const offset = data.edges[i + 2] * 3, count = data.edges[i + 3];
    const points = data.coords.subarray(offset, offset + count * 3);
    for (const side of WALK_SIDES) {
      if (!(mask & side)) continue;
      const change = walkParts(points, walkOffset(side, data.attrs[row * 4]), water);
      if (change) {
        roads[row * 8 + side] = change;
        clippedRoads = true;
      }
    }
  }
  for (let i = 0; i < data.plazas.length; i += 7) {
    const change = walkParts(data.plazas.subarray(i, i + 6), 0, water);
    if (change) {
      plazas[i] = change;
      clippedPlazas = true;
    }
  }
  return { ...(clippedRoads ? { roads } : {}), ...(clippedPlazas ? { plazas } : {}), surface: water.pack() };
}
