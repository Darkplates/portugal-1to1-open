import { AREA, LC } from '../../shared/enums.js';
import { isReplacedLake, lakesForTile, lakeShoreDistance } from '../ocean/lake-mesh.js';
import { lakeShoreRegime } from '../ocean/lake-shores.js';
import { ESTUARY_AREAS } from '../ocean/regions.js';
import { isLakeProfile, isReservoirFeature, waterProfileForFeature } from '../ocean/water-optics.js';
import { smoothstep } from './noise.js';
import { contains, ringBounds } from './water-footprint.js';

export function isInlandLake(area) {
  return area.cls === AREA.WATER && !ESTUARY_AREAS.has(area.id) &&
    (isReservoirFeature(area) || isLakeProfile(waterProfileForFeature(area)));
}

function signedHeight(regime, level) {
  const height = regime.fullSupply === undefined ? regime.maxFreeboard : Math.max(0, regime.fullSupply - level);
  return regime.soil === 'schist' ? -height : height;
}

function localShore(tile, lakes, size, feather) {
  const shores = [];
  for (const area of tile.areas ?? []) {
    if (!isInlandLake(area) || !Number.isFinite(area.z) || isReplacedLake(area, lakes)) continue;
    const regime = lakeShoreRegime(area);
    if (!regime) continue;
    const bounds = area.rings?.every(Boolean) && ringBounds(area.rings);
    const height = signedHeight(regime, area.z);
    if (!bounds || !height) continue;
    const edges = [];
    for (const ring of area.rings) {
      for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
        const x = ring[a], y = ring[a + 1], e = ring[b], n = ring[b + 1];
        const dx = e - x, dy = n - y, squared = dx * dx + dy * dy;
        // A tile cut is not a shoreline and must not create a seam in the mask.
        if (!squared || (x === e && (x === 0 || x === size)) || (y === n && (y === 0 || y === size))) continue;
        edges.push({ x, y, dx, dy, squared,
          west: Math.min(x, e) - feather, east: Math.max(x, e) + feather,
          south: Math.min(y, n) - feather, north: Math.max(y, n) + feather });
      }
    }
    shores.push({ ...bounds, rings: area.rings, edges, height, level: area.z, kind: regime.kind });
  }
  return shores;
}

function distanceToLocalShore(shore, x, y, feather) {
  let distance = feather;
  for (const edge of shore.edges) {
    if (x < edge.west || x > edge.east || y < edge.south || y > edge.north) continue;
    const u = x - edge.x, v = y - edge.y;
    const t = Math.max(0, Math.min(1, (u * edge.dx + v * edge.dy) / edge.squared));
    distance = Math.min(distance, Math.hypot(u - t * edge.dx, v - t * edge.dy));
  }
  return distance;
}

function riverBed(tile, x, y, size, spacing) {
  const { n, cls } = tile.landcover ?? {};
  if (!n || !cls) return false;
  // Keep the eligible mesh vertices a full terrain step clear of the next
  // landcover cell so interpolation cannot paint a neighbouring built cell.
  const radius = 2 + Math.ceil(spacing * n / size);
  const row = Math.min(n - 1, Math.floor(y * n / size));
  const column = Math.min(n - 1, Math.floor(x * n / size));
  for (let j = Math.max(0, row - radius); j <= Math.min(n - 1, row + radius); j++) {
    for (let i = Math.max(0, column - radius); i <= Math.min(n - 1, column + radius); i++) {
      const cover = cls[j * n + i];
      if (cover !== LC.WATER && cover !== LC.ROCK && cover !== LC.SAND) return false;
    }
  }
  return true;
}

/** Pack geographic eligibility, plane and band height for the existing terrain attribute. */
export function drawdownShore(tile, size, spacing) {
  const feather = Math.max(0.30, spacing / 14);
  const lakes = lakesForTile(tile);
  const managed = [];
  for (const lake of lakes) {
    const regime = lakeShoreRegime(lake);
    if (!regime) continue;
    const height = signedHeight(regime, lake.height);
    if (height) managed.push({ lake, height, kind: regime.kind });
  }
  const local = localShore(tile, lakes, size, feather);
  if (!managed.length && !local.length) return;

  return (x, y, out, index) => {
    const e = tile.originX + x, n = tile.originY + y;
    let best = 0, level = 0, height = 0;
    for (const shore of managed) {
      const { lake } = shore;
      const [west, south, east, north] = lake.bounds;
      if (e < west || e > east || n < south || n > north) continue;
      const distance = lakeShoreDistance(lake, e, n, feather);
      if (distance <= best || (shore.kind === 'run-of-river' && !riverBed(tile, x, y, size, spacing))) continue;
      best = distance;
      level = lake.height;
      height = shore.height;
    }
    for (const shore of local) {
      if (best >= feather || !contains(shore, Math.max(0, Math.min(size - 1e-6, x)),
        Math.max(0, Math.min(size - 1e-6, y))) ||
          (shore.kind === 'run-of-river' && !riverBed(tile, x, y, size, spacing))) continue;
      const distance = distanceToLocalShore(shore, x, y, feather);
      if (distance <= best) continue;
      best = distance;
      level = shore.level;
      height = shore.height;
    }
    const weight = smoothstep(0, feather, best);
    out[index] = weight;
    out[index + 1] = weight * level;
    out[index + 2] = weight * height;
    return weight > 0;
  };
}
