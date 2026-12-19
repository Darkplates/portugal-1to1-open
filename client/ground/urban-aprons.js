import { ARCH, BF, LC, RF } from '../../shared/enums.js';
import { scale } from '../engine/quality-budgets.js';
import { hasSidewalk, roadKind, roadWidth } from './styles.js';
import { rasterRings, rasterStreet } from './urban-cover.js';
import { SIDEWALK_WIDTH } from './water-footprint.js';

export const APRON_STYLE = Object.freeze({ slab: 37, worn: 38, face: 39 });
const WIDTH = 2.45;
const RISE = 0.14;
const BASE_SEGMENTS = { low: 0, medium: 0, high: 1500 };
const HOUSING = new Set([ARCH.GENERIC, ARCH.POMBALINE_BLOCK, ARCH.HISTORIC_TOWNHOUSE,
  ARCH.ART_DECO_APARTMENT, ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY, ARCH.TOWER,
  ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.TERRACED_HOUSE]);
const residential = kind => kind === LC.RESIDENTIAL || kind === LC.BUILTUP;

function outwardOffsets(ring, hole) {
  const side = ring.length / 2, normals = new Float64Array(ring.length), offsets = new Float64Array(ring.length);
  let area = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2)
    area += ring[j] * ring[i + 1] - ring[j + 1] * ring[i];
  if (!Number.isFinite(area) || Math.abs(area) < 1) return;
  const sign = (area > 0) === hole ? -1 : 1;
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length, dx = ring[j] - ring[i], dy = ring[j + 1] - ring[i + 1];
    const length = Math.hypot(dx, dy);
    if (length < 0.02) continue;
    normals[i] = sign * dy / length;
    normals[i + 1] = -sign * dx / length;
  }
  for (let i = 0; i < side; i++) {
    const j = (i + side - 1) % side * 2, k = i * 2;
    const ax = normals[j], ay = normals[j + 1], bx = normals[k], by = normals[k + 1];
    const limit = Math.max(0.65, 1 + ax * bx + ay * by);
    offsets[k] = (ax + bx) / limit * WIDTH;
    offsets[k + 1] = (ay + by) / limit * WIDTH;
  }
  return offsets;
}

function clipPolygon(points, size) {
  for (let axis = 0; axis < 2; axis++) for (const limit of [0, size]) {
    if (!points.length) return points;
    const sign = limit === 0 ? 1 : -1;
    const output = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[j], b = points[i];
      const da = (a[axis] - limit) * sign, db = (b[axis] - limit) * sign;
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        const point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        point[axis] = limit;
        output.push(point);
      }
      if (db >= 0) output.push(b);
    }
    points = output;
  }
  return points;
}

function curbFace(writer, a, b, sample, inside, size) {
  let first = 0, last = 1;
  for (let axis = 0; axis < 2; axis++) {
    const delta = b[axis] - a[axis];
    if (Math.abs(delta) < 1e-8) {
      if (a[axis] < 0 || a[axis] > size) return;
      continue;
    }
    const min = -a[axis] / delta, max = (size - a[axis]) / delta;
    first = Math.max(first, Math.min(min, max));
    last = Math.min(last, Math.max(min, max));
  }
  if (last - first <= 1e-6) return;
  const x = a[0] + (b[0] - a[0]) * first, y = a[1] + (b[1] - a[1]) * first;
  const u = a[0] + (b[0] - a[0]) * last, v = a[1] + (b[1] - a[1]) * last;
  const left = [x, y, sample(x, y)], right = [u, v, sample(u, v)];
  const topLeft = [x, y, left[2] + RISE], topRight = [u, v, right[2] + RISE];
  if ((u - x) * (inside[1] - y) - (v - y) * (inside[0] - x) > 0)
    writer.styledQuad(left, right, topRight, topLeft, APRON_STYLE.face);
  else writer.styledQuad(right, left, topLeft, topRight, APRON_STYLE.face);
}

function strip(writer, innerA, outerA, outerB, innerB, sample, size, style) {
  const points = [innerA, outerA, outerB, innerB];
  if (points.every(([x, y]) => x >= 0 && x <= size && y >= 0 && y <= size)) {
    for (const point of points) point[2] = sample(point[0], point[1]) + RISE;
    writer.styledQuad(innerA, outerA, outerB, innerB, style, true);
  } else {
    const clipped = clipPolygon(points, size);
    if (clipped.length < 3) return;
    const first = writer.vertexCount;
    for (const [x, y] of clipped) writer.vertex(x, y, sample(x, y) + RISE, 0, 1, 0, 0, 0, style);
    for (let i = 2; i < clipped.length; i++) {
      const a = clipped[0], b = clipped[i - 1], c = clipped[i];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (cross > 1e-7) writer.triangle(first, first + i - 1, first + i);
      else if (cross < -1e-7) writer.triangle(first, first + i, first + i - 1);
    }
  }
  curbFace(writer, outerA, outerB, sample, innerA, size);
}

