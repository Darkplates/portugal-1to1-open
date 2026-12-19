import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { gzipSync, gunzipSync } from 'node:zlib';
import { decodeAppearanceCode, encodeAppearanceCode } from '../../shared/appearance-code.js';
import { ARCH, AREA, BF, LC, MAT, PLACE, PT, RF, ROAD, ROOF, STYLE, SURF, TILE_SIZE, TREE, ZONE } from '../../shared/enums.js';
import { ZONES, l2CellOf, project, tileBounds, tileOf, unproject, zoneForLonLat } from '../../shared/geo.js';
import { hash32, mulberry32 } from '../../shared/hash.js';
import { ERA_BANDS, STYLE_VARIANTS } from '../../shared/style-data.js';
import { decodeTile, emptyTile, encodeTile, validateTile } from '../../shared/tilecodec.js';

const HEADER_BYTES = 34;
const TABLE_ENTRY_BYTES = 10;
const HEIGHT_FIELDS = ['height', 'minHeight', 'roofHeight', 'baseZ', 'groundZ'];
const NAMES = ['', 'Rua da Conceição', 'Praça do Comércio', 'São Jorge 🏰', '\uFEFFNome', 'a\u0000b'];

function polygon(x, y, radius, count, clockwise = false) {
  const ring = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const theta = (clockwise ? -1 : 1) * 2 * Math.PI * i / count;
    ring[2 * i] = x + radius * Math.cos(theta);
    ring[2 * i + 1] = y + 0.8 * radius * Math.sin(theta);
  }
  return ring;
}

function building(id, x = -3.25, y = 110.617, vertices = 4) {
  return {
    id, ring: polygon(x, y, 7.2123, vertices), holes: [], height: 19.157, minHeight: 0.25,
    roofHeight: 2.342, roofShape: ROOF.HIPPED, roofDirection: 73.123456789, levels: 5,
    baseZ: -2.556, groundZ: 5.678, archetype: ARCH.POMBALINE_BLOCK, style: STYLE.LISBOA_BAIXA_CHIADO,
    material: MAT.AZULEJO, facadeColor: 0x00aacb, roofColor: -1, seed: hash32(id),
    flags: BF.HAS_SHOPS | BF.LANDMARK, landmark: 'castelo-sao-jorge', name: NAMES[1],
  };
}

function road(id, count = 3, x = 70.1234, y = 15.6789) {
  const pts = new Float32Array(count * 2);
  const z = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pts[2 * i] = x + i * 5.1234;
    pts[2 * i + 1] = y - i * 0.789;
    z[i] = -1.023 + i * 0.645;
  }
  return {
    id, cls: ROAD.SECONDARY, pts, z, width: 3.12574, lanes: 2, surface: SURF.CALCADA,
    flags: RF.TUNNEL | RF.AREA_EDGE, layer: -3, name: NAMES[1],
  };
}

function point(id, x, y, kind, attr, name = '') {
  return { id, kind, x, y, z: 15.673, dir: 314.17, attr, name };
}

function exampleTile() {
  const tile = emptyTile(ZONE.MAINLAND, 0, -177, -210);
  tile.terrain.heights[0] = -10.125;
  tile.terrain.heights[129] = 1000.125;
  tile.landcover.cls[9] = LC.PLAZA;
  const b = building(Number.MIN_SAFE_INTEGER);
  b.holes.push(polygon(-3.25, 110.617, 2.5432, 4, true));
  tile.buildings.push(b);
  tile.roads.push(road(Number.MAX_SAFE_INTEGER));
  tile.areas.push({
    id: -901, cls: AREA.PLAZA, rings: [polygon(22.5, 23.2, 10.214, 5), polygon(22.5, 23.2, 2, 3, true)],
    z: 2.876, name: NAMES[1],
  });
  tile.points.push(
    point(9000000000, 4.56789, 11.23456, PT.PLACE_LABEL, PLACE.SQUARE, NAMES[2]),
    point(9000000001, 24.5557, 46.7163, PT.PEAK, -25, NAMES[3]),
    point(9000000002, 24.5557, 46.7163, PT.TREE, TREE.JACARANDA, NAMES[4]),
    point(9000000003, 10.4218, 25.8425, PT.STREET_LAMP, 1, NAMES[5]),
  );
  return tile;
}

