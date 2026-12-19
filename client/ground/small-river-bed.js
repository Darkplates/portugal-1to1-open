import { buildSmallRiver, smallRiverPlan } from '../ocean/small-rivers.js';

const CLEARANCE = 0.36;
// Leave room for the falloff to interpolate to unchanged one-metre nodes.
const BANK_REACH = 1.875;
const PADDING = Math.ceil(BANK_REACH);
// Ocean keys plans by the baked tile's vectors and origin. Terrain quality
// can change the render grid without changing that source or its water.
const fields = new WeakMap();

function extendField({ positions: p, indices, attrs }, { west, south, east, north, stride, ceiling, first, last }) {
  const bank = attrs.aWater.array;
  const xs = new Float64Array(4), ys = new Float64Array(4);
  const edges = new Float64Array(20); // South, north, east at each end, east per north.
  for (let k = 0; k < indices.length; k += 3) {
    const a = 3 * indices[k], b = 3 * indices[k + 1], c = 3 * indices[k + 2];
    const x = p[a], y = -p[a + 2], h = p[a + 1];
    const ux = p[b] - x, uy = -p[b + 2] - y, uh = p[b + 1] - h;
    const vx = p[c] - x, vy = -p[c + 2] - y, vh = p[c + 1] - h;
    const inverse = 1 / (ux * vy - uy * vx);
    if (!Number.isFinite(inverse)) continue;
    const dx = (uh * vy - vh * uy) * inverse, dy = (ux * vh - vx * uh) * inverse;

    // Clip the projected triangle at the same zero-bank contour used by
    // the water shader. No footprint tests run when the terrain is emitted.
    let count = 0;
    if (bank[a] >= 0 && bank[b] >= 0 && bank[c] >= 0) {
      xs[0] = x; xs[1] = p[b]; xs[2] = p[c];
      ys[0] = y; ys[1] = -p[b + 2]; ys[2] = -p[c + 2];
      count = 3;
    } else {
      let prior = c;
      for (let j = k; j < k + 3; j++) {
        const next = 3 * indices[j];
        const first = bank[prior], last = bank[next];
        if ((first < 0) !== (last < 0)) {
          const t = first / (first - last);
          xs[count] = p[prior] + (p[next] - p[prior]) * t;
          ys[count++] = -p[prior + 2] + (p[prior + 2] - p[next + 2]) * t;
        }
        if (last >= 0) {
          xs[count] = p[next];
          ys[count++] = -p[next + 2];
        }
        prior = next;
      }
    }
    if (count < 3) continue;
    let low = Infinity, high = -Infinity;
    let edgeLength = 0;
    for (let i = 0, j = count - 1; i < count; j = i++) {
      low = Math.min(low, ys[i]);
      high = Math.max(high, ys[i]);
      const a = ys[j] <= ys[i] ? j : i, b = a === j ? i : j;
      edges[edgeLength++] = ys[a];
      edges[edgeLength++] = ys[b];
      edges[edgeLength++] = xs[a];
      edges[edgeLength++] = xs[b];
      edges[edgeLength++] = (xs[b] - xs[a]) / (ys[b] - ys[a]);
    }

    const firstRow = Math.max(south, Math.floor(low)), lastRow = Math.min(north, Math.ceil(high));
    for (let row = firstRow; row < lastRow; row++) {
      let left = Infinity, right = -Infinity;
      // Intersect the convex wet polygon with a one-metre row, taking its
      // extrema from the original vertices and the two horizontal cuts.
      for (let i = 0; i < edgeLength; i += 5) {
        const y0 = edges[i], y1 = edges[i + 1];
        if (y1 < row || y0 > row + 1) continue;
        const x0 = edges[i + 2], x1 = edges[i + 3], slope = edges[i + 4];
        const lo = row <= y0 ? x0 : row === y1 ? x1 : x0 + (row - y0) * slope;
        const hi = row + 1 >= y1 ? x1 : row + 1 === y0 ? x0 : x0 + (row + 1 - y0) * slope;
        left = Math.min(left, lo, hi);
        right = Math.max(right, lo, hi);
      }
      if (!(right > left)) continue;
      // Round-off at x=0 must not wrap into the end of the preceding row.
      const start = Math.max(west, Math.floor(left)), end = Math.min(east, Math.ceil(right));
      if (start > end) continue;
      const v = row - south;
      if (start < first[v]) first[v] = start;
      if (end > last[v]) last[v] = end;
      if (start < first[v + 1]) first[v + 1] = start;
      if (end > last[v + 1]) last[v + 1] = end;
      let at = v * stride + start - west;
      let height = h - CLEARANCE + (start - x) * dx + (row - y) * dy;
      // A shared corner keeps the lowest of the adjacent water planes.
      // Linear interpolation then keeps both bed triangles below every
      // visible water fragment in the cell, including narrow wet slivers.
      for (let i = start; i <= end; i++, at++, height += dx) {
        ceiling[at] = Math.min(ceiling[at], height);
        ceiling[at + stride] = Math.min(ceiling[at + stride], height + dy);
      }
    }
  }
}

