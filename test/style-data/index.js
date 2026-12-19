import assert from 'node:assert/strict';
import test from 'node:test';
import { ROOF, STYLE } from '../../shared/enums.js';
import { ERA_BANDS, STYLE_DATA, STYLE_DEFAULT_ERA, STYLE_VARIANTS, eraFromTags, yearFromStartDate } from '../../shared/style-data.js';

const token = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const shapes = new Set(Object.values(ROOF));

function assertWeights(table, validateValue, field) {
  assert.ok(Array.isArray(table) && table.length > 0, field);
  const entries = new Set();
  let sum = 0;
  for (const [value, weight] of table) {
    validateValue(value, field);
    assert.ok(!entries.has(value), `${field} duplicates ${value}`);
    assert.ok(Number.isInteger(weight) && weight > 0, `${field} has an invalid weight`);
    entries.add(value);
    sum += weight;
  }
  assert.equal(sum, 100, field);
}

function assertColor(value, field) {
  assert.ok(Number.isInteger(value) && value >= 0 && value <= 0xffffff, `${field} has an invalid sRGB color`);
}

function assertToken(value, field) {
  assert.equal(typeof value, 'string', field);
  assert.match(value, token, field);
}

function assertRatio(value, label) {
  assert.ok(Number.isFinite(value) && value >= 0 && value <= 1, label);
}

function assertRange(range, min, max, label) {
  assert.equal(range.length, 2, label);
  assert.ok(range.every(Number.isFinite) && min <= range[0] && range[0] <= range[1] && range[1] <= max, label);
}

function assertProfile(profile, key) {
  assert.ok(profile.label.trim(), `${key} label`);
  assertToken(profile.massing.type, `${key} massing`);
  assertRange(profile.massing.storeys, 1, 100, `${key} storeys`);
  assert.ok(profile.massing.storeys.every(Number.isInteger), `${key} storeys must be integers`);
  for (const [field, value] of Object.entries({ ...profile.floors, bayWidth: profile.bays.width })) {
    assert.ok(Number.isFinite(value) && value > 0, `${key} ${field}`);
  }
  assertRatio(profile.window.width, `${key} window width`);
  assertRatio(profile.window.height, `${key} window height`);
  assertRatio(profile.azulejo.probability, `${key} azulejo probability`);
  for (const field of ['balcony', 'chimney', 'shutters']) {
    assertToken(profile[field].type, `${key} ${field} type`);
    assertRatio(profile[field].probability, `${key} ${field} probability`);
    assert.equal(profile[field].type === 'none', profile[field].probability === 0, `${key} ${field}`);
  }
  for (const value of [profile.bays.rhythm, profile.window.type, profile.door, profile.cornice, profile.wall.finish, ...profile.decoration]) {
    assertToken(value, key);
  }
  assertWeights(profile.groundFloors, assertToken, `${key} ground floors`);
  const { probability, placement, families } = profile.azulejo;
  assert.ok(['none', 'field', 'frieze', 'band', 'accent'].includes(placement), `${key} azulejo placement`);
  if (probability === 0) {
    assert.equal(placement, 'none');
    assert.deepEqual(families, []);
  } else {
    assert.notEqual(placement, 'none');
    assertWeights(families, assertToken, `${key} azulejo families`);
  }
  for (const [field, colors] of Object.entries({
    wall: profile.wall.colors, roof: profile.roof.colors, trim: profile.trimColors,
    frame: profile.frameColors, shutter: profile.shutters.colors,
  })) {
    assertWeights(colors, assertColor, `${key} ${field} colors`);
  }
  assertWeights(profile.roof.options.map(option => [option, option.weight]), () => {}, `${key} roof options`);
  for (const option of profile.roof.options) {
    assert.ok(shapes.has(option.shape), `${key} roof shape`);
    assertRange(option.pitch, 0, 89, `${key} roof pitch`);
    assert.equal(option.pitch[0] === 0, option.shape === ROOF.FLAT, `${key} flat roof pitch`);
    assert.ok(Number.isFinite(option.parapetHeight) && option.parapetHeight >= 0, `${key} parapet height`);
    assertRatio(option.dormerProbability, `${key} dormer probability`);
    if (option.shape === ROOF.FLAT) assert.equal(option.dormerProbability, 0);
    assertToken(option.covering, `${key} covering`);
    assertToken(option.eaves, `${key} eaves`);
    if (option.colors) assertWeights(option.colors, assertColor, `${key} roof option colors`);
  }
}

