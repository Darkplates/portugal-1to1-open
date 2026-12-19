class Vector {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { Object.assign(this, { x, y, z }); }
}

class Group {
  children = [];
  visible = true;
  position = new Vector();
  add(object) {
    object.removeFromParent();
    this.children.push(object);
    object.parent = this;
  }
  removeFromParent() {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = undefined;
  }
}

class Mesh extends Group {
  isMesh = true;
  constructor(geometry, material) {
    super();
    Object.assign(this, { geometry, material });
  }
}

class Points extends Mesh { isMesh = false; }

class BufferGeometry {
  attributes = {};
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name]; }
  computeBoundingBox() {}
  computeBoundingSphere() { this.boundingSphere = { radius: 64 }; }
  dispose() { this.disposed = true; }
}

class Attribute {
  constructor(values, size) { this.count = values.length / size; }
}

class Color {
  setScalar(v) { this.r = this.g = this.b = v; }
  setHex(v) { [this.r, this.g, this.b] = [v >> 16 & 255, v >> 8 & 255, v & 255].map(n => n / 255); }
}

class Material {
  color = new Color();
  constructor(props) { Object.assign(this, props); }
  clone() { return new Material({ ...this }); }
  customProgramCacheKey() { return this.onBeforeCompile.toString(); }
  onBeforeCompile() {}
  dispose() { this.disposed = true; }
}

const THREE = { Group, Mesh, Points, BufferGeometry, Float32BufferAttribute: Attribute, Color,
  MeshStandardMaterial: Material, MeshBasicMaterial: Material, ShaderMaterial: Material,
  UniformsUtils: { clone: structuredClone }, UniformsLib: { fog: {} }, Vector2: Vector };

export function lifecycleContext(e, n, h, zone) {
  const origin = { e, n, local(e, n, h = 0) { return [e - this.e, h, this.n - n]; } };
  return { THREE, origin, scene: new Group(), camera: { position: new Vector(0, h + 5, 0) },
    player: { zone }, settings: { quality: 'high' }, renderer: { domElement: { height: 720 } },
    uniforms: { uTime: { value: 30 }, uNight: { value: 1 } }, services: {} };
}
