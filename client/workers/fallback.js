import { BF, LC, RF, TILE_SIZE } from '../../shared/enums.js';
import { sampleTerrain } from '../engine/collision.js';

class Mesh {
  positions = [];
  normals = [];
  colors = [];
  indices = [];

  constructor(key) { this.key = key; }

  vertex(x, h, z, nx, ny, nz, color) {
    const index = this.positions.length / 3;
    this.positions.push(x, h, z);
    this.normals.push(nx, ny, nz);
    this.colors.push(color >> 16 & 255, color >> 8 & 255, color & 255);
    return index;
  }

  quadIndices(a, b, c, d) { this.indices.push(a, b, c, a, c, d); }

  quad(a, b, c, d, normal, color) {
    const i = this.positions.length / 3;
    for (const point of [a, b, c, d]) this.vertex(...point, ...normal, color);
    this.quadIndices(i, i + 1, i + 2, i + 3);
  }

  finish() {
    return {
      key: this.key, positions: new Float32Array(this.positions), normals: new Float32Array(this.normals),
      colors: new Uint8Array(this.colors), indices: new Uint32Array(this.indices),
    };
  }
}

const LAND = {
  [LC.SEA]: 0x22647b, [LC.WATER]: 0x337380, [LC.BUILTUP]: 0xb5a991, [LC.RESIDENTIAL]: 0xb5a991,
  [LC.GRASS]: 0x82985d, [LC.FARMLAND]: 0xa2a26c, [LC.PARK]: 0x839658, [LC.SAND]: 0xcbb78c,
  [LC.ROCK]: 0x9a9280, [LC.FOREST_MIXED]: 0x62784b, [LC.FOREST_CONIFER]: 0x5b7148,
  [LC.FOREST_BROADLEAF]: 0x6a824d, [LC.PLAZA]: 0xc8beaa,
};

function landClass(tile, x, y) {
  const { n, cls } = tile.landcover;
  const i = Math.max(0, Math.min(n - 1, Math.floor(x * n / tile.size)));
  const j = Math.max(0, Math.min(n - 1, Math.floor(y * n / tile.size)));
  return cls[j * n + i];
}

export function seaMesh(level) {
  const size = TILE_SIZE[level];
  const mesh = new Mesh('fallback.sea');
  mesh.quad([0, 0, 0], [size, 0, 0], [size, 0, -size], [0, 0, -size], [0, 1, 0], LAND[LC.SEA]);
  return mesh.finish();
}

export function fallbackTerrain(tile) {
  const mesh = new Mesh('fallback.terrain');
  const n = [129, 65, 33, 17][tile.level];
  const step = tile.size / (n - 1);
  const height = (x, y) => sampleTerrain(tile.terrain, tile.size, x, y);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = i * step, y = j * step;
      const dx = (height(x - step, y) - height(x + step, y)) / (step * 2);
      const dz = (height(x, y + step) - height(x, y - step)) / (step * 2);
      const len = Math.hypot(dx, 1, dz);
      const cls = landClass(tile, x, y);
      const elevation = cls === LC.SEA ? Math.max(0, height(x, y)) : height(x, y);
      mesh.vertex(x, elevation, -y, dx / len, 1 / len, dz / len, LAND[cls] ?? 0x8e9567);
      if (i < n - 1 && j < n - 1) {
        const index = j * n + i;
        mesh.quadIndices(index + 1, index + n + 1, index + n, index);
      }
    }
  }
  const sides = [
    { start: 0, stride: 1, normal: [0, 0, 1] },
    { start: n - 1, stride: n, normal: [1, 0, 0] },
    { start: n * n - 1, stride: -1, normal: [0, 0, -1] },
    { start: n * (n - 1), stride: -n, normal: [-1, 0, 0] },
  ];
  for (const { start, stride, normal } of sides) {
    for (let i = 0; i < n - 1; i++) {
      const a = (start + i * stride) * 3, b = a + stride * 3;
      const topA = mesh.positions.slice(a, a + 3), topB = mesh.positions.slice(b, b + 3);
      const drop = [20, 45, 100, 240][tile.level];
      const bottomA = [topA[0], topA[1] - drop, topA[2]], bottomB = [topB[0], topB[1] - drop, topB[2]];
      const color = (mesh.colors[a] << 16) | (mesh.colors[a + 1] << 8) | mesh.colors[a + 2];
      mesh.quad(topA, bottomA, bottomB, topB, normal, color);
    }
  }
  return mesh.finish();
}

function box(mesh, x0, y0, x1, y1, base, top, color, roof) {
  if (![x0, y0, x1, y1, base, top].every(Number.isFinite) || x1 <= x0 || y1 <= y0 || top <= base) return;
  const coords = [[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]];
  const normals = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]];
  const lower = coords.map(([x, z]) => [x, base, z]), upper = coords.map(([x, z]) => [x, top, z]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    mesh.quad(upper[i], lower[i], lower[j], upper[j], normals[i], color);
  }
  mesh.quad(...upper, [0, 1, 0], roof);
}

