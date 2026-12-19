import { buildingStyleProfile } from '../../shared/archetypes.js';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { modernVernacularEra, yearFromStartDate } from '../../shared/style-data.js';
import { profileRows, TOWN_SASH_FINISH } from './appearance.js';
import { DISTRICT } from './district-finish.js';
import { openStairTriangles, openStoneStairSite, transmontanoStairs } from './exterior-stairs.js';
import { PERIOD_FRONT } from './period-fronts.js';
import { buildingCentre, nearestSettlement } from './settlement-heights.js';

// Family 15 also carries the island and coastal finishes. The low
// island and southern enable bits stay zero on inland facades. Bits 6
// and 8 identify the wall treatment, leaving the metro enable bit free.
export const INLAND_FINISH = 15360 | 128;
const GRANITE = 0, SCHIST = 1, BEIRA = 2, ALENTEJO = 3;
const north = STYLE.TRAS_OS_MONTES, beira = STYLE.BEIRA_GRANITE, south = STYLE.ALENTEJO_WHITE;
const houses = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.DETACHED_HOUSE,
  ARCH.RURAL_HOUSE, ARCH.TERRACED_HOUSE]);
const protectedFlags = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const homeTag = /^(yes|house|residential|detached|semidetached_house|terrace|farm|farmhouse|villa|cottage)$/i;
const limeTag = /^(plaster|render|whitewash|stucco)$/i;
const stoneTag = /^(stone|granite|schist|slate|masonry)$/i;
const wallStone = new Set([MAT.GRANITE, MAT.SCHIST, MAT.STONE]);
const slateTag = /^(slate|schist|stone|stone_slab)$/i;
const tileTag = /^(tiles?|roof_tiles|clay|terracotta|ceramic|ceramic_tiles|marselha|marseille|lusa)$/i;
const slateColors = [0x55595b, 0x5b5753, 0x616268, 0x5c5b62];
const graniteColors = [0x9d9585, 0xa49b8b, 0x90877a, 0xb0a391];
const schistColors = [0x807263, 0x897566, 0x8c7c70, 0x937e69];
const beiraLime = [0xf8f2e6, 0xf3ebdb, 0xeee7d9, 0xe9e3d6];

// Historic settlement centres and their catchments in metres. Rank gives
// small towns priority for exterior stairs and caps their frontage massing.
export const inlandSettlements = [
  ['braganca', '0402', north, 2, -6.7519, 41.8031, 650],
  ['miranda-do-douro', '0406', north, 1, -6.2736, 41.4948, 460],
  ['chaves', '1703', north, 2, -7.4705, 41.7400, 620],
  ['vila-real', '1714', north, 2, -7.7437, 41.2960, 650],
  ['montalegre', '1706', north, 1, -7.7917, 41.8235, 460],
  ['viseu', '1823', beira, 2, -7.9122, 40.6587, 630],
  ['guarda', '0907', beira, 2, -7.2676, 40.5373, 570],
  ['covilha', '0503', beira, 2, -7.5044, 40.2804, 590],
  ['beja', '0205', south, 2, -7.8632, 38.0146, 620],
  ['serpa', '0213', south, 1, -7.5985, 37.9447, 500],
  ['mertola', '0209', south, 1, -7.6644, 37.6385, 385],
  ['estremoz', '0704', south, 1, -7.5892, 38.8438, 520],
  ['elvas', '1207', south, 2, -7.1630, 38.8812, 590],
].map(([name, code, style, rank, lon, lat, reach]) => {
  const [e, n] = project(ZONE.MAINLAND, lon, lat);
  return { name, code, style, rank, e, n, reach };
});