function fieldFor(tile, plan) {
  const cached = fields.get(plan);
  if (cached) return cached;
  const { limits, size } = plan;
  const west = Math.max(0, Math.floor((limits.west - PADDING) / 2) * 2);
  const south = Math.max(0, Math.floor((limits.south - PADDING) / 2) * 2);
  const east = Math.min(size, Math.ceil((limits.east + PADDING) / 2) * 2);
  const north = Math.min(size, Math.ceil((limits.north + PADDING) / 2) * 2);
  const stride = east - west + 1;
  const rows = north - south + 1, length = stride * rows;
  const samples = new Array(length);
  // Capture the source samples Ocean already evaluated. The shoulder
  // interpolates between those points on the same local east/north lattice.
  const surfaces = buildSmallRiver(tile, { ...plan, bankAt(x, y) {
    const point = plan.bankAt(x, y);
    if (x >= west && x <= east && y >= south && y <= north) samples[(y - south) * stride + x - west] = point;
    return point;
  } });
  const first = new Int16Array(rows).fill(east + 2), last = new Int16Array(rows).fill(west - 2);
  const grid = { west, south, east, north, stride, first, last, ceiling: new Float32Array(length).fill(Infinity) };
  for (const mesh of surfaces) extendField(mesh, grid);
  const { ceiling } = grid;
  const dryBank = new Float32Array(ceiling.length);
  const fringe = [];
  const scanFirst = new Int16Array(rows), scanLast = new Int16Array(rows);
  for (let j = 0; j < rows; j++) {
    const southRow = Math.max(0, j - 1), northRow = Math.min(rows - 1, j + 1);
    const start = Math.max(west, Math.min(first[j] - 1, first[southRow], first[northRow]));
    const end = Math.min(east, Math.max(last[j] + 1, last[southRow], last[northRow]));
    scanFirst[j] = start;
    scanLast[j] = end;
    const y = south + j;
    for (let x = start; x <= end; x++) {
      const id = j * stride + x - west;
      if (ceiling[id] < Infinity) continue;
      if (!(x > west && ceiling[id - 1] < Infinity || x < east && ceiling[id + 1] < Infinity ||
          y > south && ceiling[id - stride] < Infinity || y < north && ceiling[id + stride] < Infinity)) continue;
      const dx = x % 2, dy = y % 2, offset = dx + dy * stride;
      const before = samples[id - offset], after = x + dx <= east && y + dy <= north && samples[id + offset];
      const sample = samples[id] ?? (before && after ? undefined : plan.bankAt(x, y));
      const bank = sample ? sample.bank : (before.bank + after.bank) * 0.5;
      const height = sample ? sample.height : (before.height + after.height) * 0.5;
      if (bank <= -BANK_REACH) continue;
      const t = Math.min(1, 1 + bank / BANK_REACH);
      dryBank[id] = 1 - t * t * (3 - 2 * t);
      fringe.push(id, height - CLEARANCE);
    }
  }
  for (let i = 0; i < fringe.length; i += 2) ceiling[fringe[i]] = fringe[i + 1];
  grid.first = scanFirst;
  grid.last = scanLast;
  grid.dryBank = dryBank;
  const result = { surfaces, grid };
  fields.set(plan, result);
  return result;
}

/** Give each payload transferable buffers without detaching the tile cache. */
export function smallRiverSurfaces(tile, plan) {
  const field = fields.get(plan);
  if (!field) return buildSmallRiver(tile, plan);
  return field.surfaces.map(mesh => ({
    ...mesh, positions: mesh.positions.slice(), normals: mesh.normals.slice(),
    indices: mesh.indices.slice(), uvs: mesh.uvs.slice(),
    attrs: { aWater: { ...mesh.attrs.aWater, array: mesh.attrs.aWater.array.slice() } },
  }));
}