function expectedDecoded(tile) {
  const heights = [
    ...tile.terrain.heights,
    ...tile.buildings.flatMap(b => HEIGHT_FIELDS.map(key => b[key])),
    ...tile.roads.flatMap(r => Array.from(r.z)),
    ...tile.areas.map(a => a.z),
    ...tile.points.map(p => p.z),
    ...tile.blocks.map(b => b.h),
  ];
  const min = Math.min(...heights);
  const scale = Math.max(0.01, (Math.max(...heights) - min) / 65535);
  const height = value => min + scale * Math.round((value - min) / scale);
  const coordinate = value => (Math.round(value * 100) || 0) / 100;
  return {
    ...tile,
    terrain: { ...tile.terrain, heights: tile.terrain.heights.map(height) },
    buildings: tile.buildings.map(b => ({
      ...b, ring: b.ring.map(coordinate), holes: b.holes.map(r => r.map(coordinate)),
      ...Object.fromEntries(HEIGHT_FIELDS.map(key => [key, height(b[key])])),
    })),
    roads: tile.roads.map(r => ({ ...r, pts: r.pts.map(coordinate), z: r.z.map(height) })),
    areas: tile.areas.map(a => ({ ...a, rings: a.rings.map(r => r.map(coordinate)), z: height(a.z) })),
    points: tile.points.map(p => ({ ...p, x: coordinate(p.x), y: coordinate(p.y), z: height(p.z) })),
    blocks: tile.blocks.map(b => ({ ...b, x: coordinate(b.x), y: coordinate(b.y), h: height(b.h) })),
  };
}

function table(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sections = [];
  for (let i = 0; i < view.getUint16(32, true); i++) {
    const entry = HEADER_BYTES + i * TABLE_ENTRY_BYTES;
    sections.push({
      type: view.getUint16(entry, true), offset: view.getUint32(entry + 2, true),
      length: view.getUint32(entry + 6, true), entry,
    });
  }
  return { view, sections };
}

test('all L0 fields round-trip with the documented centimetres and shared height scale', () => {
  const tile = exampleTile();
  assert.deepEqual(validateTile(tile), []);
  const bytes = encodeTile(tile);
  const decoded = decodeTile(bytes);
  assert.deepEqual(decoded, expectedDecoded(tile));
  assert.deepEqual(validateTile(decoded), []);
  assert.deepEqual(decodeTile(bytes.buffer), decoded);

  const { view, sections } = table(bytes);
  assert.deepEqual(Array.from(bytes.subarray(0, 4)), [0x50, 0x54, 0x54, 0x31]);
  assert.equal(view.getUint16(4, true), 1);
  assert.equal(view.getInt32(8, true), -177);
  assert.equal(view.getInt32(12, true), -210);
  assert.equal(view.getFloat64(16, true), -90624);
  assert.equal(view.getFloat64(24, true), -107520);
  const [terrain, cover, strings, buildings, roads, areas, points] = sections;
  assert.deepEqual(sections.map(s => s.type), [9, 2, 3, 4, 5, 6, 7]);
  for (const section of sections) assert.equal(section.offset % 4, 0);
  assert.equal(view.getFloat64(terrain.offset, true), -10.125);
  assert.equal(view.getFloat64(terrain.offset + 8, true), 1010.25 / 65535);
  assert.equal(view.getUint16(terrain.offset + 16, true), 0);
  assert.equal(view.getUint16(terrain.offset + 16 + 129 * 2, true), 65535);
  assert.equal(view.getUint32(strings.offset, true), 7);
  assert.equal(view.getUint32(strings.offset + 4, true), 0);
  const buildingName = view.getUint32(buildings.offset + 4 + 8, true);
  assert.equal(view.getUint32(roads.offset + 4 + 16, true), buildingName);
  assert.equal(view.getUint32(areas.offset + 4 + 8, true), buildingName);
  assert.equal(view.getInt32(points.offset + 4 + 20, true), 457);
  assert.equal(decoded.landcover.cls.buffer, bytes.buffer);
  assert.equal(decoded.landcover.cls.byteOffset, cover.offset);
});

test('empty sea tiles and negative tile origins round-trip at all levels', () => {
  const tiles = [0, 1, 2, 3].map(level => emptyTile(ZONE.AZORES_W, level, -7, -13));
  for (const tile of tiles) {
    assert.ok(tile.terrain.heights.every(h => h === 0));
    assert.ok(tile.landcover.cls.every(c => c === LC.SEA));
    const bytes = encodeTile(tile);
    const { view, sections } = table(bytes);
    assert.deepEqual(sections.map(s => s.type), [9, 2, 3]);
    assert.equal(view.getFloat64(sections[0].offset + 8, true), 0.01);
    assert.deepEqual(decodeTile(bytes), tile);
    assert.deepEqual(validateTile(tile), []);
  }
  tiles[0].landcover.cls[0] = LC.GRASS;
  assert.equal(tiles[1].landcover.cls[0], LC.SEA);
  assert.throws(() => emptyTile(ZONE.MAINLAND, 4, 0, 0), RangeError);
});

