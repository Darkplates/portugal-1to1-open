// Isomorphic PTT1 binary codec. See TILE_FORMAT.md for the wire layout.
import {
  ARCH, AREA, BF, LANDCOVER_N, LC, MAT, PLACE, PT, RF, ROAD, ROOF, STYLE, SURF,
  TERRAIN_N, TILE_SIZE, TREE, ZONE,
} from './enums.js';
import { decodeAppearanceCode, encodeAppearanceCode, isAppearanceCode } from './appearance-code.js';

const MAGIC = 0x31545450; // PTT1 in little-endian order
const VERSION = 1;
const HEADER_BYTES = 34;
const TABLE_ENTRY_BYTES = 10;
const U32_MAX = 0xffffffff;
const I32_MIN = -0x80000000;
const I32_MAX = 0x7fffffff;
const MAX_HEIGHT_CODE = 0xffff;
const MIN_HEIGHT_SCALE = 0.01;
const TERRAIN_COUNT = TERRAIN_N ** 2;
const LANDCOVER_COUNT = LANDCOVER_N ** 2;
const TERRAIN_BYTES = 16 + 2 * TERRAIN_COUNT;

const SECTION = {
  TERRAIN: 1, LANDCOVER: 2, STRINGS: 3, BUILDINGS: 4, ROADS: 5, AREAS: 6, POINTS: 7, BLOCKS: 8,
  // Same layout and length as TERRAIN, but the u16 codes are residuals of the gradient
  // predictor (left + up - upleft), modulo 2^16. Smooth terrain gzips about 3x smaller.
  TERRAIN_PRED: 9, FERRY_GUIDES: 10, HERITAGE: 11, SITE_HINTS: 12, FEATURE_METADATA: 13,
};
const LAST_SECTION = SECTION.FEATURE_METADATA;
const EXTENSION_VERSION = 1;
const FERRY_ROLES = ['', 'forward', 'backward'];
const FERRY_BYTES = 37; // Fixed fields, including the coordinate-list count.
const HERITAGE_FIELDS = ['buildings', 'roads', 'points'];
const HERITAGE_TAGS = [['historic', 'pillory'], ['wall', 'castle_wall'], ['man_made', 'windmill']];
const ADMIN_FIELDS = ['freguesia', 'municipality', 'parishCode', 'municipalityCode'];
const HINT_GROUPS = [
  ['decor', 'buildings', ADMIN_FIELDS],
  ['landscape', 'byId', ['crop', 'trees', 'produce', 'species']],
];
// Commercial point subtypes (TILE_FORMAT.md, Point attr): 0 unspecified .. 12 kiosk.
const SHOP_ATTR_KINDS = new Set([PT.POI_OTHER, PT.POI_SHOP, PT.POI_FOOD, PT.PHARMACY, PT.ATM, PT.KIOSK]);
const SHOP_ATTR_MAX = 12;

// Gradient predictor over an n*n row-major grid of u16 codes; residuals are modulo 2^16.
function predictTerrain(codes, n) {
  const out = new Uint16Array(codes.length);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const pred = i && j ? codes[k - 1] + codes[k - n] - codes[k - n - 1] : i ? codes[k - 1] : j ? codes[k - n] : 0;
      out[k] = (codes[k] - pred) & 0xffff;
    }
  }
  return out;
}

function unpredictTerrain(residuals, n) {
  const codes = new Uint16Array(residuals.length);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const pred = i && j ? codes[k - 1] + codes[k - n] - codes[k - n - 1] : i ? codes[k - 1] : j ? codes[k - n] : 0;
      codes[k] = (residuals[k] + pred) & 0xffff;
    }
  }
  return codes;
}
const BUILDING_BYTES = 56;
const ROAD_BYTES = 36;
const AREA_BYTES = 20;
const POINT_BYTES = 36;
const BLOCK_BYTES = 28;
const ENCODER = new TextEncoder();
const DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const NATIVE_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
const ENUM = new Map(
  [ARCH, AREA, LC, MAT, PLACE, PT, ROAD, ROOF, STYLE, SURF, TREE, ZONE]
    .map(table => [table, new Set(Object.values(table))]),
);
const BUILDING_FLAG_MASK = Object.values(BF).reduce((mask, flag) => mask | flag, 0);
const ROAD_FLAG_MASK = Object.values(RF).reduce((mask, flag) => mask | flag, 0);
const FEATURE_SECTIONS = [
  { field: 'buildings', type: SECTION.BUILDINGS, minItemBytes: BUILDING_BYTES + 8,
    write: writeBuilding, read: readBuilding },
  { field: 'roads', type: SECTION.ROADS, minItemBytes: ROAD_BYTES, write: writeRoad, read: readRoad },
  { field: 'areas', type: SECTION.AREAS, minItemBytes: AREA_BYTES, write: writeArea, read: readArea },
  { field: 'points', type: SECTION.POINTS, minItemBytes: POINT_BYTES, write: writePoint, read: readPoint },
  { field: 'blocks', type: SECTION.BLOCKS, minItemBytes: BLOCK_BYTES, write: writeBlock, read: readBlock },
];

function pad4(bytes) {
  return Math.ceil(bytes / 4) * 4;
}

