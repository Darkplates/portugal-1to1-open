/** Area-weighted normal from the three positions at the given offsets. */
export function triangleNormal(a, ai, b, bi, c, ci) {
  const ux = b[bi] - a[ai], uy = b[bi + 1] - a[ai + 1], uz = b[bi + 2] - a[ai + 2];
  const vx = c[ci] - a[ai], vy = c[ci + 1] - a[ai + 1], vz = c[ci + 2] - a[ai + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

export function unitNormal(x, y, z) {
  const length = Math.hypot(x, y, z);
  return length > 1e-10 ? [x / length, y / length, z / length] : [0, 1, 0];
}

function stackOutline(points, detail) {
  const edge = points.filter(([x, y], i) => {
    const [previousX, previousY] = points[(i + points.length - 1) % points.length];
    return Math.hypot(x - previousX, y - previousY) > 0.01;
  });
  let area = 0;
  for (let i = 0; i < edge.length; i++) {
    const [x, y] = edge[i], [u, v] = edge[(i + 1) % edge.length];
    area += x * v - y * u;
  }
  if (edge.length < 3 || Math.abs(area) < 0.0001) return [];
  if (area < 0) edge.reverse();
  return edge.flatMap(([x, y], i) => {
    const [u, v] = edge[(i + 1) % edge.length];
    return detail && Math.hypot(u - x, v - y) > 2.5 ? [[x, y], [(x + u) / 2, (y + v) / 2]] : [[x, y]];
  });
}

/** Loft the mapped skirt into a jointed column with a wave notch and broken bedding. */
export function loftSeaStack(stack, tile, quality) {
  const { points, height, e, n } = stack;
  if (!(height > 0) || ![height, e, n].every(Number.isFinite) || points.length < 3 ||
      !points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))) return undefined;
  const outline = stackOutline(points.map(([x, y]) => [x - e, y - n]), quality !== 'low');
  if (!outline.length) return undefined;
  let longest = 0, tx = 1, ty = 0;
  for (let i = 0; i < outline.length; i++) for (let j = 0; j < i; j++) {
    const dx = outline[i][0] - outline[j][0], dy = outline[i][1] - outline[j][1];
    const span = Math.hypot(dx, dy);
    if (span > longest) { longest = span; tx = dx / span; ty = dy / span; }
  }
  const along = outline.map(([x, y]) => x * tx + y * ty);
  const across = outline.map(([x, y]) => y * tx - x * ty);
  const longScale = Math.min(1, height * 1.07 / longest);
  const shortScale = Math.min(1, height / (Math.max(...across) - Math.min(...across)));
  const peakAngle = e * 0.21 + n * 0.37;
  const lean = Math.min(0.52, height * 0.055);
  const midX = e - tile.originX, midZ = tile.originY - n;
  const rings = quality === 'low'
    ? [[-1.6, 1], [-.36, .86], [.12, .61], [.19, .94], [.68, .87], [.73, .65], [.94, .61]]
    : [[-1.6, 1], [-.36, .86], [.12, .61], [.19, .94], [.48, .85], [.68, .87], [.73, .65], [.94, .61]];
  const count = outline.length;
  const positions = [], indices = [];
  for (const [t, radius] of rings) for (let i = 0; i < count; i++) {
    const fraction = Math.max(0, t);
    const angle = Math.atan2(across[i], along[i]);
    // Vertical joints persist through successive beds and across detail levels.
    const joint = Math.sin(outline[i][0] * 2.71 + outline[i][1] * 1.89 + peakAngle);
    const seam = Math.cos(3 * angle + peakAngle);
    const fracture = .91 + .105 * joint + .065 * seam + .045 * Math.sin(7 * angle + 12 * fraction);
    const a = t === -1.6 ? along[i] : along[i] * longScale * radius * fracture;
    const b = t === -1.6 ? across[i] : across[i] * shortScale * radius * fracture;
    const offset = fraction * lean;
    const dip = .035 * seam + .015 * joint;
    const y = t < 0 ? t : height * (t + dip * t - (t > .9 ? .066 * (1 - joint) : 0));
    positions.push(midX + a * tx - b * ty + offset * Math.cos(peakAngle), y,
      midZ - a * ty - b * tx + offset * Math.sin(peakAngle));
  }
  for (let row = 1; row < rings.length; row++) for (let i = 0; i < count; i++) {
    const a = (row - 1) * count + i, b = a + count;
    const d = (row - 1) * count + (i + 1) % count, c = d + count;
    indices.push(a, d, b, b, d, c);
  }
  const peak = positions.length / 3, top = peak - count;
  positions.push(midX + lean * Math.cos(peakAngle), height, midZ + lean * Math.sin(peakAngle));
  for (let i = 0; i < count; i++) indices.push(top + i, top + (i + 1) % count, peak);

  const sums = new Float64Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    const normal = triangleNormal(positions, a, positions, b, positions, c);
    for (const offset of [a, b, c]) for (let axis = 0; axis < 3; axis++) sums[offset + axis] += normal[axis];
  }
  const normals = new Array(positions.length);
  for (let i = 0; i < normals.length; i += 3) {
    const [x, y, z] = unitNormal(sums[i], sums[i + 1], sums[i + 2]);
    normals[i] = x;
    normals[i + 1] = y;
    normals[i + 2] = z;
  }
  return { positions, indices, normals };
}
