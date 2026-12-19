import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { roofHSV, roofPaint } from '../../client/buildings/paint.js';
import { classifyBuilding } from '../../shared/archetypes.js';
import { ROOF, STYLE } from '../../shared/enums.js';
import { building } from './fixture.js';

const pitched = { pitched: true, style: STYLE.LISBOA_BAIXA_CHIADO, seed: 217 };
const flat = { ...pitched, pitched: false };
const tags = source => classifyBuilding({
  id: 2, tags: { building: 'yes', 'roof:colour': source },
  rings: [[[0, 0], [10, 0], [10, 12], [0, 12]]], area: 120, perimeter: 44, centroid: [5, 6],
}, { zone: 0, lat: 38.71, lon: -9.14 }).roofColor;

test('named and hex clay colours use a muted tile range on pitched roofs and concrete on flat roofs', () => {
  for (const source of ['red', 'orange', '#f56f42', '#bf5d24', '#a84836', '#fc0d08']) {
    const input = tags(source);
    assert.ok(input >= 0);
    const { h, s, v } = roofHSV(roofPaint(input, pitched));
    assert.ok(h >= 10 && h <= 28 && s >= .45 && !(s > .75 && v > .6), source);
    assert.ok(roofHSV(roofPaint(input, flat)).s <= .32, source);
  }
  for (const source of ['blue', 'magenta', 'black', '#07d8fe']) {
    const input = tags(source);
    assert.ok(input >= 0);
    const { s, v } = roofHSV(roofPaint(input, pitched));
    assert.ok(s <= .3 && v >= .25 && v <= .55, source);
    assert.ok(roofHSV(roofPaint(input, flat)).s <= .32, source);
  }
});

test('credible explicit paint has zero colour distance and absent colours pass through', () => {
  for (const color of [0x9c5e45, 0x99624d, 0x565e68, 0x687078, 0x808080, 0xffffff]) {
    assert.equal(roofPaint(color, pitched), color);
  }
  for (const color of [0xbdb9ae, 0x45484b, 0x8c897e, 0x000000]) assert.equal(roofPaint(color, flat), color);
  assert.equal(roofPaint(-1, flat), -1);
});

test('common vivid orange yields stable, regional building-scale variation', () => {
  const warm = style => Array.from({ length: 64 }, (_, seed) =>
    roofPaint(0xf56f42, { ...pitched, style, seed }));
  const lisbon = warm(STYLE.LISBOA_BAIXA_CHIADO);
  const porto = warm(STYLE.PORTO_HISTORIC);
  assert.ok(new Set(lisbon).size >= 60);
  assert.deepEqual(lisbon, warm(STYLE.LISBOA_BAIXA_CHIADO));
  assert.notDeepEqual(lisbon, porto);
  assert.ok(porto.every(color => roofHSV(color).h >= 10 && roofHSV(color).h <= 28));
});

test('the builder uses guarded explicit colours in roof and eave meshes with the relevant pitch', () => {
  const rgb = 0xff00ff;
  for (const shape of [ROOF.HIPPED, ROOF.FLAT]) {
    const record = building({ roofShape: shape, roofColor: rgb,
      roofHeight: shape === ROOF.FLAT ? 0 : 3, seed: 217 });
    const tile = { zone: 0, level: 0, size: 512, originX: 0, originY: 0, buildings: [record] };
    const opts = { detail: 2, infillPlan: [] };
    const color = roofPaint(rgb, shape === ROOF.FLAT ? flat : pitched);
    const sameColor = { ...tile, buildings: [{ ...record, roofColor: color }] };
    const implied = { ...tile, buildings: [{ ...record, roofColor: -1 }] };
    const rendered = buildBuildings(tile, opts);
    assert.deepEqual(rendered, buildBuildings(sameColor, opts));
    assert.notDeepEqual(rendered, buildBuildings(implied, opts));
  }
});
