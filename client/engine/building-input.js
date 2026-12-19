import { BF } from '../../shared/enums.js';

export function hasBuildingInput(tile) {
  return Boolean(tile.buildings?.length || (tile.level === 0 && tile.roads?.length));
}

export function buildingInput(tile, opts, { landmarkIds = [], pluginIds, neighbours, landmarkFootprints } = {},
  styleRuralBuildings) {
  const known = new Set(landmarkIds);
  const renderTile = {
    ...tile,
    buildings: tile.buildings.map(building => building.flags & BF.LANDMARK &&
      (tile.level !== 0 || !known.has(building.landmark))
      ? { ...building, flags: building.flags & ~BF.LANDMARK }
      : building),
  };
  const ruralTile = pluginIds?.includes('landscape') === false
    ? renderTile : styleRuralBuildings?.(renderTile) ?? renderTile;
  const buildingOpts = { ...opts };
  if (neighbours !== undefined) buildingOpts.neighbours = neighbours;
  if (landmarkFootprints !== undefined) buildingOpts.landmarkFootprints = landmarkFootprints;
  return { ruralTile, buildingOpts };
}
