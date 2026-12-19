import { LANDCOVER_N, LC, TILE_SIZE } from '../../shared/enums.js';
import { SpatialIndex } from '../bake/geometry.js';
import { paintPolygon } from '../bake/raster.js';
import { censusKey, readCensusTable } from './census-table.js';
import { joinBuildings, publish, writeCell } from './io.js';
import { cellKey, cellsForBox, findPolygon, interiorPoint, originOf, projectPolygons } from './spatial.js';
import { lowerProperties, property, readVectors } from './vectors.js';

export const NO_OVERRIDE = 255;
export const COS_STEP = TILE_SIZE[2] / LANDCOVER_N;
const PARISH = ['freguesia', 'freguesia_nome', 'freguesia_designacao', 'parish'];
const MUNICIPALITY = ['municipio', 'município', 'municipio_nome', 'concelho', 'municipality'];
const PARISH_CODE = ['dtmnfr', 'dicofre', 'dtmnfr25', 'parishCode', 'codigo'];

export function fold(text) {
  return String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function count(raw) {
  if ((typeof raw !== 'number' && typeof raw !== 'string') || !/^\d+$/.test(String(raw).trim())) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

function numericBins(row) {
  const epochs = {}, floors = {}, cumulative = {};
  for (const field of Object.keys(row)) {
    if (!/^(f_)?n_edificios(?:_classicos)?_/.test(field)) continue;
    const suffix = field.replace(/^(f_)?n_edificios(?:_classicos)?_/, '');
    const years = suffix.match(/(?:18|19|20)\d{2}/g)?.map(Number);
    if (years && /^(constr|epoca|antes|ate|de_|entre|\d)/.test(suffix) && !suffix.includes('pisos')) {
      if (years.length === 2) epochs[field] = `${years[0]}-${years[1]}`;
      if (years.length === 1 && suffix.includes('antes')) epochs[field] = `before-${years[0]}`;
      if (years.length === 1 && suffix.includes('ate')) epochs[field] = `before-${years[0] + 1}`;
      if (years.length === 1 && /^(?:constr_)?\d{4}$/.test(suffix)) {
        epochs[field] = String(years[0]);
      }
    }
    if (/^(?:com_)?\d/.test(suffix) && /pisos?\b/.test(suffix)) {
      const limits = suffix.match(/\d+/g).map(Number);
      if (limits.length <= 2 && limits.every(value => value >= 1 && value <= 100)) {
        if (limits.length === 1 && /mais/.test(suffix)) cumulative[limits[0]] = field;
        floors[field] = limits.length === 1 ? limits[0] : Math.round((limits[0] + limits[1]) / 2);
      }
    }
  }
  return { epochs, floors, cumulative };
}

function distribution(row, fields) {
  const bins = Object.entries(fields).map(([field, value]) => ({ value, count: count(row[field.toLowerCase()]) }));
  return bins.length > 1 && bins.every(bin => bin.count !== null) ? bins : [];
}

function floorDistribution(row, { floors = {}, cumulative }) {
  const atLeastThree = cumulative?.[3];
  if (!atLeastThree) return distribution(row, floors);
  const atLeastFive = cumulative[5];
  const lowField = Object.keys(floors).find(field => floors[field] === 2);
  const upper = count(row[atLeastThree]);
  const high = atLeastFive ? count(row[atLeastFive]) : 0;
  const total = count(row.n_edificios_classicos ?? row.n_edificios ?? row.f_n_edificios);
  const low = lowField ? count(row[lowField]) : total === null || upper === null ? null : total - upper;
  if (low === null || low < 0 || upper === null || high === null || high > upper) return [];
  return [{ count: low, value: 2 }, { count: upper - high, value: atLeastFive ? 4 : 3 },
    { count: high, value: 5 }];
}

export function estimateCensus(properties, schema) {
  const row = lowerProperties(properties);
  const bins = schema ?? numericBins(row);
  const epochBins = distribution(row, bins.epochs ?? {}).sort((a, b) => b.count - a.count ||
    (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
  const floorBins = floorDistribution(row, bins).sort((a, b) => a.value - b.value);
  const threshold = Math.ceil(floorBins.reduce((sum, bin) => sum + bin.count, 0) / 2);
  let cumulative = 0;
  const median = threshold && floorBins.find(bin => (cumulative += bin.count) >= threshold)?.value;
  const directEpoch = row.epoch == null ? '' : String(row.epoch).trim();
  const epoch = /^(?:before-)?(?:18|19|20)\d{2}(?:-(?:18|19|20)\d{2})?$/.test(directEpoch)
    ? directEpoch : epochBins[0]?.count ? epochBins[0].value : null;
  const directFloor = count(row.floorsest);
  const floorsEst = directFloor >= 1 && directFloor <= 100 ? directFloor : median || null;
  return epoch || floorsEst ? { epoch, floorsEst } : null;
}

function labels(properties) {
  return [property(properties, 'label', 'description'), ...Object.entries(properties)
    .filter(([name]) => /^cos.*(?:_l|_d|_desig|_n[1-5])$/.test(name))
    .sort(([a], [b]) => Number(/_n([1-9])/.exec(b)?.[1] ?? 0) - Number(/_n([1-9])/.exec(a)?.[1] ?? 0))
    .map(([, value]) => value)].map(fold);
}

const COS_LABELS = [
  [/\boceano\b|\bmares?\b|\bmar\b(?! e de rio)/, LC.SEA],
  [/salina/, LC.SALT_PAN], [/sapal|zona[s]? humida|pauis|turfeira|intermare/, LC.WETLAND],
  [/massas de agua|curso[s]? de agua|albufeira|lago(?:a?s?)\b|estuari|aquicultura/, LC.WATER],
  [/praia|duna|areal/, LC.SAND], [/rocha|afloramento|escarpa/, LC.ROCK],
  [/cemiterio/, LC.CEMETERY], [/golfe|desportiv/, LC.SPORTS], [/espa[cç]os verdes|campismo/, LC.PARK],
  [/aeroporto|aerodromo/, LC.AIRPORT], [/rede[s]? ferroviaria/, LC.RAILWAY],
  [/pedreira|minas a ceu aberto|extracao de inertes/, LC.QUARRY],
  [/industria|logistica|aterro|energia/, LC.INDUSTRIAL], [/residencia/, LC.RESIDENTIAL],
  [/sobreiro/, LC.CORK_OAK], [/eucalipto/, LC.EUCALYPTUS],
  [/vinha/, LC.VINEYARD], [/oliva(?:l|is)/, LC.OLIVE_GROVE], [/pomar/, LC.ORCHARD],
  [/resinosas|pinheiro|conifer/, LC.FOREST_CONIFER], [/folhosas|floresta de carvalh/, LC.FOREST_BROADLEAF],
  [/floresta|agroflorest|agrossilv|silvopast/, LC.FOREST_MIXED],
  [/\bmatos\b|vegetacao esparsa/, LC.SCRUB], [/pastag/, LC.GRASS],
  [/agricultura|cultura[s]? temporaria|horta|arroz/, LC.FARMLAND],
  [/artificializ|construcao|edificad|equipamento/, LC.BUILTUP],
];

function cosCode(row) {
  const keys = Object.keys(row).filter(name => /^cos.*_c$/.test(name)).sort().reverse();
  return property(row, 'code', 'class', ...keys);
}

export function classifyCos(properties, classes = {}) {
  const row = lowerProperties(properties);
  const code = cosCode(row);
  if (Object.hasOwn(classes, code)) return typeof classes[code] === 'string' ? LC[classes[code]] : classes[code];
  for (const text of labels(row)) {
    const match = COS_LABELS.find(([pattern]) => pattern.test(text));
    if (match) return match[1];
  }
  return NO_OVERRIDE;
}

async function polygonIndex(sources, options, valueOf) {
  const zones = new Map();
  for (const source of sources) {
    for await (const { geometry, properties, crs } of readVectors(source, options)) {
      const value = valueOf(lowerProperties(properties));
      if (!value) continue;
      const key = JSON.stringify(value);
      for (const polygon of projectPolygons(geometry, crs)) {
        if (options.zone !== undefined && options.zone !== polygon.zone) continue;
        if (!zones.has(polygon.zone)) zones.set(polygon.zone, []);
        zones.get(polygon.zone).push({ ...polygon, key, value });
      }
    }
  }
  return new Map([...zones].map(([zone, polygons]) => [zone, new SpatialIndex(polygons, 1024)]));
}

function referencePoint(shells) {
  const largest = shells.reduce((best, shell) => shell.area > best.area ? shell : best);
  return interiorPoint(largest);
}

export async function joinBgri(options) {
  const pickLayer = name => /bgri|subse[cç]/i.test(name);
  const table = options.stats ? await readCensusTable(options.stats, options.statsKey) : null;
  const indexes = await polygonIndex(options.inputs, { ...options, pickLayer }, row => {
    const extra = table?.get(censusKey(row, options.geometryKey));
    return estimateCensus(extra ? { ...row, ...extra } : row, options.schema);
  });
  if (!indexes.size) throw new Error('BGRI has no usable epoch or floor counts in the selected coverage; check the layer and schema');
  return joinBuildings({ kind: 'bgri', ...options }, (zone, shells) => {
    const index = indexes.get(zone);
    return index && findPolygon(index, referencePoint(shells))?.value;
  });
}

const municipalLayer = name => /munic[ií]pio|concelho/i.test(name);
const parishLayer = name => /freguesia|administrativ/i.test(name);
function caOpCode(value, digits) {
  const code = String(value ?? '').trim();
  return /^\d+$/.test(code) && code.length <= digits ? code.padStart(digits, '0') : null;
}

export async function joinCaop(options) {
  const municipalities = new Map(), zones = new Map();
  const pickLayer = name => !/tro[cç]o|linha|limite|centroide/i.test(name) && (parishLayer(name) || municipalLayer(name));
  for (const source of options.inputs) {
    for await (const { geometry, properties, crs, layer = '' } of readVectors(source, { ...options, pickLayer })) {
      const row = lowerProperties(properties);
      const municipality = property(row, ...MUNICIPALITY);
      const municipalityCode = caOpCode(property(row, 'dtmn', 'dico', 'municipalityCode', 'codigo'), 4);
      const freguesia = property(row, ...PARISH) ?? (parishLayer(layer) ? property(row, 'nome', 'designacao') : undefined);
      const parishCode = caOpCode(property(row, ...PARISH_CODE), 6);
      if (!freguesia) {
        const name = municipality ?? (municipalLayer(layer) ? property(row, 'nome', 'designacao') : undefined);
        if (name && municipalityCode) municipalities.set(municipalityCode, String(name));
        continue;
      }
      const value = {
        freguesia: String(freguesia), municipality: municipality ? String(municipality) : null,
        parishCode, municipalityCode: municipalityCode ?? parishCode?.slice(0, 4) ?? null,
      };
      for (const polygon of projectPolygons(geometry, crs)) {
        if (options.zone !== undefined && options.zone !== polygon.zone) continue;
        if (!zones.has(polygon.zone)) zones.set(polygon.zone, []);
        zones.get(polygon.zone).push({ ...polygon, key: JSON.stringify(value), value });
      }
    }
  }
  if (!zones.size) throw new Error('CAOP contains no parish polygons in the selected coverage');
  const indexes = new Map([...zones].map(([zone, polygons]) => [zone, new SpatialIndex(polygons, 2048)]));
  return joinBuildings({ kind: 'caop', ...options }, (zone, shells) => {
    const index = indexes.get(zone);
    const value = index && findPolygon(index, referencePoint(shells))?.value;
    return value && { ...value, municipality: value.municipality ?? municipalities.get(value.municipalityCode) ?? null };
  });
}

export async function rasterizeCos(options) {
  const size = LANDCOVER_N * LANDCOVER_N, cells = new Map();
  const classes = options.classes ?? {};
  const known = new Set(Object.values(LC));
  for (const [code, value] of Object.entries(classes)) {
    if (!known.has(typeof value === 'string' ? LC[value] : value)) throw new Error(`Invalid LC for COS code ${code}`);
  }
  const stats = { kind: 'cos', n: LANDCOVER_N, step: COS_STEP, noOverride: NO_OVERRIDE,
    polygons: 0, unclassified: 0, unmatchedClasses: Object.create(null), files: 0, bytes: 0 };
  const pickLayer = name => /^cos/i.test(name);
  for (const source of options.inputs) {
    for await (const { geometry, properties, crs } of readVectors(source, { ...options, pickLayer })) {
      const lc = classifyCos(properties, classes);
      if (lc === NO_OVERRIDE) {
        stats.unclassified++;
        const row = lowerProperties(properties);
        const key = cosCode(row) ?? labels(row).find(Boolean) ?? '(missing)';
        stats.unmatchedClasses[key] = (stats.unmatchedClasses[key] ?? 0) + 1;
        continue;
      }
      for (const polygon of projectPolygons(geometry, crs)) {
        if (options.zone !== undefined && options.zone !== polygon.zone) continue;
        stats.polygons++;
        for (const cell of cellsForBox(polygon.zone, polygon.box)) {
          const key = cellKey(cell);
          const [x, y] = originOf(cell);
          paintPolygon(polygon.rings, polygon.box, { x, y, step: COS_STEP, n: LANDCOVER_N }, {
            fill(value, from, to) {
              if (from >= to) return;
              if (!cells.has(key)) cells.set(key, { cell, grid: new Uint8Array(size).fill(NO_OVERRIDE) });
              const { grid } = cells.get(key);
              // COS editions are tessellations. For overlapping exports, later inputs take precedence.
              grid.fill(value, from, to);
            },
          }, lc);
        }
      }
    }
  }
  if (!cells.size) throw new Error('COS produced no grid cells; check the selected coverage, layer and class labels');
  return publish(options.out, async staging => {
    for (const { cell, grid } of cells.values()) {
      stats.bytes += await writeCell(staging, cell, '.bin', grid);
      stats.files++;
    }
    return stats;
  });
}