export function inlandTownContext(environment, opts, buildingCount) {
  const { tile, detail } = environment;
  if (opts.inlandTowns === false || tile.zone !== ZONE.MAINLAND || tile.level !== 0 || detail !== 1 ||
      opts.quality !== 'high' && opts.quality !== 'medium') return;
  const { originX, originY, size } = tile;
  const nearby = inlandSettlements.map(s => ({ ...s, x:s.e-originX, y:s.n-originY }))
    .filter(({x,y,reach}) => x >= -reach && y >= -reach && x <= size+reach && y <= size+reach);
  if (!nearby.length && !tile.buildings?.some(b=>b.style===STYLE.TRAS_OS_MONTES)) return;
  let stairTriangles = Math.min(510, Math.max(285, Math.floor(buildingCount * 1.15)));
  return {
    find(b, { area, min, finish:f, eave, ground, era }) {
      if (!nearby.length) return;
      const tags = b.tags ?? {};
      const material = b.material ?? MAT.AUTO;
      if (!houses.has(b.facadeArchetype ?? b.archetype) || b.flags & protectedFlags || b.landmark ||
          b.userData?.synthetic || b.structureKind || min > .02 || b.minHeight > .02 ||
          f.key !== 'bld.facade' || f.variant || f.schist || f.porto || f.modern || f.village ||
          f.fabric || f.utility || (f.appearance[2] & ~DISTRICT) || f.appearance[3] || f.material === MAT.AZULEJO ||
          f.explicitColor || tags['building:colour'] || tags['building:color'] ||
          tags.colour || tags.color || tags.historic || tags.amenity || tags.office ||
          tags.building && !homeTag.test(tags.building) || modernVernacularEra(era) ||
          modernVernacularEra(b.appearanceEra) || yearFromStartDate(tags.start_date) >= 1960 ||
          !(area >= 18 && area <= 390 && b.levels >= 1 && eave-ground >= 2.2)) return;
      const [x,y] = buildingCentre(b);
      const settlement = nearestSettlement(nearby,x,y);
      if (!settlement || b.style !== settlement.style ||
          b.caop?.municipalityCode && b.caop.municipalityCode !== settlement.code) return;

      const painted = material === MAT.PLASTER || limeTag.test(tags['building:material'] ?? '');
      const stone = wallStone.has(material) || stoneTag.test(tags['building:material'] ?? '');
      if (material !== MAT.AUTO && !painted && !stone ||
          tags['building:material'] && !limeTag.test(tags['building:material']) && !stoneTag.test(tags['building:material']))
        return;
      const levels = b.levels;
      if (settlement.style === south && (stone || levels > 2 || eave-ground > 6.9) ||
          settlement.style === north && (painted || levels > (settlement.rank === 1 ? 2 : 3) || area > 250) ||
          settlement.style === beira && (levels > 4 || eave-ground > 13.2)) return;

      let kind = settlement.style === south ? ALENTEJO : BEIRA;
      if (settlement.style === north && !painted) {
        const stoneWord = tags['building:material'];
        const inferredSchist = material === MAT.AUTO && !stoneWord &&
          hash32(f.rawSeed,0x69736e64) % 100 < (settlement.rank === 1 ? 27 : 15);
        kind = material === MAT.SCHIST || /^(schist|slate)$/i.test(stoneWord ?? '') || inferredSchist ? SCHIST : GRANITE;
      }
      if (settlement.style === beira && stone) kind = material === MAT.SCHIST ? SCHIST : GRANITE;
      return { kind, rank:settlement.rank, north:settlement.style === north, hearth:kind === ALENTEJO };
    },
    stair(b, g, cellAllowance) {
      const f = g.finish, home = f.inland;
      const allowance = Math.min(stairTriangles,cellAllowance);
      if (!transmontanoStairs(b,g) || allowance < 170 ||
          modernVernacularEra(g.era) || modernVernacularEra(b.appearanceEra) ||
          yearFromStartDate(b.tags?.start_date) >= 1960 ||
          hash32(f.rawSeed,0x76617261) % 100 >= (home?.rank === 1 ? 44 : 27)) return;
      const site = openStoneStairSite(g.ring,b,f,g,environment);
      if (!site) return;
      const triangles = openStairTriangles(site);
      if (triangles > allowance) return;
      stairTriangles -= triangles;
      return { ...site, color:home?.kind === SCHIST || f.material === MAT.SCHIST ? 0x7d6a5a : 0x8e8477 };
    },
  };
}

export function removeInlandCeramics(b, f, linearBytes, mappedCeramics = false) {
  if (!transmontanoStairs(b,{finish:f}) || f.key !== 'bld.facade' || f.porto ||
      b.landmark || b.flags & protectedFlags ||
      (mappedCeramics && (b.material === MAT.AZULEJO ||
        /^(azulejos?|tiles?|ceramic_tiles)$/i.test(b.tags?.['building:material'] ?? ''))) ||
      !(f.material === MAT.AZULEJO || f.appearance[3] & 7 || f.appearance[1] & 256)) return;
  f.appearance[3] &= ~7;
  f.appearance[1] &= ~256;
  if (!(f.appearance[2] & 0x3c00)) f.appearance[2] &= ~(1023 | 0x4000);
  if (f.material !== MAT.AZULEJO) return;
  const tone = graniteColors[hash32(f.rawSeed,0x70656964)%graniteColors.length];
  f.material = MAT.GRANITE;
  f.color = tone;
  f.red = linearBytes[(tone >> 16) & 255];
  f.green = linearBytes[(tone >> 8) & 255];
  f.blue = linearBytes[tone & 255];
}

