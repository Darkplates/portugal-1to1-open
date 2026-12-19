import { project } from '../../shared/geo.js';

const [east, north] = project(0, -7.78472, 39.21639);
const camera = [east, 188, -north];
const yaw = 2.8, pitch = -0.45;
const back = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
const up = cross(back, right);
const scale = 2 * Math.tan(67 * Math.PI / 360) / 720;

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// Trace the front faces of the transferred Ground meshes in vf-air-close.
export function visibleTerrain(entries, pixel, omit) {
  const [px, py] = pixel;
  const ray = back.map((value, i) => -value +
    scale * ((px + 0.5 - 640) * right[i] + (360 - py - 0.5) * up[i]));
  let closest, depth = Infinity;
  for (const { key, originX, originY, meshes } of entries) {
    if (key === omit) continue;
    const origin = [camera[0] - originX, camera[1], camera[2] + originY];
    const { indices, positions: p } = meshes.find(mesh => mesh.key === 'gnd.terrain');
    for (let k = 0; k < indices.length; k += 3) {
      const a = 3 * indices[k], b = 3 * indices[k + 1], c = 3 * indices[k + 2];
      const ab = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const ac = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const normal = cross(ab, ac), det = -dot(ray, normal);
      if (det <= 1e-8) continue;
      const d = [origin[0] - p[a], origin[1] - p[a + 1], origin[2] - p[a + 2]];
      const u = dot(d, cross(ray, ac)) / det;
      if (u < 0 || u > 1) continue;
      const q = cross(d, ab);
      const v = dot(ray, q) / det;
      if (v < 0 || u + v > 1) continue;
      const t = dot(ac, q) / det;
      if (t <= 0 || t >= depth) continue;
      closest = { key, skirt: Math.abs(normal[1]) < 1e-8, height: origin[1] + t * ray[1] };
      depth = t;
    }
  }
  return closest;
}
