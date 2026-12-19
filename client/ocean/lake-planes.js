import { AREA, TILE_SIZE } from '../../shared/enums.js';
import { isReplacedLake, lakesForTile } from './lake-mesh.js';
import { isLakeProfile, WATER_PROFILE, waterProfileForFeature } from './water-optics.js';

export const LAKE_REFLECTION_RANGE = 1600;
export const LAKE_REFLECTION_HEIGHT = 350;

export function lakePlanes(tile) {
  if (!Number.isFinite(tile.originX + tile.originY)) return undefined;
  let planes;
  const lakes = lakesForTile(tile);
  const { originX, originY, size = TILE_SIZE[tile.level] } = tile;
  for (const { profile, height, bounds: [west, south, east, north] } of lakes) {
    if (isLakeProfile(profile)) (planes ??= []).push([height, profile, Math.max(west, originX),
      Math.max(south, originY), Math.min(east, originX + size), Math.min(north, originY + size)]);
  }
  if (tile.level !== 0) return planes;
  for (const area of tile.areas ?? []) {
    const ring = area.rings?.[0];
    if (area.cls !== AREA.WATER || isReplacedLake(area, lakes) || !Number.isFinite(area.z) || !(ring?.length >= 6)) continue;
    const profile = waterProfileForFeature({ ...area, zone: tile.zone });
    if (!isLakeProfile(profile)) continue;
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      west = Math.min(west, ring[i]); east = Math.max(east, ring[i]);
      south = Math.min(south, ring[i + 1]); north = Math.max(north, ring[i + 1]);
    }
    if (west < east && south < north) (planes ??= []).push([area.z, profile,
      west + tile.originX, south + tile.originY, east + tile.originX, north + tile.originY]);
  }
  return planes;
}

function boundsDistanceSquared(e, n, west, south, east, north) {
  return Math.max(west - e, e - east, 0) ** 2 + Math.max(south - n, n - north, 0) ** 2;
}

/** Use the streamed fragment closest to the sightline at its water level. */
export function lakePlaneForView(tiles, zone, east, north, h, direction) {
  if (!Number.isFinite(east + north + h + direction?.[8] + direction?.[9] + direction?.[10])) return undefined;
  let plane, nearest = Infinity;
  for (const tile of tiles) {
    if (tile.zone !== zone) continue;
    for (const candidate of tile.plugins?.ocean?.lakePlanes ?? []) {
      const [height, , west, south, eastMax, northMax] = candidate;
      const above = h - height;
      if (!(above >= 0.06 && above < LAKE_REFLECTION_HEIGHT)) continue;
      const distance = boundsDistanceSquared(east, north, west, south, eastMax, northMax);
      if (distance > LAKE_REFLECTION_RANGE ** 2) continue;
      const ray = Math.min(LAKE_REFLECTION_RANGE, above / Math.max(0.06, direction[9]));
      const lookE = east - ray * direction[8], lookN = north + ray * direction[10];
      const aim = boundsDistanceSquared(lookE, lookN, west, south, eastMax, northMax);
      if (aim > 550 ** 2) continue;
      const score = aim + 0.24 * distance;
      if (score >= nearest) continue;
      nearest = score;
      plane = candidate;
    }
  }
  return plane;
}

export function lakeReflectionProfile(profile) {
  return profile === WATER_PROFILE.VERDE ? WATER_PROFILE.AZUL : profile;
}