function integerIn(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function checkTileKey(zone, level, x, y) {
  if (!ENUM.get(ZONE).has(zone) || !integerIn(level, 0, TILE_SIZE.length - 1) ||
      !integerIn(x, I32_MIN, I32_MAX) || !integerIn(y, I32_MIN, I32_MAX)) {
    throw new RangeError('Invalid tile zone, level or indices');
  }
}

function tileHeader(zone, level, x, y) {
  const size = TILE_SIZE[level];
  return { v: VERSION, zone, level, x, y, size, originX: x * size, originY: y * size };
}

export function emptyTile(zone, level, x, y) {
  checkTileKey(zone, level, x, y);
  return {
    ...tileHeader(zone, level, x, y),
    terrain: { n: TERRAIN_N, heights: new Float32Array(TERRAIN_COUNT) },
    landcover: { n: LANDCOVER_N, cls: new Uint8Array(LANDCOVER_COUNT).fill(LC.SEA) },
    buildings: [], roads: [], areas: [], points: [], blocks: [],
  };
}

function coordinatesLength(coords) {
  if (!(coords instanceof Float32Array) || coords.length % 2 !== 0) {
    throw new TypeError('Expected paired Float32Array coordinates');
  }
  return coords.length;
}

function checkRaster(raster, side, values, constructor) {
  return raster?.n === side && values instanceof constructor && values.length === side ** 2;
}

function validFerryGuide(guide) {
  return guide && Number.isSafeInteger(guide.relationId) && guide.relationId <= 0 &&
    Number.isSafeInteger(guide.wayId) && guide.wayId > 0 &&
    integerIn(guide.memberIndex, 0, U32_MAX) && Number.isFinite(guide.offset) && guide.offset >= 0 &&
    FERRY_ROLES.includes(guide.role) && isString(guide.name) &&
    guide.pts instanceof Float32Array && guide.pts.length >= 4 && guide.pts.length % 2 === 0;
}

function measureHeritage(tile) {
  return HERITAGE_FIELDS.map(field => {
    const records = [];
    for (const [i, feature] of tile[field].entries()) {
      if (!feature.tags) continue;
      const mask = HERITAGE_TAGS.reduce((bits, [key, value], bit) =>
        feature.tags[key] === value ? bits | (1 << bit) : bits, 0);
      if (mask) records.push([i, mask]);
    }
    return records;
  });
}

function measureHints(tile, addString) {
  const buildingIds = tile.decor?.buildings ? new Set(tile.buildings.map(building => building.id)) : null;
  return HINT_GROUPS.map(([section, index, fields]) => {
    const records = [];
    for (const [key, hints] of Object.entries(tile[section]?.[index] ?? {})) {
      const id = Number(key);
      if (!Number.isSafeInteger(id) || id === 0 || String(id) !== key) throw new RangeError('Invalid PTT1 hint ID');
      if (section === 'decor' && buildingIds.has(id)) continue;
      let mask = 0;
      const values = [];
      for (const [bit, field] of fields.entries()) {
        const value = hints[field];
        if (value == null || value === '') continue;
        addString(value);
        mask |= 1 << bit;
        values.push(value);
      }
      if (mask) records.push({ id, mask, values });
    }
    return records;
  });
}

function varUintLength(value) {
  if (value < 0x80) return 1;
  if (value < 0x4000) return 2;
  if (value < 0x200000) return 3;
  if (value < 0x10000000) return 4;
  return 5;
}

function measureAdmin(tile, addString) {
  const runs = [];
  for (const [index, building] of tile.buildings.entries()) {
    const row = tile.decor?.buildings?.[building.id] ?? building.caop;
    if (!row) continue;
    const inlineParish = typeof row.parishCode === 'string' && /^\d{6}$/.test(row.parishCode);
    const derived = inlineParish && row.municipalityCode === row.parishCode.slice(0, 4);
    const fields = ADMIN_FIELDS.map((field, bit) => {
      if ((derived && bit === 3) || row[field] == null || row[field] === '') return undefined;
      return inlineParish && bit === 2 ? Number(row[field]) : addString(row[field]);
    });
    if (fields.every(ref => ref === undefined)) continue;
    const layout = (derived ? 16 : 0) | (inlineParish ? 32 : 0);
    const previous = runs.at(-1);
    if (previous?.end === index && previous.layout === layout && fields.every((value, i) => value === previous.fields[i])) {
      previous.end++;
    } else {
      runs.push({ start: index, end: index + 1, gap: index - (previous?.end ?? 0), fields, layout });
    }
  }
  return runs;
}

function measureFeatureMetadata(tile, addString) {
  const streetGroups = new Map();
  const bridges = [];
  let length = 2; // Version.
  for (const [index, { address }] of tile.buildings.entries()) {
    const houseNumber = address?.houseNumber;
    const street = address?.street;
    if (!houseNumber && !street) continue;
    const streetRef = street ? addString(street) : 0;
    const inline = typeof houseNumber === 'string' && /^(?:0|[1-9]\d{0,3})$/.test(houseNumber);
    const numberCode = inline ? 2 * Number(houseNumber) + 1 : houseNumber ? 2 * addString(houseNumber) : 0;
    if (!streetGroups.has(streetRef)) streetGroups.set(streetRef, { previous: -1, records: [] });
    const group = streetGroups.get(streetRef);
    const gap = index - group.previous - 1;
    group.previous = index;
    group.records.push({ gap, numberCode });
    length += varUintLength(gap) + varUintLength(numberCode);
  }
  for (const [index, { landmarkId }] of tile.roads.entries()) {
    if (!landmarkId) continue;
    addString(landmarkId);
    bridges.push({ index, landmarkId });
    length += 8;
  }
  const admin = measureAdmin(tile, addString);
  for (const { start, end, gap, fields } of admin) {
    length += varUintLength(gap) + varUintLength(end - start) + 1;
    for (const ref of fields) if (ref !== undefined) length += varUintLength(ref);
  }
  for (const [streetRef, { records }] of streetGroups) {
    length += varUintLength(streetRef) + varUintLength(records.length);
  }
  length += varUintLength(streetGroups.size) + varUintLength(bridges.length) + varUintLength(admin.length);
  return { streetGroups, bridges, admin, length };
}

function measureTile(tile) {
  const stringIndices = new Map([['', 0]]);
  const strings = [new Uint8Array(0)];
  let stringBytes = 8; // count and index-zero length
  let minH = Infinity;
  let maxH = -Infinity;

  function addString(value) {
    const existing = stringIndices.get(value);
    if (existing !== undefined) return existing;
    if (!isString(value)) {
      throw new TypeError('Expected a well-formed Unicode string');
    }
    const bytes = ENCODER.encode(value);
    const index = strings.length;
    stringIndices.set(value, index);
    strings.push(bytes);
    stringBytes += 4 + bytes.length;
    return index;
  }

  function addHeight(value) {
    if (!isHeight(value)) {
      throw new RangeError('Height must be finite in the Float32 range');
    }
    minH = Math.min(minH, value);
    maxH = Math.max(maxH, value);
  }

  for (const height of tile.terrain.heights) addHeight(height);

  let buildings = 4;
  for (const building of tile.buildings) {
    buildings += BUILDING_BYTES + 8 + 4 * coordinatesLength(building.ring);
    if (!Array.isArray(building.holes)) throw new TypeError('Expected building holes array');
    for (const hole of building.holes) buildings += 4 + 4 * coordinatesLength(hole);
    addString(building.name);
    addString(building.landmark);
    addHeight(building.height);
    addHeight(building.minHeight);
    addHeight(building.roofHeight);
    addHeight(building.baseZ);
    addHeight(building.groundZ);
  }

  let roads = 4;
  for (const road of tile.roads) {
    const coordinateCount = coordinatesLength(road.pts);
    if (!(road.z instanceof Float32Array) || road.z.length * 2 !== coordinateCount) {
      throw new TypeError('Expected one Float32 road elevation per vertex');
    }
    roads += ROAD_BYTES + 4 * coordinateCount + pad4(2 * road.z.length);
    addString(road.name);
    for (const height of road.z) addHeight(height);
  }

  let areas = 4;
  for (const area of tile.areas) {
    areas += AREA_BYTES;
    if (!Array.isArray(area.rings)) throw new TypeError('Expected area rings array');
    for (const ring of area.rings) areas += 4 + 4 * coordinatesLength(ring);
    addString(area.name);
    addHeight(area.z);
  }

  for (const point of tile.points) {
    addString(point.name);
    addHeight(point.z);
  }
  for (const block of tile.blocks) addHeight(block.h);

  let ferries = 0;
  if (tile.ferryGuides !== undefined) {
    if (!Array.isArray(tile.ferryGuides)) throw new TypeError('Expected tile.ferryGuides array');
    if (tile.ferryGuides.length && tile.level !== 0) throw new RangeError('Ferry guides require L0');
    for (const guide of tile.ferryGuides) {
      if (!validFerryGuide(guide)) throw new RangeError('Invalid PTT1 ferry guide');
      addString(guide.name);
      ferries += FERRY_BYTES + 4 * guide.pts.length;
    }
  }
  const hints = measureHints(tile, addString);
  const metadata = measureFeatureMetadata(tile, addString);
  return {
    stringIndices, strings, minH, scale: Math.max((maxH - minH) / MAX_HEIGHT_CODE, MIN_HEIGHT_SCALE), ferries,
    hints, metadata,
    lengths: [
      TERRAIN_BYTES, LANDCOVER_COUNT, stringBytes, buildings, roads, areas,
      4 + POINT_BYTES * tile.points.length, 4 + BLOCK_BYTES * tile.blocks.length,
    ],
  };
}

class TileWriter {
  constructor(bytes, minH, scale, strings) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.output = bytes;
    this.minH = minH;
    this.scale = scale;
    this.strings = strings;
    this.offset = 0;
  }

  u8(value) {
    if (!integerIn(value, 0, 0xff)) throw new RangeError('Value outside u8 range');
    this.view.setUint8(this.offset++, value);
  }

  u16(value) {
    this.view.setUint16(this.offset, value, true);
    this.offset += 2;
  }

  u32(value) {
    if (!integerIn(value, 0, U32_MAX)) throw new RangeError('Value outside u32 range');
    this.view.setUint32(this.offset, value, true);
    this.offset += 4;
  }

  varUint(value) {
    while (value >= 0x80) {
      this.u8((value & 0x7f) | 0x80);
      value >>>= 7;
    }
    this.u8(value);
  }

  i32(value) {
    if (!integerIn(value, I32_MIN, I32_MAX)) throw new RangeError('Value outside i32 range');
    this.view.setInt32(this.offset, value, true);
    this.offset += 4;
  }

  f64(value) {
    if (!Number.isFinite(value)) throw new RangeError('Expected a finite number');
    this.view.setFloat64(this.offset, value, true);
    this.offset += 8;
  }

  id(value) {
    if (!Number.isSafeInteger(value)) throw new RangeError('Expected a safe integer feature ID');
    this.f64(value);
  }

  string(value) {
    this.u32(this.strings.get(value));
  }

  bytes(value) {
    this.output.set(value, this.offset);
    this.offset += value.length;
  }

  height(value) {
    const code = Math.min(MAX_HEIGHT_CODE, Math.round((value - this.minH) / this.scale));
    this.u16(code);
  }

  coordinate(value) {
    this.i32(Math.round(value * 100));
  }

  coordinates(points) {
    this.u32(points.length / 2);
    for (const point of points) this.coordinate(point);
  }

  rings(rings) {
    this.u32(rings.length);
    for (const ring of rings) this.coordinates(ring);
  }
}

