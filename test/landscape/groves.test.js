import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { MODEL } from '../../client/landscape/build.js';
import { CROWN } from '../../client/landscape/canopy.js';
import { createWoodlandModels, modelData, woodlandModel } from '../../client/landscape/models.js';
import { planScatter, QUALITY, WOODLAND_LOD } from '../../client/landscape/plugin.js';
import { THREE } from './scatter-scene.mjs';

const observer = { zone: 0, e: 0, n: 0, h: 2 };
const group = (model, cover, count = 1) => ({ model, values: Float32Array.from(
  Array.from({ length: count }, (_, i) => [3 + i * 1.4, 0, -4, 0, 5, 4, 5, cover, 0.2, 0]).flat()) });
const tile = (biome, ...groups) => ({ ...observer, originX: 0, originY: 0, size: 512, biome, groups });

test('evergreen stems require matching cover and never promote an aerial crown or a Fanal til', () => {
  assert.equal(woodlandModel(MODEL.ORCHARD, COVER.OLIVE), 'olive');
  assert.equal(woodlandModel(MODEL.OLIVE_HEDGE, COVER.OLIVE_HEDGE), 'hedge');
  assert.equal(woodlandModel(MODEL.TALL_TREE, COVER.LAUREL), 'laurel');
  assert.equal(woodlandModel(MODEL.TALL_TREE, COVER.HUMID_FOREST), 'mixed');
  assert.equal(woodlandModel(MODEL.TIL, COVER.LAUREL), undefined);
  assert.equal(woodlandModel(MODEL.CANOPY, CROWN.LAUREL), undefined);
  assert.equal(woodlandModel(MODEL.ORCHARD, COVER.PEAR), undefined);
  assert.equal(woodlandModel(MODEL.OLIVE_HEDGE, COVER.OLIVE), undefined);
});

test('grove batches share the near triangle allowance and carry evergreen atlas cards', () => {
  const models = createWoodlandModels({ THREE }, { value: 10 });
  const catalogue = modelData();
  try {
    for (const [model, cover, key] of [[MODEL.ORCHARD, COVER.OLIVE, 'olive'],
      [MODEL.OLIVE_HEDGE, COVER.OLIVE_HEDGE, 'hedge'], [MODEL.TALL_TREE, COVER.LAUREL, 'laurel']]) {
      const { tris, geometry, material, species } = models.get(key);
      const attrs = geometry.attributes;
      assert.equal(attrs.aTreeSeasonPart, undefined);
      assert.ok(attrs.aCrownLeaf.array.some((value, i) => i % 4 === 3 && value === 2));
      assert.ok(attrs.aTreeSurface.array.some(value => value < 0));
      if (key === 'laurel') assert.ok(material.roughness < 0.6);
      const scene = tile(BIOME.DEFAULT, group(model, cover, 260));
      for (const [tier, { budget }] of Object.entries(QUALITY)) {
        const plan = planScatter([scene], observer, tier, catalogue, null, models);
        const stems = plan.woodland.get(key);
        assert.ok(stems.length > 0 && stems.length <= WOODLAND_LOD[tier].caps[species]);
        assert.ok(stems.length * tris <= budget * WOODLAND_LOD.budgetShare);
        assert.equal(plan.triangles, stems.length * tris + plan.groups[model].length * catalogue[model].tris);
        assert.ok(plan.triangles <= budget);
        assert.equal(plan.draws, 2);
      }
    }
  } finally { models.dispose(); }
});

test('regional orchard fallback keeps the worker payload intact and northern relief respects crown class', () => {
  const pears = group(MODEL.ORCHARD, COVER.PEAR, 520);
  const catalogue = modelData();
  const plan = biome => planScatter([tile(biome, pears, group(MODEL.TALL_TREE, COVER.HUMID_FOREST),
    group(MODEL.PINE, COVER.PINE))], observer, 'high', catalogue).groups;
  assert.equal(plan(BIOME.ALENTEJO)[MODEL.ORCHARD][0].variant, COVER.OLIVE);
  assert.equal(pears.values[7], COVER.PEAR);
  const plot = tile(BIOME.ALENTEJO, group(MODEL.ORCHARD, COVER.PEAR));
  assert.equal(planScatter([plot], observer, 'high', catalogue).groups[MODEL.ORCHARD][0].variant, COVER.PEAR);
  const north = plan(BIOME.MINHO);
  assert.equal(north[MODEL.ORCHARD][0].variant, COVER.PEAR);
  assert.equal(north[MODEL.TALL_TREE][0].broken, true);
  assert.equal(north[MODEL.PINE][0].broken, false);
  assert.equal(plan(BIOME.BEIRAS)[MODEL.TALL_TREE][0].broken, false);
});
