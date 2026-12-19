import { forecourts } from './forecourts.js';
import { quayDetail } from './quays.js';
import { paintParking, plantIsland } from './roadside.js';
import { AREA, ZONE } from '../../shared/enums.js';
import { waterProfileForFeature } from '../ocean/water-optics.js';
import { MeshBatch } from './buffers.js';
import { DECK_AREA_LIFT, waterfrontDecks } from './decks.js';
import { cuboBasin, cuboPlazaRings } from './inland-water-surfaces.js';
import { resortWalk } from './approach.js';
import { hasLimestoneFan, hasSquareBorder, isRegionalSquarePattern, PAVING_MOTIF, selectPavingPattern, writePavingBorder } from './paving.js';
import { triangulateRings } from './polygons.js';
import { seafrontPaving } from './seafront-paving.js';
import { promenadePavement, promenadeWall } from './promenade-repairs.js';
import { managedPitch, turfArea } from './turf.js';
import { buildSolarMeshes } from './solar-panels.js';
import { solarTilePlan } from './solar-source.js';
import { squareCoverClip } from './square-cover.js';
import { writePoolWalls } from './pool-terraces.js';
import { areaSurfaceKey, PAVING, pavingRegion } from './styles.js';
import { terrainGrid, terrainSampler, tileSize } from './terrain.js';
import { renderedTerrainInput, terrainBreaklines } from './terrain-breaks.js';
import { SHORE_FACE_SIZE } from './waterfront-collision.js';
import { residentialAprons } from './urban-aprons.js';
import { enableUrbanCourtDetail } from './urban-open.js';

const AREA_LIFT = DECK_AREA_LIFT;
const FOOTWAY_LIFT = 0.021;
const NAMED_PLAZA_LIFT = 0.047;

// Most clipped vertices repeat. Store the two quantized coordinates directly,
// so the hot path does not allocate boxed keys for the individual intersections.
class AreaVertices {
  constructor(capacity = 4096) {
    this.east = new Int32Array(capacity);
    this.north = new Int32Array(capacity);
    this.index = new Uint32Array(capacity);
    this.count = 0;
  }

  clear() {
    this.index.fill(0);
    this.count = 0;
  }

  slot(east, north) {
    const mask = this.index.length - 1;
    let k = (Math.imul(east, 0x9e3779b1) ^ Math.imul(north, 0x85ebca77)) >>> 0;
    k = (k ^ (k >>> 16)) & mask;
    while (this.index[k] && (this.east[k] !== east || this.north[k] !== north)) k = (k + 1) & mask;
    return k;
  }

  set(slot, east, north, index) {
    this.east[slot] = east;
    this.north[slot] = north;
    this.index[slot] = index;
    if (++this.count * 2 < this.index.length) return;
    const previousEast = this.east, previousNorth = this.north, previousIndex = this.index;
    const capacity = previousIndex.length * 2;
    this.east = new Int32Array(capacity);
    this.north = new Int32Array(capacity);
    this.index = new Uint32Array(capacity);
    for (let i = 0; i < previousIndex.length; i++) {
      if (!previousIndex[i]) continue;
      const e = previousEast[i], n = previousNorth[i];
      const k = this.slot(e, n);
      this.east[k] = e;
      this.north[k] = n;
      this.index[k] = previousIndex[i];
    }
  }
}

function clip(source, count, output, nx, ny, limit) {
  if (count < 6) return 0;
  let written = 0;
  let ax = source[count - 2];
  let ay = source[count - 1];
  let a = ax * nx + ay * ny - limit;
  for (let i = 0; i < count; i += 2) {
    const bx = source[i];
    const by = source[i + 1];
    const b = bx * nx + by * ny - limit;
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
      const t = a / (a - b);
      output[written++] = ax + (bx - ax) * t;
      output[written++] = ay + (by - ay) * t;
    }
    if (b <= 0) {
      output[written++] = bx;
      output[written++] = by;
    }
    ax = bx;
    ay = by;
    a = b;
  }
  return written;
}

// A row or column clip only needs the coordinate on its clipped axis.
function clipAxis(source, count, output, axis, sign, limit) {
  if (count < 6) return 0;
  let written = 0;
  let ax = source[count - 2], ay = source[count - 1];
  let a = source[count - 2 + axis] * sign - limit;
  for (let i = 0; i < count; i += 2) {
    const bx = source[i], by = source[i + 1];
    const b = source[i + axis] * sign - limit;
    if (a < 0 && b > 0 || a > 0 && b < 0) {
      const t = a / (a - b);
      output[written++] = ax + (bx - ax) * t;
      output[written++] = ay + (by - ay) * t;
    }
    if (b <= 0) {
      output[written++] = bx;
      output[written++] = by;
    }
    ax = bx;
    ay = by;
    a = b;
  }
  return written;
}

