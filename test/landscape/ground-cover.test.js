import assert from 'node:assert/strict';
import test from 'node:test';
import { LC } from '../../shared/enums.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { COVER_FAMILY, GROUND_COVER_MESHES, GROUND_COVER_QUALITY, GROUND_COVER_REFRESH, GROUND_COVER_TRIANGLES,
  coverDryness, coverMix, groundCoverEnabled, groundCoverMatrix, planGroundCover, shrubSpecies, SHRUB }
  from '../../client/landscape/ground-cover.js';

const JUNE = 171 / 365, APRIL = 105 / 365;
const eye = { zone: 0, e: 256, n: 256, h: 101.7 };

function flatTile({ lc = LC.GRASS, cover = COVER.GRASS, biome = BIOME.ALENTEJO, hard = () => false, height = 100 } = {}) {
  return {
    zone: 0, originX: 0, originY: 0, size: 512, biome,
    coverAt: () => [lc, cover],
    sample: (x, y, gradient) => { if (gradient) { gradient[0] = 0; gradient[1] = 0; } return height; },
    hardNear: hard,
  };
}
const count = groups => groups.reduce((n, g) => n + g.length, 0);

test('ground cover is a High and Ultra layer with a global off switch', () => {
  assert.equal(groundCoverEnabled('low'), false);
  assert.equal(groundCoverEnabled('medium'), false);
  assert.equal(groundCoverEnabled('high'), true);
  assert.equal(groundCoverEnabled('ultra'), true);
  globalThis.PORTUGAL_GROUND_COVER = 0;
  try {
    assert.equal(groundCoverEnabled('high'), false);
    assert.equal(groundCoverEnabled('ultra'), false);
  } finally { delete globalThis.PORTUGAL_GROUND_COVER; }
});

test('ground cover meshes are compact, finite and sized to unit scale', () => {
  assert.deepEqual(GROUND_COVER_TRIANGLES.length, Object.keys(COVER_FAMILY).length);
  for (const [family, mesh] of GROUND_COVER_MESHES.entries()) {
    assert.equal(mesh.length % 30, 0);
    assert.ok(GROUND_COVER_TRIANGLES[family] <= 400, `family ${family} has ${GROUND_COVER_TRIANGLES[family]} triangles`);
    for (let i = 0; i < mesh.length; i += 10) {
      for (let k = 0; k < 10; k++) assert.ok(Number.isFinite(mesh[i + k]));
      assert.ok(Math.abs(mesh[i]) < 1.3 && Math.abs(mesh[i + 2]) < 1.3 && mesh[i + 1] < 1.4 && mesh[i + 1] > -0.8);
      assert.ok(Math.abs(Math.hypot(mesh[i + 3], mesh[i + 4], mesh[i + 5]) - 1) < 1e-3);
    }
  }
  // Grass and shrub normals lean to the sky so both faces of a blade are lit.
  const tussock = GROUND_COVER_MESHES[COVER_FAMILY.TUSSOCK];
  for (let i = 0; i < tussock.length; i += 10) assert.ok(tussock[i + 4] > 0.8);
});

test('cover mix follows the landcover: grass, scrub, rock and woodland differ; towns get nothing', () => {
  const grass = coverMix(LC.GRASS, COVER.GRASS, BIOME.ALENTEJO, 200, 0);
  const scrub = coverMix(LC.SCRUB, COVER.SCRUB, BIOME.ALENTEJO, 200, 0);
  const rock = coverMix(LC.ROCK, COVER.ROCK, BIOME.BEIRAS, 1700, 0.3);
  const forest = coverMix(LC.FOREST_CONIFER, COVER.PINE, BIOME.BEIRAS, 400, 0);
  assert.ok(grass[COVER_FAMILY.TUSSOCK] > scrub[COVER_FAMILY.TUSSOCK]);
  assert.ok(scrub[COVER_FAMILY.SHRUB] > grass[COVER_FAMILY.SHRUB]);
  assert.ok(rock[COVER_FAMILY.STONE] > grass[COVER_FAMILY.STONE]);
  assert.ok(forest[COVER_FAMILY.BRANCH] > 0 && grass[COVER_FAMILY.BRANCH] === 0);
  assert.equal(coverMix(LC.BUILTUP, COVER.NONE, BIOME.ALENTEJO, 200, 0), null);
  assert.equal(coverMix(LC.FARMLAND, COVER.WHEAT, BIOME.ALENTEJO, 200, 0), null);
  assert.equal(coverMix(LC.DEFAULT, COVER.NONE, BIOME.ALENTEJO, 200, 0), null);
});

