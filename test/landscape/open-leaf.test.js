import test from 'node:test';
import assert from 'node:assert/strict';
import { PLANT } from '../../client/landscape/greenery.js';
import { FERN_KIND, GREENERY_OPEN_LEAF, openLeafKind } from '../../client/landscape/greenery-mesh.js';

test('grasses, flower leaves and fern fronds are open leaves; shrubs, hedges and succulents are not', () => {
  const open = ['LAWN', 'MEADOW', 'LUSH', 'DRY', 'VERGE', 'SHADE', 'DAISY', 'CLOVER', 'MEADOW_FLOWER', 'BED_CREAM', 'FERN',
    'BED_CORAL', 'BED_VIOLET', 'LEONTE_GRASS', 'POPPY', 'CROWN_DAISY', 'UMBEL', 'BUGLOSS'];
  for (const [name, kind] of Object.entries(PLANT)) assert.equal(openLeafKind(kind), open.includes(name), name);
  assert.equal(FERN_KIND, PLANT.FERN);
});

test('the shader rule is the same rule, and fern fronds keep the sward pigment unless the pass is on', () => {
  const rule = /bool grOpenLeaf\(float kind\) \{ return kind < ([0-9.]+) \|\| \(kind > ([0-9.]+) && kind < ([0-9.]+)\); \}/.exec(GREENERY_OPEN_LEAF);
  assert.ok(rule);
  const [below, from, to] = rule.slice(1).map(Number);
  for (const kind of Object.values(PLANT)) assert.equal(kind < below || (kind > from && kind < to), openLeafKind(kind), `kind ${kind}`);
  assert.match(GREENERY_OPEN_LEAF, new RegExp(`kind == ${FERN_KIND}\\.0 && grUpright > 0\\.5 \\? vec3\\([0-9., ]+\\) \\* \\([0-9. +*a-z]+\\) : pigment;`));
});
