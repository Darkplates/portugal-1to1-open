import { pathToFileURL } from 'node:url';
import { THREE as life } from './three.mjs';
import { HEADLESS_THREE as primitives } from '../landmarks/headless-three.js';
import { Group as SceneNode, Vector3 } from '../characters/three-double.js';
import { multiplyMatrices } from '../../client/landmarks/audit/geometry.mjs';

class Matrix4 {
  elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  multiplyMatrices(a, b) { this.elements = multiplyMatrices(a.elements, b.elements); return this; }
}

class Frustum {
  setFromProjectionMatrix({ elements: m }) {
    // Extract the six WebGL clip planes from the real column-major P*V
    // matrix, including camera translation. No actor is admitted by fiat.
    this.planes = [0, 1, 2].flatMap(row => [-1, 1].map(sign => {
      const plane = [0, 4, 8, 12].map(i => m[i + 3] + sign * m[i + row]);
      const length = Math.hypot(...plane.slice(0, 3));
      return plane.map(x => x / length);
    }));
    return this;
  }
  intersectsSphere({ center: p, radius }) {
    return this.planes.every(([x, y, z, w]) => x * p.x + y * p.y + z * p.z + w >= -radius);
  }
}

class Node extends SceneNode {
  visible = true;
  userData = {};
  remove(o) { if (o.parent === this) o.removeFromParent(); }
  getWorldPosition(out) {
    out.set(this.position.x, this.position.y, this.position.z);
    for (let p = this.parent; p; p = p.parent) out.add(p.position);
    return out;
  }
  updateMatrix() {
    const { x, y, z, w } = this.quaternion;
    const { x: sx, y: sy, z: sz } = this.scale;
    const result = new Matrix4();
    result.elements = [
      sx * (1 - 2 * (y * y + z * z)), sx * 2 * (x * y + z * w), sx * 2 * (x * z - y * w), 0,
      sy * 2 * (x * y - z * w), sy * (1 - 2 * (x * x + z * z)), sy * 2 * (y * z + x * w), 0,
      sz * 2 * (x * z + y * w), sz * 2 * (y * z - x * w), sz * (1 - 2 * (x * x + y * y)), 0,
      ...this.position.toArray(), 1,
    ];
    this.matrix = result;
  }
}

class PerspectiveCamera extends Node {
  matrixWorldInverse = new Matrix4();
  projectionMatrix = new Matrix4();
  constructor(fov, aspect, near, far) {
    super();
    const f = 1 / Math.tan(fov * Math.PI / 360);
    this.projectionMatrix.elements = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0,
      (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
  }
  updateMatrixWorld() {
    this.updateMatrix();
    const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = this.matrix.elements;
    this.matrixWorldInverse.elements = [a, d, g, 0, b, e, h, 0, c, f, i, 0,
      -(a * x + b * y + c * z), -(d * x + e * y + f * z), -(g * x + h * y + i * z), 1];
  }
}

class InstancedAttribute extends life.InstancedBufferAttribute { ranges = []; }

class InstancedMesh extends Node {
  constructor(geometry, material, count) {
    super();
    Object.assign(this, { geometry, material, count, isInstancedMesh: true });
    this.instanceMatrix = new InstancedAttribute(count * 16, 16);
  }
  setMatrixAt(i, matrix) { this.instanceMatrix.array.set(matrix.elements, i * 16); }
  setColorAt(i, color) {
    this.instanceColor ??= new InstancedAttribute(this.instanceMatrix.count * 3, 3);
    this.instanceColor.setXYZ(i, color.r, color.g, color.b);
  }
  dispose() {}
}

class Attribute extends life.Float32BufferAttribute {
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  setY(i, y) { this.array[i * this.itemSize + 1] = y; }
  setZ(i, z) { this.array[i * this.itemSize + 2] = z; }
}

class Color extends life.Color {
  setRGB(r, g, b) { return Object.assign(this, { r, g, b }); }
}

class PlaneGeometry extends life.BufferGeometry {
  constructor(w, h, divisions = 1) {
    super();
    const positions = [], indices = [];
    for (const y of [-.5, .5]) for (let i = 0; i <= divisions; i++) positions.push((i / divisions - .5) * w, y * h, 0);
    for (let i = 0; i < divisions; i++) indices.push(i, i + 1, i + divisions + 1,
      i + 1, i + divisions + 2, i + divisions + 1);
    this.setAttribute('position', new Attribute(positions, 3));
    this.setIndex(indices);
  }
}

const fallback = {
  ...life, BoxGeometry: primitives.BoxGeometry, CylinderGeometry: primitives.CylinderGeometry,
  ConeGeometry: class extends primitives.CylinderGeometry { constructor(r, h, n) { super(0, r, h, n); } },
  IcosahedronGeometry: class extends primitives.SphereGeometry { constructor(r) { super(r, 7, 4); } },
  Group: Node, Object3D: Node, Vector3, Vector2: Vector3, Matrix4, Frustum, PerspectiveCamera, InstancedMesh, Color,
  PlaneGeometry, Float32BufferAttribute: Attribute, InstancedBufferAttribute: InstancedAttribute,
  Sphere: class { center = new Vector3(); radius = 0; },
  CanvasTexture: class { dispose() {} },
  MeshStandardMaterial: class { constructor(options) { Object.assign(this, options); } dispose() {} },
};

async function localThree() {
  const file = process.env.PT1TO1_TEST_THREE;
  let url;
  if (file) url = pathToFileURL(file).href;
  else {
    try { url = import.meta.resolve('three'); }
    catch (error) { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error; }
  }
  if (!url) return fallback;
  const native = await import(url);
  if (native.REVISION !== '170') throw new Error('Expected the client Three.js revision 170');
  return native;
}

export const THREE = await localThree();

// Match Three's default linear working colours for the passenger proof when
// the local r170 distribution is absent. Existing historical captures keep
// their colour fixture.
export const LINEAR_THREE = THREE.REVISION ? THREE : {
  ...THREE,
  linearColors: true,
  ShaderChunk: { color_vertex: 'vColor.xyz *= instanceColor.xyz;' },
  Color: class extends THREE.Color {
    setHex(hex) {
      super.setHex(hex);
      const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
      return this.setRGB(linear(this.r), linear(this.g), linear(this.b));
    }
  },
};