export function fallbackBuildings(tile) {
  const mesh = new Mesh('fallback.buildings');
  for (const building of tile.buildings) {
    if (building.flags & (BF.UNDERGROUND | BF.OUTLINE_HAS_PARTS | BF.LANDMARK)) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < building.ring.length; i += 2) {
      minX = Math.min(minX, building.ring[i]);
      minY = Math.min(minY, building.ring[i + 1]);
      maxX = Math.max(maxX, building.ring[i]);
      maxY = Math.max(maxY, building.ring[i + 1]);
    }
    const base = building.minHeight > 0 ? building.groundZ + building.minHeight : building.baseZ - 0.5;
    box(mesh, minX, minY, maxX, maxY, base, building.groundZ + building.height,
      building.facadeColor >= 0 ? building.facadeColor : 0xd3be9c,
      building.roofColor >= 0 ? building.roofColor : 0x945442);
  }
  return mesh.indices.length ? [mesh.finish()] : [];
}

export function fallbackBlocks(tile) {
  if (!tile.blocks.length) return [];
  // Four walls and one roof with independent normals. Reserve the exact
  // capacity for valid inputs, as each block always has the same topology.
  const capacity = tile.blocks.length;
  const positions = new Float32Array(capacity * 60), normals = new Float32Array(capacity * 60);
  const colors = new Uint8Array(capacity * 60), indices = new Uint32Array(capacity * 30);
  const cornersX = new Float32Array(4), cornersZ = new Float32Array(4);
  let vertex = 0, index = 0;
  function writeVertex(corner, height, normalAxis, normalSign, color) {
    const at = vertex++ * 3;
    positions[at] = cornersX[corner];
    positions[at + 1] = height;
    positions[at + 2] = cornersZ[corner];
    normals[at + normalAxis] = normalSign;
    colors[at] = color >>> 16;
    colors[at + 1] = color >>> 8;
    colors[at + 2] = color;
  }
  function quadIndices() {
    const first = vertex - 4;
    indices[index++] = first;
    indices[index++] = first + 1;
    indices[index++] = first + 2;
    indices[index++] = first;
    indices[index++] = first + 2;
    indices[index++] = first + 3;
  }
  for (const { x, y, w, d, h } of tile.blocks) {
    const base = sampleTerrain(tile.terrain, tile.size, x, y);
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - d / 2, y1 = y + d / 2, top = base + h;
    if (![x0, x1, y0, y1, base, top].every(Number.isFinite) || x1 <= x0 || y1 <= y0 || top <= base) continue;
    cornersX[0] = cornersX[3] = x0;
    cornersX[1] = cornersX[2] = x1;
    cornersZ[0] = cornersZ[1] = -y0;
    cornersZ[2] = cornersZ[3] = -y1;
    for (let side = 0; side < 4; side++) {
      const next = (side + 1) & 3;
      const axis = side % 2 === 0 ? 2 : 0, sign = side < 2 ? 1 : -1;
      writeVertex(side, top, axis, sign, 0xb9a689);
      writeVertex(side, base, axis, sign, 0xb9a689);
      writeVertex(next, base, axis, sign, 0xb9a689);
      writeVertex(next, top, axis, sign, 0xb9a689);
      quadIndices();
    }
    for (let corner = 0; corner < 4; corner++) writeVertex(corner, top, 1, 1, 0x98725d);
    quadIndices();
  }
  return index ? [{ key: 'fallback.blocks', positions: positions.subarray(0, vertex * 3),
    normals: normals.subarray(0, vertex * 3), colors: colors.subarray(0, vertex * 3), indices: indices.subarray(0, index) }] : [];
}

export function fallbackRoads(tile) {
  const mesh = new Mesh('fallback.roads');
  for (const road of tile.roads) {
    if (road.flags & RF.TUNNEL || !Number.isFinite(road.width) || road.width <= 0) continue;
    for (let i = 0; i + 3 < road.pts.length; i += 2) {
      const x = road.pts[i], y = road.pts[i + 1], nextX = road.pts[i + 2], nextY = road.pts[i + 3];
      const a = road.z[i / 2] + 0.08, b = road.z[i / 2 + 1] + 0.08;
      const dx = nextX - x, dy = nextY - y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4 || !Number.isFinite(len + a + b)) continue;
      const u = -dy / len * road.width / 2, v = dx / len * road.width / 2;
      mesh.quad([x - u, a, -y + v], [nextX - u, b, -nextY + v],
        [nextX + u, b, -nextY - v], [x + u, a, -y - v], [0, 1, 0], 0x77736a);
    }
  }
  return mesh.indices.length ? [mesh.finish()] : [];
}
