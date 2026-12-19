import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { buildingStyleProfile, floorHeights, hash32, nominalRoofRise, roofOptionFor } from '../../shared/archetypes.js';

function rectangle(x, y, w, d) {
  return [x-w/2,y-d/2,x+w/2,y-d/2,x+w/2,y+d/2,x-w/2,y+d/2];
}

const dimensions = {
  [ARCH.POMBALINE_BLOCK]: [17, 15, 5, ROOF.MANSARD],
  [ARCH.HISTORIC_TOWNHOUSE]: [6, 13, 4, ROOF.HIPPED],
  [ARCH.ART_DECO_APARTMENT]: [18, 12, 4, ROOF.HIPPED],
  [ARCH.MODERN_APARTMENT]: [22, 12, 5, ROOF.FLAT],
  [ARCH.CONTEMPORARY]: [17, 15, 5, ROOF.FLAT],
  [ARCH.TOWER]: [15, 12, 12, ROOF.FLAT],
  [ARCH.DETACHED_HOUSE]: [10, 8, 2],
  [ARCH.RURAL_HOUSE]: [14, 8, 1],
  [ARCH.TERRACED_HOUSE]: [7, 11, 2],
  [ARCH.CHURCH]: [11, 23, 1, ROOF.GABLED],
  [ARCH.CHAPEL]: [5, 9, 1, ROOF.GABLED],
  [ARCH.FORTIFICATION]: [19, 17, 2, ROOF.FLAT],
  [ARCH.PALACE]: [24, 16, 3, ROOF.HIPPED],
  [ARCH.CIVIC]: [18, 13, 3, ROOF.HIPPED],
  [ARCH.RETAIL_BOX]: [23, 19, 1, ROOF.FLAT],
  [ARCH.INDUSTRIAL_SHED]: [25, 16, 1, ROOF.SAWTOOTH],
  [ARCH.AGRICULTURAL]: [15, 9, 1, ROOF.GABLED],
  [ARCH.GARAGE_SHED]: [7, 5, 1, ROOF.SKILLION],
  [ARCH.GREENHOUSE]: [22, 11, 1, ROOF.ROUND],
  [ARCH.SPORTS_HALL]: [24, 19, 1, ROOF.ROUND],
  [ARCH.TRANSPORT]: [27, 16, 1, ROOF.SKILLION],
  [ARCH.RUIN]: [13, 10, 1, ROOF.NONE],
  [ARCH.WINDMILL]: [7, 7, 1, ROOF.CONE],
  [ARCH.ROOF_ONLY]: [15, 10, 0, ROOF.FLAT],
  [ARCH.KIOSK]: [4, 4, 1, ROOF.PYRAMIDAL],
  [ARCH.MONASTERY]: [24, 22, 2, ROOF.HIPPED],
  [ARCH.HOTEL]: [22, 14, 5, ROOF.HIPPED],
  [ARCH.SCHOOL]: [23, 14, 2, ROOF.HIPPED],
  [ARCH.HOSPITAL]: [26, 17, 4, ROOF.FLAT],
  [ARCH.MARKET_HALL]: [24, 15, 1, ROOF.HALF_HIPPED],
};

export const REGIONAL_CATALOGUE = Object.freeze([
  ['alentejo-monte', ARCH.RURAL_HOUSE, STYLE.ALENTEJO_WHITE, [14, 8, 1, ROOF.GABLED]],
  ['sao-miguel-chimney', ARCH.RURAL_HOUSE, STYLE.AZORES, [10, 7, 1, ROOF.GABLED]],
  ['terceira-imperio', ARCH.CHAPEL, STYLE.AZORES, [4.5, 6, 1, ROOF.GABLED]],
  ['minho-solar', ARCH.PALACE, STYLE.MINHO_GRANITE, [17, 10, 2, ROOF.HIPPED]],
  ['funchal-quinta', ARCH.PALACE, STYLE.MADEIRA, [15, 11, 2, ROOF.HIPPED]],
  ['santana-thatch', ARCH.RURAL_HOUSE, STYLE.MADEIRA, [5.4, 6.7, 1, ROOF.GABLED]],
]);

function catalogueBuilding(arch, style, x, y, id, regional = '', example = dimensions[arch] ?? [12, 10, 2]) {
  const seed = hash32(id);
  const striped = style === STYLE.AVEIRO_NOUVEAU && arch === ARCH.DETACHED_HOUSE;
  const appearanceVariant = regional || (striped ? 'costa-nova-palheiro' : '');
  const profile = buildingStyleProfile(arch, style, null, appearanceVariant);
  const [w, d, levels, exampleRoof] = example;
  const option = roofOptionFor(profile, seed, exampleRoof ?? null);
  const roofShape = exampleRoof ?? option?.shape ?? ROOF.HIPPED;
  let ring = rectangle(x, y, w, d);
  if (arch === ARCH.WINDMILL || arch === ARCH.KIOSK) {
    const n = arch === ARCH.WINDMILL ? 14 : 8;
    ring = [];
    for (let i = 0; i < n; i++) ring.push(x + w / 2 * Math.cos(i * 2 * Math.PI / n), y + d / 2 * Math.sin(i * 2 * Math.PI / n));
  } else if (arch === ARCH.RUIN) {
    ring = [x-7,y-5,x+6,y-5,x+6,y-3,x-3,y-3,x-3,y+5,x-7,y+5];
  }
  const holes = arch === ARCH.MONASTERY || arch === ARCH.FORTIFICATION ? [rectangle(x, y, w * .51, d * .48)] : [];
  const floor = floorHeights(arch, style, w * d, seed, profile);
  const thatch = regional === 'santana-thatch';
  const roofHeight = thatch ? Math.min(w, d) * .79 : nominalRoofRise(roofShape, Math.min(w, d), option, seed);
  const height = thatch ? .32 + roofHeight : floor.ground + Math.max(0, levels - 1) * floor.floor + roofHeight;
  const modernGlass = arch === ARCH.TOWER || arch === ARCH.CONTEMPORARY;
  const material = modernGlass ? MAT.GLASS : striped ? MAT.WOOD : MAT.AUTO;
  const flags = (thatch ? BF.HEIGHT_ESTIMATED : 0) |
    ([ARCH.POMBALINE_BLOCK, ARCH.HISTORIC_TOWNHOUSE, ARCH.PALACE, ARCH.MONASTERY].includes(arch) ? BF.HISTORIC : 0) |
    ([ARCH.POMBALINE_BLOCK, ARCH.HOTEL, ARCH.RETAIL_BOX].includes(arch) ? BF.HAS_SHOPS : 0);
  return { id, ring, holes, height, minHeight: arch === ARCH.ROOF_ONLY ? height - .22 : 0,
    roofHeight, roofShape, roofDirection: -1, levels, baseZ: .08, groundZ: .08, archetype: arch, style,
    material, facadeColor: -1, roofColor: -1, flags, seed, appearanceVariant };
}

export function createCatalogue(spacing, { regional = false } = {}) {
  const entries = [];
  for (const style of Object.values(STYLE)) {
    for (const arch of Object.values(ARCH)) {
      entries.push(catalogueBuilding(arch, style, arch * spacing, style * spacing, entries.length + 1));
    }
  }
  if (regional) {
    const row = Object.keys(STYLE).length;
    for (const [column, [variant, arch, style, example]] of REGIONAL_CATALOGUE.entries()) {
      entries.push(catalogueBuilding(arch, style, column * spacing, row * spacing, entries.length + 1, variant, example));
    }
  }
  return entries;
}
