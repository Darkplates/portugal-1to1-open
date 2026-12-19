import { ModelBuilder } from '../geometry.js';

class Surface {
  count = 0;
  positions = new Float32Array(192);
  uvs = new Float32Array(128);

  reserve(vertices) {
    if (this.count + vertices <= this.positions.length / 3) return;
    const positions = new Float32Array(this.positions.length * 2);
    const uvs = new Float32Array(this.uvs.length * 2);
    positions.set(this.positions);
    uvs.set(this.uvs);
    this.positions = positions;
    this.uvs = uvs;
  }

  vertex(point, uv) {
    const i = this.count++;
    this.positions[i * 3] = point[0];
    this.positions[i * 3 + 1] = point[1];
    this.positions[i * 3 + 2] = point[2];
    this.uvs[i * 2] = uv ? uv[0] : point[0] / 3;
    this.uvs[i * 2 + 1] = uv ? uv[1] : point[2] / 3;
  }
}

// Keep the large curtain-wall surfaces in one growing typed batch per material.
export class W288Builder extends ModelBuilder {
  surfaces = new Map();

  surface(material, vertices) {
    let surface = this.surfaces.get(material);
    if (!surface) {
      surface = new Surface();
      this.surfaces.set(material, surface);
    }
    surface.reserve(vertices);
    return surface;
  }

  triangle(material, a, b, c, uv) {
    const surface = this.surface(material, 3);
    surface.vertex(a, uv?.[0]);
    surface.vertex(b, uv?.[1]);
    surface.vertex(c, uv?.[2]);
  }

  quad(material, a, b, c, d, uv) {
    const surface = this.surface(material, 6);
    surface.vertex(a, uv?.[0]);
    surface.vertex(b, uv?.[1]);
    surface.vertex(c, uv?.[2]);
    surface.vertex(a, uv?.[0]);
    surface.vertex(c, uv?.[2]);
    surface.vertex(d, uv?.[3]);
  }

  finish() {
    const { BufferGeometry, BufferAttribute, Float32BufferAttribute } = this.THREE;
    const Attribute = BufferAttribute ?? Float32BufferAttribute;
    for (const [material, { count, positions, uvs }] of this.surfaces) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Attribute(positions.subarray(0, count * 3), 3));
      geometry.setAttribute('uv', new Attribute(uvs.subarray(0, count * 2), 2));
      geometry.computeVertexNormals();
      this.mesh(material, geometry);
    }
    return super.finish();
  }
}
