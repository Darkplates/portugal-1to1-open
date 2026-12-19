import { sampleTerrain } from '../../engine/collision.js';
import { clipPavingSurface, setPavingGeometry } from '../paving-surface.js';
import { emit } from './mesh.js';

const EMBED = 0.20;
const TERRACE_LIFT = 0.015;

/** Mount the foundation and terrace against the L0 terrain in landmark coordinates. */
export function seatArieiro(root, tile, terrain, offset = root.position, yaw = root.rotation.y) {
  const { position, index } = terrain;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const toTile = (x, z) => [offset.x + c * x + s * z, offset.z - s * x + c * z];
  const toLocal = (x, h, z) => {
    x -= offset.x;
    z -= offset.z;
    return [c * x - s * z, h - offset.y, s * x + c * z];
  };
  const ground = (x, z) => {
    const [e, south] = toTile(x, z);
    return sampleTerrain(tile.terrain, tile.size, e, -south) - offset.y;
  };
  root.userData.seatArieiro(ground, rings => {
    const plan = rings.flat().map(([x, z]) => toTile(x, z));
    const e = plan.map(([e]) => e), south = plan.map(([, z]) => z);
    return clipPavingSurface(rings, [{
      positions: position, indices: index, local: toLocal,
      sourceBounds: [Math.min(...e), Math.min(...south), Math.max(...e), Math.max(...south)],
    }], TERRACE_LIFT);
  });
}

/** Close the space between a level slab or wall and the rock under its perimeter. */
export function arieiroFooting(g, name, ring, height) {
  const positions = [], uvs = [], baseVertices = [], segments = [];
  let distance = 0;
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.ceil(length / 0.75);
    for (let j = 0; j < count; j++) {
      const t = j / count;
      segments.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, distance + length * t]);
    }
    distance += length;
  }
  for (const [i, a] of segments.entries()) {
    const b = segments[i + 1] ?? [...segments[0].slice(0, 2), distance];
    // Outward winding for the clockwise footprint in the Three.js X/Z plane.
    for (const [[x, z, u], base] of [[a, true], [b, true], [a, false], [b, true], [b, false], [a, false]]) {
      if (base) baseVertices.push(positions.length + 1);
      const y = base ? height - EMBED : height;
      positions.push(x, y, z);
      uvs.push(u / 4, y / 4);
    }
  }
  const mesh = emit(g, 'basalt', positions, uvs);
  mesh.name = name;
  return (top, ground) => {
    const geometry = mesh.geometry;
    const { position, uv } = geometry.attributes;
    const points = position.array;
    for (let i = 1; i < points.length; i += 3) points[i] = top;
    for (const i of baseVertices) {
      points[i] = Math.min(top - 0.02, ground(points[i - 1], points[i + 1]) - EMBED);
    }
    for (let i = 0; i < position.count; i++) uv.array[2 * i + 1] = points[3 * i + 1] / 4;
    position.needsUpdate = uv.needsUpdate = true;
    geometry.computeBoundingBox?.();
    geometry.computeBoundingSphere?.();
  };
}

export function fitArieiroTerrace(THREE, mesh, positions) {
  if (!positions.length) return;
  setPavingGeometry(THREE, mesh.geometry, positions, (x, z) => [x / 4, z / 4]);
  mesh.castShadow = false;
}
