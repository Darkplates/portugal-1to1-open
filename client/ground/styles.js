import { AREA, ROAD, RF, STYLE, SURF, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { styleAt } from '../../shared/regions.js';

export const SURFACE_KEY = Object.freeze({
  [SURF.SETT]: 'gnd.sett',
  [SURF.CALCADA]: 'gnd.calcada',
  [SURF.DIRT]: 'gnd.dirt',
  [SURF.GRAVEL]: 'gnd.dirt',
  [SURF.GRASS]: 'gnd.grass',
  [SURF.SAND]: 'gnd.sand',
});

export const SURFACE_COLOR = Object.freeze({
  [SURF.ASPHALT]: '#555456', [SURF.CONCRETE]: '#91908b', [SURF.SETT]: '#817977',
  [SURF.CALCADA]: '#cec2ab', [SURF.DIRT]: '#9f8660', [SURF.GRAVEL]: '#989188',
  [SURF.GRASS]: '#75874d', [SURF.SAND]: '#d8bc88', [SURF.WOOD]: '#96816b',
  [SURF.METAL]: '#716e69',
});

export const AREA_STYLE = Object.freeze({
  [AREA.PLAZA]: ['gnd.calcada', '#cec2ab', 7],
  [AREA.FOOTWAY_AREA]: ['gnd.calcada', '#d2c7af', 7],
  [AREA.PARKING]: ['gnd.asphalt', '#777475', 6],
  [AREA.WATER]: ['gnd.water', '#386e73', 9],
  [AREA.SWIMMING_POOL]: ['gnd.water', '#c5c2b5', 9],
  [AREA.PITCH]: ['gnd.grass', '#567944', 5],
  [AREA.BEACH]: ['gnd.sand', '#d8bc88', 4],
  [AREA.SAND]: ['gnd.sand', '#d2b37f', 4],
  [AREA.PIER]: ['gnd.sett', '#9c9385', 8],
  [AREA.ROAD_AREA]: ['gnd.asphalt', '#565557', 7],
  [AREA.PARK]: [null, '#7b9553', 4],
  [AREA.GRASS]: [null, '#82935b', 3],
  [AREA.GARDEN]: [null, '#869454', 5],
  [AREA.PLAYGROUND]: [null, '#a5977d', 5],
  [AREA.FOREST]: [null, '#4d663f', 2],
  [AREA.FARMLAND]: [null, '#a99d63', 1],
  [AREA.CEMETERY]: [null, '#95947a', 5],
  [AREA.INDUSTRIAL_YARD]: [null, '#8e8a7f', 5],
  [AREA.RAILWAY_YARD]: [null, '#827a72', 5],
  [AREA.MARINA]: [null, '#477e83', 8],
  [AREA.VINEYARD]: [null, '#8e8f58', 1],
  [AREA.ORCHARD]: [null, '#7c8950', 2],
  [AREA.SCRUB]: [null, '#8a8b61', 2],
  [AREA.ROCK]: [null, '#999184', 3],
  [AREA.WETLAND]: [null, '#79876c', 3],
  [AREA.SCHOOLYARD]: [null, '#a19987', 5],
  [AREA.CONSTRUCTION]: [null, '#a18c78', 5],
  [AREA.SALT_PAN]: [null, '#aa9e8d', 3],
});

export const PAVING = Object.freeze({
  DIAGONAL: 0, ROSSIO: 1, CAMOES: 2, CHIADO: 3, LIBERDADE: 4, RESTAURADORES: 5,
  FUNCHAL: 6, GRANITE: 7, BASALT: 8,
});

export const KERB = Object.freeze({ CONCRETE: 0, LIMESTONE: 1, GRANITE: 2, BASALT: 3 });

const LISBON_PAVING = new Map([
  ['rossio', PAVING.ROSSIO], ['praca do rossio', PAVING.ROSSIO], ['praca dom pedro iv', PAVING.ROSSIO],
  ['praca de dom pedro iv', PAVING.ROSSIO], ['praca d pedro iv', PAVING.ROSSIO],
  ['praca luis de camoes', PAVING.CAMOES], ['largo do chiado', PAVING.CHIADO], ['rua garrett', PAVING.CHIADO],
  ['avenida da liberdade', PAVING.LIBERDADE], ['praca dos restauradores', PAVING.RESTAURADORES],
  ['restauradores', PAVING.RESTAURADORES],
]);
const [LISBON_E, LISBON_N] = project(ZONE.MAINLAND, -9.1414, 38.7178);
const GRANITE_REGIONS = new Set([STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN, STYLE.MINHO_GRANITE,
  STYLE.TRAS_OS_MONTES, STYLE.BEIRA_GRANITE]);

export function pavingRegion(tile) {
  const { zone = ZONE.MAINLAND, originX = 0, originY = 0, size = 512 } = tile;
  const e = originX + size * 0.5;
  const n = originY + size * 0.5;
  const style = styleAt(zone, e, n);
  const lisbon = zone === ZONE.MAINLAND && Math.hypot(e - LISBON_E, n - LISBON_N) <= 1550 + size;
  const granite = GRANITE_REGIONS.has(style);
  const island = zone === ZONE.MADEIRA || style === STYLE.AZORES;
  return {
    lisbon, style,
    calcada: zone === ZONE.MADEIRA ? PAVING.FUNCHAL : island ? PAVING.BASALT : granite ? PAVING.GRANITE : PAVING.DIAGONAL,
    sett: granite ? PAVING.GRANITE : island ? PAVING.BASALT : PAVING.DIAGONAL,
    kerb: granite ? KERB.GRANITE : island ? KERB.BASALT : KERB.LIMESTONE,
  };
}

export function pavingName(name) {
  return typeof name === 'string' && name
    ? name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    : '';
}

export function calcadaPattern(feature, region, name) {
  if (region?.lisbon !== false) {
    const pattern = LISBON_PAVING.get(name ?? pavingName(feature.name));
    if (pattern !== undefined) return pattern;
  }
  return region?.calcada ?? PAVING.DIAGONAL;
}

export function areaSurfaceKey(area, region) {
  const key = AREA_STYLE[area.cls]?.[0];
  if (key !== 'gnd.calcada') return key;
  const pattern = calcadaPattern(area, region);
  if (pattern !== region.calcada) return key;
  return area.surface === SURF.SETT || (pattern === PAVING.GRANITE && area.surface !== SURF.CALCADA)
    ? 'gnd.sett' : key;
}

export function roadKind(road) {
  const cls = road.cls;
  if (cls >= ROAD.MOTORWAY && cls <= ROAD.LINK) return cls === ROAD.STEPS ? 'steps' : 'road';
  // Surface and elevated metro (SUBWAY without RF.TUNNEL) renders as rail; roads.js skips tunnels.
  if (cls >= ROAD.RAIL && cls <= ROAD.SUBWAY) return cls === ROAD.TRAM ? 'tram' : 'rail';
  if (cls === ROAD.RUNWAY || cls === ROAD.TAXIWAY) return 'runway';
  if (cls >= ROAD.RIVER && cls <= ROAD.DRAIN) return 'water';
  return null;
}

export function roadSurface(road) {
  if (road.surface > SURF.UNKNOWN) return road.surface;
  if (road.cls === ROAD.FOOTWAY || road.cls === ROAD.PEDESTRIAN) return SURF.CALCADA;
  if (road.cls === ROAD.STEPS || road.cls === ROAD.LIVING_STREET) return SURF.SETT;
  if (road.cls === ROAD.TRACK || road.cls === ROAD.PATH) return SURF.DIRT;
  return SURF.ASPHALT;
}

export function roadWidth(road, kind) {
  // Interpret this narrow footbridge's anomalous 220 m tag as centimetres.
  if (road.id === 1474882155 && road.width === 220 && road.cls === ROAD.FOOTWAY && road.flags & RF.BRIDGE) return 2.2;
  if (Number.isFinite(road.width) && road.width > 0) return Math.min(road.width, 8192);
  if (kind === 'tram' || kind === 'rail') return 1.435;
  if (kind === 'runway') return road.cls === ROAD.RUNWAY ? 35 : 12;
  if (kind === 'water') return road.cls === ROAD.RIVER ? 10 : 2;
  if (road.cls >= ROAD.PEDESTRIAN && road.cls <= ROAD.STEPS) return 2;
  return 6;
}

export function hasSidewalk(road, side) {
  if (road.flags & (side > 0 ? RF.SIDEWALK_LEFT : RF.SIDEWALK_RIGHT)) return true;
  return road.cls >= ROAD.SECONDARY && road.cls <= ROAD.LIVING_STREET;
}
