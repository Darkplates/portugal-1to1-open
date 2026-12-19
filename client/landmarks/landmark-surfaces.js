// Indexed metre-scale geometry for surveyed walls and lofted sculpture.
export function surfaceMesh(g, name, material, positions, indices) {
  const { THREE } = g;
  const geometry = new THREE.BufferGeometry();
  const uv = [];
  for (let i = 0; i < positions.length; i += 3) {
    uv.push((positions[i] + positions[i + 2]) / 8, (positions[i + 1] + positions[i + 2] * .36) / 8);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = g.mesh(material, geometry);
  mesh.name = name;
  return mesh;
}

export function surfaceBatch() {
  const positions = [], indices = [];
  return {
    face(...points) {
      const start = positions.length / 3;
      for (const point of points) positions.push(...point);
      for (let i = 1; i < points.length - 1; i++) indices.push(start, start + i, start + i + 1);
    },
    finish(g, name, material) {
      if (indices.length) return surfaceMesh(g, name, material, positions, indices);
    },
  };
}
