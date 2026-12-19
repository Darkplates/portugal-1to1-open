import { AREA, LC, RF } from '../../shared/enums.js';
import { buildLakeMeshes, isReplacedLake, lakesForTile, lakeShoreDistance, LAKE_SHORE_STEP } from '../ocean/lake-mesh.js';
import { waterProfileForFeature } from '../ocean/water-optics.js';
import { flatWaterArea } from './areas.js';
import { MeshBatch } from './buffers.js';
import { buildCuboWater, cuboBasin, faroMarina, isFaroMarineFallback } from './inland-water-surfaces.js';
import { lateralX, lateralY, offsetPolyline } from './lines.js';
import { renderLandcover } from './offshore.js';
import { roadKind, roadWidth } from './styles.js';
import { terrainSampler, tileSize } from './terrain.js';

const SHORE_RANGE = 24;
const DIAGONAL = Math.sqrt(2);

/** Distance on landcover-grid vertices, with no inferred land beyond a tile edge. */
export function shorelineDistances(cls, n, metresPerCell) {
  const stride = n + 1;
  const distance = new Float32Array(stride * stride);
  const limit = SHORE_RANGE / metresPerCell;
  for (let y = 0; y <= n; y++) {
    for (let x = 0; x <= n; x++) {
      const south = y > 0;
      const north = y < n;
      const west = x > 0;
      const east = x < n;
      const a = (y - 1) * n + x;
      const b = y * n + x;
      const land = (south && west && cls[a - 1] !== LC.SEA) || (south && east && cls[a] !== LC.SEA)
        || (north && west && cls[b - 1] !== LC.SEA) || (north && east && cls[b] !== LC.SEA);
      const i = y * stride + x;
      distance[i] = land ? 0 : Math.min(limit,
        west ? distance[i - 1] + 1 : limit,
        south ? distance[i - stride] + 1 : limit,
        south && west ? distance[i - stride - 1] + DIAGONAL : limit,
        south && east ? distance[i - stride + 1] + DIAGONAL : limit);
    }
  }
  for (let y = n; y >= 0; y--) {
    for (let x = n; x >= 0; x--) {
      const i = y * stride + x;
      distance[i] = Math.min(distance[i],
        x < n ? distance[i + 1] + 1 : limit,
        y < n ? distance[i + stride] + 1 : limit,
        y < n && x > 0 ? distance[i + stride - 1] + DIAGONAL : limit,
        y < n && x < n ? distance[i + stride + 1] + DIAGONAL : limit);
    }
  }
  for (let i = 0; i < distance.length; i++) distance[i] *= metresPerCell;
  return distance;
}

function rectangle(writer, size, x0, y0, x1, y1, sw, se, ne, nw) {
  const south = y0 > 0;
  const north = y1 < size;
  const west = x0 > 0;
  const east = x1 < size;
  const i = writer.vertex(x0, y0, 0, 0, 1, 0, sw, 0, Number(south && west));
  writer.vertex(x1, y0, 0, 0, 1, 0, se, 0, Number(south && east));
  writer.vertex(x1, y1, 0, 0, 1, 0, ne, 0, Number(north && east));
  writer.vertex(x0, y1, 0, 0, 1, 0, nw, 0, Number(north && west));
  writer.quad(i, i + 1, i + 2, i + 3);
}

function sea(writer, tile) {
  const { n, cls } = renderLandcover(tile) ?? {};
  const size = tileSize(tile);
  if (!Number.isInteger(n) || n < 1 || cls?.length !== n * n || !cls.includes(LC.SEA)) return;
  if (cls.every(value => value === LC.SEA)) {
    rectangle(writer, size, 0, 0, size, size, SHORE_RANGE, SHORE_RANGE, SHORE_RANGE, SHORE_RANGE);
    return;
  }
  const step = size / n;
  const distance = shorelineDistances(cls, n, step);
  const stride = n + 1;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (cls[y * n + x] !== LC.SEA) continue;
      const i = y * stride + x;
      const sw = distance[i];
      let se = distance[i + 1];
      let ne = distance[i + stride + 1];
      const nw = distance[i + stride];
      const start = x;
      if (Math.min(sw, se, ne, nw) >= SHORE_RANGE - 0.001) {
        while (x + 1 < n && cls[y * n + x + 1] === LC.SEA
          && Math.min(distance[y * stride + x + 2], distance[(y + 1) * stride + x + 2]) >= SHORE_RANGE - 0.001) x++;
        se = ne = SHORE_RANGE;
      }
      rectangle(writer, size, start * step, y * step, x + 1 === n ? size : (x + 1) * step,
        y + 1 === n ? size : (y + 1) * step, sw, se, ne, nw);
    }
  }
}