export function smallRiverTerrain(tile, n, size, createSampler, previous) {
  const plan = smallRiverPlan(tile);
  const cells = n - 1, step = size / cells;
  if (!plan || plan.size !== size || !Number.isInteger(step) || step < 1 || step > 16) return;
  const { west, south, east, north, stride, ceiling, dryBank, first, last } = fieldFor(tile, plan).grid;
  const heights = new Float32Array(ceiling.length).fill(Infinity);
  const xStart = Math.max(0, Math.floor((west - 1) / step));
  const xEnd = Math.min(cells, Math.ceil((east + 1) / step));
  const yStart = Math.max(0, Math.floor((south - 1) / step));
  const yEnd = Math.min(cells, Math.ceil((north + 1) / step));
  const base = previous?.floors.size ? previous.heightAt : createSampler();
  for (let y = south; y <= north; y++) {
    const j = y - south, row = j * stride;
    for (let x = first[j]; x <= last[j]; x++) {
      const id = row + x - west, limit = ceiling[id];
      if (limit === Infinity) continue;
      const ground = base(x, y);
      if (limit < ground) heights[id] = limit + (ground - limit) * dryBank[id];
    }
  }
  const select = new Uint8Array(cells * cells);
  const patchKeys = [], coarse = [];
  function canKeepNative(start) {
    const sw = heights[start], se = heights[start + 4];
    const nw = heights[start + 4 * stride], ne = heights[start + 4 * stride + 4];
    if (!Number.isFinite(sw + se + nw + ne)) return false;
    for (let v = 0; v <= 4; v++) for (let u = 0; u <= 4; u++) {
      const native = u + v <= 4 ? sw + ((se - sw) * u + (nw - sw) * v) * 0.25
        : ne + ((nw - ne) * (4 - u) + (se - ne) * (4 - v)) * 0.25;
      if (Math.abs(native - heights[start + v * stride + u]) > 0.04) return false;
    }
    return true;
  }
  for (let j = yStart; j < yEnd; j++) {
    const first = (Math.max(south, j * step) - south) * stride;
    const last = (Math.min(north, (j + 1) * step) - south) * stride;
    for (let i = xStart; i < xEnd; i++) {
      const start = Math.max(west, i * step) - west, end = Math.min(east, (i + 1) * step) - west;
      const key = j * cells + i;
      if (previous?.patches.has(key)) continue;
      let changed = false;
      for (let row = first; row <= last && !changed; row += stride) {
        for (let id = row + start; id <= row + end; id++) {
          if (heights[id] === Infinity) continue;
          changed = true;
          break;
        }
      }
      if (!changed) continue;
      select[key] = 1;
      // The 4 m diagonal lies on 1 m triangle edges. If all 25 lowered
      // nodes agree within 4 cm, the native facets retain at least 32 cm
      // of clearance. Keep the fine mesh through the bank and tile joins.
      if (step === 4 && !previous?.floors.size && i > 0 && j > 0 && i < cells - 1 && j < cells - 1 &&
          end - start === 4 && last - first === 4 * stride && canKeepNative(first + start)) {
        coarse.push(first + start);
      } else {
        patchKeys.push(key);
      }
    }
  }

  function straighten(start, along) {
    const h = heights[start], rise = (heights[start + 4 * along] - h) * 0.25;
    for (let i = 1; i < 4; i++) heights[start + i * along] = h + i * rise;
  }
  for (const start of coarse) {
    straighten(start, 1);
    straighten(start + 4 * stride, 1);
    straighten(start, stride);
    straighten(start + 4, stride);
  }

  const fineWest = xStart * step, fineSouth = yStart * step;
  const fineStride = (xEnd - xStart) * step + 1;
  const ids = new Uint32Array(fineStride * ((yEnd - yStart) * step + 1));
  const points = [];
  let border = 0;
  const floors = [];
  for (let y = Math.ceil(south / step) * step; y <= north; y += step) {
    const row = (y - south) * stride;
    for (let x = Math.ceil(west / step) * step; x <= east; x += step) {
      const floor = heights[row + x - west];
      if (floor === Infinity) continue;
      const i = x / step, j = y / step;
      const cell = j * cells + i;
      if (i < cells && j < cells && select[cell] || i > 0 && j < cells && select[cell - 1] ||
          i < cells && j > 0 && select[cell - cells] || i > 0 && j > 0 && select[cell - cells - 1]) {
        floors.push(j * n + i, floor);
      }
    }
  }
  function height(x, y) {
    return x >= west && x <= east && y >= south && y <= north && heights[(y - south) * stride + x - west] < Infinity
      ? heights[(y - south) * stride + x - west] : base(x, y);
  }
  for (const key of patchKeys) {
    const i = key % cells, j = Math.floor(key / cells);
    const east = (i + 1) * step, north = (j + 1) * step;
    border += Number(i === 0) + Number(i === cells - 1) + Number(j === 0) + Number(j === cells - 1);
    for (let y = j * step; y <= north; y++) for (let x = i * step; x <= east; x++) {
      const id = (y - fineSouth) * fineStride + x - fineWest;
      if (ids[id]) continue;
      if (x % step === 0 && y % step === 0) ids[id] = (y / step) * n + x / step + 1;
      else {
        ids[id] = points.length / 2 + n * n + 8 * n + 1;
        points.push(x, y);
      }
    }
  }
  return { patchKeys, height, points, border, fineStride, fineWest, fineSouth, ids, floors };
}

