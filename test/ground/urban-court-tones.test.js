import assert from 'node:assert/strict';
import test from 'node:test';
import { LC } from '../../shared/enums.js';
import { enableUrbanCourtDetail, urbanOpenField } from '../../client/ground/urban-open.js';

const side = 256;
const encode = value => Math.round(value * 255);
const square = (west, south, east, north) => [west, south, east, south, east, north, west, north];
function fixture() {
  return {
    originX: 512, originY: 1024,
    buildings: [{ id: 12345, ring: square(20, 20, 80, 80),
      holes: [square(25, 30, 40, 60), square(50, 30, 70, 60)] }],
    areas: [], roads: [],
  };
}
const cover = { n: 128, cls: new Uint8Array(128 ** 2).fill(LC.RESIDENTIAL) };
const paint = tile => urbanOpenField(tile, cover, side, () => true, 1, encode);
const at = (data, x, y, channel = 0) => data[((side - 1 - y) * side + x) * 4 + channel];

test('urban lawn paint preserves the old atlas and consumes its optional high-tier metadata once', () => {
  const tile = fixture();
  const ordinary = paint(tile);
  for (const tier of ['low', 'medium']) {
    enableUrbanCourtDetail(tile, 'high');
    enableUrbanCourtDetail(tile, tier);
    assert.equal(paint(tile).tone, undefined);
  }
  for (const tier of ['high', 'ultra']) {
    enableUrbanCourtDetail(tile, tier);
    const active = paint(tile);
    assert.deepEqual(active.pixels, ordinary.pixels);
    assert.equal(active.tone.length, ordinary.pixels.length);
    assert.equal(paint(tile).tone, undefined);
  }
});

test('courtyard grain is stable within a ring and shade falls outside the north-facing wall', () => {
  const tile = fixture();
  enableUrbanCourtDetail(tile, 'high');
  const { tone } = paint(tile);
  assert.notEqual(at(tone, 32, 45), 0);
  assert.equal(at(tone, 32, 45), at(tone, 36, 45));
  assert.notEqual(at(tone, 32, 45), at(tone, 60, 45));
  assert.equal(at(tone, 32, 45, 2), 255);
  assert.equal(at(tone, 0, 45, 2), 0);
  assert.ok(at(tone, 48, 82, 1) > at(tone, 48, 87, 1));
  assert.equal(at(tone, 48, 17, 1), 0);
});
