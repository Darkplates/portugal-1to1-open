import { TILE_SIZE } from '../../shared/enums.js';
import { containsPoint, triangulatePolygon } from '../buildings/polygon.js';
import { PAVING_LIGHTS_CHANGED } from '../render/night-lighting.js';

const LIFT = 0.015;
const EPS = 1e-8;

const cross = (a, b, x, z) => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
const bounds = points => {
  const x = points.map(p => p[0]), z = points.map(p => p[1]);
  return [Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z)];
};
const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

// Large terrain-backed plazas can keep every interior facet intact. Mark
// cells touched by a boundary, and only clip source triangles in those cells.
function classifyCells(rings, box) {
  const step = 8;
  const x = Math.floor(box[0] / step), z = Math.floor(box[1] / step);
  const width = Math.floor(box[2] / step) - x + 1, depth = Math.floor(box[3] / step) - z + 1;
  const cells = new Uint8Array(width * depth);
  const visit = ([x0, z0, x1, z1], fn) => {
    for (let j = Math.max(0, Math.floor(z0 / step) - z); j <= Math.min(depth - 1, Math.floor(z1 / step) - z); j++) {
      for (let i = Math.max(0, Math.floor(x0 / step) - x); i <= Math.min(width - 1, Math.floor(x1 / step) - x); i++) {
        fn(j * width + i);
      }
    }
  };
  for (const ring of rings) for (const [i, a] of ring.entries()) {
    visit(bounds([a, ring[(i + 1) % ring.length]]), k => { cells[k] = 3; });
  }
  for (let k = 0; k < cells.length; k++) {
    if (cells[k]) continue;
    const px = (x + k % width + .5) * step, pz = (z + Math.floor(k / width) + .5) * step;
    cells[k] = containsPoint(rings[0], px, pz) && !rings.slice(1).some(ring => containsPoint(ring, px, pz)) ? 1 : 2;
  }
  return faceBox => {
    let mask = faceBox[0] < x * step || faceBox[1] < z * step ||
      faceBox[2] >= (x + width) * step || faceBox[3] >= (z + depth) * step ? 2 : 0;
    visit(faceBox, k => { mask |= cells[k]; });
    return mask;
  };
}

function clipFace(face, a, b) {
  const clipped = [];
  let prev = face.at(-1), d0 = cross(a, b, prev[0], prev[2]);
  for (const point of face) {
    const d1 = cross(a, b, point[0], point[2]);
    if ((d0 < 0) !== (d1 < 0)) {
      const t = d0 / (d0 - d1);
      clipped.push(prev.map((value, i) => value + t * (point[i] - value)));
    }
    if (d1 >= 0) clipped.push(point);
    prev = point;
    d0 = d1;
  }
  return clipped;
}

/** Clip on the source face planes, keeping the height function affine over each fragment. */
export function clipPavingSurface(rings, surfaces, lift = LIFT, poolWeights, preserveInterior = false) {
  const result = [];
  const split = triangulatePolygon(rings[0], rings.slice(1));
  if (!split) return result;
  const mask = bounds(split.points);
  const classify = preserveInterior ? classifyCells(rings, mask) : undefined;
  const clips = [];
  for (let i = 0; i < split.indices.length; i += 3) {
    const ring = Array.from(split.indices.slice(i, i + 3), index => split.points[index]);
    if (cross(ring[0], ring[1], ...ring[2]) < 0) ring.reverse();
    clips.push({ ring, box: bounds(ring) });
  }
  for (const { positions, indices, edges, local, sourceBounds, pavingPool } of surfaces) {
    for (let i = 0; i < (indices?.length ?? positions.length / 3); i += 3) {
      const a = indices?.[i] ?? i, b = indices?.[i + 1] ?? i + 1, c = indices?.[i + 2] ?? i + 2;
      if (sourceBounds) {
        const [left, near, right, far] = sourceBounds;
        const ax = positions[3 * a], bx = positions[3 * b], cx = positions[3 * c];
        const az = positions[3 * a + 2], bz = positions[3 * b + 2], cz = positions[3 * c + 2];
        if (Math.max(ax, bx, cx) < left || Math.min(ax, bx, cx) > right ||
            Math.max(az, bz, cz) < near || Math.min(az, bz, cz) > far) continue;
      }
      // The streamed material batch can contain both an area and footway ribbons.
      if (edges && [a, b, c].some(j => edges[2 * j] || edges[2 * j + 1])) continue;
      const triangle = [a, b, c].map(j => {
        const point = local(positions[3 * j], positions[3 * j + 1] + lift, positions[3 * j + 2]);
        if (poolWeights) point.push(pavingPool?.getX(j) ?? 0);
        return point;
      });
      const planar = triangle.map(([x, , z]) => [x, z]);
      if (cross(planar[0], planar[1], ...planar[2]) >= -EPS) continue;
      const box = bounds(planar);
      if (!overlaps(box, mask)) continue;
      const state = classify?.(box);
      if (state === 2) continue;
      if (state === 1) {
        for (const [x, y, z, pool] of triangle) {
          result.push(x, y, z);
          poolWeights?.push(pool);
        }
        continue;
      }
      for (const { ring, box: clipBox } of clips) {
        if (!overlaps(box, clipBox)) continue;
        let face = triangle;
        for (let edge = 0; edge < 3 && face.length >= 3; edge++) {
          face = clipFace(face, ring[edge], ring[(edge + 1) % 3]);
        }
        for (let j = 1; j + 1 < face.length; j++) {
          const [p, q, r] = [face[0], face[j], face[j + 1]];
          if (cross([p[0], p[2]], [q[0], q[2]], r[0], r[2]) < -EPS) {
            result.push(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]);
            poolWeights?.push(p[3], q[3], r[3]);
          }
        }
      }
    }
  }
  return result;
}

