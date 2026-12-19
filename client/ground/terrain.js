import { TILE_SIZE } from '../../shared/enums.js';
import { isMonteStairTile, isRunwayTile, MADEIRA_ZONE } from '../landmarks/ilhas/madeira-tiles.js';
import { alpineAttributes } from './alpine.js';
import { indexArray } from './buffers.js';
import { beachTerrain } from './beach-profile.js';
import { drawdownShore } from './inland-shore.js';
import { inlandWaterCuts } from './inland-water-surfaces.js';
import { buildMarinaQuays } from './marina-quays.js';
import { buildCoastalPlatforms } from './platforms.js';
import { addSmallRiverTerrain, smallRiverTerrain } from './small-river-bed.js';
import { recordRenderedGrid, terrainBreaklines, visualTerrainBreaklines } from './terrain-breaks.js';
import { packWaterfrontCollision, SHORE_FACE_SIZE } from './waterfront-collision.js';
import { gradeTownStreet } from './town-grade.js';
import { gradeApproachTerrain } from './bridge-approach-grades.js';
import { gradeCorridorTerrain } from './bridge-corridor-terrain.js';
import { managedTurfVertices } from './turf.js';

export function tileSize(tile) {
  return Number.isFinite(tile.size) && tile.size > 0 ? tile.size : TILE_SIZE[tile.level] ?? TILE_SIZE[0];
}

export function terrainGrid(tile) {
  const { n, heights } = tile.terrain ?? {};
  return Number.isInteger(n) && n >= 2 && heights?.length === n * n
    ? { n, heights }
    : { n: 2, heights: new Float32Array(4) };
}

function elevation(heights, i) {
  return Number.isFinite(heights[i]) ? heights[i] : 0;
}

export function finiteTerrainHeights(heights) {
  for (let i = 0; i < heights.length; i++) {
    if (!Number.isFinite(heights[i])) return Float64Array.from(heights, value => Number.isFinite(value) ? value : 0);
  }
  return heights;
}