test('regional shrubs: heather and broom on the uplands, cistus and lentisk in the south', () => {
  const upland = new Set(), south = new Set();
  for (let i = 0; i < 50; i++) {
    upland.add(shrubSpecies(BIOME.BEIRAS, 1800, COVER.SCRUB, i / 50));
    south.add(shrubSpecies(BIOME.ALENTEJO, 200, COVER.SCRUB, i / 50));
  }
  assert.ok(upland.has(SHRUB.HEATHER) && upland.has(SHRUB.BROOM) && !upland.has(SHRUB.CISTUS));
  assert.ok(south.has(SHRUB.CISTUS) && south.has(SHRUB.LENTISK) && !south.has(SHRUB.HEATHER));
});

test('summer drought cures southern grass but leaves the Minho green', () => {
  assert.ok(coverDryness(BIOME.ALENTEJO, JUNE) > 0.7);
  assert.ok(coverDryness(BIOME.ALENTEJO, APRIL) < 0.05);
  assert.ok(coverDryness(BIOME.MINHO, JUNE) < 0.3);
});

test('planning is deterministic, bounded by reach and caps, and clears hard surfaces', () => {
  const tile = flatTile();
  const a = planGroundCover([tile], eye, 'high', JUNE);
  const b = planGroundCover([tile], { ...eye }, 'high', JUNE);
  assert.deepEqual(a.map(g => g.map(s => s.hash)), b.map(g => g.map(s => s.hash)));
  assert.ok(a[COVER_FAMILY.TUSSOCK].length > 500);
  assert.ok(a[COVER_FAMILY.STONE].length > 20);
  const { reach, limits } = GROUND_COVER_QUALITY.high;
  for (const [family, group] of a.entries()) {
    assert.ok(group.length <= limits[family]);
    for (const site of group) {
      assert.ok(Math.sqrt(site.distance2) < reach + GROUND_COVER_REFRESH);
      assert.ok(site.reach <= reach);
      for (const v of site.pigment) assert.ok(v > 0 && v < 1);
    }
  }
  assert.equal(count(planGroundCover([flatTile({ hard: () => true })], eye, 'high', JUNE)), 0);
  assert.equal(count(planGroundCover([flatTile({ lc: LC.BUILTUP, cover: COVER.NONE })], eye, 'high', JUNE)), 0);
  assert.equal(count(planGroundCover([{ ...tile, zone: 1 }], eye, 'high', JUNE)), 0);
  const ultra = planGroundCover([tile], eye, 'ultra', JUNE);
  assert.ok(count(ultra) > count(a));
});

test('a saturated cap fades every kept site before the first dropped one comes into range', () => {
  const groups = planGroundCover([flatTile({ cover: COVER.ROCK, lc: LC.ROCK, biome: BIOME.BEIRAS, height: 1800 })],
    { ...eye, h: 1801.7 }, 'high', JUNE);
  for (const group of groups) {
    if (!group.length) continue;
    const far = Math.sqrt(group.at(-1).distance2);
    for (const site of group) assert.ok(site.reach <= Math.max(far, GROUND_COVER_QUALITY.high.reach));
  }
});

test('instances stand upright, stones follow the slope and sit partly below ground', () => {
  const anchor = { e: 100, n: 200 };
  const plant = groundCoverMatrix({ e: 103, n: 196, h: 50, yaw: 0.7, sx: 0.5, sy: 0.6, sz: 0.5 }, anchor);
  assert.deepEqual(plant.slice(12), [3, 50, 4, 1]);
  assert.ok(Math.abs(plant[4]) < 1e-9 && Math.abs(plant[6]) < 1e-9 && Math.abs(plant[5] - 0.6) < 1e-9);
  const stone = groundCoverMatrix({ e: 100, n: 200, h: 10, yaw: 0, sx: 1, sy: 1, sz: 1, tilt: [0.5, 0] }, anchor);
  assert.ok(stone[4] < -0.3);
  const groups = planGroundCover([flatTile({ cover: COVER.ROCK, lc: LC.ROCK })], eye, 'high', JUNE);
  for (const site of groups[COVER_FAMILY.STONE]) assert.ok(site.h < 100);
});