test('L2 blocks preserve dimensions and quantise coordinates and relative heights', () => {
  const tile = emptyTile(ZONE.AZORES_C, 2, -11, 6);
  tile.blocks.push({ x: 4.559, y: 1.779, w: 12.8217, d: 10.8793, h: 12.827, style: STYLE.AZORES });
  const bytes = encodeTile(tile);
  assert.deepEqual(table(bytes).sections.map(s => s.type), [9, 2, 3, 8]);
  assert.deepEqual(decodeTile(bytes), expectedDecoded(tile));
  assert.deepEqual(validateTile(tile), []);
});

test('decoding respects an unaligned Uint8Array slice and shares its landcover buffer', () => {
  const source = encodeTile(exampleTile());
  const outer = new Uint8Array(source.length + 10).fill(0xff);
  outer.set(source, 1);
  const decoded = decodeTile(outer.subarray(1, source.length + 1));
  assert.deepEqual(decoded, decodeTile(source));
  const cover = table(source).sections.find(s => s.type === 2);
  assert.equal(decoded.landcover.cls.buffer, outer.buffer);
  outer[cover.offset + 1] = LC.ROCK;
  assert.equal(decoded.landcover.cls[0], LC.ROCK);
  assert.equal(source[cover.offset], LC.SEA);
});

test('unknown section payloads are skipped regardless of section table order', () => {
  const source = encodeTile(exampleTile());
  const { sections } = table(source);
  const previousPayload = sections[0].offset;
  const shift = 12;
  const unknownOffset = Math.ceil((source.length + shift) / 4) * 4;
  const bytes = new Uint8Array(unknownOffset + 3);
  bytes.set(source.subarray(0, HEADER_BYTES));
  bytes.set(source.subarray(previousPayload), previousPayload + shift);
  bytes.set([255, 254, 253], unknownOffset);
  const view = new DataView(bytes.buffer);
  view.setUint16(32, sections.length + 1, true);
  function writeEntry(index, type, offset, length) {
    const entry = HEADER_BYTES + index * TABLE_ENTRY_BYTES;
    view.setUint16(entry, type, true);
    view.setUint32(entry + 2, offset, true);
    view.setUint32(entry + 6, length, true);
  }
  writeEntry(0, 999, unknownOffset, 3);
  sections.slice().reverse().forEach((section, i) => {
    writeEntry(i + 1, section.type, section.offset + shift, section.length);
  });
  assert.deepEqual(decodeTile(bytes), decodeTile(source));
});

test('optional appearance codebook is fixed, prioritizes variants, and ignores reserved bytes', () => {
  assert.equal(encodeAppearanceCode('pombaline', 'pre-1755'), 0);
  for (const [i, era] of ERA_BANDS.entries()) {
    assert.equal(encodeAppearanceCode(era), i + 1);
    assert.deepEqual(decodeAppearanceCode(i + 1), { appearanceCode: i + 1, appearanceEra: era });
  }
  for (const [i, variant] of Object.keys(STYLE_VARIANTS).entries()) {
    const code = i + 16;
    assert.equal(encodeAppearanceCode('pre-1755', variant), code);
    assert.deepEqual(decodeAppearanceCode(code), { appearanceCode: code, appearanceVariant: variant });
  }
  const tile = exampleTile();
  tile.buildings[0].appearanceEra = 'pre-1755';
  tile.buildings[0].appearanceVariant = 'church-baroque';
  const bytes = encodeTile(tile);
  const building = table(bytes).sections.find(section => section.type === 4);
  assert.equal(bytes[building.offset + 4 + 55], 39);
  assert.equal(decodeTile(bytes).buildings[0].appearanceVariant, 'church-baroque');
  bytes[building.offset + 4 + 55] = 255;
  assert.deepEqual(decodeTile(bytes), expectedDecoded(exampleTile()));
});

test('optional sections survive signed IDs and unaligned views and skip unknown versions', () => {
  const tile = exampleTile();
  tile.ferryGuides = [{
    relationId: -27, wayId: 9000000000, memberIndex: 3, offset: 812.125,
    role: 'backward', name: 'Ferry', pts: new Float32Array([512, 122, 495, 132]),
  }];
  tile.roads[0].tags = { wall: 'castle_wall' };
  const caop = tile.buildings[0].caop = { freguesia: 'São Pedro', parishCode: '010101' };
  tile.decor = { buildings: { [tile.buildings[0].id]: caop } };
  tile.landscape = { byId: { [tile.areas[0].id]: { crop: 'rice' } } };
  tile.areas[0].angleByte = 254;
  const bytes = encodeTile(tile);
  const extensions = table(bytes).sections.filter(section => section.type >= 10);
  assert.deepEqual(extensions.map(section => section.type), [10, 11, 12, 13]);
  const unaligned = new Uint8Array(bytes.length + 1);
  unaligned.set(bytes, 1);
  const decoded = decodeTile(unaligned.subarray(1));
  assert.deepEqual(decoded, expectedDecoded(tile));
  assert.deepEqual(validateTile(decoded), []);

  const oversized = bytes.slice();
  const ferry = extensions[0];
  new DataView(oversized.buffer).setUint32(ferry.offset + 2, 0xffffffff, true);
  assert.throws(() => decodeTile(oversized), /Truncated/);
  for (const section of extensions) bytes[section.offset] = 2;
  assert.deepEqual(decodeTile(bytes), expectedDecoded(exampleTile()));
});

