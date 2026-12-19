import { buildAreas, buildRoads, buildTerrain } from '../../client/ground/build.js';
import { MODEL, STRIDE } from '../../client/landscape/build.js';
import { greeneryTile } from '../../client/landscape/greenery.js';

const cache = new WeakMap();

// The streamed node receives roads, kerbs, quays and platforms from these
// same Ground builders. Preserve the actual footprint under the headless plan.
export function groundFixture(tile) {
  let payload = cache.get(tile);
  if (!payload) {
    const options = { quality: 'high', detail: 1, level: tile.level };
    payload = { ...tile, meshes: [
      ...buildTerrain(tile, options).meshes,
      ...buildRoads(tile, options),
      ...buildAreas(tile, options),
    ] };
    cache.set(tile, payload);
  }
  return payload;
}

export function greeneryGroundEntry(tile, data) {
  return greeneryTile(data, groundFixture(tile), MODEL.WALL, STRIDE);
}

