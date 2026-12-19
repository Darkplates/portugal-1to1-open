import { scale } from '../engine/quality-budgets.js';
import { views } from './wayfinding-data.js';
import { onBeach } from './wayfinding-sites.js';
import { poles } from './service-data.js';
import { AREA, LC, PT, STYLE, TILE_SIZE, TREE, ZONE } from '../../shared/enums.js';
import { insidePolygon, isLisbon, isPorto } from '../decor/sites.js';
import { unproject } from '../../shared/geo.js';
import { hash32, mulberry32 } from '../../shared/hash.js';
import { pointLandmarkOwner, pointPropModel } from '../heritage/point-claims.js';
import { LAMP_MODELS, POINT_MODELS, TREE_MODELS } from './catalog.js';
import { heritagePlacement, isHeritagePoint } from './heritage-placement.js';
import { faroStreetFurniture } from './faro-street.js';
import { planEstateCourts } from './estate-courts.js';
import { addIslandFields } from './island-fields.js';
import { MONTADO_FAR, montadoForTile, plantMontado } from './montado.js';
import { addParkedCars } from './parking.js';
import { planStreetLamps } from './street-lamps.js';
import { streetSites } from './street-sites.js';
import { lisbonTreeSelector, mixedLisbonTreeModel, usesLisbonTreeMix } from './lisbon-trees.js';
import { planYardProps } from './yards.js';

const regions = await import('../../shared/regions.js').catch(() => null);
const TREE_BUDGET = { low: 6000, medium: 6000, high: 6000 };
// Slight sun fading on painted hardware. Coloured instance batches use
// the engine's medium distance cutoff (430 m on High).
function hardwareTint(id) {
  const wear = (hash32(id) & 255) / 255;
  return [1 - .06 * wear, 1 - .085 * wear, 1 - .12 * wear];
}
const TAU = 2 * Math.PI;
const HISTORIC = new Set([
  STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA, STYLE.LISBOA_BAIRRO_ALTO,
  STYLE.PORTO_HISTORIC, STYLE.COIMBRA, STYLE.SINTRA_ROMANTIC, STYLE.AVEIRO_NOUVEAU,
  STYLE.EVORA_HISTORIC, STYLE.BELEM,
]);
// Use one orange mesh per tile to keep base and extension batches mergeable.
// The denser regional canopy keeps the same fruit-free far geometry.
const LADEN_ORANGE_STYLES = new Set([
  STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES, STYLE.BEIRA_SCHIST, STYLE.BEIRA_GRANITE,
  STYLE.CENTRO_LITORAL, STYLE.OESTE_RIBATEJO, STYLE.ALENTEJO_WHITE, STYLE.ALGARVE, STYLE.MADEIRA, STYLE.AZORES,
]);

// L0 probability per four-metre cell, followed by the standalone species fallback.
const VEGETATION = {
  [LC.PARK]: [0.12, TREE.PLANE],
  [LC.FOREST_CONIFER]: [0.38, TREE.MARITIME_PINE],
  [LC.FOREST_BROADLEAF]: [0.36, TREE.OAK],
  [LC.FOREST_MIXED]: [0.40, TREE.OAK],
  [LC.ORCHARD]: [0.26, TREE.ORANGE],
  [LC.OLIVE_GROVE]: [0.21, TREE.OLIVE],
  [LC.CORK_OAK]: [0.10, TREE.CORK_OAK],
  [LC.EUCALYPTUS]: [0.35, TREE.EUCALYPTUS],
};

function styleAt(zone, x, y) {
  if (regions?.styleAt) return regions.styleAt(zone, x, y);
  if (zone === ZONE.MADEIRA) return STYLE.MADEIRA;
  if (zone >= ZONE.AZORES_W && zone <= ZONE.AZORES_E) return STYLE.AZORES;
  if (zone !== ZONE.MAINLAND) return STYLE.DEFAULT;
  const [lon, lat] = unproject(zone, x, y);
  if (lon >= -9.153 && lon <= -9.124 && lat >= 38.706 && lat <= 38.717) {
    return STYLE.LISBOA_BAIXA_CHIADO;
  }
  if (lon >= -8.621 && lon <= -8.604 && lat >= 41.139 && lat <= 41.149) {
    return STYLE.PORTO_HISTORIC;
  }
  return STYLE.DEFAULT;
}

