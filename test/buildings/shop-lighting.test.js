import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { BF, PT } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { FOOD_VENUE_FINISH, foodVenueMatcher } from '../../client/buildings/food-venues.js';
import { localTimeToUtc } from '../../client/engine/solar.js';
import { auditThree, describeProgram } from '../../client/render/program-audit.mjs';
import { building } from './fixture.js';

const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'three') return { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true };
  return next(specifier, context);
} });
const { createBuildingMaterials } = await import('../../client/buildings/materials.js').finally(() => hooks.deregister());

const fract = x => x - Math.floor(x);
const mix = (a, b, t) => a + (b - a) * t;
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// CPU reference for the fully resolved storefront (inside the aperture and away from edges).
function shopAt(hour, variation, { hotel = false, food = false } = {}) {
  const late = hotel || fract(8 * variation) < bldShopLateShare;
  const schedule = food && !hotel ? [bldShopFoodStart, bldShopFoodEnd] :
    late ? [bldShopHotelStart, bldShopHotelEnd] : [bldShopRetailStart, bldShopRetailEnd];
  if (food && !hotel && hour < 8.5) hour += 24;
  const close = mix(...schedule, fract(5 * variation));
  const open = smoothstep(8.5, 9, hour) * (1 - smoothstep(close - 0.12, close + 0.12, hour));
  const closedType = fract(17 * variation);
  return {
    open,
    shutter: closedType >= 0.22 && closedType < 0.59 ? 1 - open : 0,
    light: mix(closedType < 0.22 ? 0.2 : 0, 1, open),
  };
}

const { shader: { fragmentShader } } = describeProgram(createBuildingMaterials({ THREE: auditThree })['bld.facade']);
const { bldShopLateShare, bldShopRetailStart, bldShopRetailEnd, bldShopHotelStart, bldShopHotelEnd,
  bldShopFoodStart, bldShopFoodEnd } = Object.fromEntries(
  Array.from(fragmentShader.matchAll(/const float (bldShop\w+) = ([\d.]+);/g), ([, name, value]) => [name, Number(value)]));
const shopInterior = fragmentShader.match(/vec3 bldShopInterior\([\s\S]*?\n\}/)?.[0] ?? '';
const { shelfPitch, shelfHalfWidth, shelfHalfHeight, lowerShelf, upperShelf, shelfShade,
  counterPitch, counterHalfWidth, counterHalfHeight, counterOffset, counterShade } = Object.fromEntries(
  Array.from(shopInterior.matchAll(/const float (\w+) = ([\d.]+);/g), ([, name, value]) => [name, Number(value)]));

// Enumerate the boxes from the shader's metric pitches and dimensions at zero pixel footprint.
function interiorElements(width, variation) {
  const shelves = [lowerShelf, upperShelf].flatMap(y =>
    Array.from({ length: Math.ceil(width / shelfPitch) }, (_, index) => ({
      x: (index + 0.5) * shelfPitch, y, halfWidth: shelfHalfWidth, halfHeight: shelfHalfHeight, shade: shelfShade,
    })).filter(shelf => shelf.x - shelf.halfWidth < width));
  const count = Math.max(1, Math.floor(width / counterPitch));
  const first = 0.5 * (width - (count - 1) * counterPitch) + counterOffset * (variation - 0.5);
  const counters = Array.from({ length: count }, (_, index) => ({
    x: first + index * counterPitch, y: counterHalfHeight,
    halfWidth: counterHalfWidth, halfHeight: counterHalfHeight, shade: counterShade,
  }));
  return [...shelves, ...counters];
}

function interiorAt(x, y, height, variation, elements, food = false) {
  const shade = Math.max(0, ...elements.filter(element =>
    Math.abs(x - element.x) <= element.halfWidth && Math.abs(y - element.y) <= element.halfHeight)
    .map(element => element.shade));
  const light = mix(0.25, 1, smoothstep(0.04, 0.94, y / height)) * (1 - shade);
  const temperature = smoothstep(0.37, 0.72, fract(11 * variation));
  const power = food ? mix(0.15, 0.26, fract(13 * variation)) : mix(0.24, 0.41, fract(13 * variation));
  const lamps = food ? [mix(1, 0.98, temperature), mix(0.43, 0.51, temperature), mix(0.14, 0.23, temperature)] :
    [mix(1, 0.92, temperature), mix(0.52, 0.84, temperature), mix(0.25, 0.72, temperature)];
  return lamps
    .map(channel => channel * power * light);
}

