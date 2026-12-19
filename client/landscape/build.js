import { AREA, LC, MAT, PT, RF, ROAD, STYLE, ZONE } from '../../shared/enums.js';
import { roadsidePlan } from './rural-roadside.js';
import { backshore } from './rural-backshore.js';
import { greeneryFeatures } from './greenery.js';
import { greeneryGroundMask } from './greenery-clearance.js';
import { hash32 } from '../../shared/hash.js';
import { terrainGrid, terrainSampler, tileSize } from '../ground/terrain.js';
import { resolveLayeredWalls } from '../heritage/layered-walls.js';
import { landmarkForWall } from '../heritage/wall-masks.js';
import { castleHeight } from '../heritage/walls.js';
import { BIOME, CLOSED_CANOPY, COVER, biomeAt, coverFor, forestRegionAt, intersectsPaddyDistrict,
  isForestLandcover, paddyDistrictAt, textKey } from './biomes.js';
import { CHERRY, cherryBelt, northernValleys, ruralEdges, valleyCover } from './rural-fabric.js';
import { contains, describeField, TERRACE_RISE, tileEdge, visitContours } from './fields.js';
import { aerialCrown, CROWN, fanalParkWeight, forestDimensions, visitForestCandidates } from './canopy.js';
import { intersectsMaquis, maquisWeight } from './maquis.js';
import { clearsTorre, graniteClearance, graniteOutcrop, inMonsantoTorField, monsantoPlantClearance,
  visitMonsantoTors, visitUplandGraniteTors } from './monsanto.js';
import { intersectsMadeiraSummit, madeiraSummitHeath, madeiraSummitWeight } from './madeira-summit.js';
import { summitChannelAt, summitDrainage } from './summit-drainage.js';
import { markUpland, scatterUpland, wallHedge } from './azores-uplands.js';
import { graniteSeat } from './granite-seat.js';
import { coastalShards, prepareCoastalSurvey } from './coastal-survey.js';
import { graniteCoverMask, hasVolcanicTerrainFinish, volcanicCoverMask } from './volcanic-cover.js';
import { hasGraniteTerrainFinish, rockRegionWeights } from '../ground/rock-surface.js';
import { applyTidalMarsh, HALOPHYTE_VARIANT, sampleTidalMarsh } from './marsh.js';
import { alpineGraniteClump, alpineGranitePattern, alpineGraniteWeight } from './alpine-granite.js';
import { smoothstep } from '../ground/noise.js';
import { fieldMargins } from './rural-margins.js';
import { montadoDensityWindow, montadoHasRoom, visitMontado } from './montado.js';
import { plantVineyard } from './vineyard.js';
import { canWhitewash, quintaSites, threshingCourt, visitGranaryCourt, visitQuintaAllee } from './rural-culture.js';
import { duneMatProbability, isCoastalDuneTile, visitDuneBoardwalk } from './dunes.js';
import { intersectsTeaEstate, teaCoverage, teaParcelEdges, visitTeaHedges } from './tea.js';
import { isPoio, POIO_NORTH, poioCrop, poioDistrictAt, poioDistricts, poioLandcover, visitPoios } from './madeira-poios.js';
import { cerealLayout } from './cereal.js';
import { writeNeutralCoverDetail } from './cover-filter.js';

const preparedScatter = new WeakMap();
export async function prepare(tile, signal) {
  if (!await prepareCoastalSurvey(tile, signal) || tile.level !== 0) return;
  const shards = coastalShards(tile);
  if (!shards?.length) return;
  const { cliffScatterFilter } = await import('./cliffs.js');
  signal?.throwIfAborted();
  const filter = cliffScatterFilter(tile, shards);
  if (filter) preparedScatter.set(tile, filter);
}

export const MODEL = Object.freeze({
  WALL: 0, TERRACE: 1, VINE: 2, TRELLIS: 3, CROP: 4, ORCHARD: 5, OLIVE_HEDGE: 6,
  OAK: 7, PINE: 8, TALL_TREE: 9, BANANA: 10, SCRUB: 11, GRASS: 12, BOULDER: 13,
  GRANARY: 14, GREENHOUSE: 15, LEVADA: 16,
  ENFORCADO: 17, EUCALYPTUS: 18, CRYPTOMERIA: 19, SALT_MOUND: 20,
  CANOPY: 21, TREE_FERN: 22, CANOPY_DETAIL: 23, TIL: 24, TOR: 25, LAUREL_DOME: 26, TOR_NEAR: 27,
  GRANITE_BOULDER: 28, GRANITE_BOULDER_NEAR: 29,
  TOR_STACK: 30, TOR_TALL: 31, TOR_LEDGE: 32, TOR_WHALEBACK: 33,
  TOR_STACK_NEAR: 34, TOR_TALL_NEAR: 35, TOR_LEDGE_NEAR: 36, TOR_WHALEBACK_NEAR: 37,
  MAQUIS_CANOPY: 38, MAQUIS_CANOPY_DETAIL: 39,
  CHESTNUT_NEAR: 40, EIRA: 41, CYPRESS: 42, BOARDWALK: 43, ICE_PLANT: 44,
  WALL_NEAR: 45, TEA_HEDGE: 46, SINTRA_CANOPY: 47, MONTADO_OAK: 48,
  POIO: 49, POIO_WINDBREAK: 50,
  WHEAT_NEAR: 51, MAIZE_NEAR: 52,
  WHEAT_BED: 53, STRAW_BALE: 54,
  TOR_SPLIT: 55, TOR_COURSES: 56, TOR_SPLIT_NEAR: 57, TOR_COURSES_NEAR: 58,
});
export const MONSANTO_TOR_MODELS = [MODEL.TOR, MODEL.TOR_SPLIT, MODEL.TOR_COURSES];
export const MONSANTO_TOR_NEAR_MODELS = [MODEL.TOR_NEAR, MODEL.TOR_SPLIT_NEAR, MODEL.TOR_COURSES_NEAR];
export const UPLAND_TOR_MODELS = [MODEL.TOR_STACK, MODEL.TOR_TALL, MODEL.TOR_LEDGE, MODEL.TOR_WHALEBACK];
export const UPLAND_TOR_NEAR_MODELS = [MODEL.TOR_STACK_NEAR, MODEL.TOR_TALL_NEAR, MODEL.TOR_LEDGE_NEAR, MODEL.TOR_WHALEBACK_NEAR];
export const STRIDE = 10;
export const VESICULAR_WALL = 5;
export const CLIFF_SCATTER = new Set([MODEL.BOULDER, MODEL.SCRUB, MODEL.GRASS]);
export const TILE_INSTANCE_LIMIT = 4608;
export const AERIAL_MODELS = new Set([MODEL.CANOPY, MODEL.CANOPY_DETAIL, MODEL.LAUREL_DOME, MODEL.SINTRA_CANOPY]);
export const CROWN_MODELS = new Set([...AERIAL_MODELS, MODEL.TALL_TREE, MODEL.PINE, MODEL.EUCALYPTUS,
  MODEL.CRYPTOMERIA, MODEL.TIL]);

export const SALT_POND = Object.freeze({ length: 28, width: 17 });
export const PADDY = Object.freeze({ length: 86, width: 54, endBank: 0.63, sideBank: 0.62 });
const PICO_LANDMARK_PARCEL = 180637141;

// [model, row width, along-row sample spacing, width, height, depth]
export const ROW = Object.freeze({
  [COVER.CORN]: [MODEL.CROP, 1.6, 6, 3.8, 1.75, 0.75],
  [COVER.WHEAT]: [MODEL.CROP, 2.8, 7, 5.3, 0.72, 1.35],
  [COVER.RICE]: [MODEL.CROP, 2.5, 6, 4.5, 0.46, 1.65],
  [COVER.VINE]: [MODEL.VINE, 2.8, 5.8, 4.8, 1.05, 0.69],
  [COVER.TRELLIS]: [MODEL.TRELLIS, 5.4, 6.5, 5.8, 1.94, 1.05],
  [COVER.PEAR]: [MODEL.ORCHARD, 4.8, 5, 2.45, 3.6, 2.1],
  [COVER.CHESTNUT]: [MODEL.ORCHARD, 11, 12, 7.3, 9.5, 6.5],
  [COVER.ALMOND]: [MODEL.ORCHARD, 6.5, 6, 3.5, 3.9, 3.1],
  [COVER.OLIVE]: [MODEL.ORCHARD, 8, 8, 4.9, 4.3, 4.5],
  [COVER.OLIVE_HEDGE]: [MODEL.OLIVE_HEDGE, 4, 6, 5.7, 2.7, 1.6],
  [COVER.CAROB]: [MODEL.OAK, 10, 11, 6.9, 7.2, 6.9],
  [COVER.FIG]: [MODEL.ORCHARD, 7, 8, 4.4, 4, 4.5],
  [COVER.ORANGE]: [MODEL.ORCHARD, 6, 6, 4.4, 3.3, 4.2],
  [COVER.BANANA]: [MODEL.BANANA, 4, 4.5, 3.8, 3.5, 3.3],
  [COVER.GREENHOUSE]: [MODEL.GREENHOUSE, 12, 22, 18, 3.3, 8.5],
  [COVER.PINE]: [MODEL.PINE, 7.5, 8.5, 8.6, 13.5, 8.6],
  [COVER.EUCALYPTUS]: [MODEL.EUCALYPTUS, 7, 7.5, 7.1, 19, 7.1],
  [COVER.CRYPTOMERIA]: [MODEL.CRYPTOMERIA, 6.5, 7.5, 7.8, 16, 7.8],
  [COVER.SALT]: [MODEL.SALT_MOUND, SALT_POND.width, SALT_POND.length, 2.45, 0.91, 1.85],
});

