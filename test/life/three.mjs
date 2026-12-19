import assert from 'node:assert/strict';

class Vector {
  set(x, y, z) { return Object.assign(this, { x, y, z }); }
}

export class Group {
  children = [];
  add(object) { this.children.push(object); object.parent = this; }
  remove(object) { this.children = this.children.filter(value => value !== object); delete object.parent; }
  removeFromParent() { this.parent?.remove(this); }
}

class Object3D {
  position = new Vector();
  rotation = new Vector();
  scale = new Vector();
  updateMatrix() {
    const {x,y,z}=this.position;
    const {x:pitch,y:yaw,z:roll}=this.rotation;
    const {x:sx,y:sy,z:sz}=this.scale;
    this.matrix=[x,y,z];
    // The depth recorder uses the translation tuple. Contact fitting reads
    // the same transform as a Three.js column-major Matrix4.
    Object.defineProperty(this.matrix,'elements',{get(){
      const a=Math.cos(pitch),b=Math.sin(pitch),c=Math.cos(yaw),d=Math.sin(yaw);
      const e=Math.cos(roll),f=Math.sin(roll);
      return [(c*e+d*f*b)*sx,a*f*sx,(c*f*b-d*e)*sx,0,
        (d*e*b-c*f)*sy,a*e*sy,(d*f+c*e*b)*sy,0,a*d*sz,-b*sz,a*c*sz,0,x,y,z,1];
    }});
  }
}

class Attr {
  constructor(values, itemSize) {
    this.array = new Float32Array(values);
    this.itemSize = itemSize;
    this.count = this.array.length / itemSize;
  }
  setXY(i, a, b) { this.array.set([a, b], i * this.itemSize); }
  setXYZ(i, a, b, c) { this.array.set([a, b, c], i * this.itemSize); }
  setUsage() { return this; }
  clearUpdateRanges() { this.ranges = []; }
  addUpdateRange(start, count) { this.ranges.push([start, count]); }
}

class Geometry {
  attributes = {};
  setAttribute(name, val) { this.attributes[name] = val; }
  computeBoundingBox() {}
  computeBoundingSphere() {}
  setIndex(indices) { this.index = { array: Uint16Array.from(indices), count: indices.length }; }
  setDrawRange(start, count) { this.drawRange = { start, count }; }
  computeVertexNormals() {
    const count = this.index?.count ?? this.attributes.position.count;
    assert.ok(count % 3 === 0);
    for (const attr of Object.values(this.attributes)) {
      assert.equal(attr.count, this.attributes.position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
    const xyz = this.attributes.position.array;
    for (let i = 0; i < count; i += 3) {
      const u = (this.index?.array[i] ?? i) * 3;
      const v = (this.index?.array[i + 1] ?? i + 1) * 3;
      const w = (this.index?.array[i + 2] ?? i + 2) * 3;
      const a = xyz[v] - xyz[u], b = xyz[v + 1] - xyz[u + 1], c = xyz[v + 2] - xyz[u + 2];
      const d = xyz[w] - xyz[u], e = xyz[w + 1] - xyz[u + 1], f = xyz[w + 2] - xyz[u + 2];
      assert.ok(Math.hypot(b * f - c * e, c * d - a * f, a * e - b * d) > 0.000001);
    }
  }
  dispose() { this.disposed = true; }
}

class Material {
  dispose() { this.disposed = true; }
}

class Mesh {
  constructor(geometry, material, count) {
    this.geometry = geometry;
    this.material = material;
    this.instanceMatrix = new Attr(count * 16, 16);
    this.positions = [];
  }
  setMatrixAt(i, matrix) { this.positions[i] = matrix; }
  setColorAt(i, color) { this.instanceColor.setXYZ(i, color.r, color.g, color.b); }
  dispose() { this.disposed = true; }
}

export const THREE = {
  Group, Object3D, BufferGeometry: Geometry, Float32BufferAttribute: Attr, InstancedBufferAttribute: Attr,
  InstancedMesh: Mesh, MeshStandardMaterial: Material, Frustum: class {}, Matrix4: class {}, Vector4: class { set() { return this; } }, Sphere: class {},
  DynamicDrawUsage: 35048, Color: class {
    constructor(hex = 0) { this.setHex(hex); }
    setHex(hex) { [this.r, this.g, this.b] = [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(channel => channel / 255); }
    toArray() { return [this.r, this.g, this.b]; }
  },
  ShaderChunk: { color_vertex: '#ifdef USE_INSTANCING_COLOR\n vColor.xyz *= instanceColor.xyz;\n#endif' },
};
