import { LC, ROOF, STYLE, TREE, ZONE } from './enums.js';
import { project, unproject } from './geo.js';
import { ERA_BANDS, STYLE_DATA, STYLE_DEFAULT_ERA, STYLE_VARIANTS } from './style-data.js';

export function styleProfile(style, era = null, variant = '') {
  if (Object.hasOwn(STYLE_VARIANTS, variant)) return STYLE_VARIANTS[variant];
  if (!Object.hasOwn(STYLE_DATA, style)) style = STYLE.DEFAULT;
  return STYLE_DATA[style][ERA_BANDS.includes(era) ? era : STYLE_DEFAULT_ERA[style]];
}

const white = 0xeee9da;
const limestone = 0xd7c9ae;
const granite = 0x8e8a82;
const basalt = 0x494647;
const terracotta = [0xa45239, 0xb86445, 0x924939];
const washedTile = [0x9c5e47, 0xb26d50, 0x855144];
const slate = [0x55545a, 0x666064, 0x4d4b52];
const concrete = [0x99938c, 0xb2aaa0, 0x827d78];
const green = 0x315747;
const brown = 0x634436;

function palette(facadeColors, trimColors, frameColors, roofColors, azulejoProbability,
  balconyType, floorHeight, groundFloorHeight, bayWidth, window, chimneyType, roofDefault,
  facadeTreatment = 'plaster') {
  return Object.freeze({
    facadeColors: Object.freeze(facadeColors.map(Object.freeze)),
    trimColors: Object.freeze(trimColors), frameColors: Object.freeze(frameColors),
    roofColors: Object.freeze(roofColors), azulejoProbability, balconyType,
    floorHeight, groundFloorHeight, bayWidth,
    windowWidth: window[0], windowHeight: window[1], chimneyType, roofDefault, facadeTreatment,
  });
}

