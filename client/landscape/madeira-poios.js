import { LC, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { COVER } from './biomes.js';
import { visitContours } from './fields.js';

export const POIO_RISE = 2;
const MIN_GRADE = Math.tan(Math.PI / 12);
const MAX_GRADE = 1;
const SOUTH = 1;
export const POIO_NORTH = 2;

function extent(west, south, east, north) {
  const corners = [[west, south], [west, north], [east, south], [east, north]]
    .map(([lon, lat]) => project(ZONE.MADEIRA, lon, lat));
  const x = corners.map(point => point[0]), y = corners.map(point => point[1]);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}

// Include the cultivated Calheta slopes to the west of Ribeira Brava.
const districts = [
  [SOUTH, extent(-17.23, 32.62, -16.81, 32.754)],
  [POIO_NORTH, extent(-17.21, 32.767, -16.97, 32.878)],
];

export function poioDistricts(tile) {
  if (tile.zone !== ZONE.MADEIRA) return [];
  const { originX: x, originY: y, size } = tile;
  return districts.filter(([, [w, s, e, n]]) => x < e && x + size > w && y < n && y + size > s);
}

export function poioDistrictAt(candidates, x, y) {
  return candidates.find(([, [w, s, e, n]]) => x >= w && x < e && y >= s && y < n)?.[0] ?? 0;
}

export function poioCrop(lc, kind, hint, district, h, grade, north, seed) {
  if (grade < MIN_GRADE || grade > MAX_GRADE || !Number.isFinite(grade) ||
      !(h > 4 && h <= (district === SOUTH ? 700 : 450))) return COVER.NONE;
  const vineyard = lc === LC.VINEYARD || /\b(?:vinha|vinhas|latada|latadas|vineyard)\b/.test(hint);
  if (district === POIO_NORTH) return vineyard ? COVER.MADEIRA_VINE_POIO : COVER.NONE;
  // Open grass and meadow on the southern belt can occupy the sides of
  // ravines and spurs. Their local aspect does not define the belt.
  if (lc === LC.GRASS && !vineyard) return COVER.MADEIRA_POIO;
  if (north < grade * 0.18) return COVER.NONE;
  if (vineyard) return COVER.MADEIRA_VINE_POIO;
  if (h < 300 && (kind === COVER.BANANA || kind === COVER.BANANA_POIO ||
      (lc === LC.FARMLAND && !hint && h < 240 && hash32(seed, 275) % 4 === 0))) {
    return COVER.MADEIRA_BANANA_POIO;
  }
  if (lc === LC.FARMLAND && !hint && h >= 300 && hash32(seed, 275) % 5 === 0) {
    return COVER.MADEIRA_VINE_POIO;
  }
  return COVER.MADEIRA_POIO;
}

export function poioLandcover(lc) {
  return lc === LC.FARMLAND || lc === LC.ORCHARD || lc === LC.VINEYARD || lc === LC.GRASS || lc === LC.OLIVE_GROVE;
}

export function isPoio(kind) {
  return kind === COVER.MADEIRA_POIO || kind === COVER.MADEIRA_BANANA_POIO || kind === COVER.MADEIRA_VINE_POIO;
}

// Seat level treads over the original facets, as with the Douro overlays.
// The same even-metre datum joins tiles and leaves the Props survey on its odd phase.
export function visitPoios(tile, sample, cropAt, visit) {
  const gradient = [0, 0];
  visitContours(tile, (x, y) => isPoio(cropAt(x, y)), (x, y, u, v, h) => {
    const dx = u - x, dy = v - y, length = Math.hypot(dx, dy);
    if (length < 0.20) return;
    const mx = (x + u) / 2, my = (y + v) / 2;
    sample(mx, my, gradient);
    if (Math.hypot(...gradient) > MAX_GRADE) return;
    const acrossX = dy / length, acrossY = -dx / length;
    const kind = cropAt(mx, my);
    const grade = sample(mx + acrossX, my + acrossY) - h;
    if (grade < MIN_GRADE || grade > MAX_GRADE) return;
    // Test the deck at the front and back of both ends. Inset the end probes
    // along the riser so a boundary exactly on a raster edge can still meet it.
    const nearX = mx - dx * 0.46, nearY = my - dy * 0.46;
    const farX = mx + dx * 0.46, farY = my + dy * 0.46;
    const inCrop = (px, py, depth) => cropAt(px + acrossX * depth, py + acrossY * depth) === kind;
    if (!inCrop(nearX, nearY, 0) || !inCrop(farX, farY, 0)) return;
    let depth = Math.min(6, Math.max(2, 1.94 / grade));
    while (!(inCrop(nearX, nearY, depth) && inCrop(mx, my, depth) && inCrop(farX, farY, depth))) {
      if (depth === 2) return;
      depth = Math.max(2, depth - 0.5);
    }
    const height = Math.min(1.98, Math.max(1, grade * depth));
    visit(mx, my, h, Math.atan2(dy, dx), length, height, depth, kind, acrossX, acrossY);
  }, POIO_RISE);
}
