/** Rebuild moved vertex normals in float, then encode for the existing attribute. */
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
      const vertex = indices[j];
      if (!moved[vertex]) continue;
      const k = vertex * 3;
      sums[k] += x;
      sums[k + 1] += y;
      sums[k + 2] += z;
    }
  }
  const normals = source.slice();
  const packed = normals instanceof Int8Array;
  const unit = packed ? 127 : 1;
  for (let i = 0; i < moved.length; i++) {
    const p = i * 3;
    const ox = source[p], oy = source[p + 1], oz = source[p + 2];
    const oldLengthSquared = ox * ox + oy * oy + oz * oz;
    const valid = Number.isFinite(oldLengthSquared) && oldLengthSquared > unit * unit * .25;
    if (moved[i]) {
      const x = sums[p], y = sums[p + 1], z = sums[p + 2];
      const length = Math.hypot(x, y, z);
      if (Number.isFinite(length) && length > 1e-8) {
        const sign = x * ox + y * oy + z * oz < 0 ? -1 : 1;
        const scale = sign * unit / length;
        normals[p] = packed ? Math.round(x * scale) : x * scale;
        normals[p + 1] = packed ? Math.round(y * scale) : y * scale;
        normals[p + 2] = packed ? Math.round(z * scale) : z * scale;
        continue;
      }
    }
    // Unused or degenerate raster vertices may have no contributing face.
    if (!valid) {
      normals[p] = normals[p + 2] = 0;
      normals[p + 1] = unit;
    }
  }
  return normals;
}
