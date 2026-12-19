import { AREA, LC, TILE_SIZE, ZONE } from '../../shared/enums.js';
import { coastShelterForTile, isShelteredSeaTile, PORT_BASINS } from '../ocean/regions.js';
import { VECTOR_RANGE } from '../ocean/coast-vector.js';
import { coastBox, coastForTile } from './coast-source.js';
import { COAST_LAND } from './coastline.js';
import { MeshBatch } from './buffers.js';
import { erodedEdge, erodedSide, MAX_LANDWARD_EROSION, platformHeight, platformRockStyle } from './platform-rock.js';
import { platformWaterline, SHELF_DATUM } from './platform-waterline.js';
import { smoothstep } from './noise.js';
import { splitShorePolygon } from './terrain-breaks.js';
import { coastalSurveyAt } from './waterfront.js';

// The v5–v8 tiles quantise heights to at least centimetres. Treat a DEM
// zero rounded just above the datum as unresolved ground too.
export const LOW_COAST = 0.02;
export const PLATFORM_TOP = 1.5;
const ROCK_PAD_REACH = 30;
const ROCK_EVIDENCE_REACH = 48;
export const PLATFORM_KEY = 'gnd.platform';

const ROCK = 0, SAND = 1, PROTECTED = -1;
const WATER_AREAS = new Set([AREA.WATER, AREA.MARINA, AREA.SWIMMING_POOL, AREA.WETLAND, AREA.SALT_PAN]);
const BUILT_AREAS = new Set([AREA.PLAZA, AREA.PARKING, AREA.INDUSTRIAL_YARD, AREA.FOOTWAY_AREA, AREA.PIER,
  AREA.ROAD_AREA, AREA.PITCH, AREA.RAILWAY_YARD, AREA.SCHOOLYARD, AREA.PLAYGROUND, AREA.CEMETERY]);
const BUILT_COVER = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.ROAD_SURFACE, LC.PLAZA, LC.WETLAND, LC.INDUSTRIAL,
  LC.SALT_PAN, LC.AIRPORT, LC.RAILWAY]);
const EMPTY_SHAPES = [];

function shape(rings, type, dx = 0, dy = 0) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const shell = rings[0];
  if (!shell || shell.length < 6) return;
  for (let i = 0; i < shell.length; i += 2) {
    minX = Math.min(minX, shell[i] + dx);
    maxX = Math.max(maxX, shell[i] + dx);
    minY = Math.min(minY, shell[i + 1] + dy);
    maxY = Math.max(maxY, shell[i + 1] + dy);
  }
  return { rings, type, minX, minY, maxX, maxY, dx, dy };
}

function contains({ rings, minX, minY, maxX, maxY, dx, dy }, x, y) {
  if (x < minX || y < minY || x > maxX || y > maxY) return false;
  x -= dx;
  y -= dy;
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      if ((ring[i + 1] > y) !== (ring[j + 1] > y) &&
          x < ring[j] + (ring[i] - ring[j]) * (y - ring[j + 1]) / (ring[i + 1] - ring[j + 1])) inside = !inside;
    }
  }
  return inside;
}

function rockCover(cls, n, size) {
  if (!cls?.includes(LC.ROCK)) return () => false;
  const stride = n + 1, sums = new Uint32Array(stride ** 2);
  for (let y = 0; y < n; y++) {
    let row = 0;
    for (let x = 0; x < n; x++) {
      row += Number(cls[y * n + x] === LC.ROCK);
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + row;
    }
  }
  const at = v => Math.max(0, Math.min(n, Math.floor(v * n / size)));
  return (x, y) => {
    const minX = at(x - ROCK_EVIDENCE_REACH), maxX = Math.min(n, at(x + ROCK_EVIDENCE_REACH) + 1);
    const minY = at(y - ROCK_EVIDENCE_REACH), maxY = Math.min(n, at(y + ROCK_EVIDENCE_REACH) + 1);
    return sums[maxY * stride + maxX] + sums[minY * stride + minX] >
      sums[maxY * stride + minX] + sums[minY * stride + maxX];
  };
}