function writeBuilding(w, b) {
  w.id(b.id);
  w.string(b.name);
  w.string(b.landmark);
  w.u32(b.seed);
  w.u32(b.levels);
  w.i32(b.facadeColor);
  w.i32(b.roofColor);
  w.f64(b.roofDirection);
  w.height(b.height);
  w.height(b.minHeight);
  w.height(b.roofHeight);
  w.height(b.baseZ);
  w.height(b.groundZ);
  w.u8(b.roofShape);
  w.u8(b.archetype);
  w.u8(b.style);
  w.u8(b.material);
  w.u8(b.flags);
  const code = b.appearanceCode ?? encodeAppearanceCode(b.appearanceEra, b.appearanceVariant);
  w.u8(isAppearanceCode(code) ? code : 0);
  w.coordinates(b.ring);
  w.rings(b.holes);
}

function writeRoad(w, line) {
  w.id(line.id);
  w.f64(line.width);
  w.string(line.name);
  w.u32(line.lanes);
  w.i32(line.layer);
  w.u8(line.cls);
  w.u8(line.surface);
  w.u8(line.flags);
  w.u8(0);
  w.coordinates(line.pts);
  for (const z of line.z) w.height(z);
  w.offset = pad4(w.offset);
}

function writeArea(w, area) {
  w.id(area.id);
  w.string(area.name);
  w.height(area.z);
  w.u8(area.cls);
  w.u8(0);
  w.rings(area.rings);
}

function writePoint(w, point) {
  w.id(point.id);
  w.f64(point.dir);
  w.string(point.name);
  w.coordinate(point.x);
  w.coordinate(point.y);
  w.i32(point.attr);
  w.height(point.z);
  w.u8(point.kind);
  w.u8(0);
}

function writeBlock(w, block) {
  w.f64(block.w);
  w.f64(block.d);
  w.coordinate(block.x);
  w.coordinate(block.y);
  w.height(block.h);
  w.u8(block.style);
  w.u8(0);
}

function writeFerryGuide(w, guide) {
  w.id(guide.relationId);
  w.id(guide.wayId);
  w.u32(guide.memberIndex);
  w.f64(guide.offset);
  w.string(guide.name);
  w.u8(FERRY_ROLES.indexOf(guide.role));
  w.coordinates(guide.pts);
}

