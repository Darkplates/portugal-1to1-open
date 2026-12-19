import { ROAD } from '../../shared/enums.js';
import { cycleLanes } from './cycle-lanes.js';

export function insetTerrain(batch, carris, sample) {
  return carris || portoBed(batch) ? sample : undefined;
}

// Codes 49 and 50 sit between the mapped cycleway colours. Preserve
// end treatments, crossing and bus pages, and the number of traffic lanes.
export function laneCode(entry, mode) {
  const {road, width} = entry;
  if (entry.paint || road.cls > ROAD.SERVICE || road.cls < ROAD.PRIMARY ||
      mode < 0 || mode >= 45 || mode === 13 || mode === 14) return mode;
  const tag = cycleLanes.get(road.id);
  if (!tag) return mode;
  const lanes = road.lanes || 2;
  const sides = (tag & 3) === 3 ? 2 : 1;
  if (lanes > 2 || width < 2.25 * lanes + sides * 0.75) return mode;
  return 48 + lanes + tag / 8;
}

export function portoBed({tile}) {
  return tile.zone === 0 && tile.originX > -47000 && tile.originX < -38000 &&
    tile.originY > 162000 && tile.originY < 166000;
}

// Limit each course to the half-gauge even on the narrow Carris profile.
export const courseWidth = gauge => Math.min(0.47, gauge / 2);
