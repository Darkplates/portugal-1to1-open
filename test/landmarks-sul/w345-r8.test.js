import { views } from './w345-r8-cameras.mjs';
import { beforeRound8 } from './w345-audit.mjs';
import { checkModels, checkReveals } from './w345-checks.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r8.json' with { type: 'json' };

const openings = {
  'convento-da-graca-evora': 43,
  'castelo-de-castro-marim': 20,
  'torre-do-relogio-albufeira': 8,
  // Three galilee arches and three gallery windows added in R25.
  'colegio-do-espirito-santo': 246,
  'igreja-da-misericordia-de-tavira': 15,
  'convento-da-conceicao-beja': 42,
};
checkModels(8,views,cameras,beforeRound8,id => id==='igreja-da-misericordia-de-tavira' ? '.azulejo' : '.dark',
  (id,added,shade,tier) => checkReveals(id,added,shade,tier,openings));