export function encodeTile(tile) {
  checkTileKey(tile.zone, tile.level, tile.x, tile.y);
  const header = tileHeader(tile.zone, tile.level, tile.x, tile.y);
  for (const field of ['v', 'size', 'originX', 'originY']) {
    if (tile[field] !== header[field]) throw new RangeError(`Invalid tile ${field}`);
  }
  if (!checkRaster(tile.terrain, TERRAIN_N, tile.terrain?.heights, Float32Array) ||
      !checkRaster(tile.landcover, LANDCOVER_N, tile.landcover?.cls, Uint8Array)) {
    throw new TypeError('Invalid tile raster sizes or types');
  }
  for (const { field } of FEATURE_SECTIONS) {
    if (!Array.isArray(tile[field])) throw new TypeError(`Expected tile.${field} array`);
  }
  const { stringIndices, strings, minH, scale, lengths, ferries, hints, metadata } = measureTile(tile);
  const sections = [
    { type: SECTION.TERRAIN_PRED, write(w) {
      w.f64(minH);
      w.f64(scale);
      const codes = new Uint16Array(TERRAIN_COUNT);
      const heights = tile.terrain.heights;
      for (let i = 0; i < TERRAIN_COUNT; i++) {
        codes[i] = Math.min(MAX_HEIGHT_CODE, Math.round((heights[i] - minH) / scale));
      }
      for (const residual of predictTerrain(codes, TERRAIN_N)) w.u16(residual);
    } },
    { type: SECTION.LANDCOVER, write: w => w.bytes(tile.landcover.cls) },
    { type: SECTION.STRINGS, write(w) {
      w.u32(strings.length);
      for (const entry of strings) {
        w.u32(entry.length);
        w.bytes(entry);
      }
    } },
  ];
  for (const { field, type, write } of FEATURE_SECTIONS) {
    const features = tile[field];
    if (features.length === 0) continue;
    sections.push({ type, write(w) {
      w.u32(features.length);
      for (const feature of features) write(w, feature);
    } });
  }
  if (ferries) {
    sections.push({ type: SECTION.FERRY_GUIDES, length: 6 + ferries, write(w) {
      w.u16(EXTENSION_VERSION);
      w.u32(tile.ferryGuides.length);
      for (const guide of tile.ferryGuides) writeFerryGuide(w, guide);
    } });
  }
  const heritage = measureHeritage(tile);
  const heritageCount = heritage.reduce((sum, records) => sum + records.length, 0);
  if (heritageCount) {
    sections.push({ type: SECTION.HERITAGE, length: 2 + 4 * heritage.length + 5 * heritageCount, write(w) {
      w.u16(EXTENSION_VERSION);
      for (const records of heritage) {
        w.u32(records.length);
        for (const [index, mask] of records) {
          w.u32(index);
          w.u8(mask);
        }
      }
    } });
  }
  const parcelBearings = [];
  for (const [index, { angleByte }] of tile.areas.entries()) {
    if (angleByte === undefined) continue;
    if (!integerIn(angleByte, 0, 254)) throw new RangeError('Invalid PTT1 parcel bearing');
    parcelBearings.push([index, angleByte]);
  }
  const hintsBytes = hints.reduce((total, records) =>
    records.reduce((sum, record) => sum + 9 + 4 * record.values.length, total), 0);
  if (hintsBytes || parcelBearings.length) {
    sections.push({ type: SECTION.SITE_HINTS, length: 6 + 4 * hints.length + hintsBytes + 5 * parcelBearings.length, write(w) {
      w.u16(EXTENSION_VERSION);
      for (const records of hints) {
        w.u32(records.length);
        for (const { id, mask, values } of records) {
          w.id(id);
          w.u8(mask);
          for (const value of values) w.string(value);
        }
      }
      w.u32(parcelBearings.length);
      for (const [index, angleByte] of parcelBearings) {
        w.u32(index);
        w.u8(angleByte);
      }
    } });
  }
  const { streetGroups, bridges, admin, length } = metadata;
  if (streetGroups.size || bridges.length || admin.length) {
    sections.push({ type: SECTION.FEATURE_METADATA, length, write(w) {
      w.u16(EXTENSION_VERSION);
      w.varUint(streetGroups.size);
      for (const [streetRef, { records }] of streetGroups) {
        w.varUint(streetRef);
        w.varUint(records.length);
        for (const { gap, numberCode } of records) {
          w.varUint(gap);
          w.varUint(numberCode);
        }
      }
      w.varUint(bridges.length);
      for (const { index, landmarkId } of bridges) {
        w.u32(index);
        w.string(landmarkId);
      }
      w.varUint(admin.length);
      for (const { start, end, gap, fields, layout } of admin) {
        w.varUint(gap);
        w.varUint(end - start);
        w.u8(fields.reduce((mask, ref, bit) => ref === undefined ? mask : mask | (1 << bit), layout));
        for (const ref of fields) if (ref !== undefined) w.varUint(ref);
      }
    } });
  }
  let size = HEADER_BYTES + TABLE_ENTRY_BYTES * sections.length;
  for (const section of sections) {
    section.offset = pad4(size);
    section.length ??= section.type === SECTION.TERRAIN_PRED ? TERRAIN_BYTES : lengths[section.type - 1];
    size = section.offset + section.length;
  }
  if (size > U32_MAX) throw new RangeError('Tile exceeds the PTT1 size limit');

  const bytes = new Uint8Array(size);
  const w = new TileWriter(bytes, minH, scale, stringIndices);
  w.u32(MAGIC);
  w.u16(VERSION);
  w.u8(tile.zone);
  w.u8(tile.level);
  w.i32(tile.x);
  w.i32(tile.y);
  w.f64(tile.originX);
  w.f64(tile.originY);
  w.u16(sections.length);
  for (const section of sections) {
    w.u16(section.type);
    w.u32(section.offset);
    w.u32(section.length);
  }
  for (const section of sections) {
    w.offset = section.offset;
    section.write(w);
    if (w.offset !== section.offset + section.length) throw new Error('Incorrect PTT1 section size');
  }
  return bytes;
}

