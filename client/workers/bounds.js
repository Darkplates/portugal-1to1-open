// Compute bounds off the main thread, after batches with the same layout merge.
export function meshBounds(mesh) {
  const { positions } = mesh;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  if ([minX, minY, minZ, maxX, maxY, maxZ].every(Number.isFinite)) {
    mesh.bounds = [minX, minY, minZ, maxX, maxY, maxZ];
  }
  return mesh;
}
