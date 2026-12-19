// Absolute v10 L0 terrain heights in metres at the surveyed local positions.
const parapetGround = {
  414309033: [99.34, 101.66, 104.67, 94.65, 98.62, 96.68],
  412992464: [110.53, 110.35, 110.81, 111.28],
  412992465: [111.79, 112.09, 110.86],
};
const upperStationGround = [116.36, 116.8, 117.58, 117.72, 118.68, 118.24, 117.76];
const upperPlatform = 117.92;
const trackSurveyDatum = 115.54;

// Bobadela's local X and Z grid starts at (-24, -34), with 8 m steps.
const arenaGround = [
  [377.44, 377.58, 377.80, 378.07, 378.37, 378.85, 379.75],
  [376.72, 376.67, 376.82, 377.10, 377.48, 378.05, 379.01],
  [375.97, 375.71, 375.78, 376.05, 376.52, 377.20, 378.23],
  [375.25, 374.76, 374.75, 375.01, 375.57, 376.37, 377.46],
  [374.87, 374.41, 374.42, 374.73, 375.35, 376.21, 377.33],
  [374.77, 374.56, 374.72, 375.13, 375.79, 376.65, 377.71],
  [374.68, 374.72, 375.03, 375.54, 376.29, 377.12, 377.92],
  [374.63, 374.90, 375.36, 375.97, 376.84, 377.63, 377.98],
  [374.86, 375.22, 375.75, 376.35, 377.01, 377.57, 377.78],
];
const mix = (a, b, t) => a + (b - a) * t;

function arenaFloor(x, z) {
  const u = Math.max(0, Math.min(6, (x + 24) / 8));
  const v = Math.max(0, Math.min(8, (z + 34) / 8));
  const i = Math.min(5, Math.floor(u)), j = Math.min(7, Math.floor(v));
  const low = mix(arenaGround[j][i], arenaGround[j][i + 1], u - i);
  const high = mix(arenaGround[j + 1][i], arenaGround[j + 1][i + 1], u - i);
  return mix(low, high, v - j);
}

function upperFooting(ring, datum) {
  function point([x, z]) {
    let best = Infinity, height = 0;
    for (const [i, [a, b]] of ring.entries()) {
      const next = (i + 1) % ring.length;
      const dx = ring[next][0] - a, dz = ring[next][1] - b;
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
      const distance = Math.hypot(x - a - t * dx, z - b - t * dz);
      if (distance >= best) continue;
      best = distance;
      height = mix(upperStationGround[i], upperStationGround[next], t);
    }
    return [x, height - datum, z];
  }
  return (a, b) => [point(a), point(b)];
}

export function fitWorldGroundNazare(id, parts, { e, n, groundZ }) {
  if (!Number.isFinite(e) || !Number.isFinite(n) || !Number.isFinite(groundZ)) return parts;
  if (id === 'ascensor-da-nazare') {
    return parts.map(part => {
      if (part.role === 'upper-station') return { ...part, worldGrade: true,
        y: upperPlatform - groundZ, footing: upperFooting(part.rings[0], groundZ) };
      if (part.role !== 'funicular-track' && part.role !== 'funicular-loop') return part;
      return { ...part, path: part.path.map(([x, y, z]) => [x, y + trackSurveyDatum - groundZ, z]) };
    });
  }
  if (id === 'miradouro-do-sitio-da-nazare') {
    return parts.map(part => {
      const heights = parapetGround[part.id];
      if (!heights) return part;
      return { ...part, path: part.path.map(([x, , z], index) => [x, heights[index] - groundZ, z]) };
    });
  }
  if (id === 'anfiteatro-romano-de-bobadela') {
    return parts.map(part => ({ ...part, groundLift: (x, z) => arenaFloor(x, z) - groundZ - part.y }));
  }
  return parts;
}

// Apply the same ground profile to the shell, masonry details and their LODs.
export function liftArenaMasonry(builder, lift) {
  if (!lift) return;
  for (const batch of [builder, ...builder.ranges]) {
    for (const { positions } of batch.surfaces.values()) {
      for (let i = 0; i < positions.length; i += 3) positions[i + 1] += lift(positions[i], positions[i + 2]);
    }
    for (const { matrices, count } of batch.batches.values()) {
      for (let i = 0; i < count * 16; i += 16) matrices[i + 13] += lift(matrices[i + 12], matrices[i + 14]);
    }
  }
}