function treeFor(style, lc, fallback) {
  const species = regions?.defaultTreeSpecies?.(style, lc);
  if (TREE_MODELS[species]) return TREE_MODELS[species];
  if (style === STYLE.AZORES && (lc === LC.FOREST_BROADLEAF || lc === LC.FOREST_MIXED)) {
    return TREE_MODELS[TREE.LAUREL];
  }
  if (style === STYLE.MADEIRA && lc === LC.PARK) return TREE_MODELS[TREE.PALM];
  return TREE_MODELS[fallback];
}

function makeTerrainSampler(terrain, size) {
  const n = terrain?.n;
  const heights = terrain?.heights;
  if (!Number.isInteger(n) || n < 2 || heights?.length !== n * n) return null;
  const scale = (n - 1) / size;
  return (x, y) => {
    const sx = x * scale;
    const sy = y * scale;
    const i = Math.min(n - 2, Math.floor(sx));
    const j = Math.min(n - 2, Math.floor(sy));
    const offset = j * n + i;
    const u = sx - i;
    const v = sy - j;
    const south = heights[offset] * (1 - u) + heights[offset + 1] * u;
    const north = heights[offset + n] * (1 - u) + heights[offset + n + 1] * u;
    return south * (1 - v) + north * v;
  };
}

function addVegetation(tile, size, level, originX, originY, occupied, count, add, treeLimit) {
  const n = tile.landcover?.n;
  const cells = tile.landcover?.cls;
  const sampleGround = makeTerrainSampler(tile.terrain, size);
  if (!sampleGround || !Number.isInteger(n) || n < 1 || cells?.length !== n * n) return;

  const style = styleAt(tile.zone, originX + size / 2, originY + size / 2);
  const seed = hash32(tile.zone, level, tile.x, tile.y);
  const random = mulberry32(seed);
  const density = [1, 0.30, 0.09][level];
  const modelForClass = [];
  const mixedParks = usesLisbonTreeMix(style);
  const step = size / n;
  const montado = montadoForTile(tile.zone, originX, originY, size, cells,
    style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC);
  const planted = montado
    ? plantMontado(tile, size, level, originX, originY, montado, sampleGround, add, treeLimit - count)
    : 0;
  count += planted;
  const coarseCanopy = level > 0 && planted > 0;
  // Visit every cell once in a seeded permutation so hitting the cap never
  // leaves one side of the tile bare. 128² is the normal, power-of-two grid.
  const length = cells.length;
  const stride = (length & (length - 1)) === 0 ? 7919 : length - 1 || 1;
  let index = seed % length;
  for (let visited = 0; visited < length && count < treeLimit; visited++) {
    const cell = index;
    index = (index + stride) % length;
    const lc = cells[cell];
    const spec = VEGETATION[lc];
    if (!spec || occupied?.[cell] || random() >= spec[0] * density) continue;

    const x = (cell % n + 0.16 + random() * 0.68) * step;
    const y = (Math.floor(cell / n) + 0.16 + random() * 0.68) * step;
    const yaw = random() * TAU;
    const scale = 0.72 + random() * 0.54;
    if (montado?.(lc, x, y)) continue;
    const model = mixedParks && lc === LC.PARK
      ? mixedLisbonTreeModel(seed) : (modelForClass[lc] ??= treeFor(style, lc, spec[1]));
    // At coarse LOD, cork oaks in the same tile can use the existing canopy batch.
    const name = coarseCanopy && model === TREE_MODELS[TREE.CORK_OAK] ? MONTADO_FAR : model;
    if (add(name, x, y, sampleGround(x, y), yaw, scale)) count++;
  }
  return count;
}

