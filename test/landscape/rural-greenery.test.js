import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, ROAD, RF, ZONE } from '../../shared/enums.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { greeneryFeatures, greeneryFade, greeneryTile, planGreenery, PLANT as P, GREENERY_QUALITY } from '../../client/landscape/greenery.js';
import { GREENERY_MESHES, GREENERY_TRIANGLES, greeneryInstance } from '../../client/landscape/greenery-mesh.js';
import { countryRoad, LEONTE, ruralFlowers } from '../../client/landscape/rural-greenery.js';

const MAY = 140 / 365, JUNE = 171 / 365, AUGUST = 222 / 365;
const rectangle = (x, y, u, v) => Float32Array.of(x, y, u, y, u, v, x, v);
const rootDistance = (p, eye) => Math.hypot(p.e - eye.e, p.n - eye.n);
const lcFor = ({ biome }) => biome === BIOME.BEIRAS ? LC.SCRUB : LC.GRASS;

function fixture(options = {}) {
  const {
    biome = BIOME.MINHO, zone = ZONE.MAINLAND, originX = 0, originY = 0, elevation = 100,
    lc = lcFor({ biome }), cover = COVER.GRASS, roads = [], areas = [], groups = [],
  } = options;
  const terrain = { n: 2, heights: new Float32Array(4).fill(elevation) };
  const features = greeneryFeatures({ zone, roads, areas });
  return { entry: greeneryTile({ zone, originX, originY, size: 128, level: 0, biome, side: 1,
    mask: Uint8Array.of(lc, cover, 0, 0), groups, greenery: features }, { terrain }, 0, 10),
  eye: { zone, e: originX + 64, n: originY + 64, h: elevation + 1.85 } };
}

test('Leonte gains a low, continuous near sward while approved pastures and parks keep the prior plan', () => {
  const { entry, eye } = fixture({ originX: LEONTE.e - 64, originY: LEONTE.n - 64, elevation: 864 });
  const result = planGreenery([entry], eye, 'high', JUNE);
  assert.deepEqual(result, planGreenery([entry], eye, 'high', JUNE));
  const near = result[4].filter(p => rootDistance(p, eye) < 10 && greeneryFade(Math.sqrt(p.distance2), p.reach) > .25);
  assert.ok(near.length > 4.5 * Math.PI * 10 ** 2, near.length + ' near carpet roots');
  assert.ok(near.every(p => p.kind === P.LEONTE_GRASS && p.height < .30 && p.width > .55));
  assert.ok(result[5].some(p => p.kind === P.CROWN_DAISY) && result[5].some(p => p.kind === P.UMBEL) &&
    result[5].some(p => p.kind === P.BUGLOSS));
  assert.equal(planGreenery([entry], { ...eye, h: 1060 }, 'high', JUNE)[4].length, 0);
  assert.ok(planGreenery([entry], eye, 'low', JUNE)[4].length < near.length);
  for (const options of [{ biome: BIOME.AZORES, zone: ZONE.AZORES_E }, { lc: LC.PARK }]) {
    const { entry: approved, eye: point } = fixture(options);
    assert.deepEqual(planGreenery([approved], point, 'high', JUNE), planGreenery([approved], point, 'high', JUNE, { rural: false }));
  }
});

test('rural flowers follow mapped shoulders and field edges and yield to summer dry grass in the south', () => {
  const road = { cls: ROAD.TRACK, width: 3, pts: [0, 58, 128, 58] };
  const field = { cls: AREA.FARMLAND, rings: [rectangle(12, 72, 114, 94)] };
  const { entry, eye } = fixture({ biome: BIOME.ALENTEJO, roads: [road], areas: [field] });
  const spring = planGreenery([entry], eye, 'high', MAY), summer = planGreenery([entry], eye, 'high', AUGUST);
  const classification = new Set(spring[5].map(p => p.kind));
  assert.ok(classification.size >= 3);
  assert.ok(spring[5].every(p => Math.abs(p.n - 58) >= 1.89 && !(p.e > 12 && p.e < 114 && p.n > 72 && p.n < 94)));
  assert.equal(summer[5].length, 0);
  assert.ok(summer[0].some(p => p.kind === P.DRY && Math.abs(p.n - 58) < 4.1));
  assert.equal(planGreenery([entry], eye, 'high', MAY, { rural: false })[5].length, 0);
  for (const patch of [.12, .43, .60, .85]) {
    assert.ok(ruralFlowers({ biome: BIOME.ALENTEJO, season: MAY, patch, seed: .5, bank: true }).flowers > 0);
  }
  assert.equal(countryRoad(ROAD.MOTORWAY), false);
  assert.equal(countryRoad(ROAD.TRACK), true);
  const tunnel = fixture({ biome: BIOME.ALENTEJO, roads: [{ ...road, flags: RF.TUNNEL }] });
  assert.equal(planGreenery([tunnel.entry], tunnel.eye, 'high', MAY)[5].length, 0);
});

test('north and south wall vegetation follows actual low wall transforms and leaves tall walls clear', () => {
  const wall = (x, y, height, mat = 1) => [x, 100, -y, 0, 24, height, .55, mat, .44, 0];
  const plains = [40, 64, 88].flatMap(x => [49, 56, 68, 76].flatMap(y => wall(x, y, .95)));
  const tall = wall(64, 84, 3.2);
  const groups = [{ model: 0, values: Float32Array.from([...plains, ...tall]) }];
  const north = fixture({ biome: BIOME.BEIRAS, groups });
  const southern = fixture({ biome: BIOME.ALGARVE, groups });
  const wet = planGreenery([north.entry], north.eye, 'high', JUNE);
  const dry = planGreenery([southern.entry], southern.eye, 'high', AUGUST);
  assert.ok(wet[4].some(p => p.wall && p.kind === P.MOSS));
  assert.ok(wet[6].some(p => p.kind === P.IVY) && wet[6].some(p => p.kind === P.BRAMBLE));
  assert.ok(wet[6].filter(p => p.wall).every(p => p.h > 100.3 && p.h + p.height < 101.3 && Math.abs(p.n - 84) > 3));
  assert.ok(dry[7].some(p => p.kind === P.PRICKLY_PEAR) && dry[7].some(p => p.kind === P.AGAVE));
  assert.ok(dry[7].length < wet[4].length + wet[6].length && dry[7].every(p => p.h < 100));
  assert.equal(wet[7].length, 0);
  assert.equal(dry[6].length, 0);
  for (const [i, group] of wet.entries()) {
    assert.ok(group.length <= GREENERY_QUALITY.high.limits[i]);
    assert.ok(GREENERY_TRIANGLES[i] > 0);
  }
  const opuntia = dry[7].find(p => p.kind === P.PRICKLY_PEAR);
  const matrix = greeneryInstance(opuntia, southern.eye).matrix;
  assert.notEqual(matrix[0], matrix[10]);
  assert.ok(Array.from({ length: GREENERY_MESHES[7].length / 10 }, (_, i) => GREENERY_MESHES[7][i * 10 + 9]).includes(61));
});

