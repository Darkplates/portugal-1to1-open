import { mulberry32 } from '../../../shared/hash.js';
import { coastalSurface, quad, scrub } from './coastal-rock.js';

const TAU = 2 * Math.PI;
const BASE = -1.6;

// Keep every survey corner and add rays between corners so the same columns
// resolve a jointed section above water. The perimeter winds clockwise in X/Z.
function sampleFootprint(part, maxAngle) {
  const [x, z] = part.center;
  const edge = part.rings[0].map(([u, v]) => [u - x, v - z]);
  const cross = ([a, b], [c, d]) => a * d - b * c;
  if (edge.reduce((area, p, i) => area + cross(p, edge[(i + 1) % edge.length]), 0) > 0) edge.reverse();
  return edge.flatMap((p, i) => {
    const q = edge[(i + 1) % edge.length];
    const start = Math.atan2(p[1], p[0]), end = Math.atan2(q[1], q[0]);
    const span = (start - end + TAU) % TAU;
    const count = Math.max(1, Math.ceil(span / maxAngle));
    const tangent = [q[0] - p[0], q[1] - p[1]];
    return Array.from({ length: count }, (_, j) => {
      const angle = start - span * j / count;
      const direction = [Math.cos(angle), Math.sin(angle)];
      const distance = cross(p, q) / cross(direction, tangent);
      return { angle, direction, edge: j === 0 ? p : direction.map(value => value * distance) };
    });
  });
}

// Surveyed star-shaped skirt, tidally undercut beds and a broken cap.
// The subaerial profile is inferred from the mapped axes and working height.
export function erodedStack(g, part, height, cover, label = 'OSM stack ' + part.osm[1]) {
  const [x, z] = part.center;
  const seed = part.osm[1], phase = mulberry32(seed)() * TAU;
  const yaw = part.yaw * Math.PI / 180;
  const halfWidth = Math.min(part.width / 2, height * 0.53);
  const halfDepth = Math.min(part.depth / 2, height * 0.41);
  const leanX = Math.cos(phase) * halfWidth * 0.17, leanZ = Math.sin(phase) * halfDepth * 0.17;
  const outline = sampleFootprint(part, [0.39, 0.37, 0.35, 0.32][g.detail]);
  // Following the Landscape loft, hold each joint through several beds.
  // Fade the dip at the tide and let the roof break back in shallow steps.
  const beds = [
    [BASE, 1], [-0.45, 0.73], [0.86, 0.71], [1.75, 0.91],
    [height * 0.36, 0.88], [height * 0.42, 0.805], [height * 0.49, 0.91],
    [height * 0.67, 0.84], [height * 0.73, 0.754], [height * 0.79, 0.832],
    [height * 0.90, 0.76], [height * 0.96, 0.61],
    [height * 0.97, 0.50], [height * 0.98, 0.37], [height * 0.99, 0.21],
  ];
  const rings = beds.map(([y, scale], row) => outline.map(({ angle, direction, edge }) => {
    if (row === 0) return [x + edge[0], BASE, z + edge[1]];
    const t = Math.max(0, y / height);
    const u = Math.cos(angle + yaw) / halfWidth, v = Math.sin(angle + yaw) / halfDepth;
    const block = 1 / Math.cbrt(Math.abs(u) ** 3 + Math.abs(v) ** 3);
    const seam = Math.cos(3 * angle + phase);
    const joint = Math.max(0, Math.cos(5 * angle - phase)) ** 4;
    const radius = block * scale * (0.94 + 0.06 * seam - 0.11 * joint +
      0.025 * Math.sin(7 * angle + 11 * t));
    const dip = 0.022 * Math.sin(angle + phase) - 0.014 * joint;
    const relief = t >= 0.96 ? (dip - 0.04 * joint) * scale / 0.61 : dip * t;
    return [x + direction[0] * radius + t * leanX, y + height * relief,
      z + direction[1] * radius + t * leanZ];
  }));
  const peak = [x + leanX, height, z + leanZ], sole = [x, BASE, z];
  const top = rings.at(-1), bottom = rings[0], triangles = [];
  for (let i = 0; i < outline.length; i++) {
    const next = (i + 1) % outline.length;
    triangles.push(...sole, ...bottom[next], ...bottom[i]);
    for (let row = 1; row < rings.length; row++) {
      quad(triangles, rings[row - 1][i], rings[row - 1][next], rings[row][next], rings[row][i]);
    }
    triangles.push(...top[i], ...top[next], ...peak);
  }
  // Shade recessed vertical joints and the underside of each resistant bed.
  coastalSurface(g, label, triangles, true, (u, y, v) => {
    const t = Math.max(0, y / height);
    const angle = Math.atan2(v - z - t * leanZ, u - x - t * leanX);
    const joint = Math.max(0, Math.cos(5 * angle - phase)) ** 4;
    const recess = Math.min(Math.abs(y - 0.86), Math.abs(t - 0.42) * 16, Math.abs(t - 0.73) * 16);
    return 1 - 0.24 * joint - 0.22 * Math.max(0, 1 - recess);
  });
  scrub(g, peak, top, seed, cover);
}
