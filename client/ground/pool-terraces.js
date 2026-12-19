import { AREA } from '../../shared/enums.js';
import { triangulateRings } from './polygons.js';
import { SHORE_FACE_SIZE } from './waterfront-collision.js';
import { ringBounds } from './water-footprint.js';

const EPS = 1e-8;
const CLEARANCE = 0.02;
const MIN_RELIEF = 0.05;
const FLAT_RANGE = 0.30;

const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

function interpolate(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function area2(polygon) {
  let twiceArea = 0;
  for (let i = 2; i < polygon.length; i++) twiceArea += cross(polygon[0], polygon[i - 1], polygon[i]);
  return twiceArea;
}

// Partition a convex facet without changing the grade of the dry pieces.
function partition(polygon, edge, ceiling, outside) {
  const inside = [];
  if (!polygon.length) return inside;
  let a = polygon[polygon.length - 1], da = edge ? cross(edge.a, edge.b, a) : a[2] - ceiling;
  for (let i = 0; i < polygon.length; i++) {
    const b = polygon[i], db = edge ? cross(edge.a, edge.b, b) : b[2] - ceiling;
    if (da > EPS && db < -EPS || da < -EPS && db > EPS) {
      const point = interpolate(a, b, da / (da - db));
      inside.push(point);
      outside?.push(point);
    }
    if (db >= -EPS) inside.push(b);
    if (db <= EPS) outside?.push(b);
    a = b;
    da = db;
  }
  return inside;
}

function clipToTriangle(polygon, edges, outside) {
  for (const edge of edges) {
    const dry = outside && [];
    polygon = partition(polygon, edge, 0, dry);
    if (dry && area2(dry) > EPS) outside.push(dry);
    if (area2(polygon) <= EPS) return [];
  }
  return polygon;
}

function poolTriangles(points, indices) {
  const boundaries = new Map(), triangles = [];
  for (let i = 0; i < indices.length; i += 3) {
    const edges = [];
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j], b = indices[i + (j + 1) % 3];
      const key = a < b ? `${a}/${b}` : `${b}/${a}`;
      const edge = { a: points[a], b: points[b], rim: true };
      if (boundaries.has(key)) {
        boundaries.get(key).rim = edge.rim = false;
      } else boundaries.set(key, edge);
      edges.push(edge);
    }
    triangles.push(edges);
  }
  return triangles;
}

function pointInRing(ring, p) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ay = ring[j + 1], by = ring[i + 1], y = p[1];
    if ((ay > y) !== (by > y) && p[0] < ring[j] + (ring[i] - ring[j]) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

function ringCrossesPool(ring, triangles) {
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = [ring[j], ring[j + 1]], b = [ring[i], ring[i + 1]];
    for (const edges of triangles) {
      let start = 0, end = 1;
      for (const edge of edges) {
        const da = cross(edge.a, edge.b, a), db = cross(edge.a, edge.b, b);
        if (da <= EPS && db <= EPS) {
          start = 1;
          break;
        }
        if (da <= EPS) start = Math.max(start, da / (da - db));
        if (db <= EPS) end = Math.min(end, da / (da - db));
      }
      if (end - start > EPS) return true;
    }
  }
  return false;
}

function buildingContainsPool(building, points, triangles) {
  const { ring, holes = [] } = building;
  return ring?.length >= 6 &&
    points.every(p => pointInRing(ring, p) && !holes.some(hole => pointInRing(hole, p))) &&
    !ringCrossesPool(ring, triangles) && !holes.some(hole => ringCrossesPool(hole, triangles) ||
      // A building courtyard entirely inside the water can also share its edge.
      triangles.some(edges => edges.every(edge => cross(edge.a, edge.b, hole) >= -EPS)));
}

function mayCoverPool(ring, { west, east, south, north }) {
  if (!ring || ring.length < 6 || ring.length % 2 !== 0) return false;
  let edges = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const x = ring[i], y = ring[i + 1];
    if (x <= west) edges |= 1;
    if (x >= east) edges |= 2;
    if (y <= south) edges |= 4;
    if (y >= north) edges |= 8;
  }
  return edges === 15 && ring.every(Number.isFinite);
}

