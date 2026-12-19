// Native graph nodes where separately baked lines form the shared carriageway.
const railJoins = [
  [-27347.11, 111371.33, -0.247, 0.972],
  [-27316.32, 111387.72, 0.597, -0.804],
  [-27171.98, 111505.97, 0.566, -0.827],
];

export function alignSharedRailEnds(tile, road, path) {
  if (tile.zone !== 0 || (road.railCorridor !== 493318801 && road.id !== 1176728898)) return;
  for (const section of [path.sections[0], path.sections.at(-1)]) {
    const e = tile.originX + section.x, n = tile.originY + section.y;
    for (const [x, y, nx, ny] of railJoins) {
      if (Math.hypot(e - x, n - y) > 0.035) continue;
      const sign = Math.sign(section.lx * nx + section.ly * ny);
      section.lx = section.rx = sign * nx;
      section.ly = section.ry = sign * ny;
      break;
    }
  }
}
