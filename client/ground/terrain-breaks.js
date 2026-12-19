import { beachTerrain } from './beach-profile.js';
import { AREA } from '../../shared/enums.js';
import { MeshBatch } from './buffers.js';
import { cutTerrainTerraces, poolTerraces } from './pool-terraces.js';
import { SHORE_EPSILON as EPS, waterfrontCells } from './waterfront.js';
import { SHORE_FACE_SIZE } from './waterfront-collision.js';
import { gradeTownStreet } from './town-grade.js';
import { gradeApproachTerrain } from './bridge-approach-grades.js';
import { gradeCorridorTerrain } from './bridge-corridor-terrain.js';

const plans = new WeakMap();
const distance = (edge, p) => (p[0] - edge.x) * -edge.uy + (p[1] - edge.y) * edge.ux;
const mix = (a, b, t) => a + (b - a) * t;

function onSegment(edge, point) {
  if (point[0] < edge.minX || point[0] > edge.maxX || point[1] < edge.minY || point[1] > edge.maxY) return false;
  const dx = point[0] - edge.x, dy = point[1] - edge.y;
  const along = dx * edge.ux + dy * edge.uy;
  return along >= -EPS && along <= edge.length + EPS &&
    Math.abs(dy * edge.ux - dx * edge.uy) <= EPS;
}

export function splitShorePolygon(polygon, edge) {
  const left = [], right = [];
  let a = polygon.at(-1), da = distance(edge, a);
  for (const b of polygon) {
    const db = distance(edge, b);
    if (da > EPS && db < -EPS || da < -EPS && db > EPS) {
      const t = da / (da - db);
      const point = [mix(a[0], b[0], t), mix(a[1], b[1], t)];
      left.push(point);
      right.push(point);
    }
    if (db >= -EPS) left.push(b);
    if (db <= EPS) right.push(b);
    a = b;
    da = db;
  }
  return left.length >= 3 && right.length >= 3 ? [left, right] : [polygon];
}

function along(a, b, p) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  return ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
}

function cross(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function pieceDistanceSq(piece, x, y) {
  const dx = x - piece.x, dy = y - piece.y;
  const t = Math.max(0, Math.min(piece.length, dx * piece.ux + dy * piece.uy));
  return (dx - t * piece.ux) ** 2 + (dy - t * piece.uy) ** 2;
}

function closestPiece(pieces, x, y) {
  let best, nearest = Infinity;
  for (const piece of pieces) {
    const d = pieceDistanceSq(piece, x, y);
    if (d < nearest) {
      nearest = d;
      best = piece;
    }
  }
  return best;
}

function nearestDistance(pieces, x, y) {
  let nearest = Infinity;
  for (const piece of pieces) nearest = Math.min(nearest, pieceDistanceSq(piece, x, y));
  return Math.sqrt(nearest);
}

// Stable insertion also handles coincident anchors, whose original order
// determines which elevation owns the shared endpoint.
class ShoreAnchors {
  constructor() {
    this.points = [];
    this.times = [];
    this.flags = [];
    this.wet = [];
    this.dry = [];
    this.count = 0;
  }

  add(point, time) {
    let i = this.count++;
    while (i > 0 && this.times[i - 1] > time) {
      this.times[i] = this.times[i - 1];
      this.points[i] = this.points[i - 1];
      i--;
    }
    this.times[i] = time;
    this.points[i] = point;
  }
}

class ShoreFaces {
  constructor(capacity) {
    this.data = new Float64Array(capacity * SHORE_FACE_SIZE);
    this.length = 0;
  }

  add(wet, a, b, c) {
    const i = this.length;
    let data = this.data;
    if (i + SHORE_FACE_SIZE > data.length) {
      this.data = new Float64Array(data.length * 2);
      this.data.set(data);
      data = this.data;
    }
    data[i] = Number(wet);
    data[i + 1] = a[0]; data[i + 2] = a[1]; data[i + 3] = a[2];
    data[i + 4] = b[0]; data[i + 5] = b[1]; data[i + 6] = b[2];
    data[i + 7] = c[0]; data[i + 8] = c[1]; data[i + 9] = c[2];
    this.length += SHORE_FACE_SIZE;
  }

  copyRange(data, start, end) {
    const length = end - start;
    if (this.length + length > this.data.length) {
      const enlarged = new Float64Array(Math.max(this.data.length * 2, this.length + length));
      enlarged.set(this.data);
      this.data = enlarged;
    }
    this.data.set(data.subarray(start, end), this.length);
    this.length += length;
  }
}

function gatherNearby(grid, cells, i, j, nearby, includeAll) {
  const { hard, soft, all } = nearby;
  let hardCount = 0, softCount = 0, count = 0;
  for (let y = Math.max(0, j - 1); y <= Math.min(cells - 1, j + 1); y++) {
    for (let x = Math.max(0, i - 1); x <= Math.min(cells - 1, i + 1); x++) {
      const list = grid.get(y * cells + x);
      if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        const edge = list[k];
        if (includeAll) all[count++] = edge;
        if (edge.active) hard[hardCount++] = edge;
        else soft[softCount++] = edge;
      }
    }
  }
  hard.length = hardCount;
  soft.length = softCount;
  all.length = count;
}

