export const SHORE_EPSILON = 1e-5;
export const SHORE_FACE_SIZE = 10;
const USE_BAKED_WATER = -1;

export function packWaterfrontCollision(plan) {
  const keys = Uint32Array.from(new Set([...plan.patches.keys(), ...plan.floorCells])).sort();
  const offsets = new Uint32Array(keys.length + 1);
  for (let i = 0; i < keys.length; i++) {
    const patches = plan.patches.get(keys[i]);
    // Keep the lowered grid as a fallback where rounding leaves a gap.
    const count = patches ? (patches.end - patches.start) / SHORE_FACE_SIZE : 0;
    offsets[i + 1] = offsets[i] + count + (plan.floorCells.has(keys[i]) ? 2 : 0);
  }
  const faces = new Float64Array(offsets.at(-1) * SHORE_FACE_SIZE);
  let at = 0;
  function write(wet, [a, b, c]) {
    faces[at] = wet;
    faces.set(a, at + 1);
    faces.set(b, at + 4);
    faces.set(c, at + 7);
    at += SHORE_FACE_SIZE;
  }
  for (const key of keys) {
    const patch = plan.patches.get(key);
    if (patch) {
      faces.set(plan.faces.subarray(patch.start, patch.end), at);
      at += patch.end - patch.start;
    }
    if (plan.floorCells.has(key)) {
      const [sw, se, nw, ne] = plan.floorCorners(key);
      write(USE_BAKED_WATER, [sw, se, nw]);
      write(USE_BAKED_WATER, [se, ne, nw]);
    }
  }
  return { size: plan.size, cells: plan.cells, keys, offsets, faces };
}

/** Sample a packed L0 waterfront in tile-local metres. Undefined uses baked ground. */
export function sampleWaterfront(data, x, y) {
  if (!data || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > data.size || y > data.size) return;
  const { size, cells, keys, offsets, faces } = data;
  const step = size / cells;
  const i = Math.min(cells - 1, Math.floor(x / step)), j = Math.min(cells - 1, Math.floor(y / step));
  const key = j * cells + i;
  let low = 0, high = keys.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (keys[middle] < key) low = middle + 1;
    else high = middle;
  }
  if (keys[low] !== key) return;

  let wet;
  for (let face = offsets[low]; face < offsets[low + 1]; face++) {
    const at = face * SHORE_FACE_SIZE;
    const side = faces[at];
    if (side === USE_BAKED_WATER && wet) return wet;
    const ax = faces[at + 1], ay = faces[at + 2], ah = faces[at + 3];
    const bx = faces[at + 4], by = faces[at + 5], bh = faces[at + 6];
    const cx = faces[at + 7], cy = faces[at + 8], ch = faces[at + 9];
    const ab = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    const bc = (cx - bx) * (y - by) - (cy - by) * (x - bx);
    const ca = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
    if (ab < -SHORE_EPSILON || bc < -SHORE_EPSILON || ca < -SHORE_EPSILON) continue;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const v = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
    const w = ab / area;
    const h = ah * (1 - v - w) + bh * v + ch * w;
    if (side === USE_BAKED_WATER) return { h };
    if (side === 0) return { h, water: false };
    wet ??= { h, water: true };
  }
  return wet;
}
