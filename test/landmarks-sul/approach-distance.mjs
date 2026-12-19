import { project } from '../../shared/geo.js';

export function placement(site, world) {
  const [e, n] = project(0, site.lon, site.lat);
  const yaw = -(site.rotationDeg ?? 0) * Math.PI / 180;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const base = site.heightRef === 'sea' ? 0 : world.ground(0, e, n).h;
  return {
    e, n, base,
    world: (x, z) => [e + x * c + z * s, n + x * s - z * c],
    local: (east, north) => [(east - e) * c + (north - n) * s, (east - e) * s - (north - n) * c],
  };
}

function segmentDistance(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const length2 = dx * dx + dz * dz;
  const t = length2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / length2)) : 0;
  return Math.hypot(x - a[0] - t * dx, z - a[2] - t * dz);
}

export function approachDistance(parts, x, z) {
  let distance = Infinity;
  for (const { triangles } of parts) for (const tri of triangles ?? []) {
    const side = ([ax, , az], [bx, , bz]) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
    const [a, b, c] = tri;
    const sides = [side(a, b), side(b, c), side(c, a)];
    if (Math.abs(sides[0] + sides[1] + sides[2]) > 1e-7 &&
        (sides.every(value => value >= 0) || sides.every(value => value <= 0))) return 0;
    distance = Math.min(distance, segmentDistance(x, z, a, b), segmentDistance(x, z, b, c), segmentDistance(x, z, c, a));
  }
  return distance;
}
