import { ARCH, BF, LC, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project, unproject } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { isCostaNova, localCeramicVariant } from '../../shared/regions.js';
import { ALENTEJO_TOWN_PROFILES, alentejoTownBuilding, alentejoTownProfile, HISTORIC_CENTRE_PROFILES, MINHO_TOWN_PROFILES,
  modernVernacularEra, northernSlateShare, REGIONAL_CHURCH_PROFILES, regionalVernacularVariant, STYLE_DATA,
  STYLE_VARIANTS, taviraTesouraSite } from '../../shared/style-data.js';
import { PATTERNS } from '../decor/azulejo.js';
import { islandTownAt } from './island-towns.js';
import { SCHIST_VILLAGE_PROFILES } from './schist-villages.js';

export const PLACEMENT = Object.freeze({ none: 0, field: 1, frieze: 2, band: 3, accent: 4 });
export const PATTERN_COUNT = PATTERNS.length;
const patterns = new Map();
for (const [index, pattern] of PATTERNS.entries()) {
  if (!patterns.has(pattern.family)) patterns.set(pattern.family, []);
  patterns.get(pattern.family).push(index);
}
const paintedTimber = [[0x344c39, 62], [0x57372c, 38]];

function islandTownProfile(style, label, colors, trimColors, balcony) {
  const base = STYLE_DATA[style]['1755-1880'];
  return {
    ...base, label,
    bays: { width: 2.45, rhythm: 'regular' },
    window: { type: 'vertical-sash', width: .38, height: .60 },
    wall: { finish: 'lime-render', colors },
    door: 'deep-stone-framed-tall',
    trimColors,
    shutters: { type: 'painted-louver', probability: style === STYLE.MADEIRA ? .82 : .48, colors: paintedTimber },
    frameColors: [[0xe8e5db, 62], ...paintedTimber.map(([color, weight]) => [color, Math.round(weight * .38)])],
    balcony: { type: 'iron-guard', probability: balcony },
    decoration: ['basalt-surround', 'basalt-quoins', 'island-town-cantaria'],
  };
}

const funchal = islandTownProfile(STYLE.MADEIRA, 'Funchal historic frontage',
  [[0xf4eee2, 70], [0xeed7ab, 23], [0xe4c3a9, 7]], [[0x454342, 74], [0x5d5652, 26]], .72);
const azoresBasalt = [[0x333234, 80], [0x464344, 20]];
const pontaDelgada = islandTownProfile(STYLE.AZORES, 'Ponta Delgada historic frontage',
  [[0xf6f1e7, 86], [0xe9e5d9, 11], [0xebd8bb, 3]], azoresBasalt, .56);
const angra = islandTownProfile(STYLE.AZORES, 'Angra historic frontage',
  [[0xf4eee1, 38], [0xeac88c, 22], [0xd3a194, 15], [0xb6c4ac, 13], [0xadc4d4, 12]], azoresBasalt, .84);
const islandFrontages = { [ZONE.MADEIRA]: funchal, [ZONE.AZORES_E]: pontaDelgada, [ZONE.AZORES_C]: angra };
export const vernacularIslandProfile = style => style === STYLE.MADEIRA ? funchal :
  style === STYLE.AZORES ? pontaDelgada : undefined;
export const PROFILES = [...new Set([...Object.values(STYLE_DATA).flatMap(Object.values), ...Object.values(STYLE_VARIANTS),
  ...Object.values(islandFrontages), ...ALENTEJO_TOWN_PROFILES, ...MINHO_TOWN_PROFILES, ...HISTORIC_CENTRE_PROFILES,
  ...REGIONAL_CHURCH_PROFILES, ...SCHIST_VILLAGE_PROFILES])];
export const profileRows = new Map(PROFILES.map((profile, row) => [profile, row]));
export const NO_GROUND_ACCESS = 128;
export const FACADE_DEPTH_BIAS = 256;
export const TOWN_SASH_FINISH = 1 << 11;
export const TOWN_BAY_FINISH = 1 << 12;
export const ANGRA_CANTARIA_FINISH = 1 << 13;
export const ROOF_SURFACE = Object.freeze({ relief: 1, slate: 2, stack: 4, marselha: 8, canal: 16, thatch: 32, schist: 64 });

