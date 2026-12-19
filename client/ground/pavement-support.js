import { LC } from '../../shared/enums.js';
import { renderedTerrainInput } from './terrain-breaks.js';
import { finiteTerrainHeights, terrainFacetSampler, terrainGrid, tileSize } from './terrain.js';

// Keep a small positive separation from the rendered ground. The audit
// allows a centimetre for Float32 positions and independent ray sampling.
export const PAVEMENT_CLEARANCE = 0.005;
export const UNSAMPLED_FACET = -2;

class PavementSupport {
  constructor(tile, rendered, plan, facet, pavementHeights) {
    const { n, heights } = terrainGrid(rendered);
    this.n = n;
    this.heights = pavementHeights ?? finiteTerrainHeights(heights);
    this.size = tileSize(rendered);
    this.step = this.size / (n - 1);
    this.scale = (n - 1) / this.size;
    this.facet = facet ?? terrainFacetSampler(rendered);
    this.plan = plan;
    this.cover = tile.landcover;
    this.hasSea = Boolean(this.cover?.cls?.includes(LC.SEA));
    this.profile = undefined;
    this.tread = new Float64Array(12);
    this.interiorDeficit = 0;
    this.spanWest = this.spanEast = this.spanSouth = this.spanNorth = 0;
    this.protectedCell = plan || this.hasSea ? this.isProtected.bind(this) : undefined;
    this.protection = this.protectedCell && new Uint8Array((n - 1) ** 2);
    this.alignedCover = this.cover?.n === n - 1 && Number.isInteger(Math.log2(this.step));
    if (this.protection && (!this.hasSea || this.alignedCover)) {
      const { protection } = this;
      protection.fill(1);
      if (this.hasSea) {
        const { cls } = this.cover;
        for (let i = 0; i < cls.length; i++) if (cls[i] === LC.SEA) protection[i] = 2;
      }
      for (const key of plan?.patches.keys() ?? []) protection[key] = 2;
      for (const key of plan?.floorCells ?? []) protection[key] = 2;
    }
  }

  profileWorkspace(length) {
    let profile = this.profile;
    if (!profile || profile.raise.length < length) {
      const capacity = 2 ** Math.ceil(Math.log2(length));
      profile = { coords: new Float64Array(3 * capacity), raise: new Float64Array(capacity),
        residual: new Float64Array(capacity), ground: new Float64Array(capacity),
        facets: new Int32Array(capacity), across: new Float64Array(capacity), along: new Float64Array(4) };
    } else {
      profile.raise.fill(0, 0, length);
      profile.residual.fill(0, 0, length);
    }
    profile.facets.fill(UNSAMPLED_FACET, 0, length);
    profile.across.fill(-Infinity, 0, length);
    return this.profile = profile;
  }

  sample(x, y, facets, at) {
    return this.gridSample(x * this.scale, y * this.scale, facets, at);
  }

  gridSample(gx, gy, facets, at) {
    const { n, heights } = this;
    const inside = gx >= 0 && gy >= 0 && gx < n - 1 && gy < n - 1;
    const u = inside ? gx : Math.max(0, Math.min(n - 1, gx));
    const v = inside ? gy : Math.max(0, Math.min(n - 1, gy));
    const i = inside ? gx | 0 : Math.min(n - 2, Math.floor(u));
    const j = inside ? gy | 0 : Math.min(n - 2, Math.floor(v));
    const s = u - i, t = v - j, index = j * n + i;
    const se = heights[index + 1], nw = heights[index + n];
    const lower = s + t <= 1;
    if (facets) facets[at] = gx === u && gy === v ? index * 2 + Number(!lower) : -1;
    if (lower) return heights[index] * (1 - s - t) + se * s + nw * t;
    return heights[index + n + 1] * (s + t - 1) + se * (1 - t) + nw * (1 - s);
  }

  isProtected(x, y) {
    const { n, step, size, plan, cover } = this;
    const i = Math.max(0, Math.min(n - 2, Math.floor(x / step)));
    const j = Math.max(0, Math.min(n - 2, Math.floor(y / step)));
    const key = j * (n - 1) + i;
    if (!this.hasSea || this.alignedCover) return this.protection?.[key] === 2;
    if (plan?.patches.has(key) || plan?.floorCells.has(key)) return true;
    const u = Math.max(0, Math.min(cover.n - 1, Math.floor(x * cover.n / size)));
    const v = Math.max(0, Math.min(cover.n - 1, Math.floor(y * cover.n / size)));
    return cover.cls[v * cover.n + u] === LC.SEA;
  }

