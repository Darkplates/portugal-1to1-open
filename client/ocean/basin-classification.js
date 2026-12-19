import { intersectsSegments } from '../buildings/polygon.js';

export const MAX_UNTAGGED_BASIN_AREA = 500;
export const MAX_TAGGED_BASIN_AREA = 2000;
export const BASIN_ADJACENCY = 5;

const decorative = new Set(['fountain', 'reflecting_pool', 'ornamental_pool', 'decorative_pool',
  'ornamental_pond', 'decorative_pond']);
const utilityBasins = new Set(['retention', 'infiltration', 'detention', 'evaporation', 'wastewater']);
const otherWaters = new Set(['river', 'stream', 'reservoir', 'harbour', 'tidal', 'wastewater']);
const masonry = new Set(['concrete', 'reinforced_concrete', 'concrete:plates', 'concrete_blocks',
  'masonry', 'stone_masonry', 'stone', 'brick', 'brickwork', 'ashlar']);
const materialKeys = ['material', 'lining', 'surface', 'wall:material', 'basin:material', 'water:lining'];

export function isTaggedBasin(tags) {
  return tags?.water === 'basin' || tags?.landuse === 'basin' || tags?.man_made === 'basin' ||
    Boolean(tags?.basin && tags.basin !== 'no');
}

export function excludesBasin(tags) {
  return otherWaters.has(tags?.water) || tags?.waterway === 'riverbank' || tags?.landuse === 'reservoir' ||
    tags?.man_made === 'wastewater_plant' || tags?.basin?.split(';').some(value => utilityBasins.has(value.trim()));
}

export function explicitBasinReason(tags) {
  if (!tags) return undefined;
  if (decorative.has(tags.water) || decorative.has(tags.amenity) || decorative.has(tags.man_made)) return 'decorative';
  if (materialKeys.some(key => tags[key]?.split(';').some(value => masonry.has(value.trim())))) return 'masonry';
}

export function signedRingArea(ring) {
  if (!ring || ring.length < 6) return 0;
  let twiceArea = 0;
  const [ox, oy] = ring;
  for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
    twiceArea += (ring[a] - ox) * (ring[b + 1] - oy) - (ring[b] - ox) * (ring[a + 1] - oy);
  }
  return twiceArea / 2;
}

export function basinArea(rings) {
  return Math.abs(signedRingArea(rings[0])) -
    rings.slice(1).reduce((area, ring) => area + Math.abs(signedRingArea(ring)), 0);
}

export function ringContains(ring, x, y) {
  let inside = false;
  for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
    const ay = ring[a + 1], by = ring[b + 1];
    if ((ay > y) !== (by > y) && x < ring[a] + (ring[b] - ring[a]) * (y - ay) / (by - ay)) {
      inside = !inside;
    }
  }
  return inside;
}

export function ringBounds(ring) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    west = Math.min(west, ring[i]); east = Math.max(east, ring[i]);
    south = Math.min(south, ring[i + 1]); north = Math.max(north, ring[i + 1]);
  }
  return [west, south, east, north];
}

export function basinGroundRange(rings, sample, step, datum) {
  let low = datum, high = datum;
  const add = (x, y) => {
    const h = sample(x, y);
    low = Math.min(low, h);
    high = Math.max(high, h);
  };
  for (const ring of rings) {
    for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
      const dx = ring[b] - ring[a], dy = ring[b + 1] - ring[a + 1];
      const count = Math.ceil(Math.hypot(dx, dy));
      for (let i = 0; i < count; i++) add(ring[a] + dx * i / count, ring[a + 1] + dy * i / count);
    }
  }
  const [shell, ...holes] = rings;
  const [west, south, east, north] = ringBounds(shell);
  // Interior terrain vertices can sit higher than any point on the edge.
  for (let y = Math.ceil(south / step) * step; y < north; y += step) {
    for (let x = Math.ceil(west / step) * step; x < east; x += step) {
      if (ringContains(shell, x, y) && !holes.some(hole => ringContains(hole, x, y))) add(x, y);
    }
  }
  return [low, high];
}

function containsPoint([outer, ...holes], x, y) {
  return ringContains(outer, x, y) && !holes.some(hole => ringContains(hole, x, y));
}

function containedBy(shell, [outer, ...holes]) {
  // Sample the full perimeter of an untagged pond, including the edges of a concave plaza.
  for (let b = 0, a = shell.length - 2; b < shell.length; a = b, b += 2) {
    const dx = shell[b] - shell[a], dy = shell[b + 1] - shell[a + 1];
    const count = Math.ceil(Math.hypot(dx, dy) / 2);
    for (let j = 0; j < count; j++) {
      const x = shell[a] + j * dx / count, y = shell[a + 1] + j * dy / count;
      if (!ringContains(outer, x, y) || holes.some(hole => ringContains(hole, x, y))) return false;
    }
  }
  return !holes.some(hole => ringContains(shell, hole[0], hole[1]));
}

function edges(ring) {
  const points = [];
  for (let i = 0; i < ring.length; i += 2) points.push([ring[i], ring[i + 1]]);
  return points.map((point, i) => [point, points[(i + 1) % points.length]]);
}

function distanceSquared(point, start, end) {
  const dx = end[0] - start[0], dy = end[1] - start[1];
  const x = point[0] - start[0], y = point[1] - start[1];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared)) : 0;
  return (x - t * dx) ** 2 + (y - t * dy) ** 2;
}

export function basinNearArea(rings, context, radius = BASIN_ADJACENCY) {
  const [[x, y]] = rings, [[e, n]] = context;
  if (containsPoint(context, x, y) || containsPoint(rings, e, n)) return true;
  const contextEdges = context.flatMap(edges);
  const limit = radius * radius;
  return rings.flatMap(edges).some(([a, b]) => contextEdges.some(([c, d]) =>
    Math.min(a[0], b[0]) <= Math.max(c[0], d[0]) + radius &&
    Math.min(c[0], d[0]) <= Math.max(a[0], b[0]) + radius &&
    Math.min(a[1], b[1]) <= Math.max(c[1], d[1]) + radius &&
    Math.min(c[1], d[1]) <= Math.max(a[1], b[1]) + radius &&
    (intersectsSegments(a, b, c, d) || Math.min(distanceSquared(a, c, d), distanceSquared(b, c, d),
      distanceSquared(c, a, b), distanceSquared(d, a, b)) <= limit)));
}

/** Rings are flat XY arrays, with holes following the shell. Use total area for multipart features. */
export function basinClassification(rings, tags, urbanAreas = [], area = basinArea(rings)) {
  if (!Number.isFinite(area) || area <= 0 || excludesBasin(tags)) return undefined;
  const explicit = explicitBasinReason(tags);
  if (explicit) return explicit;
  if (isTaggedBasin(tags)) {
    if (area <= MAX_TAGGED_BASIN_AREA && urbanAreas.some(context => basinNearArea(rings, context))) return 'urban-tagged';
  } else if (area <= MAX_UNTAGGED_BASIN_AREA && urbanAreas.some(context => containedBy(rings[0], context))) {
    return 'urban-untagged';
  }
}
