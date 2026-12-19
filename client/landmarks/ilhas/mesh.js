import { triangulatePolygon } from '../../buildings/polygon.js';

export function rectangle(part) {
  const [left, near, right, far] = part.box;
  return { left, near, right, far, w: right - left, d: far - near,
    midX: (left + right) / 2, midZ: (near + far) / 2 };
}

export function emit(g, material, positions, uvs) {
  if (!positions.length) return;
  const { THREE } = g;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return g.mesh(material, geometry);
}

function triangle(positions, uvs, a, b, c, tex) {
  for (const point of [a, b, c]) {
    positions.push(...point);
    uvs.push(...tex(point));
  }
}

const topUV = ([x, , z]) => [x / 4, z / 4];

function areaOf(ring) {
  return ring.reduce((sum, [x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    return sum + x * v - z * u;
  }, 0);
}

function* shells(rings) {
  let shell;
  for (const ring of rings) {
    // OSM-to-Three conversion flips the sign of the projected area.
    if (areaOf(ring) < 0 || !shell) {
      if (shell) yield shell;
      shell = [ring];
    } else {
      shell.push(ring);
    }
  }
  if (shell) yield shell;
}

function splitAtRidge(a, b, ridge, axis) {
  const t = (ridge - a[axis]) / (b[axis] - a[axis]);
  return t > 0 && t < 1 ? [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] : null;
}

function clipAtRidge(points, ridge, axis, sign) {
  const clipped = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (sign * (a[axis] - ridge) >= 0) clipped.push(a);
    const mid = splitAtRidge(a, b, ridge, axis);
    if (mid) clipped.push(mid);
  }
  return clipped;
}

/** Draw the real outline and its courts. Gables are clipped to the footprint. */
export function footprint(g, part, wall, roof, y, eave, rise = 0, roofAxis = 0, batch, footing) {
  const wallPositions = [], wallUVs = [], roofPositions = [], roofUVs = [];
  const limit = rectangle(part);
  const ridge = roofAxis === 0 ? limit.midX + part.x : limit.midZ + part.z;
  const span = (roofAxis === 0 ? limit.w : limit.d) / 2;
  const top = p => [p[0], eave + rise * Math.max(0, 1 - Math.abs(p[roofAxis] - ridge) / span), p[1]];


  for (const rings of shells(part.rings)) {
    if (wall && eave > y) {
      for (const ring of rings) {
        let advance = 0;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          const edge=ring===part.rings[0] ? footing?.[i] : undefined;
          const base=([x,z])=>{
            if(!edge) return [x,y,z];
            const t=Math.hypot(x-a[0],z-a[1])/Math.hypot(b[0]-a[0],b[1]-a[1]);
            return [x,Math.min(eave-.08,edge[0]+(edge[1]-edge[0])*t),z];
          };
          const mid = rise ? splitAtRidge(a, b, ridge, roofAxis) : null;
          const segments = mid ? [[a, mid], [mid, b]] : [[a, b]];
          for (const [p, q] of segments) {
            const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
            if (length < 0.001) continue;
            const uv = ([x, h, z]) => [(advance + Math.hypot(x - p[0], z - p[1])) / 4, (h - y) / 4];
            triangle(wallPositions, wallUVs, base(p), base(q), top(p), uv);
            triangle(wallPositions, wallUVs, base(q), top(q), top(p), uv);
            advance += length;
          }
        }
      }
    }
    if (roof) {
      const [outer, ...holes] = rings;
      const polygon = triangulatePolygon(outer.flat(), holes.map(hole => hole.flat()));
      if (!polygon) throw new Error('Untriangulable landmark footprint: ' + g.group.name + ' (' + part.role + ')');
      const { points, indices } = polygon;
      for (let i = 0; i < indices.length; i += 3) {
        const face = [points[indices[i + 2]], points[indices[i + 1]], points[indices[i]]];
        const panels = rise ? [clipAtRidge(face, ridge, roofAxis, 1), clipAtRidge(face, ridge, roofAxis, -1)] : [face];
        for (const panel of panels) {
          for (let j = 1; j + 1 < panel.length; j++) {
            const a = panel[0], b = panel[j], c = panel[j + 1];
            if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) > 1e-8) {
              triangle(roofPositions, roofUVs, top(a), top(b), top(c), topUV);
            }
          }
        }
      }
    }
  }
  for (const [material, positions, uvs] of [[wall, wallPositions, wallUVs], [roof, roofPositions, roofUVs]]) {
    if (!positions.length) continue;
    if (!batch) {
      emit(g, material, positions, uvs);
      continue;
    }
    if (!batch.has(material)) batch.set(material, { positions: [], uvs: [] });
    const target = batch.get(material);
    for (const value of positions) target.positions.push(value);
    for (const value of uvs) target.uvs.push(value);
  }
}

export function edgePath(g, material, rings, y, width, depth = width) {
  for (const ring of rings) {
    const line = ring.map(([x, z]) => [x, y, z]);
    g.chain(material, [...line, line[0]], width, depth);
  }
}

export function pathSegments(path, step, visit) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.001) continue;
    const segments = Math.ceil(length / step);
    const sample = t => a.map((v, axis) => v + t * (b[axis] - v));
    for (let segment = 0; segment < segments; segment++) {
      visit(sample(segment / segments), sample((segment + 1) / segments), length / segments);
    }
  }
}

export function insideRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}