// Clip against both vertical boundaries in one pass. Each east intersection
// uses the west-clipped endpoints that the two-pass clip would have used.
function clipColumn(row, count, output, west, east) {
  let written = 0, westCount = 0;
  for (let i = 0, j = count - 2; i < count; j = i, i += 2) {
    let ax = row[j], ay = row[j + 1], bx = row[i], by = row[i + 1];
    const wa = west - ax, wb = west - bx;
    if (wb > 0 && wa >= 0) continue;
    if (wa > 0 && wb === 0) {
      // The previous west-clipped point is also inside the east boundary.
      ax = bx;
      ay = by;
    } else if (wa < 0 && wb > 0 || wa > 0 && wb < 0) {
      const t = wa / (wa - wb);
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      if (wb > 0) {
        bx = x;
        by = y;
      } else {
        output[written++] = x;
        output[written++] = y;
        westCount += 2;
        ax = x;
        ay = y;
      }
    }
    westCount += 2;
    const a = ax - east, b = bx - east;
    if (a < 0 && b > 0 || a > 0 && b < 0) {
      const t = a / (a - b);
      output[written++] = ax + (bx - ax) * t;
      output[written++] = ay + (by - ay) * t;
    }
    if (b <= 0) {
      output[written++] = bx;
      output[written++] = by;
    }
  }
  return westCount < 6 ? 0 : written;
}

// Four bounds, three clipping equations, twice the face area and a packed normal.
const SUPPORT_SIZE = 17;
function areaSupport(faces, i, data, at) {
  const ax = faces[i + 1], ay = faces[i + 2], bx = faces[i + 4], by = faces[i + 5];
  const cx = faces[i + 7], cy = faces[i + 8], margin = 1e-8;
  data[at] = Math.min(ax, bx, cx) - margin;
  data[at + 1] = Math.max(ax, bx, cx) + margin;
  data[at + 2] = Math.min(ay, by, cy) - margin;
  data[at + 3] = Math.max(ay, by, cy) + margin;
  const abx = by - ay, aby = ax - bx;
  const bcx = cy - by, bcy = bx - cx;
  const cax = ay - cy, cay = cx - ax;
  data[at + 4] = abx; data[at + 5] = aby; data[at + 6] = abx * ax + aby * ay;
  data[at + 7] = bcx; data[at + 8] = bcy; data[at + 9] = bcx * bx + bcy * by;
  data[at + 10] = cax; data[at + 11] = cay; data[at + 12] = cax * cx + cay * cy;
  const dx = bx - ax, dy = by - ay, ex = cx - ax, ey = cy - ay;
  const ab = faces[i + 6] - faces[i + 3], ac = faces[i + 9] - faces[i + 3];
  const area = dx * ey - dy * ex;
  const sx = (ab * ey - ac * dy) / area, sy = (ac * dx - ab * ex) / area;
  const inverse = 1 / Math.sqrt(sx * sx + sy * sy + 1);
  data[at + 13] = area;
  data[at + 14] = Math.round(-sx * inverse * 127);
  data[at + 15] = Math.round(inverse * 127);
  data[at + 16] = Math.round(sy * inverse * 127);
}

// Both faces meet on the same line. Compute each diagonal crossing once and
// preserve the vertex order of the two individual half-plane clips.
function splitDiagonal(cell, count, limit, low, high, lengths, shared) {
  let lowCount = 0, highCount = 0;
  let ax = cell[count - 2], ay = cell[count - 1], a = ax + ay - limit;
  for (let i = 0; i < count; i += 2) {
    const bx = cell[i], by = cell[i + 1], b = bx + by - limit;
    if (a < 0 && b > 0 || a > 0 && b < 0) {
      const t = a / (a - b);
      shared[highCount / 2] = lowCount / 2 + 1;
      low[lowCount++] = high[highCount++] = ax + (bx - ax) * t;
      low[lowCount++] = high[highCount++] = ay + (by - ay) * t;
    }
    if (b <= 0) {
      low[lowCount++] = bx;
      low[lowCount++] = by;
    }
    if (b >= 0) {
      shared[highCount / 2] = b === 0 ? lowCount / 2 : 0;
      high[highCount++] = bx;
      high[highCount++] = by;
    }
    ax = bx;
    ay = by;
    a = b;
  }
  lengths[0] = lowCount;
  lengths[1] = highCount;
}

