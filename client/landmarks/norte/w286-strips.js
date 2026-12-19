// Indexed metre-space ribbons. Each pair of vertices forms a section
// shared by the two adjacent panels.
export class SurfaceStrips {
  constructor() {
    this.positions = [];
    this.indices = [];
  }

  vertex(x, y, z) {
    const index = this.positions.length / 3;
    this.positions.push(x, y, z);
    return index;
  }

  quad(a, b, c, d, reverse = false) {
    if (reverse) this.indices.push(a, c, b, a, d, c);
    else this.indices.push(a, b, c, a, c, d);
  }

  panel(a, b, c, d, reverse = false) {
    this.quad(this.vertex(...a), this.vertex(...b), this.vertex(...c), this.vertex(...d), reverse);
  }

  ribbon(path, y0, z0, y1, z1, reverse = false, lateralX = 0, lateralZ = 1) {
    let previous;
    for (const [x, y, z] of path) {
      const a = this.vertex(x + lateralX * z0, y + y0, z + lateralZ * z0);
      this.vertex(x + lateralX * z1, y + y1, z + lateralZ * z1);
      if (previous !== undefined) this.quad(previous, previous + 1, a + 1, a, reverse);
      previous = a;
    }
  }

  add(g, material, name, { mapUV, bounds = false } = {}) {
    const { THREE } = g;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    if (g.materials[material].map || mapUV) {
      const uv = [];
      for (let i = 0; i < this.positions.length; i += 3) {
        const x = this.positions[i], y = this.positions[i + 1], z = this.positions[i + 2];
        if (mapUV) uv.push(...mapUV(x, y, z));
        else uv.push((x + z) / 4, (x - z + y * 2) / 8);
      }
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    }
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    if (bounds) {
      geometry.computeBoundingBox?.();
      geometry.computeBoundingSphere?.();
    }
    const mesh = g.mesh(material, geometry);
    mesh.name = name;
    return mesh;
  }
}