export function addSmallRiverTerrain(river, { positions, normals, uvs, indices }, at, regular, start,
  depth, size, step, cells) {
  const { height, points, patchKeys, fineStride, fineWest, fineSouth, ids } = river;
  const offset = start - regular;
  const uvScale = 65534 / size;
  function write(index, x, y, h, nx, ny, nz) {
    positions[3 * index] = x;
    positions[3 * index + 1] = h;
    positions[3 * index + 2] = -y;
    normals[3 * index] = nx;
    normals[3 * index + 1] = ny;
    normals[3 * index + 2] = nz;
    uvs[2 * index] = 1 + Math.round(x * uvScale);
    uvs[2 * index + 1] = 1 + Math.round(y * uvScale);
  }
  const firstPoint = start;
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i], y = points[i + 1];
    write(start++, x, y, height(x, y), 0, 0, 0);
  }
  function index(id) {
    const value = ids[id] - 1;
    return value < regular ? value : value + offset;
  }
  function nodeHeight(id, x, y) {
    return x >= fineWest && x < fineWest + fineStride && ids[id] ? positions[3 * index(id) + 1] : height(x, y);
  }
  for (let i = 0, p = 3 * firstPoint; i < points.length; i += 2, p += 3) {
    const x = points[i], y = points[i + 1];
    const id = (y - fineSouth) * fineStride + x - fineWest;
    // Fine neighbours already have their final Float32 positions. Only
    // the outside edge of the patch needs another height lookup.
    const east = x < size ? 1 : -1, north = y < size ? 1 : -1;
    const h = positions[p + 1];
    const dx = (nodeHeight(id + east, x + east, y) - h) * east;
    const dy = (nodeHeight(id + north * fineStride, x, y + north) - h) * north;
    const normal = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    normals[p] = -dx * normal;
    normals[p + 1] = normal;
    normals[p + 2] = dy * normal;
  }
  function quad(a, b, c, d) {
    indices[at++] = a;
    indices[at++] = b;
    indices[at++] = c;
    indices[at++] = b;
    indices[at++] = d;
    indices[at++] = c;
  }
  function skirt(x, y, ux, uy, nx, nz) {
    for (let i = 0; i < step; i++, x += ux, y += uy) {
      const a = height(x, y), b = height(x + ux, y + uy);
      write(start, x, y, a, nx, 0, nz);
      write(start + 1, x, y, a - depth, nx, 0, nz);
      write(start + 2, x + ux, y + uy, b, nx, 0, nz);
      write(start + 3, x + ux, y + uy, b - depth, nx, 0, nz);
      quad(start, start + 1, start + 2, start + 3);
      start += 4;
    }
  }
  for (const key of patchKeys) {
    const i = key % cells, j = Math.floor(key / cells), x = i * step, y = j * step;
    const first = (y - fineSouth) * fineStride + x - fineWest;
    for (let v = 0; v < step; v++) for (let u = 0; u < step; u++) {
      const point = first + v * fineStride + u;
      quad(index(point), index(point + 1), index(point + fineStride), index(point + fineStride + 1));
    }
    if (j === 0) skirt(x, y, 1, 0, 0, 1);
    if (i === cells - 1) skirt(x + step, y, 0, 1, 1, 0);
    if (j === cells - 1) skirt(x + step, y + step, -1, 0, 0, -1);
    if (i === 0) skirt(x, y + step, 0, -1, -1, 0);
  }
  return at;
}
