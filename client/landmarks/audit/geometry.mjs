import { bounds, pointInPolygon } from '../../../pipeline/bake/geometry.js';

const degrees = 180 / Math.PI;
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function hull(points) {
  const sorted = [...points].sort(([x, y], [u, v]) => x - u || y - v);
  function half(list) {
    const result = [];
    for (const point of list) {
      while (result.length > 1 && cross(result.at(-2), result.at(-1), point) <= 0) result.pop();
      result.push(point);
    }
    return result.slice(0, -1);
  }
  return [...half(sorted), ...half(sorted.reverse())];
}

// Measure an undirected grid bearing, clockwise from north. A nearly square
// envelope or a one-point control has no stable long axis.
export function longAxis(points) {
  if (points.length < 2) return null;
  const outline = hull(points);
  let best;
  for (let i = 0; i < outline.length; i++) {
    const [x, y] = outline[i], [u, v] = outline[(i + 1) % outline.length];
    const angle = Math.atan2(v - y, u - x);
    const c = Math.cos(angle), s = Math.sin(angle);
    const box = bounds(outline.map(([e, n]) => [(e - x) * c + (n - y) * s, (n - y) * c - (e - x) * s]));
    const w = box.maxX - box.minX, d = box.maxY - box.minY;
    if (!best || w * d < best.area - 1e-8) {
      best = { area: w * d, length: Math.max(w, d), width: Math.min(w, d), bearing: ((w >= d ? 90 : 0) - angle * degrees + 360) % 180 };
    }
  }
  return best?.length > 0.01 ? best : null;
}

export const bearingDifference = (from, to) => (to - from + 270) % 180 - 90;

export function multiplyMatrices(a, b) {
  const result = Array(16);
  for (let column = 0; column < 16; column += 4) {
    for (let row = 0; row < 4; row++) {
      result[column + row] = a[row] * b[column] + a[row + 4] * b[column + 1] +
        a[row + 8] * b[column + 2] + a[row + 12] * b[column + 3];
    }
  }
  return result;
}

export function lineCentre(points) {
  let e = 0, n = 0, length = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [u, v] = points[i];
    const distance = Math.hypot(u - x, v - y);
    e += (x + u) * distance / 2;
    n += (y + v) * distance / 2;
    length += distance;
  }
  return length ? [e / length, n / length] : points[0];
}

function visitMeshes(root, visit, include) {
  root.updateMatrixWorld(true);
  root.traverse(mesh => {
    if (!mesh.isMesh || mesh.visible === false || (include && !include(mesh))) return;
    const { geometry, matrixWorld } = mesh;
    const attribute = geometry.attributes.position;
    if (!attribute) return;
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      const m = mesh.isInstancedMesh
        ? multiplyMatrices(matrixWorld.elements, mesh.instanceMatrix.array.subarray(i * 16, (i + 1) * 16))
        : matrixWorld.elements;
      const vertices = [];
      for (let j = 0; j < attribute.count; j++) {
        const x = attribute.getX(j), y = attribute.getY(j), z = attribute.getZ(j);
        vertices.push([m[0] * x + m[4] * y + m[8] * z + m[12], -(m[2] * x + m[6] * y + m[10] * z + m[14]),
          m[1] * x + m[5] * y + m[9] * z + m[13]]);
      }
      visit(vertices, geometry.index?.array);
    }
  });
}

function axisSupports() {
  const directions = Array.from({ length: 48 }, (_, i) => [Math.cos(i * Math.PI / 24), Math.sin(i * Math.PI / 24)]);
  const supports = directions.map(() => ({ value: -Infinity, point: null }));
  return {
    add(point) {
      for (let i = 0; i < directions.length; i++) {
        const [de, dn] = directions[i], value = de * point[0] + dn * point[1];
        if (value > supports[i].value) supports[i] = { value, point };
      }
    },
    axis() {
      return longAxis(supports.map(({ point }) => point).filter(Boolean));
    },
  };
}

