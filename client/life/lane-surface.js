import { terrainSampler } from '../ground/terrain.js';

const CELL = 4;
const STRIDE = 256;
const index = (x, y) => Math.floor(x / CELL) + STRIDE * Math.floor(y / CELL);

// Index the pavement triangles transferred by Ground, including junction and
// square clipping. Road centreline z describes neither a kerb nor a verge.
export function laneSurface(payload, world, selectRanges, referenceBand) {
  const meshes = payload?.meshes;
  if (!meshes?.length) return;
  const { originX, originY } = payload;
  let bins, batches;
  for (const mesh of meshes) {
    const ranges = selectRanges ? selectRanges(mesh) : mesh.laneSurface;
    if (!ranges?.length) continue;
    const { positions, indices } = mesh;
    bins ??= new Map();
    batches ??= [];
    const batch = batches.length;
    batches.push({ positions, indices });
    for (let r = 0; r < ranges.length; r += 2) {
      for (let i = ranges[r]; i < ranges[r + 1]; i += 3) {
        const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
        const x = positions[a], y = -positions[a + 2];
        const bx = positions[b], by = -positions[b + 2], cx = positions[c], cy = -positions[c + 2];
        if (Math.abs((bx - x) * (cy - y) - (by - y) * (cx - x)) < 1e-8) continue;
        const minX = Math.floor(Math.min(x, bx, cx) / CELL), maxX = Math.floor(Math.max(x, bx, cx) / CELL);
        const minY = Math.floor(Math.min(y, by, cy) / CELL), maxY = Math.floor(Math.max(y, by, cy) / CELL);
        for (let row = minY; row <= maxY; row++) for (let col = minX; col <= maxX; col++) {
          const key = col + STRIDE * row;
          let list = bins.get(key);
          if (!list) bins.set(key, list = []);
          list.push(batch, i);
        }
      }
    }
  }
  if (!batches) return;
  const terrain = payload.terrain && terrainSampler(payload);
  return (e, n, fallback) => {
    const x = e - originX, y = n - originY;
    let height = referenceBand === undefined
      ? world?.sampleGround?.(e, n) ?? terrain?.(x, y) ?? -Infinity : undefined;
    let nearest = referenceBand;
    const list = bins.get(index(x, y));
    if (list) for (let i = 0; i < list.length; i += 2) {
      const { positions, indices } = batches[list[i]], offset = list[i + 1];
      const a = indices[offset] * 3, b = indices[offset + 1] * 3, c = indices[offset + 2] * 3;
      const ax = positions[a], ay = -positions[a + 2];
      const bx = positions[b] - ax, by = -positions[b + 2] - ay;
      const cx = positions[c] - ax, cy = -positions[c + 2] - ay;
      const det = bx * cy - by * cx;
      const dx = x - ax, dy = y - ay;
      const v = (dx * cy - dy * cx) / det, w = (bx * dy - by * dx) / det;
      if (v >= -1e-6 && w >= -1e-6 && v + w <= 1 + 1e-6) {
        const floor = positions[a + 1] * (1 - v - w) + positions[b + 1] * v + positions[c + 1] * w;
        if (referenceBand === undefined) height = Math.max(height, floor);
        else if (Math.abs(floor - fallback) < nearest) {
          height = floor;
          nearest = Math.abs(floor - fallback);
        }
      }
    }
    return referenceBand === undefined && !Number.isFinite(height) ? fallback : height;
  };
}
