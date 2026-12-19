import assert from 'node:assert/strict';
import { checkModels, checkReveals } from './w345-checks.mjs';
import { beforeRound6 } from './w345-audit.mjs';
import { views } from './w345-r6-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r6.json' with { type: 'json' };

const openings = {
  'mina-de-sao-domingos': 26,
  'castelo-de-alcoutim': 21,
  'monsaraz': 30,
  'castelo-de-loule': 52,
  'forte-de-sao-clemente': 29,
};

checkModels(6, views, cameras, beforeRound6, id => id==='porta-nova-faro' ? '.lioz' : '.dark',
  (id, added, shade, tier) => {
    if (id==='porta-nova-faro') {
      const stone = [...added].filter(p => p.material.endsWith(shade));
      assert.ok(stone.flatMap(p => p.triangles).length>60);
    } else checkReveals(id,added,shade,tier,openings);
  });