class TileReader {
  constructor(bytes, minH = 0, scale = 1, strings = []) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.input = bytes;
    this.minH = minH;
    this.scale = scale;
    this.strings = strings;
    this.offset = 0;
  }

  ensure(length) {
    if (length > this.input.length - this.offset) throw new RangeError('Truncated PTT1 section');
  }

  u8() {
    return this.view.getUint8(this.offset++);
  }

  u16() {
    const value = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return value;
  }

  u32() {
    const value = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return value;
  }

  i32() {
    const value = this.view.getInt32(this.offset, true);
    this.offset += 4;
    return value;
  }

  f64() {
    const value = this.view.getFloat64(this.offset, true);
    this.offset += 8;
    if (!Number.isFinite(value)) throw new RangeError('Non-finite number in PTT1 data');
    return value;
  }

  id() {
    const value = this.f64();
    if (!Number.isSafeInteger(value)) throw new RangeError('Invalid feature ID in PTT1 data');
    return value;
  }

  varUint() {
    let value = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      const byte = this.u8();
      value += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80 && value <= U32_MAX) return value;
    }
    throw new RangeError('Invalid PTT1 variable-length integer');
  }

  string(index = this.u32()) {
    if (index >= this.strings.length) throw new RangeError('Invalid PTT1 string index');
    return this.strings[index];
  }

  bytes(length) {
    this.ensure(length);
    const start = this.offset;
    this.offset += length;
    return this.input.subarray(start, this.offset);
  }

  height() {
    return this.minH + this.u16() * this.scale;
  }

  heights(count) {
    this.ensure(count * 2);
    const values = new Float32Array(count);
    const offset = this.offset;
    const absoluteOffset = this.input.byteOffset + offset;
    const { minH, scale, view } = this;
    if (NATIVE_LITTLE_ENDIAN && absoluteOffset % 2 === 0) {
      const codes = new Uint16Array(this.input.buffer, absoluteOffset, count);
      for (let i = 0; i < count; i++) values[i] = minH + codes[i] * scale;
    } else {
      for (let i = 0; i < count; i++) values[i] = minH + view.getUint16(offset + 2 * i, true) * scale;
    }
    this.offset += count * 2;
    return values;
  }

  coordinate() {
    return this.i32() / 100;
  }

  coordinates() {
    const count = this.u32() * 2;
    this.ensure(count * 4);
    const values = new Float32Array(count);
    const offset = this.offset;
    const absoluteOffset = this.input.byteOffset + offset;
    if (NATIVE_LITTLE_ENDIAN && absoluteOffset % 4 === 0) {
      const codes = new Int32Array(this.input.buffer, absoluteOffset, count);
      for (let i = 0; i < count; i++) values[i] = codes[i] / 100;
    } else {
      for (let i = 0; i < count; i++) values[i] = this.view.getInt32(offset + 4 * i, true) / 100;
    }
    this.offset += count * 4;
    return values;
  }

  list(minItemBytes, read) {
    const count = this.u32();
    this.ensure(count * minItemBytes);
    const items = new Array(count);
    for (let i = 0; i < count; i++) items[i] = read(this);
    return items;
  }

  finish() {
    if (this.offset !== this.input.length) throw new RangeError('Incorrect PTT1 section length');
  }
}

function readBuilding(r) {
  const id = r.id(), name = r.string(), landmark = r.string(), seed = r.u32(), levels = r.u32();
  const facadeColor = r.i32(), roofColor = r.i32(), roofDirection = r.f64();
  const height = r.height(), minHeight = r.height(), roofHeight = r.height();
  const baseZ = r.height(), groundZ = r.height();
  const roofShape = r.u8(), archetype = r.u8(), style = r.u8(), material = r.u8(), flags = r.u8();
  const appearance = r.u8();
  const ring = r.coordinates(), holes = r.list(4, reader => reader.coordinates());
  return {
    id, ring, holes, height, minHeight, roofHeight, roofShape, roofDirection, levels,
    baseZ, groundZ, archetype, style, material, facadeColor, roofColor, seed, flags, landmark, name,
    ...(appearance ? decodeAppearanceCode(appearance) : undefined),
  };
}

function readRoad(r) {
  const id = r.id(), width = r.f64(), name = r.string(), lanes = r.u32(), layer = r.i32();
  const cls = r.u8(), surface = r.u8(), flags = r.u8();
  r.u8();
  const pts = r.coordinates(), z = r.heights(pts.length / 2);
  r.offset = pad4(r.offset);
  return { id, cls, pts, z, width, lanes, surface, flags, layer, name };
}

function readArea(r) {
  const id = r.id(), name = r.string(), z = r.height(), cls = r.u8();
  r.u8();
  const rings = r.list(4, reader => reader.coordinates());
  return { id, cls, rings, z, name };
}

function readPoint(r) {
  const id = r.id(), dir = r.f64(), name = r.string(), x = r.coordinate(), y = r.coordinate();
  const attr = r.i32(), z = r.height(), kind = r.u8();
  r.u8();
  return { id, kind, x, y, z, dir, attr, name };
}

function readBlock(r) {
  const w = r.f64(), d = r.f64(), x = r.coordinate(), y = r.coordinate();
  const h = r.height(), style = r.u8();
  r.u8();
  return { x, y, w, d, h, style };
}

function readFerryGuide(r) {
  const relationId = r.id(), wayId = r.id(), memberIndex = r.u32(), offset = r.f64();
  const name = r.string(), role = FERRY_ROLES[r.u8()], pts = r.coordinates();
  const guide = { relationId, wayId, memberIndex, offset, name, role, pts };
  if (!validFerryGuide(guide)) throw new RangeError('Invalid PTT1 ferry guide');
  return guide;
}

function readHeritage(r, tile) {
  for (const field of HERITAGE_FIELDS) {
    const count = r.u32();
    r.ensure(count * 5);
    let previous = -1;
    for (let i = 0; i < count; i++) {
      const index = r.u32(), mask = r.u8();
      const feature = tile[field][index];
      if (!feature || index <= previous) throw new RangeError('Invalid PTT1 heritage record index');
      previous = index;
      for (const [bit, [key, value]] of HERITAGE_TAGS.entries()) {
        if (mask & (1 << bit)) (feature.tags ??= {})[key] = value;
      }
    }
  }
}

function readHints(reader, tile) {
  for (const [section, index, fields] of HINT_GROUPS) {
    const count = reader.u32();
    if (count === 0) continue;
    reader.ensure(count * 13);
    const byId = {};
    for (let i = 0; i < count; i++) {
      const id = reader.id(), mask = reader.u8();
      if (!id || Object.hasOwn(byId, id) || mask === 0 || mask >= 1 << fields.length) {
        throw new RangeError('Invalid PTT1 hint record');
      }
      const hints = byId[id] = {};
      for (const [bit, field] of fields.entries()) if (mask & (1 << bit)) hints[field] = reader.string();
    }
    tile[section] = { [index]: byId };
  }
  const bearings = reader.u32();
  reader.ensure(bearings * 5);
  let previous = -1;
  for (let i = 0; i < bearings; i++) {
    const index = reader.u32(), angleByte = reader.u8();
    const area = tile.areas[index];
    if (!area || index <= previous || angleByte === 255) throw new RangeError('Invalid PTT1 parcel bearing');
    previous = index;
    area.angleByte = angleByte;
  }
  if (tile.decor) {
    for (const building of tile.buildings) {
      const hint = tile.decor.buildings[building.id];
      if (hint) building.caop = hint;
    }
  }
}

