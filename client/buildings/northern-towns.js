import { ARCH, BF, LC, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { minhoTownProfile, modernVernacularEra, yearFromStartDate } from '../../shared/style-data.js';
import { signedArea } from './polygon.js';
import { buildingCentre, nearestSettlement, settlementDensity, settlementReach } from './settlement-heights.js';
import { settlementAnchors } from './settlement-anchors.js';
import { urbanCentres } from './urban-centres.js';

const graniteStyles = new Set([STYLE.MINHO_GRANITE, STYLE.BEIRA_GRANITE, STYLE.TRAS_OS_MONTES]);
const coastalStyles = new Set([STYLE.CENTRO_LITORAL, STYLE.SUBURBAN_GENERIC]);
const houses = new Set([ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE,
  ARCH.GENERIC, ARCH.RURAL_HOUSE]);
const materials = new Set([MAT.AUTO, MAT.PLASTER, MAT.AZULEJO, MAT.GRANITE, MAT.STONE]);
const excluded = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const coastalDistricts = [
  // Longitude, latitude, frontage catchment (m), tile chance on non-stone AUTO fronts.
  [-8.7610, 41.3800, 650, .37], // Póvoa de Varzim, Junqueira and Almada
  [-8.7435, 41.3540, 580, .37], // Vila do Conde
  [-8.7793, 41.5315, 500, .31], // Esposende
  [-8.8283, 41.6935, 620, .35], // Viana do Castelo, beyond the existing centre masks
  [-8.8388, 41.8758, 430, .32], // Caminha
  [-8.6875, 41.1845, 500, .32], // Matosinhos
  [-8.6977, 41.1939, 530, .32], // Leça da Palmeira
  [-8.6442, 41.0077, 650, .32], // Espinho
].map(([lon, lat, reach, probability]) => {
  const [e, n] = project(ZONE.MAINLAND, lon, lat);
  return { e, n, reach, probability };
});

function nearTile(tile, e, n, reach) {
  const x = e - tile.originX, y = n - tile.originY;
  return x >= -reach && y >= -reach && x <= tile.size + reach && y <= tile.size + reach;
}

function coverAt(tile, x, y) {
  const { n, cls } = tile.landcover ?? {};
  const i = Math.floor(x * n / tile.size), j = Math.floor(y * n / tile.size);
  return i >= 0 && i < n && j >= 0 && j < n ? cls?.[j * n + i] ?? LC.DEFAULT : LC.DEFAULT;
}

export function northernTownContext(tile) {
  if (tile.zone !== ZONE.MAINLAND) return;
  let districts, centres, density;
  return (building, ring, area, era) => {
    const { style, archetype, material = MAT.AUTO, levels, tags } = building;
    const granite = graniteStyles.has(style);
    if ((!granite && !coastalStyles.has(style)) || !houses.has(archetype) || !materials.has(material) ||
        !(levels >= 1 && levels <= 4) ||
        building.roofShape === ROOF.NONE || building.landmark || building.flags & excluded || building.minHeight > .02 ||
        modernVernacularEra(era) || yearFromStartDate(tags?.start_date) >= 1960 ||
        tags?.building === 'farm' || tags?.building === 'farmhouse') return;

    districts ??= coastalDistricts.filter(({ e, n, reach }) => nearTile(tile, e, n, reach));
    if (!granite && !districts.length) return;
    area ||= signedArea(ring);
    if (!(area >= 24 && area <= 500)) return;
    const [x, y] = buildingCentre(building);
    if (!Number.isFinite(x + y)) return;
    const e = tile.originX + x, n = tile.originY + y;
    const coastal = districts.find(({ e: ce, n: cn, reach }) => (e - ce) ** 2 + (n - cn) ** 2 <= reach ** 2);
    if (!granite && !coastal) return;
    // The W159 ranked catalogue and W174 city anchors are available in L0
    // and L1. Rank zero protects village fabric even under residential cover.
    if (!centres) {
      centres = [];
      const add = (e, n, rank) => {
        const reach = rank === 2 ? 1200 : rank === 1 ? 600 : settlementReach(rank);
        if (nearTile(tile, e, n, reach)) centres.push({ x: e - tile.originX, y: n - tile.originY, rank, reach });
      };
      for (const [zone, e, n, rank] of urbanCentres) if (zone === tile.zone) add(e, n, rank);
      for (const [e, n, rank] of settlementAnchors[tile.zone] ?? []) add(e, n, rank);
    }
    const settlement = nearestSettlement(centres, x, y);
    if (settlement?.rank === 0) return;
    if (!settlement && !coastal) {
      // Built-up pixels alone can also describe a rural courtyard. Known
      // settlements use their rank because the cover grid is coarser at L1.
      const cover = coverAt(tile, x, y);
      if (cover !== LC.BUILTUP && cover !== LC.PLAZA) return;
      density ??= settlementDensity(tile);
      const local = density(x, y);
      if (!local?.streetEvidence || local.coverage < .45) return;
    }

    const seed = Number.isFinite(building.seed) ? building.seed >>> 0 : hash32(building.id ?? 0);
    const profile = minhoTownProfile(material, seed);
    const tileProbability = profile.azulejo.probability === 0 ? 0 :
      coastal ? coastal.probability : style === STYLE.MINHO_GRANITE ? profile.azulejo.probability : .05;
    return { profile, tileProbability, coastal: Boolean(coastal) };
  };
}