test('compact metadata preserves signed addresses, administration ranges and bridge landmarks', () => {
  const tile = exampleTile();
  const first = tile.buildings[0];
  const admin = { freguesia: 'Santa Maria Maior', municipality: 'Lisboa', parishCode: '110665' };
  first.caop = { freguesia: 'Santo António', municipality: 'Lisboa' };
  first.address = { houseNumber: '18A', street: 'Rua da Conceição' };
  for (let i = 1; i < 160; i++) {
    const b = building(-i);
    if (i !== 5) b.caop = admin;
    if (i === 159) b.address = { street: 'Rua de São Domingos' };
    tile.buildings.push(b);
  }
  tile.roads[0].landmarkId = 'ponte-dom-luis-i';
  tile.roads[0].flags = RF.BRIDGE;
  const bytes = encodeTile(tile);
  const decoded = decodeTile(bytes);
  assert.deepEqual(decoded.buildings[0].address, first.address);
  assert.deepEqual(decoded.buildings[0].caop, first.caop);
  assert.equal(decoded.buildings[5].caop, undefined);
  assert.deepEqual(decoded.buildings[159].caop, admin);
  assert.equal(decoded.decor.buildings[-159], decoded.buildings[159].caop);
  assert.deepEqual(decoded.decor.houseNumbers, { [first.id]: '18A' });
  assert.deepEqual(decoded.decor.streetNames, { [first.id]: 'Rua da Conceição', '-159': 'Rua de São Domingos' });
  assert.equal(decoded.roads[0].landmarkId, 'ponte-dom-luis-i');
  assert.deepEqual(decoded.roads[0].pts, decodeTile(encodeTile(exampleTile())).roads[0].pts);
  assert.deepEqual(validateTile(decoded), []);
  assert.deepEqual(encodeTile(decoded), bytes);

  const section = table(bytes).sections.find(({ type }) => type === 13);
  assert.ok(section.length < 60, String(section.length));
  const unknown = bytes.slice();
  unknown[section.offset] = 2;
  const compatible = decodeTile(unknown);
  assert.equal(compatible.buildings[0].address, undefined);
  assert.equal(compatible.buildings[0].caop, undefined);
  assert.equal(compatible.roads[0].landmarkId, undefined);
  assert.equal(compatible.buildings.length, tile.buildings.length);
  bytes[section.offset + 4] = 0;
  assert.throws(() => decodeTile(bytes), /address group/);
});

for (const edition of ['v3', 'v4']) {
  test(`loads published ${edition} Lisbon tiles with legacy metadata`, async t => {
    let bytes;
    try {
      bytes = await readFile(new URL(`../../data/tiles-${edition}/0/0/-172/-207.bin.gz`, import.meta.url));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      t.skip(`published ${edition} Lisbon tile is absent`);
      return;
    }
    const legacy = gunzipSync(bytes);
    assert.ok(table(legacy).sections.every(({ type }) => type < 13));
    const tile = decodeTile(legacy);
    assert.ok(tile.buildings.length > 0);
    assert.ok(tile.buildings.every(building => building.address === undefined));
    if (edition === 'v4') {
      const building = tile.buildings.find(building => building.caop);
      assert.equal(building.caop.municipality, 'Lisboa');
      assert.deepEqual(tile.decor.buildings[building.id], building.caop);
    }
  });
}

test('malformed binary lengths, quantisation, and string indices are rejected', () => {
  const source = encodeTile(exampleTile());
  assert.throws(() => decodeTile(source.subarray(0, 12)), /Truncated/);
  assert.throws(() => decodeTile(source.subarray(0, -1)), /bounds/);
  const corruptions = [
    [/magic/, (v) => v.setUint8(0, 0)],
    [/version/, (v) => v.setUint16(4, 2, true)],
    [/origin/, (v) => v.setFloat64(24, 0, true)],
    [/Duplicate/, (v, s) => v.setUint16(s[1].entry, s[0].type, true)],
    [/Overlapping/, (v, s) => v.setUint32(s[1].entry + 2, s[0].offset, true)],
    [/quantisation/, (v, s) => v.setFloat64(s[0].offset + 8, 0, true)],
    [/Non-finite/, (v, s) => v.setFloat64(s[0].offset, NaN, true)],
    [/Truncated/, (v, s) => v.setUint32(s[2].offset, 0xffffffff, true)],
    [/string index/, (v, s) => v.setUint32(s[3].offset + 12, 0xffffffff, true)],
    [/Truncated/, (v, s) => v.setUint32(s[3].offset + 60, 0xffffffff, true)],
    [/encode|encoded|UTF-8/i, (v, s) => v.setUint8(s[2].offset + 12, 255)],
  ];
  for (const [message, corrupt] of corruptions) {
    const bytes = source.slice();
    const { view, sections } = table(bytes);
    corrupt(view, sections);
    assert.throws(() => decodeTile(bytes), message);
  }
});

