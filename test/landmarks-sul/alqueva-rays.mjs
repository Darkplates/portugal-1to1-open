import { project } from '../../shared/geo.js';
import { alquevaZonePoint } from '../../client/landmarks/sul/alqueva-site.js';

const near = .1;

// CPU depth raster. Pixel-centre coverage is equivalent to intersecting the
// corresponding camera ray with the front of each triangle.
export function alquevaRays(camera, meshes, { width = 320, height = 180, discard, identify = false } = {}) {
  const [e, n] = project(0, camera.lon, camera.lat);
  const sy = Math.sin(camera.yaw), cy = Math.cos(camera.yaw);
  const sp = Math.sin(camera.pitch), cp = Math.cos(camera.pitch);
  const focal = height / (2 * Math.tan(67 * Math.PI / 360));
  const depths = new Float64Array(width * height).fill(Infinity);
  const hits = identify ? new Uint16Array(depths.length) : new Uint8Array(depths.length);
  const triangles = identify ? new Uint32Array(depths.length) : undefined;
  const projectPoint = ([x, y, d]) => [width / 2 + focal * x / d, height / 2 + focal * y / d, 1 / d];
  const screen = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near];

  function draw(a, b, c, kind, doubleSide, triangle, meshDiscard) {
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
      const depth = 1 / (ai * (1 - u - v) + bi * u + ci * v);
      const pixel = y * width + x;
      if (depth >= depths[pixel]) continue;
      if (discard || meshDiscard) {
        const rx = (x + .5 - width / 2) / focal, ry = (y + .5 - height / 2) / focal;
        const pe = e + depth * (-sy * cp + rx * cy + ry * sy * sp);
        const pn = n + depth * (cy * cp + rx * sy - ry * cy * sp);
        if (discard?.(pe, pn) || meshDiscard?.(pe, pn)) continue;
      }
      depths[pixel] = depth;
      hits[pixel] = kind;
      if (triangles) triangles[pixel] = triangle;
    }
  }

  for (const { positions, indices, originX = 0, originY = 0, kind, doubleSide, discard: meshDiscard } of meshes) {
    const local = [], projected = [];
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] + originX - e, y = positions[i + 1] - camera.h;
      const z = positions[i + 2] - originY + n;
      const point = [cy * x - sy * z, sy * sp * x + cp * y + cy * sp * z, -sy * cp * x + sp * y - cy * cp * z];
      local.push(point);
      projected.push(point[2] >= near ? projectPoint(point) : null);
    }
    for (let i = 0; i < (indices?.length ?? local.length); i += 3) {
      const a = indices?.[i] ?? i, b = indices?.[i + 1] ?? i + 1, c = indices?.[i + 2] ?? i + 2;
      if (projected[a] && projected[b] && projected[c]) {
        draw(projected[a], projected[b], projected[c], kind, doubleSide, i / 3, meshDiscard);
      } else if (projected[a] || projected[b] || projected[c]) {
        const polygon = [], corners = [local[a], local[b], local[c]];
        for (let j = 0; j < 3; j++) {
          const v = corners[j], w = corners[(j + 1) % 3];
          if (v[2] >= near) polygon.push(projectPoint(v));
          if ((v[2] >= near) !== (w[2] >= near)) polygon.push(projectPoint(screen(v, w, (near - v[2]) / (w[2] - v[2]))));
        }
        for (let j = 1; j + 1 < polygon.length; j++) {
          draw(polygon[0], polygon[j], polygon[j + 1], kind, doubleSide, i / 3, meshDiscard);
        }
      }
    }
  }
  const belowHorizon = index => sp + cp * (Math.floor(index / width) + .5 - height / 2) / focal < 0;
  return identify ? { hits, belowHorizon, depths, triangles } : { hits, belowHorizon };
}

export function landmarkRayMesh(part) {
  const positions = part.triangles.flatMap(triangle => triangle.flatMap(([x, y, z]) => {
    const [east, north] = alquevaZonePoint(x, z);
    return [east, y, -north];
  }));
  return { positions, kind: 3 };
}