  protectedBounds(minX, minY, maxX, maxY) {
    const { n, step, protection } = this;
    maxX = Math.min(n - 2, maxX);
    maxY = Math.min(n - 2, maxY);
    for (let j = minY; j <= maxY; j++) for (let i = minX; i <= maxX; i++) {
      const key = j * (n - 1) + i;
      const status = protection[key] || (protection[key] = this.isProtected((i + 0.5) * step, (j + 0.5) * step) ? 2 : 1);
      if (status === 1) return false;
    }
    return true;
  }

  mayIntrude(data, a, b, c, d, tolerance, scale = this.scale) {
    const { n, heights } = this;
    const floor = Math.min(data[a + 2], data[b + 2], data[c + 2], data[d + 2]) + tolerance;
    const west = Math.min(data[a], data[b], data[c], data[d]);
    const south = Math.min(data[a + 1], data[b + 1], data[c + 1], data[d + 1]);
    const east = Math.max(data[a], data[b], data[c], data[d]);
    const north = Math.max(data[a + 1], data[b + 1], data[c + 1], data[d + 1]);
    const firstX = Math.max(0, Math.floor(west * scale)), lastX = Math.min(n - 1, Math.ceil(east * scale));
    const firstY = Math.max(0, Math.floor(south * scale)), lastY = Math.min(n - 1, Math.ceil(north * scale));
    for (let j = firstY; j <= lastY; j++) for (let i = firstX; i <= lastX; i++) {
      if (heights[j * n + i] > floor) return !this.protection ||
        !this.protectedBounds(firstX, firstY, Math.floor(east * scale), Math.floor(north * scale));
    }
    return false;
  }

  spanSupport(data, a, b, tolerance) {
    const { n, heights, protection } = this, c = b + 3, d = a + 3;
    const floor = Math.min(data[a + 2], data[b + 2], data[c + 2], data[d + 2]) + tolerance;
    const west = Math.min(data[a], data[b], data[c], data[d]);
    const east = Math.max(data[a], data[b], data[c], data[d]);
    const south = Math.min(data[a + 1], data[b + 1], data[c + 1], data[d + 1]);
    const north = Math.max(data[a + 1], data[b + 1], data[c + 1], data[d + 1]);
    const end = n - 1;
    // Clamp only off-tile spans. Keeping the usual tile-local bounds
    // integral also gives the height loop a single row stride.
    const inside = west >= 0 && east <= end && south >= 0 && north <= end;
    const firstX = inside ? west | 0 : Math.min(end, Math.max(0, Math.floor(west)));
    const lastX = inside ? Math.ceil(east) : Math.max(0, Math.min(end, Math.ceil(east)));
    const firstY = inside ? south | 0 : Math.min(end, Math.max(0, Math.floor(south)));
    const lastY = inside ? Math.ceil(north) : Math.max(0, Math.min(end, Math.ceil(north)));
    this.spanWest = firstX; this.spanEast = lastX;
    this.spanSouth = firstY; this.spanNorth = lastY;
    // At 4 m resolution most bands fit within a few grid columns. A
    // height test that fails can stop at the first higher node.
    for (let row = firstY * n, stop = lastY * n; row <= stop; row += n) {
      for (let i = row + firstX, last = row + lastX; i <= last; i++) {
        if (heights[i] <= floor) continue;
        // Protected bands keep their engineered grade between stations.
        // Their endpoints can still need support on the dry side.
        if (!protection || inside && firstX < end && firstY < end && protection[firstY * end + firstX] === 1) return 1;
        return this.protectedBounds(firstX, firstY, Math.floor(east), Math.floor(north)) ? -1 : 1;
      }
    }
    return 0;
  }

  spanClearsTerrain(data, a, b, tolerance) {
    const c = b + 3, d = a + 3;
    const x = data[a], y = data[a + 1], h = data[a + 2];
    const dx = data[b] - x, dy = data[b + 1] - y, run2 = dx * dx + dy * dy;
    if (run2 < 0.0625) return false;
    const gradient = (data[b + 2] - h) / run2;
    const east = dx * gradient, north = dy * gradient;
    // This affine lower bound clears both paving triangles if its
    // separation holds at every corner. The same test on the enclosing
    // grid nodes then bounds the entire piecewise-affine terrain.
    const low = Math.min(h, data[b + 2] - east * dx - north * dy,
      data[c + 2] - east * (data[c] - x) - north * (data[c + 1] - y),
      data[d + 2] - east * (data[d] - x) - north * (data[d + 1] - y));
    const { heights, n, spanWest, spanEast, spanSouth, spanNorth } = this;
    const margin = tolerance - 1e-9;
    for (let j = spanSouth; j <= spanNorth; j++) {
      const row = j * n;
      const base = low + margin + north * (j - y);
      for (let i = spanWest; i <= spanEast; i++) {
        if (!(heights[row + i] <= base + east * (i - x))) return false;
      }
    }
    return true;
  }

