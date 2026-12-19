function cross(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function hull(points) {
  const sorted = points.toSorted(([x, y], [u, v]) => x - u || y - v);
  function half(list) {
    const result = [];
    for (const point of list) {
      while (result.length >= 2 && cross(result.at(-2), result.at(-1), point) <= 0) result.pop();
      result.push(point);
    }
    return result.slice(0, -1);
  }
  return half(sorted).concat(half(sorted.reverse()));
}

function area(points) {
  return points.reduce((sum, [x, y], i) => {
    const [u, v] = points.at(i - 1);
    return sum + u * y - v * x;
  }, 0) / 2;
}

function simplify(points, first, last, tolerance) {
  if (last <= first + 1) return 1;
  const a = points[first], b = points[last];
  const dx = b[0] - a[0], dy = b[1] - a[1], length2 = dx * dx + dy * dy;
  let farthest = first, max = tolerance ** 2;
  for (let i = first + 1; i < last; i++) {
    const x = points[i][0] - a[0], y = points[i][1] - a[1];
    const t = length2 > 0 ? Math.max(0, Math.min(1, (x * dx + y * dy) / length2)) : 0;
    const distance = (x - dx * t) ** 2 + (y - dy * t) ** 2;
    if (distance > max) { farthest = i; max = distance; }
  }
  return farthest === first ? 1 : simplify(points, first, farthest, tolerance) + simplify(points, farthest, last, tolerance);
}

export function crownMaskMetrics(mask, width, height, tolerance = 1.5) {
  // Trace pixel edges with foreground on the left. At a diagonal contact the
  // leftmost turn keeps the two loops separate. Positive loops are exteriors.
  const stride = width + 1;
  const steps = [1, stride, -1, -stride];
  const edges = new Map();
  function edge(x, y, direction) {
    const vertex = y * stride + x;
    edges.set(vertex, (edges.get(vertex) ?? 0) | 1 << direction);
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (!mask[i]) continue;
    if (!y || !mask[i - width]) edge(x, y, 0);
    if (x + 1 === width || !mask[i + 1]) edge(x + 1, y, 1);
    if (y + 1 === height || !mask[i + width]) edge(x + 1, y + 1, 2);
    if (!x || !mask[i - 1]) edge(x, y + 1, 3);
  }
  const loops = [];
  while (edges.size) {
    const start = edges.keys().next().value;
    let vertex = start, direction = 31 - Math.clz32(edges.get(start));
    const points = [];
    do {
      points.push([vertex % stride, Math.floor(vertex / stride)]);
      const remaining = edges.get(vertex) & ~(1 << direction);
      if (remaining) edges.set(vertex, remaining);
      else edges.delete(vertex);
      vertex += steps[direction];
      const outgoing = edges.get(vertex);
      if (outgoing & 1 << ((direction + 1) % 4)) direction = (direction + 1) % 4;
      else if (!(outgoing & 1 << direction)) direction = (direction + 3) % 4;
    } while (vertex !== start);
    const size = area(points);
    if (size > 0) loops.push({ points, size });
  }
  if (!loops.length) return { vertices: 0, concavity: 0 };
  // Resolve the principal crown instead of letting single leaf specks count
  // as outline vertices. Filling internal holes avoids rewarding pinholes.
  const { points, size } = loops.reduce((largest, loop) => loop.size > largest.size ? loop : largest);
  const split = points.reduce((largest, point, i) =>
    Math.hypot(point[0] - points[0][0], point[1] - points[0][1]) >
    Math.hypot(points[largest][0] - points[0][0], points[largest][1] - points[0][1]) ? i : largest, 0);
  const vertices = simplify(points, 0, split, tolerance) + simplify([...points, points[0]], split, points.length, tolerance);
  return { vertices, concavity: area(hull(points)) / size };
}