export function terrainSampler(tile, stable = false, stableGrid) {
  const { n, heights } = terrainGrid(tile);
  // Geometry passes can validate the grid once before sampling it repeatedly.
  const grid = stable ? stableGrid ?? finiteTerrainHeights(heights) : heights;
  const size = tileSize(tile), scale = (n - 1) / size;
  const widePowerOfTwoGrid = scale < 1 && Number.isInteger(Math.log2(scale));
  const gradientSpan = 2 * scale;
  const gridCoordinate = value => Math.max(0, Math.min(n - 1, (Number.isFinite(value) ? value : 0) * scale));
  const cellIndex = value => Math.min(n - 2, Math.floor(value));
  function interpolate(i, j, s, t) {
    const sw = j * n + i;
    if (stable) {
      const se = grid[sw + 1], nw = grid[sw + n];
      if (s + t <= 1) return grid[sw] * (1 - s - t) + se * s + nw * t;
      return grid[sw + n + 1] * (s + t - 1) + se * (1 - t) + nw * (1 - s);
    }
    const se = elevation(heights, sw + 1);
    const nw = elevation(heights, sw + n);
    if (s + t <= 1) return elevation(heights, sw) * (1 - s - t) + se * s + nw * t;
    return elevation(heights, sw + n + 1) * (s + t - 1) + se * (1 - t) + nw * (1 - s);
  }
  function interpolateEdge(i, j, s, t) {
    const sw = j * n + i, span = s || t;
    const along = sw + (s ? 1 : n);
    const height = stable ? grid[sw] * (1 - span) + grid[along] * span :
      elevation(heights, sw) * (1 - span) + elevation(heights, along) * span;
    return height === 0 ? interpolate(i, j, s, t) : height;
  }
  return (x, y, gradient) => {
    // Interior probes need neither clamping nor invalid-coordinate checks.
    // Keep the boundary path for probes that leave the tile.
    if (x >= 1 && x < size - 1 && y >= 1 && y < size - 1) {
      const u = x * scale, v = y * scale, i = Math.floor(u), j = Math.floor(v);
      const s = u - i, t = v - j;
      if (gradient) {
        if (stable && widePowerOfTwoGrid) {
          const index = j * n + i;
          if (s >= scale && s <= 1 - scale && t >= scale && t <= 1 - scale) {
            // Both one-metre probes stay in this cell. Integrate the two
            // facet slopes over the interval split by the diagonal.
            const lower = Math.max(0, Math.min(gradientSpan, 1 - s - t + scale));
            const upper = gradientSpan - lower;
            const sw = grid[index], se = grid[index + 1], nw = grid[index + n], ne = grid[index + n + 1];
            gradient[0] = ((se - sw) * lower + (ne - nw) * upper) * 0.5;
            gradient[1] = ((nw - sw) * lower + (ne - se) * upper) * 0.5;
            if (s + t <= 1) return sw * (1 - s - t) + se * s + nw * t;
            return ne * (s + t - 1) + se * (1 - t) + nw * (1 - s);
          }
          if (s === 0 && t >= scale && t <= 1 - scale) {
            const sw = grid[index], nw = grid[index + n];
            gradient[0] = (nw - grid[index + n - 1] + grid[index + 1] - sw) * scale * 0.5;
            gradient[1] = (nw - sw) * scale;
            return interpolateEdge(i, j, s, t);
          }
          if (t === 0 && s >= scale && s <= 1 - scale) {
            const sw = grid[index], se = grid[index + 1];
            gradient[0] = (se - sw) * scale;
            gradient[1] = (se - grid[index + 1 - n] + grid[index + n] - sw) * scale * 0.5;
            return interpolateEdge(i, j, s, t);
          }
        }
        const west = (x - 1) * scale, east = (x + 1) * scale;
        const south = (y - 1) * scale, north = (y + 1) * scale;
        if (widePowerOfTwoGrid && s === 0 && t === 0) {
          // Grid-aligned paving corners probe the four incident edges.
          // Preserve the same interpolation weights used for nearby points.
          const index = j * n + i;
          const h = stable ? grid[index] : elevation(heights, index);
          const w = west - (i - 1), e = east - i;
          const a = south - (j - 1), b = north - j;
          const westHeight = stable ? grid[index - 1] : elevation(heights, index - 1);
          const eastHeight = stable ? grid[index + 1] : elevation(heights, index + 1);
          const southHeight = stable ? grid[index - n] : elevation(heights, index - n);
          const northHeight = stable ? grid[index + n] : elevation(heights, index + n);
          gradient[0] = (h * (1 - e) + eastHeight * e - (westHeight * (1 - w) + h * w)) * 0.5;
          gradient[1] = (h * (1 - b) + northHeight * b - (southHeight * (1 - a) + h * a)) * 0.5;
          return h === 0 ? interpolate(i, j, s, t) : h;
        }
        const w = Math.floor(west), e = Math.floor(east), a = Math.floor(south), b = Math.floor(north);
        // Grid-aligned clipping puts many paving vertices on a DEM edge.
        // Two gradient probes then interpolate along the same grid line.
        if (s === 0) {
          gradient[0] = (interpolate(e, j, east - e, t) - interpolate(w, j, west - w, t)) * 0.5;
          gradient[1] = (interpolateEdge(i, b, 0, north - b) - interpolateEdge(i, a, 0, south - a)) * 0.5;
          return interpolateEdge(i, j, s, t);
        }
        if (t === 0) {
          gradient[0] = (interpolateEdge(e, j, east - e, 0) - interpolateEdge(w, j, west - w, 0)) * 0.5;
          gradient[1] = (interpolate(i, b, s, north - b) - interpolate(i, a, s, south - a)) * 0.5;
          return interpolateEdge(i, j, s, t);
        }
        gradient[0] = (interpolate(e, j, east - e, t) - interpolate(w, j, west - w, t)) * 0.5;
        gradient[1] = (interpolate(i, b, s, north - b) - interpolate(i, a, s, south - a)) * 0.5;
      }
      return interpolate(i, j, s, t);
    }
    const u = gridCoordinate(x), v = gridCoordinate(y);
    const i = cellIndex(u), j = cellIndex(v);
    const s = u - i, t = v - j;
    if (gradient) {
      // Reuse the unchanged axis of each of the four normal probes.
      const west = gridCoordinate(x - 1), east = gridCoordinate(x + 1);
      const south = gridCoordinate(y - 1), north = gridCoordinate(y + 1);
      const w = cellIndex(west), e = cellIndex(east), a = cellIndex(south), b = cellIndex(north);
      gradient[0] = (interpolate(e, j, east - e, t) - interpolate(w, j, west - w, t)) * 0.5;
      gradient[1] = (interpolate(i, b, s, north - b) - interpolate(i, a, s, south - a)) * 0.5;
    }
    return interpolate(i, j, s, t);
  };
}