test('wider shop openings hold more distinct silhouettes of fixed metric size', () => {
  assert.match(fragmentShader, /bldShopInterior\(metres, openingSpan \* baySize, footprint, randomness, food\)/);
  assert.ok(lowerShelf - shelfHalfHeight > 2 * counterHalfHeight, 'shelves must clear the counters');
  assert.ok(shelfPitch > 2 * shelfHalfWidth, 'shelf sections must have gaps');
  assert.ok(counterPitch > 2 * counterHalfWidth, 'counters must have gaps');
  for (const variation of [0.07, 0.28, 0.59, 0.97]) {
    const narrow = interiorElements(1.5, variation);
    const wide = interiorElements(4.5, variation);
    assert.ok(narrow.length >= 3 && wide.length > narrow.length);
    for (const element of [...narrow, ...wide]) assert.ok(2 * element.halfWidth <= 1.6);
  }
});

test('shop lighting is brighter near the ceiling and displays shade it gently', () => {
  const height = 2.8;
  for (const variation of [0.07, 0.28, 0.59, 0.97]) {
    const elements = interiorElements(1.5, variation);
    const red = (x, y) => interiorAt(x, y, height, variation, elements)[0];
    assert.ok(red(0.02, 0.88 * height) > 3 * red(0.02, 0.09 * height));
    for (const element of elements) {
      const ratio = red(element.x, element.y) / red(0.02, element.y);
      assert.ok(ratio >= 0.75 && ratio <= 0.90, `silhouette retains ${ratio} of the unshaded light`);
    }
  }
  const warm = interiorAt(0, 0.95 * height, height, 0.01, []);
  const cool = interiorAt(0, 0.95 * height, height, 0.075, []);
  assert.ok(warm[2] / warm[0] < 0.30 && cool[2] / cool[0] > 0.75);
  assert.ok(cool[0] > 1.35 * warm[0] && cool[0] <= 0.41);
});

test('retail closes by blue hour and mapped food venues close across midnight', t => {
  const variations = Array.from({ length: 10_000 }, (_, i) => (i + 0.5) / 10_000);
  const summarize = (hour, venue) => {
    const shops = variations.map(variation => shopAt(hour, variation, venue));
    const share = predicate => shops.filter(predicate).length / shops.length;
    return { open: share(s => s.open >= 0.99), dark: share(s => !s.light && !s.shutter),
      shutter: share(s => s.shutter >= 0.99), dim: share(s => s.open === 0 && s.light > 0) };
  };
  assert.deepEqual(summarize(17), { open: 1, dark: 0, shutter: 0, dim: 0 });
  const blue = summarize(21.6), night = summarize(23), midnight = summarize(0);
  const hotel = summarize(21.6, { hotel: true });
  assert.ok(blue.open >= 0.025 && blue.open <= 0.04);
  assert.ok(night.open <= 0.04 && night.dark >= 0.35 && night.dark <= 0.42);
  assert.ok(night.shutter >= 0.33 && night.shutter <= 0.39 && night.dim >= 0.20 && night.dim <= 0.23);
  assert.equal(midnight.open, 0);
  assert.deepEqual(summarize(4), midnight);
  assert.ok(hotel.open >= 0.93);
  assert.deepEqual(summarize(23, { hotel: true, food: true }), summarize(23, { hotel: true }));
  const food = { food: true };
  const foodMidnight = summarize(0, food);
  assert.equal(summarize(22.5, food).open, 1);
  assert.ok(foodMidnight.open >= 0.43 && foodMidnight.open <= 0.53, 'per-bay closing spread');
  assert.equal(summarize(1.25, food).open, 0);
  assert.equal(summarize(8, food).open, 0);
  assert.equal(summarize(9, food).open, 1);
  for (const variation of [0.07, 0.28, 0.59, 0.97]) {
    assert.ok(Math.abs(shopAt(23.999, variation, food).open - shopAt(0, variation, food).open) <= 0.007);
    const retail = interiorAt(0, 2.7, 2.8, variation, []);
    const cafe = interiorAt(0, 2.7, 2.8, variation, [], true);
    assert.ok(cafe.every((channel, i) => channel < retail[i]));
    assert.ok(cafe[2] / cafe[0] < retail[2] / retail[0]);
  }
  t.diagnostic(JSON.stringify({ blue, night, midnight, hotel, foodMidnight }));
});

