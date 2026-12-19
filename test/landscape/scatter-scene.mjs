class Group {
  children = [];
  position = { set: (...values) => { this.coords = values; } };
  add(...nodes) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  remove(...nodes) { for (const node of nodes) node.removeFromParent(); }
  removeFromParent() {
    if (this.parent) this.parent.children = this.parent.children.filter(node => node !== this);
    this.parent = null;
  }
  updateWorldMatrix() {}
  traverse(call) {
    call(this);
    for (const node of this.children) node.traverse(call);
  }
}

class Attribute {
  constructor(array, itemSize) { Object.assign(this, { array, itemSize }); }
  setUsage() {}
  setXYZ(i, ...values) { this.array.set(values, i * this.itemSize); }
  setXYZW(i, ...values) { this.array.set(values, i * this.itemSize); }
}

class Geometry {
  attrs = {};
  get attributes() { return this.attrs; }
  setAttribute(name, attr) { this.attrs[name] = attr; }
  getAttribute(name) { return this.attrs[name]; }
  deleteAttribute(name) { delete this.attrs[name]; }
  clone() { return Object.assign(new Geometry(), this, { attrs: { ...this.attrs } }); }
  setIndex(index) { this.index = index; }
  computeVertexNormals() {}
  computeBoundingBox() {}
  computeBoundingSphere() {}
  dispose() { this.disposed = true; }
}

class Mesh extends Group {
  isMesh = true;
  userData = {};
  constructor(geometry, material) {
    super();
    Object.assign(this, { geometry, material });
  }
}

class InstancedMesh extends Mesh {
  isInstancedMesh = true;
  constructor(geometry, material, count) {
    super(geometry, material);
    this.count = count;
    this.instanceMatrix = new Attribute(new Float32Array(count * 16), 16);
  }
  setMatrixAt(i, matrix) { this.instanceMatrix.array.set(matrix.values, i * 16); }
  computeBoundingSphere() { this.boundsCount = this.count; this.boundingSphere = { radius: 0 }; }
  dispose() { this.disposed = true; }
}

class Material {
  isMeshStandardMaterial = true;
  constructor(options) { Object.assign(this, options); }
  onBeforeCompile() {}
  customProgramCacheKey() { return this.name ?? 'standard'; }
  clone() { return Object.assign(new this.constructor(), this); }
  dispose() { this.disposed = true; }
}

class DataTexture {
  constructor(data, width, height) { Object.assign(this, { data, width, height }); }
  dispose() { this.disposed = true; }
}

const THREE = {
  Group, Mesh, InstancedMesh, MeshStandardMaterial: Material, MeshLambertMaterial: Material, DataTexture,
  BufferGeometry: Geometry, BufferAttribute: Attribute, InstancedBufferAttribute: Attribute,
  Float32BufferAttribute: class extends Attribute {
    constructor(array, itemSize) { super(Float32Array.from(array), itemSize); }
  },
  Matrix4: class { set(...values) { this.values = values; } },
  Vector4: class { constructor(...values) { this.values = values; } },
  DoubleSide: 2, LinearFilter: 1006, LinearMipmapLinearFilter: 1008,
};

export { Group, Attribute, Geometry, Mesh, InstancedMesh, Material, DataTexture, THREE };
