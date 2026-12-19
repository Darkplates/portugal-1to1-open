import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { facadePaint } from '../../client/buildings/paint.js';
import { MAT, STYLE } from '../../shared/enums.js';
import { building } from './fixture.js';

const rgb = value => [value >> 16, (value >> 8) & 255, value & 255];
const srgbToLinear = x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
const linearBytes = value => rgb(value).map(c => Math.round(255 * srgbToLinear(c / 255)));
function hsv(value) {
  const [r, g, b] = rgb(value);
  const hi = Math.max(r, g, b), delta = hi - Math.min(r, g, b);
  const sector = hi === r ? (g - b) / delta : hi === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
  return { h: delta ? (60 * sector + 360) % 360 : 0, s: hi ? delta / hi : 0, v: hi / 255 };
}

test('CSS swatches map to limewash, oxide and render pigments', () => {
  for (const [source, raw, expected] of [
    ['yellow', 0xffff00, 0xe2c473], ['blue', 0x0000ff, 0x647e9c],
    ['red', 0xff0000, 0xa45b54], ['orange', 0xffa500, 0xcc9569],
    ['coral', 0xff7f50, 0xcf917e], ['fuchsia', 0xff00ff, 0xb77b94],
    ['magenta', 0xff00ff, 0xb77b94], ['pink', 0xffc0cb, 0xe1b4b3],
    ['aqua', 0x00ffff, 0x89b6af], ['cyan', 0x00ffff, 0x89b6af],
    ['lime', 0x00ff00, 0x9ca86e], ['green', 0x008000, 0x77865a],
    ['brown', 0xa52a2a, 0x916a57],
  ]) {
    assert.equal(facadePaint(raw), expected, source);
    assert.equal(facadePaint(raw, { source }), expected, source);
    assert.ok(hsv(expected).s <= .50 && hsv(expected).v <= .93, source);
  }
});

test('white-second paint uses the white component when provenance is available', () => {
  assert.equal(facadePaint(0x0000ff, { source: ' Blue ; White ' }), 0xffffff);
  assert.equal(facadePaint(0x0000ff, { source: 'blue;#fff' }), 0xffffff);
  assert.equal(facadePaint(0x0000ff, { id: 1530821071 }), 0xffffff);
  assert.equal(facadePaint(0x0000ff, { id: 1530821084 }), 0xffffff);
  assert.equal(facadePaint(0xc96b81, { id: -11793202 }), 0xffffff);
  assert.equal(facadePaint(0x0000ff, { id: 1530821071, source: 'blue' }), 0x647e9c);
  assert.equal(facadePaint(0xffff00, { id: 1530821071 }), 0xe2c473);
  assert.equal(facadePaint(0xffa500, { id: 262830633 }), facadePaint(0xffa500, { source: '#ffa500' }));
});

test('bounded hex paint retains hue through the shoulder and preserves plausible paint exactly', () => {
  for (const value of [0xffffff, 0x000000, 0xf5f5dc, 0xffffe0, 0xe0d9cc, 0xf9f8f6, 0x676767, 0xcfa780, 0xa39887]) {
    assert.equal(facadePaint(value), value);
  }
  for (const value of [0xffff00, 0xff4300, 0x00ffff, 0x0000ff, 0xffdd44, 0xba6e38, 0xdbbe39, 0x3e27ee, 0x70ff60, 0xfab9b5]) {
    for (const variant of [undefined, 'costa-nova-palheiro']) {
      const source = '#' + value.toString(16).padStart(6, '0');
      const after = hsv(facadePaint(value, { variant, source }));
      const difference = Math.abs(hsv(value).h - after.h);
      assert.ok(Math.min(difference, 360 - difference) <= 3, source);
      assert.ok(after.s <= (variant ? .70 : .50) && after.v <= .93, source);
    }
  }
  assert.equal(facadePaint(0xb34a54, { variant: 'costa-nova-palheiro' }), 0xb34a54);
  assert.notEqual(facadePaint(0xb34a54), 0xb34a54);
});

test('facade, legacy facade and far vertex paint use the same swatch', () => {
  const cases = [
    { style: STYLE.MINHO_GRANITE, facadeColor: 0xffff00, expected: 0xe2c473 },
    { style: STYLE.DEFAULT, facadeColor: 0xe0d9cc, expected: 0xe0d9cc },
    { style: STYLE.DEFAULT, facadeColor: 0xffffff, expected: 0xffffff },
    { style: STYLE.DEFAULT, facadeColor: 0x0000ff, id: 1530821071, expected: 0xffffff },
    { style: STYLE.AVEIRO_NOUVEAU, facadeColor: 0xb34a54, appearanceVariant: 'costa-nova-palheiro', expected: 0xb34a54 },
  ];
  for (const { expected, ...properties } of cases) {
    const seed = 0x00ffff00;
    const tile = { zone: 0, level: 0, size: 512, originX: 0, originY: 0,
      buildings: [building({ material: MAT.PLASTER, seed, ...properties })] };
    const bytes = linearBytes(expected);
    for (const detail of [1, 2]) {
      const facade = buildBuildings(tile, { detail, infillPlan: [] }).find(mesh => mesh.key === 'bld.facade');
      assert.deepEqual([...facade.attrs.aColor.array.subarray(0, 3)], bytes);
      assert.deepEqual([...facade.attrs.aLegacyPaint.array.subarray(0, 3)], bytes);
    }
    // This seed makes the existing far tone round back to the same bytes.
    const far = buildBuildings(tile, { detail: 0, infillPlan: [] }).find(mesh => mesh.key === 'bld.facade.far');
    assert.deepEqual([...far.colors.subarray(0, 3)], bytes);
  }
});

test('a white-secondary tag renders on plaster and retains an explicitly mapped ceramic finish', () => {
  for (const [material, expected] of [[MAT.GRANITE, MAT.PLASTER], [MAT.AZULEJO, MAT.AZULEJO]]) {
    const tile = { zone: 0, level: 0, size: 512, originX: 0, originY: 0, buildings: [
      building({ id: 1530821071, style: STYLE.MINHO_GRANITE, material, facadeColor: 0x0000ff }),
    ] };
    const facade = buildBuildings(tile, { detail: 1, infillPlan: [] }).find(mesh => mesh.key === 'bld.facade');
    assert.ok(facade.attrs.aFinish.array.every(value => value === expected));
    assert.ok(facade.attrs.aColor.array.every(value => value === 255));
  }
});