export function alentejoTrim(seed) {
  const pick = hash32(seed,0x62617272)%100;
  return pick < 14 ? 1 : pick < 28 ? 2 : pick < 33 ? 3 : 0;
}

export function finishInlandTown(b, g, home, linearBytes) {
  const f = g.finish;
  f.inland = home;
  f.appearance[1] |= TOWN_SASH_FINISH;
  f.appearance[2] |= INLAND_FINISH | ((home.kind & 1) << 6) | ((home.kind & 2) << 7);
  if (home.kind === ALENTEJO) {
    const trim = alentejoTrim(f.rawSeed);
    // Bits 3 and 5 are unused without an island or a southern wall kind.
    f.appearance[2] |= ((trim & 1) << 3) | ((trim & 2) << 4);
  }
  const beiraHouse = home.kind === BEIRA;
  if (beiraHouse) {
    f.appearance[1] |= PERIOD_FRONT;
    // Keep the measured grid while selecting the Beira opening and rail
    // patterns instead of the northern town fallback's timber joinery.
    if (f.profile.decoration.includes('minho-town'))
      f.appearance[0] = profileRows.get(buildingStyleProfile(f.arch,beira,g.era));
  }
  const schist = home.kind === SCHIST;
  const palette = beiraHouse ? beiraLime : home.north ? schist ? schistColors : graniteColors : null;
  if (palette && !(b.material > MAT.AUTO)) {
    const tone = palette[hash32(f.rawSeed,0x70656964)%palette.length];
    f.material = beiraHouse ? MAT.PLASTER : schist ? MAT.SCHIST : MAT.GRANITE;
    f.color = tone;
    f.red = linearBytes[(tone >> 16) & 255];
    f.green = linearBytes[(tone >> 8) & 255];
    f.blue = linearBytes[tone & 255];
  }

  const tags = b.tags ?? {}, covering = tags['roof:material'];
  if (home.north && g.pitch && g.roofShape === ROOF.GABLED && !g.pitch.faceBays &&
      !(b.roofColor >= 0) && !tags['roof:color'] && !tags['roof:colour'] &&
      (!covering || slateTag.test(covering) || tileTag.test(covering))) {
    const seed = hash32(f.rawSeed,0x6c6f7573);
    if (covering && tileTag.test(covering)) f.inlandSlate = false;
    else if (slateTag.test(covering ?? '') || !covering && !tags['roof:shape'] &&
        b.flags & BF.HEIGHT_ESTIMATED && home.kind === SCHIST && seed % 100 < 67) {
      f.inlandSlate = true;
      f.clay = slateColors[seed % slateColors.length];
    }
  }
}

export const inlandTownGLSL = {
  kind: `
  int inland = (motifWord & ${INLAND_FINISH}) == ${INLAND_FINISH}
    ? 1 + ((motifWord >> 6) & 1) + ((motifWord >> 7) & 2) : 0;`,
  paint: `
  if (inland == 4) {
    vec3 lime = mix(vec3(.894,.858,.790),vec3(.978,.960,.901),seed);
    int barraTone = ((motifWord >> 3) & 1) + ((motifWord >> 4) & 2);
    vec3 barra = barraTone == 1 ? vec3(.077,.210,.440) : barraTone == 2 ? vec3(.713,.433,.104) :
      barraTone == 3 ? vec3(.305,.069,.056) : lime * .94;
    float baseBand = bldLess(abovePavement,.36+.17*seed,pavementPx);
    float endBand = bldLess(buildingEdge,.082,footprint.x) * step(.53,seed);
    paint = mix(lime,barra,max(baseBand,endBand));
    trim = barra;
  }`,
  windows: `
  if (inland > 0 && !shop && !entry) {
    if (inland <= 2 && !district && !cutStone) halfSize = min(halfSize,vec2(.34,.47)/baySize);
    if (inland == 4) halfSize *= vec2(.86,.95);
  }`,
  casing: `
  if (inland == 4 && !shop && !arcade) surround = vec2(.081,.098)/baySize;`,
  reveal: `
  if (inland > 0 && inland <= 2 && !shop && !entry)
    reveal = min(halfSize*.39,vec2(.165,.194)/baySize);`,
  openings: `
  if (inland == 4 && !shop) surroundStone = trim;
  if (inland > 0 && inland <= 2 && !shop && !entry) {
    frame *= .64;
    glazing *= .64;
  }`,
};