function tileBorder(a, b, size) {
  if (Math.abs(a[0] - b[0]) <= EPS && (Math.abs(a[0]) <= EPS || Math.abs(a[0] - size) <= EPS)) return 1;
  if (Math.abs(a[1] - b[1]) <= EPS && (Math.abs(a[1]) <= EPS || Math.abs(a[1] - size) <= EPS)) return 2;
  return 0;
}

function waterLevel(area, low, high, seam) {
  if (high - low < FLAT_RANGE) {
    const baked = Number.isFinite(area.z) ? area.z : (low + high) * 0.5;
    if (Number.isFinite(seam)) return Math.max(baked - 0.04, Math.min(baked + 0.04, seam));
    return Math.max(baked, Math.min(baked + 0.04, high + CLEARANCE));
  }
  return Number.isFinite(seam) ? seam : high - 0.15;
}

function regularFacets(key, cells, step, sample, shore) {
  const x = key % cells * step, y = Math.floor(key / cells) * step;
  const floor = shore?.floorCells.has(key);
  const [sw, se, nw, ne] = floor ? shore.floorCorners(key)
    : [[x, y, sample(x, y)], [x + step, y, sample(x + step, y)],
      [x, y + step, sample(x, y + step)], [x + step, y + step, sample(x + step, y + step)]];
  const n = cells + 1, index = Math.floor(key / cells) * n + key % cells;
  const lower = [sw, se, nw], upper = [se, ne, nw];
  // Floor corners also use the shared grid normals in the source mesh.
  return [
    { wet: false, polygon: lower, grid: [index, index + 1, index + n], source: lower },
    { wet: false, polygon: upper, grid: [index + 1, index + n + 1, index + n], source: upper },
  ];
}

function terrainFacets(key, cells, step, sample, shore) {
  const patch = shore?.patches.get(key);
  if (!patch) return regularFacets(key, cells, step, sample, shore);
  const facets = [], { faces } = shore;
  const point = i => [faces[i], faces[i + 1], faces[i + 2]];
  for (let i = patch.start; i < patch.end; i += SHORE_FACE_SIZE) {
    facets.push({ wet: Boolean(faces[i]), polygon: [point(i + 1), point(i + 4), point(i + 7)] });
  }
  return facets;
}

/** Lower finite convex footprints, retaining the original dry facet planes. */
export function cutTerrainTerraces(cuts, cells, size, sample, shore) {
  const result = new Map(), step = size / cells;
  const cell = value => Math.max(0, Math.min(cells - 1, Math.floor(value / step)));
  for (const { ring, ceiling } of cuts) {
    const edges = ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length] }));
    const x = ring.map(p => p[0]), y = ring.map(p => p[1]);
    for (let j = cell(Math.min(...y)); j <= cell(Math.max(...y)); j++) {
      for (let i = cell(Math.min(...x)); i <= cell(Math.max(...x)); i++) {
        const key = j * cells + i;
        const source = result.get(key) ?? terrainFacets(key, cells, step, sample, shore);
        const facets = [];
        let changed = false;
        for (const facet of source) {
          if (facet.lowered || !clipToTriangle(facet.polygon, edges).some(p => p[2] > ceiling + EPS)) {
            facets.push(facet);
            continue;
          }
          const dry = [], inside = clipToTriangle(facet.polygon, edges, dry);
          for (const piece of dry) facets.push({ ...facet, polygon: piece });
          facets.push({ wet: facet.wet, lowered: true, polygon: inside.map(([x, y, h]) => [x, y, Math.min(ceiling, h)]) });
          changed = true;
        }
        if (changed) result.set(key, facets);
      }
    }
  }
  return result.size ? result : undefined;
}

