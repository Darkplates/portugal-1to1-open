import assert from 'node:assert/strict';
import test from 'node:test';
import { ZONE } from '../../shared/enums.js';
import { COVER } from '../../client/landscape/biomes.js';
import { MODEL } from '../../client/landscape/build.js';
import { CROWN } from '../../client/landscape/canopy.js';
import { createScatterMaterial, scatterLeafOut } from '../../client/landscape/materials.js';
import { modelData } from '../../client/landscape/models.js';
import { treeSeason } from '../../client/props/tree-season.js';

test('generic woodland and deciduous orchards shed leaves without tagging evergreen scatter', () => {
  for (const model of [MODEL.CANOPY, MODEL.CANOPY_DETAIL]) {
    for (const crown of Object.values(CROWN)) {
      assert.equal(scatterLeafOut(model, crown) > 0, crown === CROWN.BROADLEAF);
    }
  }
  for (const kind of [COVER.FOREST, COVER.HUMID_FOREST]) assert.ok(scatterLeafOut(MODEL.TALL_TREE, kind) > 0);
  for (const kind of [COVER.CHESTNUT, COVER.PEAR, COVER.FIG]) assert.ok(scatterLeafOut(MODEL.ORCHARD, kind) > 0);
  for (const [model, kind] of [
    [MODEL.TALL_TREE, COVER.LAUREL], [MODEL.LAUREL_DOME, CROWN.LAUREL], [MODEL.TIL, CROWN.LAUREL],
    [MODEL.OAK, COVER.CORK_OAK], [MODEL.OAK, COVER.HOLM_OAK], [MODEL.OAK, COVER.CAROB],
    [MODEL.ORCHARD, COVER.OLIVE], [MODEL.ORCHARD, COVER.ORANGE], [MODEL.OLIVE_HEDGE, COVER.OLIVE],
    [MODEL.PINE, COVER.PINE], [MODEL.CRYPTOMERIA, COVER.CRYPTOMERIA],
    [MODEL.EUCALYPTUS, COVER.EUCALYPTUS], [MODEL.BANANA, COVER.BANANA],
  ]) assert.equal(scatterLeafOut(model, kind), 0);
  const { parts } = modelData()[MODEL.TALL_TREE];
  assert.ok(parts.includes(0) && parts.includes(1), 'the near crown has permanent wood');
  const leafOut = scatterLeafOut(MODEL.CANOPY, CROWN.BROADLEAF);
  assert.equal(treeSeason(0.97, { leafOut }).leaves, 0);
  assert.equal(treeSeason(0.97, { leafOut, zone: ZONE.MADEIRA }).leaves, 1);
});

test('scatter reads the same live season and deforms only the foliage part in the vertex shader', () => {
  const player = { zone: ZONE.MAINLAND }, uSeason = { value: 0.53 };
  const material = createScatterMaterial({ THREE: { MeshStandardMaterial: class {} }, player, uniforms: { uSeason } });
  const shader = {
    uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>',
  };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.lsSeason, uSeason);
  assert.match(shader.vertexShader, /uTreeMainland > 0.5 && lsPart > 0.5 && lsPart < 1.5/);
  assert.match(shader.vertexShader, /treeSeasonState\(lsSeason, leafOut, site, lsInstance.z\)/);
  assert.match(shader.vertexShader, /transformed = branch \+ \(transformed - branch\) \* size/);
  assert.match(shader.vertexShader, /mix\(branch, lsBareCrown\(gl_VertexID, lsInstance.z\), exposed\)/);
  assert.match(shader.fragmentShader, /lsTreeAutumn \* 0.83/);
  player.zone = ZONE.AZORES_C;
  assert.equal(shader.uniforms.uTreeMainland.value, 0);
});