/** Replace the preview's survey surface with fragments of the mounted L0 surface. */
export function bindLandmarkPaving(THREE, root, mesh, rings, mapUV, meshKey = 'gnd.calcada') {
  const size = TILE_SIZE[0];
  root.addEventListener?.('added', () => {
    const anchor = root.parent, key = anchor?.userData.tileKey;
    if (anchor?.userData.tileLevel !== 0 || !key) return;
    const [zone, level, ax, ay] = key.split('/').map(Number);
    const offset = root.position;
    const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y);
    const [minX, minY, maxX, maxY] = bounds(rings[0].map(([x, z]) =>
      [offset.x + x * c + z * s, -offset.z + x * s - z * c]));
    const neighbours = new Map();
    for (let y = Math.floor(minY / size); y <= Math.floor(maxY / size); y++) {
      for (let x = Math.floor(minX / size); x <= Math.floor(maxX / size); x++) {
        neighbours.set(`${zone}/${level}/${ax + x}/${ay + y}`, [x * size, -y * size]);
      }
    }
    let scene, hadNeighbours = false;
    const terrainFragments = meshKey === 'gnd.terrain' ? new Map() : undefined;
    const rebuild = () => {
      const sources = [];
      for (const node of [anchor, ...(scene?.children ?? []).filter(node => node.userData.tileKey !== key)]) {
        const nodeKey = node.userData.tileKey;
        const delta = neighbours.get(nodeKey);
        if (!delta) continue;
        for (const child of node.children) {
          if (child.userData.meshKey !== meshKey) continue;
          const { attributes, index } = child.geometry;
          const [dx, dz] = delta;
          sources.push({
            key: nodeKey,
            neighbour: node !== anchor,
            positions: attributes.position.array, indices: index?.array, edges: attributes.aPavingEdges?.array,
            pavingPool: attributes.aPavingPool,
            sourceBounds: [minX - dx, -maxY - dz, maxX - dx, -minY - dz],
            local(px, py, pz) {
              const x = px + dx - offset.x, z = pz + dz - offset.z;
              return [x * c - z * s, py - offset.y, x * s + z * c];
            },
          });
        }
      }
      hadNeighbours = sources.some(source => source.neighbour);
      if (terrainFragments) {
        const present = new Set(sources.map(source => source.key));
        for (const key of terrainFragments.keys()) if (!present.has(key)) terrainFragments.delete(key);
        const positions = [];
        for (const source of sources) {
          if (!terrainFragments.has(source.key)) {
            terrainFragments.set(source.key, clipPavingSurface(rings, [source], LIFT, undefined, true));
          }
          for (const coordinate of terrainFragments.get(source.key)) positions.push(coordinate);
        }
        setPavingGeometry(THREE, mesh.geometry, positions, mapUV);
        return;
      }
      const poolWeights = [];
      const positions = clipPavingSurface(rings, sources, LIFT, poolWeights);
      setPavingGeometry(THREE, mesh.geometry, positions, mapUV, poolWeights);
    };
    const neighbourChanged = ({ child }) => {
      if (child !== anchor && neighbours.has(child.userData.tileKey)) rebuild();
    };
    const lightingChanged = ({ child }) => {
      if (neighbours.has(child.userData.tileKey)) rebuild();
    };
    const show = () => {
      scene = anchor.parent;
      scene.addEventListener('childadded', neighbourChanged);
      scene.addEventListener('childremoved', neighbourChanged);
      if (meshKey === 'gnd.calcada') scene.addEventListener(PAVING_LIGHTS_CHANGED, lightingChanged);
      if (hadNeighbours || scene.children.some(node => node !== anchor && neighbours.has(node.userData.tileKey))) rebuild();
    };
    const hide = () => {
      scene?.removeEventListener('childadded', neighbourChanged);
      scene?.removeEventListener('childremoved', neighbourChanged);
      scene?.removeEventListener(PAVING_LIGHTS_CHANGED, lightingChanged);
      terrainFragments?.clear();
      scene = undefined;
    };
    const unbind = () => {
      anchor.removeEventListener('added', show);
      anchor.removeEventListener('removed', hide);
      root.removeEventListener('removed', unbind);
      hide();
    };
    anchor.addEventListener('added', show);
    anchor.addEventListener('removed', hide);
    root.addEventListener('removed', unbind);
    mesh.castShadow = false;
    rebuild();
    if (anchor.parent) show();
  });
}

export function setPavingGeometry(THREE, geometry, positions, mapUV, poolWeights = new Float32Array(positions.length / 3)) {
  const uv = [];
  for (let i = 0; i < positions.length; i += 3) uv.push(...mapUV(positions[i], positions[i + 2]));
  if (geometry.attributes.position) geometry.dispose();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aPavingPool', new THREE.Float32BufferAttribute(poolWeights, 1));
  // Three reuses an existing normal attribute without resizing it. The preview,
  // first tile, and a rebuild across the seam can all have different vertex counts.
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox?.();
  geometry.computeBoundingSphere?.();
}
