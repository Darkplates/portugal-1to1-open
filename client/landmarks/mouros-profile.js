export const CURTAIN_HALF_WIDTH = .8;
export const FOUNDATION_DEPTH = .60;

/** Return the two edges of the wall at a mitred centreline station. */
export function curtainEdges(before, at, next) {
  const ax = at[0] - before[0], az = at[1] - before[1];
  const bx = next[0] - at[0], bz = next[1] - at[1];
  const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
  const nx = -az / la, nz = ax / la;
  const mx = nx - bz / lb, mz = nz + bx / lb;
  const denominator = nx * mx + nz * mz;
  const scale = CURTAIN_HALF_WIDTH / Math.max(denominator, .7);
  return [[at[0] + mx * scale, at[1] + mz * scale], [at[0] - mx * scale, at[1] - mz * scale]];
}
