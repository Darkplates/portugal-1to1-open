import { ARCH, BF, PLACE, PT, STYLE, ZONE } from '../../shared/enums.js';
import { cleanRing, signedArea } from './polygon.js';
import { settlementAnchors } from './settlement-anchors.js';
import { resolveStructure } from './structure-height.js';
import { buildingCentre, capBuildingLevels, nearestSettlement, settlementBuildings,
  settlementHeightContext } from './settlement-heights.js';

const excluded = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const auxiliaries = new Set([ARCH.GARAGE_SHED, ARCH.INDUSTRIAL_SHED]);
const villageStyles = new Set([STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES, STYLE.BEIRA_SCHIST,
  STYLE.BEIRA_GRANITE, STYLE.CENTRO_LITORAL, STYLE.OESTE_RIBATEJO, STYLE.ALENTEJO_WHITE,
  STYLE.ALGARVE, STYLE.SINTRA_ROMANTIC]);

export function auxiliaryFootprintArea(building) {
  const outer = cleanRing(building.ring);
  if (!outer) return 0;
  let area = signedArea(outer);
  for (const hole of building.holes ?? []) {
    const ring = cleanRing(hole, true);
    if (ring) area += signedArea(ring);
  }
  return area;
}

// Total height, including the roof. A 40 m² outbuilding allows 4 m.
export const auxiliaryHeightLimit = area => Math.min(12, 3.2 + area / 50);

function anchorContext(tile, neighbours = []) {
  const cities = [], settlements = [];
  // The anchors are rounded to whole metres. Keep the full 400 m mainland core.
  const mainland = tile.zone === ZONE.MAINLAND;
  const cityReach = mainland ? 401 : 800;
  function add(e, n, rank) {
    const reach = rank === 2 ? cityReach : rank === 1 ? 500 : 300;
    const x = e - tile.originX, y = n - tile.originY;
    if (!(x >= -reach && y >= -reach && x <= tile.size + reach && y <= tile.size + reach)) return;
    (rank === 2 ? cities : settlements).push({ x, y, rank, reach });
  }
  for (const [e, n, rank] of settlementAnchors[tile.zone] ?? []) add(e, n, rank);
  if (!mainland) for (const other of [tile, ...neighbours]) {
    if (other?.zone !== tile.zone) continue;
    for (const point of other.points ?? []) {
      if (point.kind === PT.PLACE_LABEL && point.attr === PLACE.CITY) add(other.originX + point.x, other.originY + point.y, 2);
    }
  }
  return (x, y) => {
    if (nearestSettlement(cities, x, y)) return Infinity;
    const settlement = nearestSettlement(settlements, x, y);
    return settlement && settlement.rank + 2;
  };
}

export function renderSettlementBuildings(tile, neighbours) {
  const mapped = settlementBuildings(tile, neighbours);
  if ((tile.level ?? 0) > 1) return mapped;
  let adjusted, capAt, anchorAt;
  for (let i = 0; i < mapped.length; i++) {
    const building = resolveStructure(mapped[i]);
    if (building !== mapped[i]) {
      adjusted ??= mapped.slice();
      adjusted[i] = building;
      continue;
    }
    if (!(building.flags & BF.HEIGHT_ESTIMATED) || building.flags & excluded || building.landmark ||
        building.userData?.synthetic || building.minHeight > .02) continue;
    const islandStyle = building.style === STYLE.AZORES || building.style === STYLE.MADEIRA;
    const apartment = building.archetype === ARCH.MODERN_APARTMENT && (islandStyle || villageStyles.has(building.style)) &&
      !building.appearanceVariant && building.appearanceEra !== '1960-1990' && building.appearanceEra !== '1990+';
    const auxiliary = auxiliaries.has(building.archetype);
    if (!apartment && !auxiliary) continue;
    const [x, y] = buildingCentre(building);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    anchorAt ??= anchorContext(tile, neighbours);
    let cap = anchorAt(x, y);
    if (cap === undefined) {
      capAt ??= settlementHeightContext(tile, neighbours);
      cap = capAt(building, x, y);
    }
    if (!Number.isFinite(cap)) continue;
    let resolved;
    if (apartment) {
      const facadeArchetype = islandStyle || building.flags & BF.HISTORIC ? ARCH.HISTORIC_TOWNHOUSE : ARCH.TERRACED_HOUSE;
      resolved = { ...capBuildingLevels(building, cap), facadeArchetype };
    } else {
      const area = auxiliaryFootprintArea(building);
      const height = auxiliaryHeightLimit(area);
      if (!(area > 0 && Number.isFinite(building.height) && building.height > height)) continue;
      resolved = { ...building, height, roofHeight: (building.roofHeight ?? 0) * height / building.height };
    }
    adjusted ??= mapped.slice();
    adjusted[i] = resolved;
  }
  return adjusted ?? mapped;
}
