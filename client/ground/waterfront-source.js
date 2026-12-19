import { TILE_SIZE } from '../../shared/enums.js';
import { cells, isPrepared, prepare, prepareSync } from '../../shared/regional-data.js';

const DATASET = 'waterfront';

function bounds({ level = 0, size = TILE_SIZE[level], originX = 0, originY = 0 }) {
  if (level > 1 || !(size > 0) || !Number.isFinite(originX + originY + size)) return;
  // Substrate queries can include vertices on the north/east tile edges.
  return { minX: originX, minY: originY, maxX: originX + size + 1e-6, maxY: originY + size + 1e-6 };
}

export function prepareWaterfront(tile, signal) {
  const box = bounds(tile);
  if (box) return prepare(DATASET, tile.zone, box, signal);
}

export function waterfrontShards(tile) {
  const box = bounds(tile);
  if (!box) return [];
  if (!isPrepared(DATASET, tile.zone, box)) prepareSync(DATASET, tile.zone, box);
  return cells(DATASET, tile.zone, box);
}
