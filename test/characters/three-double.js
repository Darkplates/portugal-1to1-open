// CPU test adapter for the scene graph and the vector/quaternion operations used by W25.
// The standalone preview exercises Three.js r170 and its GPU path.
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { Object.assign(this, { x, y, z }); return this; }
  add(v) { return this.set(this.x + v.x, this.y + v.y, this.z + v.z); }
  copy(v) { return this.set(v.x, v.y, v.z); }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  normalize() {
    const n = Math.hypot(this.x, this.y, this.z) || 1;
    return this.set(this.x / n, this.y / n, this.z / n);
  }
  applyQuaternion(q) {
    const { x, y, z } = this;
    const rotation = new Quaternion(x, y, z, 0);
    rotation.copy(q).multiply({ x, y, z, w: 0 }).multiply(new Quaternion().copy(q).invert());
    return this.copy(rotation);
  }
  toArray() { return [this.x, this.y, this.z]; }
}

export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.set(x, y, z, w); }
  set(x, y, z, w) { Object.assign(this, { x, y, z, w }); return this; }
  identity() { return this.set(0, 0, 0, 1); }
  copy(q) { return this.set(q.x, q.y, q.z, q.w); }
  invert() { return this.set(-this.x, -this.y, -this.z, this.w); }
  multiply({ x: b, y: c, z: d, w: e }) {
    const { x, y, z, w } = this;
    return this.set(w * b + x * e + y * d - z * c, w * c - x * d + y * e + z * b,
      w * d + x * c - y * b + z * e, w * e - x * b - y * c - z * d);
  }
  setFromAxisAngle(axis, value) {
    const s = Math.sin(value / 2);
    return this.set(axis.x * s, axis.y * s, axis.z * s, Math.cos(value / 2));
  }
  setFromUnitVectors(a, b) {
    const w = 1 + a.x * b.x + a.y * b.y + a.z * b.z;
    if (w < 1e-8) return this.set(1, 0, 0, 0);
    const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
    const norm = Math.hypot(x, y, z, w);
    return this.set(x / norm, y / norm, z / norm, w / norm);
  }
}

class Rotation {
  constructor(quaternion) { this.quaternion = quaternion; this.set(0, 0, 0); }
  set(x, y, z, order = 'XYZ') {
    Object.assign(this, { x, y, z });
    const angles = { X: [new Vector3(1), x], Y: [new Vector3(0, 1), y], Z: [new Vector3(0, 0, 1), z] };
    this.quaternion.identity();
    for (const axis of order) this.quaternion.multiply(new Quaternion().setFromAxisAngle(...angles[axis]));
  }
}

export class Group {
  constructor() {
    this.children = [];
    this.position = new Vector3();
    this.scale = new Vector3(1, 1, 1);
    this.quaternion = new Quaternion();
    this.rotation = new Rotation(this.quaternion);
    this.visible = true;
  }
  add(object) { this.children.push(object); object.parent = this; }
  removeFromParent() {
    if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = undefined;
  }
  lookAt(...target) { this.target = target; }
  updateMatrixWorld() {}
}

export class Bone extends Group {}
export class BufferGeometry {
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  setIndex(index) { this.index = index; }
  computeVertexNormals() { this.computedNormals = true; }
  dispose() { this.disposed = true; }
}
export class BufferAttribute {
  constructor(array, size) { this.array = array; this.itemSize = size; }
}
export class MeshStandardMaterial {
  constructor(options) { Object.assign(this, options); }
  dispose() { this.disposed = true; }
}
export class SpriteMaterial extends MeshStandardMaterial {}
export class ShaderMaterial extends MeshStandardMaterial {}
export class Mesh extends Group {
  constructor(geometry, material) { super(); Object.assign(this, { geometry, material }); }
}
export class Points extends Mesh {}
export class SkinnedMesh extends Mesh {
  constructor(geometry, material) { super(geometry, material); this.isSkinnedMesh = true; }
  bind(skeleton) { this.skeleton = skeleton; }
}
export class Sphere {
  constructor(center, radius) { Object.assign(this, { center, radius }); }
}
export class Skeleton {
  constructor(bones) { this.bones = bones; }
  dispose() { this.disposed = true; }
}
export class Sprite extends Group {
  constructor(material) { super(); Object.assign(this, { material, isSprite: true }); }
}
export class DataTexture {
  constructor(pixels, width, height) {
    this.image = { data: pixels, width, height };
    this.repeat = new Vector3();
    this.offset = new Vector3();
  }
  dispose() { this.disposed = true; }
}
export const SRGBColorSpace = 'srgb';
export const LinearFilter = 'linear';
