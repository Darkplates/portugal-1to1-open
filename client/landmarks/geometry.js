import { bindFloodlightOrigin, FLOODLIGHT_FOOTING_ATTRIBUTE } from './materials.js';

const TAU = Math.PI * 2;
const UP = [0, 1, 0];

// Tint individual blocks in linear colour space, without cloning materials.
// The weathering field is tied to metre coordinates, never the order of
// instances, so a shared stone retains its tone when ornament drops out.
function masonryTint(THREE, mesh, strength) {
  if (!THREE.InstancedBufferAttribute) return;
  const m=mesh.instanceMatrix.array, colours=new Float32Array(mesh.count*3);
  for(let i=0;i<mesh.count;i++) {
    const k=16*i, x=m[k+12], y=m[k+13], z=m[k+14];
    const h=Math.abs(m[k+1])+Math.abs(m[k+5])+Math.abs(m[k+9]);
    // Thin horizontal copings pick up grime. Large wall blocks get a
    // subtler wash to avoid strong seams on contiguous masonry.
    const ledge=h<.55 ? .32 : 0;
    const splash=Math.max(0,1-Math.abs(y)/4)*.26;
    const variation=.5+.5*Math.sin(3.14*x+1.79*z+5.73*y);
    const stain=strength*(ledge+splash+.42*variation)*(h>4 ? .33 : 1);
    colours[3*i]=1-.88*stain;
    colours[3*i+1]=1-.96*stain;
    colours[3*i+2]=1-stain;
  }
  mesh.instanceColor=new THREE.InstancedBufferAttribute(colours,3);
}

function sameXZ(positions, a, b) {
  return positions[a] === positions[b] && positions[a + 2] === positions[b + 2];
}

function bindWallFooting(THREE, mesh) {
  const { material, geometry, position, rotation, scale } = mesh;
  if (!material?.defaultAttributeValues?.[FLOODLIGHT_FOOTING_ATTRIBUTE] ||
      geometry.index || position.x || position.y || position.z ||
      rotation.x || rotation.y || rotation.z || scale.x !== 1 || scale.y !== 1 || scale.z !== 1) return;
  const points = geometry.attributes.position;
  if (points?.itemSize !== 3 || points.count % 6) return;
  const positions = points.array;
  let footing;
  // Merged curtain walls emit pairs of triangles with two vertical edges. Use
  // their interpolated footing for downhill bays below the common model datum.
  for (let a = 0; a < positions.length; a += 18) {
    const b = a + 3, c = a + 6, d = a + 15;
    if (Math.min(positions[a + 1], positions[b + 1], positions[c + 1], positions[d + 1]) >= 0 ||
        !sameXZ(positions, a, a + 9) || positions[a + 1] !== positions[a + 10] ||
        !sameXZ(positions, c, a + 12) || positions[c + 1] !== positions[a + 13] ||
        sameXZ(positions, a, c)) continue;
    const ab = sameXZ(positions, a, b);
    const otherA = ab ? b : d, otherC = ab ? d : b;
    if (!sameXZ(positions, a, otherA) || !sameXZ(positions, c, otherC) ||
        Math.abs(positions[a + 1] - positions[otherA + 1]) < 2.5 ||
        Math.abs(positions[c + 1] - positions[otherC + 1]) < 2.5) continue;
    const footA = Math.min(0, positions[a + 1], positions[otherA + 1]);
    const footC = Math.min(0, positions[c + 1], positions[otherC + 1]);
    footing ??= new Float32Array(points.count);
    footing.set([footA, ab ? footA : footC, footC, footA, footC, ab ? footC : footA], a / 3);
  }
  if (footing) geometry.setAttribute(FLOODLIGHT_FOOTING_ATTRIBUTE, new THREE.Float32BufferAttribute(footing, 1));
}

