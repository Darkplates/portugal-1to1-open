import { linearRGB } from './catalog.js';

const TAU = 2 * Math.PI;
const colorCache = new Map();

function rgb(hex) {
  if (!colorCache.has(hex)) colorCache.set(hex, linearRGB(hex));
  return colorCache.get(hex);
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit(v) {
  const size = Math.hypot(...v);
  return size > 1e-10 ? v.map(value => value / size) : null;
}

function fromTo(a, b) {
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
}

export class Mesh {
  positions = [];
  normals = [];
  colors = [];
  paint = [];
  treeSurfaces = [];
  seasonParts = [];
  winterParts = [];
  indexSmoothVertices = false;
  smoothVertices = [];
  crownPositionDeltas = [];
  crownNormalDeltas = [];
  crownBaseBounds;

  markSeason(start, anchor) {
    for (let i = start; i < this.paint.length; i++) this.seasonParts[i] = anchor;
  }

  embedWinterBranches(start, branches, barkType) {
    for (let i = 0; i < branches.positions.length; i += 3) {
      this.winterParts[start + i / 3] = [...branches.positions.slice(i, i + 3), barkType];
    }
  }

  // Both shapes use the same corner order. A lobe or branch absent from the
  // previous shape collapses to its centre or fork at the end of the fade.
  setCrownBase(start, base, collapse, baseStart = 0) {
    const bounds = this.crownBaseBounds ??= [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = start; i < this.paint.length; i++) {
      const j = baseStart + i - start;
      const shared = base && j < base.paint.length;
      const position = shared ? base.positions.slice(j * 3, j * 3 + 3) : collapse;
      for (let axis = 0; axis < 3; axis++) {
        bounds[0][axis] = Math.min(bounds[0][axis], position[axis]);
        bounds[1][axis] = Math.max(bounds[1][axis], position[axis]);
      }
      this.crownPositionDeltas[i] = [...fromTo(this.positions.slice(i * 3, i * 3 + 3), position),
        shared ? base.paint[j] - this.paint[i] : 0];
      if (shared) {
        this.crownNormalDeltas[i] = [...fromTo(this.normals.slice(i * 3, i * 3 + 3), base.normals.slice(j * 3, j * 3 + 3)),
          (base.treeSurfaces[j] ?? 0) - (this.treeSurfaces[i] ?? 0)];
      }
    }
  }

  tri(a, b, c, color, paint = 0) {
    const normal = unit(cross(fromTo(a, b), fromTo(a, c)));
    if (!normal) return;
    this.positions.push(...a, ...b, ...c);
    this.normals.push(...normal, ...normal, ...normal);
    const channels = rgb(color);
    this.colors.push(...channels, ...channels, ...channels);
    this.paint.push(paint, paint, paint);
  }

  quad(a, b, c, d, color, paint = 0) {
    this.tri(a, b, c, color, paint);
    this.tri(a, c, d, color, paint);
  }

  box(x, y, z, w, h, d, color, paint = 0) {
    const a = [x - w / 2, y, z - d / 2];
    const b = [x + w / 2, y, z - d / 2];
    const c = [b[0], y + h, b[2]];
    const e = [a[0], y + h, a[2]];
    const f = [a[0], y, z + d / 2];
    const g = [b[0], y, f[2]];
    const j = [b[0], y + h, f[2]];
    const k = [a[0], y + h, f[2]];
    this.quad(a, e, c, b, color, paint);
    this.quad(f, g, j, k, color, paint);
    this.quad(a, f, k, e, color, paint);
    this.quad(b, c, j, g, color, paint);
    this.quad(a, b, g, f, color, paint);
    this.quad(e, k, j, c, color, paint);
  }

  // Revolved, optionally elliptical profile. Rows are [height, xRadius, zRadius?].
  solid(x, z, profile, sides, colors, phase = 0, markedColor) {
    const rings = profile.map(([y, rx, rz = rx]) => Array.from({ length: sides }, (_, i) => {
      const t = phase + i * TAU / sides;
      return [x + rx * Math.cos(t), y, z + rz * Math.sin(t)];
    }));
    for (let j = 0; j < rings.length - 1; j++) {
      const color = colors[j % colors.length];
      for (let i = 0; i < sides; i++) {
        const next = (i + 1) % sides;
        this.quad(rings[j][i], rings[j + 1][i], rings[j + 1][next], rings[j][next], color, Number(color === markedColor));
      }
    }
  }

  cylinder(x, y, z, h, r0, r1, sides, color) {
    this.solid(x, z, [[y, 0], [y, r0], [y + h, r1], [y + h, 0]], sides, [color]);
  }

  crown(x, y, z, w, h, d, sides, colors) {
    this.solid(x, z, [[y - h * 0.53, 0], [y - h * 0.25, w * 0.84, d * 0.84],
      [y + h * 0.12, w, d], [y + h * 0.37, w * 0.61, d * 0.67], [y + h * 0.52, 0]], sides, colors);
  }

  smoothTriangle(a, b, c, color, surface = 0) {
    const channels = rgb(color);
    for (const vertex of [a, b, c]) {
      const { position, normal, light = 0, shade = 0 } = vertex;
      // Foliage uses 1 plus its close-range occlusion. Bark uses negative tags.
      if (surface) this.treeSurfaces[this.paint.length] = surface + shade;
      if (this.indexSmoothVertices) this.smoothVertices[this.paint.length] = vertex;
      this.positions.push(...position);
      this.normals.push(...normal);
      this.colors.push(...channels);
      this.paint.push(light);
    }
  }

  beam(a, b, r0, r1, sides, color, caps = false, bark = 0) {
    const span = fromTo(a, b);
    const axis = unit(span);
    if (!axis) return;
    const u = unit(cross(axis, Math.abs(axis[2]) < 0.8 ? [0, 0, 1] : [1, 0, 0]));
    const v = cross(u, axis);
    const slope = (r0 - r1) / Math.hypot(...span);
    const rim = Array.from({ length: sides }, (_, i) => {
      const t = i * TAU / sides;
      return u.map((component, j) => component * Math.cos(t) + v[j] * Math.sin(t));
    });
    const ring = (p, r) => rim.map(radial => p.map((c, j) => c + r * radial[j]));
    const first = ring(a, r0);
    const last = ring(b, r1);
    const normals = bark && rim.map(radial => unit(radial.map((component, j) => component + slope * axis[j])));
    const firstSmooth = normals && first.map((position, i) => ({ position, normal: normals[i] }));
    const lastSmooth = normals && last.map((position, i) => ({ position, normal: normals[i] }));
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      if (bark) {
        this.smoothTriangle(firstSmooth[i], lastSmooth[i], lastSmooth[next], color, -bark);
        this.smoothTriangle(firstSmooth[i], lastSmooth[next], firstSmooth[next], color, -bark);
      } else {
        this.quad(first[i], last[i], last[next], first[next], color);
      }
      if (caps) {
        this.tri(a, first[i], first[next], color);
        this.tri(b, last[next], last[i], color);
      }
    }
  }

  toGeometry(THREE, maskAttribute, leafOut = 0, jacaranda = false) {
    const geometry = new THREE.BufferGeometry();
    const selected = this.indexSmoothVertices && geometry.setIndex ? [] : null;
    if (selected) {
      const unique = new Map();
      const indices = this.paint.map((_, i) => {
        // Winter branches reuse individual foliage triangle corners.
        const vertex = this.winterParts[i] ? undefined : this.smoothVertices[i];
        const existing = unique.get(vertex);
        if (existing !== undefined) return existing;
        const next = selected.length;
        selected.push(i);
        if (vertex) unique.set(vertex, next);
        return next;
      });
      geometry.setIndex(indices);
    }
    function attribute(name, values, size) {
      const compact = selected ? new Float32Array(selected.length * size) : values;
      if (selected) {
        for (const [i, source] of selected.entries()) {
          for (let k = 0; k < size; k++) compact[i * size + k] = values[source * size + k];
        }
      }
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(compact, size));
    }
    attribute('position', this.positions, 3);
    attribute('normal', this.normals, 3);
    attribute('color', this.colors, 3);
    if (maskAttribute) attribute(maskAttribute, this.paint, 1);
    if (jacaranda) attribute('aJacarandaFoliage', Float32Array.from(this.paint, light => Number(light > 0)), 1);
    if (maskAttribute === 'aCrownLight') {
      const surfaces = Float32Array.from({ length: this.paint.length }, (_, i) => this.treeSurfaces[i] ?? 0);
      attribute('aTreeSurface', surfaces, 1);
      for (const [name, deltas] of [['aCrownPositionDelta', this.crownPositionDeltas], ['aCrownNormalDelta', this.crownNormalDeltas]]) {
        const values = new Float32Array(this.paint.length * 4);
        deltas.forEach((value, i) => values.set(value, i * 4));
        attribute(name, values, 4);
      }
      if (this.crownLeafData) {
        const values = new Float32Array(this.paint.length * 4);
        this.crownLeafData.forEach((value, i) => values.set(value, i * 4));
        attribute('aCrownLeaf', values, 4);
      }
    }
    if (leafOut) {
      const parts = new Float32Array(this.paint.length * 4);
      this.seasonParts.forEach(([x, y, z], i) => parts.set([x, y, z, leafOut], i * 4));
      attribute('aTreeSeasonPart', parts, 4);
      const winter = new Float32Array(parts.length);
      this.winterParts.forEach((part, i) => winter.set(part, i * 4));
      attribute('aTreeWinterPart', winter, 4);
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    if (this.crownBaseBounds && geometry.boundingBox && geometry.boundingSphere) {
      const [min, max] = this.crownBaseBounds.map(point => new THREE.Vector3(...point));
      geometry.boundingBox.union({ min, max });
      geometry.boundingBox.getBoundingSphere(geometry.boundingSphere);
    }
    return geometry;
  }
}