function lowerFacets(facets, water, ceiling) {
  const result = [];
  let changed = false;
  for (const facet of facets) {
    const { polygon, wet } = facet;
    if (polygon.every(p => p[2] <= ceiling + EPS)) {
      result.push(facet);
      continue;
    }
    const inside = clipToTriangle(polygon, water);
    if (!inside.some(p => p[2] > ceiling + EPS)) {
      result.push(facet);
      continue;
    }
    const above = partition(inside, undefined, ceiling);
    const remaining = area2(polygon) - area2(above);
    if (area2(above) <= EPS) {
      result.push(facet);
      continue;
    }
    changed = true;
    if (remaining > EPS) {
      // The dry patch uses only original vertices and vertices of the cut.
      // Extending a cutter edge across the facet would split dry tile skirts.
      const xy = ring => ring.flatMap(([x, y]) => [x, y]);
      const { points, indices } = triangulateRings([xy(polygon), xy(above)]);
      const vertices = points.map(([x, y]) => polygon.find(p => p[0] === x && p[1] === y) ??
        above.find(p => p[0] === x && p[1] === y));
      const dry = [];
      for (let i = 0; i < indices.length; i += 3) dry.push(indices.slice(i, i + 3).map(index => vertices[index]));
      if (Math.abs(dry.reduce((sum, triangle) => sum + area2(triangle), 0) - remaining) > EPS) {
        // A grazing cut can be too small to assemble a stable boundary.
        // Half-plane partition still preserves the original surface plane.
        dry.length = 0;
        const kept = clipToTriangle(polygon, water, dry), below = [];
        partition(kept, undefined, ceiling, below);
        if (area2(below) > EPS) dry.push(below);
      }
      for (const piece of dry) result.push({ ...facet, polygon: piece });
    }
    result.push({ wet, lowered: true, polygon: above.map(([x, y]) => [x, y, ceiling]) });
  }
  return changed ? result : facets;
}

// Every point of a terrain facet lies within the heights of its vertices.
// Prove low relief using just the grid nodes or existing shore patches.
function boundedRelief(tile, bounds, cells, step, sample, shore, cell) {
  const west = cell(bounds.west), east = cell(bounds.east), south = cell(bounds.south), north = cell(bounds.north);
  const heights = tile.terrain?.heights, n = cells + 1;
  let low = Infinity, high = -Infinity;
  const record = height => {
    low = Math.min(low, height);
    high = Math.max(high, height);
  };
  for (let j = south; j <= north + 1; j++) for (let i = west; i <= east + 1; i++) {
    const index = j * n + i;
    record(shore?.floors.get(index) ?? (heights?.length === n * n ? heights[index] : sample(i * step, j * step)));
    if (!(high - low <= MIN_RELIEF)) return;
  }
  if (shore) for (let j = south; j <= north; j++) for (let i = west; i <= east; i++) {
    const key = j * cells + i, patch = shore.patches.get(key);
    if (patch) {
      for (let p = patch.start; p < patch.end; p += SHORE_FACE_SIZE) {
        record(shore.faces[p + 3]);
        record(shore.faces[p + 6]);
        record(shore.faces[p + 9]);
        if (!(high - low <= MIN_RELIEF)) return;
      }
    } else if (shore.floorCells.has(key)) {
      for (const point of shore.floorCorners(key)) record(point[2]);
      if (!(high - low <= MIN_RELIEF)) return;
    }
  }
  return { low, high };
}