// Height and the local DEM gradient from the same four vertices. Ribbon
// clipping already splits at the grid diagonal, so only one face is needed.
export function terrainFacetSampler(tile) {
  const { n, heights } = terrainGrid(tile);
  const scale = (n - 1) / tileSize(tile);
  return (x, y, gradient) => {
    const u = Math.max(0, Math.min(n - 1, x * scale));
    const v = Math.max(0, Math.min(n - 1, y * scale));
    const i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v));
    const s = u - i, t = v - j, index = j * n + i;
    const se = elevation(heights, index + 1), nw = elevation(heights, index + n);
    if (s + t <= 1) {
      const sw = elevation(heights, index);
      gradient[0] = (se - sw) * scale;
      gradient[1] = (nw - sw) * scale;
      return sw * (1 - s - t) + se * s + nw * t;
    }
    const ne = elevation(heights, index + n + 1);
    gradient[0] = (ne - nw) * scale;
    gradient[1] = (ne - se) * scale;
    return ne * (s + t - 1) + se * (1 - t) + nw * (1 - s);
  };
}

let regularIndexRows;

function standardIndexRows() {
  const cells = 128, n = cells + 1;
  const indices = new Uint16Array(cells * cells * 6), rows = [];
  let at = 0;
  for (let j = 0; j < cells; j++) {
    const start = at;
    for (let i = 0; i < cells; i++) {
      const vertex = j * n + i;
      indices[at++] = vertex;
      indices[at++] = vertex + 1;
      indices[at++] = vertex + n;
      indices[at++] = vertex + 1;
      indices[at++] = vertex + n + 1;
      indices[at++] = vertex + n;
    }
    rows.push(indices.subarray(start, at));
  }
  return rows;
}

let madeiraImport, madeiraGround;

/** Initialise the synchronous geometry hooks only for Madeira's edited L0 tiles. */
export function prepareMadeiraGround(tile) {
  if (madeiraGround || (!isRunwayTile(tile) && !isMonteStairTile(tile))) return;
  return madeiraImport ??= import('./madeira-landmarks.js').then(module => { madeiraGround = module; });
}

function madeiraTerrain(tile, size, n, heights) {
  if (!madeiraGround) return;
  if (isRunwayTile(tile)) return { heights: madeiraGround.runwaySubgrade(tile, size, n, heights) };
  if (isMonteStairTile(tile)) return { cuts: madeiraGround.monteStairCuts(tile) };
}