test('validation reports coordinate, height, enum, ring and LOD problems without throwing', () => {
  const tile = exampleTile();
  const b = tile.buildings[0];
  b.height = NaN;
  b.style = 255;
  b.ring = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0]);
  b.holes = [new Float32Array([1, 1, 2, 2, 3, 3]), new Float32Array([0, 0, 1, 0, 0, 1])];
  tile.terrain.heights[18] = Infinity;
  tile.landcover.cls[17] = 255;
  tile.roads[0].z = new Float32Array([0, 0]);
  tile.roads[0].surface = SURF.UNKNOWN;
  tile.points[0].x = NaN;
  tile.points[0].attr = 0;
  tile.areas[0].rings.push(new Float32Array([0, 0, 1, 0, 1, 1, 1, 0, 0, 1]));
  tile.blocks.push(null);
  const problems = validateTile(tile).join('\n');
  for (const message of [
    'terrain.heights[18]', 'landcover.cls[17]', 'height: expected a finite height', 'invalid enum value',
    'closing vertex', 'zero signed area', 'clockwise winding', 'resolved surface', 'per road vertex',
    'finite i32-centimetre', 'points[0].attr', 'repeated vertex', 'blocks: unavailable', 'expected a feature object',
  ]) {
    assert.ok(problems.includes(message), `Missing ${message}: ${problems}`);
  }
  assert.throws(() => encodeTile(tile), /Height must be finite/);
  assert.ok(validateTile({}).length > 0);
  assert.ok(validateTile(null).length > 0);
  assert.ok(validateTile({ ...tile, x: Symbol('invalid index') }).some(p => p.startsWith('x:')));

  const malformed = exampleTile();
  malformed.points[0].x = 30_000_000;
  assert.throws(() => encodeTile(malformed), /i32/);
  malformed.points[0].name = '\uD800';
  assert.throws(() => encodeTile(malformed), /Unicode/);
  malformed.terrain.heights = new Float32Array(2);
  assert.throws(() => encodeTile(malformed), /raster/);
});

function randomTile(rng, index) {
  const int = limit => Math.floor(rng() * limit);
  const level = index % 4;
  const tile = emptyTile(int(5), level, int(401) - 200, int(401) - 200);
  tile.terrain.heights.fill((rng() - 0.5) * 200);
  tile.landcover.cls.fill(int(29));
  for (let i = 0; i < 10; i++) {
    tile.terrain.heights[int(tile.terrain.heights.length)] = rng() * (index % 2 ? 200 : 2351) - 70;
    tile.landcover.cls[int(tile.landcover.cls.length)] = int(29);
  }
  if (level <= 1) {
    const count = int(7);
    for (let i = 0; i < count; i++) {
      const x = rng() * 200 - 8, y = rng() * 200;
      const b = building((index + 1) * -4294967296 - i, x, y, 3 + int(14));
      b.height = rng() * 90;
      b.name = NAMES[int(NAMES.length)];
      if (level === 0 && int(2) === 0) b.holes.push(polygon(x, y, 2, 3 + int(4), true));
      tile.buildings.push(b);
    }
  }
  if (level <= 2) {
    const count = int(7);
    for (let i = 0; i < count; i++) {
      const line = road((index + 1) * 4294967296 + i, 2 + int(8), rng() * 100, rng() * 40 + 10);
      line.cls = level === 2 ? ROAD.PRIMARY : ROAD.SECONDARY;
      line.name = NAMES[int(NAMES.length)];
      tile.roads.push(line);
    }
  }
  if (level === 0) {
    const areaCount = int(6), pointCount = int(11);
    for (let i = 0; i < areaCount; i++) {
      tile.areas.push({ id: -700 - i, cls: AREA.PLAZA, rings: [polygon(50, 50, 9.123, 3 + int(8))],
        z: rng() * 53, name: NAMES[int(NAMES.length)] });
    }
    for (let i = 0; i < pointCount; i++) {
      tile.points.push(point(i, rng() * 512, rng() * 512, PT.TREE, int(17), NAMES[int(NAMES.length)]));
    }
  }
  if (level === 2) {
    const count = int(12);
    for (let i = 0; i < count; i++) {
      tile.blocks.push({ x: rng() * tile.size, y: rng() * tile.size, w: rng() * 32,
        d: rng() * 32, h: rng() * 36, style: int(24) });
    }
  }
  return tile;
}