// Fill whole terrain cells directly. Only intersections with the actual
// polygon boundary need clipping against the source triangulation.
function markInterior(rings, count, step, cuts, scratch) {
  const { cellFlags: flags, interiorEnds: ends, runs, crossings, crossingCounts } = scratch;
  const outer = rings[0];
  if (count < 4 || rings.some(ring => !ring || ring.length < 6 || ring.length % 2 || !ring.every(Number.isFinite))) return 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < outer.length; i += 2) {
    minX = Math.min(minX, outer[i]); maxX = Math.max(maxX, outer[i]);
    minY = Math.min(minY, outer[i + 1]); maxY = Math.max(maxY, outer[i + 1]);
  }
  if ((maxX - minX) * (maxY - minY) < 48 * step ** 2) return 0;
  flags.fill(0, 0, count ** 2);
  crossingCounts.fill(0, 0, count);
  const epsilon = 1e-8;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ax = ring[j], ay = ring[j + 1], bx = ring[i], by = ring[i + 1];
      const low = Math.min(ay, by), high = Math.max(ay, by);
      const start = Math.max(0, Math.floor((low - epsilon) / step));
      const end = Math.min(count - 1, Math.floor((high + epsilon) / step));
      if (ay === by) {
        const first = Math.max(0, Math.floor((Math.min(ax, bx) - epsilon) / step));
        const last = Math.min(count - 1, Math.floor((Math.max(ax, bx) + epsilon) / step));
        if (first <= last) for (let row = start; row <= end; row++) flags.fill(1, row * count + first, row * count + last + 1);
        continue;
      }
      const slope = (bx - ax) / (by - ay);
      for (let row = start; row <= end; row++) {
        const bottom = row * step, middle = bottom + step * 0.5;
        if (low <= middle && middle < high) {
          const xs = crossings[row] ??= [];
          const e = ax + (middle - ay) * slope;
          let k = crossingCounts[row]++;
          while (k > 0 && xs[k - 1] > e) {
            xs[k] = xs[k - 1];
            k--;
          }
          xs[k] = e;
        }
        const west = ax + (Math.max(low, bottom) - ay) * slope;
        const east = ax + (Math.min(high, bottom + step) - ay) * slope;
        const first = Math.max(0, Math.floor((Math.min(west, east) - epsilon) / step));
        const last = Math.min(count - 1, Math.floor((Math.max(west, east) + epsilon) / step));
        if (first <= last) flags.fill(1, row * count + first, row * count + last + 1);
      }
    }
  }
  const patches = cuts?.areaPatches, floors = cuts?.areaFloors;
  let interiorCells = 0;
  for (let row = 0; row < count; row++) {
    const xs = crossings[row], length = crossingCounts[row];
    for (let i = 1; i < length; i += 2) {
      const start = Math.max(0, Math.ceil(xs[i - 1] / step - 0.5));
      const end = Math.min(count - 1, Math.floor(xs[i] / step - 0.5));
      const base = row * count;
      let run = base + start;
      for (let key = run; key <= base + end + 1; key++) {
        if (key <= base + end && !flags[key] && !patches?.[key] && !floors?.[key]) continue;
        if (key > run) {
          flags.fill(2, run, key);
          ends.fill(key - base, run, key);
          runs.push(run, key);
          interiorCells += key - run;
        }
        run = key + 1;
      }
    }
  }
  return interiorCells;
}

export function flatWaterArea(writer, area, sample, type, terrace) {
  const { points, indices } = terrace?.points ? terrace : triangulateRings(area.rings);
  if (!indices.length) return;
  const height = terrace?.level ?? (Number.isFinite(area.z) ? area.z : sample(...points[0]));
  const first = writer.vertexCount;
  const profile = waterProfileForFeature(area, type === 2);
  for (const [x, y] of points) writer.vertex(x, y, height, 0, 1, 0, 20, type, profile);
  for (let i = 0; i < indices.length; i += 3) writer.triangle(first + indices[i], first + indices[i + 1], first + indices[i + 2]);
}

