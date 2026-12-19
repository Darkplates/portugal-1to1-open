import { project } from '../../../shared/geo.js';

export const BENAGIL_EYE = project(0, -8.42371786, 37.08720299);

// Surveyed way 1252844828, vertices 787–803, in metres relative to the
// skylight. The four inland controls close the shell under the plateau.
const rim = [
  [-47, -26], [-25, -42], [16, -42], [47, -28],
  [50.4, 20.77], [30.4, 31.3], [27.13, 38.38], [24.53, 44],
  [16.74, 52.01], [11.44, 53.47], [9.51, 50.1], [5.02, 52.3],
  [1.2, 55.73], [-4.19, 57.61], [-8.18, 64.63], [-12.42, 64.62],
  [-16.81, 59.42], [-22.21, 39.41], [-32.81, 28.89], [-39.58, 27.01], [-42.25, 24.26],
];

export function benagilRadius(x, z) {
  let distance = Infinity;
  for (let i = 0; i < rim.length; i++) {
    const [ax, az] = rim[i], [bx, bz] = rim[(i + 1) % rim.length];
    const dx = bx - ax, dz = bz - az;
    const cross = x * dz - z * dx;
    if (Math.abs(cross) < 1e-8) continue;
    const edge = (ax * z - az * x) / cross;
    if (edge < 0 || edge > 1) continue;
    const ray = (ax * dz - az * dx) / cross;
    if (ray > 0) distance = Math.min(distance, ray);
  }
  return distance;
}

/** Lower the visible raster below the surveyed shell and its two sea mouths. */
export function benagilBed(e, n, original) {
  const x = e - BENAGIL_EYE[0], z = BENAGIL_EYE[1] - n;
  const distance = Math.hypot(x, z);
  if (distance > 81 || original <= -1.35) return original;
  if (distance < 1) return -1.35;
  const coast = benagilRadius(x / distance, z / distance);
  const marine = z > 0 ? Math.min(1, z / distance * 3.2) : 0;
  const cut = coast * (0.65 + 0.35 * marine) + 6 * marine;
  const blend = Math.max(0, Math.min(1, (distance - cut) / (10 - 5 * marine)));
  return -1.35 + (original + 1.35) * blend * blend * (3 - 2 * blend);
}