  segmentDeficit(data, ground, facets, start, end) {
    const { n, heights } = this, size = n - 1;
    const a = start * 3, b = end * 3;
    const ah = data[a + 2], bh = data[b + 2], fa = facets[start], fb = facets[end];
    let deficit = Math.max(ground[start] - ah, ground[end] - bh);
    if (fa >= 0 && fa === fb) return deficit;
    const ax = data[a], ay = data[a + 1], bx = data[b], by = data[b + 1];
    if (fa < 0 || fb < 0) {
      const aInside = ax >= 0 && ay >= 0 && ax <= size && ay <= size;
      const bInside = bx >= 0 && by >= 0 && bx <= size && by <= size;
      if (!aInside || !bInside) {
        deficit = Math.max(aInside ? ground[start] - ah : -Infinity, bInside ? ground[end] - bh : -Infinity);
        return this.edgeCrossings(data, a, b, deficit, Infinity, 1);
      }
    }

    const dx = bx - ax, dy = by - ay, dh = bh - ah;
    // Both endpoints are inside the grid. A crossing can use the incident
    // edge's two elevations directly, with no clamping or further sampling.
    for (let x = (Math.min(ax, bx) | 0) + 1, last = Math.max(ax, bx); x < last; x++) {
      const t = (x - ax) / dx, y = ay + t * dy, j = y | 0;
      const at = j * n + x, f = y - j, h = heights[at];
      const height = j < size ? h + (heights[at + n] - h) * f : h;
      deficit = Math.max(deficit, height - (ah + t * dh));
    }
    for (let y = (Math.min(ay, by) | 0) + 1, last = Math.max(ay, by); y < last; y++) {
      const t = (y - ay) / dy, x = ax + t * dx, i = x | 0;
      const at = y * n + i, f = x - i, h = heights[at];
      const height = i < size ? h + (heights[at + 1] - h) * f : h;
      deficit = Math.max(deficit, height - (ah + t * dh));
    }
    const from = ax + ay, to = bx + by;
    for (let k = (Math.min(from, to) | 0) + 1, last = Math.max(from, to); k < last; k++) {
      const t = (k - from) / (to - from), x = ax + t * dx, y = k - x;
      const i = x | 0, j = y | 0, at = j * n + i;
      const height = i + j === k - 1 && i < size && j < size
        ? heights[at + 1] * (x - i) + heights[at + n] * (y - j) : heights[at];
      deficit = Math.max(deficit, height - (ah + t * dh));
    }
    return deficit;
  }

  edgeCrossings(data, a, b, deficit, stopAt, scale) {
    const { n, heights } = this;
    const ax = data[a] * scale, ay = data[a + 1] * scale, ah = data[a + 2];
    const bx = data[b] * scale, by = data[b + 1] * scale, bh = data[b + 2];
    const dx = bx - ax, dy = by - ay, dh = bh - ah, end = n - 1;
    // At a grid line the height is a 1D interpolation. At a diagonal
    // crossing the two off-axis grid nodes determine the height.
    for (let x = Math.max(0, Math.floor(Math.min(ax, bx)) + 1), last = Math.min(end + 1, Math.max(ax, bx)); x < last; x++) {
      const t = (x - ax) / dx, y = ay + t * dy;
      if (y < -1e-8 || y > end + 1e-8) continue;
      const j = Math.floor(Math.max(0, Math.min(end, y))), at = j * n + x;
      const h = heights[at];
      const height = j < end ? h + (heights[at + n] - h) * (y - j) : h;
      deficit = Math.max(deficit, height - (ah + t * dh));
      if (deficit >= stopAt) return deficit;
    }
    for (let y = Math.max(0, Math.floor(Math.min(ay, by)) + 1), last = Math.min(end + 1, Math.max(ay, by)); y < last; y++) {
      const t = (y - ay) / dy, x = ax + t * dx;
      if (x < -1e-8 || x > end + 1e-8) continue;
      const i = Math.floor(Math.max(0, Math.min(end, x))), at = y * n + i;
      const h = heights[at];
      const height = i < end ? h + (heights[at + 1] - h) * (x - i) : h;
      deficit = Math.max(deficit, height - (ah + t * dh));
      if (deficit >= stopAt) return deficit;
    }
    const from = ax + ay, to = bx + by;
    for (let k = Math.max(0, Math.floor(Math.min(from, to)) + 1), last = Math.min(2 * end + 1, Math.max(from, to)); k < last; k++) {
      const t = (k - from) / (to - from), x = ax + t * dx, y = k - x;
      if (x < -1e-8 || y < -1e-8 || x > end + 1e-8 || y > end + 1e-8) continue;
      const i = Math.floor(Math.max(0, Math.min(end, x))), j = Math.floor(Math.max(0, Math.min(end, y)));
      const at = j * n + i;
      const height = i + j === k - 1 && i < end && j < end
        ? heights[at + 1] * (x - i) + heights[at + n] * (y - j) : heights[at];
      deficit = Math.max(deficit, height - (ah + t * dh));
      if (deficit >= stopAt) return deficit;
    }
    return deficit;
  }