export function buildTerrain(tile, opts = {}) {
  const { n, heights } = terrainGrid(tile);
  const size = tileSize(tile), cells = n - 1, step = size / cells;
  const level = opts.level ?? tile.level ?? 0;
  const madeira = tile.zone === MADEIRA_ZONE && level === 0 ? madeiraTerrain(tile, size, n, heights) : undefined;
  const beach = beachTerrain(tile);
  const frontage = level === 0 ? gradeCorridorTerrain(gradeApproachTerrain(gradeTownStreet(beach))) : beach;
  const runwayHeights = madeira?.heights ?? frontage.terrain?.heights ?? heights;
  const renderTile = madeira?.heights ? { ...tile, terrain: { n, heights: runwayHeights } } : frontage;
  const sample = terrainSampler(renderTile);
  const groundCuts = level === 0 ? terrainBreaklines(frontage, opts, n, size, sample) : undefined;
  const visualCuts = level === 0 && (madeira?.cuts ?? inlandWaterCuts(tile, sample));
  const cuts = visualCuts ? visualTerrainBreaklines(visualCuts, n, size, sample, groundCuts) : groundCuts;
  const baseHeights = finiteTerrainHeights(heights);
  const rendered = runwayHeights === heights ? baseHeights : finiteTerrainHeights(runwayHeights);
  const river = level === 0 ?
    smallRiverTerrain(tile, n, size, () => terrainSampler(renderTile, true, rendered), cuts) : undefined;
  const depth = 20 * (TILE_SIZE[level] ?? TILE_SIZE[0]) / TILE_SIZE[0];
  const regular = n * n + 8 * n;
  const faceData = cuts?.faces;
  const poolGrid = cuts?.poolGrid;
  const firstPoolFace = cuts?.firstPoolFace ?? Infinity;
  const newTriangles = (cuts?.faceLength ?? 0) / SHORE_FACE_SIZE;
  const skirts = [];
  if (cuts) for (const [key, { start, end }] of cuts.patches) {
    const i = key % cells, j = Math.floor(key / cells);
    if (i !== 0 && i !== cells - 1 && j !== 0 && j !== cells - 1) continue;
    for (let k = start; k < end; k += SHORE_FACE_SIZE) {
      for (let p = k + 1; p < k + SHORE_FACE_SIZE; p += 3) {
        const q = p === k + 7 ? k + 1 : p + 3;
        const ax = faceData[p], ay = faceData[p + 1], bx = faceData[q], by = faceData[q + 1];
        if (Math.abs(ax) < 1e-5 && Math.abs(bx) < 1e-5) skirts.push(p, q, -1, 0);
        else if (Math.abs(ax - size) < 1e-5 && Math.abs(bx - size) < 1e-5) skirts.push(p, q, 1, 0);
        else if (Math.abs(ay) < 1e-5 && Math.abs(by) < 1e-5) skirts.push(p, q, 0, 1);
        else if (Math.abs(ay - size) < 1e-5 && Math.abs(by - size) < 1e-5) skirts.push(p, q, 0, -1);
      }
    }
  }
  const riverPatches = river?.patchKeys.length ?? 0;
  const riverSkirts = (river?.border ?? 0) * step;
  const count = regular + 3 * newTriangles + skirts.length - (cuts?.reusedVertices ?? 0) +
    (river?.points.length ?? 0) / 2 + 4 * riverSkirts;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Uint16Array(count * 2);
  const regularIndices = 6 * (cells * (n + 3) - (cuts?.patches.size ?? 0) - riverPatches - (river?.border ?? 0));
  const indices = indexArray(count, regularIndices + 3 * newTriangles + 6 * (skirts.length / 4 + riverPatches * step * step + riverSkirts));
  const surface = cuts?.floors.size || river?.floors.length ? rendered.slice() : rendered;
  for (const [node, floor] of cuts?.floors ?? []) surface[node] = floor;
  if (river?.floors.length) {
    const { floors } = river;
    for (let i = 0; i < floors.length; i += 2) surface[floors[i]] = floors[i + 1];
  }
  if (level < 3) recordRenderedGrid(frontage, opts, frontage === tile ? baseHeights : rendered);
  const rowFlags = cells * cells;
  const replaced = (cuts || riverPatches) && new Uint8Array(rowFlags + cells);
  for (const key of cuts?.patches.keys() ?? []) {
    replaced[key] = 1;
    replaced[rowFlags + Math.floor(key / cells)] = 1;
  }
  if (riverPatches) for (const key of river.patchKeys) {
    replaced[key] = 1;
    replaced[rowFlags + Math.floor(key / cells)] = 1;
  }
  const regularRows = cells === 128 ? (regularIndexRows ??= standardIndexRows()) : undefined;
  const axis = new Float64Array(n), packedAxis = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    axis[i] = i * step;
    packedAxis[i] = 1 + Math.round(i * 65534 / cells);
  }
  let at = 0;
  let vertexIndex = 0, p = 0, uv = 0;
  const span = 2 * step;
  for (let j = 0; j < n; j++) {
    const south = j === 0 ? 0 : n, north = j === cells ? 0 : n;
    const ySpan = south && north ? span : step;
    const z = -axis[j], v = packedAxis[j];
    for (let i = 0; i < n; i++, vertexIndex++, p += 3, uv += 2) {
      const west = i === 0 ? vertexIndex : vertexIndex - 1;
      const east = i === cells ? vertexIndex : vertexIndex + 1;
      positions[p] = axis[i];
      positions[p + 1] = surface[vertexIndex];
      positions[p + 2] = z;
      const dx = (surface[east] - surface[west]) / (i === 0 || i === cells ? step : span);
      const dy = (surface[vertexIndex + north] - surface[vertexIndex - south]) / ySpan;
      const inverse = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      normals[p] = -dx * inverse;
      normals[p + 1] = inverse;
      normals[p + 2] = dy * inverse;
      uvs[uv] = packedAxis[i];
      uvs[uv + 1] = v;
    }
    if (j === cells) break;
    if (regularRows && !replaced?.[rowFlags + j]) {
      indices.set(regularRows[j], at);
      at += cells * 6;
      continue;
    }
    const row = j * cells, start = j * n;
    for (let i = 0; i < cells; i++) {
      if (!replaced || !replaced[row + i]) {
        const vertex = start + i;
        indices[at++] = vertex;
        indices[at++] = vertex + 1;
        indices[at++] = vertex + n;
        indices[at++] = vertex + 1;
        indices[at++] = vertex + n + 1;
        indices[at++] = vertex + n;
      }
    }
  }
  const edges = [
    { start: 0, stride: 1, cell: 0, cellStride: 1, nx: 0, nz: 1 },
    { start: n - 1, stride: n, cell: cells - 1, cellStride: cells, nx: 1, nz: 0 },
    { start: n * n - 1, stride: -1, cell: cells * cells - 1, cellStride: -1, nx: 0, nz: -1 },
    { start: n * (n - 1), stride: -n, cell: cells * (cells - 1), cellStride: -cells, nx: -1, nz: 0 },
  ];
  for (const [edge, { start, stride, cell, cellStride, nx, nz }] of edges.entries()) {
    for (let i = 0; i < n; i++) {
      const surface = start + stride * i;
      const top = n * n + 2 * (edge * n + i);
      const p = 3 * top;
      positions[p] = positions[p + 3] = positions[3 * surface];
      positions[p + 1] = positions[3 * surface + 1];
      positions[p + 4] = positions[p + 1] - depth;
      positions[p + 2] = positions[p + 5] = positions[3 * surface + 2];
      normals[p] = normals[p + 3] = nx;
      normals[p + 2] = normals[p + 5] = nz;
      uvs[2 * top] = uvs[2 * top + 2] = uvs[2 * surface];
      uvs[2 * top + 1] = uvs[2 * top + 3] = uvs[2 * surface + 1];
      if (i === cells || replaced?.[cell + i * cellStride]) continue;
      indices[at++] = top;
      indices[at++] = top + 1;
      indices[at++] = top + 2;
      indices[at++] = top + 2;
      indices[at++] = top + 1;
      indices[at++] = top + 3;
    }
  }
  let vertex = regular;
  function add(index, nx, ny, nz, drop = 0) {
    const x = faceData[index], y = faceData[index + 1], h = faceData[index + 2];
    const p = vertex * 3;
    positions[p] = x;
    positions[p + 1] = h - drop;
    positions[p + 2] = -y;
    normals[p] = nx;
    normals[p + 1] = ny;
    normals[p + 2] = nz;
    uvs[vertex * 2] = 1 + Math.round(x * 65534 / size);
    uvs[vertex * 2 + 1] = 1 + Math.round(y * 65534 / size);
    return vertex++;
  }
  function addDryPoolVertex(index, grid, source, corner) {
    if (corner >= 0) return grid[corner];
    const [a, b, c] = source;
    const x = faceData[index] - a[0], y = faceData[index + 1] - a[1];
    const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1];
    const area = bx * cy - by * cx;
    const v = (x * cy - y * cx) / area, w = (bx * y - by * x) / area, u = 1 - v - w;
    const i = 3 * grid[0], j = 3 * grid[1], k = 3 * grid[2];
    const blend = axis => normals[i + axis] * u + normals[j + axis] * v + normals[k + axis] * w;
    return add(index, blend(0), blend(1), blend(2));
  }
  const faceLength = cuts?.faceLength ?? 0;
  for (let i = 1; i < faceLength; i += SHORE_FACE_SIZE) {
    const dry = i > firstPoolFace && poolGrid.get(i - 1);
    if (dry) {
      const { grid, source, corners } = dry;
      for (let j = 0; j < 3; j++) indices[at++] = addDryPoolVertex(i + j * 3, grid, source, corners[j]);
      continue;
    }
    const ux = faceData[i + 3] - faceData[i], uy = faceData[i + 5] - faceData[i + 2];
    const uz = faceData[i + 1] - faceData[i + 4];
    const vx = faceData[i + 6] - faceData[i], vy = faceData[i + 8] - faceData[i + 2];
    const vz = faceData[i + 1] - faceData[i + 7];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const scale = 1 / Math.hypot(nx, ny, nz);
    indices[at++] = add(i, nx * scale, ny * scale, nz * scale);
    indices[at++] = add(i + 3, nx * scale, ny * scale, nz * scale);
    indices[at++] = add(i + 6, nx * scale, ny * scale, nz * scale);
  }
  for (let i = 0; i < skirts.length; i += 4) {
    const a = skirts[i], b = skirts[i + 1], nx = skirts[i + 2], nz = skirts[i + 3];
    const top = add(a, nx, 0, nz), bottom = add(a, nx, 0, nz, depth);
    const next = add(b, nx, 0, nz), foot = add(b, nx, 0, nz, depth);
    indices[at++] = top;
    indices[at++] = bottom;
    indices[at++] = next;
    indices[at++] = next;
    indices[at++] = bottom;
    indices[at++] = foot;
  }
  const attrs = { aGroundUv: { array: uvs, itemSize: 2 } };
  if (riverPatches) at = addSmallRiverTerrain(river, { positions, normals, uvs, indices }, at,
    regular, vertex, depth, size, step, cells);
  const alpine = alpineAttributes(tile, size, step, positions, normals, sample);
  if (alpine) attrs.aGroundAlpine = { array: alpine, itemSize: 4 };
  const shore = drawdownShore(tile, size, step);
  if (shore) {
    const array = new Float32Array(count * 3);
    let active = false;
    for (let p = 0; p < positions.length; p += 3) {
      if (normals[p + 1] > 0 && shore(positions[p], -positions[p + 2], array, p)) active = true;
    }
    if (active) attrs.aGroundShore = { array, itemSize: 3 };
  }
  const managedTurf = managedTurfVertices(tile, positions, tile.landcover?.cls);
  if (managedTurf) attrs.aGroundManagedTurf = { array: managedTurf, itemSize: 1 };
  const terrain = { key: 'gnd.terrain', positions, normals, indices: at === indices.length ? indices : indices.slice(0, at), attrs };
  if (river) terrain.smallRiverBed = true;
  const platforms = buildCoastalPlatforms(tile, size, cells, sample);
  const collisionCuts = madeira?.cuts ? cuts : groundCuts;
  const heightAt = collisionCuts?.heightAt ?? sample;
  const marina = buildMarinaQuays(tile, size, heightAt);
  const result = { meshes: [terrain, ...cuts?.walls ?? [], ...platforms, ...marina?.meshes ?? []],
    heightAt: marina?.heightAt ?? heightAt };
  if (groundCuts && opts.waterfrontCollision) result.waterfrontCollision = packWaterfrontCollision(groundCuts);
  return result;
}