export function modelLongAxis(root, include) {
  const supports = axisSupports();
  visitMeshes(root, vertices => vertices.forEach(supports.add), include);
  return supports.axis();
}

export function modelFootprint(root) {
  const parts = [];
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  // Use projected vertices for the silhouette, including open vertical walls
  // that cover no raster samples. Keep one support point per direction.
  const supports = axisSupports();
  let minH = Infinity, maxH = -Infinity;
  visitMeshes(root, (vertices, indices) => {
    parts.push({ vertices, indices });
    for (const point of vertices) {
      const [e, n, h] = point;
      box.minX = Math.min(e, box.minX);
      box.minY = Math.min(n, box.minY);
      box.maxX = Math.max(e, box.maxX);
      box.maxY = Math.max(n, box.maxY);
      minH = Math.min(h, minH);
      maxH = Math.max(h, maxH);
      supports.add(point);
    }
  });
  if (!parts.length) throw new Error('Model has no positioned meshes');

  // Sample the projected triangles, retaining the bottom and top elevation at
  // each sample. Disjoint paths and courtyard holes remain unoccupied.
  const step = Math.max(0.75, (box.maxX - box.minX) / 1400, (box.maxY - box.minY) / 1400);
  const x0 = Math.floor(box.minX / step) * step + step / 2;
  const y0 = Math.floor(box.minY / step) * step + step / 2;
  const nx = Math.ceil((box.maxX - x0) / step) + 1, ny = Math.ceil((box.maxY - y0) / step) + 1;
  const low = new Float32Array(nx * ny).fill(Infinity);
  const high = new Float32Array(nx * ny).fill(-Infinity);

  function sampleTriangle(a, b, c) {
    const det = cross(a, b, c);
    if (Math.abs(det) < 1e-8) return;
    const i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0], c[0]) - x0) / step - 1e-9));
    const i1 = Math.min(nx - 1, Math.floor((Math.max(a[0], b[0], c[0]) - x0) / step + 1e-9));
    const j0 = Math.max(0, Math.ceil((Math.min(a[1], b[1], c[1]) - y0) / step - 1e-9));
    const j1 = Math.min(ny - 1, Math.floor((Math.max(a[1], b[1], c[1]) - y0) / step + 1e-9));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const e = x0 + i * step - a[0], n = y0 + j * step - a[1];
      const u = (e * (c[1] - a[1]) - n * (c[0] - a[0])) / det;
      const v = ((b[0] - a[0]) * n - (b[1] - a[1]) * e) / det;
      if (u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8) continue;
      const h = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]);
      const at = j * nx + i;
      low[at] = Math.min(h, low[at]);
      high[at] = Math.max(h, high[at]);
    }
  }

  for (const { vertices, indices } of parts) {
    for (let i = 2; i < (indices?.length ?? vertices.length); i += 3) {
      sampleTriangle(vertices[indices ? indices[i - 2] : i - 2],
        vertices[indices ? indices[i - 1] : i - 1], vertices[indices ? indices[i] : i]);
    }
  }
  function overlap(rings, base, top) {
    const envelope = bounds(rings[0]);
    const i0 = Math.max(0, Math.ceil((envelope.minX - x0) / step));
    const i1 = Math.min(nx - 1, Math.floor((envelope.maxX - x0) / step));
    const j0 = Math.max(0, Math.ceil((envelope.minY - y0) / step));
    const j1 = Math.min(ny - 1, Math.floor((envelope.maxY - y0) / step));
    let plan = 0, vertical = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const at = j * nx + i;
      if (high[at] === -Infinity || !pointInPolygon(rings, x0 + i * step, y0 + j * step)) continue;
      plan++;
      if (high[at] >= base - 0.25 && low[at] <= top + 0.25) vertical++;
    }
    return { plan: plan * step ** 2, vertical: vertical * step ** 2 };
  }
  return { box, minH, maxH, step, axis: supports.axis(), overlap };
}
