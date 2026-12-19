// Small test double for the subset of three.js used by the model builders.
// Geometry reports CPU bounds and primitive triangle counts without WebGL.
import { multiplyMatrices } from '../../client/landmarks/audit/geometry.mjs';

class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  toArray() { return [this.x, this.y, this.z]; }
  clone() { return new Vector3(...this.toArray()); }
  sub(v) { return this.set(this.x - v.x, this.y - v.y, this.z - v.z); }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  cross(v) {
    return this.set(this.y * v.z - this.z * v.y, this.z * v.x - this.x * v.z, this.x * v.y - this.y * v.x);
  }
  normalize() {
    const length = Math.hypot(...this.toArray());
    return this.set(this.x / length, this.y / length, this.z / length);
  }
}

class Object3D {
  constructor() {
    this.position = new Vector3();
    this.scale = new Vector3(1, 1, 1);
    this.userData = {};
    this.children = [];
    this.visible = true;
    this.rotation = {
      set: (x, y, z = 0) => { Object.assign(this.rotation, { x, y, z }); this.direction = null; },
      x: 0, y: 0, z: 0,
    };
    this.quaternion = {
      setFromUnitVectors: (_up, direction) => { this.direction = direction; },
    };
  }
  add(object) { this.children.push(object); object.parent = this; }
  remove(object) {
    const index = this.children.indexOf(object);
    if (index >= 0) {
      this.children.splice(index, 1);
      object.parent = null;
    }
  }
  traverse(fn) {
    fn(this);
    for (const child of this.children) child.traverse(fn);
  }
  traverseVisible(fn) {
    if (!this.visible) return;
    fn(this);
    for (const child of this.children) child.traverseVisible(fn);
  }
  updateMatrix() {
    const direction = this.direction;
    let x, y, z;
    if (direction) {
      // The shortest rotation mapping +Y to the beam direction.
      y = direction.toArray();
      const [a, b, c] = y;
      const inverse = 1 / (1 + b);
      x = b < -0.999999 ? [-1, 0, 0] : [1 - a * a * inverse, -a, -a * c * inverse];
      z = b < -0.999999 ? [0, 0, 1] : [-a * c * inverse, -c, 1 - c * c * inverse];
    } else {
      const t = this.rotation.y;
      x = [Math.cos(t), 0, -Math.sin(t)];
      y = [0, 1, 0];
      z = [Math.sin(t), 0, Math.cos(t)];
    }
    const p = this.position.toArray();
    const scale = this.scale.toArray();
    this.matrix = {
      elements: [...x.map(a => a * scale[0]), 0, ...y.map(a => a * scale[1]), 0,
        ...z.map(a => a * scale[2]), 0, ...p, 1],
      clone() { return { elements: this.elements.slice() }; },
    };
  }
  updateMatrixWorld() {
    const visit = (object, parent) => {
      object.updateMatrix();
      let local = object.matrix.elements;
      const { x, y, z } = object.rotation;
      if (!object.direction && (x || z)) {
        // Three.js uses XYZ Euler order by default. Keep updateMatrix()'s
        // original yaw-only path for older bounds tests.
        const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y);
        const cz = Math.cos(z), sz = Math.sin(z);
        const [a, b, c] = object.scale.toArray();
        local = [
          a * cy * cz, a * (cx * sz + sx * sy * cz), a * (sx * sz - cx * sy * cz), 0,
          -b * cy * sz, b * (cx * cz - sx * sy * sz), b * (sx * cz + cx * sy * sz), 0,
          c * sy, -c * sx * cy, c * cx * cy, 0,
          ...object.position.toArray(), 1,
        ];
      }
      object.matrixWorld = { elements: parent ? multiplyMatrices(parent, local) : local };
      for (const child of object.children) visit(child, object.matrixWorld.elements);
    };
    visit(this, this.parent?.matrixWorld?.elements);
  }
}