export const STYLE_PALETTES = Object.freeze({
  [STYLE.DEFAULT]: palette([[white, 5], [0xd6c6ab, 2], [0xe3baa3, 1]], [limestone], [white, brown], terracotta, 0.04, 'iron', 3.05, 3.35, 3, [.42, .58], 'brick', ROOF.HIPPED),
  [STYLE.LISBOA_BAIXA_CHIADO]: palette([[0xe6be72, 4], [0xdeac9a, 3], [0xe5ca94, 4], [0xece1cb, 2]], [limestone, 0xd3c2a9], [green, white, brown], terracotta, .08, 'iron', 3.6, 4.5, 3.35, [.48, .69], 'brick', ROOF.HIPPED),
  [STYLE.LISBOA_ALFAMA_MOURARIA]: palette([[white, 4], [0xe0b7a4, 3], [0xe5c68e, 3], [0xb5c4ba, 2]], [limestone, white], [green, brown, white], washedTile, .22, 'iron', 2.85, 3.05, 2.45, [.36, .51], 'brick', ROOF.HIPPED),
  [STYLE.LISBOA_BAIRRO_ALTO]: palette([[white, 4], [0xe2c699, 3], [0xc5c9b4, 2], [0xd9aa9a, 2]], [limestone, white], [green, white, brown], terracotta, .30, 'iron', 3.15, 3.5, 2.85, [.42, .63], 'brick', ROOF.HIPPED),
  [STYLE.LISBOA_AVENIDAS]: palette([[0xe2cdb4, 4], [0xe7d9c2, 4], [0xdfa882, 2], [0xcebead, 2]], [limestone, 0xe9dbc6], [brown, 0x4c4946, white], washedTile, .07, 'bow', 3.3, 4, 3.4, [.56, .63], 'brick', ROOF.HIPPED, 'deco'),
  [STYLE.LISBOA_MODERN]: palette([[0xddd4c6, 4], [0xc1bcb4, 3], [0xd3a283, 2], [0xe9e5d9, 3]], [0xd8d4cb, 0x9f9e99], [0x65645f, white, 0x514b44], concrete, .02, 'enclosed', 2.95, 3.5, 3.4, [.59, .54], 'service', ROOF.FLAT),
  [STYLE.PORTO_HISTORIC]: palette([[0xe8c585, 4], [0xb66e57, 2], [0xb3c3cb, 2], [0xd7cdb5, 4], [0xd1a6a2, 2]], [granite, 0xadaba3], [white, green, brown], washedTile, .43, 'iron', 3.3, 3.9, 2.55, [.44, .69], 'brick', ROOF.HIPPED),
  [STYLE.PORTO_MODERN]: palette([[white, 4], [0xc5b6a5, 3], [0xc2bdb6, 3], [0xa78c7b, 1]], [granite, 0xd6d0c4], [white, 0x666561], concrete, .06, 'enclosed', 2.95, 3.5, 3.3, [.56, .55], 'service', ROOF.FLAT),
  [STYLE.COIMBRA]: palette([[white, 5], [0xe9cf9e, 2], [0xddb19c, 2]], [limestone, 0xc3b9a7], [green, white, brown], terracotta, .15, 'iron', 3.15, 3.55, 2.7, [.42, .61], 'brick', ROOF.HIPPED),
  [STYLE.MINHO_GRANITE]: palette([[0xa29c91, 4], [0xb1a99a, 3], [white, 3]], [granite, 0xb5ae9e], [green, white, brown], washedTile, .07, 'iron', 2.85, 3.15, 2.85, [.41, .56], 'stone', ROOF.HIPPED, 'granite'),
  [STYLE.TRAS_OS_MONTES]: palette([[0xb5a98f, 4], [0x96897e, 3], [white, 2]], [granite, 0xa39e92], [brown, green], washedTile, .01, 'wood', 2.7, 2.85, 2.65, [.34, .49], 'stone', ROOF.GABLED, 'granite'),
  [STYLE.BEIRA_SCHIST]: palette([[0x675a50, 4], [0x817060, 3], [0x726257, 3]], [0x9c8974, 0x5b524e], [0x457087, brown, green], slate, 0, 'wood', 2.65, 2.75, 2.45, [.34, .48], 'stone', ROOF.GABLED, 'schist'),
  [STYLE.BEIRA_GRANITE]: palette([[0xa59c8d, 5], [white, 3], [0xbeb39f, 2]], [granite, 0xb5ae9e], [green, brown, white], washedTile, .02, 'wood', 2.75, 2.9, 2.75, [.38, .52], 'stone', ROOF.GABLED, 'granite'),
  [STYLE.CENTRO_LITORAL]: palette([[white, 5], [0xe6c9a1, 2], [0xe6b59b, 2]], [limestone, white], [green, brown, white], terracotta, .10, 'iron', 2.95, 3.25, 2.9, [.43, .56], 'brick', ROOF.HIPPED),
  [STYLE.OESTE_RIBATEJO]: palette([[white, 6], [0xe8d7b4, 2], [0xdec0a0, 1]], [0xbe974b, 0x567a9a, limestone], [green, brown, white], terracotta, .08, 'iron', 2.85, 3.1, 2.85, [.41, .54], 'brick', ROOF.HIPPED, 'barra'),
  [STYLE.ALENTEJO_WHITE]: palette([[0xf0edde, 7], [0xe8e5d7, 3]], [0x356696, 0xc3993b, 0x8b9b75], [brown, green, white], washedTile, .01, 'none', 2.75, 3.05, 2.95, [.35, .50], 'massive', ROOF.GABLED, 'barra'),
  [STYLE.ALGARVE]: palette([[0xf2eee3, 7], [0xe8dfce, 3], [0xefceb2, 1]], [0xdbc39f, 0x6a8c9a, 0xcaa565], [white, green, brown], terracotta, .04, 'iron', 2.85, 3.15, 2.9, [.39, .53], 'lattice', ROOF.FLAT, 'barra'),
  [STYLE.MADEIRA]: palette([[white, 7], [0xe9c5a6, 2], [0xd8d4c8, 1]], [basalt, 0x716966], [white, green, brown], terracotta, .05, 'iron', 2.85, 3.1, 2.85, [.43, .58], 'brick', ROOF.HIPPED),
  [STYLE.AZORES]: palette([[white, 8], [0xd9dbd1, 2], [0xe8cfb4, 1]], [basalt, 0x5d5857], [white, green, brown], washedTile, .02, 'iron', 2.8, 3.05, 2.9, [.40, .56], 'stone', ROOF.GABLED),
  [STYLE.SINTRA_ROMANTIC]: palette([[0xe3c781, 4], [0xd9a99f, 3], [white, 4], [0xc9cfad, 2]], [limestone, 0xc0ad8e], [green, brown, white], terracotta, .13, 'iron', 3.15, 3.6, 3.05, [.44, .63], 'brick', ROOF.HIPPED),
  [STYLE.SUBURBAN_GENERIC]: palette([[white, 4], [0xd2c0ab, 3], [0xc29d83, 2], [0xbdb9b2, 2]], [0xb8ac9f, 0xd7d1c7], [0x777872, white, brown], concrete, .04, 'enclosed', 2.9, 3.25, 3.3, [.58, .54], 'service', ROOF.FLAT),
  [STYLE.AVEIRO_NOUVEAU]: palette([[white, 4], [0xa4b9b3, 3], [0xe2bc8f, 3], [0xc8958e, 2]], [limestone, white], [white, green, brown], terracotta, .38, 'iron', 3.1, 3.5, 2.85, [.44, .63], 'brick', ROOF.HIPPED, 'nouveau'),
  [STYLE.EVORA_HISTORIC]: palette([[0xf0ebdb, 7], [0xe7e0cc, 3]], [0xc79c44, 0xbda387, limestone], [green, brown, white], washedTile, .01, 'iron', 3.05, 3.45, 2.95, [.39, .55], 'massive', ROOF.HIPPED, 'barra'),
  [STYLE.BELEM]: palette([[white, 5], [0xe8d2aa, 3], [0xe4bca7, 2]], [limestone, 0xdbceb6], [green, white, brown], terracotta, .16, 'iron', 3.1, 3.5, 3, [.44, .60], 'brick', ROOF.HIPPED),
});