const AREA_COVER = {
  [AREA.FARMLAND]: LC.FARMLAND, [AREA.VINEYARD]: LC.VINEYARD, [AREA.ORCHARD]: LC.ORCHARD,
  [AREA.FOREST]: LC.FOREST_MIXED, [AREA.GRASS]: LC.GRASS, [AREA.SCRUB]: LC.SCRUB,
  [AREA.ROCK]: LC.ROCK, [AREA.SAND]: LC.SAND, [AREA.BEACH]: LC.SAND,
  [AREA.WETLAND]: LC.WETLAND, [AREA.SALT_PAN]: LC.SALT_PAN,
};
const TERRACES = new Set([COVER.TERRACE, COVER.POIO, COVER.SCHIST_TERRACE, COVER.BANANA_POIO]);
const IRREGULAR = new Set([COVER.DUNE, COVER.MARSH, COVER.TIDAL_MARSH, COVER.SCRUB, COVER.ROCK]);
const PLANTED = new Set([LC.VINEYARD, LC.ORCHARD, LC.OLIVE_GROVE, LC.FARMLAND, LC.FOREST_MIXED,
  LC.FOREST_CONIFER, LC.FOREST_BROADLEAF, LC.CORK_OAK, LC.EUCALYPTUS]);
const EXACT_LC = new Set([LC.SEA, LC.WATER, LC.ROAD_SURFACE, LC.AIRPORT, LC.PLAZA, LC.BUILTUP,
  LC.RESIDENTIAL, LC.INDUSTRIAL, LC.SPORTS, LC.CEMETERY, LC.PARK, LC.RAILWAY]);

// Use the original mapped footprint, elevations and explicit finish. W26 can call this before W05.
export function styleRuralBuildings(input, biome = biomeAt(input.zone, input.originX + tileSize(input) / 2,
  input.originY + tileSize(input) / 2).biome) {
  const tile = resolveLayeredWalls(input);
  if ((biome !== BIOME.DOURO && biome !== BIOME.ALENTEJO) || !tile.buildings?.length) return tile;
  const quintas = biome === BIOME.DOURO
    ? new Set(quintaSites(tile).map(({ building }) => building)) : null;
  let changed = false;
  const buildings = tile.buildings.map(building => {
    if (!canWhitewash(building) || !(quintas ? quintas.has(building) : /^monte\b/.test(textKey(building.name)))) {
      return building;
    }
    changed = true;
    return { ...building, material: MAT.PLASTER, facadeColor: 0xf0ebdc };
  });
  return changed ? { ...tile, buildings } : tile;
}

function fieldHint(tile, feature) {
  const hint = tile.landscape?.byId?.[feature.id];
  return textKey([hint?.crop, hint?.trees, hint?.produce, hint?.species, hint?.genus, hint?.name, feature.name]
    .filter(value => typeof value === 'string').join(' '));
}

function makeFields(tile, sample, region, slopeAt) {
  const fields = [];
  for (const area of tile.areas ?? []) {
    // The bake gives parks priority over woodland. Restore the named forest park's
    // canopy inside its own mapped footprint, including its clipped fragments.
    const pena = region.sintra && area.cls === AREA.PARK && textKey(area.name) === 'parque da pena';
    const lc = pena ? LC.FOREST_MIXED : AREA_COVER[area.cls];
    if (lc === undefined) continue;
    const field = describeField(area.rings, tile.size, area.id, Math.PI / 2);
    if (!field) continue;
    const x = (field.minX + field.maxX) / 2, y = (field.minY + field.maxY) / 2;
    const hint = fieldHint(tile, area);
    const source = tile.landscape?.byId?.[area.id];
    const leafType = source?.leaf_type ?? area.leafType;
    const h = sample(x, y), slope = slopeAt(x, y);
    const district = lc === LC.FARMLAND ? paddyDistrictAt(tile.zone, tile.originX + x, tile.originY + y) : region.paddyDistrict;
    const fieldRegion = district === region.paddyDistrict ? region : { ...region, paddyDistrict: district };
    const areaSize = (field.maxX - field.minX) * (field.maxY - field.minY);
    fields.push({
      ...field, angleByte: area.angleByte ?? field.angleByte, areaSize, id: area.id, lc, hint, leafType, pena,
      kinds: new Set(), kind: coverFor(lc, fieldRegion, h, slope, area.id, hint, leafType), h,
    });
  }
  fields.sort((a, b) => b.areaSize - a.areaSize || a.id - b.id);
  return fields;
}

function markObstacles(tile, side) {
  const mask = new Uint8Array(side ** 2), cell = tile.size / side;
  function box(minX, minY, maxX, maxY, accepts) {
    if (![minX, minY, maxX, maxY].every(Number.isFinite)) return;
    const x0 = Math.max(0, Math.floor(minX / cell)), y0 = Math.max(0, Math.floor(minY / cell));
    const x1 = Math.min(side - 1, Math.floor(maxX / cell)), y1 = Math.min(side - 1, Math.floor(maxY / cell));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      if (!accepts || accepts((i + 0.5) * cell, (j + 0.5) * cell)) mask[j * side + i] = 1;
    }
  }
  for (const b of tile.buildings ?? []) {
    const field = describeField([b.ring], tile.size, b.id, 0);
    if (field) box(field.minX - 1, field.minY - 1, field.maxX + 1, field.maxY + 1);
  }
  for (const p of tile.points ?? []) {
    if (p.kind === PT.TREE) box(p.x - 3, p.y - 3, p.x + 3, p.y + 3);
  }
  for (const road of tile.roads ?? []) {
    if (road.flags & (RF.TUNNEL | RF.BRIDGE) || road.cls >= ROAD.RIVER) continue;
    const width = Math.max(1, road.width || 1) / 2 + cell / 2;
    const pts = road.pts ?? [];
    for (let i = 2; i < pts.length; i += 2) {
      const x = pts[i - 2], y = pts[i - 1], u = pts[i], v = pts[i + 1];
      const dx = u - x, dy = v - y, d2 = dx * dx + dy * dy;
      if (!d2) continue;
      box(Math.min(x, u) - width, Math.min(y, v) - width, Math.max(x, u) + width, Math.max(y, v) + width,
        (a, b) => {
          const t = Math.max(0, Math.min(1, ((a - x) * dx + (b - y) * dy) / d2));
          return (a - x - t * dx) ** 2 + (b - y - t * dy) ** 2 <= width ** 2;
        });
    }
  }
  return mask;
}

