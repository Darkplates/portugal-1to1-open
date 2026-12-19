import { RF, ROAD } from '../../shared/enums.js';
import { inPolygon } from '../engine/collision.js';
import { roadWidth } from '../ground/styles.js';

const BIN = 16;

export function boundsOf(ring) {
  if (!ring || ring.length < 6 || ring.length % 2 !== 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    const x = ring[i], y = ring[i + 1];
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return maxX > minX && maxY > minY && Number.isFinite(minX + minY + maxX + maxY) ?
    { minX, minY, maxX, maxY } : null;
}

export function rectangleBounds(x, y, ux, uy, width, depth) {
  const u = width / 2, v = depth / 2;
  const ax = ux * u, ay = uy * u, bx = -uy * v, by = ux * v;
  const dx = Math.abs(ax) + Math.abs(bx), dy = Math.abs(ay) + Math.abs(by);
  return { x, y, ux, uy, u, v, minX: x - dx, maxX: x + dx, minY: y - dy, maxY: y + dy };
}

export function rectangleRing({ x, y, ux, uy, u, v }) {
  const ax = ux * u, ay = uy * u, bx = -uy * v, by = ux * v;
  return new Float32Array([
    x - ax - bx, y - ay - by, x + ax - bx, y + ay - by,
    x + ax + bx, y + ay + by, x - ax + bx, y - ay + by,
  ]);
}

export function rectangle(x, y, ux, uy, width, depth) {
  const box = rectangleBounds(x, y, ux, uy, width, depth);
  box.ring = rectangleRing(box);
  return box;
}

function boxesOverlap(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

function edgeHitsBox(box, ax, ay, bx, by, margin) {
  ax -= box.x; ay -= box.y;
  bx -= box.x; by -= box.y;
  const au = ax * box.ux + ay * box.uy, av = ay * box.ux - ax * box.uy;
  const bu = bx * box.ux + by * box.uy, bv = by * box.ux - bx * box.uy;
  const u = box.u + margin, v = box.v + margin;
  if (Math.min(au, bu) > u || Math.max(au, bu) < -u ||
      Math.min(av, bv) > v || Math.max(av, bv) < -v) return false;
  const du = bu - au, dv = bv - av;
  return Math.abs(au * dv - av * du) <= u * Math.abs(dv) + v * Math.abs(du);
}

// Article 32(8), Lei 34/2015. The baked carriageway is our estimate of the road platform.
function majorRoadAxis(road) {
  const ref = road.tags?.ref;
  const highway = road.tags?.highway;
  const ip = typeof ref === 'string' && /(?:^|;)\s*IP\s*\d/i.test(ref);
  if (road.cls === ROAD.MOTORWAY || highway === 'motorway_link' || ip) return 50;
  if (road.cls === ROAD.TRUNK || highway === 'trunk_link') return 35;
  return 0;
}

function resolveLinkAxes(roads, links) {
  const columns = new Map();
  function junctionAt({ tile, pts }, i, add = false) {
    // Match translated coordinates on the same centimetre grid as PTT1.
    const x = Math.round((tile.originX + pts[i]) * 100);
    let column = columns.get(x);
    if (!column && add) columns.set(x, column = new Map());
    if (!column) return undefined;
    const y = Math.round((tile.originY + pts[i + 1]) * 100);
    let junction = column.get(y);
    if (!junction && add) column.set(y, junction = []);
    return junction;
  }
  for (const link of links.values()) {
    for (const part of link.parts) {
      junctionAt(part, 0, true);
      junctionAt(part, part.pts.length - 2, true);
    }
  }
  for (const link of links.values()) {
    link.junctions = new Set();
    for (const part of link.parts) {
      for (let i = 0; i < part.pts.length; i += 2) {
        const junction = junctionAt(part, i);
        if (!junction || link.junctions.has(junction)) continue;
        link.junctions.add(junction);
        junction.push(link);
      }
    }
  }
  for (const road of roads) {
    for (let i = 0; i < road.pts.length; i += 2) {
      const junction = junctionAt(road, i);
      if (junction) for (const link of junction) link.axis = Math.max(link.axis, road.axis);
    }
  }
  // Propagate the wider setback first, across clipped fragments and chains of ramps.
  for (const axis of [50, 35]) {
    const pending = [...links.values()].filter(link => link.axis === axis);
    while (pending.length) {
      for (const junction of pending.pop().junctions) {
        for (const link of junction) {
          if (link.axis >= axis) continue;
          link.axis = axis;
          pending.push(link);
        }
      }
    }
  }
}

function pointSegmentDistance2(x, y, ax, ay, dx, dy, length2) {
  const t = length2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2)) : 0;
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
}

