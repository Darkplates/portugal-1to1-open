import { preset } from '../decor/batches.js';

const matches = (matrix, i, w, h, d) =>
  Math.abs(Math.hypot(matrix[i], matrix[i + 2]) - w) < .001 && Math.abs(matrix[i + 5] - h) < .001 &&
  Math.abs(Math.hypot(matrix[i + 8], matrix[i + 10]) - d) < .001;

// Match the table and both chair seats in the existing Decor terrace batch.
// Requiring the complete footprint prevents other box and cylinder furniture
// from being mistaken for a rendered dining place.
export function terraceSeats(decor, quality) {
  const reach = preset(quality).distance;
  if (decor?.terraces) return decor.terraces.map(group => ({ ...group, reach }));
  if (decor?.placements) {
    // Without pavement meshes use each actual chair base, never the table.
    return decor.placements.filter(p => p.kind === 'terrace' && p.mounts?.length === 3 &&
      p.mounts.slice(1).every(m => m.seat && Number.isFinite(m.anchor?.h))).map(({ mounts }) => {
      const { x, y } = mounts[0].anchor;
      const people = mounts.slice(1).map(({ anchor: { x, y, h, yaw } }) => ({ x, y, z: h, yaw, seat: .46 }));
      return { kind: 'terrace', people, x, y, reach };
    });
  }
  if (!decor?.counts?.terrace) return [];
  const chairs = [], groups = [];
  for (const { model, season, matrices } of decor.batches) {
    if (model !== 'box' || season) continue;
    for (let i = 0; i < matrices.length; i += 16) {
      if (!matches(matrices, i, .34, .06, .36)) continue;
      const x = matrices[i + 12], y = -matrices[i + 14], z = matrices[i + 13];
      chairs.push({ x, y, z });
    }
  }
  for (const { model, season, matrices } of decor.batches) {
    if (model !== 'cylinder' || season) continue;
    for (let i = 0; i < matrices.length; i += 16) {
      if (!matches(matrices, i, .86, .06, .86)) continue;
      const x = matrices[i + 12], y = -matrices[i + 14], z = matrices[i + 13];
      const yaw = Math.atan2(-matrices[i + 2], matrices[i]);
      const east = Math.cos(yaw), north = Math.sin(yaw);
      const people = [-1, 1].flatMap(side => {
        const px = x + east * side * .59, py = y + north * side * .59;
        const chair = chairs.find(p => Math.hypot(p.x - px, p.y - py) < .015 && Math.abs(z - p.z - .29) < .015);
        if (!chair) return [];
        return [{ x: chair.x, y: chair.y, z: z - .72, seat: .46, yaw: yaw + side * Math.PI / 2 }];
      });
      if (people.length === 2) groups.push({ kind: 'terrace', people, x, y, reach });
    }
  }
  return groups;
}