function collectInstances(far, useLadenOranges = false) {
  const groups = new Map();
  function add(name, x, y, z, yaw, scale, color, pitch = 0, heightScale = scale, widthScale = scale,
    rise = 0, depthRise = 0) {
    if (!Number.isFinite(Math.fround(x)) || !Number.isFinite(Math.fround(y))
        || !Number.isFinite(Math.fround(z))) return false;

    const model = useLadenOranges && name === 'orange' ? 'orange-laden' : name;
    const key = far ? model + '@far' : model;
    let group = groups.get(key);
    if (!group) {
      group = { matrices: new Float32Array(16 * 16),
        colors: color ? new Float32Array(16 * 3) : undefined, count: 0 };
      groups.set(key, group);
    }
    const offset = group.count * 16;
    if (offset === group.matrices.length) {
      const matrices = new Float32Array(offset * 2);
      matrices.set(group.matrices);
      group.matrices = matrices;
      if (group.colors) {
        const colors = new Float32Array(group.count * 6);
        colors.set(group.colors);
        group.colors = colors;
      }
    }

    const cosine = Math.cos(yaw), sine = Math.sin(yaw);
    const c = cosine * scale, s = sine * scale;
    const cp = pitch ? Math.cos(pitch) : 1;
    const sp = pitch ? Math.sin(pitch) : 0;
    const m = group.matrices;
    // Column-major rotation Y * rotation X, then translation in the engine frame.
    m[offset] = c;
    m[offset + 1] = rise;
    m[offset + 2] = -s;
    m[offset + 4] = sine * heightScale * sp;
    m[offset + 5] = heightScale * cp;
    m[offset + 6] = cosine * heightScale * sp;
    m[offset + 8] = sine * widthScale * cp;
    m[offset + 9] = depthRise ? depthRise : -widthScale * sp;
    m[offset + 10] = cosine * widthScale * cp;
    m[offset + 12] = x;
    m[offset + 13] = z;
    m[offset + 14] = -y;
    m[offset + 15] = 1;
    if (color) group.colors.set(color, group.count * 3);
    group.count++;
    return true;
  }

  return { add, groups, finish: () => Array.from(groups, ([model, { matrices, colors, count }]) => ({
    model,
    matrices: matrices.slice(0, count * 16),
    ...(colors && { colors: colors.slice(0, count * 3) }),
  })) };
}

function ladenOranges(tile, size, originX, originY) {
  return Number.isFinite(originX + originY) &&
    LADEN_ORANGE_STYLES.has(styleAt(tile.zone, originX + size / 2, originY + size / 2));
}

function addYards(tile, opts, add) {
  for (const { model, x, y, z, yaw, scale, source, rise, depthRise } of planYardProps(tile, opts)) {
    const maturity = hash32(tile.zone, source, 0x48544754) / 0x100000000;
    const height = model === 'olive' ? .87 + maturity * .43
      : model === 'fig' ? scale * (1.11 + maturity * .09)
        : model === 'ramada' ? .96 + maturity * .08 : scale;
    add(model, x, y, z, yaw, scale, undefined, 0, height, scale, rise, depthRise);
  }
}

// Base-only streaming can ship the yard instances with the houses. The
// later props extension does not need to hold or recalculate the plan.
export function buildYardProps(tile, opts = {}) {
  const { add, finish } = collectInstances(opts.detail === 0, opts.detail !== 0 &&
    ladenOranges(tile, tile.size ?? TILE_SIZE[0], tile.originX, tile.originY));
  addYards(tile, opts, add);
  return { instances: finish() };
}