const houses = new Set([ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE,
  ARCH.RURAL_HOUSE, ARCH.GENERIC]);
const islandTownArchetypes = new Set([...houses, ARCH.MODERN_APARTMENT, ARCH.HOTEL, ARCH.CIVIC, ARCH.RETAIL_BOX]);
export const ISLAND_MIN_HEIGHT_TOLERANCE = .005;

export function townFacadeProfile(building, tile, ring, arch, style, era, variant) {
  if (style !== STYLE.EVORA_HISTORIC && style !== STYLE.ALENTEJO_WHITE ||
      variant || building.landmark || building.levels > 4 || !alentejoTownBuilding(arch, building.material, era)) return;
  let x = 0, y = 0;
  for (const point of ring) { x += point[0]; y += point[1]; }
  x /= ring.length; y /= ring.length;
  const grid = tile.landcover;
  let settledHistoric = false;
  if (style === STYLE.ALENTEJO_WHITE && grid?.n > 0 && tile.size > 0 &&
      (building.flags & BF.HISTORIC || arch === ARCH.HISTORIC_TOWNHOUSE)) {
    const i = Math.floor(x * grid.n / tile.size), j = Math.floor(y * grid.n / tile.size);
    if (i >= 0 && i < grid.n && j >= 0 && j < grid.n) {
      const cover = grid.cls[j * grid.n + i];
      settledHistoric = cover === LC.BUILTUP || cover === LC.RESIDENTIAL || cover === LC.PLAZA;
    }
  }
  return alentejoTownProfile(style, tile.originX + x, tile.originY + y, settledHistoric);
}

export function islandFacadeProfile(building, tile, ring, arch, style, era, variant) {
  if (!islandTownArchetypes.has(arch) || variant || era === '1960-1990' || era === '1990+' ||
      building.material != null && building.material !== MAT.AUTO && building.material !== MAT.PLASTER ||
      building.levels > 6 || (building.minHeight ?? 0) > ISLAND_MIN_HEIGHT_TOLERANCE) return undefined;
  const expectedStyle = tile.zone === ZONE.MADEIRA ? STYLE.MADEIRA : STYLE.AZORES;
  if (style !== expectedStyle && style !== STYLE.DEFAULT) return undefined;
  let e = 0, n = 0;
  for (const [x, y] of ring) { e += x; n += y; }
  return islandTownAt(tile.zone, tile.originX + e / ring.length, tile.originY + n / ring.length)
    ? islandFrontages[tile.zone] : undefined;
}
const [olhaoE, olhaoN] = project(ZONE.MAINLAND, -7.8425, 37.0265);
// The v10 bake drops roof:material. These two unclaimed v4 footprints carry
// roof:material=thatch and roof:shape=gabled in Santana's OSM source bucket.
const legacySantanaThatch = new Set([697199911, 697199912]);
const transmontanoVillages = [
  [-6.6165089, 41.9404049, 165, MAT.SCHIST], // Rio de Onor
  [-6.5696928, 41.9152650, 125, MAT.SCHIST], // Guadramil
  [-6.7650921, 41.9391745, 150, MAT.GRANITE], // Montesinho
].map(([lon, lat, radius, stone]) => [...project(ZONE.MAINLAND, lon, lat), radius, stone]);

export function transmontanoStone(building, tile, ring, area, arch) {
  const { material = MAT.AUTO, levels = 1, appearanceEra } = building;
  if (tile.zone !== ZONE.MAINLAND || !houses.has(arch) || levels > 3 || area < 24 || area > 210 ||
      material !== MAT.AUTO && material !== MAT.GRANITE && material !== MAT.SCHIST ||
      appearanceEra === '1960-1990' || appearanceEra === '1990+') return MAT.AUTO;
  if (material === MAT.SCHIST) return material;
  let x = 0, y = 0;
  for (const point of ring) { x += point[0]; y += point[1]; }
  x = tile.originX + x / ring.length;
  y = tile.originY + y / ring.length;
  for (const [e, n, radius, stone] of transmontanoVillages) {
    if ((x - e) ** 2 + (y - n) ** 2 <= radius ** 2) return material === MAT.AUTO ? stone : material;
  }
  return MAT.AUTO;
}

