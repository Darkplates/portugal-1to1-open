import { LC, STYLE, ZONE } from '../../shared/enums.js';
import { project, unproject } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { styleAtLonLat } from '../../shared/regions.js';

export const BIOME = Object.freeze({
  DEFAULT: 0, DOURO: 1, MINHO: 2, TRAS_OS_MONTES: 3, BEIRAS: 4, RIBATEJO: 5,
  ALENTEJO: 6, ALGARVE: 7, COAST: 8, MADEIRA: 9, AZORES: 10,
});

export const COVER = Object.freeze({
  NONE: 0, GRASS: 1, ROCK: 2, DUNE: 3, SCRUB: 4, MARSH: 5, SALT: 6,
  CORN: 7, WHEAT: 8, RICE: 9, VINE: 10, TRELLIS: 11, TERRACE: 12, CURRAL: 13,
  PEAR: 14, CHESTNUT: 15, ALMOND: 16, OLIVE: 17, OLIVE_HEDGE: 18,
  CAROB: 19, FIG: 20, ORANGE: 21, BANANA: 22, POIO: 23, GREENHOUSE: 24,
  MONTADO: 25, PINE: 26, EUCALYPTUS: 27, LAUREL: 28, BURN: 29, FOREST: 30,
  HOLM_OAK: 31, CRYPTOMERIA: 32, SCHIST_TERRACE: 33, BANANA_POIO: 34, HUMID_FOREST: 35,
  TIDAL_MARSH: 36, TEA: 37, MADEIRA_POIO: 38, MADEIRA_BANANA_POIO: 39, MADEIRA_VINE_POIO: 40, QUARRY: 41,
});

export const CLOSED_CANOPY = new Set([COVER.FOREST, COVER.HUMID_FOREST, COVER.LAUREL,
  COVER.PINE, COVER.EUCALYPTUS, COVER.CRYPTOMERIA]);
export const isForestLandcover = lc => lc === LC.FOREST_MIXED || lc === LC.FOREST_CONIFER ||
  lc === LC.FOREST_BROADLEAF || lc === LC.EUCALYPTUS || lc === LC.CORK_OAK;

// These masks control appearance. Parcel boundaries and terrain still come from the tile.
const DOURO = [
  [-7.93, 41.06], [-7.60, 41.06], [-7.34, 41.00], [-6.91, 40.98], [-6.77, 41.07],
  [-6.82, 41.20], [-7.23, 41.24], [-7.69, 41.28], [-7.92, 41.23],
];
const within = (lon, lat, w, s, e, n) => lon >= w && lon <= e && lat >= s && lat <= n;
const mainlandForest = [
  [-9.49, 38.745, -9.353, 38.817], [-8.386, 40.353, -8.339, 40.394],
  [-8.24, 41.68, -7.98, 41.85], [-8.29, 40.017, -8.13, 40.128],
].map(area => zoneExtent(ZONE.MAINLAND, area));
const tronqueiraForest = zoneExtent(ZONE.AZORES_E, [-25.174, 37.779, -25.131, 37.814]);
const paddyDistricts = [
  // The Sado floodplain turns east before Alcácer. The upland between
  // these reaches is rejected by the height and grade checks.
  [-8.84, 38.356, -8.69, 38.462],
  [-8.71, 38.361, -8.46, 38.448],
  [-8.79, 38.865, -8.40, 39.035],
].map(area => zoneExtent(ZONE.MAINLAND, area));

export function paddyDistrictAt(zone, e, n) {
  if (zone !== ZONE.MAINLAND) return 0;
  for (let i = 0; i < paddyDistricts.length; i++) {
    const [west, south, east, north] = paddyDistricts[i];
    if (e >= west && e <= east && n >= south && n <= north) return i < 2 ? 1 : 2;
  }
  return 0;
}

export function intersectsPaddyDistrict(zone, e, n, size) {
  return zone === ZONE.MAINLAND && paddyDistricts.some(([w, s, east, north]) =>
    e < east && e + size > w && n < north && n + size > s);
}

