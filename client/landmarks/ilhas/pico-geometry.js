import { mulberry32 } from '../../../shared/hash.js';

export const PICO_WALL = 'landmarks-ilhas.currais-wall';
export const PICO_PLANTS = 'landmarks-ilhas.currais-plants';

function writer(key, capacity, plants = false) {
  let positions = new Float32Array(3 * capacity), normals = new Float32Array(3 * capacity);
  let uvs = new Float32Array(2 * capacity), colors = new Uint8Array(3 * capacity);
  let indices = new Uint32Array(3 * capacity), leaves = plants ? new Float32Array(capacity) : undefined;
  let count = 0, indexCount = 0;
  function grow(array) {
    const larger = new array.constructor(array.length * 2);
    larger.set(array);
    return larger;
  }
  function vertex(x, y, z, nx, ny, nz, u, v, r, g, b, leaf = 0) {
    if (count * 3 === positions.length) {
      positions = grow(positions); normals = grow(normals); uvs = grow(uvs);
      colors = grow(colors); indices = grow(indices);
      if (leaves) leaves = grow(leaves);
    }
    const p = count * 3, t = count * 2;
    positions[p] = x; positions[p + 1] = y; positions[p + 2] = z;
    normals[p] = nx; normals[p + 1] = ny; normals[p + 2] = nz;
    colors[p] = r; colors[p + 1] = g; colors[p + 2] = b;
    uvs[t] = u; uvs[t + 1] = v;
    if (leaves) leaves[count] = leaf;
    return count++;
  }
  function triangle(a, b, c) {
    indices[indexCount++] = a;
    indices[indexCount++] = b;
    indices[indexCount++] = c;
  }
  function quad(a, b, c, d) {
    triangle(a, b, c);
    triangle(a, c, d);
  }
  function finish() {
    if (!indexCount) return;
    return { key, positions: positions.slice(0, 3 * count), normals: normals.slice(0, 3 * count),
      uvs: uvs.slice(0, 2 * count), colors: colors.slice(0, 3 * count), indices: indices.slice(0, indexCount),
      ...(leaves && { attrs: { aPicoLeaf: { array: leaves.slice(0, count), itemSize: 1 } } }) };
  }
  return { vertex, triangle, quad, finish };
}

function wall(writer, edge, sample, detail) {
  const { a, b, id, gate, outer } = edge;
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
  const nx = -dy / length, ny = dx / length;
  const random = mulberry32(id);
  const height = 0.91 + random() * 0.36, half = 0.23 + random() * 0.12;
  const gap = 0.72 + random() * 0.44, centre = 0.26 + random() * 0.48;
  const phase = random() * 21;
  function span(from, to) {
    const h0 = sample(a.x + from * dx, a.y + from * dy);
    const h1 = sample(a.x + to * dx, a.y + to * dy);
    const hm = sample(a.x + (from + to) / 2 * dx, a.y + (from + to) / 2 * dy);
    const pieces = (to - from) * length > (detail >= 1 ? 8.9 : 12.5) || Math.abs(hm - (h0 + h1) / 2) > 0.19 ? 2 : 1;
    let last = -1;
    for (let i = 0; i <= pieces; i++) {
      const t = from + (to - from) * i / pieces;
      const x = a.x + dx * t, y = a.y + dy * t, h = sample(x, y);
      const crest = Math.min(1.40, Math.max(0.82, height + (random() - 0.5) * 0.25));
      const width = Math.min(0.38, half * (0.90 + random() * 0.2));
      const shoulder = width * 0.63, right = crest * (0.90 + 0.1 * random());
      const tint = 215 + Math.floor(35 * random());
      const u = phase + t * length;
      function put(offset, high, normalX, normalY, normalZ, texX = u, texY = high) {
        return writer.vertex(x + nx * offset, h + high, -y - ny * offset,
          normalX, normalY, normalZ, texX, texY, tint, tint - 7, tint - 12);
      }
      const index = put(-width, -0.24, -nx * 0.98, 0.20, ny * 0.98);
      put(-shoulder, crest, -nx * 0.98, 0.20, ny * 0.98);
      put(-shoulder, crest, 0, 1, 0, u, crest + 0.11);
      put(shoulder, right, 0, 1, 0, u, right + 0.22);
      put(shoulder, right, nx * 0.98, 0.20, -ny * 0.98);
      put(width, -0.24, nx * 0.98, 0.20, -ny * 0.98);
      if (last >= 0) {
        writer.quad(last, index, index + 1, last + 1);
        writer.quad(last + 2, index + 2, index + 3, last + 3);
        writer.quad(last + 4, index + 4, index + 5, last + 5);
      }
      if ((gate || outer) && (i === 0 || i === pieces)) {
        const direction = i === 0 ? -1 : 1, cx = direction * dx / length, cz = -direction * dy / length;
        const cap = put(-width, -0.24, cx, 0, cz, phase - width);
        put(-shoulder, crest, cx, 0, cz, phase - shoulder);
        put(shoulder, right, cx, 0, cz, phase + shoulder);
        put(width, -0.24, cx, 0, cz, phase + width);
        if (i === 0) writer.quad(cap, cap + 1, cap + 2, cap + 3);
        else writer.quad(cap + 3, cap + 2, cap + 1, cap);
      }
      last = index;
    }
  }
  if (gate) {
    span(0, centre - gap * 0.5 / length);
    span(centre + gap * 0.5 / length, 1);
  } else span(0, 1);
}

