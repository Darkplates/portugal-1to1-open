import { AREA, ZONE } from '../../shared/enums.js';
import { BASIN_FREEBOARD, buildBasins } from '../ocean/basins.js';
import { RIVER_REACHES } from '../ocean/river-reaches.js';
import { WATER_PROFILE } from '../ocean/water-optics.js';
import { DECK_AREA_LIFT } from './decks.js';
import { triangulateRings } from './polygons.js';
import { contains } from './water-footprint.js';

const CUBO = 223780519;
const PRACA_DA_RIBEIRA = -19127155;
const SUBMERGED_CLEARANCE = 0.06;
const COPING_RISE = 0.15;
const FARO_MARINA = 450048112;
const RIA_FORMOSA = -17744685;
// Ocean's visual tide drops 0.9 m below mean sea level.
const FARO_MARINA_BED = -1.10;
let mondegoArea;

export function faroMarina(tile) {
  if (tile.zone !== ZONE.MAINLAND || (tile.level ?? 0) !== 0 ||
      tile.originX !== 17408 || (tile.originY !== -294912 && tile.originY !== -294400)) return;
  return tile.areas?.find(area => area.cls === AREA.MARINA && area.id === FARO_MARINA);
}

export function isFaroMarineFallback(area, marina) {
  // The Ria multipolygon's clipped northern fragment coincides exactly with
  // the marina. Its recorded Z is a DEM polygon mean, not a tidal datum.
  return !!marina && area.id === RIA_FORMOSA;
}

export function cuboBasin(tile) {
  if (tile.zone !== ZONE.MAINLAND || (tile.level ?? 0) !== 0) return;
  const basin = tile.areas?.find(area => area.cls === AREA.WATER && area.id === CUBO &&
    area.rings?.length === 1 && area.rings[0].length >= 6 && area.rings[0].every(Number.isFinite));
  if (basin && tile.areas.some(area => area.id === PRACA_DA_RIBEIRA && area.rings?.length > 1)) return basin;
}

export function cuboPlazaRings(area, basin) {
  if (!basin || area.id !== PRACA_DA_RIBEIRA || area.rings?.length < 2) return area.rings;
  const ring = basin.rings[0];
  // The mapped plaza excludes the whole platform around the fountain.
  // Keep the basin hole and restore the plaza's material up to the coping.
  return area.rings.map((outline, i) => i > 0 && contains({ rings: [outline] }, ring[0], ring[1]) ? ring : outline);
}

function cuboWaterLevel(basin, sample) {
  const ring = basin.rings[0];
  let low = Infinity;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    low = Math.min(low, sample(ring[i], ring[i + 1]),
      sample((ring[i] + ring[j]) * 0.5, (ring[i + 1] + ring[j + 1]) * 0.5));
  }
  return low + DECK_AREA_LIFT + 0.025;
}

/** Lower protruding terrain only inside the mapped wet footprints. */
export function inlandWaterCuts(tile, sample) {
  if (tile.zone !== ZONE.MAINLAND) return;
  const basin = cuboBasin(tile);
  const marina = faroMarina(tile);
  // Resolve the reach when a tile builds. Ocean also imports Ground's
  // terrain sampler while its reach catalogue is being initialized.
  mondegoArea ??= RIVER_REACHES.find(reach => reach.profile === WATER_PROFILE.MONDEGO).area;
  const river = tile.areas?.find(area => area.cls === AREA.WATER && area.id === mondegoArea && Number.isFinite(area.z));
  if (!basin && !river && !marina) return;
  const cuts = [];
  function add(feature, waterLevel) {
    const { points, indices } = triangulateRings(feature.rings);
    for (let i = 0; i < indices.length; i += 3) {
      cuts.push({ ring: [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]],
        ceiling: waterLevel - SUBMERGED_CLEARANCE });
    }
  }
  if (river) add(river, river.z);
  if (basin) add(basin, cuboWaterLevel(basin, sample));
  if (marina) add(marina, FARO_MARINA_BED);
  return cuts.length ? cuts : undefined;
}

/** Fit the existing granite coping to the plaza grade around the Cubo. */
export function buildCuboWater(tile, basin, sample) {
  const meshes = buildBasins({ ...tile, areas: [basin] });
  const water = meshes.find(mesh => mesh.key === 'gnd.water');
  if (!water) return meshes;
  const original = water.positions[1], level = cuboWaterLevel(basin, sample);
  for (let i = 1; i < water.positions.length; i += 3) water.positions[i] = level;
  const coping = meshes.find(mesh => mesh.key === 'gnd.kerb');
  if (!coping) return meshes;
  const { positions, normals } = coping;
  for (let i = 0; i < positions.length; i += 3) {
    const h = positions[i + 1], grade = sample(positions[i], -positions[i + 2]) + DECK_AREA_LIFT;
    positions[i + 1] = Math.abs(h - (original + BASIN_FREEBOARD)) < 0.001 ? grade + COPING_RISE :
      Math.abs(h - (original - 0.015)) < 0.001 ? level - 0.015 : grade - 0.06;
    if (normals[i + 1] === 0) continue;
    const dzdx = (sample(positions[i] + 0.05, -positions[i + 2]) -
      sample(positions[i] - 0.05, -positions[i + 2])) / 0.10;
    const dzdy = (sample(positions[i], -positions[i + 2] + 0.05) -
      sample(positions[i], -positions[i + 2] - 0.05)) / 0.10;
    const unit = 127 / Math.hypot(dzdx, 1, dzdy);
    normals[i] = Math.round(-dzdx * unit);
    normals[i + 1] = Math.round(unit);
    normals[i + 2] = Math.round(dzdy * unit);
  }
  return meshes;
}
