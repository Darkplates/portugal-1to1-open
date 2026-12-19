import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { modernVernacularEra, STYLE_DATA } from '../../shared/style-data.js';

const schistHouse = STYLE_DATA[STYLE.BEIRA_SCHIST]['1755-1880'];
const brownTimber = [[0x654939, 65], [0x765844, 35]];
const blueTimber = [[0x305a8a, 57], [0x3e668f, 30], [0x674a39, 13]];
const villageHouse = {
  ...schistHouse,
  bays: { width: 2.7, rhythm: 'irregular' },
  window: { type: 'small-deep-casement', width: .23, height: .32 },
  door: 'recessed-timber',
  wall: { finish: 'schist-coursing', colors: [[0x64584d, 46], [0x706155, 30], [0x554d47, 24]] },
  trimColors: [[0x6a5e54, 60], [0x796c60, 40]],
  frameColors: brownTimber,
  shutters: { type: 'solid-timber', probability: 0, colors: brownTimber },
  balcony: { type: 'none', probability: 0 },
  groundFloors: [],
  decoration: ['dry-stone-schist'],
};
const piodaoHouse = { ...villageHouse, frameColors: blueTimber };
export const SCHIST_VILLAGE_PROFILES = [villageHouse, piodaoHouse];
export const VILLAGE_SLATE_COLORS = [[0x585451, 50], [0x615b55, 30], [0x4c4947, 20]];
const clay = schistHouse.roof.options.find(option => option.covering === 'clay-canal');

// Local OSM place anchors and core radii fitted to the mapped clusters. The
// percentages are visual defaults for untagged roofs, not an inventory.
const villages = [
  [-7.824757, 40.2295511, 200, 100, piodaoHouse],   // Piódão
  [-8.2259315, 40.0917262, 125, 35, villageHouse], // Talasnal
  [-8.2029032, 40.0812074, 115, 25, villageHouse], // Candal
  [-8.2359696, 40.0925826, 105, 30, villageHouse], // Casal Novo
  [-8.2325195, 40.0863804, 100, 30, villageHouse], // Chiqueiro
  [-8.1948177, 40.0937218, 115, 30, villageHouse], // Cerdeira
  [-8.273058, 40.062052, 115, 30, villageHouse],    // Gondramaz
  [-7.9239946, 40.1495764, 160, 100, villageHouse], // Fajão
  [-7.8136775, 40.2481141, 130, 85, villageHouse], // Foz d'Égua
  [-7.8050241, 40.0464608, 175, 35, villageHouse], // Janeiro de Baixo
].map(([lon, lat, radius, slateShare, profile]) => {
  const [e, n] = project(ZONE.MAINLAND, lon, lat);
  return { e, n, radius, slateShare, profile };
});

const houses = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.RURAL_HOUSE, ARCH.DETACHED_HOUSE,
  ARCH.TERRACED_HOUSE, ARCH.GARAGE_SHED]);
const stone = new Set([MAT.AUTO, MAT.SCHIST, MAT.STONE]);
const empty = [];

export function schistVillagesNearTile({ zone, originX, originY, size }) {
  if (zone !== ZONE.MAINLAND) return empty;
  return villages.filter(({ e, n, radius }) => e + radius >= originX && n + radius >= originY &&
    e - radius <= originX + size && n - radius <= originY + size);
}

export function schistVillageFinish(building, tile, ring, area, candidates, era, shape, seed) {
  const { tags, facadeArchetype, archetype, material = MAT.AUTO, levels } = building;
  if (building.style !== STYLE.BEIRA_SCHIST || !houses.has(facadeArchetype ?? archetype) ||
      !stone.has(material) || building.facadeColor >= 0 || !(area >= 12 && area <= 320) ||
      levels > 3 || (building.minHeight ?? 0) > .02 || building.landmark || building.appearanceVariant ||
      modernVernacularEra(era) || Number.parseInt(tags?.start_date, 10) >= 1960 ||
      building.flags & (BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS)) return undefined;
  const wallTag = tags?.['building:material'];
  if (wallTag && !/^(?:schist|slate|stone)$/i.test(wallTag)) return undefined;
  let x = 0, y = 0;
  for (const point of ring) { x += point[0]; y += point[1]; }
  const e = tile.originX + x / ring.length, n = tile.originY + y / ring.length;
  const village = candidates.find(({ e: east, n: north, radius }) => (e - east) ** 2 + (n - north) ** 2 <= radius ** 2);
  if (!village) return undefined;
  const pitched = shape === ROOF.GABLED || shape === ROOF.HIPPED || shape === ROOF.HALF_HIPPED || shape === ROOF.SKILLION;
  const roofTag = tags?.['roof:material']?.toLowerCase();
  const slate = pitched && (roofTag
    ? /^(?:schist|slate|stone)$/.test(roofTag)
    : !(building.roofColor >= 0) && hash32(seed, 0x6c6f7573) % 100 < village.slateShare);
  const canal = pitched && !slate && (!roofTag || /^(?:roof_tiles|tile|clay|terracotta)$/.test(roofTag));
  return { profile: village.profile, slate, canal, roof: canal ? clay : undefined };
}