// [longitude, latitude]; priority is from neighbourhoods to countryside.
// These masks follow the built fabric and terrain instead of municipal limits.
const masks = [
  [STYLE.LISBOA_BAIXA_CHIADO, [[-9.1455,38.7088],[-9.1424,38.7068],[-9.1397,38.7069],[-9.1363,38.7063],[-9.1342,38.7073],[-9.1368,38.7107],[-9.1369,38.7131],[-9.1389,38.7148],[-9.1427,38.7125],[-9.145,38.7111]]],
  [STYLE.LISBOA_ALFAMA_MOURARIA, [[-9.1368,38.7107],[-9.1342,38.7073],[-9.1285,38.7092],[-9.1233,38.7132],[-9.1272,38.7171],[-9.1326,38.7167],[-9.1373,38.7160],[-9.1389,38.7148],[-9.1369,38.7131]]],
  [STYLE.LISBOA_BAIRRO_ALTO, [[-9.1506,38.7098],[-9.1455,38.7088],[-9.145,38.7111],[-9.1427,38.7125],[-9.1435,38.715],[-9.1465,38.7161],[-9.1502,38.7149]]],
  [STYLE.LISBOA_AVENIDAS, [[-9.1587,38.727],[-9.1487,38.7267],[-9.1412,38.731],[-9.132,38.7405],[-9.1424,38.7515],[-9.1584,38.751],[-9.1663,38.7427]]],
  [STYLE.BELEM, [[-9.2235,38.689],[-9.209,38.691],[-9.196,38.6925],[-9.1905,38.6969],[-9.1937,38.704],[-9.1975,38.7105],[-9.2114,38.7158],[-9.2242,38.7065]]],
  [STYLE.PORTO_HISTORIC, [[-8.6277,41.139],[-8.6205,41.1359],[-8.605,41.1392],[-8.6008,41.147],[-8.6078,41.1566],[-8.6186,41.1562],[-8.6266,41.151],[-8.6335,41.1456]]],
  [STYLE.COIMBRA, [[-8.4341,40.1961],[-8.4208,40.1966],[-8.4082,40.1982],[-8.409,40.2129],[-8.4212,40.2175],[-8.4326,40.2105]]],
  [STYLE.EVORA_HISTORIC, [[-7.9195,38.5653],[-7.9126,38.5632],[-7.9054,38.5671],[-7.9008,38.5727],[-7.9053,38.5766],[-7.912,38.5778],[-7.9189,38.5741]]],
  [STYLE.AVEIRO_NOUVEAU, [[-8.663,40.638],[-8.6516,40.634],[-8.641,40.637],[-8.6379,40.644],[-8.6465,40.651],[-8.6582,40.650]]],
  [STYLE.SINTRA_ROMANTIC, [[-9.416,38.773],[-9.386,38.769],[-9.365,38.781],[-9.368,38.802],[-9.394,38.823],[-9.417,38.813]]],
  [STYLE.LISBOA_MODERN, [[-9.239,38.713],[-9.227,38.698],[-9.187,38.699],[-9.134,38.703],[-9.101,38.727],[-9.085,38.774],[-9.110,38.798],[-9.154,38.793],[-9.197,38.774],[-9.232,38.756]]],
  [STYLE.PORTO_MODERN, [[-8.690,41.148],[-8.647,41.138],[-8.605,41.141],[-8.562,41.146],[-8.571,41.176],[-8.608,41.183],[-8.660,41.183],[-8.686,41.168]]],
  [STYLE.SUBURBAN_GENERIC, [[-9.476,38.688],[-9.372,38.673],[-9.275,38.701],[-9.251,38.754],[-9.195,38.798],[-9.125,38.826],[-9.105,38.896],[-9.047,38.906],[-9.014,38.855],[-9.057,38.807],[-9.087,38.734],[-9.175,38.695],[-9.293,38.743],[-9.334,38.803],[-9.400,38.805],[-9.433,38.774]]],
  [STYLE.SUBURBAN_GENERIC, [[-9.249,38.607],[-9.191,38.558],[-9.104,38.566],[-9.053,38.622],[-8.903,38.581],[-8.849,38.622],[-8.932,38.706],[-8.990,38.719],[-9.041,38.686],[-9.116,38.686],[-9.206,38.675]]],
  [STYLE.SUBURBAN_GENERIC, [[-8.745,41.186],[-8.703,41.111],[-8.652,41.074],[-8.529,41.079],[-8.504,41.133],[-8.515,41.180],[-8.541,41.237],[-8.621,41.266],[-8.702,41.240]]],
  [STYLE.ALGARVE, [[-9.11,36.84],[-7.18,36.84],[-7.37,37.53],[-7.71,37.46],[-8.05,37.45],[-8.37,37.36],[-8.77,37.45],[-9.08,37.50]]],
  [STYLE.BEIRA_SCHIST, [[-8.53,39.84],[-8.34,39.78],[-8.12,39.72],[-7.83,39.79],[-7.64,39.98],[-7.73,40.14],[-7.77,40.29],[-7.98,40.31],[-8.12,40.22],[-8.38,40.18],[-8.50,40.04]]],
  [STYLE.MINHO_GRANITE, [[-9.05,41.10],[-8.56,41.09],[-8.25,41.13],[-7.94,41.27],[-7.78,41.58],[-7.93,42.22],[-9.05,42.22]]],
  [STYLE.TRAS_OS_MONTES, [[-8.04,41.22],[-7.73,41.11],[-7.35,41.06],[-6.06,41.04],[-6.06,42.23],[-7.98,42.23],[-7.90,41.63]]],
  [STYLE.BEIRA_GRANITE, [[-8.47,40.23],[-8.15,40.00],[-7.71,39.85],[-6.69,39.90],[-6.41,40.71],[-6.57,41.20],[-7.62,41.15],[-7.95,41.09],[-8.23,40.95],[-8.44,40.69]]],
  [STYLE.OESTE_RIBATEJO, [[-9.59,38.65],[-9.22,38.62],[-8.81,38.76],[-8.50,38.79],[-8.29,38.94],[-8.01,39.37],[-8.07,39.63],[-8.38,39.84],[-8.72,39.73],[-9.03,39.71],[-9.32,39.73]]],
  [STYLE.ALENTEJO_WHITE, [[-9.28,37.14],[-7.03,37.15],[-6.68,38.17],[-6.86,39.99],[-7.98,39.89],[-8.29,39.70],[-8.48,39.14],[-8.78,38.84],[-9.31,38.51]]],
];