export function build(input, opts = {}) {
  if (!input || input.sea) return {};
  const size = tileSize(input), level = input.level ?? opts.level ?? 0;
  const originX = input.originX ?? (input.x ?? 0) * size, originY = input.originY ?? (input.y ?? 0) * size;
  if (!Number.isFinite(originX) || !Number.isFinite(originY)) return {};
  const tile = { ...input, size, originX, originY };
  const cls = tile.landcover?.cls, n = tile.landcover?.n;
  const hasCover = Number.isInteger(n) && n > 0 && cls?.length === n ** 2;
  if (hasCover && cls.every(value => value === LC.SEA)) return {};
  const region = biomeAt(tile.zone, originX + size / 2, originY + size / 2, Boolean(cls?.includes(LC.SEA)));
  if (Object.hasOwn(BIOME, opts.biome)) region.biome = BIOME[opts.biome];
  const side = level === 0 ? 128 : level === 1 ? 64 : 32, cell = size / side;
  const sample = terrainSampler(tile);
  const slopeAt = (x, y) => {
    const west = Math.max(0, x - 4), east = Math.min(size, x + 4);
    const south = Math.max(0, y - 4), north = Math.min(size, y + 4);
    return Math.hypot((sample(east, y) - sample(west, y)) / (east - west),
      (sample(x, north) - sample(x, south)) / (north - south));
  };
  const fields = makeFields(tile, sample, region, slopeAt);
  const fieldMap = new Int32Array(side ** 2).fill(-1);
  for (let f = 0; f < fields.length; f++) {
    const { minX, minY, maxX, maxY, rings } = fields[f];
    for (let j = Math.floor(minY / cell); j < Math.min(side, Math.ceil(maxY / cell)); j++) {
      for (let i = Math.floor(minX / cell); i < Math.min(side, Math.ceil(maxX / cell)); i++) {
        if (contains(rings, (i + 0.5) * cell, (j + 0.5) * cell)) fieldMap[j * side + i] = f;
      }
    }
  }
  const mask = new Uint8Array(side ** 2 * 4);
  const zonesSeed = hash32(tile.zone);
  const defaultAngle = region.biome === BIOME.COAST ? 112 : 127;
  const hasPaddyDistrict = intersectsPaddyDistrict(tile.zone, originX, originY, size);
  const paddyRegions = hasPaddyDistrict ? [0, 1, 2].map(paddyDistrict => ({ ...region, paddyDistrict })) : null;
  const fallbackKinds = new Set();
  const madeiraDistricts = poioDistricts(tile);
  const gradient = [0, 0];
  let hasPoios = false, hasPoioCrops = false;
  let terraces = false, shaded = false, hasClosedCanopy = false, hasMarsh = false, hasMontado = false, hasDunes = false;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const k = j * side + i, x = (i + 0.5) * cell, y = (j + 0.5) * cell;
    const lc = hasCover ? cls[Math.floor((j + 0.5) * n / side) * n + Math.floor((i + 0.5) * n / side)] : LC.DEFAULT;
    const match = fields[fieldMap[k]];
    if (lc === LC.CORK_OAK && !match) {
      // The untagged cork class has a fixed finish, including on coarse tiles.
      // Mapped parcels still take the regular path for their species and phase.
      mask[4 * k] = lc;
      mask[4 * k + 1] = COVER.MONTADO;
      mask[4 * k + 2] = defaultAngle;
      hasMontado = shaded = true;
      continue;
    }
    const pena = lc === LC.PARK && match?.pena;
    const field = EXACT_LC.has(lc) && !pena ? undefined : match;
    let source = lc;
    if (pena || field && !PLANTED.has(lc) && (lc === LC.DEFAULT ||
        (isForestLandcover(field.lc) ? lc === LC.GRASS : PLANTED.has(field.lc)) ||
        field.lc === LC.SALT_PAN && (lc === LC.WETLAND || lc === LC.GRASS))) source = field.lc;
    const planted = PLANTED.has(source);
    const riceField = field?.lc === LC.FARMLAND ? field.kind === COVER.RICE : region.leziria || region.mondego;
    const paddyRegion = paddyRegions && source === LC.FARMLAND
      ? paddyRegions[paddyDistrictAt(tile.zone, originX + x, originY + y)] : region;
    const variableSlope = source === LC.VINEYARD && (region.biome === BIOME.DOURO || region.style === STYLE.BEIRA_SCHIST) ||
      region.biome === BIOME.MADEIRA && (source === LC.VINEYARD || source === LC.ORCHARD || source === LC.FARMLAND) ||
      source === LC.FARMLAND && (riceField || paddyRegion.paddyDistrict);
    const forest = isForestLandcover(source);
    const id = field?.id ?? (planted && !forest
      ? hash32(zonesSeed, Math.floor((originX + x) / 256), Math.floor((originY + y) / 256)) : 0);
    const subregion = forest && level !== 0 ? forestRegionAt(region, tile.zone, originX + x, originY + y) : paddyRegion;
    const variableForest = forest && (subregion.madeiraIsland || subregion.tronqueira || subregion.biome === BIOME.TRAS_OS_MONTES);
    const district = madeiraDistricts.length && poioLandcover(source)
      ? poioDistrictAt(madeiraDistricts, originX + x, originY + y) : 0;
    const height = district ? sample(x, y, gradient) : planted && (!forest || variableForest) ? sample(x, y) : 0;
    const grade = district ? Math.hypot(gradient[0], gradient[1]) : variableSlope ? slopeAt(x, y) : 0;
    let kind = field && !variableSlope && !variableForest && subregion === region && source === field.lc ? field.kind :
      coverFor(source, subregion, height, grade, id, field?.hint, field?.leafType);
    if (district) {
      const crop = poioCrop(source, kind, field?.hint ?? '', district, height, grade, gradient[1], id);
      if (crop) {
        kind = crop;
        hasPoios = true;
        hasPoioCrops ||= crop !== COVER.MADEIRA_POIO;
      } else if (source === LC.VINEYARD && height > 4 && height <= 700 && grade <= 1) {
        kind = COVER.TRELLIS;
      } else if (kind === COVER.POIO || kind === COVER.BANANA_POIO) {
        kind = coverFor(source, subregion, height, 0, id, field?.hint, field?.leafType);
      }
    }
    if (TERRACES.has(kind)) terraces = true;
    if (kind) shaded = true;
    if (kind === COVER.MARSH) hasMarsh = true;
    hasDunes ||= kind === COVER.DUNE;
    hasMontado ||= kind === COVER.MONTADO || kind === COVER.HOLM_OAK;
    if (CLOSED_CANOPY.has(kind)) hasClosedCanopy = true;
    if (ROW[kind]) (field?.kinds ?? fallbackKinds).add(kind);
    mask[k * 4] = lc;
    mask[k * 4 + 1] = kind;
    mask[k * 4 + 2] = field?.angleByte ?? defaultAngle;
    mask[k * 4 + 3] = kind === COVER.LAUREL ? Math.round(255 * fanalParkWeight(tile.zone, originX + x, originY + y)) :
      field?.phaseByte ?? 0;
    if (region.biome === BIOME.AZORES) markUpland(mask, k * 4, field, sample, x, y, size, cell);
  }
  const teaAt = teaCoverage(tile, fields);
  let teaFields;
  if (teaAt) for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const k = j * side + i, field = fields[fieldMap[k]];
    if (!teaAt((i + 0.5) * cell, (j + 0.5) * cell, mask[k * 4], field)) continue;
    mask[k * 4 + 1] = COVER.TEA;
    mask[k * 4 + 2] = mask[k * 4 + 3] = 0;
    shaded = true;
    teaFields ??= new Set();
    if (field) teaFields.add(field);
  }
  if (hasMarsh && hasCover) applyTidalMarsh(tile, mask, side, sample);
  const maquisSurface = level === 0 && intersectsMaquis(tile);
  const graniteTile = hasGraniteTerrainFinish(tile);
  const blocked = level === 0 ? markObstacles(tile, side) : undefined;
  if (hasCover && northernValleys(region) && valleyCover(tile, mask, side, blocked)) shaded = true;
  const cereal = blocked && (fallbackKinds.has(COVER.WHEAT) || fields.some(f => f.kinds.has(COVER.WHEAT)))
    ? cerealLayout(mask, side, cell, fieldMap, fields, blocked) : undefined;
  const drainage = level < 2 && shaded && tile.terrain && intersectsMadeiraSummit(tile)
    ? summitDrainage(tile.terrain, size, level === 0 ? 64 : 32) : undefined;
  const groups = level === 0 ? scatter(tile, { drainage, side, cell, mask, fieldMap, fields, fallbackKinds, blocked,
    sample, slopeAt, terraces, region, defaultAngle, hasClosedCanopy, hasMontado, hasDunes, maquisSurface, graniteTile,
    teaFields, hasPoios, madeiraDistricts, quality: opts.quality }) : [];
  // Dry rotational pasture on a stable subset of unnamed cereal parcels.
  // Choose after scatter so the worker keeps its original proposal count.
  if (region.biome === BIOME.ALENTEJO && fields.some(f => f.phaseByte >= 226 && !f.hint)) {
    for (let k = 0; k < side * side; k++) {
      if (mask[k * 4 + 1] !== COVER.WHEAT || mask[k * 4 + 3] < 226 || fields[fieldMap[k]]?.hint) continue;
      mask[k * 4 + 1] = COVER.GRASS;
      if (cereal?.cereal) cereal.cereal[k] = 0;
    }
    const rows = groups.find(g => g.model === MODEL.CROP)?.values;
    for (let i = 0; rows && i < rows.length; i += STRIDE) {
      const k = Math.floor(-rows[i + 2] / cell) * side + Math.floor(rows[i] / cell);
      if (rows[i + 7] === COVER.WHEAT && mask[k * 4 + 1] === COVER.GRASS) {
        rows[i + 7] = COVER.GRASS;
        rows[i + 5] *= 0.13;
      }
    }
  }
  const omitCliffScatter = preparedScatter.get(input);
  if (omitCliffScatter) for (const group of groups) {
    if (!CLIFF_SCATTER.has(group.model)) continue;
    const { values } = group;
    let kept = 0;
    for (let i = 0; i < values.length; i += STRIDE) {
      if (omitCliffScatter(originX + values[i], originY - values[i + 2])) continue;
      if (kept !== i) values.copyWithin(kept, i, i + STRIDE);
      kept += STRIDE;
    }
    group.values = values.subarray(0, kept);
  }
  const roadside = level === 0 && roadsidePlan(tile);
  const shoreSites = blocked && (hasDunes || hasMarsh) &&
    backshore(tile, mask, side, blocked, sample, slopeAt, groups, MODEL, STRIDE, hasDunes, omitCliffScatter);
  const mappedTrees = [];
  if (hasClosedCanopy || hasPoioCrops) {
    for (const p of tile.points ?? []) if (p.kind === PT.TREE) mappedTrees.push(p.x, -p.y);
  }
  // The worker already sends L0 landcover. L1 drops it after the builders run.
  const volcanicCover = level === 1 && hasVolcanicTerrainFinish(tile) ? volcanicCoverMask(tile.landcover, tile) : undefined;
  const graniteCover = graniteTile ? graniteCoverMask(tile.landcover, size, sample,
    groups.filter(({ model }) => model === MODEL.TOR || UPLAND_TOR_MODELS.includes(model)).map(({ values }) => values),
    STRIDE) : undefined;
  // Keep the native categorical edges without rerunning the expensive crop
  // and forest classification at every cell. Existing metadata remains the
  // authority where the native and representative landcover agree.
  const nativeCover = shaded && hasCover && level > 0 && level < 3 && n > side ? {
    side: n, pixels: cls.slice(),
    kinds: Uint8Array.from({ length: 32 }, (_, lc) => PLANTED.has(lc) && !isForestLandcover(lc) ? COVER.NONE :
      coverFor(lc, region, 420, 0, 0)),
  } : undefined;
  const neutralDetail = level === 0 && writeNeutralCoverDetail(tile, mask, side);
  const data = { zone: tile.zone, level, originX, originY, size, biome: region.biome, side,
    mask: shaded || neutralDetail ? mask : new Uint8Array(), groups,
    ...(!shaded && neutralDetail && { detailOnly: true }),
    ...cereal,
    ...(nativeCover && { nativeCover }),
    ...(drainage && { drainage }),
    ...(volcanicCover && { volcanicCover }),
    ...(graniteCover && { graniteCover }),
    ...(maquisSurface && { maquisSurface }),
    ...(omitCliffScatter && { cliffScatterFiltered: true }),
    ...(hasClosedCanopy && { hasClosedCanopy }),
    ...(hasPoioCrops && { hasPoioCrops }),
    ...(roadside && { roadside }),
    ...(shoreSites && { shoreSites }),
    ...((hasClosedCanopy || hasPoioCrops) && { mappedTrees: Float32Array.from(mappedTrees) }) };
  if (level === 0) {
    if (opts.detail === 1) {
      // The detail worker transfers the greenery inputs with the tile.
      const greenery = greeneryFeatures(tile), greeneryGround = greeneryGroundMask(tile);
      if (greenery) data.greenery = greenery;
      if (greeneryGround) data.greeneryGround = greeneryGround;
    } else {
      // Scatter-only callers keep the categorical payload. In-process
      // previews can still request the greenery inputs on demand.
      Object.defineProperties(data, {
        greenery: { get: () => greeneryFeatures(tile) },
        greeneryGround: { get: () => greeneryGroundMask(tile) },
      });
    }
  }
  return { data };
}