test('2,000 seeded random tiles round-trip across every level and zone', () => {
  const rng = mulberry32(0xb41a1c0d);
  for (let i = 0; i < 2000; i++) {
    const tile = randomTile(rng, i);
    assert.deepEqual(decodeTile(encodeTile(tile)), expectedDecoded(tile), `Random tile ${i}`);
  }
});

function denseLisbonTile() {
  const rng = mulberry32(0x1a150a);
  const tile = emptyTile(ZONE.MAINLAND, 0, -177, -210);
  for (let j = 0; j < tile.terrain.n; j++) {
    for (let i = 0; i < tile.terrain.n; i++) {
      tile.terrain.heights[j * tile.terrain.n + i] = 13 + 0.27 * j - 0.1 * i +
        3 * Math.sin(i / 23) * Math.cos(j / 35);
    }
  }
  for (let i = 0; i < tile.landcover.cls.length; i++) {
    tile.landcover.cls[i] = [LC.BUILTUP, LC.PLAZA, LC.PARK, LC.ROAD_SURFACE][Math.floor(rng() * 4)];
  }
  for (let i = 0; i < 1500; i++) {
    const x = (i % 40) * 12.6 + rng() * 3, y = Math.floor(i / 40) * 13.2 + rng() * 4;
    const b = building(7654321000 + i, x, y, 12);
    b.height = 9 + rng() * 25;
    b.groundZ = 11 + y / 22 - x / 50;
    b.baseZ = b.groundZ - rng() * 2;
    b.landmark = '';
    b.flags = i % 4 ? BF.HAS_SHOPS : 0;
    b.name = i % 5 === 0 ? `Edifício ${i}` : '';
    tile.buildings.push(b);
  }
  for (let i = 0; i < 400; i++) {
    const r = road(9876543000 + i, 3 + Math.floor(rng() * 13), rng() * 425, 30 + rng() * 470);
    r.name = `Rua ${i % 135}`;
    tile.roads.push(r);
  }
  for (let i = 0; i < 300; i++) {
    const x = 20 + rng() * 470, y = 20 + rng() * 470;
    const rings = [polygon(x, y, 3 + rng() * 16, 4 + Math.floor(rng() * 12))];
    if (i % 6 === 0) rings.push(polygon(x, y, 1.7, 5, true));
    tile.areas.push({ id: -4813000 - i, cls: AREA.PLAZA, rings, z: 11 + y / 24,
      name: i % 10 === 0 ? `Praça ${i}` : '' });
  }
  for (let i = 0; i < 2000; i++) {
    tile.points.push(point(4321000000 + i, rng() * 512, rng() * 512, PT.TREE,
      Math.floor(rng() * 17), i % 6 === 0 ? NAMES[3] : ''));
  }
  return tile;
}

