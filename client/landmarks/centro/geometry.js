import { ModelBuilder, archCurve } from '../geometry.js';
import { cleanRing, signedArea, triangulateRings } from '../../buildings/polygon.js';

const DEG = Math.PI / 180;
const mix = (a, b, t) => a + (b - a) * t;

export class CentroBuilder extends ModelBuilder {
  constructor(THREE, materials, name, quality) {
    super(THREE, materials, name);
    this.quality = quality;
    this.surfaces = new Map();
  }

  triangle(material, a, b, c, uv = [a, b, c].map(p => [p[0] / 3, p[2] / 3]), color) {
    if (!this.surfaces.has(material)) this.surfaces.set(material, { positions: [], uvs: [], colors: [] });
    const surface = this.surfaces.get(material);
    surface.positions.push(...a, ...b, ...c);
    surface.uvs.push(...uv.flat());
    if (color) surface.colors.push(...color, ...color, ...color);
  }

  quad(material, a, b, c, d, uv = [a, b, c, d].map(p => [p[0] / 3, p[2] / 3]), color) {
    this.triangle(material, a, b, c, uv.slice(0, 3), color);
    this.triangle(material, a, c, d, [uv[0], uv[2], uv[3]], color);
  }

  facets(points, faces) {
    const center = [0, 1, 2].map(axis => points.reduce((sum, p) => sum + p[axis], 0) / points.length);
    for (const [material, ...indices] of faces) {
      const corners = indices.map(i => points[i]);
      const [a, b, c] = corners.map(p => new this.THREE.Vector3(...p));
      const inward = new this.THREE.Vector3(...center).sub(a);
      if (b.sub(a).cross(c.sub(a)).dot(inward) > 0) corners.reverse();
      for (let i = 1; i < corners.length - 1; i++) {
        this.triangle(material, corners[0], corners[i], corners[i + 1]);
      }
    }
  }

  finish() {
    for (const [material, { positions, uvs, colors }] of this.surfaces) {
      const { BufferGeometry, Float32BufferAttribute } = this.THREE;
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
      if (colors.length) geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      this.mesh(material, geometry);
    }
    return super.finish();
  }
}

// Scope W10 primitives to a surveyed component while retaining shared instance batches.
export function at(g, p) {
  const yaw = -p.yaw * DEG, c = Math.cos(yaw), s = Math.sin(yaw);
  const pos = ([x, y, z]) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  const scoped = {
    pos,
    box(m, x, y, z, w, h, d, angle = 0) { g.box(m, ...pos([x, y, z]), w, h, d, yaw + angle); },
    cylinder(m, x, y, z, r, h, sides, taper, angle = 0) {
      g.cylinder(m, ...pos([x, y, z]), r, h, sides, taper, yaw + angle);
    },
    ball(m, x, y, z, rx, ry = rx, rz = rx) {
      g.instance(m, 'ball', pos([x, y, z]), [rx, ry, rz], yaw);
    },
    beam(m, a, b, w, d, round) { g.beam(m, pos(a), pos(b), w, d, round); },
    chain(m, points, w, d, round) { g.chain(m, points.map(pos), w, d, round); },
    facets(points, faces) { g.facets(points.map(pos), faces); },
    profile(m, points, z, depth, angle = 0, x = 0) {
      const ring = cleanRing(points);
      if (!ring) return;
      const transform = ([u, v], n) => pos([x + u * Math.cos(angle) + n * Math.sin(angle), v,
        z - u * Math.sin(angle) + n * Math.cos(angle)]);
      const depthHalf = depth / 2;
      const near = ring.map(point => transform(point, depthHalf));
      const far = ring.map(point => transform(point, -depthHalf));
      const cap = triangulateRings(ring);
      const uv = ring.map(([u, v]) => [u / 3, v / 3]);
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        const scale = Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]) / 3;
        g.quad(m, far[i], far[j], near[j], near[i], [[0, 0], [scale, 0], [scale, depth / 3], [0, depth / 3]]);
      }
      if (cap) for (let i = 0; i < cap.indices.length; i += 3) {
        const [a, b, c] = cap.indices.slice(i, i + 3);
        g.triangle(m, near[a], near[b], near[c], [uv[a], uv[b], uv[c]]);
        g.triangle(m, far[c], far[b], far[a], [uv[c], uv[b], uv[a]]);
      }
    },
    aperture(m, outline, x, y, z, dimensions) {
      const depth = 0.07;
      const key = 'aperture:' + dimensions.join(':');
      if (!g.primitives.has(key)) g.primitives.set(key, g.extrude(outline, depth));
      g.instance(m, key, pos([x, y, z - depth / 2]), [1, 1, 1], yaw);
    },
    lathe(m, x, y, z, outline, segments) { g.lathe(m, ...pos([x, y, z]), outline, segments); },
  };
  return scoped;
}