function zoneExtent(zone, [w, s, e, n]) {
  const corners = [[w, s], [w, n], [e, s], [e, n]].map(([lon, lat]) => project(zone, lon, lat));
  const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export function isSintraForest(e, n) {
  return within(e, n, ...mainlandForest[0]);
}

// Coarse tiles can straddle these small districts. Classify their forest pixels
// in zone metres without doing an inverse projection for every mask sample.
export function forestRegionAt(region, zone, e, n) {
  if (zone === ZONE.MAINLAND) {
    const sintra = isSintraForest(e, n);
    const arboretum = sintra || within(e, n, ...mainlandForest[1]);
    const humidForest = arboretum || within(e, n, ...mainlandForest[2]) || within(e, n, ...mainlandForest[3]);
    if (sintra !== region.sintra || arboretum !== region.arboretum || humidForest !== region.humidForest) {
      return { ...region, sintra, arboretum, humidForest };
    }
  } else if (zone === ZONE.AZORES_E) {
    const tronqueira = within(e, n, ...tronqueiraForest);
    if (tronqueira !== region.tronqueira) return { ...region, tronqueira };
  }
  return region;
}

function inDouro(lon, lat) {
  let inside = false;
  for (let i = 0, j = DOURO.length - 1; i < DOURO.length; j = i++) {
    const [x, y] = DOURO[i], [u, v] = DOURO[j];
    if ((y > lat) !== (v > lat) && lon < x + (u - x) * (lat - y) / (v - y)) inside = !inside;
  }
  return inside;
}

export function biomeAt(zone, e, n, coastal = false) {
  let lon = 0, lat = 0;
  if (Number.isInteger(zone) && zone >= 0 && zone <= 4 && Number.isFinite(e) && Number.isFinite(n)) {
    [lon, lat] = unproject(zone, e, n);
  }
  const style = styleAtLonLat(lon, lat);
  let biome = BIOME.DEFAULT;
  if (zone === ZONE.MADEIRA) biome = BIOME.MADEIRA;
  else if (zone >= ZONE.AZORES_W && zone <= ZONE.AZORES_E) biome = BIOME.AZORES;
  else if (inDouro(lon, lat)) biome = BIOME.DOURO;
  else if (style === STYLE.ALGARVE) biome = BIOME.ALGARVE;
  else if (coastal || within(lon, lat, -9.13, 39.62, -8.91, 39.93)) biome = BIOME.COAST;
  else if (style === STYLE.MINHO_GRANITE) biome = BIOME.MINHO;
  else if (style === STYLE.TRAS_OS_MONTES) biome = BIOME.TRAS_OS_MONTES;
  else if (style === STYLE.BEIRA_GRANITE || style === STYLE.BEIRA_SCHIST || style === STYLE.CENTRO_LITORAL) biome = BIOME.BEIRAS;
  else if (style === STYLE.OESTE_RIBATEJO) biome = BIOME.RIBATEJO;
  else if (style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC) biome = BIOME.ALENTEJO;

  return forestRegionAt({
    biome, style, lon, lat,
    sintra: false, humidForest: false, arboretum: false, tronqueira: false,
    estrela: within(lon, lat, -7.80, 40.21, -7.38, 40.48),
    monsanto: within(lon, lat, -7.15, 40.01, -7.09, 40.06),
    alqueva: within(lon, lat, -8.00, 37.89, -7.14, 38.57),
    leziria: within(lon, lat, -9.04, 38.75, -8.55, 39.21),
    mondego: within(lon, lat, -8.85, 40.09, -8.45, 40.24),
    paddyDistrict: paddyDistrictAt(zone, e, n),
    granaryCountry: zone === ZONE.MAINLAND && (biome === BIOME.MINHO ||
      within(lon, lat, -8.34, 41.65, -7.65, 41.97)),
    madeiraIsland: zone === ZONE.MADEIRA && lon < -16.64,
    cryptomeria: zone === ZONE.AZORES_E ||
      zone === ZONE.AZORES_W && lat < 39.62 ||
      zone === ZONE.AZORES_C && within(lon, lat, -28.89, 38.35, -28.00, 38.65),
    pico: zone === ZONE.AZORES_C && within(lon, lat, -28.58, 38.36, -28.00, 38.58),
    border: biome === BIOME.MINHO && (lat > 41.80 || (lat > 41.65 && lon > -8.28)),
  }, zone, e, n);
}

export function textKey(text) {
  return (typeof text === 'string' ? text : '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function speciesHint(text) {
  if (!text) return COVER.NONE;
  if (/\bolive\b|\boliva(?:l|is)\b|\bolea\b/.test(text)) return COVER.OLIVE;
  if (/amendo|almond|dulcis/.test(text)) return COVER.ALMOND;
  if (/castan|chestnut/.test(text)) return COVER.CHESTNUT;
  if (/peral|pera rocha|pear|pyrus/.test(text)) return COVER.PEAR;
  if (/carob|alfarro[bv]|ceratonia/.test(text)) return COVER.CAROB;
  if (/figueir|figs?|ficus/.test(text)) return COVER.FIG;
  if (/laranj|orang|citrus|citrin/.test(text)) return COVER.ORANGE;
  if (/banan|musa/.test(text)) return COVER.BANANA;
  if (/eucalipt|eucalypt/.test(text)) return COVER.EUCALYPTUS;
  if (/criptomer|cryptomer/.test(text)) return COVER.CRYPTOMERIA;
  if (/azinheir|holm oak|quercus (?:ilex|rotundifolia)/.test(text)) return COVER.HOLM_OAK;
  if (/sobreir|cork oak|quercus suber/.test(text)) return COVER.MONTADO;
  if (/lauriss?ilva|laurel|loureir|laurus novocanariensis/.test(text)) return COVER.LAUREL;
  if (/\b(?:pine|pinus)\b|pinhal|pinheiro/.test(text)) return COVER.PINE;
  if (/arroz|\brice\b|oryza/.test(text)) return COVER.RICE;
  if (/milho|maize|\bcorn\b|zea mays/.test(text)) return COVER.CORN;
  if (/trigo|wheat|triticum/.test(text)) return COVER.WHEAT;
  if (/estufas?|greenhouses?/.test(text)) return COVER.GREENHOUSE;
  return COVER.NONE;
}

export function coverFor(lc, region, height, slope, id, hint = '', leafType = '') {
  const { biome } = region;
  if (lc === LC.VINEYARD) {
    if (region.pico && height < 240) return COVER.CURRAL;
    if (biome === BIOME.DOURO && slope >= 0.18) return COVER.TERRACE;
    if (biome === BIOME.MADEIRA && slope >= 0.17) return COVER.POIO;
    if (region.style === STYLE.BEIRA_SCHIST && slope >= 0.24) return COVER.SCHIST_TERRACE;
    return biome === BIOME.MINHO ? COVER.TRELLIS : COVER.VINE;
  }
  if (lc === LC.OLIVE_GROVE || lc === LC.ORCHARD || lc === LC.FARMLAND) {
    const variation = hash32(id) / 4294967296;
    const known = lc === LC.OLIVE_GROVE ? COVER.OLIVE : speciesHint(hint);
    if (biome === BIOME.MADEIRA && (known === COVER.BANANA ||
        (!known && region.madeiraIsland && lc === LC.ORCHARD && height >= 0 && height < 300))) {
      return slope >= 0.19 ? COVER.BANANA_POIO : COVER.BANANA;
    }
    if (known === COVER.OLIVE) {
      return region.alqueva && slope < 0.15 && (/sebe|hedge|super.?intens/.test(hint) ||
        (!/tradicion|sequeiro|rainfed/.test(hint) && variation < 0.60))
        ? COVER.OLIVE_HEDGE : COVER.OLIVE;
    }
    if (biome === BIOME.MADEIRA && slope >= 0.19 && !known) return COVER.POIO;
    if (known === COVER.RICE) return slope < 0.065 ? COVER.RICE : COVER.WHEAT;
    if (known) return known;
    if (lc === LC.ORCHARD) {
      if (biome === BIOME.MADEIRA) return height >= 450 ? COVER.CHESTNUT : COVER.PEAR;
      if (biome === BIOME.DOURO || biome === BIOME.TRAS_OS_MONTES) return height >= 540 ? COVER.CHESTNUT : COVER.ALMOND;
      if (biome === BIOME.ALGARVE) return [COVER.CAROB, COVER.ALMOND, COVER.FIG, COVER.ORANGE][Math.floor(variation * 4)];
      if (biome === BIOME.BEIRAS && height > 490) return COVER.CHESTNUT;
      return COVER.PEAR;
    }
    if (biome === BIOME.AZORES) return COVER.GRASS;
    if (biome === BIOME.MINHO) return COVER.CORN;
    if (region.paddyDistrict && height >= -0.5 && height < (region.paddyDistrict === 1 ? 12 : 26) &&
        slope < 0.045 && variation < (region.paddyDistrict === 1 ? 0.92 : 0.81)) return COVER.RICE;
    if ((region.leziria || region.mondego) && height >= 0 && height < 13 &&
        slope < 0.038 && variation < 0.55) return COVER.RICE;
    return COVER.WHEAT;
  }
  if (lc === LC.SAND) return COVER.DUNE;
  if (lc === LC.ROCK) return COVER.ROCK;
  if (lc === LC.QUARRY) return COVER.QUARRY;
  if (lc === LC.WETLAND) return COVER.MARSH;
  if (lc === LC.SALT_PAN) return COVER.SALT;
  if (lc === LC.SCRUB) return COVER.SCRUB;
  if (lc === LC.CORK_OAK) return speciesHint(hint) === COVER.HOLM_OAK ? COVER.HOLM_OAK : COVER.MONTADO;
  if (isForestLandcover(lc)) {
    if (/ardid|queimad|burnt|burned/.test(hint)) return COVER.BURN;
    if (lc === LC.EUCALYPTUS) return COVER.EUCALYPTUS;
    const known = speciesHint(hint);
    if (known === COVER.EUCALYPTUS || known === COVER.PINE || known === COVER.CRYPTOMERIA ||
        known === COVER.MONTADO || known === COVER.HOLM_OAK || known === COVER.LAUREL) return known;
    if (region.arboretum && /cedr|cupressus lusitanica|sequoi|araucaria/.test(hint)) return COVER.HUMID_FOREST;
    if (lc === LC.FOREST_MIXED && leafType === 'needleleaved') lc = LC.FOREST_CONIFER;
    if (lc === LC.FOREST_MIXED && leafType === 'broadleaved') lc = LC.FOREST_BROADLEAF;
    if (lc === LC.FOREST_CONIFER) return biome === BIOME.AZORES && region.cryptomeria ? COVER.CRYPTOMERIA : COVER.PINE;
    if (lc === LC.FOREST_MIXED && region.tronqueira && height >= 400 && height < 750) return COVER.CRYPTOMERIA;
    if (region.madeiraIsland && height >= 280 && height < 1450) return COVER.LAUREL;
    if (region.humidForest) return COVER.HUMID_FOREST;
    if (biome === BIOME.ALENTEJO) return COVER.HOLM_OAK;
    if (known === COVER.CHESTNUT || biome === BIOME.TRAS_OS_MONTES && height > 540) return COVER.CHESTNUT;
    return COVER.FOREST;
  }
  if (lc === LC.GRASS || lc === LC.DEFAULT) return COVER.GRASS;
  return COVER.NONE;
}

export const SEASON_WINDOWS = Object.freeze({
  dry: [0.35, 0.58, 0.73, 0.92],
  leaves: [0.21, 0.34, 0.80, 0.94],
  autumn: [0.70, 0.86, 0.87, 0.96],
  almond: [0.08, 0.14, 0.22, 0.25],
  hydrangea: [0.39, 0.50, 0.71, 0.80],
  harvest: [0.49, 0.62, 0.85, 0.96],
  riceFlood: [0.30, 0.37, 0.61, 0.74],
  riceCanopy: [0.39, 0.49, 0.70, 0.79],
  orangeBlossom: [0.20, 0.26, 0.33, 0.40],
  saltHarvest: [0.49, 0.54, 0.73, 0.80],
});

export function seasonState(season) {
  const t = Number.isFinite(season) ? ((season % 1) + 1) % 1 : 0;
  const smooth = (a, b) => {
    const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
  return Object.fromEntries(Object.entries(SEASON_WINDOWS).map(([name, [a, b, c, d]]) =>
    [name, smooth(a, b) * (1 - smooth(c, d))]));
}
