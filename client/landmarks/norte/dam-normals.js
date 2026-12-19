/** Rebuild moved vertex normals in floating point and retain the source layout. */
export function fitDamNormals(before, after, indices, source) {
  const moved = new Uint8Array(after.length / 3);
  for (let i = 0; i < moved.length; i++) moved[i] = Number(before[3 * i + 1] !== after[3 * i + 1]);
  const sums = new Float32Array(after.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (!(moved[a] || moved[b] || moved[c])) continue;
    const p = 3 * a, q = 3 * b, r = 3 * c;
    const ux = after[q] - after[p], uy = after[q + 1] - after[p + 1], uz = after[q + 2] - after[p + 2];
    const vx = after[r] - after[p], vy = after[r + 1] - after[p + 1], vz = after[r + 2] - after[p + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (let j = i; j < i + 3; j++) {
      if (!moved[indices[j]]) continue;
      const offset = 3 * indices[j];
      sums[offset] += x;
      sums[offset + 1] += y;
      sums[offset + 2] += z;
    }
  }

  const normals = source.slice();
  const packed = source instanceof Int8Array;
  const unit = packed ? 127 : 1;
  for (let i = 0; i < moved.length; i++) {
    const p = 3 * i, x = sums[p], y = sums[p + 1], z = sums[p + 2];
    const original = Math.hypot(source[p], source[p + 1], source[p + 2]);
    const usable = original > unit * .5 && Number.isFinite(original);
    if (!moved[i] && usable) continue;
    const length = Math.hypot(x, y, z);
    if (!(length > 1e-8 && Number.isFinite(length))) {
      // The grid can retain unreferenced samples after waterfront clipping.
      if (usable) continue;
      normals[p] = normals[p + 2] = 0;
      normals[p + 1] = unit;
      continue;
    }
    const dot = x * source[p] + y * source[p + 1] + z * source[p + 2];
    const scale = (dot < 0 ? -unit : unit) / length;
    normals[p] = packed ? Math.round(x * scale) : x * scale;
    normals[p + 1] = packed ? Math.round(y * scale) : y * scale;
    normals[p + 2] = packed ? Math.round(z * scale) : z * scale;
  }
  return normals;
}
