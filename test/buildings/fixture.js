import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';

export function building(overrides = {}) {
  return {
    id: 1, ring: Float32Array.of(0, 0, 16, 0, 16, 10, 0, 10), holes: [],
    height: 13, minHeight: 0, roofHeight: 3, roofShape: ROOF.HIPPED, roofDirection: -1,
    levels: 3, baseZ: 18, groundZ: 20, archetype: ARCH.HISTORIC_TOWNHOUSE,
    style: STYLE.LISBOA_BAIXA_CHIADO, material: MAT.AUTO, roofColor: -1, facadeColor: -1,
    flags: BF.HISTORIC, seed: hash32(overrides.id ?? 1), name: '', landmark: '', ...overrides,
  };
}

export function denseTile() {
  const buildings = [];
  for (let i = 0; i < 1500; i++) {
    const seed = hash32(i + 1);
    const x = (i % 50) * 10.1 - 4, y = Math.floor(i / 50) * 17;
    const w = 6.1 + (seed % 35) / 10, d = 8.5 + (seed % 73) / 10;
    const kind = i % 20;
    const angle = (i % 9) * .075;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const transform = points => Float32Array.from(points.flatMap(([u, v]) =>
      [x + u * cos - v * sin, y + u * sin + v * cos]));
    const ring = kind === 0 ? transform([[0,0],[w,0],[w,d],[w*.73,d],[w*.73,d*.66],[0,d*.66]]) :
      transform([[0,0],[w,0],[w + (kind === 1 ? .40 : 0),d],[0,d]]);
    const holes = kind === 3 ? [transform([[w*.32,d*.24],[w*.32,d*.69],[w*.68,d*.69],[w*.68,d*.24]])] : [];
    const roofShape = [ROOF.HIPPED, ROOF.GABLED, ROOF.GABLED, ROOF.HIPPED, ROOF.HIPPED,
      ROOF.HIPPED, ROOF.MANSARD, ROOF.FLAT, ROOF.SKILLION, ROOF.HIPPED,
      ROOF.GABLED, ROOF.HIPPED, ROOF.HIPPED, ROOF.PYRAMIDAL, ROOF.FLAT,
      ROOF.HALF_HIPPED, ROOF.FLAT, ROOF.FLAT, ROOF.HIPPED, ROOF.HIPPED][kind];
    buildings.push(building({
      id: i + 1, seed, ring, holes, height: 9 + (seed % 130) / 10, baseZ: y / 12 - .3, groundZ: y / 12,
      roofShape, roofHeight: roofShape === ROOF.FLAT ? 0 : 1.5 + (seed % 20) / 10,
      archetype: kind === 17 ? ARCH.CONTEMPORARY : kind % 2 ? ARCH.POMBALINE_BLOCK : ARCH.HISTORIC_TOWNHOUSE,
      material: kind === 17 ? MAT.GLASS : MAT.AUTO,
      flags: BF.HISTORIC | ((i % 9 < 3) ? BF.HAS_SHOPS : 0),
    }));
  }
  return { zone: 0, level: 0, x: -174, y: -203, size: 512, buildings };
}

export function sizes(groups) {
  let triangles = 0, bytes = 0;
  for (const mesh of groups) {
    triangles += mesh.indices.length / 3;
    bytes += mesh.positions.byteLength + mesh.normals.byteLength + mesh.indices.byteLength;
    bytes += (mesh.colors?.byteLength ?? 0) + (mesh.uvs?.byteLength ?? 0);
    for (const { array } of Object.values(mesh.attrs ?? {})) bytes += array.byteLength;
  }
  return { triangles, groups: groups.length, bytes };
}

// City baselines predate canopy posts. Remove the emitted ranges, retaining
// every original vertex, attribute and index for the byte-for-byte comparison.
export function withoutCanopyPosts(meshes, ranges) {
  return meshes.map(mesh => {
    const spans = ranges.filter(range => range.key === mesh.key);
    if (!spans.length) return mesh;
    const vertices = spans.reduce((sum, span) => sum + span.endVertex - span.firstVertex, 0);
    const count = mesh.positions.length / 3;
    function copy(array, stride) {
      const result = new array.constructor((count - vertices) * stride);
      let first = 0, dest = 0;
      for (const { firstVertex, endVertex } of spans) {
        result.set(array.subarray(first * stride, firstVertex * stride), dest * stride);
        dest += firstVertex - first;
        first = endVertex;
      }
      result.set(array.subarray(first * stride), dest * stride);
      return result;
    }
    const size = spans.reduce((sum, span) => sum + span.endIndex - span.firstIndex, 0);
    const indices = new Uint32Array(mesh.indices.length - size);
    let dest = 0;
    for (let i = 0; i < mesh.indices.length; i++) {
      if (spans.some(span => i >= span.firstIndex && i < span.endIndex)) continue;
      const vertex = mesh.indices[i];
      indices[dest++] = vertex - spans.reduce((sum, span) =>
        sum + (vertex >= span.endVertex ? span.endVertex - span.firstVertex : 0), 0);
    }
    const result = { ...mesh, indices };
    for (const [key, stride] of [['positions', 3], ['normals', 3], ['uvs', 2], ['colors', 3]]) {
      if (mesh[key]) result[key] = copy(mesh[key], stride);
    }
    if (mesh.attrs) result.attrs = Object.fromEntries(Object.entries(mesh.attrs).map(([name, { array, itemSize }]) =>
      [name, { array: copy(array, itemSize), itemSize }]));
    return result;
  });
}