function readFeatureMetadata(reader, tile) {
  const streetGroups = reader.varUint();
  reader.ensure(streetGroups * 4 + 2);
  const streets = new Set();
  for (let i = 0; i < streetGroups; i++) {
    const streetRef = reader.varUint(), count = reader.varUint();
    const street = reader.string(streetRef);
    if (streets.has(streetRef) || count === 0) throw new RangeError('Invalid PTT1 address group');
    streets.add(streetRef);
    reader.ensure(count * 2);
    const decor = tile.decor ??= {};
    let index = -1;
    for (let j = 0; j < count; j++) {
      index += 1 + reader.varUint();
      const code = reader.varUint(), value = code >>> 1;
      const building = tile.buildings[index];
      if (!building || building.address || (!street && code === 0) || ((code & 1) && value > 9999)) {
        throw new RangeError('Invalid PTT1 building address record');
      }
      const address = building.address = {};
      if (code) {
        const houseNumber = code & 1 ? String(value) : reader.string(value);
        if (!houseNumber) throw new RangeError('Empty PTT1 house number');
        address.houseNumber = houseNumber;
        (decor.houseNumbers ??= {})[building.id] = houseNumber;
      }
      if (street) {
        address.street = street;
        (decor.streetNames ??= {})[building.id] = street;
      }
    }
  }
  const bridges = reader.varUint();
  reader.ensure(bridges * 8 + 1);
  let previous = -1;
  for (let i = 0; i < bridges; i++) {
    const index = reader.u32(), landmarkId = reader.string();
    const line = tile.roads[index];
    if (!line || index <= previous || !landmarkId) throw new RangeError('Invalid PTT1 line landmark record');
    previous = index;
    line.landmarkId = landmarkId;
  }
  const runs = reader.varUint();
  reader.ensure(runs * 4);
  let end = 0;
  for (let i = 0; i < runs; i++) {
    const start = end + reader.varUint();
    end = start + reader.varUint();
    const mask = reader.u8();
    if (end <= start || end > tile.buildings.length || mask < 1 || mask > 63 ||
        ((mask & 16) && (mask & 12) !== 4) || ((mask & 32) && !(mask & 4))) {
      throw new RangeError('Invalid PTT1 building administration run');
    }
    const row = {};
    for (const [bit, field] of ADMIN_FIELDS.entries()) {
      if (!(mask & (1 << bit))) continue;
      const ref = reader.varUint();
      const inline = bit === 2 && (mask & 32);
      if (inline && ref > 999999) throw new RangeError('Invalid PTT1 parish code');
      const value = inline ? String(ref).padStart(6, '0') : reader.string(ref);
      if (!value) throw new RangeError('Empty PTT1 building administration field');
      row[field] = value;
    }
    if (mask & 16) {
      if (!/^\d{6}$/.test(row.parishCode)) throw new RangeError('Invalid PTT1 parish code');
      row.municipalityCode = row.parishCode.slice(0, 4);
    }
    const decor = tile.decor ??= {};
    const byId = decor.buildings ??= {};
    for (let index = start; index < end; index++) {
      const building = tile.buildings[index];
      building.caop = byId[building.id] = { ...row };
    }
  }
}

function readSections(r, count) {
  const tableEnd = HEADER_BYTES + count * TABLE_ENTRY_BYTES;
  r.ensure(count * TABLE_ENTRY_BYTES);
  const sections = new Map();
  const ranges = [];
  for (let i = 0; i < count; i++) {
    const type = r.u16(), offset = r.u32(), length = r.u32();
    const end = offset + length;
    if (offset < tableEnd || end > r.input.length) throw new RangeError('Invalid PTT1 section bounds');
    if (length > 0) ranges.push({ offset, end });
    if (type >= SECTION.TERRAIN && type <= LAST_SECTION) {
      if (sections.has(type)) throw new RangeError('Duplicate PTT1 section');
      sections.set(type, r.input.subarray(offset, end));
    }
  }
  ranges.sort((a, b) => a.offset - b.offset);
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].offset < ranges[i - 1].end) throw new RangeError('Overlapping PTT1 sections');
  }
  return sections;
}

export function decodeTile(bytes) {
  if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes);
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Expected Uint8Array or ArrayBuffer');
  const r = new TileReader(bytes);
  r.ensure(HEADER_BYTES);
  if (r.u32() !== MAGIC) throw new RangeError('Invalid PTT1 magic');
  if (r.u16() !== VERSION) throw new RangeError('Unsupported PTT1 version');
  const zone = r.u8(), level = r.u8(), x = r.i32(), y = r.i32();
  checkTileKey(zone, level, x, y);
  const tile = tileHeader(zone, level, x, y);
  if (r.f64() !== tile.originX || r.f64() !== tile.originY) throw new RangeError('Invalid PTT1 origin');
  const sections = readSections(r, r.u16());

  const predicted = sections.has(SECTION.TERRAIN_PRED);
  if (predicted && sections.has(SECTION.TERRAIN)) throw new RangeError('Duplicate PTT1 terrain sections');
  const terrain = predicted ? sections.get(SECTION.TERRAIN_PRED) : sections.get(SECTION.TERRAIN);
  const landcover = sections.get(SECTION.LANDCOVER);
  const stringBytes = sections.get(SECTION.STRINGS);
  if (terrain?.length !== TERRAIN_BYTES || landcover?.length !== LANDCOVER_COUNT || !stringBytes) {
    throw new RangeError('Missing or incorrectly sized mandatory PTT1 section');
  }
  const terrainReader = new TileReader(terrain);
  const minH = terrainReader.f64(), scale = terrainReader.f64();
  if (scale < MIN_HEIGHT_SCALE || !Number.isFinite(Math.fround(minH)) ||
      !Number.isFinite(Math.fround(minH + MAX_HEIGHT_CODE * scale))) {
    throw new RangeError('Invalid PTT1 height quantisation');
  }
  terrainReader.minH = minH;
  terrainReader.scale = scale;
  if (predicted) {
    terrainReader.ensure(TERRAIN_COUNT * 2);
    const residuals = new Uint16Array(TERRAIN_COUNT);
    for (let i = 0; i < TERRAIN_COUNT; i++) residuals[i] = terrainReader.u16();
    const codes = unpredictTerrain(residuals, TERRAIN_N);
    const heights = new Float32Array(TERRAIN_COUNT);
    for (let i = 0; i < TERRAIN_COUNT; i++) heights[i] = minH + codes[i] * scale;
    tile.terrain = { n: TERRAIN_N, heights };
  } else {
    tile.terrain = { n: TERRAIN_N, heights: terrainReader.heights(TERRAIN_COUNT) };
  }
  tile.landcover = { n: LANDCOVER_N, cls: landcover };

  const stringReader = new TileReader(stringBytes);
  const strings = stringReader.list(4, reader => DECODER.decode(reader.bytes(reader.u32())));
  stringReader.finish();
  if (strings[0] !== '') throw new RangeError('PTT1 string zero must be empty');
  for (const { field, type, minItemBytes, read } of FEATURE_SECTIONS) {
    const section = sections.get(type);
    if (section) {
      const reader = new TileReader(section, minH, scale, strings);
      tile[field] = reader.list(minItemBytes, read);
      reader.finish();
    } else {
      tile[field] = [];
    }
  }
  const ferries = sections.get(SECTION.FERRY_GUIDES);
  if (ferries) {
    const reader = new TileReader(ferries, minH, scale, strings);
    if (reader.u16() === EXTENSION_VERSION) {
      if (level !== 0) throw new RangeError('Ferry guides require L0');
      tile.ferryGuides = reader.list(FERRY_BYTES + 16, readFerryGuide);
      reader.finish();
    }
  }
  const heritage = sections.get(SECTION.HERITAGE);
  if (heritage) {
    const reader = new TileReader(heritage);
    if (reader.u16() === EXTENSION_VERSION) {
      readHeritage(reader, tile);
      reader.finish();
    }
  }
  const hints = sections.get(SECTION.SITE_HINTS);
  if (hints) {
    const reader = new TileReader(hints, minH, scale, strings);
    if (reader.u16() === EXTENSION_VERSION) {
      readHints(reader, tile);
      reader.finish();
    }
  }
  const metadata = sections.get(SECTION.FEATURE_METADATA);
  if (metadata) {
    const reader = new TileReader(metadata, minH, scale, strings);
    if (reader.u16() === EXTENSION_VERSION) {
      readFeatureMetadata(reader, tile);
      reader.finish();
    }
  }
  return tile;
}