/** Raised residential paving is an ordinary opaque Ground area mesh. */
export function residentialAprons(batch, sample, size, quality, breaks) {
  const tile = batch.tile;
  const grid = tile.landcover;
  if ((quality !== 'high' && quality !== 'ultra') || !tile.buildings?.length ||
      !grid?.n || !grid.cls?.some(residential)) return;
  let budget = scale(BASE_SEGMENTS, quality);
  const side = Math.ceil(size / 2), step = size / side;
  const footprints = new Uint8Array(side ** 2), protectedSurface = new Uint8Array(side ** 2);
  for (const building of tile.buildings)
    rasterRings([building.ring, ...(building.holes ?? [])], footprints, side, step, 1);
  for (const area of tile.areas ?? []) rasterRings(area.rings, protectedSurface, side, step, 1);
  for (const road of tile.roads ?? []) {
    const kind = roadKind(road);
    if (!kind || road.layer || road.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE)) continue;
    const extra = kind === 'road' && (hasSidewalk(road, 1) || hasSidewalk(road, -1)) ? 2 * SIDEWALK_WIDTH : 0;
    rasterStreet({ pts: road.pts, width: roadWidth(road, kind) + extra }, protectedSurface, side, step);
  }
  const gridScale = grid.n / size;
  const maskScale = 1 / step;
  const maskIndex = (x, y) => Math.min(side - 1, Math.max(0, Math.floor(y * maskScale))) * side +
    Math.min(side - 1, Math.max(0, Math.floor(x * maskScale)));
  function open(x, y, checkBuilding) {
    x = Math.max(0, Math.min(size - 1e-6, x));
    y = Math.max(0, Math.min(size - 1e-6, y));
    const cell = maskIndex(x, y);
    if (breaks) {
      const i = Math.floor(x * breaks.cells / size), j = Math.floor(y * breaks.cells / size);
      const key = j * breaks.cells + i;
      if (breaks.patches.has(key) || breaks.floorCells.has(key)) return false;
    }
    return (!checkBuilding || !footprints[cell]) && !protectedSurface[cell] &&
      !protectedSurface[maskIndex(x - 0.6, y)] && !protectedSurface[maskIndex(x + 0.6, y)] &&
      !protectedSurface[maskIndex(x, y - 0.6)] && !protectedSurface[maskIndex(x, y + 0.6)] &&
      residential(grid.cls[Math.floor(y * gridScale) * grid.n + Math.floor(x * gridScale)]);
  }
  const sectionSize = quality === 'ultra' ? 2 : 3;
  for (const building of tile.buildings) {
    if (!HOUSING.has(building.archetype ?? ARCH.GENERIC) ||
        building.flags & (BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND)) continue;
    const rings = [building.ring, ...(building.holes ?? [])];
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      if (!ring || ring.length < 6) continue;
      const offset = outwardOffsets(ring, r > 0);
      if (!offset) continue;
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const x = ring[j], y = ring[j + 1], dx = ring[i] - x, dy = ring[i + 1] - y;
        const length = Math.hypot(dx, dy);
        if (!(length > 0.15)) continue;
        const nx = offset[j], ny = offset[j + 1];
        const ox = offset[i] - nx, oy = offset[i + 1] - ny;
        const parts = Math.ceil(length / sectionSize), entrances = Math.max(1, Math.round(length / 13));
        for (let k = 0; k < parts; k++) {
          const a = k / parts, b = (k + 1) / parts, mid = (a + b) / 2;
          const mx = x + dx * mid, my = y + dy * mid, ux = nx + ox * mid, uy = ny + oy * mid;
          if (mx < -3 || mx > size + 3 || my < -3 || my > size + 3 ||
              !open(mx + ux * 0.38, my + uy * 0.38, false) ||
              !open(mx + ux * 0.72, my + uy * 0.72, true) ||
              !open(mx + ux, my + uy, true)) continue;
          const innerA = [x + dx * a, y + dy * a], innerB = [x + dx * b, y + dy * b];
          const outerA = [innerA[0] + nx + ox * a, innerA[1] + ny + oy * a];
          const outerB = [innerB[0] + nx + ox * b, innerB[1] + ny + oy * b];
          if (!open(...outerA, true) || !open(...outerB, true)) continue;
          if (budget-- === 0) return;
          const worn = length >= 8 && Math.abs(mid * entrances % 1 - 0.5) * length / entrances < 0.72;
          strip(batch.get('gnd.kerb'), innerA, outerA, outerB, innerB, sample, size,
            worn ? APRON_STYLE.worn : APRON_STYLE.slab);
        }
      }
    }
  }
}