function plants(writer, plot, sample, detail) {
  const [a, b, c, d] = plot.ring;
  const random = mulberry32(plot.id);
  const lerp = (a, b, t) => a + (b - a) * t;
  function inside(u, v) {
    return [lerp(lerp(a.x, b.x, u), lerp(d.x, c.x, u), v),
      lerp(lerp(a.y, b.y, u), lerp(d.y, c.y, u), v)];
  }
  function mound(x, y, nx, ny, halfLength, halfWidth, height, r, g, b) {
    const leaf = plot.abandoned ? -1 : height - 0.13;
    const foot = (along, side) => {
      const px = x + nx * along - ny * side, py = y + ny * along + nx * side;
      return writer.vertex(px, sample(px, py) + 0.035, -py,
        (px - x) * 0.28, 1, (y - py) * 0.28, px, -py, r, g, b, Math.min(0, leaf));
    };
    const front = foot(halfLength, 0), back = foot(-halfLength, 0);
    const left = foot(0, halfWidth), right = foot(0, -halfWidth);
    const high = writer.vertex(x + nx * halfLength * 0.19, sample(x, y) + height, -y - ny * halfLength * 0.19,
      0, 1, 0, x, -y, r, g, b, leaf);
    writer.triangle(front, left, high);
    writer.triangle(left, back, high);
    writer.triangle(back, right, high);
    writer.triangle(right, front, high);
  }
  const rows = plot.abandoned ? 1 : Math.hypot(d.x - a.x, d.y - a.y) > 7 ? 2 : 1;
  for (let row = 0; row < rows; row++) {
    const v = (row + 1) / (rows + 1) + (random() - 0.5) * 0.12;
    const [x0, y0] = inside(0.14, v), [x1, y1] = inside(0.86, v);
    const length = Math.hypot(x1 - x0, y1 - y0), nx = (x1 - x0) / length, ny = (y1 - y0) / length;
    const count = plot.abandoned ? 2 + Math.floor(random() * 2) : Math.max(2, Math.ceil(length / (detail >= 1 ? 2.4 : 3.2)));
    const segment = length / count;
    for (let i = 0; i < count; i++) {
      const offset = (i + 0.5 + (random() - 0.5) * 0.32) * segment;
      const cross = (random() - 0.5) * (plot.abandoned ? 2.1 : 0.27);
      const x = x0 + nx * offset - ny * cross, y = y0 + ny * offset + nx * cross;
      const green = 50 + Math.floor(random() * 38);
      mound(x, y, nx, ny, segment * (plot.abandoned ? 0.37 : 0.43),
        plot.abandoned ? 0.56 + random() * 0.44 : 0.26 + random() * 0.13,
        plot.abandoned ? 0.35 + random() * 0.51 : 0.32 + random() * 0.25,
        plot.abandoned ? green : green - 19, plot.abandoned ? green + 8 : green + 20, plot.abandoned ? 36 : 32);
    }
  }
}

export function picoMeshes(plan, detail = 1) {
  const walls = writer(PICO_WALL, Math.max(32, plan.edges.length * 20));
  const cover = writer(PICO_PLANTS, Math.max(32, plan.plots.length * 25), true);
  for (const edge of plan.edges) wall(walls, edge, plan.sample, detail);
  for (const plot of plan.plots) plants(cover, plot, plan.sample, detail);
  return [walls.finish(), cover.finish()].filter(Boolean);
}

export function paintAbandonedPlots(plan, size) {
  const step = size / plan.n;
  for (const { ring, abandoned } of plan.plots) {
    if (!abandoned) continue;
    const xs = ring.map(p => p.x), ys = ring.map(p => p.y);
    for (let j = Math.floor(Math.min(...ys) / step); j <= Math.floor(Math.max(...ys) / step); j++) {
      for (let i = Math.floor(Math.min(...xs) / step); i <= Math.floor(Math.max(...xs) / step); i++) {
        const x = (i + 0.5) * step, y = (j + 0.5) * step;
        if (ring.every(({ x: ax, y: ay }, k) => {
          const b = ring[(k + 1) % ring.length];
          return (b.x - ax) * (y - ay) >= (b.y - ay) * (x - ax);
        })) plan.ground[(j * plan.n + i) * 2 + 1] = 255;
      }
    }
  }
}
