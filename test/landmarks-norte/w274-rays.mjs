import { project } from '../../shared/geo.js';

const near = .1, far = 125000;

/** Intersect pixel-centre rays with front-facing triangles in the capture frustum. */
export function rasterDamView(camera, meshes, width = 320, height = 180) {
  const [e, n] = project(0, camera.lon, camera.lat);
  const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw);
  const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
  const fx = width / 2, fy = height / 2, focal = fy / Math.tan(67 * Math.PI / 360);
  const depth = new Float64Array(width * height).fill(Infinity);
  const hits = new Uint8Array(depth.length);
  const projectPoint = (x, y, d) => [fx + focal * x / d, fy + focal * y / d, 1 / d];

  function draw(a, b, c, kind, doubleSide) {
    const [ax, ay, ai] = a, [bx, by, bi] = b, [cx, cy, ci] = c;
    const ux = bx - ax, uy = by - ay, vx = cx - ax, vy = cy - ay;
    const area = ux * vy - uy * vx;
    if (Math.abs(area) < 1e-8 || (!doubleSide && area < 0)) return;
    const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5));
    const right = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - .5));
    const bottom = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5));
    const top = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - .5));
    for (let y = bottom; y <= top; y++) for (let x = left; x <= right; x++) {
      const dx = x + .5 - ax, dy = y + .5 - ay;
      const u = (dx * vy - dy * vx) / area, v = (ux * dy - uy * dx) / area;
      if (u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8) continue;
      const distance = 1 / (ai * (1 - u - v) + bi * u + ci * v);
      const index = y * width + x;
      if (distance < depth[index] && distance <= far) {
        depth[index] = distance;
        hits[index] = kind;
      }
    }
  }

  for (const { positions, indices, originX = 0, originY = 0, kind, doubleSide } of meshes) {
    const eye = [], screen = [];
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] + originX - e, y = positions[i + 1] - camera.h;
      const z = positions[i + 2] - originY + n;
      const right = cy * x - sy * z;
      const up = sy * sp * x + cp * y + cy * sp * z;
      const forward = -sy * cp * x + sp * y - cy * cp * z;
      eye.push([right, up, forward]);
      screen.push(forward >= near ? projectPoint(right, up, forward) : null);
    }
    for (let i = 0; i < (indices?.length ?? eye.length); i += 3) {
      const a = indices?.[i] ?? i, b = indices?.[i + 1] ?? i + 1, c = indices?.[i + 2] ?? i + 2;
      if (screen[a] && screen[b] && screen[c]) {
        draw(screen[a], screen[b], screen[c], kind, doubleSide);
      } else if (screen[a] || screen[b] || screen[c]) {
        const face = [a, b, c], clipped = [];
        for (let j = 0; j < 3; j++) {
          const p = face[j], q = face[(j + 1) % 3];
          if (screen[p]) clipped.push(screen[p]);
          if (Boolean(screen[p]) === Boolean(screen[q])) continue;
          const [x, y, d] = eye[p], [nx, ny, nd] = eye[q], t = (near - d) / (nd - d);
          clipped.push(projectPoint(x + (nx - x) * t, y + (ny - y) * t, near));
        }
        for (let j = 1; j + 1 < clipped.length; j++) draw(clipped[0], clipped[j], clipped[j + 1], kind, doubleSide);
      }
    }
  }

  const belowHorizon = index => sp + cp * (Math.floor(index / width) + .5 - fy) / focal < 0;
  return { hits, depth, belowHorizon };
}