function bounded(points) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return { points, west: Math.min(...xs), east: Math.max(...xs), south: Math.min(...ys), north: Math.max(...ys) };
}

const regions = masks.map(([style, points]) => ({ style, ...bounded(points) }));
const costaNova = bounded([[-8.754,40.601],[-8.746,40.603],[-8.7435,40.6225],[-8.747,40.632],[-8.753,40.625]]);
const ceramicDistricts = [
  { west: -8.628, east: -8.614, south: 40.853, north: 40.865, municipality: 'ovar', variant: 'lisbon-azulejo' },
  { west: -7.795, east: -7.777, south: 41.158, north: 41.169, municipality: 'peso da regua', variant: 'porto-townhouse' },
  { west: -7.816, east: -7.796, south: 41.092, north: 41.103, municipality: 'lamego', variant: 'porto-townhouse' },
].map(district => {
  const { west, east, south, north } = district;
  const corners = [[west, south], [east, south], [west, north], [east, north]];
  return { ...district, projected: bounded(corners.map(point => project(ZONE.MAINLAND, ...point))) };
});

export function localCeramicVariant(zone, x, y, lon, lat, municipality) {
  if (zone !== ZONE.MAINLAND) return '';
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    if (!ceramicDistricts.some(({ projected: p }) =>
      x >= p.west && x <= p.east && y >= p.south && y <= p.north)) return '';
    [lon, lat] = unproject(zone, x, y);
  }
  const town = typeof municipality === 'string' ? municipality.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase() : '';
  return ceramicDistricts.find(d => lon >= d.west && lon <= d.east && lat >= d.south && lat <= d.north &&
    (!town || town === d.municipality))?.variant ?? '';
}

