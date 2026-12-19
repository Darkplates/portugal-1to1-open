import { AREA, LC, TILE_SIZE, ZONE } from '../../shared/enums.js';
import { coastShelterForTile } from '../ocean/regions.js';
import { beachLandcover } from './beach-profile.js';
import { COAST_LAND, COAST_SEA } from './coastline.js';
import { coastBox, coastForTile } from './coast-source.js';
import { marinaLandcover } from './marina-quays.js';
import { claridadeLand, promenadeLandcover } from './promenade-coast.js';
import { terrainSampler } from './terrain.js';
import { turfLandcover } from './turf.js';

const SEA_LEVEL_MARGIN = 0.02; // PTT1 quantisation can put a zero sample slightly above zero.

function covers(rings, x, y) {
  let inside = false;
  for (const ring of rings) {
    for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
      if ((ring[a + 1] > y) !== (ring[b + 1] > y) &&
          x < ring[b] + (ring[a] - ring[b]) * (y - ring[b + 1]) / (ring[a + 1] - ring[b + 1])) inside = !inside;
    }
  }
  return inside;
}

function supportBoxes(tile) {
  return [...tile.areas ?? [], ...tile.buildings ?? []].flatMap(feature => {
    const rings = feature.rings ?? [feature.ring, ...feature.holes ?? []];
    if (!rings[0]?.length) return [];
    // Both mapped land and named inland-water footprints are evidence for
    // keeping their existing surface. Rock can straddle the waterline.
    if (feature.cls === AREA.ROCK) return [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < rings[0].length; i += 2) {
      minX = Math.min(minX, rings[0][i]); maxX = Math.max(maxX, rings[0][i]);
      minY = Math.min(minY, rings[0][i + 1]); maxY = Math.max(maxY, rings[0][i + 1]);
    }
    return [{ rings, minX, minY, maxX, maxY, cls: feature.cls }];
  });
}

function seaMask(tile, size, n, coast = coastForTile(tile)) {
  if (coast?.index) return (size === tile.size && coast.raster?.(n)) ||
    coast.index.raster(coastBox(coast.ox, coast.oy, size), n);
  if (tile.hasLand === false) return COAST_SEA;
  return COAST_LAND;
}

/** Render-only landcover. The decoded grid remains unchanged for existing callers. */
export function renderLandcover(tile) {
  const source = tile?.landcover;
  const { n, cls } = source ?? {};
  const size = tile?.size ?? TILE_SIZE[tile?.level];
  if (!Number.isFinite(size) || size <= 0 || !Number.isInteger(n) || n < 1 || cls?.length !== n * n ||
      !tile.terrain?.heights?.length) return source;
  const beach = beachLandcover(tile, marinaLandcover(tile, turfLandcover(tile, source)));
  const landcover = claridadeLand(tile) ? promenadeLandcover(tile, beach, coastForTile(tile, { raw: true })) : beach;
  const repairBed = cls.some(value => value === LC.DEFAULT || value === LC.ROCK);
  const hasMarineCandidates = cls.includes(LC.WATER) || cls.includes(LC.SAND);
  const shelter = hasMarineCandidates && tile.zone === ZONE.MAINLAND &&
    coastShelterForTile(tile.originX, tile.originY, size);
  const rawCoast = hasMarineCandidates && !shelter && coastForTile(tile, { raw: true });
  // The mapped open coast can cut across raster sand and inland-water cells.
  // Use that evidence only with a precise shoreline and land below the datum.
  const marineWater = rawCoast?.precise ? seaMask(tile, size, n, rawCoast) : COAST_LAND;
  if (!repairBed && marineWater === COAST_LAND) return landcover;
  const mask = repairBed ? seaMask(tile, size, n) : COAST_LAND;
  if (mask === COAST_LAND && marineWater === COAST_LAND) return landcover;
  const step = size / n, elevations = terrainSampler(tile);
  let output = landcover.cls, protectedAreas;
  const submerged = tile.terrain.heights.every(height => Number.isFinite(height) && height <= SEA_LEVEL_MARGIN);
  if (mask === COAST_SEA && submerged && cls.every(value => value === LC.DEFAULT) &&
      !(tile.areas?.length || tile.buildings?.length)) {
    return { n, cls: new Uint8Array(cls.length).fill(LC.SEA) };
  }
  for (let i = 0; i < cls.length; i++) {
    const type = cls[i];
    const beach = type === LC.SAND && landcover.cls[i] === LC.SAND;
    const water = type === LC.WATER && landcover.cls[i] === LC.WATER;
    if (!beach && !water && type !== LC.DEFAULT && type !== LC.ROCK) continue;
    const coast = beach || water ? marineWater : mask;
    if (coast !== COAST_SEA && coast[i] !== COAST_SEA) continue;
    const x = (i % n) * step, y = Math.floor(i / n) * step;
    if (!submerged && Math.max(elevations(x, y), elevations(x + step, y),
      elevations(x, y + step), elevations(x + step, y + step)) > SEA_LEVEL_MARGIN) continue;
    const cx = x + step / 2, cy = y + step / 2;
    protectedAreas ??= supportBoxes(tile);
    if (protectedAreas.some(box => cx >= box.minX && cx <= box.maxX && cy >= box.minY && cy <= box.maxY &&
        !(beach && (box.cls === AREA.SAND || box.cls === AREA.BEACH)) && covers(box.rings, cx, cy))) continue;
    if (output === landcover.cls) output = new Uint8Array(output);
    output[i] = LC.SEA;
  }
  return output === landcover.cls ? landcover : { n, cls: output };
}
