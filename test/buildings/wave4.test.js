import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { STYLE_VARIANTS } from '../../shared/style-data.js';
import { NO_GROUND_ACCESS, profileRows } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { periodicLine } from '../../client/buildings/pattern-filter.js';
import { building } from './fixture.js';

const facade = tile => buildBuildings(tile).find(mesh => mesh.key === 'bld.facade');

test('grazing periodic masks retain coverage thousands of slats from the wall origin', () => {
  const width = .285, footprint = .00008;
  const f = Math.fround;
  // Representative GLSL float32 operations from the old prefix-integral subtraction.
  const integral = x => f(f(Math.floor(x) * 2 * width) + f(Math.min(x - Math.floor(x), 2 * width)));
  const old = x => {
    const shifted = f(x + width);
    return Math.max(0, Math.min(1, f(integral(f(shifted + footprint / 2)) - integral(f(shifted - footprint / 2))) / footprint));
  };
  for (const x of [-2700, -1800, 1800, 2700]) {
    assert.equal(old(x), 0);
    assert.equal(periodicLine(x, width, footprint), 1);
  }
  assert.equal(periodicLine(2400.5, width, footprint), 0);
  assert.ok(Math.abs(periodicLine(2400 + width, width, footprint) - .5) < 1e-8);
  assert.ok(Math.abs(periodicLine(-100.5, .47, .2) - .7) < 1e-12);
  assert.equal(periodicLine(2700, width, 15), 2 * width);
});

test('pavement grade is stable across split gables and garden/courtyard and raised walls keep their access rules', () => {
  const terrain = { n: 2, heights: Float32Array.of(17, 25, 17, 25) };
  const main = building({ ring: Float32Array.of(2, 2, 18, 2, 18, 12, 2, 12),
    roofShape: ROOF.GABLED, roofDirection: 90, flags: BF.HAS_SHOPS });
  const tile = { size: 20, terrain, buildings: [main] };
  const graded = facade(tile);
  const { aSeedGrade, aFlags, aRoofline, aWallW } = graded.attrs;
  assert.equal(aSeedGrade.itemSize, 3);
  assert.equal(aSeedGrade.array.BYTES_PER_ELEMENT, 2);
  assert.equal(aRoofline.array.BYTES_PER_ELEMENT, 2);
  assert.equal((aRoofline.array[0] - 16384) * .02, 10);
  assert.deepEqual([...aSeedGrade.array.slice(1, 3)], [32548, 33188]);
  assert.ok(aWallW.array.filter(width => width === 16).length > 8, 'fixture should contain split long façades');
  for (let i = 0; i < aWallW.array.length; i++) {
    if (aWallW.array[i] !== 16 || graded.positions[i * 3 + 2] !== -2) continue;
    assert.deepEqual([...aSeedGrade.array.slice(i * 3 + 1, i * 3 + 3)], [32548, 33188]);
    assert.equal(aFlags.array[i], BF.HAS_SHOPS);
  }
  const courtyard = facade({ ...tile, buildings: [{ ...main, holes: [[4, 4, 4, 9, 10, 9, 10, 4]] }] });
  assert.ok(courtyard.attrs.aFlags.array.slice(-16).every(flag => (flag & NO_GROUND_ACCESS) !== 0));
  const raised = facade({ ...tile, buildings: [{ ...main, minHeight: 3 }] });
  assert.ok(raised.attrs.aFlags.array.every(flag => (flag & NO_GROUND_ACCESS) !== 0));
  const missing = facade({ buildings: [main] });
  assert.deepEqual([...missing.attrs.aSeedGrade.array.slice(1, 3)], [32768, 32768]);
});

test('regional facade variants consume classifier selections and constrain national tile fallbacks', () => {
  const select = (lon, lat, overrides) => {
    const [originX, originY] = project(0, lon, lat);
    const tile = { zone: 0, originX, originY, buildings: [building({ archetype: ARCH.DETACHED_HOUSE, ...overrides })] };
    return facade(tile).attrs.aAppearance.array[0];
  };
  const olhao = { style: STYLE.ALGARVE, roofShape: ROOF.FLAT, roofHeight: 0 };
  const terrace = profileRows.get(STYLE_VARIANTS['olhao-terrace']);
  assert.equal(select(-7.842, 37.027, olhao), terrace);
  assert.equal(select(-7.842, 37.027, { ...olhao, caop: { freguesia: 'Olhão', municipality: 'Olhão' } }), terrace);
  assert.notEqual(select(-7.842, 37.027, { ...olhao, caop: { freguesia: 'Quelfes', municipality: 'Olhão' } }), terrace);
  assert.notEqual(select(-7.842, 37.027, { ...olhao, roofShape: ROOF.GABLED }), terrace);
  assert.notEqual(select(-7.842, 37.027, { ...olhao, appearanceEra: '1990+' }), terrace);
  assert.equal(select(-7.842, 37.027, { ...olhao, roofShape: ROOF.GABLED, appearanceVariant: 'olhao-terrace' }), terrace);

  const wood = { style: STYLE.AVEIRO_NOUVEAU, material: MAT.WOOD };
  const palheiro = profileRows.get(STYLE_VARIANTS['costa-nova-palheiro']);
  assert.equal(select(-8.74954, 40.61258, wood), palheiro);
  assert.notEqual(select(-8.652, 40.641, wood), palheiro);
  assert.notEqual(select(-8.74954, 40.61258, { ...wood, caop: { municipality: 'Aveiro' } }), palheiro);

  const tileProfile = profileRows.get(STYLE_VARIANTS['porto-townhouse']);
  assert.equal(select(-7.786, 41.164, {}), tileProfile);
  assert.notEqual(select(-7.786, 41.164, { caop: { municipality: 'Lamego' } }), tileProfile);
});