function isCoordinate(value) {
  return Number.isFinite(value) && integerIn(Math.round(value * 100), I32_MIN, I32_MAX);
}

function isHeight(value) {
  return Number.isFinite(value) && Number.isFinite(Math.fround(value));
}

function isString(value) {
  return typeof value === 'string' && value.isWellFormed();
}

function isDirection(value) {
  return value === -1 || (Number.isFinite(value) && value >= 0 && value <= 360);
}

function validateCoordinates(coords, minVertices, label, problems) {
  if (!(coords instanceof Float32Array) || coords.length % 2 !== 0 ||
      coords.length < 2 * minVertices) {
    problems.push(`${label}: expected at least ${minVertices} paired Float32Array vertices`);
    return false;
  }
  if (!coords.every(isCoordinate)) {
    problems.push(`${label}: coordinates must be finite and fit in i32 centimetres`);
    return false;
  }
  return true;
}

function validateRing(ring, counterclockwise, label, problems) {
  if (!validateCoordinates(ring, 3, label, problems)) return;
  if (ring[0] === ring.at(-2) && ring[1] === ring.at(-1)) {
    problems.push(`${label}: omit the repeated closing vertex from the implicitly closed ring`);
    return;
  }

  // Translate to the first point to avoid cancellation for small rings far from the origin.
  const originX = ring[0], originY = ring[1];
  const seen = new Set();
  let twiceArea = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const key = `${ring[i]},${ring[i + 1]}`;
    if (seen.has(key)) {
      problems.push(`${label}: degenerate ring with a repeated vertex`);
      return;
    }
    seen.add(key);
    const next = (i + 2) % ring.length;
    twiceArea += (ring[i] - originX) * (ring[next + 1] - originY) -
      (ring[i + 1] - originY) * (ring[next] - originX);
  }
  if (twiceArea === 0) problems.push(`${label}: degenerate ring with zero signed area`);
  else if ((twiceArea > 0) !== counterclockwise) {
    problems.push(`${label}: expected ${counterclockwise ? 'counterclockwise' : 'clockwise'} winding`);
  }
}

const LOD_FIELDS = [
  new Set(['buildings', 'roads', 'areas', 'points']),
  new Set(['buildings', 'roads']),
  new Set(['roads', 'blocks']),
  new Set(),
];