export function footprint(g, p, wall, h, roof = wall) {
  const shells = [];
  for (const ring of p.rings ?? []) {
    const hole = signedArea(ring) > 0; // PT-TM06 north becomes three.js negative Z.
    const clean = cleanRing(ring, hole);
    if (!clean) continue;
    if (!hole || !shells.length) shells.push([clean]);
    else shells.at(-1).push(clean);
  }
  for (const [outer, ...holes] of shells) {
    for (const ring of [outer, ...holes]) {
      for (let i = 0; i < ring.length; i++) {
        const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
        if (p.footing) {
          const ground=p.footing(ring[i],ring[(i+1)%ring.length]), top=p.y+h;
          for (let j=1;j<ground.length;j++) {
            const [a,y,b]=ground[j-1], [c,k,d]=ground[j], span=Math.hypot(c-a,d-b)/3;
            const foot=Math.min(y-.28,top-.10), next=Math.min(k-.28,top-.10);
            g.quad(wall,[a,foot,b],[a,top,b],[c,top,d],[c,next,d],
              [[0,0],[0,(top-foot)/3],[span,(top-foot)/3],[span,(next-foot)/3]]);
          }
          continue;
        }
        const u = Math.hypot(x1 - x0, z1 - z0) / 3;
        g.quad(wall, [x0, p.y, z0], [x0, p.y + h, z0], [x1, p.y + h, z1], [x1, p.y, z1],
          [[0, 0], [0, h / 3], [u, h / 3], [u, 0]]);
      }
    }
    const cap = triangulateRings(outer, holes);
    if (!cap) continue;
    for (let i = 0; i < cap.indices.length; i += 3) {
      const [a, c, b] = cap.indices.slice(i, i + 3).map(index => {
        const [x, z] = cap.points[index];
        return [x, p.y + h, z];
      });
      g.triangle(roof, a, b, c);
    }
  }
}

export function gable(g, material, x, y, z, w, d, h, ridgeAlongZ = true) {
  const roof = [[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, 0, d / 2], [-w / 2, 0, d / 2]];
  if (ridgeAlongZ) roof.push([0, h, -d / 2], [0, h, d / 2]);
  else roof.push([-w / 2, h, 0], [w / 2, h, 0]);
  g.facets(roof.map(([dx, dy, dz]) => [x + dx, y + dy, z + dz]), ridgeAlongZ
    ? [[material, 0, 1, 4], [material, 1, 2, 5, 4], [material, 2, 3, 5], [material, 3, 0, 4, 5]]
    : [[material, 0, 1, 5, 4], [material, 1, 2, 5], [material, 2, 3, 4, 5], [material, 3, 0, 4]]);
}

export function rows(g, width, z, { lower = 2, floors = 2, spacing = 3.2, bay = 3.4, trim = true } = {}) {
  const count = Math.max(1, Math.round(width / bay));
  const step = width / count;
  for (let floor = 0; floor < floors; floor++) {
    for (let i = 0; i < count; i++) {
      const x = step * (i + 0.5) - width / 2, y = lower + floor * spacing;
      const w = Math.min(1.05, step * 0.4), h = Math.min(1.65, spacing * 0.6);
      if (trim) {
        g.box('trim', x, y - 0.14, z, w + 0.36, h + 0.28, 0.18);
        g.box('trim', x, y - 0.20, z + 0.13, w + 0.52, 0.12, 0.28);
      }
      g.box('detail', x, y, z + 0.11, w, h, 0.10);
    }
  }
}

export function patternedFacade(g, p, h, floors, spacing = 3.15) {
  for (const ring of p.rings ?? []) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const w = Math.hypot(bx - ax, bz - az);
      if (w < 3.4) continue;
      const yaw = Math.atan2(bz - az, bx - ax) / DEG;
      const view = at(g, { x: (ax + bx) / 2, z: (az + bz) / 2, y: p.y, yaw });
      view.box('trim', 0, h - 0.35, 0, w, 0.4, 0.38);
      rows(view, w - 0.8, 0, { floors, spacing, trim: g.quality >= 1 });
    }
  }
}

export function polylinePosition(path, station) {
  let distance = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (length < 0.001) continue;
    if (distance + length >= station || i === path.length - 1) {
      const t = Math.max(0, Math.min(1, (station - distance) / length));
      return a.map((v, axis) => mix(v, b[axis], t));
    }
    distance += length;
  }
  return path.at(-1).slice();
}

export function pathLength(path) {
  let length = 0;
  for (let i = 1; i < path.length; i++) length += Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]);
  return length;
}

export function ringPath(p, ring = p.rings[0]) {
  return [...ring, ring[0]].map(([x, z]) => [x, p.y, z]);
}

export function arcade(g, a, b, top, spring, depth, material = 'stone', pointed = false) {
  const w = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (w < 0.4 || top - spring < 0.15) return;
  const scoped = at(g, { x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, y: 0,
    yaw: Math.atan2(b[2] - a[2], b[0] - a[0]) / DEG });
  const open = w * 0.79;
  const rise = Math.min(top - spring - 0.1, open * (pointed ? 0.72 : 0.46));
  if (rise <= 0) return;
  const curve = archCurve(open, rise, pointed, [7, 9, 12, 16][g.quality])
    .map(([x, y]) => [x, spring + y]);
  scoped.profile(material, [[-w / 2, spring], ...curve, [w / 2, spring], [w / 2, top], [-w / 2, top]], 0, depth);
  if (g.quality > 0) {
    for (const side of [-1, 1]) {
      scoped.chain('trim', curve.map(([x, y]) => [x, y, side * depth / 2]), 0.18);
    }
  }
}