test('a tile uses food point containment and a three-metre footprint halo for the late schedule', () => {
  const data = [
    { id: 1, x: -8, dx: 4, dy: 5, kind: PT.POI_FOOD, attr: 2, food: true },
    { id: 2, x: 32, dx: 4, dy: 5, kind: PT.POI_SHOP, food: false },
    { id: 3, x: 72, dx: 18, dy: 5, kind: PT.POI_FOOD, food: true },
    { id: 4, x: 112, dx: 22, dy: 5, kind: PT.POI_FOOD, food: false },
    { id: 5, x: 152, dx: 18.5, dy: 12.5, kind: PT.POI_FOOD, food: false }, // Outside the corner's radial halo.
    { id: 6, x: 192, dx: -3, dy: 5, kind: PT.POI_FOOD, food: true }, // Exactly three metres away.
  ];
  const tile = { zone: 0, level: 0, buildings: data.map(({ id, x }) => building({
    id, seed: id * 256, flags: BF.HAS_SHOPS, ring: Float32Array.of(x, 0, x + 16, 0, x + 16, 10, x, 10),
  })), points: data.map(({ kind, x, dx, dy, attr }) => ({ kind, x: x + dx, y: dy, attr })) };
  const opts = { detail: 1, infillPlan: [] };
  const base = buildBuildings({ ...tile, points: [] }, opts);
  const meshes = buildBuildings(tile, opts);
  const facade = meshes.find(mesh => mesh.key === 'bld.facade');
  const { aSeedGrade, aAppearance } = facade.attrs;
  const counts = new Map();
  for (let i = 0; i < aSeedGrade.array.length / 3; i++) {
    const id = aSeedGrade.array[i * 3];
    const marked = (aAppearance.array[i * 4 + 1] & FOOD_VENUE_FINISH) !== 0;
    assert.equal(marked, data[id - 1].food, `building ${id}`);
    counts.set(id, (counts.get(id) ?? 0) + 1);
    const { open, light } = shopAt(22.5, 0.04, { food: marked });
    assert.equal(open, marked ? 1 : 0);
    assert.equal(light, marked ? 1 : 0);
    aAppearance.array[i * 4 + 1] &= ~FOOD_VENUE_FINISH;
  }
  assert.equal(counts.size, data.length);
  assert.deepEqual(meshes, base, 'the finish bit is the only worker payload change');
  assert.ok(tile.buildings.every(building => building.flags === BF.HAS_SHOPS));
  assert.deepEqual(buildBuildings({ ...tile, level: 1 }, opts),
    buildBuildings({ ...tile, level: 1, points: [] }, opts));
  assert.match(fragmentShader, new RegExp(`bool food = !hotel && \\(finish & ${FOOD_VENUE_FINISH}\\) != 0;`));
  assert.match(fragmentShader, /bldShopOpen\(randomness, hotel, food\)/);
  assert.match(fragmentShader, /bldShopMean\(hotel, food\)/);
});

test('the halo follows concave and courtyard walls and ignores non-finite points', () => {
  const outer = [[0, 0], [24, 0], [24, 24], [16, 24], [16, 16], [8, 16], [8, 24], [0, 24]];
  const courtyard = [[6, 3], [6, 13], [18, 13], [18, 3]];
  const matches = (x, y) => foodVenueMatcher([{ kind: PT.POI_FOOD, x, y }])?.(outer, [courtyard]) ?? false;
  assert.ok(matches(12, 14), 'inside the building');
  assert.ok(matches(12, 11), 'within 2 m of the courtyard facade');
  assert.ok(matches(12, 18), 'within 2 m of the concave facade');
  assert.equal(matches(12, 8), false, 'deep inside the courtyard');
  assert.equal(matches(12, 22), false, 'away from the concave facade');
  assert.equal(matches(NaN, 0), false);
});

test('the facade reads the live civil clock as a uniform through time changes and teleports', () => {
  const instant = localTimeToUtc('2026-06-21', 21.6, 'Europe/Lisbon');
  const ctx = { THREE: auditThree, settings: { date: new Date(instant) }, uniforms: { uNight: { value: 1 } } };
  const facade = createBuildingMaterials(ctx)['bld.facade'];
  const { signature, shader } = describeProgram(facade);
  const hour = shader.uniforms.uBldHour;
  assert.equal(hour.value, 21.6);
  ctx.player = { zone: 4 };
  assert.equal(hour.value, 20.6);
  ctx.player.zone = 1;
  assert.equal(hour.value, 21.6);
  ctx.settings.date.setTime(instant + 84 * 60_000);
  assert.equal(hour.value, 23);
  ctx.settings.date = new Date(localTimeToUtc('2026-12-21', 16, 'Europe/Lisbon'));
  assert.equal(hour.value, 16);
  ctx.settings.date = new Date(NaN);
  assert.equal(hour.value, 17);
  assert.equal(describeProgram(facade).signature, signature);
});
