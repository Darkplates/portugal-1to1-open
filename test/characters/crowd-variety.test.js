import assert from 'node:assert/strict';
import test from 'node:test';
import { garmentColors, OUTFITS, WARDROBES } from '../../client/characters/appearance.js';
import { appearanceWeights, regionalAppearance } from '../../client/characters/population.js';
import { crowdLook, EXTRA_SHAPE_STEPS, SHOE_SHIFT } from '../../client/life/appearance.js';

const clock = (month, day, hour, weekday) => ({ month, day, hour, weekday });
const rossio = { metro: 'lisboa', landmark: true };
const may = clock(5, 15, 17, 5), december = clock(12, 10, 12.5, 4);
const luma = rgb => .2126 * (rgb >> 16) + .7152 * (rgb >> 8 & 255) + .0722 * (rgb & 255);

test('seeded outfit families have distinct swatches and preserve the original defaults', () => {
  for (const [value, original] of [
    ...OUTFITS.map((look, outfit) => [{ outfit }, look]),
    ...Object.entries(WARDROBES).map(([wardrobe, look]) => [{ wardrobe }, look]),
  ]) {
    const { top, bottom, trim } = original;
    assert.deepEqual(garmentColors(value), { top, bottom, trim });
    const samples = Array.from({ length: 256 }, (_, seed) => garmentColors({ ...value, seed }));
    for (const [key, count] of [['top', 6], ['bottom', 4], ['trim', 3]]) {
      assert.ok(new Set(samples.map(sample => sample[key])).size >= count, original.name + ' ' + key);
    }
  }
});

test('2,000 seeds per setting give varied clothes and frame-aware hair', t => {
  const results = [];
  for (const [name, context] of [
    ['Rossio May', { ...rossio, clock: may }], ['Rossio December', { ...rossio, clock: december }],
    ['Batalha May', { landmark: true, clock: may }], ['interior', { interior: true, clock: may }],
    ['island wind', { zone: 4, wind: 12, clock: may }], ['harbour', { harbour: true, clock: clock(7, 9, 8, 4) }],
  ]) {
    const pairs = new Map(), shoes = new Set(), wards = new Map();
    let luminance = 0, shaved = 0, long = 0, feminine = 0, short = 0, masculine = 0, dresses = 0;
    for (let seed = 0; seed < 2000; seed++) {
      const a = regionalAppearance(seed, context), look = crowdLook(a);
      assert.ok(look.packedShape >= 16 && look.packedShape < 32);
      assert.equal(Math.floor(look.packedShape) + SHOE_SHIFT * EXTRA_SHAPE_STEPS * (look.packedShape % 1), look.shape);
      if (a.cold) assert.equal(look.shape & 4, 0, 'cool-weather wardrobe must cover the legs');
      const pair = look.top * 2 ** 24 + look.bottom;
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
      const wardrobe = a.wardrobe ?? a.outfit;
      wards.set(wardrobe, (wards.get(wardrobe) ?? 0) + 1);
      shoes.add(Math.floor(look.shape / SHOE_SHIFT) % 4);
      luminance += luma(look.top);
      if (a.hair === 0) {
        assert.ok(a.frame >= 10 && a.age >= 6);
        shaved++;
      }
      if (a.frame <= 6) { feminine++; long += Number(a.hair >= 4); }
      if (a.frame >= 10) { masculine++; short += Number(a.hair >= 1 && a.hair <= 3); }
      if (a.wardrobe === 'summer-dress' || a.wardrobe === 'summer-skirt') {
        assert.ok(a.frame <= 6);
        dresses++;
      }
    }
    const top3 = [...pairs.values()].sort((a, b) => b - a).slice(0, 3);
    const largest = top3[0] / 2000, combined = top3.reduce((a, b) => a + b) / 2000;
    assert.ok(shoes.size >= 3 && shaved <= 120 && long / feminine >= .7 && short / masculine >= .8);
    assert.ok(Math.max(...wards.values()) <= 700);
    if (name.startsWith('Rossio')) assert.ok(pairs.size >= 24 && largest <= .10 && combined <= .25);
    if (name === 'Rossio May') assert.ok(dresses > 0);
    results.push(luminance / 2000);
    t.diagnostic(`${name}: ${pairs.size} pairs, ${(largest * 100).toFixed(2)}% largest, ${(combined * 100).toFixed(2)}% top 3, ${(luminance / 2000).toFixed(2)} mean luma; ${shoes.size} shoes`);
  }
  assert.ok(results[1] <= .85 * results[0]);
});

test('wardrobe probabilities remain at or below 35% across sport, work and weather contexts', () => {
  for (const month of [1, 5, 7, 11]) for (const hour of [3, 8, 13, 17, 21]) {
    for (const metro of [undefined, 'lisboa', 'porto']) for (const zone of [0, 1, 4]) {
      for (const wetness of [0, .6]) for (const harbour of [false, true]) {
        const weights = Object.values(appearanceWeights({ clock: clock(month, 10, hour, 4), metro, zone, wetness, harbour }));
        assert.ok(Math.max(...weights) <= .35 * weights.reduce((sum, weight) => sum + weight, 0));
      }
    }
  }
});
