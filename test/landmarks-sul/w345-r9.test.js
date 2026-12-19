import { views } from './w345-r9-cameras.mjs';
import { beforeRound9 } from './w345-audit.mjs';
import { checkModels, checkReveals } from './w345-checks.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r9.json' with { type: 'json' };

const openings = {
  'se-de-portalegre': 32,
  'se-de-faro': 10,
  'mercados-de-olhao': 42,
  'mercado-de-escravos-lagos': 12,
  // R26 resolves the five bays of the galilee rather than three.
  'sao-francisco-evora': 53,
  'igrejas-do-castelo-de-tavira': 39,
};
checkModels(9,views,cameras,beforeRound9,() => '.dark',
  (id,added,shade,tier) => checkReveals(id,added,shade,tier,openings));