const activeEdge = edge => edge.active;

// One scratch workspace serves all shoreline triangles of a single build.
class ShoreRefiner {
  constructor(shore, step, sample, floorSample, wall, landCaps) {
    this.shore = shore;
    this.step = step;
    this.sample = sample;
    this.floorSample = floorSample;
    this.wall = wall;
    this.landCaps = landCaps;
    this.anchors = Array.from({ length: 3 }, () => new ShoreAnchors());
    this.stops = new ShoreAnchors();
    this.polygons = [[], []];
    this.faces = [];
    this.crossings = [];
    this.sides = [];
    this.centre = new Float64Array(3);
    this.vertices = [];
  }

  point(x, y) {
    const index = this.crossingCount++;
    const p = this.crossings[index] ??= new Float64Array(2);
    this.landCaps.delete(p);
    p[0] = x; p[1] = y;
    return p;
  }

  face() {
    const index = this.faceCount++;
    const face = this.faces[index] ??= [];
    face.length = 0;
    return face;
  }

  split(polygon, edge, output) {
    const sides = this.sides;
    let leftCount = 0, rightCount = 0, crossings = 0;
    let prior = distance(edge, polygon[polygon.length - 1]);
    for (let i = 0; i < polygon.length; i++) {
      const d = sides[i] = distance(edge, polygon[i]);
      if (d >= -EPS) leftCount++;
      if (d <= EPS) rightCount++;
      if (prior > EPS && d < -EPS || prior < -EPS && d > EPS) crossings++;
      prior = d;
    }
    if (leftCount + crossings < 3 || rightCount + crossings < 3) {
      output.push(polygon);
      return;
    }
    const left = this.face(), right = this.face();
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[j], b = polygon[i], da = sides[j], db = sides[i];
      if (da > EPS && db < -EPS || da < -EPS && db > EPS) {
        const t = da / (da - db);
        const point = this.point(mix(a[0], b[0], t), mix(a[1], b[1], t));
        left.push(point);
        right.push(point);
      }
      if (db >= -EPS) left.push(b);
      if (db <= EPS) right.push(b);
    }
    output.push(left, right);
  }

  supportEdge(a, b, anchors) {
    anchors.add(a, 0);
    anchors.add(b, 1);
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    for (const edge of this.nearby.all) {
      const p = edge.start, q = edge.end;
      const da = dx * (p[1] - a[1]) - dy * (p[0] - a[0]);
      const db = dx * (q[1] - a[1]) - dy * (q[0] - a[0]);
      if (Math.abs(da) <= EPS) this.addAnchor(anchors, p, a, dx, dy, lengthSquared);
      if (Math.abs(db) <= EPS) this.addAnchor(anchors, q, a, dx, dy, lengthSquared);
      if (da > EPS && db < -EPS || da < -EPS && db > EPS) {
        const t = da / (da - db);
        const point = this.point(mix(p[0], q[0], t), mix(p[1], q[1], t));
        this.addAnchor(anchors, point, a, dx, dy, lengthSquared);
      }
    }
    for (let i = 0; i < anchors.count; i++) anchors.flags[i] = 0;
  }

  addAnchor(anchors, point, a, dx, dy, lengthSquared) {
    const t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared;
    if (t >= -EPS && t <= 1 + EPS) anchors.add(point, t);
  }

  insertShoreEnds(polygon, edges) {
    let result;
    const stops = this.stops;
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      if (result) result.push(a);
      stops.count = 0;
      for (const edge of edges) {
        for (let end = 0; end < 2; end++) {
          const p = end ? edge.end : edge.start;
          if (Math.abs(cross(a, b, p)) > EPS) continue;
          const t = along(a, b, p);
          if (t <= EPS || t >= 1 - EPS) continue;
          let duplicate = false;
          for (let k = 0; k < stops.count; k++) {
            if (Math.abs(stops.times[k] - t) < EPS) {
              duplicate = true;
              break;
            }
          }
          if (!duplicate) stops.add(p, t);
        }
      }
      if (!stops.count) continue;
      if (!result) {
        result = this.face();
        for (let k = 0; k <= i; k++) result.push(polygon[k]);
      }
      for (let k = 0; k < stops.count; k++) result.push(stops.points[k]);
    }
    return result ?? polygon;
  }

  direct(p, wet, bank, inFace = false) {
    if (bank) {
      const base = this.sample(p[0], p[1]);
      const soft = this.nearby.soft;
      const weight = soft.length ? Math.min(1, nearestDistance(soft, p[0], p[1]) / this.step) : 1;
      const target = wet ? Math.min(bank.level - 2, base) : this.landCap(bank, p);
      return mix(base, target, weight);
    }
    return wet ? this.floorSample(p[0], p[1], inFace, this.nearby) : this.sample(p[0], p[1]);
  }

  landCap(edge, p) {
    let cap = this.landCaps.get(p);
    if (cap?.edge !== edge) {
      const height = Math.max(edge.level + 0.1, this.shore.heightOnLand(p[0], p[1], edge.nx, edge.ny, edge.level));
      if (cap) {
        cap.edge = edge;
        cap.height = height;
      } else {
        this.landCaps.set(p, cap = { edge, height });
      }
    }
    return cap.height;
  }

  bankAt(p) {
    const hard = this.nearby.hard;
    for (let i = 0; i < hard.length; i++) if (onSegment(hard[i], p)) return hard[i];
  }

  anchorHeight(anchors, index, wet) {
    const flag = wet ? 1 : 2;
    const heights = wet ? anchors.wet : anchors.dry;
    if (!(anchors.flags[index] & flag)) {
      const point = anchors.points[index];
      heights[index] = this.direct(point, wet, this.bankAt(point));
      anchors.flags[index] |= flag;
    }
    return heights[index];
  }

  height(p, wet, base) {
    const bank = this.bankAt(p);
    if (bank) return this.direct(p, wet, bank);
    const soft = this.nearby.soft;
    for (let i = 0; i < soft.length; i++) if (onSegment(soft[i], p)) return this.direct(p, wet);
    for (let k = 0; k < 3; k++) {
      const a = base[k], b = base[(k + 1) % 3];
      if (Math.abs(cross(a, b, p)) > EPS) continue;
      const anchors = this.anchors[k];
      if (!anchors.count) this.supportEdge(a, b, anchors);
      const t = along(a, b, p);
      for (let i = 1; i < anchors.count; i++) {
        const low = anchors.times[i - 1], high = anchors.times[i];
        if (t <= high && high > low + EPS) {
          return mix(this.anchorHeight(anchors, i - 1, wet), this.anchorHeight(anchors, i, wet),
            (t - low) / (high - low));
        }
      }
    }
    return this.direct(p, wet, undefined, true);
  }

  refine(base, local, nearby, triangles) {
    this.nearby = nearby;
    this.faceCount = this.crossingCount = 0;
    for (const anchors of this.anchors) anchors.count = 0;
    let polygons = this.polygons[0], next = this.polygons[1];
    polygons.length = 1;
    polygons[0] = base;
    for (const edge of local) {
      // Only a finite clipped segment creates a wall. Its supporting line
      // still separates the two water classes inside the base triangle.
      next.length = 0;
      for (let i = 0; i < polygons.length; i++) this.split(polygons[i], edge, next);
      const swap = polygons;
      polygons = next;
      next = swap;
    }
    for (let f = 0; f < polygons.length; f++) {
      const face = polygons[f];
      let x = 0, y = 0;
      for (let i = 0; i < face.length; i++) { x += face[i][0]; y += face[i][1]; }
      const centre = this.centre;
      this.landCaps.delete(centre);
      centre[0] = x / face.length;
      centre[1] = y / face.length;
      const wet = Boolean(this.shore.waterAt(centre[0], centre[1]));
      const polygon = this.insertShoreEnds(face, local);
      const points = this.vertices, count = polygon.length;
      for (let i = 0; i < polygon.length; i++) {
        const p = polygon[i];
        const vertex = points[i] ??= new Float64Array(3);
        vertex[0] = p[0]; vertex[1] = p[1]; vertex[2] = this.height(p, wet, base);
      }
      if (polygon.length > face.length) {
        const middle = centre;
        middle[2] = this.height(centre, wet, base);
        for (let i = 0; i < count; i++) {
          const a = points[i], b = points[(i + 1) % count];
          if (cross(middle, a, b) > EPS ** 2) triangles.add(wet, middle, a, b);
        }
      } else {
        for (let i = 2; i < count; i++) {
          if (cross(points[0], points[i - 1], points[i]) > EPS ** 2) {
            triangles.add(wet, points[0], points[i - 1], points[i]);
          }
        }
      }
      if (wet) continue;
      for (let i = 0; i < count; i++) {
        const next = (i + 1) % count;
        const a = points[i], b = points[next];
        for (let k = 0; k < local.length; k++) {
          const bank = local[k];
          if (!bank.active || !onSegment(bank, a) || !onSegment(bank, b)) continue;
          if (Math.hypot(b[0] - a[0], b[1] - a[1]) > EPS) {
            this.wall(bank.masonry, a, b, this.height(polygon[i], true, base), this.height(polygon[next], true, base));
          }
          break;
        }
      }
    }
  }
}

