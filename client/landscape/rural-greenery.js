import { LC, ROAD, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { BIOME, COVER } from './biomes.js';

export const RURAL_PLANT = Object.freeze({
  LEONTE_GRASS: 17, POPPY: 18, CROWN_DAISY: 19, UMBEL: 20, BUGLOSS: 21,
  MOSS: 22, IVY: 23, BRAMBLE: 24, PRICKLY_PEAR: 25, AGAVE: 26,
});
const P = RURAL_PLANT;
export const RURAL_PALETTES = [
  [.154, .278, .059], [.72, .041, .023], [.96, .67, .072], [.91, .86, .68], [.35, .19, .65],
  [.097, .185, .046], [.058, .139, .032], [.094, .179, .046], [.159, .31, .144], [.17, .29, .226],
];

export const LEONTE = Object.freeze({ e: -1134, n: 233130, radius: 1650 });
const MOIST = new Set([BIOME.MINHO, BIOME.TRAS_OS_MONTES, BIOME.BEIRAS, BIOME.DOURO]);
const SOUTH = new Set([BIOME.ALENTEJO, BIOME.ALGARVE]);
const OPEN = new Set([LC.GRASS, LC.SCRUB, LC.FARMLAND, LC.CORK_OAK, LC.OLIVE_GROVE, LC.DEFAULT]);
const leas = new Set([COVER.GRASS, COVER.SCRUB, COVER.HUMID_FOREST]);

export function isLeonte(tile, e, n) {
  return tile.zone === ZONE.MAINLAND && tile.biome === BIOME.MINHO &&
    (e - LEONTE.e) ** 2 + (n - LEONTE.n) ** 2 < LEONTE.radius ** 2;
}

export function countryRoad(cls) {
  return cls >= ROAD.SECONDARY && cls <= ROAD.SERVICE || cls === ROAD.TRACK;
}

export function leonteCover(lc, cover) {
  return leas.has(cover) && (lc === LC.GRASS || lc === LC.SCRUB ||
    lc === LC.FOREST_MIXED && cover === COVER.HUMID_FOREST);
}

const bloom = (season, start, end) => Math.max(0, Math.min(1, (season - start) / .04, (end - season) / .065));

// A narrow botanical strip follows the surveyed road or parcel edge.
// Independent patches avoid evenly spaced blooms and leave breaks for winter.
export function ruralFlowers({ biome, season, patch, seed, bank, meadow }) {
  const damp = MOIST.has(biome);
  const kind = meadow ? (patch < .32 ? P.CROWN_DAISY : patch < .68 ? P.UMBEL : P.BUGLOSS) :
    patch < (damp ? .23 : .39) ? P.POPPY : patch < .51 ? P.CROWN_DAISY :
      patch < .73 ? P.UMBEL : P.BUGLOSS;
  const flowers = kind === P.POPPY ? bloom(season, .23, .53) :
    kind === P.CROWN_DAISY ? bloom(season, .19, .59) :
      kind === P.UMBEL ? bloom(season, .28, damp ? .72 : .61) : bloom(season, .31, damp ? .69 : .61);
  if (flowers < .14) return;
  const tall = kind === P.BUGLOSS || kind === P.UMBEL;
  return { kind, flowers, height: (tall ? .37 : .29) + seed * .28,
    width: (tall ? .37 : .49) + seed * .24, density: bank ? .59 : .32, batch: 5 };
}

export function ruralEdge(tile, { lc, cover, park, crop, woods, edge, form, country }) {
  if (tile.zone !== ZONE.MAINLAND || park || crop || !country && form !== 4 ||
      edge < .39 || edge > 2.55 || !OPEN.has(lc) && !woods &&
      !(lc === LC.RESIDENTIAL && (cover === COVER.GRASS || cover === COVER.SCRUB))) return;
  if (!SOUTH.has(tile.biome) && !MOIST.has(tile.biome)) return;
  return { moist: MOIST.has(tile.biome), woody: woods || lc === LC.SCRUB, edge };
}

// Use only walls Landscape already draws. Exclude urban retaining structures,
// platform bases and tall landmark walls before generating auxiliary plants.
export function wallAnchors(data, model, stride) {
  if (data.zone !== ZONE.MAINLAND || !MOIST.has(data.biome) && !SOUTH.has(data.biome)) return [];
  return (data.groups ?? []).filter(group => group.model === model && group.lineId === undefined).flatMap(({ values }) => {
    const walls = [];
    for (let i = 0; i < values.length; i += stride) {
      const [x, h, z, yaw, length, height, width, material, seed, grade] = values.subarray(i, i + stride);
      if (length >= 1.2 && length < 45 && height >= .45 && height <= 1.44 &&
          width >= .23 && width < .95 && material >= 0 && material <= 4) {
        walls.push({ x, y: -z, h, yaw, length, height, width, material, seed, grade });
      }
    }
    return walls;
  });
}

export function wallPlant(tile, wall, seed) {
  const north = MOIST.has(tile.biome), south = SOUTH.has(tile.biome);
  if (north) {
    if (seed < .44) return { kind: P.MOSS, batch: 4, reach: 30, width: .68 + seed * .32, depth: .39,
      height: .075, lift: -.022, gap: wall.width * .55 + .13 };
    if (seed > .77) return { kind: seed > .90 ? P.BRAMBLE : P.IVY, batch: 6, reach: 41,
      width: 1.1 + .6 * seed, depth: .48 + .20 * seed, height: wall.height * (.55 + seed * .2),
      lift: wall.height * .44, gap: wall.width * .49 + .045, onWall: true };
  } else if (south && seed > .925) {
    const agave = seed > .964;
    return { kind: agave ? P.AGAVE : P.PRICKLY_PEAR, batch: 7, reach: 48, width: agave ? 1.31 : 1.16,
      depth: agave ? 1.20 : .67, height: agave ? .74 : 1.02 + (seed - .925) * 2.8,
      lift: -.025, gap: wall.width / 2 + .73 };
  }
}

export function wallSeed(tile, x, y, sign) {
  return hash32(Math.round((tile.originX + x) * 2), Math.round((tile.originY + y) * 2), sign, 312);
}