function substrateBins(shapes, size) {
  if (shapes.length < 8) return () => shapes;
  const width = 32, stride = Math.ceil(size / width);
  const bins = new Array(stride ** 2);
  const bin = value => Math.max(0, Math.min(stride - 1, Math.floor(value / width)));
  for (const shape of shapes) {
    const minX = bin(shape.minX), maxX = bin(shape.maxX);
    const minY = bin(shape.minY), maxY = bin(shape.maxY);
    for (let j = minY; j <= maxY; j++) for (let i = minX; i <= maxX; i++) {
      (bins[j * stride + i] ??= []).push(shape);
    }
  }
  return (x, y) => bins[bin(y) * stride + bin(x)] ?? EMPTY_SHAPES;
}

/** Coastline and protected substrate, in tile-local coordinates. */
export function coastalPlatform(tile, size, footprint = 0, mesh = false) {
  const { cls, n } = tile.landcover ?? {};
  if (!(size > 0) || !Number.isFinite(size) ||
      !tile.coastlines?.length && !cls?.includes(LC.SEA) && !cls?.includes(LC.ROCK) &&
      !tile.terrain?.heights?.some(h => h <= PLATFORM_TOP)) return;
  const east = tile.originX ?? 0, north = tile.originY ?? 0;
  if (tile.zone === ZONE.MAINLAND && isShelteredSeaTile(east, north, size)) return;
  const rendered = coastForTile(tile);
  const coast = mesh && rendered?.shelfWaterline ? coastForTile(tile, { raw: true }) : rendered;
  if (!coast?.index) return;
  const { index, ox, oy } = coast;
  const edges = Array.from(index.edges(coastBox(ox, oy, size, VECTOR_RANGE))).flatMap(edge => {
    const dx = edge.bx - edge.x, dy = edge.by - edge.y, length = Math.hypot(dx, dy);
    if (!(length > 1e-6)) return [];
    return [{ x: edge.x - ox, y: edge.y - oy, bx: edge.bx - ox, by: edge.by - oy,
      ux: dx / length, uy: dy / length, length }];
  });
  if (!edges.length) return;

  const shelter = tile.zone === ZONE.MAINLAND && coastShelterForTile(east, north, size);
  const shapes = [], mappedRock = [];
  for (const area of tile.areas ?? []) {
    if (!area.rings?.length) continue;
    if (area.cls === AREA.BEACH || area.cls === AREA.SAND) shapes.push(shape(area.rings, SAND));
    else if (WATER_AREAS.has(area.cls) || BUILT_AREAS.has(area.cls)) shapes.push(shape(area.rings, PROTECTED));
    else if (area.cls === AREA.ROCK) {
      const rock = shape(area.rings, ROCK);
      if (rock) mappedRock.push(rock);
    }
  }
  for (const building of tile.buildings ?? []) {
    if (building.ring?.length) shapes.push(shape([building.ring, ...building.holes ?? []], PROTECTED));
  }
  for (const ring of PORT_BASINS[tile.zone] ?? []) shapes.push(shape([ring], PROTECTED, -east, -north));
  const nearby = shapes.filter(s => s && s.minX <= size && s.minY <= size && s.maxX >= 0 && s.maxY >= 0);
  const nearbyAt = substrateBins(nearby, size);
  let survey, hasRockCover, nearest, offshore;
  const cell = v => Math.max(0, Math.min(n - 1, Math.floor(v * n / size)));
  function substrate(x, y, useSurvey = true) {
    const value = cls?.[cell(y) * n + cell(x)];
    if (BUILT_COVER.has(value) || shelter && (shelter(east + x, north + y, true) ||
        value === LC.WATER && shelter(east + x, north + y, false))) return PROTECTED;
    let sand = false;
    for (const candidate of nearbyAt(x, y)) {
      if (!contains(candidate, x, y)) continue;
      if (candidate.type === PROTECTED) return PROTECTED;
      sand = true;
    }
    const surveyed = useSurvey ? (survey ??= coastalSurveyAt(tile))(x, y) : undefined;
    if (surveyed === 'engineered') return PROTECTED;
    return sand || surveyed === 'sand' ? SAND : ROCK;
  }
  function rockPad(x, y, height, land) {
    if (height > PLATFORM_TOP) return false;
    // Closed bare-rock polygons can describe detached stacks missing from
    // the directed coastline. Use their actual footprint, including holes.
    const mapped = mappedRock.some(rock => contains(rock, x, y));
    if (!land && mapped) {
      const reach = VECTOR_RANGE + footprint;
      offshore ??= shoreDistance(edges, size, reach);
      if (offshore(x, y) >= reach ** 2) return false;
    } else {
      if (height < 0 && !land) return false;
      // Landward we need local rock evidence. Seaward the directed coast
      // already identifies low, unprotected DEM ground as residual terrain.
      if (land && !mapped) {
        hasRockCover ??= rockCover(cls, n, size);
        if (!hasRockCover(x, y)) return false;
      }
      const reach = ROCK_PAD_REACH + footprint;
      nearest ??= shoreDistance(edges, size, reach);
      if (nearest(x, y) >= reach ** 2) return false;
    }
    return substrate(x, y) === ROCK;
  }
  return { edges, substrate, rockPad, shapes: nearby, precise: coast.precise, shelfWaterline: rendered.shelfWaterline,
    side: (x, y) => index.side(x + ox, y + oy),
    raster: size === tile.size && coast.raster || (samples => index.raster(coastBox(ox, oy, size), samples)) };
}

