import { signedArea, turn } from './polygon.js';

// A footprint inside a one-metre strip has area <= half its perimeter.
// Most houses fail this cheap bound. For candidates, a minimum-width
// strip is parallel to an edge of the convex hull, even for concave lots.
export function isSliver(ring) {
  let perimeter = 0;
  for (let a = ring.at(-1), i = 0; i < ring.length; i++) {
    const b = ring[i];
    perimeter += Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    a = b;
  }
  if (2 * Math.abs(signedArea(ring)) >= perimeter) return false;
  const points = ring.slice().sort(([x, y], [u, v]) => x - u || y - v);
  const hull = [];
  for (let side = 0; side < 2; side++) {
    const start = hull.length;
    for (const p of points) {
      while (hull.length >= start + 2 && turn(hull.at(-2), hull.at(-1), p) <= 0) hull.pop();
      hull.push(p);
    }
    hull.pop();
    points.reverse();
  }
  return hull.some((a, i) => {
    const b = hull[(i + 1) % hull.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Allow for Float32 rounding at the inclusive one-metre boundary.
    return hull.every(p => turn(a, b, p) < length * .99999);
  });
}
