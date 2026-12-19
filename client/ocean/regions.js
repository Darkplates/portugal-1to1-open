import { ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';

const ellipse = (lon, lat, along, across, radians, inner) =>
  Object.freeze([...project(ZONE.MAINLAND, lon, lat), along, across,
    Math.cos(radians), Math.sin(radians), inner]);

// Each successive ellipse extends the same estuary further upstream.
export const TAGUS_REGIONS = Object.freeze([
  ellipse(-9.155, 38.685, 10600, 1850, 0.18, 0.28),
  ellipse(-9.028, 38.768, 15700, 6450, 1.0, 0.35),
  // The north bank from Alcântara past Cais do Sodré to the inner basin.
  ellipse(-9.137, 38.702, 7750, 1450, 0.43, 0.32),
]);
export const DOURO_REGIONS = Object.freeze([
  ellipse(-8.607, 41.137, 6500, 1060, -0.02, 0.24),
  ellipse(-8.558, 41.097, 4800, 1100, -0.62, 0.24),
]);
// E/N metres. The channel runs west through the mouth between the breakwaters.
// The offshore centreline and widening are an approximation of an ebb plume.
// Each row gives the east coordinate, centre northing, half width and strength.
export const DOURO_OUTFLOW = [
  [-46700, 164280, 330, 0],
  [-46050, 164220, 245, 0.18],
  [-45580, 164200, 178, 0.67],
  [-45150, 164180, 570, 1],
  [-44750, 164100, 870, 1],
  [-44450, 163820, 980, 1],
  [-44000, 163860, 710, 1],
  [-43500, 164050, 570, 1],
  [-43000, 164270, 425, 1],
  [-42500, 164350, 240, 1],
  [-41750, 164030, 240, 1],
  [-41250, 163870, 240, 0.85],
  [-40750, 163470, 260, 0],
];
// Cross sections of the OSM Gargalo do Tejo outline. Extend the inner-basin
// profile through the throat, then fade it before the exposed Cascais coast.
export const TAGUS_OUTLET = [
  [-105200, -109870, 710, 0],
  [-102700, -109390, 975, 0.55],
  [-100600, -109130, 1700, 0.92],
  [-97800, -108930, 2180, 1],
  [-94800, -108750, 1430, 1],
  [-92100, -108460, 1470, 1],
  [-90700, -108100, 1750, 0],
];
// Sado entrance and inner basin. The open face of Tróia lies outside the core.
const SADO_REGIONS = [
  ellipse(-8.925, 38.477, 6300, 2250, 0.28, 0.43),
  ellipse(-8.783, 38.452, 12500, 3800, -0.18, 0.42),
];
// Ria Formosa follows the inner, landward side of the barrier islands.
const FORMOSA_REGIONS = [
  ellipse(-7.985, 37.017, 9200, 1980, -0.30, 0.62),
  ellipse(-7.872, 36.993, 9650, 1540, 0.28, 0.58),
  ellipse(-7.697, 37.077, 11400, 1800, 0.55, 0.54),
];
export const ESTUARIES = Object.freeze([...TAGUS_REGIONS, ...DOURO_REGIONS, ...SADO_REGIONS, ...FORMOSA_REGIONS]);
// Exact v10 polygons for water already covered by the Ocean pass, including
// the Tagus relation that closes the mask gaps at Belém.
export const TAGUS_MOUTH_AREA = -22661194;
const tidalAreaRegion = new Map([
  [TAGUS_MOUTH_AREA, 'tagus'], [-1416436, 'tagus'], [-2805665, 'tagus'],
  [-21295642, 'douro'], [-17739670, 'sado'], [-4008240, 'aveiro'], [-3970961, 'aveiro'],
  [-17744685, 'ria-formosa'],
]);
export const ESTUARY_AREAS = new Set(tidalAreaRegion.keys());
export const CLEAR_LAGOON = 'ria-formosa';
// PTT1 stores these OSM harbour polygons as AREA.WATER. Horta's port relation
// extends beyond its marina polygons. Lagos way 460497045 is a tagged marina
// whose natural=water tag takes precedence over leisure=marina in the bake.
export const HARBOUR_WATER_IDS = new Set([
  -19252288, -19252240, -19252206, -11155346, -10044644, -8265587, -4843573, -4830182,
  24789656, 40216017, 460497045, 562780666, 586677228, 654300755, 696728458, 725143847, 838603947, 975230638,
  1102313554, 1226716238, 1226716239, 1288344564, 1338615916, 1339868358, 1453191943,
  1556567571, 1556605533, 1556608760, 1556608761,
]);

// Coarse tiles lack the mapped polygons. Only use these tighter, landward
// bounds for surf exposure, independently of the broader optical plumes.
const BELEM_E = project(ZONE.MAINLAND, -9.215, 38.692)[0];
const DOURO_INLET_E = project(ZONE.MAINLAND, -8.6744, 41.143)[0];
const TAGUS_INLET = ellipse(-9.195, 38.686, 2800, 1400, 0.20, 0.55);
const DOURO_INLET = ellipse(-8.660, 41.141, 2150, 690, 0.12, 0.48);
const AVEIRO_REGIONS = [
  ellipse(-8.715, 40.689, 8500, 2040, 1.15, 0.47),
  ellipse(-8.718, 40.596, 8000, 1940, 1.13, 0.47),
];
const namedCoastRegions = [
  ['tagus', [...TAGUS_REGIONS, TAGUS_INLET]], ['douro', [...DOURO_REGIONS, DOURO_INLET]],
  ['sado', SADO_REGIONS], ['aveiro', AVEIRO_REGIONS], [CLEAR_LAGOON, FORMOSA_REGIONS],
];
const nearTile = ([e, n, reach], x, y, size) =>
  e + reach >= x && e - reach <= x + size && n + reach >= y && n - reach <= y + size;

/** Source identity for disjoint tidal reaches, including coarse tiles without polygons. */
export function tidalRegionForTile({ zone, originX, originY, size, areas }) {
  if (zone !== ZONE.MAINLAND) return undefined;
  for (const { id } of areas ?? []) {
    const region = tidalAreaRegion.get(id);
    if (region) return region;
  }
  const e = originX + size / 2, n = originY + size / 2;
  let region, best = -Infinity;
  for (const [name, rows] of namedCoastRegions) for (const row of rows) {
    if (!nearTile(row, originX, originY, size)) continue;
    const weight = ellipseWeight(row, e, n);
    // Near a regional boundary the centre can be dry while a tile
    // corner still includes that estuary. Prefer the closest region.
    const match = weight || -Math.hypot((e - row[0]) / row[2], (n - row[1]) / row[2]);
    if (match <= best) continue;
    best = match;
    region = name;
  }
  return region;
}

function shelteredMarine(row, east, north) {
  if (row === TAGUS_INLET || TAGUS_REGIONS.includes(row)) {
    return east >= BELEM_E && ellipseWeight(row, east, north) > 0.06;
  }
  if (row === DOURO_INLET || DOURO_REGIONS.includes(row)) {
    return east >= DOURO_INLET_E && ellipseWeight(row, east, north) > 0.06;
  }
  return !AVEIRO_REGIONS.includes(row) && ellipseWeight(row, east, north) > 0.86;
}

/** A single convex sheltered region must contain all four corners. */
export function isShelteredSeaTile(east, north, size) {
  return [...ESTUARIES, TAGUS_INLET, DOURO_INLET].some(row =>
    shelteredMarine(row, east, north) && shelteredMarine(row, east + size, north) &&
    shelteredMarine(row, east, north + size) && shelteredMarine(row, east + size, north + size));
}

export function coastShelterForTile(x, y, size) {
  const nearby = [...ESTUARIES, TAGUS_INLET, DOURO_INLET, ...AVEIRO_REGIONS].filter(row => nearTile(row, x, y, size));
  if (!nearby.length) return null;
  return (east, north, sea) => nearby.some(row => sea ? shelteredMarine(row, east, north) :
    ellipseWeight(row, east, north) > 0.06);
}
// The focus is just offshore of Praia do Norte, north of the São Miguel headland.
export const NAZARE = ellipse(-9.0908, 39.6090, 1550, 900, -0.24, 0.26);
export const ALGARVE = Object.freeze(project(ZONE.MAINLAND, -8.97, 37.18));
export const REGIONS = Object.freeze([...ESTUARIES, NAZARE]);

// Breakwater interiors traced against the national landcover and OSM breakwaters.
// Baked AREA.MARINA supplies this treatment wherever a marina polygon is present.
export const PORT_BASINS = Object.freeze({
  0: [
    // Leixões outer and inner basins.
    [-48505, 168055, -48285, 167755, -47420, 167685, -46950, 169010,
      -46225, 169710, -46140, 169980, -46720, 169975, -47500, 169110, -48055, 168730],
    // Sines fishing harbour and Terminal XXI behind Molhe Leste.
    [-64960, -190445, -64690, -190690, -64130, -190625, -63995, -190330, -64450, -190225],
    [-64450, -191935, -64170, -192270, -63760, -192600, -63510, -192475,
      -63280, -191790, -63610, -191500, -64125, -191575],
    // Cascais, inside the outer marina arms (way 155209387).
    [-112020, -107625, -112018, -107699, -111846, -107824, -111459, -107493,
      -111488, -107416, -111654, -107408, -111800, -107419, -111848, -107460, -112022, -107564],
    // Nazaré fishing harbour, landward of the south entrance (ways
    // 588708620, 588710140 and 588710143). The surf beaches are outside.
    [-81046, -8190, -80730, -8200, -80542, -8510, -80560, -8720,
      -80636, -8896, -80683, -9039, -80849, -9063, -81016, -8962, -80918, -8765],
  ],
  1: [
    // Funchal commercial basin, north of Pontinha.
    [-11080, -23065, -10555, -23100, -10125, -23082, -10080, -22690, -10475, -22670, -10855, -22815],
  ],
  3: [
    // Porto da Horta, simplified from relation 8265587 for L1 and above.
    [-54622, -13225, -54504, -13364, -54350, -13299, -54175, -12926, -54181, -12701,
      -54240, -12298, -54086, -12024, -54127, -11946, -54175, -11886, -54503, -12299,
      -54577, -12533, -54563, -12602, -54598, -12906],
    // Angra marina, inside the two coastline arms (ways 513197297/298).
    [67969, 594, 68012, 529, 68116, 529, 68230, 530, 68273, 536,
      68239, 596, 68142, 631, 68098, 677, 68085, 694, 67959, 686],
  ],
  4: [
    // Ponta Delgada harbour, landward of Molhe de Proteção.
    [-24625, 20750, -24445, 20545, -23920, 20615, -23395, 20755, -22580, 20780,
      -22670, 20960, -23610, 21080, -24300, 20955],
    // Marina behind the inner protection walls (way 184617194).
    [-23548, 21027, -23491, 20914, -23380, 20916, -23210, 20914,
      -23193, 21050, -23379, 21092, -23540, 21085],
  ],
});

export function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function ellipseWeight(row, east, north) {
  const [e, n, along, across, c, s, inner] = row;
  const x = east - e, y = north - n;
  if (Math.abs(x) >= along || Math.abs(y) >= along) return 0;
  return 1 - smooth(inner, 1, Math.hypot((c * x + s * y) / along, (c * y - s * x) / across));
}

export function estuaryWeight(zone, east, north) {
  if (zone !== ZONE.MAINLAND) return 0;
  let weight = 0;
  for (const row of ESTUARIES) weight = Math.max(weight, ellipseWeight(row, east, north));
  return weight;
}

export function seaWeights(zone, east, north, preset = -1) {
  const mainland = zone === ZONE.MAINLAND;
  return {
    estuary: preset < 0 ? estuaryWeight(zone, east, north) : Number(preset === 1),
    nazare: preset < 0 ? (mainland ? ellipseWeight(NAZARE, east, north) : 0) : Number(preset === 2),
    islands: preset < 0 ? Number(!mainland) : Number(preset === 3),
    algarve: preset < 0 ? (mainland ? smooth(-4000, 18000, east - ALGARVE[0]) *
      (1 - smooth(-9000, 6500, north - ALGARVE[1])) : 0) : Number(preset === 4),
  };
}