function mergeLayout(THREE, mesh) {
  const { geometry, material, scale } = mesh;
  if (!geometry || !material || geometry.name || mesh.name || !mesh.visible || mesh.children.length || mesh.isInstancedMesh ||
      mesh.isSkinnedMesh || mesh.isBatchedMesh || Array.isArray(material) || material.transparent ||
      mesh.renderOrder || mesh.castShadow || mesh.receiveShadow ||
      mesh.frustumCulled === false || (mesh.layers && mesh.layers.mask !== 1) || Object.keys(mesh.userData).length ||
      mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender ||
      mesh.onAfterRender !== THREE.Object3D.prototype.onAfterRender ||
      mesh.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow ||
      mesh.onAfterShadow !== THREE.Object3D.prototype.onAfterShadow ||
      mesh.customDepthMaterial || mesh.customDistanceMaterial || mesh.matrixAutoUpdate === false ||
      scale.x !== 1 || scale.y !== 1 || scale.z !== 1) return;
  const { attributes, index, drawRange, morphAttributes } = geometry;
  const position = attributes.position;
  const count = index?.count ?? position?.count;
  if (!position?.count || position.itemSize !== 3 || (attributes.normal && attributes.normal.itemSize !== 3) ||
      (index && !index.array) || count % 3 || attributes.tangent ||
      (drawRange && (drawRange.start !== 0 || drawRange.count < count)) ||
      (morphAttributes && Object.keys(morphAttributes).length)) return;
  const layout = [];
  for (const name of Object.keys(attributes).sort()) {
    const { array, count: attributeCount, itemSize, normalized } = attributes[name];
    if (!(array instanceof Float32Array) || attributeCount !== position.count || normalized) return;
    if (name !== FLOODLIGHT_FOOTING_ATTRIBUTE) layout.push(`${name}:${itemSize}`);
  }
  return layout.join('/');
}

function transformedBounds(mesh, matrix) {
  const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const points = mesh.geometry.attributes.position.array;
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i], y = points[i + 1], z = points[i + 2];
    for (let axis = 0; axis < 3; axis++) {
      const value = matrix[axis] * x + matrix[axis + 4] * y + matrix[axis + 8] * z + matrix[axis + 12];
      if (value < bounds[axis]) bounds[axis] = value;
      if (value > bounds[axis + 3]) bounds[axis + 3] = value;
    }
  }
  return bounds;
}

function combinedBounds(a, b) {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]),
    Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])];
}

function boundsRadius(b) {
  return Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2;
}

function combineMeshes(THREE, entries) {
  const geometry = new THREE.BufferGeometry();
  const attributes = { ...entries[0].mesh.geometry.attributes };
  let vertices = 0, indices = 0, indexed = false;
  for (const { mesh } of entries) {
    const part = mesh.geometry;
    attributes[FLOODLIGHT_FOOTING_ATTRIBUTE] ??= part.attributes[FLOODLIGHT_FOOTING_ATTRIBUTE];
    vertices += part.attributes.position.count;
    indices += part.index?.count ?? part.attributes.position.count;
    indexed ||= Boolean(part.index);
  }
  for (const [name, attribute] of Object.entries(attributes)) {
    if (!attribute) continue;
    const { itemSize } = attribute;
    const merged = new Float32Array(vertices * itemSize);
    let offset = 0;
    for (const { mesh, matrix, transformed } of entries) {
      const source = mesh.geometry.attributes[name]?.array;
      if (source && transformed && (name === 'position' || name === 'normal')) {
        const translation = name === 'position' ? 1 : 0;
        for (let i = 0; i < source.length; i += 3) {
          const x = source[i], y = source[i + 1], z = source[i + 2];
          for (let axis = 0; axis < 3; axis++) {
            merged[offset + i + axis] = matrix[axis] * x + matrix[axis + 4] * y + matrix[axis + 8] * z +
              translation * matrix[axis + 12];
          }
        }
      } else if (source) merged.set(source, offset);
      offset += mesh.geometry.attributes.position.count * itemSize;
    }
    const Attribute = THREE.BufferAttribute ?? THREE.Float32BufferAttribute;
    geometry.setAttribute(name, new Attribute(merged, itemSize));
  }
  if (indexed) {
    const Index = vertices > 65536 ? Uint32Array : Uint16Array;
    const index = new Index(indices);
    let vertex = 0, offset = 0;
    for (const { mesh } of entries) {
      const { index: source, attributes: { position } } = mesh.geometry;
      const count = source?.count ?? position.count;
      for (let i = 0; i < count; i++) index[offset + i] = vertex + (source ? source.array[i] : i);
      vertex += position.count;
      offset += count;
    }
    geometry.setIndex(THREE.BufferAttribute ? new THREE.BufferAttribute(index, 1) : index);
  }
  return geometry;
}