function pointBoxDistance2(box, x, y) {
  const dx = x - box.x, dy = y - box.y;
  return Math.max(0, Math.abs(dx * box.ux + dy * box.uy) - box.u) ** 2 +
    Math.max(0, Math.abs(dy * box.ux - dx * box.uy) - box.v) ** 2;
}

function corridorHitsHouse({ pts, tile, pad }, owner, box, ring) {
  const ox = tile.originX - owner.originX, oy = tile.originY - owner.originY;
  const minX = box.minX - pad, maxX = box.maxX + pad;
  const minY = box.minY - pad, maxY = box.maxY + pad;
  const limit = pad * pad;
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2] + ox, ay = pts[i - 1] + oy, bx = pts[i] + ox, by = pts[i + 1] + oy;
    if (!Number.isFinite(ax + ay + bx + by) ||
        Math.max(ax, bx) < minX || Math.min(ax, bx) > maxX ||
        Math.max(ay, by) < minY || Math.min(ay, by) > maxY) continue;
    if (edgeHitsBox(box, ax, ay, bx, by, 0) ||
        pointBoxDistance2(box, ax, ay) <= limit || pointBoxDistance2(box, bx, by) <= limit) return true;
    const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
    for (let j = 0; j < ring.length; j += 2) {
      if (pointSegmentDistance2(ring[j], ring[j + 1], ax, ay, dx, dy, length2) <= limit) return true;
    }
  }
  return false;
}

function roadCorridor(part, axis) {
  const { tile, pts, road } = part;
  const pad = Math.max(axis, roadWidth(road, 'road') / 2 + (axis === 50 ? 20 : 15));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    if (!Number.isFinite(pts[i] + pts[i + 1])) continue;
    minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]);
    minY = Math.min(minY, pts[i + 1]); maxY = Math.max(maxY, pts[i + 1]);
  }
  return { tile, pts, pad,
    minX: minX + tile.originX - pad, minY: minY + tile.originY - pad,
    maxX: maxX + tile.originX + pad, maxY: maxY + tile.originY + pad };
}

export function infillRoadFilter(tiles) {
  let corridors;
  return (owner, houses) => {
    if (!houses.length) return houses;
    if (!corridors) {
      const roads = [], links = new Map();
      for (const tile of tiles) {
        for (const road of tile.roads ?? []) {
          const { cls, flags, pts } = road;
          if ((cls !== ROAD.MOTORWAY && cls !== ROAD.TRUNK && cls !== ROAD.LINK) ||
              (flags & RF.AREA_EDGE) || !pts || pts.length < 4 || pts.length % 2) continue;
          const axis = majorRoadAxis(road);
          const part = { tile, road, pts, axis };
          if (cls !== ROAD.LINK) roads.push(part);
          else {
            let link = links.get(road.id);
            if (!link) links.set(road.id, link = { axis, parts: [] });
            link.axis = Math.max(link.axis, axis);
            link.parts.push(part);
          }
        }
      }
      if (links.size && (roads.length || [...links.values()].some(link => link.axis))) resolveLinkAxes(roads, links);
      corridors = [];
      for (const part of roads) {
        if (!(part.road.flags & RF.TUNNEL)) corridors.push(roadCorridor(part, part.axis));
      }
      for (const link of links.values()) {
        if (!link.axis) continue;
        for (const part of link.parts) {
          if (!(part.road.flags & RF.TUNNEL)) corridors.push(roadCorridor(part, link.axis));
        }
      }
    }
    if (!corridors.length) return houses;
    const { originX, originY } = owner;
    // Urban footprints can straddle the owner's tile edge.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const { ring } of houses) {
      for (let i = 0; i < ring.length; i += 2) {
        minX = Math.min(minX, ring[i]); maxX = Math.max(maxX, ring[i]);
        minY = Math.min(minY, ring[i + 1]); maxY = Math.max(maxY, ring[i + 1]);
      }
    }
    const extent = { minX: minX + originX, minY: minY + originY, maxX: maxX + originX, maxY: maxY + originY };
    const nearby = corridors.filter(road => boxesOverlap(extent, road));
    if (!nearby.length) return houses;
    return houses.filter(({ ring }) => {
      const dx = ring[2] - ring[0], dy = ring[3] - ring[1];
      const width = Math.hypot(dx, dy), depth = Math.hypot(ring[6] - ring[0], ring[7] - ring[1]);
      const box = rectangleBounds((ring[0] + ring[4]) / 2, (ring[1] + ring[5]) / 2, dx / width, dy / width, width, depth);
      const bounds = { minX: box.minX + originX, minY: box.minY + originY,
        maxX: box.maxX + originX, maxY: box.maxY + originY };
      return !nearby.some(road => boxesOverlap(bounds, road) && corridorHitsHouse(road, owner, box, ring));
    });
  };
}