function drape(writer, area, surface, cellCount, step, scratch, pattern, cuts, lift, work, floor = -Infinity, geometry) {
  const { points, indices } = geometry ?? triangulateRings(area.rings);
  if (!indices.length) return;
  const tint = writer.key === 'gnd.grass' && pattern > 0 ? pattern :
    managedPitch(area) ? 3 : area.cls === AREA.PITCH ? 1 : 0;
  const firstVertex = writer.vertexCount;
  const { triangle, lowerRow, row, lowerCell, cell, piece, vertices, gradient, gridVertices, cache, cellFlags,
    interiorEnds, diagonalLengths, runs, leftPiece, shared, lowVertices } = scratch;
  cache.clear();
  // Grid corners recur in both diagonal clips and across the source
  // triangulation. Direct indexing avoids hashing these common vertices.
  const gridStride = cellCount + 1;
  gridVertices.fill(0, 0, gridStride ** 2);
  const gridShift = Math.log2(step * 4096);
  const compact = Number.isInteger(gridShift) && gridShift >= 0 && gridShift < 31;
  const gridMask = compact ? (1 << gridShift) - 1 : 0;
  runs.length = 0;
  const interior = compact && !geometry ? markInterior(area.rings, cellCount, step, cuts, scratch) : 0;
  if (interior >= 256) writer.reserveAreaCells(interior);
  let overflow;
  let clippedCells = 0, gridSampleHits = 0, gridSampleMisses = 0, diagonalReuses = 0;
  let cutFaceClips = 0, cutFaceRejections = 0, fusedColumnClips = 0;
  const patches = cuts?.areaPatches;
  const floors = cuts?.areaFloors;
  function writeVertex(x, y, height, dx, dy) {
    if (height < floor) return writer.areaVertex(x, y, floor + lift, 0, 127, 0);
    const inverse = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    return writer.areaVertex(x, y, height + lift, Math.round(-dx * inverse * 127),
      Math.round(inverse * 127), Math.round(dy * inverse * 127));
  }
  function baseVertex(x, y) {
    const height = surface.sample(x, y, gradient);
    return writeVertex(x, y, height, gradient[0], gradient[1]);
  }
  function gridSample(key, x, y) {
    const offset = key * 3;
    const normals = surface.normals;
    if (surface.sampled[key]) {
      if (work) gridSampleHits++;
    } else {
      if (work) gridSampleMisses++;
      const h = surface.sample(x, y, gradient), dx = gradient[0], dy = gradient[1];
      const inverse = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      surface.heights[key] = h;
      normals[offset] = Math.round(-dx * inverse * 127);
      normals[offset + 1] = Math.round(inverse * 127);
      normals[offset + 2] = Math.round(dy * inverse * 127);
      surface.sampled[key] = 1;
    }
    const height = surface.heights[key];
    if (height < floor) return writer.areaVertex(x, y, floor + lift, 0, 127, 0);
    return writer.areaVertex(x, y, height + lift, normals[offset], normals[offset + 1], normals[offset + 2]);
  }
  function gridVertex(i, j) {
    const key = j * gridStride + i;
    return (gridVertices[key] ||= gridSample(key, i * step, j * step) + 1) - 1;
  }
  function surfaceVertex(x, y, face, lowered) {
    if (face !== undefined) {
      // Reuse the clipping coefficients as triangle edge deltas for the
      // barycentric sample, and use one packed normal for the whole face.
      const { faces, supports } = cuts, at = face / SHORE_FACE_SIZE * SUPPORT_SIZE;
      const dx = x - faces[face + 1], dy = y - faces[face + 2], area = supports[at + 13];
      const v = (dx * -supports[at + 10] - dy * supports[at + 11]) / area;
      const w = (-supports[at + 5] * dy - supports[at + 4] * dx) / area;
      const h = faces[face + 3] * (1 - v - w) + faces[face + 6] * v + faces[face + 9] * w;
      return writer.areaVertex(x, y, h + lift, supports[at + 14], supports[at + 15], supports[at + 16]);
    }
    if (lowered) {
      const dx = (cuts.heightAt(x + 1, y) - cuts.heightAt(x - 1, y)) * 0.5;
      const dy = (cuts.heightAt(x, y + 1) - cuts.heightAt(x, y - 1)) * 0.5;
      return writeVertex(x, y, cuts.heightAt(x, y), dx, dy);
    }
    return baseVertex(x, y);
  }
  function vertexAt(polygon, at, face, wet, lowered) {
    const x = polygon[at], y = polygon[at + 1];
    const east = Math.round(x * 4096), north = Math.round(y * 4096);
    if (compact && !wet && ((east | north) & gridMask) === 0) {
      const gx = east >> gridShift, gy = north >> gridShift;
      if (gx >= 0 && gx <= cellCount && gy >= 0 && gy <= cellCount) {
        const key = gy * gridStride + gx;
        if (gridVertices[key]) return gridVertices[key] - 1;
        const index = face === undefined && !lowered && x === gx * step && y === gy * step
          ? gridSample(key, x, y)
          : surfaceVertex(x, y, face, lowered);
        gridVertices[key] = index + 1;
        return index;
      }
    }
    const tag = 2 * north + Number(wet);
    if ((east | 0) !== east || (tag | 0) !== tag) {
      const key = `${east}/${tag}`;
      overflow ??= new Map();
      let index = overflow.get(key);
      if (index === undefined) {
        index = surfaceVertex(x, y, face, lowered);
        overflow.set(key, index);
      }
      return index;
    }
    const slot = cache.slot(east, tag);
    let index = cache.index[slot];
    if (!index) {
      index = surfaceVertex(x, y, face, lowered) + 1;
      cache.set(slot, east, tag, index);
    }
    return index - 1;
  }
  function resolveVertex(i, polygon, face, wet, lowered, linked) {
    if (linked && shared[i]) {
      if (work) diagonalReuses++;
      return lowVertices[shared[i] - 1];
    }
    return vertexAt(polygon, i * 2, face, wet, lowered);
  }
  function emit(count, polygon, face, wet = false, lowered = false, linked, output = vertices) {
    if (count < 6) return;
    const x0 = polygon[0], y0 = polygon[1];
    if (count === 6) {
      const cross = (polygon[2] - x0) * (polygon[5] - y0) - (polygon[3] - y0) * (polygon[4] - x0);
      if (cross <= 1e-8) return;
      const a = output[0] = resolveVertex(0, polygon, face, wet, lowered, linked);
      const b = output[1] = resolveVertex(1, polygon, face, wet, lowered, linked);
      const c = output[2] = resolveVertex(2, polygon, face, wet, lowered, linked);
      if (a !== b && a !== c && b !== c) writer.triangle(a, b, c);
      return true;
    }
    for (let i = 0; i < count / 2; i++) output[i] = resolveVertex(i, polygon, face, wet, lowered, linked);
    for (let i = 4; i < count; i += 2) {
      const a = output[0];
      const b = output[i / 2 - 1];
      const c = output[i / 2];
      const cross = (polygon[i - 2] - x0) * (polygon[i + 1] - y0) - (polygon[i - 1] - y0) * (polygon[i] - x0);
      if (cross > 1e-8 && a !== b && a !== c && b !== c) writer.triangle(a, b, c);
    }
    return true;
  }

  function emitCutCell(polygon, cellLength, patch, key) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < cellLength; i += 2) {
      minX = Math.min(minX, polygon[i]); maxX = Math.max(maxX, polygon[i]);
      minY = Math.min(minY, polygon[i + 1]); maxY = Math.max(maxY, polygon[i + 1]);
    }
    const { faces, supports, areaReady } = cuts;
    const ready = areaReady[key];
    let at = patch.start / SHORE_FACE_SIZE * SUPPORT_SIZE;
    for (let face = patch.start; face < patch.end; face += SHORE_FACE_SIZE, at += SUPPORT_SIZE) {
      if (!ready) areaSupport(faces, face, supports, at);
      if (maxX < supports[at] || minX > supports[at + 1] ||
          maxY < supports[at + 2] || minY > supports[at + 3]) {
        if (work) cutFaceRejections++;
        continue;
      }
      if (work) cutFaceClips++;
      let source = polygon, output = lowerCell, count = cellLength;
      for (let i = at + 4; i < at + 13 && count >= 6; i += 3) {
        count = clip(source, count, output, supports[i], supports[i + 1], supports[i + 2]);
        source = output;
        output = output === lowerCell ? piece : lowerCell;
      }
      emit(count, source, face, faces[face] === 1);
    }
    areaReady[key] = 1;
  }

  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const point = points[indices[i + j]];
      triangle[j * 2] = point[0];
      triangle[j * 2 + 1] = point[1];
    }
    const minY = Math.min(triangle[1], triangle[3], triangle[5]);
    const maxY = Math.max(triangle[1], triangle[3], triangle[5]);
    const south = Math.max(0, Math.floor(minY / step));
    const north = Math.min(cellCount - 1, Math.floor(maxY / step));
    for (let j = south; j <= north; j++) {
      const bottom = j * step;
      const aboveBottom = minY >= bottom;
      const source = aboveBottom ? triangle : lowerRow;
      const clipped = aboveBottom ? 6 : clipAxis(triangle, 6, lowerRow, 1, -1, -bottom);
      const belowTop = maxY <= bottom + step;
      const rowCount = belowTop ? clipped : clipAxis(source, clipped, row, 1, 1, bottom + step);
      if (rowCount < 6) continue;
      const rowPolygon = belowTop ? source : row;
      let minimum = Infinity;
      let maximum = -Infinity;
      for (let k = 0; k < rowCount; k += 2) {
        minimum = Math.min(minimum, rowPolygon[k]);
        maximum = Math.max(maximum, rowPolygon[k]);
      }
      const west = Math.max(0, Math.floor(minimum / step));
      const east = Math.min(cellCount - 1, Math.floor(maximum / step));
      const fuse = step >= 1e-4 && minimum >= -1e6 && maximum <= 1e6;
      const rowKey = j * cellCount;
      for (let k = west; k <= east; k++) {
        if (interior) while (k <= east && cellFlags[rowKey + k] === 2) k = interiorEnds[rowKey + k];
        if (k > east) break;
        if (work) clippedCells++;
        const key = rowKey + k;
        const left = k * step;
        const leftClipped = minimum < left, rightClipped = maximum > left + step;
        let polygon, cellLength;
        if (fuse && leftClipped && rightClipped) {
          polygon = cell;
          cellLength = clipColumn(rowPolygon, rowCount, cell, left, left + step);
          if (work) fusedColumnClips++;
        } else {
          const source = leftClipped ? leftPiece : rowPolygon;
          const widthCount = leftClipped ? clipAxis(rowPolygon, rowCount, leftPiece, 0, -1, -left) : rowCount;
          polygon = rightClipped ? cell : source;
          cellLength = rightClipped ? clipAxis(source, widthCount, cell, 0, 1, left + step) : widthCount;
        }
        if (cellLength < 6) continue;
        const supports = patches?.[key];
        if (supports) {
          emitCutCell(polygon, cellLength, supports, key);
          continue;
        }
        // The terrain's diagonal joins its southeast and northwest vertices.
        // Each resulting face follows one terrain plane, including sharp breaks.
        const diagonal = left + bottom + step;
        const lowered = floors?.[key] === 1;
        splitDiagonal(polygon, cellLength, diagonal, piece, lowerCell, diagonalLengths, shared);
        const low = emit(diagonalLengths[0], piece, undefined, false, lowered, false, lowVertices);
        emit(diagonalLengths[1], lowerCell, undefined, false, lowered, low);
      }
    }
  }
  if (interior) {
    for (let r = 0; r < runs.length; r += 2) {
      const start = runs[r], end = runs[r + 1];
      const j = Math.floor(start / cellCount), base = j * cellCount;
      let sw = gridVertex(start - base, j);
      let nw;
      for (let i = start - base; i < end - base; i++) {
        const se = gridVertex(i + 1, j);
        if (i === start - base) nw = gridVertex(i, j + 1);
        const ne = gridVertex(i + 1, j + 1);
        writer.triangle(sw, se, nw);
        writer.triangle(se, ne, nw);
        sw = se;
        nw = ne;
      }
    }
  }
  writer.styleArea(firstVertex, pattern, tint);
  if (work) {
    work.clippedCells += clippedCells;
    work.interiorCells += interior;
    work.gridSampleHits += gridSampleHits;
    work.gridSampleMisses += gridSampleMisses;
    work.diagonalReuses += diagonalReuses;
    work.cutFaceClips += cutFaceClips;
    work.cutFaceRejections += cutFaceRejections;
    work.fusedColumnClips += fusedColumnClips;
  }
}

