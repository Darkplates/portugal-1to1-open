// The same tile-local ordinal follows a house across all of its material batches.
// Zero identifies surveyed or OSM-derived geometry in those mixed batches.
export const SYNTHETIC_ATTRIBUTE = 'aSynthetic';

export function buildingInfillStats(meshes) {
  let syntheticBuildings = 0;
  for (const mesh of meshes ?? []) {
    if (mesh.key === 'bld.facade' || mesh.key === 'bld.facade.far' || mesh.key === 'bld.glass') {
      syntheticBuildings += mesh.stats?.syntheticBuildings ?? 0;
    }
  }
  return { syntheticBuildings };
}

export function visibleBuildingInfillStats(world) {
  let syntheticBuildings = 0;
  for (const tile of world?.cache?.values() ?? []) {
    if (tile.node?.visible && tile.level === 0) {
      syntheticBuildings += buildingInfillStats(tile.meshes).syntheticBuildings;
    }
  }
  return { syntheticBuildings };
}

export function markSyntheticMesh(renderer, scene, camera, geometry, mesh) {
  if (geometry.getAttribute(SYNTHETIC_ATTRIBUTE)) mesh.userData.synthetic = true;
}
