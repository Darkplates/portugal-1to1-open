import { LC, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { FIELD, MAX_SLOPE } from '../ocean/build.js';
import { MARINE_FLOOR_Z } from '../ocean/marine-floor.js';
import { COAST_SEA } from '../ground/coastline.js';

// The mapped sand deposit overlaps the seaward face of the Ponta. Limit
// this substrate correction to the exposed west and south cliff sector.
// Northern Tonel and Prainha das Poças continue to use their beach cover.
const [west, south] = project(ZONE.MAINLAND, -8.954, 36.993);
const [east, north] = project(ZONE.MAINLAND, -8.94655, 37.00670);
const ROCK_BED = MARINE_FLOOR_Z - 1;
const rockGrade = Math.ceil(255 * 1.35 / MAX_SLOPE);

export function intersectsSagresRock({ zone, originX, originY, size, level }) {
  return zone === ZONE.MAINLAND && level <= 1 &&
    originX < east && originX + size > west && originY < north && originY + size > south;
}

export function sagresRockAt(e, n) {
  return e >= west && e < east && n >= south && n < north;
}

export function sagresBedHeight(height, e, n, coastSide) {
  return coastSide === COAST_SEA && sagresRockAt(e, n) ? Math.min(height, ROCK_BED) : height;
}

/** Ocean admits this payload before the first atlas upload of the tile. */
export function classifySagresFoam(tile) {
  const field = tile.plugins?.ocean;
  if (!intersectsSagresRock(tile) || field?.kind !== FIELD || !field.shore || !field.cells?.length) return;
  const { n, cells } = field, step = tile.size / n;
  const i0 = Math.max(0, Math.ceil((west - tile.originX) / step - 0.5));
  const j0 = Math.max(0, Math.ceil((south - tile.originY) / step - 0.5));
  const i1 = Math.min(n, Math.ceil((east - tile.originX) / step - 0.5));
  const j1 = Math.min(n, Math.ceil((north - tile.originY) / step - 0.5));
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const offset = (j * n + i) * 4;
    if (cells[offset] !== 0 && cells[offset] !== 255) continue;
    cells[offset + 2] = Math.max(cells[offset + 2], rockGrade);
    cells[offset + 3] = 0;
  }
}

/** Keep the existing vertex attributes and remove whole sand/platform faces. */
export function sagresOverlayIndices(positions, indices, tile) {
  if (!indices?.length || !intersectsSagresRock(tile)) return undefined;
  const { originX, originY, landcover, size } = tile;
  const side = landcover?.n, cells = landcover?.cls;
  const kindAt = (x, y) => cells?.[Math.floor(y / size * side) * side + Math.floor(x / size * side)];
  let retained, count = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    const x = (positions[a] + positions[b] + positions[c]) / 3;
    const y = -(positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3;
    // Keep paved structures around the headland. Sand and shallow natural
    // pads in the footprint are replaced by the coast cut or the marine bed.
    const surface = kindAt(x, y);
    if (sagresRockAt(originX + x, originY + y) &&
        surface !== LC.PLAZA && surface !== LC.ROAD_SURFACE && surface !== LC.BUILTUP) {
      if (!retained) {
        retained = new indices.constructor(indices.length);
        retained.set(indices.subarray(0, i));
        count = i;
      }
    } else if (retained) {
      retained[count++] = indices[i];
      retained[count++] = indices[i + 1];
      retained[count++] = indices[i + 2];
    }
  }
  return retained?.subarray(0, count);
}
