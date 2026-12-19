import { createMaterialRegistry } from '../../client/engine/plugins.js';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { THREE as LIFE_THREE } from '../life/three.mjs';

class Matrix {
  copy(matrix) { this.x = matrix.x; return this; }
  multiplyMatrices(a, b) { this.x = a.x + b.x; return this; }
  x = 0;
}

class Group extends HEADLESS_THREE.Group {
  matrixWorld = new Matrix();
  updateMatrix() { this.matrix = { x: this.position.x }; }
  updateWorldMatrix() {}
  add(object) { object.removeFromParent(); super.add(object); }
  removeFromParent() { detach(this); }
}

function detach(object) {
  if (!object.parent) return;
  const { children } = object.parent;
  children.splice(children.indexOf(object), 1);
  object.parent = null;
}

class Vector3 extends HEADLESS_THREE.Vector3 {
  multiplyScalar(scale) { return this.set(this.x * scale, this.y * scale, this.z * scale); }
}

class Box3 {
  min = new Vector3(Infinity, Infinity, Infinity);
  max = new Vector3(-Infinity, -Infinity, -Infinity);
  union(box) { this.expand(box.min); this.expand(box.max); return this; }
  clone() { return new Box3().union(this); }
  expand({ x, y, z }) {
    this.min.set(Math.min(this.min.x, x), Math.min(this.min.y, y), Math.min(this.min.z, z));
    this.max.set(Math.max(this.max.x, x), Math.max(this.max.y, y), Math.max(this.max.z, z));
  }
  getCenter(v) { return v.set((this.min.x + this.max.x) / 2, (this.min.y + this.max.y) / 2, (this.min.z + this.max.z) / 2); }
  getSize(v) { return v.set(this.max.x - this.min.x, this.max.y - this.min.y, this.max.z - this.min.z); }
  getBoundingSphere(sphere) { return sphere; }
  setFromObject(group) { for (const mesh of group.children) this.union(mesh.boundingBox); return this; }
  isEmpty() { return this.min.x > this.max.x; }
  expandByScalar() { return this; }
}

class BufferGeometry extends HEADLESS_THREE.BufferGeometry {
  computeBoundingBox() {
    const box = this.boundingBox = new Box3();
    const positions = this.attributes.position.array;
    const vertex = new Vector3();
    for (let i = 0; i < positions.length; i += 3) box.expand(vertex.set(positions[i], positions[i + 1], positions[i + 2]));
  }
  computeBoundingSphere() { this.boundingSphere = {}; }
}

class InstancedMesh extends HEADLESS_THREE.InstancedMesh {
  matrixWorld = new Matrix();
  removeFromParent() { detach(this); }
  dispose() { this.disposals = (this.disposals ?? 0) + 1; }
}

class Color extends LIFE_THREE.Color {
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
}

const Material = HEADLESS_THREE.MeshStandardMaterial;
const THREE = { ...HEADLESS_THREE, Group, Box3, Vector3, BufferGeometry, InstancedMesh, Color, Sphere: class {},
  InstancedBufferAttribute: HEADLESS_THREE.Float32BufferAttribute, LineBasicMaterial: Material, ShaderMaterial: Material,
  DataTexture: class { dispose() {} } };

export function tileAdapterContext() {
  return { THREE, scene: new Group(), settings: { quality: 'high' }, uniforms: {},
    services: { materials: createMaterialRegistry(), programs: { prepareWorld() {} } } };
}

export function propsOnlyTile(payload) {
  const props = { ...payload, meshes: [], plugins: {}, bitmap: undefined };
  return { ...props, payload: props };
}