function timings(run) {
  const samples = [];
  for (let i = 0; i < 60; i++) {
    const start = performance.now();
    run();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return { min: samples[0], median: (samples[29] + samples[30]) / 2, p95: samples[56], max: samples.at(-1) };
}

test('dense tile benchmark', t => {
  const tile = denseLisbonTile();
  assert.deepEqual(validateTile(tile), []);
  const bytes = encodeTile(tile);
  const gzip = gzipSync(bytes);
  assert.deepEqual(decodeTile(bytes), expectedDecoded(tile));
  for (let i = 0; i < 20; i++) decodeTile(encodeTile(tile));
  const encode = timings(() => encodeTile(tile));
  const decode = timings(() => decodeTile(bytes));
  const display = values => Object.entries(values).map(([key, value]) => `${key} ${value.toFixed(3)}`).join(', ');
  t.diagnostic(`Node ${process.version}; 20 warm-ups, 60 samples per operation`);
  t.diagnostic(`Raw ${bytes.length} bytes, gzip ${gzip.length} bytes`);
  t.diagnostic(`Encode ms: ${display(encode)}`);
  t.diagnostic(`Decode ms: ${display(decode)}`);
  assert.ok(decode.p95 < 15, `95th-percentile dense tile decode took ${decode.p95.toFixed(3)} ms`);
});

const DEG = Math.PI / 180;

// Independent longitude-power TM expansion (Snyder, USGS Professional Paper 1395,
// equations 8-9 and 8-10). Integrate the GRS80 meridian radius numerically instead
// of using either the Snyder meridian-distance series or the production Krueger series.
function referenceMainland(lon, lat) {
  const axis = 6378137;
  const flattening = 1 / 298.257222101;
  const e2 = flattening * (2 - flattening);
  const secondE2 = e2 / (1 - e2);
  const lat0 = (39 + 40 / 60 + 5.73 / 3600) * DEG;
  const lon0 = (-8 - 7 / 60 - 59.19 / 3600) * DEG;
  const phi = lat * DEG;
  const step = (phi - lat0) / 1024;
  const radius = angle => axis * (1 - e2) / (1 - e2 * Math.sin(angle) ** 2) ** 1.5;
  let integral = radius(lat0) + radius(phi);
  for (let i = 1; i < 1024; i++) integral += (i % 2 ? 4 : 2) * radius(lat0 + i * step);
  const meridianArc = integral * step / 3;
  const normal = axis / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const a = (lon * DEG - lon0) * Math.cos(phi);
  const t = Math.tan(phi) ** 2;
  const c = secondE2 * Math.cos(phi) ** 2;
  const east = normal * (a + (1 - t + c) * a ** 3 / 6 +
    (5 - 18 * t + t * t + 72 * c - 58 * secondE2) * a ** 5 / 120);
  const north = meridianArc + normal * Math.tan(phi) * (a * a / 2 +
    (5 - t + 9 * c + 4 * c * c) * a ** 4 / 24 +
    (61 - 58 * t + t * t + 600 * c - 330 * secondE2) * a ** 6 / 720);
  return [east, north];
}

test('PT-TM06 agrees with an independent ellipsoidal projection within 1 mm', t => {
  const cities = [
    ['Lisbon', -9.1424, 38.7107],
    ['Porto', -8.6110, 41.1456],
    ['Faro', -7.9304, 37.0194],
  ];
  for (const [name, lon, lat] of cities) {
    const [expectedX, expectedY] = referenceMainland(lon, lat);
    const [x, y] = project(ZONE.MAINLAND, lon, lat);
    const error = Math.hypot(x - expectedX, y - expectedY);
    assert.ok(error < 0.001, `${name} differs by ${error} m`);
    t.diagnostic(`${name}: ${error.toExponential(3)} m separation`);
  }
});

test('geographic and projected round trips stay within one micrometre in all five zones', t => {
  const ranges = [
    [ZONE.MAINLAND, -9.6, -6.0, 36.9, 42.2],
    [ZONE.MADEIRA, -17.4, -16.1, 32.5, 33.2],
    [ZONE.AZORES_W, -31.4, -30.8, 39.2, 39.8],
    [ZONE.AZORES_C, -29.0, -26.9, 38.3, 39.2],
    [ZONE.AZORES_E, -26.0, -24.8, 36.8, 38.1],
  ];
  let maxError = 0;
  let count = 0;
  for (const [zone, minLon, maxLon, minLat, maxLat] of ranges) {
    const { lon0, lat0 } = ZONES[zone];
    assert.deepEqual(project(zone, lon0, lat0), [0, 0]);
    for (let i = 0; i <= 20; i++) {
      for (let j = 0; j <= 20; j++) {
        const lon = minLon + i * (maxLon - minLon) / 20;
        const lat = minLat + j * (maxLat - minLat) / 20;
        const [x, y] = project(zone, lon, lat);
        const [lonAgain, latAgain] = unproject(zone, x, y);
        const [xAgain, yAgain] = project(zone, lonAgain, latAgain);
        const planarError = Math.hypot(x - xAgain, y - yAgain);
        const angularError = 6380000 * DEG * Math.hypot((lon - lonAgain) * Math.cos(lat * DEG), lat - latAgain);
        maxError = Math.max(maxError, planarError, angularError);
        count++;
      }
    }
  }
  assert.ok(maxError < 1e-6, `Maximum round-trip error was ${maxError} m`);
  t.diagnostic(`${count} sample points, maximum error ${maxError.toExponential(3)} m`);
});

test('zone assignment includes each western longitude boundary', () => {
  for (const [lon, west, east] of [
    [-12, ZONE.MADEIRA, ZONE.MAINLAND],
    [-20, ZONE.AZORES_E, ZONE.MADEIRA],
    [-26.5, ZONE.AZORES_C, ZONE.AZORES_E],
    [-30, ZONE.AZORES_W, ZONE.AZORES_C],
  ]) {
    assert.equal(zoneForLonLat(lon - 0.00001, 39), west);
    assert.equal(zoneForLonLat(lon, 32), west);
    assert.equal(zoneForLonLat(lon + 0.00001, 42), east);
  }
});

test('tile indexing floors negatives and uses half-open bounds at every level', () => {
  for (const [level, size] of TILE_SIZE.entries()) {
    assert.deepEqual(tileOf(level, -0.01, -size), [-1, -1]);
    assert.deepEqual(tileOf(level, -size - 0.01, size), [-2, 1]);
    assert.deepEqual(tileOf(level, 0, 0), [0, 0]);
    const bounds = tileBounds(level, -2, -3);
    assert.deepEqual(bounds, { minX: -2 * size, minY: -3 * size, maxX: -size, maxY: -2 * size, size });
    assert.deepEqual(tileOf(level, bounds.minX, bounds.minY), [-2, -3]);
    assert.deepEqual(tileOf(level, bounds.maxX, bounds.maxY), [-1, -2]);
    if (level < TILE_SIZE.length - 1) {
      assert.deepEqual(tileOf(level + 1, -5 * size, -size), [-2, -1]);
    }
  }
  assert.deepEqual(l2CellOf(-8192.01, 8192), [-2, 1]);
});

test('integer hashes and seeded random streams remain stable', () => {
  for (const [args, expected] of [
    [[], 3954623016],
    [[0], 773692376],
    [[1], 619189011],
    [[-1], 1971636267],
    [[4294967296], 3342626163],
    [[Number.MAX_SAFE_INTEGER], 1144953073],
    [[Number.MIN_SAFE_INTEGER], 2009241079],
    [[0, -12, 453], 1311863728],
    [[453, -12, 0], 526502463],
  ]) {
    assert.equal(hash32(...args), expected);
  }
  const rng = mulberry32(1);
  assert.deepEqual(Array.from({ length: 5 }, () => rng() * 2 ** 32),
    [2693262067, 11749833, 2265367787, 4213581821, 4159151403]);
});

test('hash and PRNG distribute 65,536 values across byte buckets', t => {
  const count = 65536;
  const buckets = 256;
  const expectedPerBucket = count / buckets;
  const hashLow = new Uint32Array(buckets);
  const hashHigh = new Uint32Array(buckets);
  const randomHigh = new Uint32Array(buckets);
  const distinct = new Set();
  const rng = mulberry32(0x50545431);
  for (let i = 0; i < count; i++) {
    const hash = hash32(-2, i - count / 2, 4300000000 + i);
    const value = rng();
    assert.ok(value >= 0 && value < 1);
    distinct.add(hash);
    hashLow[hash & 255]++;
    hashHigh[hash >>> 24]++;
    randomHigh[Math.floor(value * buckets)]++;
  }
  for (const [name, histogram] of [['hash low byte', hashLow], ['hash high byte', hashHigh], ['PRNG', randomHigh]]) {
    const chiSquare = histogram.reduce((sum, n) => sum + (n - expectedPerBucket) ** 2 / expectedPerBucket, 0);
    assert.ok(chiSquare > 150 && chiSquare < 380, `${name} chi-square: ${chiSquare}`);
    t.diagnostic(`${name}: chi-square ${chiSquare.toFixed(2)} over ${buckets} buckets`);
  }
  assert.ok(count - distinct.size <= 8);
  t.diagnostic(`${count - distinct.size} hash collisions out of ${count}`);
});

test('predicted terrain section round-trips exactly and legacy TERRAIN sections still decode', async () => {
  const { encodeTile, decodeTile, emptyTile } = await import('../../shared/tilecodec.js');
  const tile = emptyTile(0, 0, -172, -207);
  const h = tile.terrain.heights;
  for (let j = 0; j < 129; j++) for (let i = 0; i < 129; i++) {
    h[j * 129 + i] = 40 + 30 * Math.sin(i / 17) * Math.cos(j / 23) + (i * j % 7) * 0.01;
  }
  const bytes = encodeTile(tile);
  const back = decodeTile(bytes);
  const scale = Math.max((Math.max(...h) - Math.min(...h)) / 65535, 0.01);
  for (let i = 0; i < h.length; i++) assert.ok(Math.abs(back.terrain.heights[i] - h[i]) <= scale / 2 + 1e-4);
  // Rewrite the section type 9 -> 1 and the residuals back to plain codes: must decode identically.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(32, true);
  let rewritten = 0;
  for (let s = 0; s < count; s++) {
    const entry = 34 + s * 10;
    if (view.getUint16(entry, true) !== 9) continue;
    view.setUint16(entry, 1, true);
    rewritten++;
    const offset = view.getUint32(entry + 2, true);
    const minH = view.getFloat64(offset, true), sc = view.getFloat64(offset + 8, true);
    for (let i = 0; i < 129 * 129; i++) {
      view.setUint16(offset + 16 + 2 * i, Math.round((back.terrain.heights[i] - minH) / sc), true);
    }
  }
  assert.equal(rewritten, 1);
  const legacy = decodeTile(bytes);
  assert.deepEqual(Array.from(legacy.terrain.heights), Array.from(back.terrain.heights));
});