export function regionalChimney(profile, style) {
  if (style === STYLE.ALGARVE && profile.chimney.type === 'pierced-whitewashed') return 'pierced';
  if (profile.chimney.type === 'azorean-hearth-stack') return 'azorean-hearth';
  if (profile.chimney.type === 'tall-whitewashed-hearth') return 'tall-hearth';
  if ((style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC) &&
      profile.chimney.type === 'massive-whitewashed') return 'hearth';
  return '';
}

function plotCentre(ring) {
  let x = 0, y = 0;
  for (const point of ring) { x += point[0]; y += point[1]; }
  return [x / ring.length, y / ring.length];
}

export function legacyRegionalVariant(building, tile, ring, area, era) {
  const { style, archetype, material, name, levels } = building;
  if (style !== STYLE.ALENTEJO_WHITE && style !== STYLE.AZORES && style !== STYLE.MADEIRA &&
      style !== STYLE.MINHO_GRANITE || building.userData?.synthetic || (building.minHeight ?? 0) > .02 ||
      building.flags & (BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS)) return '';
  const roofMaterial = building.tags?.['roof:material'] ??
    (style === STYLE.MADEIRA && legacySantanaThatch.has(building.id) ? 'thatch' : undefined);
  if (!name && !roofMaterial && archetype !== ARCH.RURAL_HOUSE) return '';
  const [x, y] = plotCentre(ring);
  const { n, cls } = tile.landcover ?? {};
  const i = Math.floor(x * n / tile.size), j = Math.floor(y * n / tile.size);
  const landcover = cls && i >= 0 && i < n && j >= 0 && j < n ? cls[j * n + i] : undefined;
  return regionalVernacularVariant({
    zone: tile.zone, e: tile.originX + x, n: tile.originY + y, style, archetype, area, levels, era, name,
    material, landcover, historic: building.tags?.historic, roofMaterial,
  });
}

export function usesTesouraRoof(building, tile, ring, area, era) {
  if (building.style !== STYLE.ALGARVE || tile.zone !== ZONE.MAINLAND || building.roofShape !== ROOF.HIPPED ||
      building.userData?.synthetic || (building.minHeight ?? 0) > .02 || building.flags & BF.PART ||
      building.tags?.['roof:material'] || building.tags?.['roof:shape']) return false;
  const [x, y] = plotCentre(ring);
  return taviraTesouraSite(tile.zone, tile.originX + x, tile.originY + y, building.style, building.archetype,
    area, building.levels, era, building.material);
}

export function hasNorthernSlateRoof(building, tile, ring, area, shape, era, seed) {
  if (tile.zone !== ZONE.MAINLAND || building.style !== STYLE.TRAS_OS_MONTES &&
      building.style !== STYLE.MINHO_GRANITE && building.style !== STYLE.BEIRA_GRANITE ||
      shape !== ROOF.GABLED && shape !== ROOF.HIPPED || !houses.has(building.archetype) ||
      building.levels > 3 || !(area >= 24 && area <= 235) || modernVernacularEra(era) ||
      building.flags & BF.PART || building.userData?.synthetic || building.roofColor >= 0) return false;
  const taggedRoof = building.tags?.['roof:material'];
  if (taggedRoof) return /^(slate|stone|schist)$/.test(taggedRoof);
  const [x, y] = plotCentre(ring);
  return hash32(seed, 0x6c6f7573) / 4294967296 <
    northernSlateShare(tile.zone, tile.originX + x, tile.originY + y, building.style);
}