function scatter(tile, { drainage, side, cell, mask, fieldMap, fields, fallbackKinds, blocked, sample, slopeAt, terraces, region, defaultAngle,
  hasClosedCanopy, hasMontado, hasDunes, maquisSurface, graniteTile, teaFields, hasPoios, madeiraDistricts, quality }) {
  const { size, originX, originY, zone } = tile;
  const { biome } = region;
  const bucket = Object.values(MODEL).map(() => []);
  const rockTilts = new Map([MODEL.TOR, MODEL.GRANITE_BOULDER, ...UPLAND_TOR_MODELS].map(model => [model, []]));
  // The worker can draw terrain up to 12 cm below the baked facets at
  // Low and Medium. Together with the sole's 2.5 cm margin, cover that gap.
  const renderBurial = quality === 'low' || quality === 'medium' ? 0.10 : 0;
  const wallGroups = new Map();
  let total = 0, structural = 0, poioPlantReserve = 0;
  const at = (x, y) => Math.min(side - 1, Math.max(0, Math.floor(y / cell))) * side +
    Math.min(side - 1, Math.max(0, Math.floor(x / cell)));
  const coverAt = (x, y) => mask[at(x, y) * 4 + 1];
  const inTile = (x, y) => x >= 0 && y >= 0 && x < size && y < size;
  const insideCanopy = (x, y) => !inTile(x, y) || CLOSED_CANOPY.has(coverAt(x, y)) && !blocked[at(x, y)];
  function add(model, x, y, height, angle, sx, sy, sz, variant, pitch = 0, values = bucket[model], variation) {
    // Narrow mapped routes and precisely checked rural furniture can share
    // a coarse obstacle cell with the route or footprint they sit beside.
    const precise = model === MODEL.LEVADA || model === MODEL.BOARDWALK || model === MODEL.CYPRESS ||
      model === MODEL.GRANARY || model === MODEL.EIRA;
    if (total >= TILE_INSTANCE_LIMIT - poioPlantReserve || !inTile(x, y) || !precise && blocked[at(x, y)] ||
        ![height, angle, sx, sy, sz, pitch].every(Number.isFinite)) return false;
    variation ??= hash32(zone, Math.round((originX + x) * 20), Math.round((originY + y) * 20), model) / 4294967296;
    values.push(x, height, -y, angle, sx, sy, sz, variant, variation, pitch);
    total++;
    return true;
  }
  function segment(model, x, y, u, v, height, thickness, variant, fixedZ, endZ = fixedZ, values) {
    const dx = u - x, dy = v - y, length = Math.hypot(dx, dy);
    if (length < 0.05 || !Number.isFinite(length)) return;
    const a = fixedZ ?? sample(x, y), b = endZ ?? sample(u, v);
    if (structural >= 2550) return;
    if (add(model, (x + u) / 2, (y + v) / 2, (a + b) / 2, Math.atan2(dy, dx),
      length, height, thickness, variant, (b - a) / length, values)) structural++;
  }
  const wallType = biome === BIOME.AZORES || biome === BIOME.MADEIRA ? 2 :
    biome === BIOME.DOURO || biome === BIOME.TRAS_OS_MONTES || region.style === STYLE.BEIRA_SCHIST ? 1 :
      biome === BIOME.ALGARVE ? 4 : biome === BIOME.ALENTEJO ? 3 : 0;
  const volcanicFields = wallType === 2 && (zone === ZONE.MADEIRA || zone === ZONE.AZORES_W ||
    zone === ZONE.AZORES_C || intersectsTeaEstate(tile, 128));
  const fieldWallType = region.estrela ? 0 : biome === BIOME.MINHO || biome === BIOME.TRAS_OS_MONTES ? 0 :
    biome === BIOME.BEIRAS ? 1 : volcanicFields ? VESICULAR_WALL : wallType;
  const landcoverAt = (x, y) => {
    const index = at(x, y), k = index * 4;
    if (mask[k + 1] !== COVER.TIDAL_MARSH) return mask[k];
    const { n, cls } = tile.landcover;
    const row = Math.floor((Math.floor(index / side) + 0.5) * n / side);
    const col = Math.floor((index % side + 0.5) * n / side);
    return cls[row * n + col];
  };
  if (region.granaryCountry) visitGranaryCourt(tile, fields, sample, slopeAt, landcoverAt, court => {
    add(MODEL.EIRA, court.x, court.y, court.h, court.angle, 8, 1, 6.7, 0);
    for (const [x, y, h, yaw, form] of court.stores) add(MODEL.GRANARY, x, y, h, yaw, 3.75 * form, 3.03 * form, 1.44 * form, 0);
  });
  if (biome === BIOME.DOURO && tile.buildings?.length) {
    visitQuintaAllee(tile, quintaSites(tile), sample, slopeAt, (x, y) => inTile(x, y) && coverAt(x, y) !== COVER.NONE,
      (x, y, h, width, height) => {
      if (add(MODEL.CYPRESS, x, y, h, 0, width, height, width, 0)) blocked[at(x, y)] = 1;
    });
  }
  const coastalDunes = hasDunes && isCoastalDuneTile(tile);
  if (coastalDunes) visitDuneBoardwalk(tile, sample, (x, y) => inTile(x, y) && coverAt(x, y) === COVER.DUNE,
    landcoverAt, (x, y, h, yaw, length, width, slope, start, end) =>
      add(MODEL.BOARDWALK, x, y, h, yaw, length, 1, width, start, slope, undefined, end));
  function addRock(model, x, y, h, yaw, width, height, depth, variant, seat) {
    if (!add(model, x, y, h - renderBurial, yaw, width, height, depth, variant)) return false;
    rockTilts.get(model).push(seat.east, seat.north);
    return true;
  }
  if (region.monsanto) visitMonsantoTors(tile, sample, landcoverAt, (...args) => addRock(MODEL.TOR, ...args));
  if (graniteTile) {
    visitUplandGraniteTors(tile, sample, landcoverAt, (form, ...args) => addRock(UPLAND_TOR_MODELS[form], ...args));
  }
  const landmarkParcels = region.pico ? fields.filter(f => f.id === PICO_LANDMARK_PARCEL) : [];
  const inLandmark = (x, y) => landmarkParcels.some(f =>
    x >= f.minX && x <= f.maxX && y >= f.minY && y <= f.maxY && contains(f.rings, x, y));
  const mappedWalls = new Set();
  for (const line of tile.roads ?? []) {
    const name = textKey(line.name);
    const levada = biome === BIOME.MADEIRA && (line.cls === ROAD.CANAL ||
      [ROAD.DRAIN, ROAD.STREAM].includes(line.cls) && /\blevada\b/.test(name));
    if (line.flags & RF.TUNNEL || (!levada && line.cls !== ROAD.WALL && line.cls !== ROAD.CITY_WALL)) continue;
    const pts = line.pts ?? [];
    const curtain = line.cls === ROAD.CITY_WALL || castleHeight(line, zone, !tile.mock) !== undefined;
    const owner = !levada && !curtain && landmarkForWall(zone, line.id);
    if (owner && !wallGroups.has(line.id)) wallGroups.set(line.id, []);
    for (let i = 2; i < pts.length; i += 2) {
      const x = pts[i - 2], y = pts[i - 1], u = pts[i], v = pts[i + 1];
      if (levada) {
        const z = line.z?.[i / 2 - 1], nextZ = line.z?.[i / 2];
        segment(MODEL.LEVADA, x, y, u, v, 0.45, Math.min(1.7, Math.max(0.55, line.width || 0.75)), 0,
          Number.isFinite(z) ? z : undefined, Number.isFinite(nextZ) ? nextZ : undefined);
      } else {
        const px = (x + u) / 2, py = (y + v) / 2;
        if (inLandmark(px, py)) continue;
        mappedWalls.add(at(px, py));
        if (!curtain) segment(MODEL.WALL, x, y, u, v, 0.95, 0.55, fieldWallType, undefined, undefined,
          wallGroups.get(line.id));
        if (biome === BIOME.AZORES && !curtain && !owner) {
          wallHedge(line.id, x, y, u, v, sample, coverAt, add, MODEL);
        }
      }
    }
  }
  const edges = new Set();
  const uplandBeiras = region.style === STYLE.BEIRA_GRANITE || region.style === STYLE.BEIRA_SCHIST;
  for (const f of fields) {
    const grass = f.lc === LC.GRASS || f.lc === LC.FARMLAND;
    const fieldWall = grass && (uplandBeiras || [BIOME.AZORES, BIOME.MINHO, BIOME.TRAS_OS_MONTES, BIOME.ALENTEJO].includes(biome)) ||
      f.lc === LC.ORCHARD && (uplandBeiras || [BIOME.TRAS_OS_MONTES, BIOME.ALGARVE].includes(biome));
    if (!fieldWall) continue;
    const ring = f.rings[0];
    const vineBorder = biome === BIOME.MINHO && f.kind === COVER.CORN && f.areaSize < 42000;
    const enforcado = /enforcado|uveira/.test(f.hint) || (!/ramada/.test(f.hint) && hash32(f.id, 321) % 4 === 0);
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const x = ring[j], y = ring[j + 1], u = ring[i], v = ring[i + 1];
      const a = `${Math.round(x * 2)},${Math.round(y * 2)}`, b = `${Math.round(u * 2)},${Math.round(v * 2)}`;
      const key = a < b ? `${a}/${b}` : `${b}/${a}`;
      if (edges.has(key) || tileEdge(x, y, u, v, size)) continue;
      edges.add(key);
      const length = Math.hypot(u - x, v - y);
      if (length < 2) continue;
      const hedge = biome === BIOME.AZORES && hash32(f.id, 329) % 4 < 2;
      // Select whole runs rather than peppering the hydrangeas with single conifers.
      const screen = hedge && length >= 19 && hash32(f.id, 357) % 5 === 0;
      const pieces = Math.ceil(length / (hedge ? 2.6 : 6));
      for (let k = 0; k < pieces; k++) {
        const t = k / pieces, next = (k + 1) / pieces, mid = (t + next) / 2;
        const px = x + (u - x) * mid, py = y + (v - y) * mid;
        if (mappedWalls.has(at(px, py)) || inLandmark(px, py) || EXACT_LC.has(landcoverAt(px, py))) continue;
        if (hedge) {
          const h = sample(px, py), yaw = Math.atan2(v - y, u - x);
          const vigour = hash32(f.id, Math.round(originX + px), Math.round(originY + py)) / 4294967296;
          // Keep the low flowering shoulders at both ends, including on isolated boundaries.
          if (screen && k > 0 && k < pieces - 1 && h >= 50 && h < 850) {
            add(MODEL.CRYPTOMERIA, px, py, h - 0.21, yaw, 3.48, 5.2 + 2.8 * vigour, 3.14, 0);
          } else {
            add(MODEL.SCRUB, px, py, h - 0.09, yaw, length / pieces * 1.32,
              1.72 + 0.65 * vigour, 2.12, 3,
              (sample(x + (u - x) * next, y + (v - y) * next) -
                sample(x + (u - x) * t, y + (v - y) * t)) / (length / pieces));
          }
        }
        else segment(MODEL.WALL, x + (u - x) * t, y + (v - y) * t,
          x + (u - x) * next, y + (v - y) * next, 0.8, 0.48, fieldWallType);
      }
      if (vineBorder && length >= 12 && (/ramada|enforcado|uveira/.test(f.hint) || hash32(f.id, i) % 3 === 0)) {
        const interval = enforcado ? 10 : 5.5;
        const dx = (u - x) / length, dy = (v - y) / length;
        for (let d = interval / 2; d + interval / 2 <= length; d += interval) {
          const px = x + d * dx - 1.5 * dy, py = y + d * dy + 1.5 * dx;
          if (!contains(f.rings, px, py) || coverAt(px, py) !== COVER.CORN || slopeAt(px, py) > 0.36) continue;
          if (enforcado) add(MODEL.ENFORCADO, px, py, sample(px, py), Math.atan2(dy, dx), 3.7, 6.1, 3.2, 0);
          else segment(MODEL.TRELLIS, px - 2.6 * dx, py - 2.6 * dy, px + 2.6 * dx, py + 2.6 * dy,
            2.15, 1.55, COVER.TRELLIS);
        }
      }
    }
  }

  if (terraces) {
    const eligible = (x, y) => {
      const id = fieldMap[at(x, y)];
      return TERRACES.has(coverAt(x, y)) && (id < 0 || contains(fields[id].rings, x, y));
    };
    // Keep an even spatial distribution if very large slopes fill an entire tile.
    const contours = [];
    visitContours(tile, eligible, (x, y, u, v, z, slope) => {
      const mx = (x + u) / 2, my = (y + v) / 2;
      if (blocked[at(mx, my)]) return;
      contours.push([x, y, u, v, z, slope, mx, my]);
    }, biome === BIOME.MADEIRA ? 2 : TERRACE_RISE);
    if (biome === BIOME.DOURO) {
      plantVineyard(contours, Math.min(2000 - structural, Math.floor((TILE_INSTANCE_LIMIT - total) / 2)),
        (x, y) => inTile(x, y) && !blocked[at(x, y)] && eligible(x, y), add, MODEL);
      contours.length = 0;
    }
    const stride = Math.max(1, Math.ceil(contours.length / Math.max(1, 2000 - structural)));
    for (let i = 0; i < contours.length; i += stride) {
      const [x, y, u, v, z, slope, mx, my] = contours[i];
      const madeira = biome === BIOME.MADEIRA, kind = coverAt(mx, my);
      const height = Math.min(madeira ? 1.35 : 1.75, 0.6 + slope * 1.85);
      segment(MODEL.TERRACE, x, y, u, v, height, Math.min(madeira ? 3.2 : 5.5, height / slope + 0.45), wallType, z);
      if (i % 3 === 0) {
        const angle = Math.atan2(v - y, u - x);
        const back = Math.min(1.55, height / slope * 0.36);
        const px = mx + Math.sin(angle) * back, py = my - Math.cos(angle) * back;
        if (coverAt(px, py) !== kind || !eligible(px, py)) continue;
        if (kind === COVER.BANANA_POIO) add(MODEL.BANANA, px, py, z + height, angle, 2.25, 2.65, 2.05, COVER.BANANA);
        else if (kind !== COVER.POIO || mask[at(px, py) * 4] === LC.VINEYARD) {
          add(MODEL.VINE, px, py, z + height, angle, Math.max(1.35, Math.hypot(u - x, v - y) * 0.92),
            0.93, 0.72, COVER.VINE);
        }
      }
    }
  }

  const poioSections = hasPoios ? [] : null;
  const poioAt = (x, y) => {
    // Include the far boundary when intersecting the shared contour datum.
    if (x < 0 || y < 0 || x > size || y > size) return COVER.NONE;
    const k = at(x, y), kind = mask[k * 4 + 1], field = fields[fieldMap[k]];
    if (!isPoio(kind) || blocked[k] ||
        field && !poioLandcover(mask[k * 4]) && !contains(field.rings, x, y)) return COVER.NONE;
    return kind;
  };
  if (poioSections) {
    const bins = Array.from({ length: 64 }, () => []);
    visitPoios(tile, sample, poioAt, (x, y, h, angle, length, height, depth, kind, east, north) => {
      const bin = Math.floor(y * 8 / size) * 8 + Math.floor(x * 8 / size);
      if (inTile(x, y)) bins[bin].push([x, y, h, angle, length, height, depth, kind, east, north]);
    });
    const maxRows = Math.max(...bins.map(bin => bin.length));
    for (let i = 0; i < maxRows && poioSections.length < 2400; i++) {
      for (const bin of bins) {
        const s = bin[i];
        if (!s || poioSections.length === 2400) continue;
        const [x, y, h, angle, length, height, depth, kind] = s;
        if (add(MODEL.POIO, x, y, h, angle, length, height, depth, kind)) poioSections.push(s);
      }
    }
    poioPlantReserve = Math.min(1050, Math.ceil(0.52 * poioSections
      .filter(([, , , , length, , , kind]) => length >= 1.05 && kind !== COVER.MADEIRA_POIO).length));
  }

  if (teaFields) {
    const parcelEdges = teaParcelEdges(teaFields, side, cell);
    const inset = value => Math.max(0.001, Math.min(size - 0.001, value));
    visitTeaHedges(tile, sample, (x, y) => {
      const k = at(x, y);
      if (blocked[k] || mappedWalls.has(k) || mask[k * 4 + 1] !== COVER.TEA) return false;
      const field = fields[fieldMap[k]];
      return !field || !parcelEdges[k] || contains(field.rings, inset(x), inset(y));
    }, (x, y, h, angle, length, width, height, grade) =>
      add(MODEL.TEA_HEDGE, x, y, h, angle, length, height, width, 0, grade));
  }
  const rowJobs = fields.map((f, index) => ({ ...f, index }));
  for (const kind of fallbackKinds) rowJobs.push({
    index: -1, kinds: [kind], angleByte: defaultAngle, phaseByte: 0, minX: 0, minY: 0, maxX: size, maxY: size,
  });
  const rowBins = Array.from({ length: 64 }, () => []);
  for (const f of rowJobs) {
    for (const kind of f.kinds) {
      const [model, spacing, length, sx, sy, sz] = ROW[kind];
      const angle = f.angleByte * Math.PI / 255, c = Math.cos(angle), s = Math.sin(angle);
      const corners = [[f.minX, f.minY], [f.maxX, f.minY], [f.minX, f.maxY], [f.maxX, f.maxY]];
      const as = corners.map(([x, y]) => x * c + y * s), bs = corners.map(([x, y]) => -x * s + y * c);
      const a0 = originX * c + originY * s, b0 = -originX * s + originY * c;
      const phase = spacing * f.phaseByte / 255;
      for (let r = Math.ceil((Math.min(...bs) + b0 - phase) / spacing); r <= (Math.max(...bs) + b0 - phase) / spacing; r++) {
        const b = r * spacing + phase - b0;
        for (let q = Math.ceil((Math.min(...as) + a0) / length); q <= (Math.max(...as) + a0) / length; q++) {
          const a = q * length - a0;
          const x = c * a - s * b, y = s * a + c * b;
          if (!inTile(x, y)) continue;
          const k = at(x, y), field = fieldMap[k];
          if (blocked[k] || coverAt(x, y) !== kind || field !== f.index || (f.rings && !contains(f.rings, x, y))) continue;
          if (kind === COVER.RICE) {
            const along = q * length, across = r * spacing + phase - PADDY.width * f.phaseByte / 255;
            if (Math.abs(along - Math.round(along / PADDY.length) * PADDY.length) < PADDY.endBank + sx / 2 ||
                Math.abs(across - Math.round(across / PADDY.width) * PADDY.width) < PADDY.sideBank + sz / 2) continue;
          }
          if (model === MODEL.GREENHOUSE && (!f.rings || ![-1, 1].every(a => [-1, 1].every(b =>
            contains(f.rings, x + a * sx * c / 2 - b * sz * s / 2, y + a * sx * s / 2 + b * sz * c / 2))))) continue;
          const noise = hash32(zone, r, q, f.phaseByte) / 4294967296;
          if (model === MODEL.SALT_MOUND && (noise < 0.76 || slopeAt(x, y) > 0.07)) continue;
          const bin = Math.min(7, Math.floor(x * 8 / size)) + 8 * Math.min(7, Math.floor(y * 8 / size));
          const position = sample(x, y);
          const grade = model <= MODEL.CROP || model === MODEL.OLIVE_HEDGE ?
            (sample(x + sx * c / 2, y + sx * s / 2) - sample(x - sx * c / 2, y - sx * s / 2)) / sx : 0;
          const latada = kind === COVER.TRELLIS && biome === BIOME.MADEIRA;
          const bardo = kind === COVER.TRELLIS && !latada && hash32(f.id, r) % 4 === 0;
          let breadth = bardo ? 0.83 : sz;
          let stature = latada ? 1.8 : (bardo ? 1.47 : sy) * (0.82 + noise * 0.35);
          if (region.biome === BIOME.BEIRAS && (kind === COVER.PINE || kind === COVER.EUCALYPTUS)) {
            const fringe = !insideCanopy(x - 8, y) || !insideCanopy(x + 8, y) ||
              !insideCanopy(x, y - 8) || !insideCanopy(x, y + 8);
            if (fringe) stature *= 0.54 + 0.36 * noise;
            if (r % 12 === 0 || (r - 1) % 12 === 0) {
              breadth *= kind === COVER.PINE ? 0.39 : 0.58;
              stature *= 0.80;
            }
          }
          rowBins[bin].push([bardo ? MODEL.VINE : model, x, y, position, angle, sx,
            stature, breadth,
            latada ? COVER.MADEIRA_VINE_POIO : kind, grade]);
        }
      }
    }
  }

  const sparse = (tile.buildings?.length ?? 0) < 28;
  const openMontado = biome === BIOME.ALENTEJO && sparse;
  let oakDensityAt;
  if (hasMontado || openMontado) visitMontado(zone, originX, originY, size, (e, n, seed, roll) => {
    const x = e - originX, y = n - originY, k = at(x, y), kind = mask[k * 4 + 1];
    if (blocked[k]) return;
    const stand = kind === COVER.MONTADO || kind === COVER.HOLM_OAK;
    if (!stand && !(openMontado && mask[k * 4] === LC.DEFAULT)) return;
    const field = fields[fieldMap[k]];
    const farmland = field?.lc === LC.FARMLAND && contains(field.rings, x, y);
    // Compensate for proposals removed by the local spacing test.
    oakDensityAt ??= montadoDensityWindow(originX, originY, size);
    if (roll >= 0.91) return;
    const density = oakDensityAt(e, n);
    if (roll >= density * (farmland ? 0.11 : stand ? 0.514 : 0.073) ||
        !montadoHasRoom(zone, e, n, seed)) return;
    const h = sample(x, y);
    if ((!stand && !(h > 45 && h < 425)) || slopeAt(x, y) >= 0.50) return;
    const cork = kind === COVER.MONTADO || !stand && seed % 2 === 0;
    const variant = cork ? (seed % 5 < 3 ? 1 : 2) : 0;
    const form = hash32(seed, 4);
    const age = (form & 65535) / 65536;
    const alentejo = biome === BIOME.ALENTEJO;
    const width = alentejo ? 5.2 + 6.3 * age ** 1.30 : 4.8 + 11 * age ** 1.65;
    const height = alentejo ? 4.6 + age * 4.1 : 4.4 + age * 5.3;
    const yaw = (form >>> 16) / 65536 * Math.PI * 2;
    // Vary crown closure across the existing density field without changing
    // the accepted stem set. Holm oaks squat lower than cork oaks.
    const closure = alentejo ? 0.93 + 0.27 * density : 1;
    const spread = width * closure;
    add(MODEL.OAK, x, y, h, yaw, spread, height * (alentejo ? cork ? 1.09 : 0.87 : 1),
      spread * (0.93 + 0.13 * roll), variant);
  });
  const summitTile = graniteTile && region.estrela && tile.terrain?.heights.some(h => h > 1660);
  const madeiraSummit = intersectsMadeiraSummit(tile);
  const clearMonsantoPlant = region.monsanto ? monsantoPlantClearance(bucket[MODEL.TOR], STRIDE, size) : null;
  let clearGranite;
  const gridStep = size / (terrainGrid(tile).n - 1);
  function addBoulder(x, y, h, angle, width, height, depth, variant) {
    clearGranite ??= graniteClearance(tile, 3);
    if (!clearGranite(x, y, Math.max(width, depth) * 0.55) ||
        region.estrela && !clearsTorre(originX + x, originY + y, width / 2)) return false;
    const seat = graniteSeat(sample, gridStep, x, y, width, depth, height * 0.22);
    return h - seat.h <= height * 0.82 &&
      addRock(MODEL.GRANITE_BOULDER, x, y, seat.h, angle, width, height, depth, variant, seat);
  }
  for (let j = 0; j < size; j += 12) for (let i = 0; i < size; i += 12) {
    const seed = hash32(zone, originX + i, originY + j), rand = seed / 4294967296;
    const x = i + rand * 11, y = j + (seed % 109) / 10;
    if (!inTile(x, y)) continue;
    const k = at(x, y), lc = mask[k * 4];
    let kind = mask[k * 4 + 1];
    if (!blocked[k] && region.monsanto && (kind === COVER.SCRUB || kind === COVER.GRASS || kind === COVER.ROCK) &&
        inMonsantoTorField(originX + x, originY + y)) {
      const patch = graniteOutcrop(originX + x, originY + y);
      if (rand < (1 - 0.86 * patch) * (kind === COVER.ROCK ? 0.36 : 0.63) && slopeAt(x, y) < 1.15) {
        const species = hash32(seed, 52) / 4294967296;
        const width = species < 0.24 ? 3.2 + 3.4 * rand : 1.4 + 2.8 * rand;
        if (clearMonsantoPlant(x, y, width)) {
          const h = sample(x, y), yaw = species * Math.PI * 2;
          if (species < 0.12) add(MODEL.OAK, x, y, h, yaw, width, width * 0.89, width * 0.84, 0);
          else if (species < 0.24) add(MODEL.ORCHARD, x, y, h, yaw, width, width * 0.80, width * 0.89, COVER.OLIVE);
          else add(MODEL.SCRUB, x, y, h, yaw, width, width * 0.44, width * 0.86, 4);
        }
      }
      continue;
    }
    const openSummit = summitTile && (kind === COVER.SCRUB || kind === COVER.GRASS || kind === COVER.ROCK);
    if (biome === BIOME.AZORES && !blocked[k] && scatterUpland(MODEL, add, sample, mask, k, x, y, seed, rand)) continue;
    if (blocked[k] || !openSummit && !IRREGULAR.has(kind) &&
        !(kind === COVER.GRASS && (madeiraSummit || lc === LC.DEFAULT && sparse))) continue;
    const h = sample(x, y), angle = rand * Math.PI * 2;
    if (madeiraSummit && (kind === COVER.SCRUB || kind === COVER.GRASS || kind === COVER.ROCK)) {
      const e = originX + x, n = originY + y;
      const weight = madeiraSummitWeight(zone, e, n, h, lc);
      if (weight === 1 || weight > 0 && hash32(seed, 91) / 4294967296 < weight) {
        if (rand >= 0.57) continue;
        const slope = slopeAt(x, y);
        const heath = madeiraSummitHeath(e, n, lc, 1 - 1 / Math.hypot(1, slope),
          summitChannelAt(drainage, size, x, y));
        if (heath > 0.1 && rand < 0.71 * heath && slope < 1.2) {
          const width = 0.8 + 1.4 * heath;
          add(MODEL.SCRUB, x, y, h - 0.055, angle, width, width * 0.26, width * 0.76, 4);
        } else if (rand < 0.16 * (1 - heath) && slope < 1.55) {
          const width = 0.48 + 1.5 * (hash32(seed, 92) / 4294967296) ** 2;
          add(MODEL.BOULDER, x, y, h - width * 0.18, angle, width, width * 0.54, width * 0.81, 2);
        }
        continue;
      }
    }
    if (zone === ZONE.MADEIRA && h > 26 && (kind === COVER.SCRUB || kind === COVER.GRASS) &&
        slopeAt(x, y) >= Math.sqrt(3)) continue;
    const alpine = openSummit ? alpineGraniteWeight(originX + x, originY + y, h) : 0;
    if (alpine > 0) {
      const e = originX + x, n = originY + y;
      const [slab, pocket] = alpineGranitePattern(e, n, h, 0.65);
      const patch = alpineGraniteClump(e, n);
      const slope = slopeAt(x, y);
      const slopeScatter = smoothstep(0.20, 0.58, slope) * (1 - smoothstep(0.86, 1.30, slope));
      const stone = hash32(seed, 20) / 4294967296;
      // Sample slope boulders independently of the vegetation and slab masks.
      if (stone < alpine * slopeScatter * (0.26 + 0.25 * patch)) {
        const width = 1.15 + 2.45 * (hash32(seed, 21) / 4294967296) ** 1.45;
        const height = width * (0.61 + 0.23 * pocket), depth = width * 0.86;
        if (addBoulder(x, y, h, angle, width, height, depth, 2)) continue;
        // A path may cross the sampled corner of an otherwise natural cell.
        // Give that cell one alternate point while keeping a single slot.
        const px = i + 11.5 - (x - i), py = j + 11.5 - (y - j);
        if (inTile(px, py) && coverAt(px, py) === kind) {
          const alternateGrade = slopeAt(px, py);
          if (alternateGrade >= 0.20 && alternateGrade <= 1.30 &&
              addBoulder(px, py, sample(px, py), angle, width, height, depth, 2)) continue;
        }
      }
      if (clearsTorre(e, n, 1.2) && slope < 0.7 &&
          rand < alpine * (kind === COVER.SCRUB ? 0.40 : 0.19) && pocket > 0.40) {
        const broom = hash32(seed, 17) / 4294967296 > 0.59;
        const width = 0.7 + 1.30 * patch;
        add(MODEL.SCRUB, x, y, h - 0.06, angle, width, (broom ? 0.58 : 0.38) * width, width * 0.9, broom ? 5 : 4);
        continue;
      }
      if (rand < alpine * (kind === COVER.ROCK ? 0.65 : 0.25) * (0.32 + slab) && patch > 0.29) {
        const grain = hash32(seed, 18) / 4294967296;
        const width = 0.48 + 3.2 * grain ** 1.8 * (0.45 + patch);
        if (addBoulder(x, y, h, angle, width, width * (0.45 + 0.23 * pocket), width * 0.86, 0) &&
            width > 1.05 && hash32(seed, 19) / 4294967296 < patch * 0.48) {
          const dx = x + width * 0.8 * Math.cos(angle), dy = y + width * 0.8 * Math.sin(angle);
          if (inTile(dx, dy) && !blocked[at(dx, dy)] && coverAt(dx, dy) === kind) {
            addBoulder(dx, dy, sample(dx, dy), angle + 1.2, width * 0.47, width * 0.28, width * 0.38, 1);
          }
        }
        continue;
      }
      if (rand < alpine * 0.71) continue;
    }
    if (kind === COVER.GRASS && lc === LC.DEFAULT) {
      if (!sparse) continue;
      const patch = hash32(zone, Math.floor((originX + x) / 148), Math.floor((originY + y) / 148)) % 10;
      if (biome === BIOME.TRAS_OS_MONTES && h > 540 && patch < 5 && rand < 0.39) kind = COVER.SCRUB;
      else if (biome === BIOME.AZORES && h > 260 && patch < 5 && rand < 0.42) kind = COVER.SCRUB;
      else continue;
    }
    if (kind === COVER.DUNE) {
      if (rand < 0.28 && (biome === BIOME.COAST || biome === BIOME.ALGARVE) &&
          h > 1.5 && h < 70 && slopeAt(x, y) < 0.55) {
        add(MODEL.GRASS, x, y, h, angle, 1.3, 0.72 + rand, 0.95, 0);
      } else if (coastalDunes && rand < 0.62 && hash32(seed, 244) / 4294967296 <
          duneMatProbability(sample, x, y, h, slopeAt(x, y), originX + x, originY + y)) {
        const width = 2.4 + 3.1 * rand;
        const dx = Math.cos(angle) * width / 2, dy = Math.sin(angle) * width / 2;
        const pitch = (sample(x + dx, y + dy) - sample(x - dx, y - dy)) / width;
        add(MODEL.ICE_PLANT, x, y, h - 0.045, angle, width, 0.17 + 0.16 * rand, width * 0.85, 0, pitch);
      }
    } else if (kind === COVER.MARSH && rand < 0.45 && h < 12) {
      add(MODEL.GRASS, x, y, h, angle, 1.5, 0.50, 1.5, 1);
    } else if (kind === COVER.TIDAL_MARSH) {
      if (rand >= 0.68) continue;
      const initial = sampleTidalMarsh(mask, side, size, x, y);
      // The wet end of the network has less room for plants. Recover some
      // density on the remaining bankside vegetation without filling mud.
      if (rand >= 0.46 + 0.22 * Math.max(0, 1 - initial.shore / 65)) continue;
      // Re-home a rejected tuft in its own 12 m planting cell. Keep a single
      // candidate slot even where the channel cuts through the old placement.
      for (let attempt = 0; attempt < 7; attempt++) {
        const jitter = attempt ? hash32(seed, attempt) : 0;
        const px = attempt ? i + 0.7 + (jitter & 255) * (10.6 / 255) : x;
        const py = attempt ? j + 0.7 + (jitter >>> 8 & 255) * (10.6 / 255) : y;
        if (!inTile(px, py) || blocked[at(px, py)] || coverAt(px, py) !== COVER.TIDAL_MARSH) continue;
        const { clearance, highMarsh } = attempt ? sampleTidalMarsh(mask, side, size, px, py) : initial;
        if (clearance < 1.25) continue;
        add(MODEL.GRASS, px, py, attempt ? sample(px, py) : h, angle,
          1.35 + rand * 0.70, 0.18 + rand * 0.12 + 0.05 * highMarsh, 1.55, HALOPHYTE_VARIANT, 0, undefined, highMarsh);
        break;
      }
    } else if (kind === COVER.SCRUB && rand < 0.72 &&
        !(region.monsanto || region.estrela && h > 1280 && rand > 0.43)) {
      if (maquisSurface && rand < maquisWeight(zone, originX + x, originY + y, kind)) continue;
      const upland = region.estrela && h > 930 || biome === BIOME.TRAS_OS_MONTES && h > 650;
      const variant = upland ? rand < 0.40 ? 1 : 2 : 0;
      const height = biome === BIOME.TRAS_OS_MONTES && h > 650 ? 0.23 + rand * 0.5 : 0.28 + rand;
      add(MODEL.SCRUB, x, y, h, angle, 1 + rand, height, 1 + rand * 2, variant);
    } else if ((kind === COVER.ROCK || (region.monsanto || region.estrela && h > 1280) && kind === COVER.SCRUB) && rand < 0.73) {
      if (region.monsanto && inMonsantoTorField(originX + x, originY + y)) continue;
      const width = region.monsanto || region.sintra ? 2 + rand * 7 : 0.6 + rand * 4;
      if (region.estrela && !clearsTorre(originX + x, originY + y, width / 2)) continue;
      if (graniteTile && rockRegionWeights(zone, originX + x, originY + y).granite > 0.15) {
        addBoulder(x, y, h, angle, width, width * 0.61, width * 0.87, wallType);
      } else {
        add(MODEL.BOULDER, x, y, h - width * 0.15, angle, width, width * 0.68, width * 0.87, wallType);
      }
    }
  }
  if (hasClosedCanopy) {
    for (const aerial of [true, false]) {
      visitForestCandidates(zone, originX, originY, size, aerial, (x, y, seed) => {
        const k = at(x, y), kind = mask[k * 4 + 1];
        if (blocked[k] || !CLOSED_CANOPY.has(kind)) return;
        const field = fields[fieldMap[k]], plantation = ROW[kind];
        if (field && !contains(field.rings, x, y) || !aerial && plantation) return;
        const park = kind === COVER.LAUREL ? fanalParkWeight(zone, originX + x, originY + y) : 0;
        const thinning = hash32(seed, 8) / 4294967296;
        if (maquisSurface && thinning < maquisWeight(zone, originX + x, originY + y, kind)) return;
        // Use the same stems for both LODs in the open stands. Fade the dense
        // near-tree layer into the park before reaching the open core.
        if (aerial ? thinning < 0.79 * park : thinning < Math.min(1, 2 * park)) return;
        const rand = hash32(seed, 9) / 4294967296, mix = hash32(seed, 10) / 4294967296;
        const h = sample(x, y), angle = rand * Math.PI * 2;
        if (zone === ZONE.MADEIRA && h > 26 && slopeAt(x, y) >= Math.sqrt(3)) return;
        if (aerial) {
          const neighbours = Number(insideCanopy(x - 7, y)) + Number(insideCanopy(x + 7, y)) +
            Number(insideCanopy(x, y - 7)) + Number(insideCanopy(x, y + 7));
          const species = aerialCrown(kind, mix, region.arboretum);
          const [width, height, shape] = forestDimensions(species, seed, true, park);
          let spread = 1 - 0.085 * (4 - neighbours) * (1 - park);
          let stature = height;
          if (region.biome === BIOME.BEIRAS && (kind === COVER.PINE || kind === COVER.EUCALYPTUS)) {
            // Reserve the same clear lane as the ground shader. Aerial
            // crowns have random yaw, so bound both axes at the lane.
            const direction = mask[k * 4 + 2] * Math.PI / 255;
            const pitch = plantation[1];
            const cross = (originY + y) * Math.cos(direction) - (originX + x) * Math.sin(direction);
            const lane = (cross / pitch - mask[k * 4 + 3] / 255 - 0.5) / 12;
            const gap = Math.abs(lane - Math.round(lane)) * 12 * pitch;
            spread = Math.min(spread, Math.max(0.045, (gap - 2.6) * 1.85 / width));
            stature *= Math.min(1, spread * 1.35);
          }
          // Aerial crowns carry surrounding cover in the otherwise unused grade field.
          add(MODEL.CANOPY, x, y, h, angle, width * spread, stature, width * spread * shape, species,
            neighbours / 4 * (1 - park));
          if (park > 0) add(MODEL.TIL, x, y, h, angle, width * spread, height, width * spread * shape, kind);
          return;
        }
        let model = MODEL.TALL_TREE;
        let species = kind === COVER.LAUREL ? CROWN.LAUREL : CROWN.BROADLEAF;
        if (kind === COVER.HUMID_FOREST) {
          if (region.arboretum && mix >= 0.55 && mix < 0.80) {
            model = MODEL.CRYPTOMERIA;
            species = CROWN.ARBORETUM_CONIFER;
          } else if (region.arboretum && mix >= 0.93) {
            model = MODEL.EUCALYPTUS;
            species = CROWN.EUCALYPTUS;
          } else if (mix >= 0.80) {
            model = MODEL.PINE;
            species = CROWN.PINE;
          }
        }
        const [width, height, shape] = forestDimensions(species, seed, false);
        add(model, x, y, h, angle, width, height, width * shape, kind);
        if (kind === COVER.HUMID_FOREST && region.arboretum && mix < 0.11) {
          const nx = x + 3.4 * Math.cos(angle), ny = y + 3.4 * Math.sin(angle);
          if (inTile(nx, ny) && coverAt(nx, ny) === kind) {
            add(MODEL.TREE_FERN, nx, ny, sample(nx, ny), angle, 3.2, 2.8 + rand * 2.2, 3.2, kind);
          }
        }
      });
    }
  }
  if (poioSections) {
    // Share space with natural stands on mixed tiles before filling the treads.
    poioPlantReserve = 0;
    const planted = new Set();
    const plantColumns = Math.ceil(size / 2.4);
    for (const [x, y, h, angle, length, height, depth, kind, east, north] of poioSections) {
      if (total >= TILE_INSTANCE_LIMIT) break;
      if (kind === COVER.MADEIRA_POIO || length < 1.05) continue;
      const e = originX + x, n = originY + y;
      const seed = hash32(zone, Math.round(e * 20), Math.round(n * 20), h);
      const banana = kind === COVER.MADEIRA_BANANA_POIO;
      const back = Math.min(depth - 0.65, (banana ? 0.48 : 0.54) * depth);
      const px = x + east * back, py = y + north * back;
      const plantCell = Math.floor(px / 2.4) + Math.floor(py / 2.4) * plantColumns;
      if (poioAt(px, py) !== kind || planted.has(plantCell)) continue;
      const variation = (seed & 65535) / 65536;
      const width = 2.1 + variation * 0.55;
      const success = banana
        ? add(MODEL.BANANA, px, py, h + height, variation * Math.PI * 2, width, 2.38 + variation * 0.65, width, COVER.BANANA)
        : add(MODEL.TRELLIS, px, py, h + height, angle, length * 0.94, 1.8, Math.min(2.4, depth - 0.7), kind);
      if (success) planted.add(plantCell);
      // Leave access gaps in the north coast's woven heather screens.
      if (success && !banana && h % 8 === 0 && seed % 9 !== 0 &&
          poioDistrictAt(madeiraDistricts, e, n) === POIO_NORTH) {
        add(MODEL.POIO_WINDBREAK, x + east * 0.22, y + north * 0.22, h + height,
          angle, length * 0.98, 1.25, 0.12, 0);
      }
    }
  }
  // Round-robin spatial bins before the tile cap so a large field does not fill only its first rows.
  const longest = rowBins.reduce((max, bin) => Math.max(max, bin.length), 0);
  for (let i = 0; i < longest && total < TILE_INSTANCE_LIMIT; i++) {
    for (const bin of rowBins) if (bin[i]) add(...bin[i]);
  }
  if (biome === BIOME.ALENTEJO && !bucket[MODEL.EIRA].length) {
    const crops = bucket[MODEL.CROP];
    const court = threshingCourt(tile, crops, STRIDE, COVER.WHEAT,
      (x, y) => !blocked[at(x, y)] && (coverAt(x, y) === COVER.GRASS ||
        mask[at(x, y) * 4] === LC.BUILTUP), sample, (x, y) => {
        for (const values of bucket) for (let i = 0; i < values.length; i += STRIDE) {
          const radius = 6.2 + Math.max(values[i + 4], values[i + 6]) * 0.83;
          if ((x - values[i]) ** 2 + (y + values[i + 2]) ** 2 < radius ** 2) return true;
        }
        return false;
      });
    if (court) {
      crops.splice(court.i, STRIDE);
      total--;
      add(MODEL.EIRA, court.x, court.y, court.h, court.yaw, 8, 1, 6.7, 1);
    }
  }
  // Reuse a harvest slot on a wide crossing. Limit storage huts to one
  // per working salt tile and leave the other crossings to the harvest.
  const heaps = bucket[MODEL.SALT_MOUND];
  let hut = -1;
  for (let i = 0; i < heaps.length && heaps.length >= 12 * STRIDE; i += STRIDE) {
    const x = heaps[i], y = -heaps[i + 2];
    if (hut >= 0 && heaps[i + 8] <= heaps[hut + 8]) continue;
    if (slopeAt(x, y) > 0.035 || x < 5 || x > size - 5 || y < 5 || y > size - 5) continue;
    if ([-4, 0, 4].every(u => [-4, 0, 4].every(v => !blocked[at(x + u, y + v)] &&
        coverAt(x + u, y + v) === COVER.SALT))) hut = i;
  }
  if (hut >= 0) {
    const [x, h, z, yaw] = heaps.splice(hut, STRIDE);
    total--;
    add(MODEL.GREENHOUSE, x, -z, h - 0.14, yaw, 5.2, 3.66, 3.3, COVER.SALT);
  }
  // Old holm oaks retained in extensive arable fields. Thin in world
  // space, with a setback from tile edges, structures and crop margins.
  if (openMontado) {
    const rows = bucket[MODEL.CROP], trees = bucket[MODEL.OAK];
    for (let i = rows.length - STRIDE; i >= 0; i -= STRIDE) {
      if (rows[i + 7] !== COVER.WHEAT || rows[i + 8] > 0.0025) continue;
      const x = rows[i], y = -rows[i + 2];
      if (x < 32 || y < 32 || x > size - 32 || y > size - 32 || slopeAt(x, y) > 0.19) continue;
      if (![-8, 0, 8].every(u => [-8, 0, 8].every(v => !blocked[at(x + u, y + v)] &&
          coverAt(x + u, y + v) === COVER.WHEAT))) continue;
      let clear = true;
      for (let j = 0; j < trees.length; j += STRIDE) {
        if ((x - trees[j]) ** 2 + (y + trees[j + 2]) ** 2 < 85 ** 2) { clear = false; break; }
      }
      if (!clear) continue;
      const width = 8.2 + 3 * rows[i + 8] / 0.0025;
      rows.splice(i, STRIDE);
      total--;
      add(MODEL.OAK, x, y, sample(x, y), width, width, width * 0.82, width * 0.92, 0);
    }
  }
  fieldMargins(tile, region, MODEL, bucket, STRIDE, mask, blocked, at, sample, slopeAt);
  ruralEdges(tile, region, MODEL, bucket, STRIDE, fields, at, blocked, mask, sample, slopeAt);
  if (biome === BIOME.BEIRAS) {
    const trees = bucket[MODEL.ORCHARD];
    for (let i = 0; i < trees.length; i += STRIDE) {
      if (trees[i + 7] !== COVER.PEAR && trees[i + 7] !== COVER.CHESTNUT) continue;
      const field = fields[fieldMap[at(trees[i], -trees[i + 2])]];
      if (cherryBelt(region, field)) {
        trees[i + 7] = CHERRY;
        trees[i + 5] = Math.min(4.4, trees[i + 5]);
      }
    }
  }
  const groups = bucket.flatMap((values, model) => values.length ? [{ model, values: new Float32Array(values) }] : []);
  for (const group of groups) {
    if (rockTilts.has(group.model)) group.tilts = Float32Array.from(rockTilts.get(group.model));
  }
  for (const [lineId, values] of wallGroups) {
    if (values.length) groups.push({ model: MODEL.WALL, lineId, values: new Float32Array(values) });
  }
  return groups;
}