// One workspace per worker. Drape resets its vertex cache and all used
// ranges on each polygon. No workspace arrays reach the emitted meshes.
let drapeWorkspace;

function drapeSurface(previous, sample, n) {
  const count = n * n;
  const surface = previous?.sampled.length === count ? previous : {
    heights: new Float64Array(count), normals: new Int8Array(3 * count), sampled: new Uint8Array(count),
  };
  surface.sample = sample;
  surface.sampled.fill(0);
  return surface;
}

export function buildAreas(tile, opts = {}) {
  const level = opts.level ?? tile.level ?? 0;
  if (level >= 3) return [];
  const solar = solarTilePlan(tile);
  if (level !== 0) {
    if (!solar.sites.length) return [];
    const { tile: rendered, baseHeights } = renderedTerrainInput(tile, opts);
    return buildSolarMeshes(tile, solar.sites, level, terrainSampler(rendered, true, baseHeights));
  }
  const batch = new MeshBatch(tile, true);
  const cellCount = terrainGrid(tile).n - 1;
  const size = tileSize(tile), step = size / cellCount;
  const { tile: rendered, baseHeights } = renderedTerrainInput(tile, opts);
  const sample = terrainSampler(tile, true, rendered === tile ? baseHeights : undefined);
  const renderCells = terrainGrid(rendered).n - 1;
  const renderSample = rendered === tile ? sample : terrainSampler(rendered, true, baseHeights);
  const plan = terrainBreaklines(rendered, opts, renderCells + 1, size, renderSample, true);
  const { pools } = renderedTerrainInput(rendered, opts);
  const region = pavingRegion(tile);
  const work = opts.areaWork;
  if (work) Object.assign(work, {
    clippedCells: 0, interiorCells: 0, gridSampleHits: 0, gridSampleMisses: 0, diagonalReuses: 0,
    cutFaceClips: 0, cutFaceRejections: 0, fusedColumnClips: 0,
  });
  let base, cutSurface;
  const polygon = () => new Float64Array(20);
  const scratch = drapeWorkspace?.crossingCounts.length === cellCount ? drapeWorkspace : {
    triangle: polygon(), lowerRow: polygon(), row: polygon(), lowerCell: polygon(),
    cell: polygon(), piece: polygon(), leftPiece: polygon(),
    vertices: new Uint32Array(10), lowVertices: new Uint32Array(10), shared: new Uint8Array(10),
    gradient: new Float64Array(2), diagonalLengths: new Uint8Array(2),
    gridVertices: new Uint32Array((cellCount + 1) ** 2), cache: new AreaVertices(),
    cellFlags: new Uint8Array(cellCount ** 2), interiorEnds: new Uint32Array(cellCount ** 2), runs: [],
    crossings: new Array(cellCount), crossingCounts: new Uint32Array(cellCount),
  };
  drapeWorkspace = undefined;
  let cuts;
  if (plan) {
    const count = plan.cells ** 2;
    const areaPatches = scratch.areaPatches?.length === count ? scratch.areaPatches : (scratch.areaPatches = new Array(count));
    const areaFloors = scratch.areaFloors?.length === count ? scratch.areaFloors : (scratch.areaFloors = new Uint8Array(count));
    const areaReady = scratch.areaReady?.length === count ? scratch.areaReady : (scratch.areaReady = new Uint8Array(count));
    areaFloors.fill(0);
    areaReady.fill(0);
    for (const [key, patch] of plan.patches) areaPatches[key] = patch;
    for (const key of plan.floorCells) areaFloors[key] = 1;
    const length = plan.faceLength / SHORE_FACE_SIZE * SUPPORT_SIZE;
    if (!(scratch.supports?.length >= length)) scratch.supports = new Float64Array(length);
    cuts = { faces: plan.faces, heightAt: plan.heightAt, areaPatches, areaFloors, areaReady, supports: scratch.supports };
  }
  const waterfront = waterfrontDecks(tile).areas;
  const fans = tile.zone === ZONE.MAINLAND && !opts.waterfrontCollision && !waterfront.size &&
    (opts.quality === 'high' || opts.quality === 'ultra');
  const promenade = region.lisbon ? undefined : seafrontPaving(tile);
  const clipCover = squareCoverClip(tile, region);
  const cubo = cuboBasin(tile);
  const detail=forecourts?.(batch,plan?.heightAt??renderSample);
  let pavingBorders, pavingFans;
  for (const area of tile.areas ?? []) {
    if (solar.suppressed.has(area)) continue;
    const paved = area.cls === AREA.PLAZA || area.cls === AREA.FOOTWAY_AREA;
    const waves = paved && (promenade?.(area) || resortWalk(tile,area));
    const motif = waves ? PAVING_MOTIF.SEAFRONT_WAVES : paved ? selectPavingPattern(tile.zone, area, region) : 0;
    const turf = turfArea(tile, area);
    const key = turf ? 'gnd.grass' : waves || isRegionalSquarePattern(motif) ? 'gnd.calcada' : areaSurfaceKey(area, region);
    if (!key || area.cls === AREA.WATER) {
      if (area.cls === AREA.GARDEN || area.cls === AREA.GRASS) plantIsland(batch, area, tile.roads ?? [], sample, detail);
      continue;
    }
    if (area.cls === AREA.SWIMMING_POOL) {
      const terrace = pools?.get(area);
      flatWaterArea(batch.get(key), area, sample, 2, terrace);
      if (terrace?.rim?.length) writePoolWalls(batch.get('gnd.kerb'), terrace, region.kerb);
    } else {
      const deck = waterfront.get(area);
      const floor = deck?.deckFloor;
      const pier = area.cls === AREA.PIER || floor !== undefined;
      const support = pier ? undefined : cuts;
      const count = pier ? cellCount : renderCells;
      // Named squares can cover separately mapped plaza relations and
      // footways. Give each layer a stable depth while retaining its footprint.
      const lift = turf ? 0.009 : floor !== undefined || key !== 'gnd.calcada' ? AREA_LIFT : area.cls === AREA.FOOTWAY_AREA ? FOOTWAY_LIFT
        : area.cls === AREA.PLAZA && area.name ? NAMED_PLAZA_LIFT : AREA_LIFT;
      const sampler = pier || rendered === tile ? (base ??= drapeSurface(scratch.baseSurface, sample, cellCount + 1))
        : (cutSurface ??= drapeSurface(scratch.cutSurface, renderSample, count + 1));
      const writer = batch.get(key);
      const pattern = turf || (key === 'gnd.sett' ? region.sett + (pier ? 20 : 0) : key === 'gnd.calcada' ? motif : area.cls === AREA.SAND ? 1 : 0);
      const start = writer.vertexCount;
      const rings = cuboPlazaRings(area, cubo);
      const geometry = promenadePavement(tile, area, rings) ?? clipCover?.(area);
      drape(writer, rings === area.rings ? area : { ...area, rings }, sampler, count, count === cellCount ? step : size / count, scratch,
        pattern, support, lift, work, floor, geometry);
      if (deck?.promenadeWall) promenadeWall(batch.get('gnd.bank'), area, size, floor + lift, renderSample);
      if (area.cls === AREA.PARKING && !detail?.skip(area)) {
        const grid=paintParking(writer, start, area);
        detail?.parking(writer,start,area,grid);
      }
      if (fans && key === 'gnd.calcada' && area.cls === AREA.FOOTWAY_AREA &&
          (pattern === PAVING.DIAGONAL || pattern === PAVING_MOTIF.PLAIN) &&
          writer.vertexCount > start && hasLimestoneFan(area.id))
        (pavingFans ??= []).push(start, writer.vertexCount);
      if (key === 'gnd.calcada' && hasSquareBorder(pattern, area.id) && writer.vertexCount > start &&
          (area.cls === AREA.PLAZA || isRegionalSquarePattern(pattern))) {
        (pavingBorders ??= []).push({ start, end: writer.vertexCount, outer: area.rings[0] });
      }
    }
  }
  detail?.fuel();
  quayDetail?.(batch,plan,renderSample);
  // The historic shore and waterfront support passes own their paving.
  const historicShore = region.lisbon && plan?.walls.length;
  // The bitmap pass follows this geometry pass on the same decoded tile.
  enableUrbanCourtDetail(tile, !historicShore && !waterfront.size && !opts.waterfrontCollision ? opts.quality : undefined);
  if (!historicShore && !waterfront.size && !opts.waterfrontCollision)
    residentialAprons(batch, renderSample, size, opts.quality, plan);
  const meshes = batch.finish();
  batch.release();
  if (pavingFans) {
    const mesh = meshes.find(mesh => mesh.key === 'gnd.calcada');
    const array = new Uint8Array(mesh.positions.length / 3);
    for (let i = 0; i < pavingFans.length; i += 2) array.fill(1, pavingFans[i], pavingFans[i + 1]);
    mesh.attrs.aPavingFan = { array, itemSize: 1 };
  }
  if (pavingBorders) {
    const mesh = meshes.find(mesh => mesh.key === 'gnd.calcada');
    const array = new Float32Array(mesh.positions.length / 3 * 2);
    for (const { start, end, outer } of pavingBorders) {
      writePavingBorder(array, mesh.positions, start, end, outer, size);
    }
    mesh.attrs.aPavingEdges = { array, itemSize: 2 };
  }
  if (cellCount <= 128 && scratch.cache.index.length <= 65536) {
    if (cuts) for (const key of plan.patches.keys()) cuts.areaPatches[key] = undefined;
    if (base) {
      base.sample = undefined;
      scratch.baseSurface = base;
    }
    if (cutSurface) {
      cutSurface.sample = undefined;
      scratch.cutSurface = cutSurface;
    }
    if (scratch.supports?.length > 2 ** 19) scratch.supports = undefined;
    drapeWorkspace = scratch;
  }
  if (solar.sites.length) meshes.push(...buildSolarMeshes(tile, solar.sites, level, renderSample));
  return meshes;
}
