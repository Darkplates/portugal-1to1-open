// Overlapping ellipsoid lobes with shared normals.
const CONIFER = [-0.58, 0.24];
const clamp01 = value => Math.max(0, Math.min(1, value));

function smoothstep(low, high, value) {
  const t = clamp01((value - low) / (high - low));
  return t * t * (3 - 2 * t);
}

// Join rings of different sizes by advancing the closer of the two next
// edge midpoints in angle. Each step consumes one edge of either ring.
function joinRings(mesh, lower, upper, lowerOffset, upperOffset, color, surface) {
  let low = 0, high = 0;
  while (low < lower.length || high < upper.length) {
    const a = lower[low % lower.length], b = upper[high % upper.length];
    if (high === upper.length ||
        (low + lowerOffset + 0.5) * upper.length <= (high + upperOffset + 0.5) * lower.length) {
      mesh.smoothTriangle(a, b, lower[(low + 1) % lower.length], color, surface);
      low++;
    } else {
      mesh.smoothTriangle(a, b, upper[(high + 1) % upper.length], color, surface);
      high++;
    }
  }
}

export function addCrowns(mesh, parts, colors, far, tapered = false, rounded = false, seasonal = false,
  streetTree = false, clustered = false, leafLobes) {
  const starts = seasonal ? [] : undefined;
  const sides = tapered ? (far ? 5 : 8) : (far ? 4 : 7);
  const taper = tapered ? 0.58 : 0;
  const lobes = parts.map(([x, y, z, width, height, depth = width]) =>
    [x, y, z, width, height * 0.525, depth]);
  const lowest = Math.min(...lobes.map(([, y, , , ry]) => y - ry));
  const highest = Math.max(...lobes.map(([, y, , , ry]) => y + ry));
  for (const [index, lobe] of lobes.entries()) {
    const start = mesh.paint.length;
    const [x, y, z, rx, ry, rz] = lobe;
    const nearBroadleaf = !far && !tapered;
    const surface = Number(nearBroadleaf);
    const sculpted = nearBroadleaf && streetTree;
    const phase = index * 0.83 + 0.29;
    const dense = nearBroadleaf && rounded;
    function vertex(latitude, angle = 0) {
      const rim = Math.sqrt(1 - latitude * latitude);
      const nx = rim * Math.cos(angle), nz = rim * Math.sin(angle);
      const bulge = clustered && !dense
        ? 1 + 0.036 * Math.sin(4.5 * nx + 4.2 * latitude + 2.4 * nz + phase) +
          0.026 * Math.sin(4.1 * nz - 3.2 * nx + 3.1 * latitude - 2 * phase)
        : dense && rim > 0
        ? 1 + 0.021 * Math.sin(5.1 * nx + 3.7 * latitude + 1.9 * nz + phase) +
          0.016 * Math.sin(4.5 * nz - 3.2 * nx + 5.3 * latitude - phase)
        : 1 + (nearBroadleaf ? 0.25 : 1) * rim * (0.075 * Math.cos(3 * angle + index) +
          0.05 * Math.sin(2 * angle - latitude * 2 + index));
      const breadth = 1 - taper * latitude;
      const position = [x + rx * nx * breadth * bulge, y + ry * latitude * (dense || clustered ? bulge : 1),
        z + rz * nz * breadth * bulge];
      if (sculpted && latitude < 0 && rim > 0) {
        // Two uneven hanging clusters soften the underside within the parent lobe.
        // The falloff closes on the pole and leaves the sunlit shoulder alone.
        const swing = angle - 2 * phase;
        const cluster = Math.max(0, Math.cos(swing)) ** 5 +
          0.65 * Math.max(0, Math.cos(swing - 2.45)) ** 4;
        const drop = (dense ? 0.18 : 0.32) * rim * rim * -latitude * cluster;
        position[0] += rx * nx * drop * 0.45;
        position[1] -= ry * drop;
        position[2] += rz * nz * drop * 0.45;
      }
      // Analytic ellipsoid normals, with the vertical slope of the conifer taper.
      const ax = nx / rx;
      const ay = (latitude * breadth + taper * rim * rim) / ry;
      const az = nz / rz;
      const length = Math.hypot(ax, ay, az);
      const height = clamp01((position[1] - lowest) / (highest - lowest));
      let exposure = 1;
      for (const neighbour of lobes) {
        if (neighbour === lobe) continue;
        const [cx, cy, cz, wx, wy, wz] = neighbour;
        const distance = Math.hypot((position[0] - cx) / wx, (position[1] - cy) / wy, (position[2] - cz) / wz);
        exposure = Math.min(exposure, 0.76 + 0.24 * clamp01((distance - 0.8) / 0.55));
      }
      const shade = sculpted || clustered ? 0.67 * smoothstep(0, 0.84, -latitude) : 0;
      const light = (0.62 + 0.38 * height) * (0.84 + 0.16 * (latitude + 1) / 2) * exposure;
      return { position, normal: [ax / length, ay / length, az / length], light, shade };
    }

    // Narrow far crowns need shoulders nearer the poles to keep their four-sided rim round.
    const slenderness = ry / Math.min(rx, rz);
    const shoulder = Math.min(0.84, Math.max(0.52, 0.66 + 0.17 * (slenderness - 1)));
    const stagger = far && !tapered ? Math.min(0.5, 0.14 * slenderness) : 0;
    const nearShoulder = Math.min(0.7, 0.62 * Math.sqrt(slenderness));
    // Sample the city silhouettes at five heights. Flatter lobes concentrate
    // their rings around the rim, where an oblate crown turns most sharply.
    const ringScale = Math.min(1.05, Math.max(0.65, Math.sqrt(slenderness)));
    const closeRings = sculpted && (dense
      ? [[-0.9, 8], [-0.77 * ringScale, 8], [-0.4 * ringScale, 8], [0, 8],
        [0.4 * ringScale, 8], [0.77 * ringScale, 8]]
      : [[-0.86, 8], [-nearShoulder, 10], [0, 10], [nearShoulder, 8]]);
    const latitudes = closeRings ? closeRings.map(([latitude]) => latitude)
      : dense ? [-0.77, -0.4, 0, 0.4, 0.77].map(value => value * ringScale)
      : tapered ? CONIFER : far ? [-shoulder, shoulder] : [-nearShoulder, 0, nearShoulder];
    const offsets = closeRings ? latitudes.map(latitude => dense || latitude >= 0 ? 0.25 : 0.18)
      : dense ? [0.25, 0.25, 0.25, 0.25, 0.25] : nearBroadleaf ? [0.2, 0, 0.2] : [0, stagger];
    const rings = latitudes.map((latitude, row) => {
      const count = closeRings ? closeRings[row][1] : dense || (nearBroadleaf && row === 1) ? 8 : sides;
      return Array.from({ length: count }, (_, side) =>
        vertex(latitude, (side + offsets[row]) * 2 * Math.PI / count + phase));
    });
    const bottom = vertex(-1), top = vertex(1);
    const color = colors[index % colors.length];
    const first = rings[0], last = rings.at(-1);
    for (let side = 0; side < first.length; side++)
      mesh.smoothTriangle(bottom, first[side], first[(side + 1) % first.length], color, surface);
    for (let row = 1; row < rings.length; row++) {
      joinRings(mesh, rings[row - 1], rings[row], offsets[row - 1], offsets[row], color, surface);
    }
    for (let side = 0; side < last.length; side++)
      mesh.smoothTriangle(top, last[(side + 1) % last.length], last[side], color, surface);
    if (starts) {
      mesh.markSeason(start, [x, y - ry * 0.34, z]);
      starts.push(start);
    }
    leafLobes?.push({ start, end: mesh.paint.length, lobe, color });
  }
  return starts;
}