test('all STYLE ids have an exact six-band table and a valid undated fallback', () => {
  const ids = Object.values(STYLE).map(String);
  assert.deepEqual(Object.keys(STYLE_DATA), ids);
  assert.deepEqual(Object.keys(STYLE_DEFAULT_ERA), ids);
  for (const [style, id] of Object.entries(STYLE)) {
    assert.deepEqual(Object.keys(STYLE_DATA[id]), ERA_BANDS, style);
    assert.ok(ERA_BANDS.includes(STYLE_DEFAULT_ERA[id]), style);
    for (const era of ERA_BANDS) assertProfile(STYLE_DATA[id][era], `${style}/${era}`);
  }
});

test('evidence-gated variant records use the same schema and valid color palettes', () => {
  for (const [id, profile] of Object.entries(STYLE_VARIANTS)) {
    assertToken(id, id);
    assertProfile(profile, id);
  }
  assert.equal(STYLE_VARIANTS.pombaline.floors.ground, 4.5);
  assert.equal(STYLE_VARIANTS['olhao-terrace'].roof.options[0].shape, ROOF.FLAT);
  assert.equal(STYLE_VARIANTS['santana-thatch'].roof.options[0].covering, 'thatch');
  assert.equal(STYLE_VARIANTS['costa-nova-palheiro'].wall.finish, 'timber-striped-on-white');
  assert.equal(STYLE_VARIANTS['church-gothic'].window.type, 'gothic-lancet');
  assert.equal(STYLE_VARIANTS['fort-bastioned'].bays.rhythm, 'blind');
});

test('style rows, profiles and nested data are immutable plain values', () => {
  const seen = new Set();
  function check(value) {
    if (value === null || typeof value !== 'object') {
      assert.ok(['number', 'string'].includes(typeof value));
      return;
    }
    if (seen.has(value)) return;
    seen.add(value);
    assert.ok(Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype);
    assert.ok(Object.isFrozen(value));
    for (const child of Object.values(value)) check(child);
  }
  for (const data of [ERA_BANDS, STYLE_DATA, STYLE_DEFAULT_ERA, STYLE_VARIANTS]) check(data);
});

test('era boundaries are half-open and the last band is open-ended', () => {
  const cases = [
    [1200, 'pre-1755'], [1754, 'pre-1755'], [1755, '1755-1880'], [1879, '1755-1880'],
    [1880, '1880-1930'], [1929, '1880-1930'], [1930, '1930-1960'], [1959, '1930-1960'],
    [1960, '1960-1990'], [1989, '1960-1990'], [1990, '1990+'], [2031, '1990+'],
  ];
  for (const [start_date, era] of cases) assert.equal(eraFromTags({ start_date }), era, start_date);
});

test('recognizes ISO and local dates, ranges, centuries, decades and approximate qualifiers', () => {
  const cases = [
    [' 1755-11-01 ', 1755], ['1990- 1998', 1998], ['2000-02-29', 2000], ['1755-11', 1755],
    ['02-01-2017', 2017], ['2/2015', 2015], ['1 de Novembro de 1898', 1898],
    ['1748-1760', 1760], ['1880 / 1893', 1893], ['1925–1934', 1934], ['1925..1934', 1934],
    ['1880-03-04/1881-05-06', 1881], ['c. 1899', 1899], ['~1990?', 1990], ['1980~', 1980],
    ['C18', 1750], ['late C18', 1780], ['19th century', 1850], ['early 20th century', 1920],
    ['Séc. III dC', 250], ['séc. XVIII/XIX', 1850], ['C17-19', 1850], ['C18–C19', 1850],
    ['1970s', 1975], ['late 1980s', 1988], ['1995?', 1995],
  ];
  for (const [value, year] of cases) assert.equal(yearFromStartDate(value), year, String(value));
});

test('unknown, contradictory or unsupported dates do not masquerade as an era', () => {
  for (const start_date of [undefined, null, {}, ['1950'], true, Infinity, NaN, 1880.5,
    'unknown', '', 'ancient', 'before 1755', '1840..', '1930-1880', '1900-02-29', '2000-13-01',
    '2000-01-00', '31/04/1930', '15 de foo de 1950', '0', '0000-01-01', 'C0', 'C19-C17',
    'séc. IIII', '150 BCE', 'window 1980', '1950;1990']) {
    assert.equal(eraFromTags({ start_date }), null, String(start_date));
  }
  assert.equal(eraFromTags({ name: 'Building 1990', 'roof:date': '1990', 'building:date': '1990' }), null);
  assert.equal(eraFromTags(null), null);
});