  gridNodeDeficit(data, a, b, c, deficit) {
    const { n, heights } = this;
    const ax = data[a], ay = data[a + 1], bx = data[b], by = data[b + 1], cx = data[c], cy = data[c + 1];
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(n - 1, Math.floor(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(n - 1, Math.floor(Math.max(ay, by, cy)));
    if (x0 > x1 || y0 > y1) return deficit;
    const dx = bx - ax, dy = by - ay, ex = cx - ax, ey = cy - ay;
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < this.scale * this.scale * 1e-8) return deficit;
    const inv = 1 / det, ah = data[a + 2], bh = data[b + 2], ch = data[c + 2];
    const ab = bh - ah, ac = ch - ah, lowest = Math.min(ah, bh, ch);
    for (let j = y0; j <= y1; j++) {
      const y = j - ay, row = j * n;
      for (let i = x0; i <= x1; i++) {
        const height = heights[row + i];
        if (height <= lowest + deficit) continue;
        const x = i - ax;
        const u = (x * ey - y * ex) * inv, v = (dx * y - dy * x) * inv;
        if (u >= 0 && v >= 0 && u + v <= 1) deficit = Math.max(deficit, height - (ah + u * ab + v * ac));
      }
    }
    return deficit;
  }

  triangleBound(data, a, b, c, deficit) {
    const { n, step, heights } = this;
    const ax = data[a], ay = data[a + 1], ah = data[a + 2];
    const bx = data[b], by = data[b + 1], bh = data[b + 2];
    const cx = data[c], cy = data[c + 1], ch = data[c + 2];
    const dx = bx - ax, dy = by - ay, ex = cx - ax, ey = cy - ay;
    const det = dx * ey - dy * ex;
    this.interiorDeficit = deficit;
    if (Math.abs(det) < 1e-8) return deficit;
    const inv = 1 / det, ab = bh - ah, ac = ch - ah;
    const slopeX = (ab * ey - ac * dy) * inv, slopeY = (ac * dx - ab * ex) * inv;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) / step));
    const x1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx, cx) / step));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) / step));
    const y1 = Math.min(n - 1, Math.ceil(Math.max(ay, by, cy) / step));
    let upper = deficit;
    for (let j = y0; j <= y1; j++) {
      const y = j * step - ay, rowHeight = ah + slopeY * y;
      for (let i = x0; i <= x1; i++) {
        const x = i * step - ax;
        const gap = heights[j * n + i] - (rowHeight + slopeX * x);
        if (gap <= deficit) continue;
        // Extending the paving plane to all four corners of each crossed
        // cell bounds the deficit inside it. Interior grid nodes also
        // contribute directly to the exact maximum.
        upper = Math.max(upper, gap);
        const u = (x * ey - y * ex) * inv, v = (dx * y - dy * x) * inv;
        if (u >= 0 && v >= 0 && u + v <= 1) deficit = gap;
      }
    }
    this.interiorDeficit = deficit;
    return upper;
  }

  triangleDeficit(data, a, b, c, tolerance, repairAbove) {
    const { size } = this;
    const upper = this.triangleBound(data, a, b, c, tolerance);
    let deficit = this.interiorDeficit;
    if (deficit >= upper || deficit > repairAbove) return deficit;
    // Along each edge, the next extremum can only be at a paving corner,
    // grid line, or SE-to-NW terrain diagonal.
    const stopAt = Math.min(upper, repairAbove + 1e-9);
    for (let edge = 0; edge < 3; edge++) {
      const start = edge === 0 ? a : edge === 1 ? b : c;
      const end = edge === 0 ? b : edge === 1 ? c : a;
      const x0 = data[start], y0 = data[start + 1], h0 = data[start + 2];
      if (x0 >= 0 && y0 >= 0 && x0 <= size && y0 <= size) {
        deficit = Math.max(deficit, this.sample(x0, y0) - h0);
      }
      if (deficit >= upper || deficit > repairAbove) return deficit;
      deficit = this.edgeCrossings(data, start, end, deficit, stopAt, this.scale);
      if (deficit >= upper || deficit > repairAbove) return deficit;
    }
    return deficit;
  }
}

export function pavementSupport(tile, opts, facet) {
  const { tile: rendered, plan, baseHeights } = renderedTerrainInput(tile, opts);
  return new PavementSupport(tile, rendered, plan, facet, baseHeights);
}
