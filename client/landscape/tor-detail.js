import { triangleNormal } from './rock-geometry.js';

// The planner holds the detailed mesh until even a full scatter-anchor step
// would leave it outside the morph. Distances are to the block's centre.
export const TOR_LOD = Object.freeze({ full: 46, fadeEnd: 66, anchorStep: 16 });
export const BOULDER_LOD = Object.freeze({ full: 18, fadeEnd: 31, anchorStep: TOR_LOD.anchorStep });
export const UPLAND_FORM = Object.freeze({ STACK: 0, TALL: 1, LEDGE: 2, WHALEBACK: 3 });

const mix = (a, b, weight) => a.map((v, i) => v + (b[i] - v) * weight);
const mean = points => [0, 1, 2].map(axis =>
  points.reduce((sum, p) => sum + p[axis], 0) / points.length);

// Make the joint planes dominate the bevels without splitting shared normals.
export function jointWeight(x, y, z) {
  return Number(x === 0) + Number(y === 0) + Number(z === 0) === 2 ? 5 : 1;
}

/** Split each far triangle into four. Preserve its exact surface at morph zero. */
export function detailTor(far, rounding = 1, jointed = false) {
  const welded = new Map(), points = [], faces = [], edges = new Map();
  for (let i = 0; i < far.positions.length; i += 9) {
    const face = [];
    for (let p = i; p < i + 9; p += 3) {
      const position = Array.from(far.positions.subarray(p, p + 3));
      const key = position.join(',');
      let id = welded.get(key);
      if (id === undefined) {
        id = points.length;
        welded.set(key, id);
        points.push({ position, neighbours: new Set(), normal: [0, 0, 0],
          coarseNormal: Array.from(far.normals.subarray(p, p + 3)) });
      }
      face.push(id);
    }
    faces.push(face);
  }
  const edgeKey = (a, b) => a < b ? `${a}/${b}` : `${b}/${a}`;
  for (const [a, b, c] of faces) for (const [u, v, opposite] of [[a, b, c], [b, c, a], [c, a, b]]) {
    points[u].neighbours.add(v);
    points[v].neighbours.add(u);
    const key = edgeKey(u, v);
    const edge = edges.get(key) ?? { ends: [u, v], opposite: [], normal: [0, 0, 0] };
    edge.opposite.push(opposite);
    edges.set(key, edge);
  }
  for (const point of points) {
    point.rounded = mix(point.position, mean([...point.neighbours].map(i => points[i].position)), 0.23 * rounding);
    if (point.position[1] === 0) point.rounded[1] = 0;
  }
  for (const edge of edges.values()) {
    edge.position = mean(edge.ends.map(i => points[i].position));
    edge.rounded = mix(edge.position, mean(edge.opposite.map(i => points[i].position)), 0.20 * rounding);
    if (edge.position[1] === 0) edge.rounded[1] = 0;
    edge.coarseNormal = mean(edge.ends.map(i => points[i].coarseNormal));
  }
  // Constrain the subdivision to axial fracture planes. Adjacent bevels
  // share these vertices, so the morph never opens a crack.
  if (jointed) for (const face of faces) {
    const [a, b, c] = face.map(i => points[i].position);
    const normal = triangleNormal(a, 0, b, 0, c, 0);
    for (let axis = 0; axis < 3; axis++) {
      if (!normal[axis] || a[axis] !== b[axis] || b[axis] !== c[axis]) continue;
      for (let k = 0; k < 3; k++) {
        const i = face[k], edge = edges.get(edgeKey(i, face[(k + 1) % 3]));
        points[i].rounded[axis] = edge.rounded[axis] = a[axis];
      }
    }
  }
  const refined = faces.map(([a, b, c]) => {
    const ab = edges.get(edgeKey(a, b)), bc = edges.get(edgeKey(b, c)), ca = edges.get(edgeKey(c, a));
    if ([a, b, c].every(i => points[i].position[1] === 0)) {
      // The underside is a fan from a. Split only the perimeter edge, so it
      // stays sealed against the rounded side without extra interior faces.
      return [[points[a], points[b], bc], [points[a], bc, points[c]]];
    }
    return [[points[a], ab, ca], [ab, points[b], bc], [ca, bc, points[c]], [ab, bc, ca]];
  });
  for (const children of refined) for (const face of children) {
    const [a, b, c] = face.map(point => point.rounded);
    const cross = triangleNormal(a, 0, b, 0, c, 0);
    const weight = jointed ? jointWeight(...cross) : 1;
    for (const point of face) for (let i = 0; i < 3; i++) point.normal[i] += weight * cross[i];
  }
  const tris = refined.reduce((count, face) => count + face.length, 0);
  const geometry = {
    tris, positions: new Float32Array(tris * 9), colors: new Float32Array(tris * 9),
    parts: new Float32Array(tris * 3), normals: new Float32Array(tris * 9),
    torBase: new Float32Array(tris * 9), torNormals: new Float32Array(tris * 9),
  };
  let at = 0;
  for (let i = 0; i < refined.length; i++) {
    const color = far.colors.subarray(i * 9, i * 9 + 3);
    for (const face of refined[i]) for (const point of face) {
      const length = Math.hypot(...point.normal);
      geometry.torBase.set(point.position, at);
      geometry.torNormals.set(point.coarseNormal, at);
      geometry.positions.set(point.rounded, at);
      geometry.normals.set(point.normal.map(v => v / length), at);
      geometry.colors.set(color, at);
      geometry.parts[at / 3] = far.parts[i * 3];
      at += 3;
    }
  }
  return geometry;
}