function clipLow(polygon, sample) {
  const [a, b, c] = polygon;
  const da = PLATFORM_TOP - sample(a[0], a[1]);
  const db = PLATFORM_TOP - sample(b[0], b[1]);
  const dc = PLATFORM_TOP - sample(c[0], c[1]);
  if (da >= 0 && db >= 0 && dc >= 0) return polygon;
  if (da < 0 && db < 0 && dc < 0) return EMPTY_SHAPES;
  const result = [];
  const depths = [da, db, dc];
  for (let i = 0, j = 2; i < 3; j = i++) {
    if ((depths[j] < 0) !== (depths[i] < 0)) {
      const t = depths[j] / (depths[j] - depths[i]);
      const start = polygon[j], end = polygon[i];
      result.push([start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]);
    }
    if (depths[i] >= 0) result.push(polygon[i]);
  }
  return result;
}

function clipDatum(polygon, x, y, grade, dx, dy) {
  const result = [];
  let a = polygon.at(-1), da = SHELF_DATUM - grade - (a[0] - x) * dx - (a[1] - y) * dy;
  for (const b of polygon) {
    const db = SHELF_DATUM - grade - (b[0] - x) * dx - (b[1] - y) * dy;
    if ((da < 0) !== (db < 0)) {
      const t = da / (da - db);
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    if (db >= 0) result.push(b);
    a = b;
    da = db;
  }
  return result;
}

function centre(polygon) {
  let x = 0, y = 0;
  for (const [px, py] of polygon) { x += px; y += py; }
  return [x / polygon.length, y / polygon.length];
}

// A beach area can extend seaward of the baked land. Use the marine cells
// as a second mask where the precise coastline and the beach disagree.
// The mask applies to sand. Rock ledges may deliberately cross the shore.
function sandLandMask(tile, size, cells, coast) {
  const { n, cls } = tile.landcover ?? {};
  if (!coast.precise || !(n > 1) || cls?.length !== n * n || !cls.includes(LC.SEA)) return;
  const step = size / n;
  const native = n === cells;
  return {
    native,
    isSea: (i, j) => cls[j * n + i] === LC.SEA,
    clip(polygon) {
      const bounds = [0, 1].map(axis => {
        const values = polygon.map(point => point[axis]);
        const lower = Math.max(0, Math.floor(Math.min(...values) / step));
        const upper = Math.min(n - 1, Math.ceil(Math.max(...values) / step) - 1);
        return [lower, upper];
      });
      const [[west, east], [south, north]] = bounds;
      let sea = false, dry = false;
      for (let j = south; j <= north && !(sea && dry); j++) {
        for (let i = west; i <= east && !(sea && dry); i++) {
          if (cls[j * n + i] === LC.SEA) sea = true;
          else dry = true;
        }
      }
      if (!sea) return [polygon];
      if (!dry) return EMPTY_SHAPES;

      let parts = [polygon];
      // Lower terrain LODs can cover several landcover cells in one face.
      // Split only at the raster borders crossed by this sand polygon.
      for (let axis = 0; axis < 2; axis++) {
        const [first, last] = bounds[axis];
        for (let line = first + 1; line <= last; line++) {
          const value = line * step;
          const edge = axis === 0 ? { x: value, y: 0, ux: 0, uy: 1 } : { x: 0, y: value, ux: 1, uy: 0 };
          parts = parts.flatMap(part => splitShorePolygon(part, edge));
        }
      }
      return parts.filter(part => {
        const [x, y] = centre(part);
        const i = Math.min(n - 1, Math.max(0, Math.floor(x / step)));
        const j = Math.min(n - 1, Math.max(0, Math.floor(y / step)));
        return cls[j * n + i] !== LC.SEA;
      });
    },
  };
}

function distanceSq(edge, x, y) {
  const dx = x - edge.x, dy = y - edge.y;
  const along = Math.max(0, Math.min(edge.length, dx * edge.ux + dy * edge.uy));
  return (dx - along * edge.ux) ** 2 + (dy - along * edge.uy) ** 2;
}

function shoreDistance(edges, size, reach) {
  const width = 32, stride = Math.ceil(size / width);
  const bins = new Array(stride ** 2);
  const bin = value => Math.max(0, Math.min(stride - 1, Math.floor(value / width)));
  for (const edge of edges) {
    const minX = Math.min(edge.x, edge.bx) - reach, maxX = Math.max(edge.x, edge.bx) + reach;
    const minY = Math.min(edge.y, edge.by) - reach, maxY = Math.max(edge.y, edge.by) + reach;
    if (maxX < 0 || maxY < 0 || minX > size || minY > size) continue;
    for (let j = bin(minY); j <= bin(maxY); j++) for (let i = bin(minX); i <= bin(maxX); i++) {
      (bins[j * stride + i] ??= []).push(edge);
    }
  }
  return (x, y) => {
    const nearby = bins[bin(y) * stride + bin(x)];
    let nearest = reach ** 2;
    for (const edge of nearby ?? []) nearest = Math.min(nearest, distanceSq(edge, x, y));
    return nearest;
  };
}

/** Grid of coast-influenced cells, using the same centres as the vector raster. */
export function coastalCells(edges, cells, step) {
  const mask = new Uint8Array(cells ** 2);
  const radius = VECTOR_RANGE, radiusSq = radius ** 2;
  for (const edge of edges) {
    const minY = Math.max(0, Math.ceil((Math.min(edge.y, edge.by) - radius) / step - 0.5));
    const maxY = Math.min(cells - 1, Math.floor((Math.max(edge.y, edge.by) + radius) / step - 0.5));
    const dx = -edge.uy * radius, dy = edge.ux * radius;
    const xs = [edge.x + dx, edge.bx + dx, edge.bx - dx, edge.x - dx];
    const ys = [edge.y + dy, edge.by + dy, edge.by - dy, edge.y - dy];
    for (let j = minY; j <= maxY; j++) {
      const y = (j + 0.5) * step;
      let left = Infinity, right = -Infinity;
      const first = radiusSq - (y - edge.y) ** 2;
      if (first >= 0) {
        const half = Math.sqrt(first);
        left = edge.x - half;
        right = edge.x + half;
      }
      const last = radiusSq - (y - edge.by) ** 2;
      if (last >= 0) {
        const half = Math.sqrt(last);
        left = Math.min(left, edge.bx - half);
        right = Math.max(right, edge.bx + half);
      }
      // The segment and its round end caps form one convex span per row.
      for (let a = 0, b = 3; a < 4; b = a++) {
        if (ys[a] === ys[b] || y < Math.min(ys[a], ys[b]) || y > Math.max(ys[a], ys[b])) continue;
        const x = xs[a] + (xs[b] - xs[a]) * (y - ys[a]) / (ys[b] - ys[a]);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
      const start = Math.max(0, Math.ceil(left / step - 0.5 - 1e-10));
      const end = Math.min(cells - 1, Math.floor(right / step - 0.5 + 1e-10));
      if (start <= end) mask.fill(1, j * cells + start, j * cells + end + 1);
    }
  }
  return mask;
}

/** Clip unresolved render terrain to the directed coast without changing decoded tiles. */
export function buildCoastalPlatforms(tile, size, cells, sample) {
  if ((tile.level ?? 0) > 1 || !tile.terrain?.heights?.some(h => Number.isFinite(h) && h <= LOW_COAST)) return [];
  const coast = coastalPlatform(tile, size, 0, true);
  if (!coast) return [];
  const sandLand = sandLandMask(tile, size, cells, coast);
  const step = size / cells;
  const east = tile.originX ?? 0, north = tile.originY ?? 0;
  const rockStyle = platformRockStyle(tile, size);
  const nodes = tile.terrain.heights.length === (cells + 1) ** 2 ? tile.terrain.heights : undefined;
  const nodeHeight = (i, j) => nodes ? nodes[j * (cells + 1) + i] : sample(i * step, j * step);
  const bin = v => Math.min(cells - 1, Math.max(0, Math.floor(v / step)));
  const candidates = coastalCells(coast.edges, cells, step), boundaries = new Map(), eroded = new Map();
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    if (nodeHeight(i, j) > 0.91 && nodeHeight(i + 1, j) > 0.91 &&
        nodeHeight(i, j + 1) > 0.91 && nodeHeight(i + 1, j + 1) > 0.91) candidates[j * cells + i] = 0;
  }
  function addBoundary(edge, x0, y0, x1, y1) {
    if (x0 > size || y0 > size || x1 < 0 || y1 < 0) return;
    for (let j = bin(y0); j <= bin(y1); j++) for (let i = bin(x0); i <= bin(x1); i++) {
      const key = j * cells + i;
      if (!candidates[key]) continue;
      if (!boundaries.has(key)) boundaries.set(key, []);
      boundaries.get(key).push(edge);
    }
  }
  function addLine(x, y, bx, by) {
    const length = Math.hypot(bx - x, by - y);
    if (length > 1e-6) addBoundary({ x, y, ux: (bx - x) / length, uy: (by - y) / length },
      Math.min(x, bx), Math.min(y, by), Math.max(x, bx), Math.max(y, by));
  }
  for (const edge of coast.edges) {
    const margin = MAX_LANDWARD_EROSION;
    const x0 = Math.min(edge.x, edge.bx) - margin, y0 = Math.min(edge.y, edge.by) - margin;
    const x1 = Math.max(edge.x, edge.bx) + margin, y1 = Math.max(edge.y, edge.by) + margin;
    if (x1 < 0 || y1 < 0 || x0 > size || y0 > size) continue;
    const worn = erodedEdge(edge, east, north);
    for (let j = bin(y0); j <= bin(y1); j++) for (let i = bin(x0); i <= bin(x1); i++) {
      const key = j * cells + i;
      if (!candidates[key]) continue;
      const reach = margin + Math.SQRT1_2 * step;
      if (distanceSq(edge, (i + 0.5) * step, (j + 0.5) * step) > reach ** 2) continue;
      if (!eroded.has(key)) eroded.set(key, []);
      eroded.get(key).push(worn);
    }
    // Keep the vector boundary for mapped beach pieces and the irregular
    // ledge boundary for rock pieces. Both share the original OSM junctions.
    addBoundary(edge, x0 + margin, y0 + margin, x1 - margin, y1 - margin);
    for (let i = 1; i < worn.points.length; i++) {
      const [x, y] = worn.points[i - 1], [bx, by] = worn.points[i];
      if (worn.offsets[i - 1] || worn.offsets[i]) addLine(x, y, bx, by);
    }
  }
  for (const { rings, dx, dy } of coast.shapes) {
    for (const ring of rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const x = ring[j] + dx, y = ring[j + 1] + dy, bx = ring[i] + dx, by = ring[i + 1] + dy;
      addLine(x, y, bx, by);
    }
  }
  const sides = coast.raster(cells), batch = new MeshBatch(tile);
  const dryRise = shoreDistance(coast.edges, size, 14);
  const waterline = coast.shelfWaterline ? platformWaterline(tile, size) : undefined;
  const datum = waterline && (nodes ? waterline.node : (i, j) => waterline(i * step, j * step));
  const flatVertices = [];
  function terraceHeight(x, y, base, type, lowering = 0) {
    const sand = type === SAND;
    let relief = platformHeight(east + x, north + y, sand);
    if (!sand) {
      const ledge = 0.30 + 0.23 * (relief - 0.30);
      relief = ledge + (relief - ledge) * smoothstep(0, 14 ** 2, dryRise(x, y));
    }
    if (!lowering) return Math.min(PLATFORM_TOP, Math.max(base, relief));
    const grade = relief * Math.max(0, 1 - lowering / SHELF_DATUM);
    return Math.min(PLATFORM_TOP, base > LOW_COAST ? Math.max(base, grade) : grade);
  }
  function flatVertex(mesh, i, j, type) {
    const stride = cells + 1, index = j * stride + i;
    const cache = flatVertices[type] ??= new Uint32Array(stride ** 2);
    if (cache[index]) return cache[index] - 1;
    const x = i * step, y = j * step;
    const height = terraceHeight(x, y, 0, type);
    const dx = (terraceHeight(x + 0.75, y, 0, type) - height) / 0.75;
    const dy = (terraceHeight(x, y + 0.75, 0, type) - height) / 0.75;
    const scale = 1 / Math.hypot(dx, 1, dy);
    const vertex = mesh.vertex(x, y, height, -dx * scale, scale, dy * scale, 0, 0, type === SAND ? SAND : rockStyle, 0);
    cache[index] = vertex + 1;
    return vertex;
  }
  function emit(polygon, type, cellX, cellY, grade, dx, dy) {
    const positions = polygon.map(([x, y]) => [x, y, terraceHeight(x, y, sample(x, y), type,
      grade + (x - cellX) * dx + (y - cellY) * dy)]);
    const mesh = batch.get(PLATFORM_KEY);
    const [a] = positions;
    for (let i = 2; i < positions.length; i++) {
      const b = positions[i - 1], c = positions[i];
      const ux = b[0] - a[0], uy = b[2] - a[2], uz = a[1] - b[1];
      const vx = c[0] - a[0], vy = c[2] - a[2], vz = a[1] - c[1];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (ny <= 1e-7) continue;
      const inverse = 1 / Math.hypot(nx, ny, nz);
      const vertex = ([x, y, h]) =>
        mesh.vertex(x, y, h, nx * inverse, ny * inverse, nz * inverse, 0, 0, type === SAND ? SAND : rockStyle, 0);
      mesh.triangle(vertex(a), vertex(b), vertex(c));
    }
  }
  for (let key = candidates.indexOf(1); key >= 0; key = candidates.indexOf(1, key + 1)) {
    const land = (typeof sides === 'number' ? sides : sides[key]) === COAST_LAND;
    const worn = eroded.get(key);
    if (!land && !worn) continue;
    const edges = boundaries.get(key);
    const i = key % cells, j = Math.floor(key / cells);
    const x = i * step, y = j * step;
    const swHeight = nodeHeight(i, j), seHeight = nodeHeight(i + 1, j);
    const nwHeight = nodeHeight(i, j + 1), neHeight = nodeHeight(i + 1, j + 1);
    const interior = !edges && !worn;
    const core = interior ? coast.substrate(x + step / 2, y + step / 2) : undefined;
    if (core === PROTECTED) continue;
    const seaSand = sandLand?.native && sandLand.isSea(i, j);
    if (core === SAND && seaSand) continue;
    const supports = (!nodes || Math.min(swHeight, seHeight, nwHeight, neHeight) <= LOW_COAST) && datum;
    const dsw = supports ? supports(i, j) : 0, dse = supports ? supports(i + 1, j) : 0;
    const dnw = supports ? supports(i, j + 1) : 0, dne = supports ? supports(i + 1, j + 1) : 0;
    if (interior && !(core === SAND && sandLand && !sandLand.native) &&
        Math.max(dsw, dse, dnw, dne) === 0 && Math.max(swHeight, seHeight, nwHeight, neHeight) <= 0.3) {
      const mesh = batch.get(PLATFORM_KEY);
      const sw = flatVertex(mesh, i, j, core), se = flatVertex(mesh, i + 1, j, core);
      const nw = flatVertex(mesh, i, j + 1, core), ne = flatVertex(mesh, i + 1, j + 1, core);
      mesh.triangle(sw, se, nw);
      mesh.triangle(se, ne, nw);
      continue;
    }
    if (interior && Math.min(dsw, dse, dnw, dne) > SHELF_DATUM) continue;
    const sw = [x, y], se = [x + step, y], nw = [x, y + step], ne = [x + step, y + step];
    for (let half = 0; half < 2; half++) {
      const triangle = half ? [se, ne, nw] : [sw, se, nw];
      const grade = half ? dse + dnw - dne : dsw;
      const dx = (half ? dne - dnw : dse - dsw) / step;
      const dy = (half ? dne - dse : dnw - dsw) / step;
      const min = half ? Math.min(dse, dne, dnw) : Math.min(dsw, dse, dnw);
      const max = half ? Math.max(dse, dne, dnw) : Math.max(dsw, dse, dnw);
      const lower = clipLow(triangle, sample);
      if (lower.length < 3) continue;
      let parts = [lower];
      for (const edge of edges ?? []) parts = parts.flatMap(polygon => splitShorePolygon(polygon, edge));
      for (const polygon of parts) {
        let type = core, exposed = land;
        if (!interior) {
          const [px, py] = centre(polygon);
          type = coast.substrate(px, py);
          if (worn) {
            const mappedLand = coast.side(px, py) === COAST_LAND;
            exposed = type === ROCK ? erodedSide(worn, px, py, mappedLand) : mappedLand;
          }
        }
        if (type === PROTECTED || type === SAND && seaSand) continue;
        if (!exposed) continue;
        if (min <= SHELF_DATUM) {
          const dry = max > SHELF_DATUM ? clipDatum(polygon, x, y, grade, dx, dy) : polygon;
          if (dry.length < 3) continue;
          if (type === SAND) {
            const exposed = sandLand && !sandLand.native ? sandLand.clip(dry) : [dry];
            for (const part of exposed) emit(part, type, x, y, 0, 0, 0);
          } else emit(dry, type, x, y, grade, dx, dy);
        }
      }
    }
  }
  return batch.finish();
}

const implicitSea = new Uint8Array([LC.SEA]);

/** Recover low vector-land slivers in tiles omitted as open sea by older bakes. */
export function buildImplicitPlatform(payload) {
  const { zone, level, x, y } = payload;
  if (!payload.sea || (level !== 0 && level !== 1)) return;
  const size = TILE_SIZE[level], originX = x * size, originY = y * size;
  const tile = { zone, level, originX, originY, size };
  const coast = coastForTile(tile);
  if (!coast?.index.edges(coastBox(originX, originY, size)).size) return;
  tile.landcover = { n: 1, cls: implicitSea };
  tile.terrain = { n: 2, heights: new Float32Array(4) };
  return buildCoastalPlatforms(tile, size, size / (level === 0 ? 8 : 16), () => 0)[0];
}