export function poolTerraces(tile, cells, size, sample, shore, firstPool = 0) {
  let pools, patches;
  const step = size / cells;
  const cell = value => Math.max(0, Math.min(cells - 1, Math.floor(value / step)));
  const areas = tile.areas ?? [], buildings = tile.buildings;
  for (let i = firstPool; i < areas.length; i++) {
    const area = areas[i];
    if (area.cls !== AREA.SWIMMING_POOL) continue;
    const bounds = ringBounds(area.rings);
    if (!bounds) continue;
    let possibleRoofs;
    for (let j = 0; j < (buildings?.length ?? 0); j++) {
      const building = buildings[j];
      if (mayCoverPool(building.ring, bounds)) (possibleRoofs ??= []).push(building);
    }
    const clipped = bounds.west <= EPS || bounds.south <= EPS || bounds.east >= size - EPS || bounds.north >= size - EPS;
    const flat = boundedRelief(tile, bounds, cells, step, sample, shore, cell);
    if (flat && !clipped && !possibleRoofs && (!Number.isFinite(area.z) || area.z - flat.low <= 0.08)) {
      (pools ??= new Map()).set(area, { min: flat.low, max: flat.high, level: waterLevel(area, flat.low, flat.high), rim: [] });
      continue;
    }
    const { points, indices } = triangulateRings(area.rings);
    if (!indices.length) continue;
    const triangles = poolTriangles(points, indices);
    let roof = false;
    if (possibleRoofs) for (const building of possibleRoofs) {
      if (buildingContainsPool(building, points, triangles)) {
        roof = true;
        break;
      }
    }
    if (roof) {
      (pools ??= new Map()).set(area, { roof: true, points, indices });
      continue;
    }
    const rim = [], work = [];
    let low = Infinity, high = -Infinity, seamLow = Infinity, seamHigh = -Infinity, corner = -Infinity;
    const facetsByCell = new Map();
    for (const edges of triangles) {
      const a = edges[0].a, b = edges[1].a, c = edges[2].a;
      const west = cell(Math.min(a[0], b[0], c[0])), east = cell(Math.max(a[0], b[0], c[0]));
      const south = cell(Math.min(a[1], b[1], c[1])), north = cell(Math.max(a[1], b[1], c[1]));
      for (let j = south; j <= north; j++) for (let i = west; i <= east; i++) {
        const key = j * cells + i;
        let facets = facetsByCell.get(key);
        if (!facets) {
          facets = terrainFacets(key, cells, step, sample, shore);
          facetsByCell.set(key, facets);
        }
        let maximum = -Infinity;
        for (const { polygon } of facets) {
          const inside = clipToTriangle(polygon, edges);
          for (let k = 0, last = inside.length - 1; k < inside.length; last = k++) {
            const a = inside[last], b = inside[k];
            low = Math.min(low, b[2]);
            high = Math.max(high, b[2]);
            maximum = Math.max(maximum, b[2]);
            if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= EPS) continue;
            let onRim = false;
            for (const edge of edges) {
              if (edge.rim && Math.abs(cross(edge.a, edge.b, a)) <= EPS && Math.abs(cross(edge.a, edge.b, b)) <= EPS) {
                onRim = true;
                break;
              }
            }
            if (!onRim) continue;
            const border = tileBorder(a, b, size);
            if (border) {
              seamLow = Math.min(seamLow, a[2], b[2]);
              seamHigh = Math.max(seamHigh, a[2], b[2]);
              if ((a[0] <= EPS || a[0] >= size - EPS) && (a[1] <= EPS || a[1] >= size - EPS)) corner = Math.max(corner, a[2]);
              if ((b[0] <= EPS || b[0] >= size - EPS) && (b[1] <= EPS || b[1] >= size - EPS)) corner = Math.max(corner, b[2]);
            }
            rim.push({ a, b, border });
          }
        }
        if (maximum > -Infinity) work.push({ key, edges, maximum });
      }
    }
    if (low === Infinity) continue;
    const seam = Number.isFinite(corner) ? corner : (seamLow + seamHigh) * 0.5;
    const level = waterLevel(area, low, high, seam);
    const terrace = { points, indices, min: low, max: high, level, rim,
      clippedLevel: Number.isFinite(seam) && Math.abs(seam - level) > EPS };
    (pools ??= new Map()).set(area, terrace);
    if (high - low <= MIN_RELIEF + EPS) continue;
    const ceiling = level - CLEARANCE;
    for (const { key, edges, maximum } of work) {
      if (maximum <= ceiling + EPS) continue;
      const source = patches?.get(key) ?? facetsByCell.get(key);
      const result = lowerFacets(source, edges, ceiling);
      if (result === source) continue;
      terrace.cut = true;
      (patches ??= new Map()).set(key, result);
    }
  }
  if (pools) return { pools, patches };
}

export function writePoolWalls(writer, { level, rim, clippedLevel }, style) {
  function wall(a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const length = Math.hypot(dx, dy), inward = (a[2] + b[2]) * 0.5 > level;
    const direction = inward ? -1 : 1;
    const vertex = (p, h) => writer.vertex(p[0], p[1], h, dy / length * direction, 0,
      dx / length * direction, 0, 0, style);
    const aWater = vertex(a, level), bWater = vertex(b, level);
    const aGround = vertex(a, a[2] - (inward ? 0 : CLEARANCE));
    const bGround = vertex(b, b[2] - (inward ? 0 : CLEARANCE));
    if (!inward || a[2] > level + EPS) writer.triangle(aWater, aGround, bWater);
    if (!inward || b[2] > level + EPS) writer.triangle(bWater, aGround, bGround);
  }
  for (const { a, b, border } of rim) {
    // A flat fragment may have a baked datum outside the shared level's
    // tolerance. Close that fragment's own edge at the retained height.
    if (border && !clippedLevel) continue;
    const da = a[2] - level, db = b[2] - level;
    if (da * db < 0) {
      const crossing = interpolate(a, b, da / (da - db));
      wall(a, crossing);
      wall(crossing, b);
    } else wall(a, b);
  }
}
