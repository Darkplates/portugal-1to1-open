import { TILE_SIZE } from '../../../shared/enums.js';

export const MADEIRA_ZONE = 1;
export const MONTE_STEPS_WAY = 117220999;
export const RUNWAY_WAY = 1181455177;
export const RUNWAY_LANDMARK = 'aeroporto-da-madeira-pista';

// L0 coverage of the surveyed runway correction, including its shore blend.
const runwayTiles = new Set(['5/-33', '6/-33', '5/-32', '6/-32', '5/-31', '6/-31']);
const monteTiles = new Set(['-19/-38']);

function inTiles(tile, keys) {
  if (tile?.zone !== MADEIRA_ZONE || (tile.level ?? 0) !== 0) return false;
  const size = TILE_SIZE[0];
  return keys.has(`${tile.x ?? Math.floor(tile.originX / size)}/${tile.y ?? Math.floor(tile.originY / size)}`);
}

export const isRunwayTile = tile => inTiles(tile, runwayTiles);
export const isMonteStairTile = tile => inTiles(tile, monteTiles);
