import { buildCliffPatch, hasCliffMaterial, hasCliffSurvey } from './cliffs.js';
import { coastalFeatures } from './coastal-survey.js';
import { exposedSandIndices, headlandSurface, submergeHeadlandSand } from './headlands.js';
import { buildBeachPatch, marinhaSurface } from './marinha.js';
import { intersectsSagresRock, sagresOverlayIndices } from './sagres-shore.js';

// Match BufferGeometry.computeVertexNormals, including Float32 accumulation.
export function cliffMeshNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  const count = indices?.length ?? positions.length / 3;
  for (let i = 0; i < count; i += 3) {
    const a = 3 * (indices?.[i] ?? i), b = 3 * (indices?.[i + 1] ?? i + 1), c = 3 * (indices?.[i + 2] ?? i + 2);
    const ux = positions[c] - positions[b], uy = positions[c + 1] - positions[b + 1];
    const uz = positions[c + 2] - positions[b + 2], vx = positions[a] - positions[b];
    const vy = positions[a + 1] - positions[b + 1], vz = positions[a + 2] - positions[b + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    normals[a] += x;
    normals[a + 1] += y;
    normals[a + 2] += z;
    normals[b] += x;
    normals[b + 1] += y;
    normals[b + 2] += z;
    normals[c] += x;
    normals[c + 1] += y;
    normals[c + 2] += z;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const x = normals[i], y = normals[i + 1], z = normals[i + 2];
    const scale = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    normals[i] = x * scale;
    normals[i + 1] = y * scale;
    normals[i + 2] = z * scale;
  }
  return normals;
}

export function prepareCliffMount({ tile, terrain, overlays, quality }, shards) {
  const headland = headlandSurface(tile, shards);
  const sagres = intersectsSagresRock(tile);
  const hasMaterial = headland || hasCliffMaterial(tile, shards);
  const patches = terrain.map(mesh => {
    if (!hasMaterial) return undefined;
    const patch = buildCliffPatch(mesh, tile, quality, undefined, shards, headland ?? null);
    if (patch && !patch.rasterOnly) patch.ground.normals = cliffMeshNormals(patch.ground.positions, patch.ground.indices);
    return patch;
  });
  if (!sagres && !headland && !(patches.some(Boolean) && hasCliffSurvey(tile, shards))) return { patches };
  const { beachAt } = coastalFeatures(tile, shards);
  const local = marinhaSurface(tile);
  const beach = { beachAt: (e, n, pad) => local?.beachAt(e, n, pad) || beachAt(e, n, pad) };
  return { patches, overlays: overlays.map(mesh => {
    const levelled = mesh.key === 'gnd.sand' ? buildBeachPatch(mesh, tile, beach) : undefined;
    const positions = (mesh.key === 'gnd.sand' && !sagres &&
      submergeHeadlandSand(levelled ?? mesh.positions, tile, headland)) || levelled;
    const indices = sagres ? sagresOverlayIndices(mesh.positions, mesh.indices, tile) :
      mesh.key === 'gnd.sand' ? exposedSandIndices(positions, mesh.indices, headland) : undefined;
    return positions || indices ? { positions, indices,
      normals: positions && cliffMeshNormals(positions, indices ?? mesh.indices) } : undefined;
  }) };
}

export function cliffTransfers(value) {
  const buffers = new Set();
  function visit(item) {
    if (ArrayBuffer.isView(item)) buffers.add(item.buffer);
    else if (item && typeof item === 'object') Object.values(item).forEach(visit);
  }
  visit(value);
  return [...buffers];
}