export function facadeVariant(building, tile, ring, area, arch, style) {
  const { appearanceVariant, appearanceEra, caop } = building;
  if (Object.hasOwn(STYLE_VARIANTS, appearanceVariant)) return appearanceVariant;
  if (tile.zone !== ZONE.MAINLAND || (!houses.has(arch) && arch !== ARCH.POMBALINE_BLOCK) || area > 500) return '';
  const needsPalheiro = style === STYLE.AVEIRO_NOUVEAU && building.material === MAT.WOOD && area < 210 && houses.has(arch);
  const needsTerrace = style === STYLE.ALGARVE && building.roofShape === ROOF.FLAT && area < 180 && houses.has(arch) &&
    (building.levels ?? 1) <= 3 && (building.material == null || building.material === MAT.AUTO || building.material === MAT.PLASTER) &&
    appearanceEra !== '1960-1990' && appearanceEra !== '1990+';
  if (!needsPalheiro && !needsTerrace && (area < 28 || (appearanceEra && appearanceEra !== '1880-1930'))) return '';
  let x = 0, y = 0;
  for (const point of ring) { x += point[0]; y += point[1]; }
  x = tile.originX + x / ring.length;
  y = tile.originY + y / ring.length;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return '';
  const name = value => value?.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  if (needsPalheiro && (!caop?.municipality || name(caop.municipality) === 'ilhavo') &&
      isCostaNova(...unproject(tile.zone, x, y))) return 'costa-nova-palheiro';
  if (needsTerrace && Math.abs(x - olhaoE) < 450 && Math.abs(y - olhaoN) < 450 &&
      (!caop?.municipality || name(caop.municipality) === 'olhao') && (!caop?.freguesia || name(caop.freguesia) === 'olhao')) {
    const [lon, lat] = unproject(tile.zone, x, y);
    if (lon >= -7.847 && lon <= -7.838 && lat >= 37.023 && lat <= 37.03) return 'olhao-terrace';
  }
  if (area >= 28 && (!appearanceEra || appearanceEra === '1880-1930')) {
    return localCeramicVariant(tile.zone, x, y, undefined, undefined, caop?.municipality);
  }
  return '';
}

export const stripeFinish = 'timber-striped-on-white';
export function wallMaterial(finish) {
  if (finish.includes('granite')) return MAT.GRANITE;
  if (finish.includes('schist')) return MAT.SCHIST;
  if (finish === stripeFinish || finish.includes('timber')) return MAT.WOOD;
  if (finish.includes('concrete')) return MAT.CONCRETE;
  if (finish.includes('limestone')) return MAT.LIMESTONE;
  if (finish === 'stone-rubble') return MAT.STONE;
  return MAT.PLASTER;
}

export function balconyType(type) {
  if (type === 'none') return 0;
  if (/iron|balustrade/.test(type)) return 1;
  if (/timber/.test(type)) return 2;
  if (/projecting/.test(type)) return 3;
  return 4;
}

export function windowType(type) {
  if (/curved|round|arched|lancet|ogival/.test(type)) return 1;
  if (/sash/.test(type)) return 2;
  if (/grouped|horizontal|strip|ribbon/.test(type)) return 3;
  if (/slider|wide-recessed/.test(type)) return 4;
  return 0;
}

export function weightedIndex(entries, random) {
  if (entries.length < 2) return 0;
  let total = 0;
  for (const entry of entries) total += entry[1];
  let choice = random % total;
  for (let i = 0; i < entries.length; i++) {
    choice -= entries[i][1];
    if (choice < 0) return i;
  }
  return 0;
}

// Approximate the six industrial atlas motifs at building LOD.
const industrialTileColors = [0xc1bba4, 0xb5bfb3, 0xcbbeaa, 0xc3b18e, 0xbbc5c6, 0xc5b29d];
export function industrialTileColor(motif) {
  const pattern = PATTERNS[motif - 1];
  if (pattern?.family === 'industrial') return industrialTileColors[pattern.variant];
}

export function selectAzulejo(profile, seed, material, arch, probability = profile.azulejo.probability) {
  const { placement, families } = profile.azulejo;
  const forced = material === MAT.AZULEJO;
  if (!forced && (material !== MAT.AUTO ||
      [ARCH.GREENHOUSE, ARCH.INDUSTRIAL_SHED, ARCH.GARAGE_SHED, ARCH.AGRICULTURAL, ARCH.ROOF_ONLY,
        ARCH.FORTIFICATION, ARCH.RUIN, ARCH.TOWER].includes(arch) ||
      hash32(seed, 0x74696c65) / 4294967296 >= probability)) return [0, PLACEMENT.none];
  const family = families[weightedIndex(families, hash32(seed, 0x66616d69))]?.[0] ?? 'industrial';
  const options = patterns.get(family);
  const motif = options ? options[hash32(seed, 0x6d6f7469) % options.length] + 1 : 0;
  // Industrial repeats can fill an Aveiro wall; the botanical designs read as friezes.
  const field = forced || (placement === 'frieze' && family === 'industrial');
  return [motif, field ? PLACEMENT.field : PLACEMENT[placement]];
}