function mergePlainMeshes(THREE, group, radius, ownedGeometries) {
  const batches = new Map();
  for (const mesh of group.children) {
    const layout = mergeLayout(THREE, mesh);
    if (!layout) continue;
    let layouts = batches.get(mesh.material);
    if (!layouts) batches.set(mesh.material, layouts = new Map());
    let batch = layouts.get(layout);
    if (!batch) layouts.set(layout, batch = []);
    batch.push(mesh);
  }
  const replacements = new Map(), removed = new Set(), replacedGeometries = new Set();
  for (const layouts of batches.values()) for (const batch of layouts.values()) {
    if (batch.length < 2) continue;
    let cluster = [], bounds;
    function flush() {
      if (cluster.length < 2) return;
      const first = cluster[0].mesh;
      replacements.set(first, new THREE.Mesh(combineMeshes(THREE, cluster), first.material));
      for (const { mesh } of cluster) {
        removed.add(mesh);
        if (ownedGeometries.has(mesh.geometry)) replacedGeometries.add(mesh.geometry);
      }
    }
    for (const mesh of batch) {
      mesh.updateMatrix();
      const matrix = mesh.matrix.elements;
      const { position, rotation } = mesh;
      const transformed = Boolean(position.x || position.y || position.z || rotation.x || rotation.y || rotation.z);
      const partBounds = transformedBounds(mesh, matrix);
      const next = bounds ? combinedBounds(bounds, partBounds) : partBounds;
      if (boundsRadius(next) > radius) {
        flush();
        cluster = [];
        bounds = undefined;
      }
      if (!(boundsRadius(partBounds) <= radius)) continue;
      bounds = bounds ? next : partBounds;
      cluster.push({ mesh, matrix, transformed });
    }
    flush();
  }
  // Keep the relative submission order and the original nodes for named or stateful parts.
  if (removed.size) {
    const children = group.children.slice();
    for (const mesh of children) group.remove(mesh);
    for (const mesh of children) {
      if (replacements.has(mesh)) group.add(replacements.get(mesh));
      else if (!removed.has(mesh)) group.add(mesh);
      if (!removed.has(mesh)) replacedGeometries.delete(mesh.geometry);
    }
    for (const geometry of replacedGeometries) geometry.dispose();
  }
}

export function series(count, start, step) {
  return Array.from({ length: count }, (_, index) => start + index * step);
}

export class ModelBuilder {
  constructor(THREE, materials, name, modelRadius = 160) {
    this.THREE = THREE;
    this.materials = materials;
    this.group = new THREE.Group();
    this.group.name = name;
    this.batches = new Map();
    this.primitives = new Map();
    this.transform = new THREE.Object3D();
    this.up = new THREE.Vector3(...UP);
    this.direction = new THREE.Vector3();
    this.modelRadius = modelRadius;
    this.ownedGeometries = new Set();
  }