function side(ax, ay, bx, by, x, y) {
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
}

export function planeHeight(faces, i, x, y) {
  const ax = faces[i + 1], ay = faces[i + 2];
  const bx = faces[i + 4], by = faces[i + 5];
  const cx = faces[i + 7], cy = faces[i + 8];
  const area = side(ax, ay, bx, by, cx, cy);
  const dx = x - ax, dy = y - ay;
  const v = (dx * (cy - ay) - dy * (cx - ax)) / area;
  const w = ((bx - ax) * dy - (by - ay) * dx) / area;
  return faces[i + 3] * (1 - v - w) + faces[i + 6] * v + faces[i + 9] * w;
}

export function renderedTerrainInput(tile, opts) {
  const entry = plans.get(opts);
  const resolved = entry?.tile;
  if (resolved === tile || resolved && resolved.roads === tile.roads &&
      resolved.areas === tile.areas && resolved.landcover === tile.landcover &&
      resolved.zone === tile.zone && resolved.originX === tile.originX && resolved.originY === tile.originY) return entry;
  return { tile: gradeCorridorTerrain(gradeApproachTerrain(gradeTownStreet(beachTerrain(tile)))) };
}

// Roads and areas use the same validated base elevations. Area cut faces
// and protected road cells handle waterfront edits separately.
export function recordRenderedGrid(tile, opts, heights) {
  const entry = plans.get(opts);
  if (entry?.tile === tile) entry.baseHeights = heights;
  else if (tile.level === 1 || tile.level === 2) plans.set(opts, { tile, baseHeights: heights });
}