function contains({ points, west, east, south, north }, lon, lat) {
  if (lon < west || lon > east || lat < south || lat > north) return false;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j];
    const [bx, by] = points[i];
    if (Math.abs((bx - ax) * (lat - ay) - (by - ay) * (lon - ax)) < 1e-14 &&
        lon >= Math.min(ax, bx) && lon <= Math.max(ax, bx) && lat >= Math.min(ay, by) && lat <= Math.max(ay, by)) return true;
    if ((ay > lat) !== (by > lat) && lon < ax + (bx - ax) * (lat - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function isCostaNova(lon, lat) {
  return Number.isFinite(lon) && Number.isFinite(lat) && contains(costaNova, lon, lat);
}

export function styleAtLonLat(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return STYLE.DEFAULT;
  if (lon >= -31.5 && lon <= -24.8 && lat >= 36.8 && lat <= 40.1) return STYLE.AZORES;
  if (lon >= -17.5 && lon <= -15.7 && lat >= 32.3 && lat <= 33.25) return STYLE.MADEIRA;
  if (lon < -9.75 || lon > -6 || lat < 36.8 || lat > 42.25) return STYLE.DEFAULT;
  if (contains(costaNova, lon, lat)) return STYLE.AVEIRO_NOUVEAU;
  for (const region of regions) if (contains(region, lon, lat)) return region.style;
  return STYLE.CENTRO_LITORAL;
}

export function styleAt(zone, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return STYLE.DEFAULT;
  if (zone === ZONE.MADEIRA) return STYLE.MADEIRA;
  if (zone === ZONE.AZORES_W || zone === ZONE.AZORES_C || zone === ZONE.AZORES_E) return STYLE.AZORES;
  if (zone !== ZONE.MAINLAND) return STYLE.DEFAULT;
  return styleAtLonLat(...unproject(zone, x, y));
}

const urban = new Set([
  STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA, STYLE.LISBOA_BAIRRO_ALTO,
  STYLE.LISBOA_AVENIDAS, STYLE.LISBOA_MODERN, STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN,
  STYLE.COIMBRA, STYLE.BELEM, STYLE.AVEIRO_NOUVEAU, STYLE.SUBURBAN_GENERIC, STYLE.EVORA_HISTORIC,
]);

export function defaultTreeSpecies(style, lc) {
  if (lc === LC.CORK_OAK) return TREE.CORK_OAK;
  if (lc === LC.OLIVE_GROVE) return TREE.OLIVE;
  if (lc === LC.EUCALYPTUS) return TREE.EUCALYPTUS;
  if (lc === LC.WETLAND) return TREE.POPLAR;
  if (lc === LC.FOREST_CONIFER) {
    if (style === STYLE.AZORES || style === STYLE.MADEIRA) return TREE.CONIFER;
    return style === STYLE.ALGARVE || style === STYLE.ALENTEJO_WHITE ? TREE.STONE_PINE : TREE.MARITIME_PINE;
  }
  if (lc === LC.FOREST_BROADLEAF || lc === LC.FOREST_MIXED) {
    if (style === STYLE.MADEIRA || style === STYLE.AZORES) return TREE.LAUREL;
    if (style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC) return TREE.CORK_OAK;
    if (style === STYLE.ALGARVE) return TREE.HOLM_OAK;
    if (style === STYLE.TRAS_OS_MONTES || style === STYLE.BEIRA_GRANITE) return TREE.CHESTNUT;
    return TREE.OAK;
  }
  if (lc === LC.ORCHARD && (style === STYLE.ALGARVE || style === STYLE.MADEIRA)) return TREE.ORANGE;
  if (style === STYLE.ALENTEJO_WHITE) return TREE.HOLM_OAK;
  if (style === STYLE.ALGARVE || style === STYLE.MADEIRA) return TREE.PALM;
  if (style === STYLE.AZORES) return TREE.LAUREL;
  if (style === STYLE.BEIRA_SCHIST || style === STYLE.BEIRA_GRANITE) return TREE.CHESTNUT;
  if (urban.has(style)) return style === STYLE.LISBOA_AVENIDAS || style === STYLE.BELEM ? TREE.BROADLEAF : TREE.PLANE;
  return TREE.BROADLEAF;
}