class BufferGeometry {
  constructor() { this.attributes = {}; }
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  setIndex(indices) { this.index = { array: Uint32Array.from(indices), count: indices.length }; }
  clone() {
    const copy = new BufferGeometry();
    for (const [name, value] of Object.entries(this.attributes)) {
      copy.setAttribute(name, new Attribute(value.array, value.itemSize));
    }
    if (this.index) copy.index = { ...this.index };
    return copy;
  }
  computeVertexNormals() {}
  dispose() { this.disposed = true; }
}
class Attribute {
  constructor(array, itemSize) {
    this.array = new Float32Array(array);
    this.count = this.array.length / itemSize;
    this.itemSize = itemSize;
  }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
}
function vertices(geometry, points, count) {
  geometry.setAttribute('position', new Attribute(points.flat(), 3));
  if (count !== undefined) geometry.index = { count };
}
class BoxGeometry extends BufferGeometry {
  constructor() {
    super();
    const points = [];
    for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) points.push([x, y, z]);
    vertices(this, points, 36);
  }
}
class CylinderGeometry extends BufferGeometry {
  constructor(top, bottom, height, segments) {
    super();
    const points = [];
    for (let i = 0; i < segments; i++) {
      const angle = i * Math.PI * 2 / segments;
      for (const [radius, y] of [[bottom, -height / 2], [top, height / 2]]) {
        points.push([Math.sin(angle) * radius, y, Math.cos(angle) * radius]);
      }
    }
    vertices(this, points, (top === 0 || bottom === 0 ? 2 : 4) * segments * 3);
  }
}
class SphereGeometry extends BufferGeometry {
  constructor(radius, width, height) {
    super();
    const points = [];
    for (let j = 0; j <= height; j++) for (let i = 0; i <= width; i++) {
      const phi = i * Math.PI * 2 / width, theta = j * Math.PI / height;
      points.push([-radius * Math.cos(phi) * Math.sin(theta), radius * Math.cos(theta), radius * Math.sin(phi) * Math.sin(theta)]);
    }
    vertices(this, points, 6 * width * (height - 1));
  }
}
class LatheGeometry extends BufferGeometry {
  constructor(outline, segments) {
    super();
    const points = [];
    for (let i = 0; i < segments; i++) {
      const angle = i * Math.PI * 2 / segments;
      for (const { x, y } of outline) points.push([x * Math.sin(angle), y, x * Math.cos(angle)]);
    }
    vertices(this, points, 6 * segments * (outline.length - 1));
  }
}
class ExtrudeGeometry extends BufferGeometry {
  constructor(shape, { depth }) {
    super();
    const rings = [shape, ...shape.holes];
    const points = rings.flatMap(ring => ring.points.flatMap(({ x, y }) => [[x, y, 0], [x, y, depth]]));
    const count = rings.reduce((sum, ring) => sum + ring.points.length, 0);
    // Two triangulated caps and two triangles per side, including inner walls.
    vertices(this, points, (count * 4 + shape.holes.length * 4 - 4) * 3);
  }
}
class Mesh extends Object3D {
  constructor(geometry, material) {
    super();
    this.isMesh = true;
    this.geometry = geometry;
    this.material = material;
  }
}
class InstancedMesh extends Mesh {
  constructor(geometry, material, count) {
    super(geometry, material);
    this.isInstancedMesh = true;
    this.count = count;
    this.instanceMatrix = { array: new Float32Array(count * 16) };
  }
  setMatrixAt(i, matrix) { this.instanceMatrix.array.set(matrix.elements, i * 16); }
  computeBoundingBox() {}
  computeBoundingSphere() {}
  dispose() { this.disposed = true; }
}
class Path {
  constructor(points) { this.points = points; }
  closePath() {}
}
class Shape extends Path {
  constructor(points) { super(points); this.holes = []; }
}
class LOD extends Object3D {
  constructor() {
    super();
    this.isLOD = true;
    this.levels = [];
    this.current = 0;
  }
  addLevel(object, distance, hysteresis) {
    this.levels.push({ object, distance, hysteresis });
    this.add(object);
  }
  getCurrentLevel() { return this.current; }
  update(camera) {
    const a = this.matrixWorld.elements, b = camera.matrixWorld.elements;
    const distance = Math.hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]) / camera.zoom;
    let active = 0;
    for (const [i, level] of this.levels.entries()) {
      const { object, hysteresis } = level;
      if (distance < level.distance * (object.visible ? 1 - hysteresis : 1)) break;
      active = i;
    }
    this.levels.forEach(({ object }, i) => { object.visible = i === active; });
    this.current = active;
  }
}
class Color {
  constructor(value) { this.setHex(value); }
  setHex(value) { this.value = value; return this; }
  lerp() { return this; }
}

export const HEADLESS_THREE = {
  Vector2: class { constructor(x, y) { this.x = x; this.y = y; } },
  Vector3, Object3D, Group: Object3D, LOD,
  Mesh, InstancedMesh, BufferGeometry, Float32BufferAttribute: Attribute,
  BoxGeometry, CylinderGeometry, SphereGeometry, LatheGeometry, ExtrudeGeometry,
  Path, Shape,
  Color,
  MeshStandardMaterial: class {
    constructor(opts) {
      Object.assign(this, opts);
      this.color = new Color(opts.color);
      this.emissive = new Color(opts.emissive);
    }
    dispose() { this.disposed = true; }
  },
};