function addPoolCuts(shore, poolCuts, cells, size, sample) {
  const poolGrid = new Map(), basins = new Map();
  const step = size / cells;
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  let overlapsShore = false, reusedVertices = 0;
  if (shore) for (const key of poolCuts.keys()) {
    if (!shore.patches.has(key)) continue;
    overlapsShore = true;
    break;
  }
  const patches = !overlapsShore && shore ? shore.patches : new Map();
  const faces = new ShoreFaces(overlapsShore || !shore ? (shore?.faceLength ?? 0) / SHORE_FACE_SIZE + 8 * poolCuts.size : 0);
  const keys = overlapsShore ? new Set([...shore.patches.keys(), ...poolCuts.keys()]) : poolCuts.keys();
  if (shore && !overlapsShore) {
    // Keep the existing shoreline prefix. Pool cuts append after the length
    // observed by the original sampler and copy only if capacity runs out.
    faces.data = shore.faces;
    faces.length = shore.faceLength;
  }
  const firstPoolFace = faces.length;
  for (const key of keys) {
    const start = faces.length, replacement = poolCuts.get(key);
    if (replacement) {
      const bottom = [];
      basins.set(key, bottom);
      const x = key % cells, y = Math.floor(key / cells);
      west = Math.min(west, x * step - EPS);
      east = Math.max(east, (x + 1) * step + EPS);
      south = Math.min(south, y * step - EPS);
      north = Math.max(north, (y + 1) * step + EPS);
      for (const { wet, polygon, grid, source, lowered } of replacement) {
        const [a] = polygon;
        for (let i = 2; i < polygon.length; i++) {
          const b = polygon[i - 1], c = polygon[i];
          if (cross(a, b, c) <= 1e-8) continue;
          if (grid) {
            const corners = [source.indexOf(a), source.indexOf(b), source.indexOf(c)];
            poolGrid.set(faces.length, { grid, source, corners });
            for (const corner of corners) reusedVertices += Number(corner >= 0);
          }
          if (lowered) bottom.push(faces.length);
          faces.add(wet, a, b, c);
        }
      }
    } else {
      const { start, end } = shore.patches.get(key);
      faces.copyRange(shore.faces, start, end);
    }
    patches.set(key, { start, end: faces.length });
  }
  const fallback = shore?.heightAt ?? sample;
  return {
    walls: [], floors: new Map(), floorCells: new Set(), cells, size, sample, ...shore,
    patches, faces: faces.data, faceLength: faces.length, poolGrid, firstPoolFace, reusedVertices,
    heightAt(x, y) {
      if (x >= west && x <= east && y >= south && y <= north && x >= 0 && y >= 0 && x <= size && y <= size) {
        const i = Math.min(cells - 1, Math.floor(x / step)), j = Math.min(cells - 1, Math.floor(y / step));
        const west = i > 0 && x - i * step <= EPS ? i - 1 : i;
        const south = j > 0 && y - j * step <= EPS ? j - 1 : j;
        let height = Infinity;
        for (let row = south; row <= j; row++) for (let column = west; column <= i; column++) {
          const key = row * cells + column;
          const bottom = basins.get(key);
          if (!bottom) continue;
          const data = faces.data;
          for (const i of bottom) {
            const ax = data[i + 1], ay = data[i + 2], bx = data[i + 4], by = data[i + 5];
            const cx = data[i + 7], cy = data[i + 8];
            if (side(ax, ay, bx, by, x, y) < -EPS || side(bx, by, cx, cy, x, y) < -EPS ||
                side(cx, cy, ax, ay, x, y) < -EPS) continue;
            height = Math.min(height, planeHeight(data, i, x, y));
          }
        }
        // On the break itself return the basin side of the retaining wall.
        if (height < Infinity) return height;
      }
      return fallback(x, y);
    },
  };
}

