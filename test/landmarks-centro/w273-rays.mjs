import { project } from '../../shared/geo.js';

const width = 320, height = 180, near = .1, far = 125_000;
const focal = height / (2 * Math.tan(67 * Math.PI / 360));

/** Project front-facing triangles onto the same pixel-centre rays as the capture camera. */
export function traceCamera(camera, meshes, discard) {
  const [e, n] = project(0, camera.lon, camera.lat);
  const sy = Math.sin(camera.yaw), cy = Math.cos(camera.yaw);
  const sp = Math.sin(camera.pitch), cp = Math.cos(camera.pitch);
  const depth = new Float64Array(width * height).fill(Infinity);
  const hits = new Uint8Array(depth.length);
  const worldAt = (index, d) => {
    const rx = (index % width + .5 - width / 2) / focal;
    const ry = (Math.floor(index / width) + .5 - height / 2) / focal;
    return [e + d * (-sy * cp + rx * cy + ry * sy * sp), n + d * (cy * cp + rx * sy - ry * cy * sp)];
  };
  const screen = ([x, y, d]) => [width / 2 + focal * x / d, height / 2 + focal * y / d, 1 / d];
  const clip = (a, b) => {
    const t = (near - a[2]) / (b[2] - a[2]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near];
  };

  function draw(a, b, c, kind, doubleSide) {
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - a[0], vy = c[1] - a[1];
    const area = ux * vy - uy * vx;
    if (Math.abs(area) < 1e-8 || (!doubleSide && area < 0)) return;
    const left = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - .5));
    const right = Math.min(width - 1, Math.floor(Math.max(a[0], b[0], c[0]) - .5));
    const bottom = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - .5));
    const top = Math.min(height - 1, Math.floor(Math.max(a[1], b[1], c[1]) - .5));
    for (let y = bottom; y <= top; y++) for (let x = left; x <= right; x++) {
      const dx = x + .5 - a[0], dy = y + .5 - a[1];
      const u = (dx * vy - dy * vx) / area, v = (ux * dy - uy * dx) / area;
      if (u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8) continue;
      const d = 1 / (a[2] * (1 - u - v) + b[2] * u + c[2] * v);
      const i = y * width + x;
      if (d >= depth[i] || d > far) continue;
      if (discard && discard(...worldAt(i, d))) continue;
      hits[i] = kind;
      depth[i] = d;
    }
  }

  for (const { positions, indices, originX = 0, originY = 0, kind, doubleSide } of meshes) {
    const view = [], projected = [];
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] + originX - e, y = positions[i + 1] - camera.h;
      const z = positions[i + 2] - originY + n;
      const vertex = [cy * x - sy * z, sy * sp * x + cp * y + cy * sp * z, -sy * cp * x + sp * y - cy * cp * z];
      view.push(vertex);
      projected.push(vertex[2] >= near ? screen(vertex) : null);
    }
    for (let i = 0; i < (indices?.length ?? view.length); i += 3) {
      const a = indices?.[i] ?? i, b = indices?.[i + 1] ?? i + 1, c = indices?.[i + 2] ?? i + 2;
      if (projected[a] && projected[b] && projected[c]) {
        draw(projected[a], projected[b], projected[c], kind, doubleSide);
      } else if (projected[a] || projected[b] || projected[c]) {
        const clipped = [], triangle = [view[a], view[b], view[c]];
        for (let j = 0; j < 3; j++) {
          const v = triangle[j], w = triangle[(j + 1) % 3];
          if (v[2] >= near) clipped.push(screen(v));
          if ((v[2] >= near) !== (w[2] >= near)) clipped.push(screen(clip(v, w)));
        }
        for (let j = 1; j < clipped.length - 1; j++) draw(clipped[0], clipped[j], clipped[j + 1], kind, doubleSide);
      }
    }
  }
  return { hits, belowHorizon: i => sp + cp * (Math.floor(i / width) + .5 - height / 2) / focal < 0 };
}