export function validateTile(tile) {
  const problems = [];
  if (!tile || typeof tile !== 'object') return ['Expected a tile object'];

  function check(valid, field, message) {
    if (!valid) problems.push(`${field}: ${message}`);
  }

  check(tile.v === VERSION, 'v', 'expected PTT1 version 1');
  check(ENUM.get(ZONE).has(tile.zone), 'zone', 'invalid zone enum');
  const levelValid = integerIn(tile.level, 0, TILE_SIZE.length - 1);
  const xValid = integerIn(tile.x, I32_MIN, I32_MAX);
  const yValid = integerIn(tile.y, I32_MIN, I32_MAX);
  check(levelValid, 'level', 'invalid tile level');
  check(xValid, 'x', 'expected an i32 tile index');
  check(yValid, 'y', 'expected an i32 tile index');
  const size = levelValid ? TILE_SIZE[tile.level] : NaN;
  check(tile.size === size, 'size', 'size must match the tile level');
  check(xValid && Number.isFinite(tile.originX) && tile.originX === tile.x * size,
    'originX', 'origin must match the tile indices and size');
  check(yValid && Number.isFinite(tile.originY) && tile.originY === tile.y * size,
    'originY', 'origin must match the tile indices and size');

  const terrain = tile.terrain?.heights;
  if (checkRaster(tile.terrain, TERRAIN_N, terrain, Float32Array)) {
    const index = terrain.findIndex(h => !Number.isFinite(h));
    if (index !== -1) problems.push(`terrain.heights[${index}]: expected a finite height`);
  } else {
    problems.push(`terrain.heights: expected a ${TERRAIN_N}×${TERRAIN_N} Float32Array`);
  }
  const cover = tile.landcover?.cls;
  if (checkRaster(tile.landcover, LANDCOVER_N, cover, Uint8Array)) {
    const index = cover.findIndex(value => !ENUM.get(LC).has(value));
    if (index !== -1) problems.push(`landcover.cls[${index}]: invalid landcover enum`);
  } else {
    problems.push(`landcover.cls: expected a ${LANDCOVER_N}×${LANDCOVER_N} Uint8Array`);
  }

  function validateFeature(feature, field, index) {
    const label = `${field}[${index}]`;
    if (!feature || typeof feature !== 'object') {
      problems.push(`${label}: expected a feature object`);
      return;
    }
    function prop(key, valid, message) {
      check(valid, `${label}.${key}`, message);
    }
    function enumProp(key, table) {
      prop(key, ENUM.get(table).has(feature[key]), 'invalid enum value');
    }
    function heights(keys) {
      for (const key of keys) prop(key, isHeight(feature[key]), 'expected a finite height');
    }
    if (field !== 'blocks') {
      prop('id', Number.isSafeInteger(feature.id), 'expected a safe integer ID');
      prop('name', isString(feature.name), 'expected a well-formed string');
    }
    switch (field) {
      case 'buildings':
        heights(['height', 'minHeight', 'roofHeight', 'baseZ', 'groundZ']);
        enumProp('roofShape', ROOF);
        enumProp('archetype', ARCH);
        enumProp('style', STYLE);
        enumProp('material', MAT);
        prop('roofDirection', isDirection(feature.roofDirection), 'expected degrees or -1');
        prop('levels', integerIn(feature.levels, 0, U32_MAX), 'expected a non-negative integer');
        for (const key of ['facadeColor', 'roofColor']) {
          prop(key, integerIn(feature[key], -1, 0xffffff), 'expected an RGB colour or -1');
        }
        prop('seed', integerIn(feature.seed, 0, U32_MAX), 'expected a u32 seed');
        prop('flags', integerIn(feature.flags, 0, 0xff) && (feature.flags & ~BUILDING_FLAG_MASK) === 0,
          'unknown building flag bits');
        prop('landmark', isString(feature.landmark), 'expected a well-formed string');
        if (feature.appearanceCode !== undefined) {
          prop('appearanceCode', isAppearanceCode(feature.appearanceCode), 'unknown appearance code');
        }
        if (feature.address !== undefined) {
          prop('address', feature.address && ['houseNumber', 'street'].some(key => feature.address[key]) &&
            ['houseNumber', 'street'].every(key => feature.address[key] === undefined ||
              (isString(feature.address[key]) && feature.address[key].length > 0)), 'invalid address');
        }
        validateRing(feature.ring, true, `${label}.ring`, problems);
        if (Array.isArray(feature.holes)) {
          prop('holes', tile.level !== 1 || feature.holes.length === 0, 'L1 buildings cannot have holes');
          for (const [i, hole] of feature.holes.entries()) {
            validateRing(hole, false, `${label}.holes[${i}]`, problems);
          }
        } else {
          prop('holes', false, 'expected an array of rings');
        }
        break;
      case 'roads': {
        enumProp('cls', ROAD);
        const maxClass = tile.level === 1 ? ROAD.TERTIARY : ROAD.PRIMARY;
        if (tile.level === 1 || tile.level === 2) {
          prop('cls', integerIn(feature.cls, ROAD.MOTORWAY, maxClass) ||
            (tile.level === 1 && feature.cls === ROAD.CITY_WALL), 'road class is outside this level’s filter');
        }
        if (feature.landmarkId !== undefined) {
          prop('landmarkId', isString(feature.landmarkId) && feature.landmarkId.length > 0, 'invalid landmark ID');
        }
        prop('surface', ENUM.get(SURF).has(feature.surface) && feature.surface !== SURF.UNKNOWN,
          'expected a resolved surface enum');
        prop('width', Number.isFinite(feature.width), 'expected a finite width');
        prop('lanes', integerIn(feature.lanes, 0, U32_MAX), 'expected a non-negative integer');
        prop('layer', integerIn(feature.layer, I32_MIN, I32_MAX), 'expected an i32 value');
        prop('flags', integerIn(feature.flags, 0, 0xff) && (feature.flags & ~ROAD_FLAG_MASK) === 0,
          'unknown road flag bits');
        validateCoordinates(feature.pts, 2, `${label}.pts`, problems);
        prop('z', feature.z instanceof Float32Array && feature.z.length * 2 === feature.pts?.length,
          'expected one Float32 elevation per road vertex');
        if (feature.z instanceof Float32Array && !feature.z.every(Number.isFinite)) {
          prop('z', false, 'elevations must be finite');
        }
        break;
      }
      case 'areas':
        enumProp('cls', AREA);
        if (feature.angleByte !== undefined) {
          prop('angleByte', integerIn(feature.angleByte, 0, 254), 'expected a 0..254 parcel bearing');
        }
        heights(['z']);
        if (Array.isArray(feature.rings) && feature.rings.length > 0) {
          for (const [i, ring] of feature.rings.entries()) {
            validateRing(ring, i === 0, `${label}.rings[${i}]`, problems);
          }
        } else {
          prop('rings', false, 'expected an outer ring and optional holes');
        }
        break;
      case 'points':
        enumProp('kind', PT);
        prop('x', isCoordinate(feature.x), 'expected a finite i32-centimetre coordinate');
        prop('y', isCoordinate(feature.y), 'expected a finite i32-centimetre coordinate');
        heights(['z']);
        prop('dir', isDirection(feature.dir), 'expected degrees or -1');
        if (feature.kind === PT.TREE) enumProp('attr', TREE);
        else if (feature.kind === PT.PLACE_LABEL) enumProp('attr', PLACE);
        else if (feature.kind === PT.STREET_LAMP) {
          prop('attr', feature.attr === 0 || feature.attr === 1, 'expected 0 for post or 1 for wall-mounted');
        } else if (SHOP_ATTR_KINDS.has(feature.kind)) {
          prop('attr', integerIn(feature.attr, 0, SHOP_ATTR_MAX), `expected 0..${SHOP_ATTR_MAX} commercial subtype`);
        } else if (feature.kind === PT.PEAK) {
          prop('attr', integerIn(feature.attr, I32_MIN, I32_MAX), 'expected an i32 elevation');
        } else {
          prop('attr', feature.attr === 0, 'expected 0 for this point kind');
        }
        break;
      case 'blocks':
        prop('x', isCoordinate(feature.x), 'expected a finite i32-centimetre coordinate');
        prop('y', isCoordinate(feature.y), 'expected a finite i32-centimetre coordinate');
        prop('w', Number.isFinite(feature.w), 'expected a finite width');
        prop('d', Number.isFinite(feature.d), 'expected a finite depth');
        heights(['h']);
        enumProp('style', STYLE);
        break;
    }
  }

  for (const { field } of FEATURE_SECTIONS) {
    const features = tile[field];
    if (!Array.isArray(features)) {
      problems.push(`${field}: expected an array`);
      continue;
    }
    if (features.length !== 0 && levelValid && !LOD_FIELDS[tile.level].has(field)) {
      problems.push(`${field}: unavailable at L${tile.level}`);
    }
    for (let i = 0; i < features.length; i++) validateFeature(features[i], field, i);
  }
  if (tile.ferryGuides !== undefined) {
    if (!Array.isArray(tile.ferryGuides)) {
      problems.push('ferryGuides: expected an array');
    } else {
      check(tile.ferryGuides.length === 0 || tile.level === 0, 'ferryGuides', 'only available at L0');
      for (const [i, guide] of tile.ferryGuides.entries()) {
        check(validFerryGuide(guide), `ferryGuides[${i}]`, 'invalid ferry guide');
        validateCoordinates(guide?.pts, 2, `ferryGuides[${i}].pts`, problems);
      }
    }
  }
  return problems;
}