export function visualTerrainBreaklines(cuts, n, size, sample, base) {
  const cells = n - 1;
  const patches = cutTerrainTerraces(cuts, cells, size, sample, base);
  if (!patches) return base;
  // Visual cuts keep the existing waterfront collision packet.
  const source = base && { ...base, patches: new Map(base.patches) };
  const composed = addPoolCuts(source, patches, cells, size, sample);
  if (base?.poolGrid?.size) {
    // The second cut can reorder the first cut's faces. Restore only the
    // grid vertices that belong to unmodified patches.
    for (const [key, { start, end }] of base.patches) {
      if (patches.has(key)) continue;
      const offset = composed.patches.get(key).start - start;
      for (let i = start; i < end; i += SHORE_FACE_SIZE) {
        const reuse = base.poolGrid.get(i);
        if (!reuse) continue;
        composed.poolGrid.set(i + offset, reuse);
        for (const corner of reuse.corners) composed.reusedVertices += Number(corner >= 0);
      }
    }
    composed.firstPoolFace = 0;
  }
  return composed;
}

const swimmingPool = area => area.cls === AREA.SWIMMING_POOL;

function saveBreaklines(tile, opts, cells, size, sample, shore) {
  const firstPool = tile.areas?.findIndex(swimmingPool) ?? -1;
  if (firstPool < 0) {
    plans.set(opts, { tile, plan: shore });
    return shore;
  }
  const terraces = poolTerraces(tile, cells, size, sample, shore, firstPool);
  const plan = terraces?.patches ? addPoolCuts(shore, terraces.patches, cells, size, sample) : shore;
  plans.set(opts, { tile, plan, pools: terraces?.pools });
  return plan;
}