function clippedRibbon(writer, path, half, profile, tile, lakes) {
  const { originX, originY } = tile;
  // The rendered shore interpolates a 1-Lipschitz distance on 4 m triangles.
  // Keep the ribbon underlay outside the maximum interpolation error band.
  const guard = LAKE_SHORE_STEP * Math.SQRT1_2;
  function point(x, y, height, shore) {
    const distance = Math.max(...lakes.map(lake => lakeShoreDistance(lake, originX + x, originY + y)));
    return [x, y, height, shore, distance + guard];
  }
  function triangle(a, b, c) {
    if (a[4] >= 0 && b[4] >= 0 && c[4] >= 0) return;
    const first = writer.vertexCount;
    for (const [start, end] of [[a, b], [b, c], [c, a]]) {
      if ((start[4] < 0) !== (end[4] < 0)) {
        const t = start[4] / (start[4] - end[4]);
        const [x, y, h, shore] = start.map((value, i) => value + t * (end[i] - value));
        writer.vertex(x, y, h, 0, 1, 0, shore, 1, profile);
      }
      if (end[4] < 0) writer.vertex(end[0], end[1], end[2], 0, 1, 0, end[3], 1, profile);
    }
    for (let i = first + 2; i < writer.vertexCount; i++) writer.triangle(first, i - 1, i);
  }
  let prev;
  for (const section of path.sections) {
    const h = section.h + 0.065;
    const next = [point(lateralX(section, -half), lateralY(section, -half), h, 0),
      point(section.x, section.y, h, half), point(lateralX(section, half), lateralY(section, half), h, 0)];
    if (prev) {
      for (let i = 0; i < 2; i++) {
        triangle(prev[i], next[i], next[i + 1]);
        triangle(prev[i], next[i + 1], prev[i + 1]);
      }
    }
    prev = next;
  }
}

function flowingWater(writer, line, tile, lakes) {
  const half = roadWidth(line, 'water') / 2;
  const path = offsetPolyline(line.pts, line.z, half);
  const profile = waterProfileForFeature(line);
  if (lakes.length) return clippedRibbon(writer, path, half, profile, tile, lakes);
  let prev = -1;
  for (const s of path.sections) {
    const height = s.h + 0.065;
    const i = writer.vertex(lateralX(s, -half), lateralY(s, -half), height, 0, 1, 0, 0, 1, profile);
    writer.vertex(s.x, s.y, height, 0, 1, 0, half, 1, profile);
    writer.vertex(lateralX(s, half), lateralY(s, half), height, 0, 1, 0, 0, 1, profile);
    if (prev >= 0) {
      writer.quad(prev, i, i + 1, prev + 1);
      writer.quad(prev + 1, i + 1, i + 2, prev + 2);
    }
    prev = i;
  }
}

export function buildWater(tile, opts = {}) {
  const batch = new MeshBatch(tile);
  const writer = batch.get('gnd.water');
  sea(writer, tile);
  const sample = terrainSampler(tile);
  // The tile worker also calls this builder with both feature arrays cleared
  // to make the legacy sea batch. Its separate inland pass strips landcover.
  const seaBatch = tile.landcover?.cls.includes(LC.SEA) && !tile.areas?.length && !tile.roads?.length;
  const lakes = seaBatch ? [] : lakesForTile(tile);
  const marina = faroMarina(tile);
  for (const area of tile.areas ?? []) {
    if (area.cls === AREA.WATER && !isReplacedLake(area, lakes)) {
      const z = isFaroMarineFallback(area, marina) ? 0 : area.z;
      flatWaterArea(writer, { ...area, z, zone: tile.zone }, sample, 1);
    }
  }
  for (const line of tile.roads ?? []) {
    if (!(line.flags & RF.TUNNEL) && roadKind(line) === 'water') flowingWater(writer, line, tile, lakes);
  }
  const cubo = cuboBasin(tile);
  const lakeTile = cubo ? { ...tile, areas: tile.areas.filter(area => area !== cubo) } : tile;
  return [...batch.finish(), ...(cubo ? buildCuboWater(tile, cubo, sample) : []), ...buildLakeMeshes(lakeTile, lakes)];
}
