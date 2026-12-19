import { ARCH, BF, LC, ROOF } from '../../shared/enums.js';
import { floorHeights, nominalRoofRise, roofOptionFor } from '../../shared/archetypes.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';
import { hash32 } from '../../shared/hash.js';
import { historicCentreArchetype, historicCentreAt, historicCentreBays, historicCentreEvidence,
  historicCentreHeightDisagrees, historicCentreProfile, yearFromStartDate } from '../../shared/style-data.js';

const excluded = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;

export function historicCentreLocation(style, tile, ring, candidates) {
  let x = 0, y = 0;
  for (const point of ring) { x += point[0]; y += point[1]; }
  x /= ring.length; y /= ring.length;
  const grid = tile.landcover;
  const i = Math.floor(x * grid?.n / tile.size), j = Math.floor(y * grid?.n / tile.size);
  const cover = i >= 0 && i < grid.n && j >= 0 && j < grid.n ? grid.cls[j * grid.n + i] : LC.DEFAULT;
  const e = tile.originX + x, n = tile.originY + y;
  const centre = historicCentreAt(style, tile.zone, e, n, undefined, candidates);
  if (centre) return { centre, cover, e, n };
}

export function historicCentreAppearance(building, tile, ring, area, candidates,
  location = historicCentreLocation(building.style, tile, ring, candidates)) {
  if (!location || building.landmark || building.flags & excluded || building.minHeight > .005) return;
  const decoded = building.appearanceCode && decodeAppearanceCode(building.appearanceCode);
  const { appearanceEra: era, appearanceVariant: variant } =
    decoded?.appearanceCode === undefined ? building : decoded;
  if (variant) return;
  const { cover, e, n } = location;
  const centre = historicCentreAt(building.style, tile.zone, e, n, cover, [location.centre]);
  if (!centre) return;
  const evidence = historicCentreEvidence(centre, e, n);
  const { archetype, material, levels } = building;
  const year = yearFromStartDate(building.tags?.start_date);
  const historic = Boolean(building.flags & BF.HISTORIC);
  const bays = historicCentreBays(archetype, material, {
    area, levels, era, year, estimated: Boolean(building.flags & BF.HEIGHT_ESTIMATED),
  });
  const arch = bays ? ARCH.HISTORIC_TOWNHOUSE :
    historicCentreArchetype(archetype, material, { ...evidence, area, levels, era, historic, year });
  if (arch === undefined) return;
  const seed = Number.isFinite(building.seed) ? building.seed >>> 0 : hash32(building.id ?? 0);
  const profile = historicCentreProfile(centre, material, seed, e, n);
  const appearance = { centre, arch, profile };
  if (bays) {
    appearance.bays = true;
    return appearance;
  }
  const adopted = arch !== archetype || ((!evidence.minho || evidence.square) &&
    (archetype === ARCH.CIVIC || archetype === ARCH.HOTEL));
  if (!adopted || !(levels > 0)) return appearance;
  const flat = building.roofShape === ROOF.FLAT;
  const option = roofOptionFor(profile, seed);
  let rise = building.roofHeight || 0;
  if (flat && option.shape !== ROOF.FLAT) {
    let perimeter = 0;
    for (let k = 0; k < ring.length; k++) {
      const [ax, ay] = ring[k], [bx, by] = ring[(k + 1) % ring.length];
      perimeter += Math.hypot(ax - bx, ay - by);
    }
    rise = nominalRoofRise(option.shape, 4 * area / perimeter, option, seed);
  }
  let height = building.height;
  if ((!evidence.minho || evidence.square) && historicCentreHeightDisagrees(height, levels)) {
    const nominal = floorHeights(arch, building.style, area, seed, profile);
    height = nominal.ground + (levels - 1) * nominal.floor + rise;
    appearance.height = height;
  }
  if (flat && option.shape !== ROOF.FLAT) {
    appearance.roofShape = option.shape;
    appearance.roofHeight = Math.min(rise, height * .21);
  }
  return appearance;
}