function polygonHitsBox(box, { ring, holes, margin }) {
  for (let h = -1; h < holes.length; h++) {
    const boundary = h < 0 ? ring : holes[h];
    for (let i = 0, j = boundary.length - 2; i < boundary.length; j = i, i += 2) {
      if (edgeHitsBox(box, boundary[j], boundary[j + 1], boundary[i], boundary[i + 1], margin)) return true;
    }
  }
  return inPolygon(ring, holes, box.x, box.y);
}

export function entirelySettled(box, grid, settled) {
  const { n, step } = grid;
  const half = step / 2;
  const projectedHalf = half * (Math.abs(box.ux) + Math.abs(box.uy));
  for (let j = Math.floor(box.minY / step); j <= Math.floor(box.maxY / step); j++) {
    for (let i = Math.floor(box.minX / step); i <= Math.floor(box.maxX / step); i++) {
      if (i >= 0 && i < n && j >= 0 && j < n && settled(grid.cls[j * n + i])) continue;
      const dx = (i + .5) * step - box.x, dy = (j + .5) * step - box.y;
      if (Math.abs(dx * box.ux + dy * box.uy) < box.u + projectedHalf &&
          Math.abs(dy * box.ux - dx * box.uy) < box.v + projectedHalf) return false;
    }
  }
  return true;
}

export function obstacleIndex(size) {
  const n = Math.ceil(size / BIN);
  const buckets = Array.from({ length: n * n }, () => []);
  let query = 0;
  function bins(bounds, visit) {
    const left = Math.max(0, Math.floor(bounds.minX / BIN));
    const bottom = Math.max(0, Math.floor(bounds.minY / BIN));
    const right = Math.min(n - 1, Math.floor(bounds.maxX / BIN));
    const top = Math.min(n - 1, Math.floor(bounds.maxY / BIN));
    for (let j = bottom; j <= top; j++) {
      for (let i = left; i <= right; i++) {
        if (visit(buckets[j * n + i])) return true;
      }
    }
    return false;
  }
  return {
    add(ring, holes = [], margin = .08) {
      const bounds = boundsOf(ring);
      if (!bounds) return;
      const obstacle = { ring, holes, margin, query: 0,
        minX: bounds.minX - margin * 1.42, minY: bounds.minY - margin * 1.42,
        maxX: bounds.maxX + margin * 1.42, maxY: bounds.maxY + margin * 1.42 };
      bins(obstacle, bucket => { bucket.push(obstacle); });
    },
    conflicts(box) {
      query++;
      return bins(box, bucket => {
        for (const obstacle of bucket) {
          if (obstacle.query === query) continue;
          obstacle.query = query;
          if (boxesOverlap(box, obstacle) && polygonHitsBox(box, obstacle)) return true;
        }
        return false;
      });
    },
  };
}