export function terrainBreaklines(tile, opts, n, size, sample, draping = false) {
  const cells = n - 1, step = size / cells;
  const previous = plans.get(opts);
  if (previous?.tile === tile) return previous.plan;
  // The worker can pass a downsampled copy to buildTerrain and the full
  // source to buildAreas. Draping must use the grid that was actually cut.
  const rendered = previous?.tile;
  if (draping && rendered && rendered.terrain?.n < n && previous.plan?.size === size &&
      rendered.areas === tile.areas && rendered.landcover === tile.landcover &&
      rendered.zone === tile.zone && rendered.originX === tile.originX && rendered.originY === tile.originY) {
    return previous.plan;
  }
  const shore = waterfrontCells(tile, cells, step, sample);
  const active = [];
  if (shore) for (const [key, list] of shore.grid) {
    if (list.some(activeEdge)) active.push(key);
  }
  if (!active.length) return saveBreaklines(tile, opts, cells, size, sample);
  const mesh = new MeshBatch(tile), floors = new Map(), patches = new Map();
  const nearby = { hard: [], soft: [], all: [] };
  for (const key of active) {
    const i = key % cells, j = Math.floor(key / cells);
    let gathered = false;
    for (let y = j; y <= j + 1; y++) {
      for (let x = i; x <= i + 1; x++) {
        if (!shore.wetNode(x, y)) continue;
        if (!gathered) {
          gatherNearby(shore.grid, cells, i, j, nearby, false);
          gathered = true;
        }
        const east = x * step, north = y * step;
        const bank = closestPiece(nearby.hard, east, north);
        const distance = bank ? pieceDistanceSq(bank, east, north) : Infinity;
        if (distance > EPS ** 2 && nearestDistance(nearby.soft, east, north) ** 2 > distance) {
          const index = y * n + x;
          const base = floors.get(index) ?? sample(east, north), ceiling = bank.level - 2;
          if (ceiling < base - EPS) floors.set(index, ceiling);
        }
      }
    }
  }
  function floorSample(x, y, inFace = false, nearby) {
    const i = Math.round(x / step), j = Math.round(y / step);
    if (Math.abs(x - i * step) <= EPS && Math.abs(y - j * step) <= EPS) return floors.get(j * n + i) ?? sample(x, y);
    const base = sample(x, y);
    if (!inFace) return base;
    const bank = closestPiece(nearby.hard, x, y);
    if (!bank) return base;
    const reach = Math.sqrt(pieceDistanceSq(bank, x, y));
    const protectedReach = nearestDistance(nearby.soft, x, y);
    const weight = Math.max(0, Math.min(1, (protectedReach - reach) / step));
    return bank && weight > 0 ? mix(base, Math.min(bank.level - 2, base), weight) : base;
  }
  function wall(masonry, a, b, bottomA, bottomB) {
    if (a[2] <= bottomA + EPS && b[2] <= bottomB + EPS) return;
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    const bank = mesh.get('gnd.bank');
    const nx = dy / length, nz = dx / length, style = Number(masonry);
    const aTop = bank.vertex(a[0], a[1], a[2], nx, 0, nz, 0, 0, 0, style);
    const aBed = bank.vertex(a[0], a[1], bottomA, nx, 0, nz, 0, 0, 0, style);
    const bTop = bank.vertex(b[0], b[1], b[2], nx, 0, nz, 0, 0, 0, style);
    const bBed = bank.vertex(b[0], b[1], bottomB, nx, 0, nz, 0, 0, 0, style);
    if (a[2] > bottomA + EPS) bank.triangle(aTop, aBed, bTop);
    if (b[2] > bottomB + EPS) bank.triangle(bTop, aBed, bBed);
  }
  const landCaps = new WeakMap();
  const faces = new ShoreFaces(Math.max(32, active.length * 6));
  const refiner = new ShoreRefiner(shore, step, sample, floorSample, wall, landCaps);
  const corners = Array.from({ length: 4 }, () => new Float64Array(2));
  const [sw, se, nw, ne] = corners;
  const lower = [sw, se, nw], upper = [se, ne, nw];
  for (const key of active) {
    const i = key % cells, j = Math.floor(key / cells);
    const x = i * step, y = j * step;
    gatherNearby(shore.grid, cells, i, j, nearby, true);
    for (const corner of corners) landCaps.delete(corner);
    sw[0] = nw[0] = x;
    sw[1] = se[1] = y;
    se[0] = ne[0] = x + step;
    nw[1] = ne[1] = y + step;
    const local = shore.grid.get(key), start = faces.length;
    refiner.refine(lower, local, nearby, faces);
    refiner.refine(upper, local, nearby, faces);
    patches.set(key, { start, end: faces.length });
  }
  const floorCells = new Set();
  for (const node of floors.keys()) {
    const i = node % n, j = Math.floor(node / n);
    for (let y = j - 1; y <= j; y++) {
      for (let x = i - 1; x <= i; x++) {
        if (x >= 0 && x < cells && y >= 0 && y < cells) floorCells.add(y * cells + x);
      }
    }
  }
  const floorFaces = new Map();
  function floorCorners(key) {
    const x = key % cells * step, y = Math.floor(key / cells) * step;
    return [[x, y, floorSample(x, y)], [x + step, y, floorSample(x + step, y)],
      [x, y + step, floorSample(x, y + step)], [x + step, y + step, floorSample(x + step, y + step)]];
  }
  const plan = { patches, faces: faces.data, faceLength: faces.length, floors, floorCells, floorCorners, cells, size, sample, walls: mesh.finish(), heightAt(x, y) {
    const i = Math.min(cells - 1, Math.floor(x / step)), j = Math.min(cells - 1, Math.floor(y / step));
    const key = j * cells + i, pieces = patches.get(key);
    // Disjoint pool cuts can append to the patch table after this sampler
    // has been created. This sampler still represents the original shore.
    if (pieces && pieces.start < faces.length && i >= 0 && j >= 0 && x <= size && y <= size) {
      let wet = -1;
      const data = faces.data;
      // On the break itself return the dry surface when both faces meet.
      for (let k = pieces.start; k < pieces.end; k += SHORE_FACE_SIZE) {
        const ax = data[k + 1], ay = data[k + 2];
        const bx = data[k + 4], by = data[k + 5];
        const cx = data[k + 7], cy = data[k + 8];
        if (side(ax, ay, bx, by, x, y) < -EPS || side(bx, by, cx, cy, x, y) < -EPS ||
            side(cx, cy, ax, ay, x, y) < -EPS) continue;
        if (!data[k]) return planeHeight(data, k, x, y);
        if (wet < 0) wet = k;
      }
      if (wet >= 0) return planeHeight(data, wet, x, y);
    }
    if (floorCells.has(key) && i >= 0 && j >= 0 && x <= size && y <= size) {
      let bed = floorFaces.get(key);
      if (!bed) {
        const [sw, se, nw, ne] = floorCorners(key);
        bed = new ShoreFaces(2);
        bed.add(false, sw, se, nw);
        bed.add(false, se, ne, nw);
        floorFaces.set(key, bed);
      }
      return planeHeight(bed.data, x - bed.data[1] + y - bed.data[2] <= step ? 0 : SHORE_FACE_SIZE, x, y);
    }
    return sample(x, y);
  } };
  return saveBreaklines(tile, opts, cells, size, sample, plan);
}