  instance(material, kind, position, scale, yaw = 0, direction, tint) {
    const { transform } = this;
    transform.position.set(...position);
    transform.scale.set(...scale);
    if (direction) {
      transform.quaternion.setFromUnitVectors(this.up, this.direction.set(...direction).normalize());
    } else {
      transform.rotation.set(0, yaw, 0);
    }
    transform.updateMatrix();
    const key = material + '/' + kind;
    let batch = this.batches.get(key);
    if (!batch) {
      batch = { material, kind, matrices: new Float32Array(16 * 8), count: 0 };
      this.batches.set(key, batch);
    }
    const offset = batch.count * 16;
    if (offset === batch.matrices.length) {
      const grown = new Float32Array(offset * 2);
      grown.set(batch.matrices);
      batch.matrices = grown;
    }
    batch.matrices.set(transform.matrix.elements, offset);
    if (tint !== undefined) (batch.tints ??= new Map()).set(batch.count, tint);
    batch.count++;
  }

  box(m, x, y, z, w, h, d, yaw = 0, tint) {
    this.instance(m, 'box', [x, y + h / 2, z], [w, h, d], yaw, undefined, tint);
  }

  cylinder(m, x, y, z, r, h, sides = 12, topRatio = 1, yaw = 0) {
    this.instance(m, 'cylinder:' + sides + ':' + topRatio, [x, y + h / 2, z], [r, h, r], yaw);
  }

  ball(m, x, y, z, rx, ry = rx, rz = rx) {
    this.instance(m, 'ball', [x, y, z], [rx, ry, rz]);
  }

  beam(m, a, b, width, depth = width, round = false) {
    const direction = b.map((coordinate, i) => coordinate - a[i]);
    const length = Math.hypot(...direction);
    if (length < 1e-6) return;
    this.instance(m, round ? 'cylinder:6:1' : 'box',
      a.map((coordinate, i) => coordinate + direction[i] / 2), [width, length, depth], 0, direction);
  }

  chain(m, points, width, depth = width, round = false) {
    for (let i = 1; i < points.length; i++) this.beam(m, points[i - 1], points[i], width, depth, round);
  }

  mesh(material, geometry) {
    const mesh = new this.THREE.Mesh(geometry, this.materials[material]);
    this.group.add(mesh);
    return mesh;
  }

  extrude(points, depth) {
    const { THREE } = this;
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  }

  aperture(m, outline, x, y, z, dimensions) {
    const depth = 0.07;
    const key = 'aperture:' + dimensions.join(':');
    if (!this.primitives.has(key)) this.primitives.set(key, this.extrude(outline, depth));
    this.instance(m, key, [x, y, z - depth / 2], [1, 1, 1]);
  }

  profile(m, points, z, depth, yaw = 0, x = 0) {
    const mesh = this.mesh(m, this.extrude(points, depth));
    this.ownedGeometries.add(mesh.geometry);
    mesh.position.set(x, 0, z - depth / 2 * Math.cos(yaw));
    mesh.position.x -= depth / 2 * Math.sin(yaw);
    mesh.rotation.y = yaw;
    return mesh;
  }

  lathe(m, x, y, z, outline, segments = 20) {
    const { THREE } = this;
    const geometry = new THREE.LatheGeometry(outline.map(([r, h]) => new THREE.Vector2(r, h)), segments);
    this.ownedGeometries.add(geometry);
    this.mesh(m, geometry).position.set(x, y, z);
  }

  facets(points, faces) {
    // All callers describe convex envelopes. Orient each face from their interior
    // and triangulate the flat face without introducing diagonal shading seams.
    const center = [0, 1, 2].map(axis => points.reduce((sum, p) => sum + p[axis], 0) / points.length);
    for (const [m, a, b, c, ...rest] of faces) {
      const corners = [a, b, c, ...rest].map(index => new this.THREE.Vector3(...points[index]));
      const edgeA = corners[1].clone().sub(corners[0]);
      const edgeB = corners[2].clone().sub(corners[0]);
      const inward = new this.THREE.Vector3(...center).sub(corners[0]);
      if (edgeA.cross(edgeB).dot(inward) > 0) corners.reverse();
      const positions = [];
      const uv = [];
      for (let i = 1; i < corners.length - 1; i++) {
        for (const p of [corners[0], corners[i], corners[i + 1]]) {
          positions.push(...p.toArray());
          uv.push((p.x + p.z) / 8, (p.y + p.z) / 8);
        }
      }
      const geometry = new this.THREE.BufferGeometry();
      geometry.setAttribute('position', new this.THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new this.THREE.Float32BufferAttribute(uv, 2));
      geometry.computeVertexNormals();
      this.ownedGeometries.add(geometry);
      this.mesh(m, geometry);
    }
  }

