import { TILE_SIZE } from '../../shared/enums.js';
import { ZONES, l2CellOf, project, unproject, zoneForLonLat } from '../../shared/geo.js';
import { bounds, normalizeRings, pointInPolygon, polygonMetrics, splitPolygonRings } from '../bake/geometry.js';

const UTM = { 5014: 25, 5015: 26, 5016: 28, 32625: 25, 32626: 26, 32628: 28, 32629: 29 };
const EQUATOR_NORTHING = project(0, ZONES[0].lon0, 0)[1];

export function toLonLat(crs, x, y) {
  if (crs === 4326 || crs === 4258) return [x, y];
  if (crs === 3763) return unproject(0, x, y);
  if (crs === 3857) return [x / 6378137 * 180 / Math.PI, Math.atan(Math.sinh(y / 6378137)) * 180 / Math.PI];
  const utmZone = UTM[crs];
  if (!utmZone) throw new Error(`Unsupported EPSG:${crs}; supply a WGS84 GeoJSON export`);
  // Translate the project's GRS80 TM onto the UTM origin, meridian and scale.
  const [lon, lat] = unproject(0, (x - 500000) / 0.9996, y / 0.9996 + EQUATOR_NORTHING);
  return [lon - ZONES[0].lon0 + utmZone * 6 - 183, lat];
}

function geographic(crs, point) {
  if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
    throw new Error('Invalid vector coordinate');
  }
  const [lon, lat] = toLonLat(crs, point[0], point[1]);
  if (lon < -180 || lon > 180 || lat <= -90 || lat >= 90 || !Number.isFinite(lon + lat)) {
    throw new Error(`Coordinate is outside EPSG:${crs}`);
  }
  return [lon, lat];
}

export function projectPoint(crs, coordinate) {
  const [lon, lat] = geographic(crs, coordinate);
  const zone = zoneForLonLat(lon);
  return { zone, xy: crs === 3763 && zone === 0 ? coordinate.slice(0, 2) : project(zone, lon, lat) };
}

export function* projectPolygons(geometry, crs) {
  if (!['Polygon', 'MultiPolygon'].includes(geometry?.type)) return;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const raw of polygons) {
    if (!raw[0]?.length) continue;
    const { zone } = projectPoint(crs, raw[0][0]);
    const projected = crs === 3763 && zone === 0 ? raw
      : raw.map(ring => ring.map(point => project(zone, ...geographic(crs, point))));
    const rings = normalizeRings(projected);
    if (!rings.length) continue;
    const { area } = polygonMetrics(rings);
    if (area > 0) yield { zone, rings, area, box: bounds(rings[0]) };
  }
}

export function* cellsForBox(zone, { minX, minY, maxX, maxY }) {
  const [x0, y0] = l2CellOf(minX, minY);
  const [x1, y1] = l2CellOf(maxX, maxY);
  for (let by = y0; by <= y1; by++) {
    for (let bx = x0; bx <= x1; bx++) yield { zone, bx, by };
  }
}

export function cellKey({ zone, bx, by }) {
  return `${zone}/${bx}_${by}`;
}

export function originOf({ bx, by }) {
  return [bx * TILE_SIZE[2], by * TILE_SIZE[2]];
}

export function buildingShells(raw) {
  return splitPolygonRings(raw).map(rings => ({ rings, ...polygonMetrics(rings), box: bounds(rings[0]) }))
    .filter(shell => shell.area > 0);
}

export function interiorPoint({ rings, centroid, box }) {
  if (pointInPolygon(rings, ...centroid)) return centroid;
  // Every interval between vertex northings has an invariant crossing order in a valid polygon.
  const candidates = new Set([centroid[1], (box.minY + box.maxY) / 2]);
  const ys = [...new Set(rings.flatMap(ring => ring.map(point => point[1])))].sort((a, b) => a - b);
  for (let i = 1; i < ys.length; i++) candidates.add((ys[i - 1] + ys[i]) / 2);
  for (const y of candidates) {
    const crossings = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, ay] = ring[j], [bx, by] = ring[i];
        if ((ay > y) !== (by > y)) crossings.push(ax + (y - ay) * (bx - ax) / (by - ay));
      }
    }
    crossings.sort((a, b) => a - b);
    let bestWidth = 0, bestX;
    for (let i = 1; i < crossings.length; i += 2) {
      const width = crossings[i] - crossings[i - 1];
      if (width > bestWidth) {
        bestWidth = width;
        bestX = crossings[i - 1] + width / 2;
      }
    }
    if (bestWidth && pointInPolygon(rings, bestX, y)) return [bestX, y];
  }
  return null;
}

export function findPolygon(index, xy) {
  let best;
  if (!xy) return best;
  for (const entry of index.search({ minX: xy[0], maxX: xy[0], minY: xy[1], maxY: xy[1] })) {
    if (pointInPolygon(entry.rings, ...xy) &&
        (!best || entry.area < best.area || (entry.area === best.area && entry.key < best.key))) best = entry;
  }
  return best;
}