export function buildProps(tile, opts = {}) {
  const level = opts.level ?? tile.level ?? 0;
  if (!Number.isInteger(level) || level < 0 || level >= 3) return { instances: [] };

  const size = tile.size ?? TILE_SIZE[level];
  if (!Number.isFinite(size) || size <= 0) return { instances: [] };
  const originX = tile.originX ?? (tile.x ?? 0) * size;
  const originY = tile.originY ?? (tile.y ?? 0) * size;
  const far = level > 0 || opts.detail === 0;
  const { add, groups, finish } = collectInstances(far, !far && ladenOranges(tile, size, originX, originY));
  // Keep a single batch per family, including tiles crossing a style boundary.
  const district = level === 0 && tile.points?.some(p => p.kind === PT.KIOSK || p.kind === PT.BOLLARD || p.kind === PT.BENCH || p.kind === PT.BUS_STOP || p.kind === PT.STREET_LAMP)
    ? styleAt(tile.zone, originX + size / 2, originY + size / 2) : undefined;
  const stonePosts = district === STYLE.PORTO_HISTORIC || district === STYLE.MINHO_GRANITE ||
    district === STYLE.BEIRA_GRANITE || district === STYLE.COIMBRA;
  const lisbon = isLisbon(district);
  const gardens = lisbon ? tile.areas?.filter(a => a.cls === AREA.GARDEN || a.cls === AREA.PARK) : null;
  const aliados = isPorto(district) && tile.roads?.some(r => r.name === 'Avenida dos Aliados');
  const arcade = lisbon && tile.roads?.some(r => r.name === 'Pra\u00e7a do Com\u00e9rcio');
  const treeLimit = scale(TREE_BUDGET, opts.quality ?? 'medium');
  let trees = 0;
  let selectTree;
  const n = tile.landcover?.n;
  const occupied = Number.isInteger(n) && n > 0 && tile.landcover?.cls?.length === n * n
    ? new Uint8Array(n * n) : null;
  let heritage;
  const lamps = level === 0 ? planStreetLamps(tile).lamps : [];
  const furniture = level === 0 ? streetSites(tile,lamps,TREE_BUDGET.high) : [];
  const moved = new Set(furniture.filter(s=>s.replaces !== undefined).map(s=>s.replaces));

  for (const point of tile.points ?? []) {
    const { kind, id, x, y, z, attr, dir } = point;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= size || y >= size
        || !Number.isFinite(Math.fround(z))) continue;
    if (level === 0 && isHeritagePoint(kind)) {
      heritage ??= heritagePlacement(tile, size, originX, originY, styleAt);
      const placement = heritage.point(point);
      if (placement) {
        const owner = kind === PT.FOUNTAIN && !tile.mock && !opts.mock
          ? pointLandmarkOwner('fountain', tile.zone, originX + x, originY + y) : undefined;
        const model = owner ? pointPropModel(owner, placement.model) : placement.model;
        add(model, placement.x, placement.y, placement.z, placement.yaw, placement.scale);
      }
      continue;
    }
    const isTree = kind === PT.TREE;
    if ((kind === PT.TRAFFIC_SIGNALS || kind === PT.VIEWPOINT) && moved.has(id)) continue;
    let model = POINT_MODELS[kind];
    if (kind === PT.VIEWPOINT && views.has(id)) model = 'lookout-rail';
    if (kind === PT.KIOSK && onBeach(tile,x,y)) model = 'beach-kiosk';
    else if (kind === PT.KIOSK && lisbon) model = 'lisbon-kiosk';
    if (kind === PT.BOLLARD && stonePosts) model = 'bollard-stone';
    if (kind === PT.BOLLARD && lisbon && tile.roads?.length) model = 'lisbon-post';
    if (kind === PT.BENCH && gardens?.some(a => insidePolygon(a.rings, x, y))) model = 'bench-garden';
    if (kind === PT.BUS_STOP && level === 0 && !tile.mock) {
      if (poles.has(id)) model = 'bus-pole';
      else if (isPorto(district)) model = 'bus-stcp';
      else if (!lisbon) model = 'bus-regional';
    }
    if (kind === PT.BENCH && aliados) {
      const [lon,lat] = unproject(tile.zone,originX+x,originY+y);
      if (lat > 41.1467 && lat < 41.14945 && lon > -8.61127 && lon < -8.61037) model = 'bench-aliados';
    }
    if (isTree) {
      if (trees >= treeLimit) continue;
      selectTree ??= lisbonTreeSelector(tile, styleAt, originX, originY, size);
      model = selectTree(point);
      trees++;
      if (occupied) occupied[Math.floor(y * n / size) * n + Math.floor(x * n / size)] = 1;
    } else if (kind === PT.STREET_LAMP) {
      if (level === 0) continue;
      model = attr === 1 ? LAMP_MODELS[2]
        : HISTORIC.has(styleAt(tile.zone, originX + x, originY + y)) ? LAMP_MODELS[0] : LAMP_MODELS[1];
    }
    if (!model) continue;

    const random = mulberry32(hash32(id));
    const yaw = Number.isFinite(dir) && dir >= 0 ? -(dir % 360) * Math.PI / 180
      : isTree || kind === PT.STATUE || kind === PT.MEMORIAL || kind === PT.WINDMILL
        ? random() * TAU : 0;
    const scale = isTree ? 0.77 + random() * 0.48 : 0.97 + random() * 0.06;
    const tinted = model === 'bench-garden' || model === 'lisbon-post' ||
      model === 'tram-stop' || model === 'traffic-signals' ||
      model.startsWith('bus-') || model === 'bench-aliados' || model === 'viewpoint' || model === 'lookout-rail' || model === 'bollard-stone';
    add(model, x, y, z, yaw, scale, tinted ? hardwareTint(id) : undefined);
  }

  if (trees < treeLimit) trees = addVegetation(tile, size, level, originX, originY, occupied, trees, add, treeLimit) ?? trees;
  if (level <= 1 && tile.zone >= ZONE.MADEIRA && tile.zone <= ZONE.AZORES_E) {
    addIslandFields(tile, { size, level, originX, originY, quality: opts.quality }, add);
  }
  if (level === 0) {
    heritage ??= heritagePlacement(tile, size, originX, originY, styleAt);
    for (const { x, y, z, yaw, scale } of heritage.nestPerches()) {
      add('stork-nest', x, y, z, yaw, scale);
      add('stork', x, y, z, yaw, scale);
    }

    for (const { model, x, y, z, yaw, scale } of lamps) {
      const porto = model === 'lamp-ornate' && styleAt(tile.zone, originX + x, originY + y) === STYLE.PORTO_HISTORIC;
      let key = porto ? 'lamp-porto' : model;
      if (arcade && model === 'lamp-ornate') {
        const [lon,lat] = unproject(tile.zone,originX+x,originY+y);
        if (lat >= 38.7062 && lat <= 38.7081 && lon >= -9.13795 && lon <= -9.13548) key = 'lamp-colonnade';
      }
      add(key, x, y, z, yaw, scale);
    }
    for (const { model, x, y, z, yaw } of furniture) {
      add(model, x, y, z, yaw, 1, model === 'waste-basket' || model === 'lamp-modern' ? undefined : hardwareTint(hash32(tile.x, tile.y, Math.round(x*100), Math.round(y*100))));
    }
    for (const { model, x, y, z, yaw, scale } of faroStreetFurniture(tile, opts.quality, lamps, furniture)) {
      add(model, x, y, z, yaw, scale, model === 'tree-planter' ? hardwareTint(hash32(tile.x, tile.y, x, y)) : undefined);
    }
    addParkedCars(tile, size, add);
    // Courtyard planting is High/Ultra only: Low and Medium keep the pre-courtyard
    // output. It runs before the yards so the full tile equals the streamed
    // extension (courts) followed by the base yards, instance for instance.
    if ((opts.quality === 'high' || opts.quality === 'ultra') && !far) {
      const sampleGround = makeTerrainSampler(tile.terrain, size);
      const placements = planEstateCourts({ ...tile, level, size, originX, originY }, {
        quality: opts.quality, models: groups, style: styleAt(tile.zone, originX + size / 2, originY + size / 2),
        sampleGround, treeRoom: Math.max(0, treeLimit - trees), neighbours: opts.neighbours,
      });
      for (const { model, x, y, z, yaw, scale, heightScale } of placements) {
        // All courtyard items enter a batch already emitted by the tile.
        const group = groups.get(model);
        add(model, x, y, z, yaw, scale, group.colors?.subarray(0, 3), 0, heightScale);
      }
    }
    if (opts.yards !== false) addYards(tile, opts, add);
  }
  return { instances: finish() };
}