  finish() {
    const { THREE } = this;
    for (const mesh of this.group.children) bindWallFooting(THREE, mesh);
    if (this.modelRadius > 0) mergePlainMeshes(THREE, this.group, this.modelRadius, this.ownedGeometries);
    for (const { material, kind, matrices, count, tints } of this.batches.values()) {
      if (!this.primitives.has(kind)) {
        const [, sides, topRatio] = kind.split(':');
        const geometry = kind === 'box' ? new THREE.BoxGeometry(1, 1, 1)
          : kind === 'ball' ? new THREE.SphereGeometry(1, 10, 7)
          : new THREE.CylinderGeometry(Number(topRatio), 1, 1, Number(sides));
        if (kind === 'box') {
          // A positive footing marks a unit box whose vertical extent is in instanceMatrix.
          const unitBox = new Float32Array(geometry.attributes.position.count).fill(1);
          geometry.setAttribute(FLOODLIGHT_FOOTING_ATTRIBUTE, new THREE.Float32BufferAttribute(unitBox, 1));
        }
        this.primitives.set(kind, geometry);
      }
      const mesh = new THREE.InstancedMesh(this.primitives.get(kind), this.materials[material], count);
      mesh.instanceMatrix.array.set(matrices.subarray(0, count * 16));
      const strength = this.weathering?.[material];
      if (strength && kind === 'box') masonryTint(THREE, mesh, strength);
      if (tints) {
        const Attr = THREE.InstancedBufferAttribute ?? THREE.Float32BufferAttribute;
        const colors = mesh.instanceColor?.array ?? new Float32Array(count * 3).fill(1);
        for (const [index, shade] of tints) {
          for (let k = index * 3; k < index * 3 + 3; k++) colors[k] *= shade;
        }
        mesh.instanceColor = new Attr(colors, 3);
      }
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
    for (const mesh of this.group.children) bindFloodlightOrigin(mesh, this.group);
    return this.group;
  }
}

// A wall panel cut open beneath a round or two-centred pointed arch.
export function archCurve(span, rise, pointed = false, segments = 16) {
  const half = span / 2;
  const offset = (rise ** 2 - half ** 2) / (2 * half);
  const radius = half + offset;
  return series(segments + 1, 0, 1 / segments).map(t => {
    const x = (2 * t - 1) * half;
    const y = pointed && rise >= half
      ? Math.sqrt(Math.max(0, radius ** 2 - (Math.abs(x) + offset) ** 2))
      : rise * Math.sqrt(Math.max(0, 1 - (x / half) ** 2));
    return [x, y];
  });
}

export function spandrel(g, m, x, spring, z, span, rise, width, top, depth, pointed = false) {
  const opening = archCurve(span, rise, pointed).map(([dx, dy]) => [x + dx, spring + dy]);
  g.profile(m, [[x - width / 2, spring], ...opening, [x + width / 2, spring],
    [x + width / 2, top], [x - width / 2, top]], z, depth);
}

export function portal(g, stone, dark, x, base, z, span, spring, rise, pointed = false, rim = 0.25) {
  const head = archCurve(span, rise, pointed).map(([dx, dy]) => [dx, spring + dy]);
  const outline = [[-span / 2, 0], ...head, [span / 2, 0]];
  g.aperture(dark, outline, x, base, z, [span, spring, rise, pointed]);
  g.chain(stone, outline.map(([px, py]) => [x + px, base + py, z + 0.09]), rim, rim, true);
}

export function rose(g, stone, dark, x, y, z, radius) {
  const outline = series(24, 0, TAU / 24).map(t => [x + radius * Math.cos(t), y + radius * Math.sin(t)]);
  g.profile(dark, outline, z, 0.08);
  const ring = outline.map(([px, py]) => [px, py, z + 0.08]);
  g.chain(stone, [...ring, ring[0]], radius * 0.055, radius * 0.055, true);
  for (let i = 0; i < ring.length; i += 3) g.beam(stone, [x, y, z + 0.08], ring[i], radius * 0.045);
  g.ball(stone, x, y, z + 0.08, radius * 0.13, radius * 0.13, 0.12);
}

export function hipRoof(g, m, x, base, z, width, depth, height, ridgeFraction = 0.7) {
  if (depth >= width) {
    const ridge = depth * ridgeFraction / 2;
    g.facets([
      [x - width / 2, base, z - depth / 2], [x + width / 2, base, z - depth / 2],
      [x + width / 2, base, z + depth / 2], [x - width / 2, base, z + depth / 2],
      [x, base + height, z - ridge], [x, base + height, z + ridge],
    ], [[m, 0, 1, 4], [m, 1, 2, 5, 4], [m, 2, 3, 5], [m, 3, 0, 4, 5], [m, 3, 2, 1, 0]]);
  } else {
    const ridge = width * ridgeFraction / 2;
    g.facets([
      [x - width / 2, base, z - depth / 2], [x + width / 2, base, z - depth / 2],
      [x + width / 2, base, z + depth / 2], [x - width / 2, base, z + depth / 2],
      [x - ridge, base + height, z], [x + ridge, base + height, z],
    ], [[m, 0, 1, 5, 4], [m, 1, 2, 5], [m, 2, 3, 4, 5], [m, 3, 0, 4], [m, 3, 2, 1, 0]]);
  }
}

export function battlements(g, m, x, y, z, w, d, spacing = 2, merlon = 1.1) {
  const nx = Math.max(2, Math.round(w / spacing)), nz = Math.max(2, Math.round(d / spacing));
  for (const side of [-1, 1]) {
    g.box(m, x, y, z + side * d / 2, w, 0.55, 0.48);
    g.box(m, x + side * w / 2, y, z, 0.48, 0.55, d);
    for (const px of series(nx, x - w / 2, w / (nx - 1))) {
      g.box(m, px, y + 0.5, z + side * d / 2, merlon, merlon, 0.52);
    }
    for (const pz of series(nz - 2, z - d / 2 + d / (nz - 1), d / (nz - 1))) {
      g.box(m, x + side * w / 2, y + 0.5, pz, 0.52, merlon, merlon);
    }
  }
}

export function finial(g, m, x, y, z, height, radius) {
  g.cylinder(m, x, y, z, radius, height * 0.61, 8, 0.12);
  g.ball(m, x, y + height * 0.72, z, radius * 0.42, height * 0.14, radius * 0.42);
  g.cylinder(m, x, y + height * 0.82, z, radius * 0.23, height * 0.18, 8, 0.15);
}

// Sculptural massing with distinct draped torso, arms and head.
export function figure(g, m, x, y, z, h, pose = 0) {
  const s = h / 2;
  g.ball(m, x, y + 0.89 * h, z, 0.22 * s, 0.11 * h, 0.20 * s);
  g.cylinder(m, x, y + 0.19 * h, z - 0.03 * s, 0.43 * s, 0.58 * h, 8, 0.67);
  for (const side of [-1, 1]) {
    g.beam(m, [x + side * 0.19 * s, y + 0.26 * h, z], [x + side * 0.18 * s, y + 0.025 * h, z + 0.12 * s], 0.18 * s, 0.17 * s);
    g.beam(m, [x + side * 0.3 * s, y + 0.69 * h, z],
      [x + side * 0.40 * s, y + (side === pose ? 0.76 : 0.42) * h, z + (side === pose ? 0.25 : 0.12) * s],
      0.13 * s, 0.15 * s, true);
  }
  g.ball(m, x, y + h * 0.72, z, s * 0.38, h * 0.12, s * 0.19);
}
